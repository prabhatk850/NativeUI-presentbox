import React from 'react';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import OrderDetail from './OrderDetail';
import { addAddress, placeOrder, type Order, type PaymentMethod } from '../../api'; // the in-memory fake (jest.setup.js)
import { resetApi } from '../../mocks/api';
import { shop } from '../../store';
import page from '../../mocks/productPage.json';

const home = { label: 'Home' as const, name: 'Riya', phone: '9876543210', line: '12 MG Road', city: 'Pune', pincode: '411001' };
const lamp = page.data.find((p) => p.id === 25)!; // INR 1,499
const clips = page.data.find((p) => p.id === 28)!; // INR 499

// signs riya in and places one order: the lamp and two photo clips (INR 2,497, free delivery)
async function ordered(payment: PaymentMethod = 'cod') {
  let order!: Order;
  await act(async () => {
    shop.signIn({ uid: 'u1', name: 'Riya', email: 'riya@example.com' });
    const address = await addAddress(home);
    order = await placeOrder({ items: [{ productId: lamp.id, qty: 1 }, { productId: clips.id, qty: 2 }], addressId: address.id, payment });
  });
  return order;
}

describe('Order detail screen', () => {
  it('shows progress, gifts, the bill, the address and the payment', async () => {
    const order = await ordered();
    await render(<OrderDetail id={order.id} />);
    expect(await screen.findByRole('header', { name: `Order ${order.id.slice(0, 8).toUpperCase()}` })).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Placed on \d+ \w+ \d{4}$/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Shipped: not yet')).toBeOnTheScreen();

    expect(screen.getByText('Qty 2 × INR 499')).toBeOnTheScreen();
    expect(screen.getByLabelText('Subtotal INR 2,497')).toBeOnTheScreen();
    expect(screen.getByLabelText('Delivery Free')).toBeOnTheScreen();
    expect(screen.getByLabelText('Total INR 2,497')).toBeOnTheScreen();

    expect(screen.getByText('12 MG Road')).toBeOnTheScreen();
    expect(screen.getByText('Phone 9876543210')).toBeOnTheScreen();
    expect(screen.getByText('Pay INR 2,497 when it arrives')).toBeOnTheScreen();
    expect(screen.getByText(`Order ID ${order.id}`)).toBeOnTheScreen();
  });

  it('dates each step from the status updates and shows the latest note', async () => {
    const order = await ordered();
    const shipped = { status: 'Shipped' as const, note: 'Arriving by Sat', at: '2026-10-15T09:00:00.000Z' };
    resetApi({ orders: [{ ...order, status: 'Shipped', statusNote: shipped.note, history: [shipped] }] });
    await render(<OrderDetail id={order.id} />);
    expect(await screen.findByLabelText('Shipped on 15 Oct 2026')).toBeOnTheScreen();
    expect(screen.getByLabelText('Delivered: not yet')).toBeOnTheScreen();
    expect(screen.getByText('Arriving by Sat')).toBeOnTheScreen();
  });

  it('says a cancelled order paid with PresentBox Cash was refunded', async () => {
    resetApi({ cash: 5000 });
    const order = await ordered('cash');
    resetApi({ orders: [{ ...order, status: 'Cancelled', history: [{ status: 'Cancelled', note: null, at: '2026-10-16T09:00:00.000Z' }] }] });
    await render(<OrderDetail id={order.id} />);
    expect(await screen.findByText('Cancelled on 16 Oct 2026')).toBeOnTheScreen();
    expect(screen.getByText('Refunded INR 2,497 as PresentBox Cash')).toBeOnTheScreen();
  });

  it('opens a gift, buys the order again and leads to help', async () => {
    const order = await ordered();
    const user = userEvent.setup();
    await render(<OrderDetail id={order.id} />);
    await user.press(await screen.findByRole('button', { name: `View ${lamp.name}` }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('ProductDetail', { id: lamp.id });
    await user.press(screen.getByRole('button', { name: 'Buy again' }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('Cart');
    await user.press(screen.getByRole('button', { name: 'Need help?' }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('Help');
  });

  it('says when the order isn’t this account’s', async () => {
    await render(<OrderDetail id="someone-elses" />);
    expect(screen.getByText('We couldn’t find this order')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Your orders' }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('Orders');
  });
});
