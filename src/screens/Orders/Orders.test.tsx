import React from 'react';
import { act, render, renderHook, screen, userEvent } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import Orders from './Orders';
import { addAddress, placeOrder, type Order } from '../../api'; // the in-memory fake (jest.setup.js)
import { shop, useShop } from '../../store';
import page from '../../mocks/productPage.json';

const riya = { uid: 'u1', name: 'Riya', email: 'riya@example.com' };
const home = { label: 'Home' as const, name: 'Riya', phone: '9876543210', line: '12 MG Road', city: 'Pune', pincode: '411001' };
const lamp = page.data.find((p) => p.id === 25)!; // INR 1,499
const clips = page.data.find((p) => p.id === 28)!; // INR 499

// signs riya in and places one order: the lamp and two photo clips
async function ordered() {
  let order!: Order;
  await act(async () => {
    shop.signIn(riya);
    const address = await addAddress(home);
    order = await placeOrder({ items: [{ productId: lamp.id, qty: 1 }, { productId: clips.id, qty: 2 }], addressId: address.id, payment: 'cod' });
  });
  return order;
}
const shortId = (order: Order) => order.id.slice(0, 8).toUpperCase(); // as the screen shows it

describe('Orders screen', () => {
  it('asks a signed-out visitor to sign in', async () => {
    await render(<Orders />);
    expect(screen.getByText('Sign in to see your orders')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Unlock the full experience')).toBeOnTheScreen();
  });

  it("lists the account's orders with status, items and the server's total", async () => {
    const order = await ordered();
    await render(<Orders />);
    expect(await screen.findByLabelText(`Order ${shortId(order)}, Placed`)).toBeOnTheScreen();
    expect(screen.getByText(`Qty 2 · INR 499`)).toBeOnTheScreen();
    expect(screen.getByText('Total INR 2,497')).toBeOnTheScreen(); // 1,499 + 2 × 499, free delivery
  });

  it('opens an ordered gift and the order’s details, and buys a whole order again', async () => {
    const order = await ordered();
    const user = userEvent.setup();
    await render(<Orders />);
    await user.press(await screen.findByRole('button', { name: `View ${lamp.name}` }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('ProductDetail', { id: lamp.id });
    await user.press(screen.getByRole('button', { name: `View details of order ${shortId(order)}` }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('OrderDetail', { id: order.id });

    await user.press(screen.getByRole('button', { name: `Buy order ${shortId(order)} again` }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('Cart');
    // last: renderHook replaces what `screen` queries
    expect((await renderHook(() => useShop())).result.current.cart).toEqual([
      { product: lamp, qty: 1 },
      { product: clips, qty: 2 },
    ]);
  });
});
