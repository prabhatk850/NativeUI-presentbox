import { randomUUID } from 'node:crypto';
import express from 'express';

export const ROLES = ['customer', 'admin'];
// what shoppers and admins see. An online payment's order is 'Awaiting payment' until Razorpay confirms it, and
// 'Payment cancelled' if the shopper closes the checkout; both stay out of order lists.
export const ORDER_STATUSES = ['Placed', 'Shipped', 'Delivered', 'Cancelled'];
// payment method → how orders show it. cash = PresentBox Cash, the balance on the user's document (users.cash).
export const PAYMENTS = { upi: 'UPI', card: 'Card', wallet: 'Wallet', paylater: 'Pay Later', cash: 'PresentBox Cash', cod: 'Cash on delivery' };
const ONLINE = ['upi', 'card', 'wallet', 'paylater']; // paid through Razorpay
const ADDRESS_LABELS = ['Home', 'Work', 'Other'];
const MAX_ADDRESSES = 20;
// same delivery rule as the app's cart screen (src/screens/Cart/Cart.tsx)
const FREE_DELIVERY_FROM = 999;
const DELIVERY_FEE = 49;

const text = (v, max = 200) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

// The app's address form rules (AddressModal), checked again here: the app can't be trusted.
function readAddress(a = {}) {
  if (!ADDRESS_LABELS.includes(a.label)) return { error: 'label must be Home, Work or Other' };
  if (!text(a.name) || !text(a.line) || !text(a.city)) return { error: 'name, line and city are required' };
  if (!/^[6-9]\d{9}$/.test(a.phone)) return { error: 'phone must be a 10-digit mobile number' };
  if (!/^[1-9]\d{5}$/.test(a.pincode)) return { error: 'pincode must be 6 digits' };
  return { address: { label: a.label, name: a.name.trim(), phone: a.phone, line: a.line.trim(), city: a.city.trim(), pincode: a.pincode } };
}

// Saved payment methods (checked again here, like addresses). The app shows the same wallet list.
export const WALLETS = ['Paytm', 'PhonePe', 'Amazon Pay', 'Mobikwik', 'Freecharge', 'Airtel Payments Bank'];
const MAX_PAYMENT_METHODS = 10;
function readPaymentMethod(m = {}) {
  if (m.type === 'upi') {
    return typeof m.vpa === 'string' && /^[\w.-]{2,256}@[a-z][a-z0-9]{1,63}$/i.test(m.vpa.trim())
      ? { method: { type: 'upi', vpa: m.vpa.trim().toLowerCase() } }
      : { error: 'vpa must be a UPI ID like name@bank' };
  }
  if (m.type === 'wallet') {
    if (!WALLETS.includes(m.provider)) return { error: `provider must be one of: ${WALLETS.join(', ')}` };
    if (!/^[6-9]\d{9}$/.test(m.phone)) return { error: 'phone must be a 10-digit mobile number' };
    return { method: { type: 'wallet', provider: m.provider, phone: m.phone } };
  }
  return { error: 'type must be upi or wallet' };
}

// [{ productId, qty }] of whole numbers (qty 1-99), copied field by field; null when anything else
const readLines = (v, max) =>
  Array.isArray(v) && v.length <= max && v.every((l) => Number.isInteger(l?.productId) && Number.isInteger(l.qty) && l.qty >= 1 && l.qty <= 99)
    ? v.map(({ productId, qty }) => ({ productId, qty }))
    : null;

// The HTTP API. Dependencies come in as arguments so tests run without Firebase, MongoDB or Contentful:
//   verifyToken(idToken) → the decoded Firebase ID token ({ uid, email, ... }); throws if forged or expired
//   users                → MongoDB collection, one document per Firebase user:
//                          { _id: uid, email, role, createdAt, cash, addresses: [], cart: [], wishlist: [],
//                            paymentMethods: [], defaultPaymentMethod }
//   orders               → MongoDB collection: { _id, uid, items, subtotal, delivery, total, address, payment, method,
//                          paid, paidAt, razorpayOrderId, paymentId, razorpaySignature, status, statusNote, createdAt,
//                          history: [{ status, note, at }] (each admin status change, for the order page's tracker) }
//                          (Razorpay's three ids are kept as its docs ask, to look a payment up later; card and UPI
//                          details never come here)
//   inventory            → MongoDB collection: { _id: productId, stock, updatedAt }, one per tracked product
//   getProduct(id)       → { name, price, img } from the catalog (catalog.js), undefined if no such product
//   razorpay             → razorpay.js, or null when online payments aren't set up
//   corsOrigins          → web origins allowed to call the API (native apps send no Origin)
export function createApp({ verifyToken, users, orders, inventory, getProduct, razorpay = null, corsOrigins = [] }) {
  const app = express();

  // Inventory: a product without a document isn't tracked (unlimited), so the catalog sells as before until an
  // admin sets a number. Taking stock is one conditional update per line, so two orders can't both get the last one.
  const putBack = (items) => Promise.all(items.map(({ productId, qty }) => inventory.updateOne({ _id: productId }, { $inc: { stock: qty } })));
  // takes stock for every tracked line, or none: when a line is short, what was already taken goes back
  async function takeStock(items) {
    const taken = [];
    for (const { productId, qty } of items) {
      const { matchedCount } = await inventory.updateOne({ _id: productId, stock: { $gte: qty } }, { $inc: { stock: -qty } });
      if (matchedCount) {
        taken.push({ productId, qty });
        continue;
      }
      const tracked = await inventory.findOne({ _id: productId });
      if (tracked) {
        await putBack(taken);
        return { productId, left: tracked.stock };
      }
    }
    return null;
  }

  // An online order the shopper closed the checkout on, or left open (see releaseAbandoned): its stock goes back
  // and it stays out of their list. A payment reported for it later takes the stock again (recordPayment).
  async function release(filter) {
    const order = await orders.findOneAndUpdate({ ...filter, status: 'Awaiting payment' }, { $set: { status: 'Payment cancelled' } });
    if (order) await putBack(order.items);
    return order;
  }

  // Records a Razorpay payment on its order, whichever of the app (POST /api/orders/:id/pay) or Razorpay's webhook
  // reports it first, and however often: each step only matches the status it moves the order from. A released
  // order takes its stock again; if that sold out meanwhile, it's cancelled and the money comes back as PresentBox Cash.
  async function recordPayment(filter, paymentId, signature) {
    const paid = { paid: true, paidAt: new Date(), paymentId, ...(signature && { razorpaySignature: signature }) };
    const placed = await orders.findOneAndUpdate({ ...filter, status: 'Awaiting payment' }, { $set: { status: 'Placed', ...paid } }, { returnDocument: 'after' });
    if (placed) return placed;
    const released = await orders.findOne({ ...filter, status: 'Payment cancelled' });
    if (released) {
      const short = await takeStock(released.items);
      const update = short ? { status: 'Cancelled', statusNote: 'Sold out before your payment arrived, so it was refunded as PresentBox Cash', ...paid } : { status: 'Placed', ...paid };
      const revived = await orders.findOneAndUpdate({ _id: released._id, status: 'Payment cancelled' }, { $set: update }, { returnDocument: 'after' });
      if (revived && short) await users.updateOne({ _id: released.uid }, { $inc: { cash: released.total } });
      if (revived) return revived;
      if (!short) await putBack(released.items); // a repeat delivery got there first
    }
    return orders.findOne({ ...filter, paymentId }); // recorded already, or null when it isn't ours
  }

  // Checkouts left open (browser closed, phone locked) give their stock back after 30 minutes; if Razorpay still
  // reports a payment for one, recordPayment takes the stock again. index.js runs this every few minutes.
  app.locals.releaseAbandoned = async (olderThanMs = 30 * 60_000) => {
    const stale = await orders.find({ status: 'Awaiting payment', createdAt: { $lt: new Date(Date.now() - olderThanMs) } }).toArray();
    return (await Promise.all(stale.map((o) => release({ _id: o._id })))).filter(Boolean).length;
  };

  app.use((req, res, next) => {
    res.vary('Origin');
    if (corsOrigins.includes(req.get('Origin'))) {
      res.set({
        'Access-Control-Allow-Origin': req.get('Origin'),
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE',
      });
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Razorpay's webhook (Dashboard → Webhooks, event order.paid): payments the app never reported, e.g. a UPI request
  // approved after the shopper closed the checkout, or a browser closed mid-payment. It's signed over the raw body,
  // so this route reads the body itself, ahead of express.json(). Razorpay retries anything but a 2xx within 5 s.
  app.post('/api/webhooks/razorpay', express.raw({ type: () => true }), async (req, res) => {
    if (!razorpay?.verifyWebhook(req.body, req.get('X-Razorpay-Signature'))) return res.status(400).json({ error: 'Invalid signature' });
    const { event, payload } = JSON.parse(req.body);
    if (event === 'order.paid') await recordPayment({ razorpayOrderId: payload.order.entity.id }, payload.payment.entity.id);
    res.sendStatus(200); // other events, and orders that aren't ours, are acknowledged so they aren't retried
  });

  app.use(express.json());

  // Identity comes only from the verified token, never from a uid the client sends.
  // A user's first request creates their profile as a customer.
  const authenticate = async (req, res, next) => {
    const token = req.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.status(401).json({ error: 'Missing bearer token' });
    let decoded;
    try {
      decoded = await verifyToken(token);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    req.user = await users.findOneAndUpdate(
      { _id: decoded.uid },
      { $setOnInsert: { email: decoded.email ?? null, role: 'customer', createdAt: new Date() } },
      { upsert: true, returnDocument: 'after' },
    );
    next();
  };

  const requireRole = (...roles) => (req, res, next) =>
    roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Forbidden' });

  const profile = ({ _id, ...rest }) => ({ uid: _id, ...rest });
  const publicOrder = ({ _id, uid, ...rest }) => ({ id: _id, ...rest });
  const mine = (req) => ({ _id: req.user._id });

  app.get('/', (req, res) => res.json({ service: 'PresentBox API', status: 'ok' })); // open in a browser to check it's up

  // cash: PresentBox Cash balance; onlinePayments: whether checkout can offer UPI, cards, wallets and Pay Later
  app.get('/api/me', authenticate, (req, res) => res.json({ cash: 0, ...profile(req.user), onlinePayments: !!razorpay }));

  app.get('/api/users', authenticate, requireRole('admin'), async (req, res) => {
    // ponytail: newest 100 only; add cursor paging when there are more users
    res.json((await users.find().sort({ createdAt: -1 }).limit(100).toArray()).map(profile));
  });

  app.patch('/api/users/:uid/role', authenticate, requireRole('admin'), async (req, res) => {
    const { role } = req.body ?? {};
    if (!ROLES.includes(role)) return res.status(400).json({ error: `role must be one of: ${ROLES.join(', ')}` });
    const user = await users.findOneAndUpdate({ _id: req.params.uid }, { $set: { role } }, { returnDocument: 'after' });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(profile(user));
  });

  // ---- delivery addresses, kept on the user's document

  app.get('/api/me/addresses', authenticate, (req, res) => res.json(req.user.addresses ?? []));

  app.post('/api/me/addresses', authenticate, async (req, res) => {
    const { address, error } = readAddress(req.body);
    if (error) return res.status(400).json({ error });
    if ((req.user.addresses?.length ?? 0) >= MAX_ADDRESSES) return res.status(400).json({ error: `At most ${MAX_ADDRESSES} addresses` });
    const saved = { id: randomUUID(), ...address };
    await users.updateOne(mine(req), { $push: { addresses: saved } });
    res.status(201).json(saved);
  });

  app.delete('/api/me/addresses/:id', authenticate, async (req, res) => {
    const { modifiedCount } = await users.updateOne(mine(req), { $pull: { addresses: { id: req.params.id } } });
    if (!modifiedCount) return res.status(404).json({ error: 'Address not found' });
    res.sendStatus(204);
  });

  // ---- saved payment methods: UPI IDs and wallets, on the user's document (paymentMethods, defaultPaymentMethod).
  // Not cards: RBI rules let only card networks, banks and tokenisation services (Razorpay) keep card numbers.

  // the default is the one picked last, else the first saved
  const savedMethods = (user) => {
    const methods = user.paymentMethods ?? [];
    const defaultId = methods.some((m) => m.id === user.defaultPaymentMethod) ? user.defaultPaymentMethod : methods[0]?.id;
    return methods.map((m) => ({ ...m, isDefault: m.id === defaultId }));
  };

  app.get('/api/me/payment-methods', authenticate, (req, res) => res.json(savedMethods(req.user)));

  app.post('/api/me/payment-methods', authenticate, async (req, res) => {
    const { method, error } = readPaymentMethod(req.body);
    if (error) return res.status(400).json({ error });
    const saved = req.user.paymentMethods ?? [];
    if (saved.length >= MAX_PAYMENT_METHODS) return res.status(400).json({ error: `At most ${MAX_PAYMENT_METHODS} payment methods` });
    if (saved.some((m) => m.type === method.type && m.vpa === method.vpa && m.provider === method.provider && m.phone === method.phone)) {
      return res.status(409).json({ error: 'That payment method is already saved' });
    }
    const added = { id: randomUUID(), ...method };
    await users.updateOne(mine(req), { $push: { paymentMethods: added }, ...(req.body.makeDefault && { $set: { defaultPaymentMethod: added.id } }) });
    res.status(201).json(added);
  });

  app.put('/api/me/payment-methods/default', authenticate, async (req, res) => {
    if (!req.user.paymentMethods?.some((m) => m.id === req.body?.id)) return res.status(404).json({ error: 'Payment method not found' });
    await users.updateOne(mine(req), { $set: { defaultPaymentMethod: req.body.id } });
    res.sendStatus(204);
  });

  app.delete('/api/me/payment-methods/:id', authenticate, async (req, res) => {
    const { modifiedCount } = await users.updateOne(mine(req), { $pull: { paymentMethods: { id: req.params.id } } });
    if (!modifiedCount) return res.status(404).json({ error: 'Payment method not found' });
    res.sendStatus(204);
  });

  // ---- cart and wishlist, so every device shows the same ones. Ids only: the app reads products from the catalog.

  app.get('/api/me/cart', authenticate, (req, res) => res.json({ cart: req.user.cart ?? [], wishlist: req.user.wishlist ?? [] }));

  app.put('/api/me/cart', authenticate, async (req, res) => {
    const cart = readLines(req.body?.cart, 100);
    const wishlist = req.body?.wishlist;
    if (!cart || !Array.isArray(wishlist) || wishlist.length > 200 || !wishlist.every(Number.isInteger)) {
      return res.status(400).json({ error: 'cart must be [{ productId, qty }] and wishlist [productId]' });
    }
    await users.updateOne(mine(req), { $set: { cart, wishlist } });
    res.sendStatus(204);
  });

  // ---- orders. The server prices every line from the catalog, so the app can't choose its own price, and
  // keeps a snapshot (name, price, image, address) so later catalog edits don't rewrite past orders.

  // COD and PresentBox Cash orders are placed at once. Online ones come back 'Awaiting payment' with what Razorpay's
  // checkout needs; POST /api/orders/:id/pay (or the webhook) places them, DELETE /api/orders/:id releases them.
  // Stock is held meanwhile.
  app.post('/api/orders', authenticate, async (req, res) => {
    const items = readLines(req.body?.items, 50);
    if (!items?.length) return res.status(400).json({ error: 'items must be a non-empty list of { productId, qty }' });
    const method = req.body.payment;
    if (!Object.hasOwn(PAYMENTS, method)) return res.status(400).json({ error: `payment must be one of: ${Object.keys(PAYMENTS).join(', ')}` });
    const online = ONLINE.includes(method);
    if (online && !razorpay) return res.status(503).json({ error: 'Online payments aren’t set up yet. Choose PresentBox Cash or Cash on delivery.' });
    const address = req.user.addresses?.find((a) => a.id === req.body.addressId);
    if (!address) return res.status(400).json({ error: 'addressId must be one of your saved addresses' });
    const products = await Promise.all(items.map((l) => getProduct(l.productId)));
    const missing = items.find((_, i) => !products[i]);
    if (missing) return res.status(400).json({ error: `Unknown product ${missing.productId}` });

    const short = await takeStock(items);
    if (short) {
      const { name } = products[items.findIndex((l) => l.productId === short.productId)];
      return res.status(409).json({ error: short.left ? `Only ${short.left} left of ${name}` : `${name} is out of stock`, ...short });
    }

    const lines = items.map((l, i) => ({ ...l, name: products[i].name, price: products[i].price, img: products[i].img }));
    const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
    const delivery = subtotal >= FREE_DELIVERY_FROM ? 0 : DELIVERY_FEE;
    const total = subtotal + delivery;
    const order = {
      _id: randomUUID(),
      uid: req.user._id,
      items: lines,
      subtotal,
      delivery,
      total,
      address,
      payment: PAYMENTS[method],
      method,
      paid: method === 'cash', // COD: once delivered; online: once Razorpay's signature checks out
      paidAt: method === 'cash' ? new Date() : null,
      status: online ? 'Awaiting payment' : 'Placed',
      statusNote: null,
      createdAt: new Date(),
    };

    // PresentBox Cash: one conditional update, so the balance can't go below zero
    if (method === 'cash' && !(await users.updateOne({ _id: req.user._id, cash: { $gte: total } }, { $inc: { cash: -total } })).matchedCount) {
      await putBack(items);
      return res.status(402).json({ error: 'Not enough PresentBox Cash for this order' });
    }
    try {
      if (online) order.razorpayOrderId = (await razorpay.createOrder({ amount: total * 100, receipt: order._id })).id;
      await orders.insertOne(order);
    } catch (e) {
      await putBack(items); // not ordered after all
      if (method === 'cash') await users.updateOne({ _id: req.user._id }, { $inc: { cash: total } });
      throw e;
    }
    res.status(201).json({ ...publicOrder(order), ...(online && { razorpay: { keyId: razorpay.keyId, orderId: order.razorpayOrderId, amount: total * 100 } }) });
  });

  // the Razorpay checkout's success response, checked against our secret before the order counts as paid
  // (when the webhook got there first, this still answers with the placed order)
  app.post('/api/orders/:id/pay', authenticate, async (req, res) => {
    const { paymentId, signature } = req.body ?? {};
    const mineOnline = { _id: req.params.id, uid: req.user._id };
    const order = await orders.findOne(mineOnline);
    if (!order?.razorpayOrderId) return res.status(404).json({ error: 'No order is waiting for this payment' });
    if (!text(paymentId, 100) || !razorpay?.verify(order.razorpayOrderId, paymentId, signature)) {
      return res.status(400).json({ error: 'We couldn’t verify this payment' });
    }
    const recorded = await recordPayment(mineOnline, paymentId, signature);
    if (!recorded) return res.status(404).json({ error: 'No order is waiting for this payment' });
    res.json(publicOrder(recorded));
  });

  // the shopper closed the checkout without paying
  app.delete('/api/orders/:id', authenticate, async (req, res) => {
    if (!(await release({ _id: req.params.id, uid: req.user._id }))) return res.status(404).json({ error: 'No order is waiting for payment' });
    res.sendStatus(204);
  });

  app.get('/api/orders', authenticate, async (req, res) => {
    // ponytail: newest 50; add paging when someone has more
    res.json((await orders.find({ uid: req.user._id, status: { $in: ORDER_STATUSES } }).sort({ createdAt: -1 }).limit(50).toArray()).map(publicOrder));
  });

  app.patch('/api/orders/:id/status', authenticate, requireRole('admin'), async (req, res) => {
    const { status, note } = req.body ?? {};
    if (!ORDER_STATUSES.includes(status) || (note != null && !text(note, 120))) {
      return res.status(400).json({ error: `status must be one of: ${ORDER_STATUSES.join(', ')}; note up to 120 characters` });
    }
    // a cancelled order is final: its stock went back, and taking it again could oversell. Unpaid ones aren't orders yet.
    const live = ['Placed', 'Shipped', 'Delivered'];
    const before = await orders.findOneAndUpdate({ _id: req.params.id, status: { $in: live } }, { $set: { status, statusNote: note ?? null }, $push: { history: { status, note: note ?? null, at: new Date() } } }, { returnDocument: 'before' });
    if (!before) {
      return (await orders.findOne({ _id: req.params.id }))
        ? res.status(400).json({ error: 'A cancelled or unpaid order can’t change status' })
        : res.status(404).json({ error: 'Order not found' });
    }
    let paid = {};
    if (status === 'Delivered' && before.method === 'cod' && !before.paid) {
      paid = { paid: true, paidAt: new Date() }; // the cash was collected at the door
      await orders.updateOne({ _id: before._id }, { $set: paid });
    }
    if (status === 'Cancelled') {
      await putBack(before.items);
      // ponytail: a paid order is refunded as PresentBox Cash; add Razorpay refunds if money must go back to the card or UPI
      if (before.paid) await users.updateOne({ _id: before.uid }, { $inc: { cash: before.total } });
    }
    res.json(publicOrder({ ...before, ...paid, status, statusNote: note ?? null }));
  });

  // ---- stock. Public, so the storefront can show "Out of stock" / "Only 3 left"; untracked products are left out.

  app.get('/api/stock', async (req, res) => {
    res.json(Object.fromEntries((await inventory.find().toArray()).map((d) => [d._id, d.stock])));
  });

  // admins: a whole number sets the stock, null stops tracking the product (unlimited again)
  app.put('/api/inventory/:productId', authenticate, requireRole('admin'), async (req, res) => {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || !(await getProduct(productId))) return res.status(404).json({ error: 'Product not found' });
    const { stock } = req.body ?? {};
    if (stock === null) {
      await inventory.deleteOne({ _id: productId });
      return res.json({ productId, stock: null });
    }
    if (!Number.isInteger(stock) || stock < 0 || stock > 99999) {
      return res.status(400).json({ error: 'stock must be a whole number from 0 to 99999, or null to stop tracking' });
    }
    await inventory.updateOne({ _id: productId }, { $set: { stock, updatedAt: new Date() } }, { upsert: true });
    res.json({ productId, stock });
  });

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));

  // Express 5 sends rejected async handlers here; Express spots an error handler by its 4 arguments
  app.use((err, req, res, next) => {
    if (!err.status || err.status >= 500) console.error(err);
    res.status(err.status ?? 500).json({ error: err.expose ? err.message : 'Internal server error' });
  });

  return app;
}
