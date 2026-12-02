import React from 'react';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import Checkout from './Checkout';
import { addAddress, getMe, getOrders, getStock } from '../../api'; // the in-memory fake (jest.setup.js)
import { resetApi } from '../../mocks/api';
import { payWithRazorpay } from '../../services/razorpay';
import { shop } from '../../store';
import page from '../../mocks/productPage.json';

// Razorpay's checkout window is a web script; each test says how the shopper leaves it
jest.mock('../../services/razorpay', () => ({ ONLINE_PAYMENTS: true, payWithRazorpay: jest.fn() }));
beforeEach(() => jest.mocked(payWithRazorpay).mockReset());

const bar = page.data.find((p) => p.name === 'Matcha White Chocolate Bar')!; // INR 449
const home = { label: 'Home' as const, name: 'Riya', phone: '9876543210', line: '12 MG Road', city: 'Pune', pincode: '411001' };
// signed in, 2 bars (INR 898 + 49 delivery = 947) and a saved address
const ready = () =>
  act(async () => {
    shop.signIn({ uid: 'u1', name: 'Riya', email: 'riya@example.com' });
    shop.addToCart(bar, 2);
    await addAddress(home);
  });
const method = (name: string) => screen.findByRole('radio', { name: new RegExp(`^${name},`) });

describe('Checkout screen', () => {
  it('needs gifts and an address first', async () => {
    await render(<Checkout />);
    expect(screen.getByText(/Nothing to pay for yet/)).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Go to cart' }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('Cart');
  });

  it('offers every way to pay, and places a cash-on-delivery order', async () => {
    await ready();
    const user = userEvent.setup();
    await render(<Checkout />);
    expect(await screen.findByText('Deliver to Riya · Home, Pune')).toBeOnTheScreen();
    for (const name of ['UPI', 'Credit or debit card', 'Wallets', 'Pay Later', 'Cash on delivery']) expect(await method(name)).toBeEnabled();
    expect(await method('UPI')).toBeChecked();
    expect(screen.getByRole('radio', { name: 'PresentBox Cash, Balance INR 0: not enough for this order' })).toBeDisabled();

    await user.press(await method('Cash on delivery'));
    await user.press(screen.getByRole('button', { name: 'Place order · INR 947' }));
    await waitFor(() => expect(useNavigation().navigate).toHaveBeenCalledWith('Orders'));
    const [order] = await getOrders();
    expect([order.payment, order.status, order.total]).toEqual(['Cash on delivery', 'Placed', 947]);
    expect(screen.getByText(/Nothing to pay for yet/)).toBeOnTheScreen(); // the cart was emptied
  });

  it('pays with PresentBox Cash from the balance', async () => {
    resetApi({ cash: 1000 });
    await ready();
    const user = userEvent.setup();
    await render(<Checkout />);
    await user.press(await method('PresentBox Cash'));
    await user.press(screen.getByRole('button', { name: 'Pay INR 947' }));
    await waitFor(() => expect(useNavigation().navigate).toHaveBeenCalledWith('Orders'));
    expect((await getOrders())[0].payment).toBe('PresentBox Cash');
    expect((await getMe()).cash).toBe(53);
  });

  it('pays online in Razorpay’s checkout, and places nothing when it’s closed', async () => {
    resetApi({ stock: { [bar.id]: 5 } });
    await ready();
    const user = userEvent.setup();
    await render(<Checkout />);
    await user.press(await method('Wallets'));

    // an attempt failed, then the checkout was closed
    jest.mocked(payWithRazorpay).mockRejectedValueOnce(new Error('Your payment was declined by the bank.'));
    await user.press(screen.getByRole('button', { name: 'Pay INR 947' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your payment was declined by the bank. The order wasn’t placed: try again or choose another way to pay.');
    expect(payWithRazorpay).toHaveBeenCalledWith(expect.objectContaining({ amount: 94700 }), expect.objectContaining({ key: 'wallet' }), {
      name: 'Riya',
      email: 'riya@example.com',
      contact: '+919876543210',
    });
    expect(await getOrders()).toEqual([]);
    expect(await getStock()).toEqual({ [bar.id]: 5 }); // given back

    jest.mocked(payWithRazorpay).mockResolvedValueOnce({ paymentId: 'pay_1', signature: 'signed' });
    await user.press(screen.getByRole('button', { name: 'Pay INR 947' }));
    await waitFor(() => expect(useNavigation().navigate).toHaveBeenCalledWith('Orders'));
    const [order] = await getOrders();
    expect([order.payment, order.status]).toEqual(['Wallet', 'Placed']);
    expect(await getStock()).toEqual({ [bar.id]: 3 });
  });

  it('falls back to cash on delivery when online payments aren’t set up', async () => {
    resetApi({ onlinePayments: false });
    await ready();
    await render(<Checkout />);
    expect(await screen.findByRole('radio', { name: 'UPI, Not available yet' })).toBeDisabled();
    expect(await method('Cash on delivery')).toBeChecked();
  });

  it('shows why the server refused the order', async () => {
    resetApi({ stock: { [bar.id]: 1 } });
    await ready();
    await render(<Checkout />);
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Pay INR 947' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(`Only 1 left of ${bar.name}`);
    expect(payWithRazorpay).not.toHaveBeenCalled();
  });
});
