import { auth } from '../config/firebase';
import { getCart, saveCart } from '../api'; // the in-memory fake (jest.setup.js)
import { pullCart, watchCartSync } from './cartSync';
import { shop } from '../store';
import page from '../mocks/productPage.json';

const [a, b] = page.data;
const signedInAs = (uid: string | null) => Object.assign(auth, { currentUser: uid && { uid } });

describe('cart sync', () => {
  beforeEach(() => {
    process.env.API_URL = 'http://api.test';
    jest.useFakeTimers();
  });
  afterEach(() => {
    delete process.env.API_URL;
    jest.useRealTimers();
    signedInAs(null);
  });

  it("reads the account's saved ids back as today's products, dropping gifts no longer sold", async () => {
    await saveCart({ cart: [{ productId: a.id, qty: 2 }, { productId: 99999, qty: 1 }], wishlist: [b.id, 99999] });
    expect(await pullCart()).toEqual({ cart: [{ product: a, qty: 2 }], wishlist: [b] });
  });

  it('saves changes to the signed-in account, never for a guest or into an account switched to meanwhile', async () => {
    const stop = watchCartSync();
    await shop.loadAccount('u1');
    signedInAs('u1');
    shop.addToCart(a, 3);
    shop.toggleWishlist(b);
    jest.advanceTimersByTime(500);
    expect(await getCart()).toEqual({ cart: [{ productId: a.id, qty: 3 }], wishlist: [b.id] });

    shop.addToCart(b); // the account changes before this save goes out
    signedInAs('u2');
    jest.advanceTimersByTime(500);
    expect((await getCart()).cart).toEqual([{ productId: a.id, qty: 3 }]);

    await shop.loadAccount(null); // a guest's cart stays on the device
    signedInAs(null);
    shop.addToCart(b);
    jest.advanceTimersByTime(500);
    expect((await getCart()).cart).toEqual([{ productId: a.id, qty: 3 }]);
    stop();
  });
});
