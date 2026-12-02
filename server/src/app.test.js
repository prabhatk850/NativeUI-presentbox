/* global structuredClone */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHmac } from 'node:crypto';
import { createApp } from './app.js';
import { createRazorpay } from './razorpay.js';

// In-memory stand-in for a MongoDB collection, covering only the calls and operators app.js uses.
const OPS = { $gte: (a, b) => a >= b, $lt: (a, b) => a < b, $ne: (a, b) => a !== b, $in: (a, b) => b.includes(a) };
const fits = (value, cond) => (cond && typeof cond === 'object' ? Object.entries(cond).every(([op, v]) => OPS[op](value, v)) : value === cond);
const matches = (doc, filter) => Object.entries(filter).every(([k, cond]) => fits(doc[k], cond));
function apply(doc, { $set = {}, $inc = {}, $push = {}, $pull = {} }) {
  let modified = Object.keys($set).length + Object.keys($inc).length + Object.keys($push).length > 0;
  Object.assign(doc, $set);
  for (const [k, n] of Object.entries($inc)) doc[k] = (doc[k] ?? 0) + n;
  for (const [k, v] of Object.entries($push)) doc[k] = [...(doc[k] ?? []), v];
  for (const [k, cond] of Object.entries($pull)) {
    const kept = (doc[k] ?? []).filter((x) => !matches(x, cond));
    modified ||= kept.length !== (doc[k] ?? []).length;
    doc[k] = kept;
  }
  return modified;
}
function collection() {
  const docs = new Map();
  const first = (filter) => [...docs.values()].find((d) => matches(d, filter));
  const upserted = (filter, fields) => docs.set(filter._id, { _id: filter._id, ...fields }).get(filter._id);
  return {
    docs,
    async findOne(filter) {
      return structuredClone(first(filter) ?? null);
    },
    async findOneAndUpdate(filter, update, { upsert = false, returnDocument = 'before' } = {}) {
      const doc = first(filter) ?? (upsert ? upserted(filter, update.$setOnInsert) : null);
      if (!doc) return null;
      const prior = structuredClone(doc);
      apply(doc, update);
      return returnDocument === 'after' ? structuredClone(doc) : prior;
    },
    async updateOne(filter, update, { upsert = false } = {}) {
      const doc = first(filter) ?? (upsert ? upserted(filter, {}) : null);
      return doc ? { matchedCount: 1, modifiedCount: Number(apply(doc, update)) } : { matchedCount: 0, modifiedCount: 0 };
    },
    async deleteOne({ _id }) {
      return { deletedCount: Number(docs.delete(_id)) };
    },
    async insertOne(doc) {
      docs.set(doc._id, structuredClone(doc));
    },
    find: (filter = {}) => {
      const toArray = async () => [...docs.values()].filter((d) => matches(d, filter)).reverse();
      return { toArray, sort: () => ({ limit: () => ({ toArray }) }) };
    },
  };
}

const users = collection();
const orders = collection();
const inventory = collection();
const catalog = { 5: { name: 'Bento Lunchbox Cake', price: 899, img: 'cake.jpg' }, 25: { name: 'Sunset Lamp', price: 1499, img: 'lamp.jpg' } };
const getProduct = async (id) => catalog[id];
// "uid:<id>" is a valid token for that user; anything else is rejected like a forged token
const verifyToken = async (token) => {
  const uid = token.match(/^uid:(.+)$/)?.[1];
  if (!uid) throw new Error('invalid token');
  return { uid, email: `${uid}@example.com` };
};

// Razorpay stand-in: "signed:<order>|<payment>" is the signature only the key secret could make
const razorpay = {
  keyId: 'rzp_test_key',
  createOrder: async ({ amount, receipt }) => ({ id: `order_${receipt.slice(0, 8)}`, amount }),
  verify: (orderId, paymentId, signature) => signature === `signed:${orderId}|${paymentId}`,
  verifyWebhook: (rawBody, signature) => signature === `signed:${rawBody}`,
};

let app, server, base;
before(async () => {
  app = createApp({ verifyToken, users, orders, inventory, getProduct, razorpay, corsOrigins: ['http://localhost:5173'] });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

const call = (path, token, { method = 'GET', body, origin } = {}) =>
  fetch(base + path, {
    method,
    body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...(origin && { Origin: origin }) },
  });
const json = async (res) => (await res).json();
const home = { label: 'Home', name: 'Riya', phone: '9876543210', line: '12 MG Road', city: 'Pune', pincode: '411001' };

test('rejects requests without a valid token', async () => {
  assert.equal((await call('/api/me')).status, 401);
  assert.equal((await call('/api/me', 'forged')).status, 401);
  assert.equal((await call('/api/orders', 'forged')).status, 401);
});

test('creates a customer profile on the first request', async () => {
  const me = await json(call('/api/me', 'uid:alice'));
  assert.equal(me.uid, 'alice');
  assert.equal(me.email, 'alice@example.com');
  assert.equal(me.role, 'customer');
});

test('only admins list users and change roles', async () => {
  assert.equal((await call('/api/users', 'uid:alice')).status, 403);
  assert.equal((await call('/api/users/alice/role', 'uid:alice', { method: 'PATCH', body: { role: 'admin' } })).status, 403);

  await call('/api/me', 'uid:root');
  users.docs.get('root').role = 'admin';
  const setRole = (uid, role) => call(`/api/users/${uid}/role`, 'uid:root', { method: 'PATCH', body: { role } });

  assert.equal((await json(call('/api/users', 'uid:root'))).length, 2);
  assert.equal((await setRole('alice', 'superuser')).status, 400);
  assert.equal((await setRole('alice', { $ne: null })).status, 400);
  assert.equal((await setRole('nobody', 'admin')).status, 404);
  assert.equal((await json(setRole('alice', 'admin'))).role, 'admin');
  users.docs.get('alice').role = 'customer';
});

test('saves, lists and removes addresses, each user seeing only their own', async () => {
  assert.equal((await call('/api/me/addresses', 'uid:bob', { method: 'POST', body: { ...home, phone: '12345' } })).status, 400);
  assert.equal((await call('/api/me/addresses', 'uid:bob', { method: 'POST', body: { ...home, label: { $ne: 1 } } })).status, 400);

  const saved = await json(call('/api/me/addresses', 'uid:bob', { method: 'POST', body: { ...home, name: '  Riya  ', role: 'admin' } }));
  assert.deepEqual({ ...saved, id: 'x' }, { ...home, id: 'x' }); // trimmed, and unknown fields dropped
  assert.deepEqual(await json(call('/api/me/addresses', 'uid:bob')), [saved]);
  assert.deepEqual(await json(call('/api/me/addresses', 'uid:carol')), []);

  assert.equal((await call(`/api/me/addresses/${saved.id}`, 'uid:carol', { method: 'DELETE' })).status, 404); // not carol's
  assert.equal((await call(`/api/me/addresses/${saved.id}`, 'uid:bob', { method: 'DELETE' })).status, 204);
  assert.deepEqual(await json(call('/api/me/addresses', 'uid:bob')), []);
});

test('places an order priced by the server, and lists it only to its owner', async () => {
  const address = await json(call('/api/me/addresses', 'uid:dave', { method: 'POST', body: home }));
  const place = (body, token = 'uid:dave') => call('/api/orders', token, { method: 'POST', body: { payment: 'cod', ...body } });

  assert.equal((await place({ items: [], addressId: address.id })).status, 400);
  assert.equal((await place({ items: [{ productId: 5, qty: 0 }], addressId: address.id })).status, 400);
  assert.equal((await place({ items: [{ productId: 404, qty: 1 }], addressId: address.id })).status, 400);
  assert.equal((await place({ items: [{ productId: 5, qty: 1 }], addressId: 'someone-elses' })).status, 400);
  assert.equal((await place({ items: [{ productId: 5, qty: 1 }], addressId: address.id, payment: 'bitcoin' })).status, 400);

  // a price sent by the app is ignored: 899 + 2 x 1499, free delivery over 999
  const order = await json(place({ items: [{ productId: 5, qty: 1, price: 1 }, { productId: 25, qty: 2 }], addressId: address.id }));
  assert.deepEqual(order.items[0], { productId: 5, qty: 1, name: 'Bento Lunchbox Cake', price: 899, img: 'cake.jpg' });
  assert.deepEqual([order.subtotal, order.delivery, order.total, order.status], [3897, 0, 3897, 'Placed']);
  assert.equal(order.address.city, 'Pune');
  assert.equal(order.uid, undefined);

  const small = await json(place({ items: [{ productId: 5, qty: 1 }], addressId: address.id }));
  assert.deepEqual([small.subtotal, small.delivery, small.total], [899, 49, 948]);

  assert.deepEqual((await json(call('/api/orders', 'uid:dave'))).map((o) => o.id), [small.id, order.id]); // newest first
  assert.deepEqual(await json(call('/api/orders', 'uid:erin')), []);
});

test('only admins update an order status', async () => {
  const address = await json(call('/api/me/addresses', 'uid:frank', { method: 'POST', body: home }));
  const order = await json(call('/api/orders', 'uid:frank', { method: 'POST', body: { items: [{ productId: 5, qty: 1 }], addressId: address.id, payment: 'cod' } }));
  const update = (token, body) => call(`/api/orders/${order.id}/status`, token, { method: 'PATCH', body });

  assert.equal((await update('uid:frank', { status: 'Delivered' })).status, 403);
  assert.equal((await update('uid:root', { status: 'Lost' })).status, 400);
  const shipped = await json(update('uid:root', { status: 'Shipped', note: 'Arriving by Sat' }));
  assert.deepEqual([shipped.status, shipped.statusNote, shipped.paid], ['Shipped', 'Arriving by Sat', false]);
  assert.deepEqual(orders.docs.get(order.id).history.map(({ status, note }) => [status, note]), [['Shipped', 'Arriving by Sat']]);
  const delivered = await json(update('uid:root', { status: 'Delivered' }));
  assert.equal(delivered.paid, true); // cash on delivery: collected
  assert.ok(orders.docs.get(order.id).paidAt);
  assert.equal((await call('/api/orders/nope/status', 'uid:root', { method: 'PATCH', body: { status: 'Shipped' } })).status, 404);
});

const setStock = (token, productId, stock) => call(`/api/inventory/${productId}`, token, { method: 'PUT', body: { stock } });

test('admins set stock, everyone can read it, and untracked products are left out', async () => {
  assert.equal((await setStock('uid:alice', 5, 3)).status, 403);
  assert.equal((await setStock('uid:root', 404, 3)).status, 404);
  for (const bad of [-1, 2.5, '3', 100000]) assert.equal((await setStock('uid:root', 5, bad)).status, 400);

  assert.deepEqual(await json(setStock('uid:root', 5, 3)), { productId: 5, stock: 3 });
  assert.deepEqual(await json(call('/api/stock')), { 5: 3 }); // no sign-in needed
  assert.deepEqual(await json(setStock('uid:root', 5, null)), { productId: 5, stock: null });
  assert.deepEqual(await json(call('/api/stock')), {});
});

test('an order takes stock, never more than there is, and cancelling puts it back', async () => {
  await setStock('uid:root', 5, 2);
  const address = await json(call('/api/me/addresses', 'uid:ivy', { method: 'POST', body: home }));
  const place = (items) => call('/api/orders', 'uid:ivy', { method: 'POST', body: { items, addressId: address.id, payment: 'cod' } });

  const tooMany = await place([{ productId: 25, qty: 1 }, { productId: 5, qty: 3 }]);
  assert.equal(tooMany.status, 409);
  assert.deepEqual(await tooMany.json(), { error: 'Only 2 left of Bento Lunchbox Cake', productId: 5, left: 2 });
  assert.deepEqual(await json(call('/api/stock')), { 5: 2 }); // nothing taken

  const order = await json(place([{ productId: 25, qty: 1 }, { productId: 5, qty: 2 }])); // the lamp isn't tracked
  assert.deepEqual(await json(call('/api/stock')), { 5: 0 });
  assert.equal((await json(place([{ productId: 5, qty: 1 }]))).error, 'Bento Lunchbox Cake is out of stock');

  const cancel = (status) => call(`/api/orders/${order.id}/status`, 'uid:root', { method: 'PATCH', body: { status } });
  assert.equal((await json(cancel('Cancelled'))).status, 'Cancelled');
  assert.deepEqual(await json(call('/api/stock')), { 5: 2 });
  assert.equal((await cancel('Shipped')).status, 400); // final: no second restock, no taking it again
  assert.equal((await cancel('Cancelled')).status, 400);
  assert.deepEqual(await json(call('/api/stock')), { 5: 2 });
  await setStock('uid:root', 5, null);
});

test('pays with PresentBox Cash, never below zero, and a cancelled paid order comes back as cash', async () => {
  await setStock('uid:root', 5, 1);
  const address = await json(call('/api/me/addresses', 'uid:jay', { method: 'POST', body: home }));
  const place = () => call('/api/orders', 'uid:jay', { method: 'POST', body: { items: [{ productId: 5, qty: 1 }], addressId: address.id, payment: 'cash' } });
  const balance = async () => (await json(call('/api/me', 'uid:jay'))).cash;

  assert.equal(await balance(), 0);
  assert.equal((await place()).status, 402);
  assert.deepEqual(await json(call('/api/stock')), { 5: 1 }); // not taken

  users.docs.get('jay').cash = 1000;
  const order = await json(place());
  assert.deepEqual([order.payment, order.status, order.total, order.paid], ['PresentBox Cash', 'Placed', 948, true]);
  assert.equal(await balance(), 52);

  await call(`/api/orders/${order.id}/status`, 'uid:root', { method: 'PATCH', body: { status: 'Cancelled' } });
  assert.equal(await balance(), 1000);
  await setStock('uid:root', 5, null);
});

test('an online payment counts only once Razorpay signed it, and a closed checkout gives the stock back', async () => {
  await setStock('uid:root', 5, 3);
  const address = await json(call('/api/me/addresses', 'uid:kim', { method: 'POST', body: home }));
  const place = () => call('/api/orders', 'uid:kim', { method: 'POST', body: { items: [{ productId: 5, qty: 1 }], addressId: address.id, payment: 'upi' } });
  const pay = (id, body, token = 'uid:kim') => call(`/api/orders/${id}/pay`, token, { method: 'POST', body });

  const order = await json(place());
  assert.equal(order.status, 'Awaiting payment');
  assert.deepEqual(order.razorpay, { keyId: 'rzp_test_key', orderId: order.razorpayOrderId, amount: 94800 }); // paise
  assert.deepEqual(await json(call('/api/orders', 'uid:kim')), []); // not an order until paid
  assert.deepEqual(await json(call('/api/stock')), { 5: 2 }); // held meanwhile

  const signature = `signed:${order.razorpayOrderId}|pay_1`;
  assert.equal((await pay(order.id, { paymentId: 'pay_1', signature: 'forged' })).status, 400);
  assert.equal((await pay(order.id, { paymentId: 'pay_1', signature }, 'uid:jay')).status, 404); // not jay's
  const paid = await json(pay(order.id, { paymentId: 'pay_1', signature }));
  assert.deepEqual([paid.status, paid.payment, paid.paid, paid.paymentId, paid.razorpaySignature], ['Placed', 'UPI', true, 'pay_1', signature]);
  assert.ok(paid.paidAt);
  assert.equal((await json(pay(order.id, { paymentId: 'pay_1', signature }))).paidAt, paid.paidAt); // reported twice: recorded once
  assert.deepEqual((await json(call('/api/orders', 'uid:kim'))).map((o) => o.id), [order.id]);

  const closed = await json(place());
  assert.equal((await call(`/api/orders/${closed.id}`, 'uid:kim', { method: 'DELETE' })).status, 204);
  assert.deepEqual(await json(call('/api/stock')), { 5: 2 });
  assert.equal((await call(`/api/orders/${order.id}`, 'uid:kim', { method: 'DELETE' })).status, 404); // paid: not droppable
  assert.equal((await call(`/api/orders/${closed.id}/status`, 'uid:root', { method: 'PATCH', body: { status: 'Shipped' } })).status, 400);
  await setStock('uid:root', 5, null);
});

test('accepts only a Razorpay signature made with the key secret', () => {
  const rzp = createRazorpay({ keyId: 'rzp_test_key', keySecret: 'secret' });
  const signature = createHmac('sha256', 'secret').update('order_1|pay_1').digest('hex');
  assert.equal(rzp.verify('order_1', 'pay_1', signature), true);
  assert.equal(rzp.verify('order_1', 'pay_2', signature), false);
  assert.equal(rzp.verify('order_1', 'pay_1', undefined), false);
  assert.equal(createRazorpay({ keyId: '', keySecret: '' }), null);

  // webhooks: signed over the raw body with the webhook secret, not the API key secret
  const hooked = createRazorpay({ keyId: 'rzp_test_key', keySecret: 'secret', webhookSecret: 'whsec' });
  const body = Buffer.from('{"event":"order.paid"}');
  const hmac = (key) => createHmac('sha256', key).update(body).digest('hex');
  assert.equal(hooked.verifyWebhook(body, hmac('whsec')), true);
  assert.equal(hooked.verifyWebhook(body, hmac('secret')), false);
  assert.equal(hooked.verifyWebhook(body.toString(), hmac('whsec')), false); // parsed or re-encoded: refused
  assert.equal(rzp.verifyWebhook(body, hmac('whsec')), false); // no webhook secret set
});

// Razorpay's webhook: the raw JSON body, signed (the stand-in's way) unless a signature is given
const hook = (event, signature) => {
  const raw = JSON.stringify(event);
  return fetch(`${base}/api/webhooks/razorpay`, { method: 'POST', body: raw, headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': signature ?? `signed:${raw}` } });
};
const orderPaid = (orderId, paymentId) => ({
  entity: 'event',
  event: 'order.paid',
  contains: ['payment', 'order'],
  payload: { payment: { entity: { id: paymentId, order_id: orderId, status: 'captured' } }, order: { entity: { id: orderId, status: 'paid' } } },
});

test('Razorpay’s webhook records payments the app never reported, once each, even after the checkout was closed', async () => {
  const address = await json(call('/api/me/addresses', 'uid:lea', { method: 'POST', body: home }));
  const place = () => json(call('/api/orders', 'uid:lea', { method: 'POST', body: { items: [{ productId: 5, qty: 1 }], addressId: address.id, payment: 'card' } }));
  const close = (order) => call(`/api/orders/${order.id}`, 'uid:lea', { method: 'DELETE' });
  const stock = async () => (await json(call('/api/stock')))[5];

  // the browser closed mid-payment: only Razorpay tells us
  await setStock('uid:root', 5, 1);
  const first = await place();
  assert.equal((await hook(orderPaid(first.razorpayOrderId, 'pay_a'), 'forged')).status, 400);
  assert.equal((await hook(orderPaid(first.razorpayOrderId, 'pay_a'))).status, 200);
  assert.equal((await hook(orderPaid(first.razorpayOrderId, 'pay_a'))).status, 200); // delivered twice
  assert.deepEqual((await json(call('/api/orders', 'uid:lea'))).map((o) => [o.id, o.status, o.paymentId]), [[first.id, 'Placed', 'pay_a']]);
  assert.equal(await stock(), 0); // taken once
  // the app reporting the same payment afterwards gets the placed order
  const reported = await json(call(`/api/orders/${first.id}/pay`, 'uid:lea', { method: 'POST', body: { paymentId: 'pay_a', signature: `signed:${first.razorpayOrderId}|pay_a` } }));
  assert.equal(reported.status, 'Placed');

  // closed the checkout, then approved the UPI request: the order comes back and takes its stock again
  await setStock('uid:root', 5, 1);
  const second = await place();
  await close(second);
  assert.equal(await stock(), 1);
  await hook(orderPaid(second.razorpayOrderId, 'pay_b'));
  await hook(orderPaid(second.razorpayOrderId, 'pay_b'));
  assert.equal(orders.docs.get(second.id).status, 'Placed');
  assert.equal(await stock(), 0);

  // ...unless it sold out meanwhile: then it's cancelled and the money comes back as PresentBox Cash, once
  await setStock('uid:root', 5, 1);
  const third = await place();
  await close(third);
  await setStock('uid:root', 5, 0); // someone else bought it
  await hook(orderPaid(third.razorpayOrderId, 'pay_c'));
  await hook(orderPaid(third.razorpayOrderId, 'pay_c'));
  assert.deepEqual([orders.docs.get(third.id).status, orders.docs.get(third.id).paid], ['Cancelled', true]);
  assert.equal((await json(call('/api/me', 'uid:lea'))).cash, 948);
  assert.equal(await stock(), 0);

  assert.equal((await hook(orderPaid('order_not_ours', 'pay_x'))).status, 200); // acknowledged, ignored
  assert.equal((await hook({ event: 'payment.failed', payload: {} })).status, 200);
  await setStock('uid:root', 5, null);
});

test('a checkout left open gives its stock back after 30 minutes', async () => {
  await setStock('uid:root', 5, 1);
  const address = await json(call('/api/me/addresses', 'uid:max', { method: 'POST', body: home }));
  const order = await json(call('/api/orders', 'uid:max', { method: 'POST', body: { items: [{ productId: 5, qty: 1 }], addressId: address.id, payment: 'upi' } }));

  assert.equal(await app.locals.releaseAbandoned(), 0); // still paying
  orders.docs.get(order.id).createdAt = new Date(Date.now() - 31 * 60_000);
  assert.equal(await app.locals.releaseAbandoned(), 1);
  assert.equal(orders.docs.get(order.id).status, 'Payment cancelled');
  assert.deepEqual(await json(call('/api/stock')), { 5: 1 });
  assert.equal(await app.locals.releaseAbandoned(), 0); // released once
  await setStock('uid:root', 5, null);
});

test('saves UPI IDs and wallets per user, never cards, and keeps one default', async () => {
  const methods = () => json(call('/api/me/payment-methods', 'uid:nia'));
  const save = (body) => call('/api/me/payment-methods', 'uid:nia', { method: 'POST', body });

  assert.deepEqual(await methods(), []);
  for (const bad of [{ type: 'upi', vpa: 'not-an-id' }, { type: 'wallet', provider: 'Bitcoin', phone: '9876543210' }, { type: 'wallet', provider: 'Paytm', phone: '123' }, { type: 'card', number: '4111111111111111' }]) {
    assert.equal((await save(bad)).status, 400);
  }
  const upi = await json(save({ type: 'upi', vpa: ' Nia@OkICICI ', role: 'admin' }));
  assert.deepEqual({ ...upi, id: 'x' }, { id: 'x', type: 'upi', vpa: 'nia@okicici' }); // trimmed, lower-cased, extras dropped
  assert.equal((await save({ type: 'upi', vpa: 'nia@okicici' })).status, 409);
  const paytm = await json(save({ type: 'wallet', provider: 'Paytm', phone: '9876543210', makeDefault: true }));
  assert.deepEqual((await methods()).map((m) => [m.id, m.isDefault]), [[upi.id, false], [paytm.id, true]]);
  assert.deepEqual(await json(call('/api/me/payment-methods', 'uid:otto')), []); // only nia's

  assert.equal((await call('/api/me/payment-methods/default', 'uid:nia', { method: 'PUT', body: { id: 'nope' } })).status, 404);
  assert.equal((await call('/api/me/payment-methods/default', 'uid:nia', { method: 'PUT', body: { id: upi.id } })).status, 204);
  assert.deepEqual((await methods()).map((m) => m.isDefault), [true, false]);
  assert.equal((await call(`/api/me/payment-methods/${upi.id}`, 'uid:otto', { method: 'DELETE' })).status, 404);
  assert.equal((await call(`/api/me/payment-methods/${upi.id}`, 'uid:nia', { method: 'DELETE' })).status, 204);
  assert.deepEqual((await methods()).map((m) => [m.id, m.isDefault]), [[paytm.id, true]]); // the default moves on
});

test('keeps the cart and wishlist per user, ids only', async () => {
  assert.deepEqual(await json(call('/api/me/cart', 'uid:gina')), { cart: [], wishlist: [] });
  const save = (body) => call('/api/me/cart', 'uid:gina', { method: 'PUT', body });

  assert.equal((await save({ cart: [{ productId: 5, qty: 100 }], wishlist: [] })).status, 400);
  assert.equal((await save({ cart: [], wishlist: ['5'] })).status, 400);
  assert.equal((await save({ cart: [{ productId: 5, qty: 2, product: { price: 1 } }], wishlist: [25] })).status, 204);
  assert.deepEqual(await json(call('/api/me/cart', 'uid:gina')), { cart: [{ productId: 5, qty: 2 }], wishlist: [25] });
  assert.deepEqual(await json(call('/api/me/cart', 'uid:hank')), { cart: [], wishlist: [] });
});

test('allows CORS only from configured web origins', async () => {
  const allowed = await call('/api/me', null, { method: 'OPTIONS', origin: 'http://localhost:5173' });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.match(allowed.headers.get('access-control-allow-methods'), /PUT/);
  const other = await call('/api/me', null, { method: 'OPTIONS', origin: 'https://evil.example' });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
});
