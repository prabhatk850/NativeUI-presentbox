import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import type { Product } from '../utils';

// Client state (Zustand): signed-in user, wishlist, cart, chosen delivery address and recent searches, shared by
// the header, product cards, modals and cart screen. Server data (CMS, saved addresses, orders) is TanStack Query,
// see src/queries.
//   read a slice:  const user = useShop((s) => s.user);  const count = useShop(cartCount);
//   change it:     shop.addToCart(p)  (works anywhere: components, services, tests)
// A selector re-renders its component only when that slice changes; never return a new object/array from one.
// Every account has its own copy, saved on the device (AsyncStorage: IndexedDB on web) under "shop:<uid>";
// signed out uses "shop:guest". The auth listener calls shop.loadAccount on each sign-in / sign-out, which swaps
// the whole copy in. A signed-in account's cart and wishlist also live on the server (src/services/cartSync).
// ponytail: cart and wishlist keep a snapshot of each product; once CMS prices change often, read the product
// from productsQuery instead, so a saved cart always shows today's price (orders are always priced by the server).

export type CartLine = { product: Product; qty: number };
export type User = { uid: string; name: string; email: string };
export type ShopState = {
  user: User | null;
  wishlist: Product[];
  cart: CartLine[];
  selectedAddressId: string | null; // picked from the account's saved addresses (useDeliveryAddress in src/queries)
  recentSearches: string[];
};
type CartAndWishlist = Pick<ShopState, 'cart' | 'wishlist'>;

const EMPTY: ShopState = { user: null, wishlist: [], cart: [], selectedAddressId: null, recentSearches: [] };
const accountKey = (uid: string | null) => `shop:${uid ?? 'guest'}`;

// Saving is paused until an account's copy is in memory (loadedKey), so a change made mid-switch can never
// write one account's cart into another account's.
const device = createAsyncStorage('presentbox');
let loadedKey: string | null = null;
let loadedUid: string | null = null;
let switches = 0;
const accountStorage: StateStorage = {
  getItem: (key) => device.getItem(key),
  setItem: (key, value) => (key === loadedKey ? device.setItem(key, value) : undefined),
  removeItem: (key) => device.removeItem(key),
};

export const useShop = create<ShopState>()(
  persist((): ShopState => EMPTY, {
    name: accountKey(null),
    storage: createJSONStorage(() => accountStorage),
    skipHydration: true, // nothing loads until the auth listener says whose copy it is
    // everything but the user, which Firebase restores on start (services/authService)
    partialize: ({ wishlist, cart, selectedAddressId, recentSearches }) => ({ wishlist, cart, selectedAddressId, recentSearches }),
    // a new account starts empty: nothing from the previous account carries over
    merge: (saved, current) => ({ ...EMPTY, ...(saved as Partial<ShopState>), user: current.user }),
  }),
);

const set = useShop.setState; // merges, like React's setState for classes
const get = useShop.getState;

export const shop = {
  // called by the Firebase auth listener (services/authService); screens sign in / out through that service
  signIn(user: User) {
    set({ user });
  },
  signOut() {
    set({ user: null });
  },
  // the signed-in account whose copy is in memory; null for the guest or mid-switch (used by services/cartSync)
  loadedAccount: () => loadedUid,
  // Swaps in this account's cart, wishlist, delivery address and searches (null = signed out, the guest copy).
  // fromServer, when given, returns the account's cart and wishlist saved on the server; they win over this
  // device's copy (offline: the device's copy stays). Signing in from the guest copy then adds the guest's cart
  // and wishlist to the account (checkout asks a guest to sign in, and their picks must survive that).
  async loadAccount(uid: string | null, fromServer?: () => Promise<CartAndWishlist>) {
    const key = accountKey(uid);
    const guest = uid && loadedKey === accountKey(null) ? get() : null;
    const token = ++switches;
    loadedKey = loadedUid = null;
    useShop.persist.setOptions({ name: key });
    await useShop.persist.rehydrate();
    const remote =
      fromServer &&
      (await fromServer().catch((e: Error) => {
        console.warn('Could not load the saved cart, showing this device’s copy:', e.message);
        return null;
      }));
    if (token !== switches) return; // a newer switch started meanwhile: it resumes saving instead
    if (remote) set(remote);
    loadedKey = key;
    loadedUid = uid;
    if (remote) set({}); // now that saving has resumed: keep the server's copy on the device too
    if (guest && (guest.cart.length || guest.wishlist.length)) {
      guest.cart.forEach((l) => shop.addToCart(l.product, l.qty));
      guest.wishlist.forEach((p) => get().wishlist.some((w) => w.id === p.id) || shop.toggleWishlist(p));
      device.removeItem(accountKey(null)); // moved, so signing out shows an empty guest cart
    }
  },
  toggleWishlist(p: Product) {
    const { wishlist } = get();
    const has = wishlist.some((w) => w.id === p.id);
    set({ wishlist: has ? wishlist.filter((w) => w.id !== p.id) : [...wishlist, p] });
  },
  addToCart(p: Product, qty = 1) {
    const { cart } = get();
    const line = cart.find((l) => l.product.id === p.id);
    set({ cart: line ? cart.map((l) => (l === line ? { ...l, qty: l.qty + qty } : l)) : [...cart, { product: p, qty }] });
  },
  // qty 0 removes the line
  setQty(productId: number, qty: number) {
    const { cart } = get();
    set({ cart: qty > 0 ? cart.map((l) => (l.product.id === productId ? { ...l, qty } : l)) : cart.filter((l) => l.product.id !== productId) });
  },
  // after an order is placed
  clearCart() {
    set({ cart: [] });
  },
  selectAddress(id: string) {
    set({ selectedAddressId: id });
  },
  // newest first, no duplicates, last 5
  addRecentSearch(query: string) {
    const q = query.trim();
    if (!q) return;
    set({ recentSearches: [q, ...get().recentSearches.filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, 5) });
  },
  clearRecentSearches() {
    set({ recentSearches: [] });
  },
  // tests and stories: an empty store with no account loaded, so nothing is saved to the device
  reset() {
    switches++;
    loadedKey = loadedUid = null;
    useShop.persist.setOptions({ name: accountKey(null) });
    set(EMPTY);
  },
};

// selector: useShop(cartCount)
export const cartCount = (s: ShopState) => s.cart.reduce((n, l) => n + l.qty, 0);
