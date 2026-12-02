import React from 'react';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import Cart from './Cart';
import { addAddress } from '../../api'; // the in-memory fake (jest.setup.js)
import { resetApi } from '../../mocks/api';
import { shop } from '../../store';
import page from '../../mocks/productPage.json';

// INR 899 cake + INR 449 chocolate bar
const cake = page.data.find((p) => p.name === 'Bento Lunchbox Cake')!;
const bar = page.data.find((p) => p.name === 'Matcha White Chocolate Bar')!;
const riya = { uid: 'u1', name: 'Riya', email: 'riya@example.com' };
const home = { label: 'Home' as const, name: 'Riya', phone: '9876543210', line: '12 MG Road', city: 'Pune', pincode: '411001' };

describe('Cart screen', () => {
  it('shows an empty state that leads to the products page', async () => {
    await render(<Cart />);
    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Browse gifts' }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('Products');
  });

  it('totals lines, charges delivery under the free threshold and updates quantities', async () => {
    await act(async () => shop.addToCart(cake));
    const user = userEvent.setup();
    await render(<Cart />);
    expect(screen.getByLabelText('Total INR 948')).toBeOnTheScreen(); // 899 + 49 delivery
    expect(screen.getByText('Add INR 100 more for free delivery.')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: `Increase ${cake.name}` }));
    expect(screen.getByLabelText(`${cake.name} quantity 2`)).toBeOnTheScreen();
    expect(screen.getByLabelText('Total INR 1,798')).toBeOnTheScreen(); // free delivery now
    expect(screen.getByText('Free')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: `Decrease ${cake.name}` }));
    await user.press(screen.getByRole('button', { name: `Remove ${cake.name}` }));
    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
  });

  it('asks a signed-out shopper to sign in at checkout', async () => {
    await act(async () => shop.addToCart(bar));
    await render(<Cart />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Proceed to checkout' }));
    expect(await screen.findByText('Unlock the full experience')).toBeOnTheScreen();
    expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
  });

  it('asks a signed-in shopper for an address before checkout', async () => {
    await act(async () => {
      shop.signIn(riya);
      shop.addToCart(bar);
    });
    await render(<Cart />);
    expect(screen.getByText('Where should we deliver?')).toBeOnTheScreen();

    await userEvent.setup().press(screen.getByRole('button', { name: 'Proceed to checkout' }));
    expect(await screen.findByRole('header', { name: 'Delivery address' })).toBeOnTheScreen();
  });

  it('sends a shopper with an address on to pay', async () => {
    await act(async () => {
      shop.signIn(riya);
      shop.addToCart(bar, 2);
      await addAddress(home);
    });
    await render(<Cart />);
    expect(await screen.findByText('Deliver to Riya · Home')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Continue to pay' }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('Checkout');
  });

  it('warns about a line short of stock', async () => {
    resetApi({ stock: { [bar.id]: 1 } });
    await act(async () => {
      shop.signIn(riya);
      shop.addToCart(bar, 2);
      await addAddress(home);
    });
    await render(<Cart />);
    expect(await screen.findByText('Only 1 left: lower the quantity')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: `Increase ${bar.name}` })).toBeDisabled();
  });
});
