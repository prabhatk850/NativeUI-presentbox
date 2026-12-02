import { cartCount, shop, useShop } from './';
import { renderHook } from '@testing-library/react-native';
import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import page from '../mocks/productPage.json';

const [a, b] = page.data;
const state = async () => (await renderHook(() => useShop())).result.current;
const device = createAsyncStorage('presentbox'); // the same in-memory storage the store saves to
// what the store saved for that account, null when nothing was saved
const saved = async (uid: string) => {
  const raw = await device.getItem(`shop:${uid}`);
  return raw && JSON.parse(raw).state;
};

// each test uses its own uids: the mock device storage lives for the whole file
describe('accounts', () => {
  it('gives every account, and the signed-out guest, its own cart and wishlist', async () => {
    await shop.loadAccount('alice');
    shop.addToCart(a);
    shop.toggleWishlist(a);

    await shop.loadAccount(null); // alice signs out
    expect((await state()).cart).toEqual([]);
    expect((await state()).wishlist).toEqual([]);

    await shop.loadAccount('bob'); // a different account signs in
    expect((await state()).cart).toEqual([]);
    shop.addToCart(b, 2);

    await shop.loadAccount('alice');
    expect((await state()).cart).toEqual([{ product: a, qty: 1 }]);
    expect((await state()).wishlist).toEqual([a]);
    await shop.loadAccount('bob');
    expect((await state()).cart).toEqual([{ product: b, qty: 2 }]);
  });

  it('saves only once an account is loaded, and never the user', async () => {
    shop.addToCart(a); // no account loaded yet
    expect(await saved('guest')).toBeNull();

    await shop.loadAccount('carol');
    shop.addToCart(b, 2);
    shop.signIn({ uid: 'carol', name: 'Carol', email: 'carol@example.com' });
    expect(await saved('carol')).toEqual(expect.objectContaining({ cart: [{ product: b, qty: 2 }] }));
    expect(await saved('carol')).not.toHaveProperty('user');
  });

  it("brings the guest's cart and wishlist into the account at sign-in", async () => {
    await shop.loadAccount('frank');
    shop.addToCart(a); // already in frank's cart
    await shop.loadAccount(null); // frank signs out, then shops as a guest
    shop.addToCart(a);
    shop.addToCart(b);
    shop.toggleWishlist(b);

    await shop.loadAccount('frank'); // signs in at checkout
    expect((await state()).cart).toEqual([{ product: a, qty: 2 }, { product: b, qty: 1 }]);
    expect((await state()).wishlist).toEqual([b]);
    await shop.loadAccount(null); // the guest cart was moved, not copied
    expect((await state()).cart).toEqual([]);
  });

  it("takes the server's cart over this device's, and keeps the device's when the server can't be reached", async () => {
    await shop.loadAccount('ivan');
    shop.addToCart(a); // this device's copy
    await shop.loadAccount(null);

    await shop.loadAccount('ivan', async () => ({ cart: [{ product: b, qty: 4 }], wishlist: [a] }));
    expect((await state()).cart).toEqual([{ product: b, qty: 4 }]);
    expect((await saved('ivan')).cart).toEqual([{ product: b, qty: 4 }]); // and kept on the device
    await shop.loadAccount(null);

    jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
    await shop.loadAccount('ivan', () => Promise.reject(new Error('offline')));
    expect((await state()).cart).toEqual([{ product: b, qty: 4 }]);
  });

  it("never saves one account's cart into another's while switching", async () => {
    await shop.loadAccount('dave');
    shop.addToCart(a);
    const switching = shop.loadAccount('erin');
    shop.addToCart(b); // lands while erin's bucket is still loading
    await switching;

    expect((await state()).cart).toEqual([]);
    expect(await saved('erin')).toBeNull();
    expect((await saved('dave')).cart).toEqual([{ product: a, qty: 1 }]);
  });
});

describe('shop store', () => {
  it('adds to cart, stacks quantity and removes at zero', async () => {
    shop.addToCart(a);
    shop.addToCart(a);
    shop.addToCart(b);
    expect(cartCount(await state())).toBe(3);

    shop.setQty(a.id, 0);
    expect((await state()).cart.map((l) => l.product.id)).toEqual([b.id]);
  });

  it('toggles the wishlist', async () => {
    shop.toggleWishlist(a);
    expect((await state()).wishlist).toEqual([a]);
    shop.toggleWishlist(a);
    expect((await state()).wishlist).toEqual([]);
  });

});

describe('recent searches', () => {
  it('keeps the last five, newest first, without duplicates', async () => {
    for (const q of ['a', 'b', 'c', 'd', 'e', 'f', 'B ']) shop.addRecentSearch(q);
    expect((await state()).recentSearches).toEqual(['B', 'f', 'e', 'd', 'c']);
  });
});
