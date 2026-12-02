import { getCart, saveCart, type SavedCart } from '../api';
import { getProducts } from '../cms';
import { auth } from '../config/firebase';
import { shop, useShop, type ShopState } from '../store';

// A signed-in account's cart and wishlist also live on the server, as product ids, so every device shows the same
// ones. The device copy (src/store) still shows them instantly and offline.
// ponytail: last write wins; two devices editing the same cart at the same moment keep the later edit.

// the server's ids → today's products from the catalog; gifts no longer sold drop out
export async function pullCart(): Promise<Pick<ShopState, 'cart' | 'wishlist'>> {
  const [saved, catalog] = await Promise.all([getCart(), getProducts()]);
  const byId = new Map(catalog.data.map((p) => [p.id, p]));
  return {
    cart: saved.cart.flatMap(({ productId, qty }) => {
      const product = byId.get(productId);
      return product ? [{ product, qty }] : [];
    }),
    wishlist: saved.wishlist.flatMap((id) => byId.get(id) ?? []),
  };
}

const toSaved = ({ cart, wishlist }: ShopState): SavedCart => ({
  cart: cart.map((l) => ({ productId: l.product.id, qty: l.qty })),
  wishlist: wishlist.map((p) => p.id),
});

// Saves each cart / wishlist change of the loaded account to the server, half a second after the last one.
// Started by App next to the auth listener; returns the unsubscribe.
export function watchCartSync() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = useShop.subscribe((state, prev) => {
    if (state.cart === prev.cart && state.wishlist === prev.wishlist) return;
    clearTimeout(timer);
    const uid = shop.loadedAccount(); // null for the guest and mid-switch: nothing to save
    if (!uid || !process.env.API_URL) return;
    const saved = toSaved(state);
    timer = setTimeout(() => {
      if (auth.currentUser?.uid !== uid) return; // signed out or switched meanwhile: never save into another account
      saveCart(saved).catch((e: Error) => console.warn('Could not save the cart to your account:', e.message));
    }, 500);
  });
  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}
