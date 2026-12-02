// In-memory stand-in for the account API (src/api): the same functions, with the server's pricing, delivery and
// stock rules. Jest (jest.setup.js) and Storybook (.storybook/main.js) use it instead of the real server, so tests
// and stories need no network. Seed data the way the app does, e.g. `await addAddress(home)`; resetApi() empties
// it, and takes what has no function of its own (past orders, stock, the signed-in user's role and PresentBox Cash,
// whether online payments are set up). Online payments skip Razorpay's signature check, server/src/app.test.js covers it.
import type { Address, NewAddress, NewOrder, NewPaymentMethod, Order, PaymentMethod, PlacedOrder, Profile, Role, SavedCart, Stock } from '../api';
import { ApiError } from '../api/ApiError';
import { DELIVERY_FEE, FREE_DELIVERY_FROM, priceValue } from '../utils';
import productPage from './productPage.json';

export { ApiError };

let addresses: Address[] = [];
let orders: Order[] = [];
let saved: SavedCart = { cart: [], wishlist: [] };
let stock: Stock = {};
let role: Role = 'customer';
let cash = 0;
let onlinePayments = true;
let nextId = 1;
let paymentMethods: (NewPaymentMethod & { id: string })[] = [];
let defaultPaymentMethod: string | null = null;

const PAYMENTS: Record<PaymentMethod, string> = { upi: 'UPI', card: 'Card', wallet: 'Wallet', paylater: 'Pay Later', cash: 'PresentBox Cash', cod: 'Cash on delivery' };
const putBack = (items: { productId: number; qty: number }[]) => items.forEach(({ productId, qty }) => stock[productId] !== undefined && (stock[productId] += qty));

export function resetApi(seed: { orders?: Order[]; stock?: Stock; role?: Role; cash?: number; onlinePayments?: boolean } = {}) {
  addresses = [];
  orders = seed.orders ?? [];
  saved = { cart: [], wishlist: [] };
  stock = { ...seed.stock };
  role = seed.role ?? 'customer';
  cash = seed.cash ?? 0;
  onlinePayments = seed.onlinePayments ?? true;
  nextId = 1;
  paymentMethods = [];
  defaultPaymentMethod = null;
}

export const getMe = async (): Promise<Profile> => ({ uid: 'me', email: 'me@example.com', role, createdAt: new Date(0).toISOString(), cash, onlinePayments });

export const getStock = async () => ({ ...stock });
export async function setStock(productId: number, value: number | null) {
  if (value === null) delete stock[productId];
  else stock[productId] = value;
  return { productId, stock: value };
}

export const getAddresses = async () => addresses;
export async function addAddress(address: NewAddress) {
  const added = { ...address, id: `address-${nextId++}` };
  addresses = [...addresses, added];
  return added;
}
export async function removeAddress(id: string) {
  addresses = addresses.filter((a) => a.id !== id);
}

export const getOrders = async () => orders.filter((o) => o.status !== 'Awaiting payment');
export async function placeOrder({ items, addressId, payment }: NewOrder): Promise<PlacedOrder> {
  const address = addresses.find((a) => a.id === addressId);
  if (!address) throw new ApiError(400, 'addressId must be one of your saved addresses');
  const short = items.find(({ productId, qty }) => stock[productId] !== undefined && stock[productId] < qty);
  if (short) {
    const { name } = productPage.data.find((p) => p.id === short.productId)!;
    const left = stock[short.productId];
    throw new ApiError(409, left ? `Only ${left} left of ${name}` : `${name} is out of stock`);
  }
  const lines = items.map(({ productId, qty }) => {
    const p = productPage.data.find((x) => x.id === productId)!;
    return { productId, qty, name: p.name, price: priceValue(p.price), img: p.img };
  });
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const delivery = subtotal >= FREE_DELIVERY_FROM ? 0 : DELIVERY_FEE;
  const total = subtotal + delivery;
  const online = !['cash', 'cod'].includes(payment);
  if (payment === 'cash' && cash < total) throw new ApiError(402, 'Not enough PresentBox Cash for this order');
  if (payment === 'cash') cash -= total;
  putBack(items.map(({ productId, qty }) => ({ productId, qty: -qty }))); // take the stock
  const order: PlacedOrder = {
    id: `order-${nextId++}`,
    items: lines,
    subtotal,
    delivery,
    total,
    address,
    payment: PAYMENTS[payment],
    status: online ? 'Awaiting payment' : 'Placed',
    paid: payment === 'cash',
    paidAt: payment === 'cash' ? new Date().toISOString() : null,
    statusNote: null,
    createdAt: new Date().toISOString(),
  };
  orders = [order, ...orders];
  return online ? { ...order, razorpay: { keyId: 'rzp_test_fake', orderId: `order_rzp_${order.id}`, amount: total * 100 } } : order;
}
export async function payOrder(id: string, { paymentId }: { paymentId: string }) {
  const order = orders.find((o) => o.id === id && o.status === 'Awaiting payment');
  if (!order) throw new ApiError(404, 'No order is waiting for this payment');
  Object.assign(order, { status: 'Placed', paid: true, paidAt: new Date().toISOString(), paymentId });
  return order;
}
export async function dropOrder(id: string) {
  const order = orders.find((o) => o.id === id && o.status === 'Awaiting payment');
  if (!order) throw new ApiError(404, 'No order is waiting for payment');
  putBack(order.items);
  orders = orders.filter((o) => o !== order);
}

export const getCart = async () => saved;
export async function saveCart(cart: SavedCart) {
  saved = cart;
}

// (the server's checks, e.g. no duplicates, are left to server/src/app.test.js)
export async function getPaymentMethods() {
  const defaultId = paymentMethods.some((m) => m.id === defaultPaymentMethod) ? defaultPaymentMethod : paymentMethods[0]?.id;
  return paymentMethods.map((m) => ({ ...m, isDefault: m.id === defaultId }));
}
export async function savePaymentMethod({ makeDefault, ...method }: NewPaymentMethod & { makeDefault?: boolean }) {
  const added = { ...method, id: `method-${nextId++}` };
  paymentMethods = [...paymentMethods, added];
  if (makeDefault) defaultPaymentMethod = added.id;
  return added;
}
export async function setDefaultPaymentMethod(id: string) {
  defaultPaymentMethod = id;
}
export async function removePaymentMethod(id: string) {
  paymentMethods = paymentMethods.filter((m) => m.id !== id);
}
