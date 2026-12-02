// Account API: the PresentBox server (server/), one function per endpoint, each resolving to the response body.
// Site content comes from Contentful, see src/cms. Jest and Storybook swap this module for the in-memory fake in
// src/mocks/api.ts.
import { auth } from '../config/firebase';
import { ApiError } from './ApiError';

export { ApiError };

// Sends the signed-in user's Firebase ID token; the server verifies it and takes the uid from it,
// so never put a uid in a request yourself. Failures throw ApiError with the server's message.
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await auth.currentUser?.getIdToken(); // Firebase refreshes it before it expires
  const res = await fetch(`${process.env.API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body?.error ?? `${init.method ?? 'GET'} ${path} failed with ${res.status}`);
  }
  return (res.status === 204 ? undefined : res.json()) as Promise<T>;
}
const send = <T>(method: string, path: string, body?: unknown) => apiFetch<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export type Role = 'customer' | 'admin';
// cash: PresentBox Cash balance in rupees; onlinePayments: whether the server can take UPI, cards, wallets and Pay Later
export type Profile = { uid: string; email: string | null; role: Role; createdAt: string; cash: number; onlinePayments: boolean };
// the first call after sign-up creates the user's MongoDB profile, as a customer
export const getMe = () => apiFetch<Profile>('/api/me');

export type AddressLabel = 'Home' | 'Work' | 'Other';
export type Address = { id: string; label: AddressLabel; name: string; phone: string; line: string; city: string; pincode: string };
export type NewAddress = Omit<Address, 'id'>;
export const getAddresses = () => apiFetch<Address[]>('/api/me/addresses');
export const addAddress = (address: NewAddress) => send<Address>('POST', '/api/me/addresses', address);
export const removeAddress = (id: string) => send<void>('DELETE', `/api/me/addresses/${encodeURIComponent(id)}`);

// Prices are whole rupees, set by the server from the catalog; each line keeps the product as it was when ordered.
export type OrderLine = { productId: number; qty: number; name: string; price: number; img: string };
export type OrderStatus = 'Awaiting payment' | 'Placed' | 'Shipped' | 'Delivered' | 'Cancelled';
export type Order = {
  id: string;
  items: OrderLine[];
  subtotal: number;
  delivery: number;
  total: number;
  address: Address;
  payment: string; // as shown: 'UPI', 'Cash on delivery', …
  status: OrderStatus;
  statusNote: string | null;
  createdAt: string; // ISO timestamp
  // missing on orders placed before payments were tracked
  paid?: boolean; // COD: once delivered; PresentBox Cash: at once; online: once Razorpay confirms
  paidAt?: string | null;
  paymentId?: string; // Razorpay's, for support
  history?: { status: OrderStatus; note: string | null; at: string }[]; // status changes after placing, oldest first
};
// cash = PresentBox Cash. upi, card, wallet and paylater are paid in Razorpay's checkout (services/razorpay).
export type PaymentMethod = 'upi' | 'card' | 'wallet' | 'paylater' | 'cash' | 'cod';
export type NewOrder = { items: { productId: number; qty: number }[]; addressId: string; payment: PaymentMethod };
// An online payment's order comes back 'Awaiting payment' with what Razorpay's checkout needs (amount in paise).
// It's placed once payOrder sends Razorpay's signed response; dropOrder gives up on it and its stock goes back.
export type PlacedOrder = Order & { razorpay?: { keyId: string; orderId: string; amount: number } };
export type RazorpayPayment = { paymentId: string; signature: string };
export const getOrders = () => apiFetch<Order[]>('/api/orders');
export const placeOrder = (order: NewOrder) => send<PlacedOrder>('POST', '/api/orders', order);
export const payOrder = (id: string, payment: RazorpayPayment) => send<Order>('POST', `/api/orders/${encodeURIComponent(id)}/pay`, payment);
export const dropOrder = (id: string) => send<void>('DELETE', `/api/orders/${encodeURIComponent(id)}`);

// The signed-in account's cart and wishlist, as product ids: the same on every device.
export type SavedCart = { cart: { productId: number; qty: number }[]; wishlist: number[] };
export const getCart = () => apiFetch<SavedCart>('/api/me/cart');
export const saveCart = (saved: SavedCart) => send<void>('PUT', '/api/me/cart', saved);

// Stock per product id, for tracked products only: a product missing here isn't tracked (unlimited).
// Readable by anyone; only admins change it. stock null stops tracking a product.
export type Stock = Record<number, number>;
export const getStock = () => apiFetch<Stock>('/api/stock');
export const setStock = (productId: number, stock: number | null) => send<{ productId: number; stock: number | null }>('PUT', `/api/inventory/${productId}`, { stock });

// Saved UPI IDs and wallets, picked first at checkout. Never cards: RBI rules let only card networks, banks and
// tokenisation services keep card numbers, so cards are paid in Razorpay's window. Wallet providers: WALLETS in utils.
export type NewPaymentMethod = { type: 'upi'; vpa: string } | { type: 'wallet'; provider: string; phone: string };
export type SavedPaymentMethod = NewPaymentMethod & { id: string; isDefault: boolean }; // default: picked last, else the first
export const getPaymentMethods = () => apiFetch<SavedPaymentMethod[]>('/api/me/payment-methods');
export const savePaymentMethod = (method: NewPaymentMethod & { makeDefault?: boolean }) => send<NewPaymentMethod & { id: string }>('POST', '/api/me/payment-methods', method);
export const setDefaultPaymentMethod = (id: string) => send<void>('PUT', '/api/me/payment-methods/default', { id });
export const removePaymentMethod = (id: string) => send<void>('DELETE', `/api/me/payment-methods/${encodeURIComponent(id)}`);
