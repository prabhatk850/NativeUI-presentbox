import React from 'react';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import { signOut } from 'firebase/auth';
import Profile from './Profile';
import { resetApi } from '../../mocks/api';
import { shop } from '../../store';
import page from '../../mocks/productPage.json';

describe('Profile screen', () => {
  it('asks to sign in when signed out', async () => {
    await render(<Profile />);
    expect(screen.getByRole('header', { name: 'You’re not signed in' })).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Unlock the full experience')).toBeOnTheScreen();
  });

  it('shows the user with cart, wishlist and address shortcuts, and signs out', async () => {
    await act(async () => {
      shop.signIn({ uid: 'u1', name: 'Aanya Sharma', email: 'aanya@example.com' });
      shop.addToCart(page.data[0]);
      shop.toggleWishlist(page.data[1]);
    });
    const user = userEvent.setup();
    await render(<Profile />);
    expect(screen.getByRole('header', { name: 'Aanya Sharma' })).toBeOnTheScreen();
    expect(screen.getByText('AS')).toBeOnTheScreen();
    expect(screen.getByText('aanya@example.com')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'My Cart' }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('Cart');
    await user.press(screen.getByRole('button', { name: 'My Orders' }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('Orders');
    await user.press(screen.getByRole('button', { name: 'Payment methods' }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('PaymentMethods');
    expect(await screen.findByText('PresentBox Cash INR 0')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Wishlist' }));
    expect(await screen.findByRole('header', { name: 'Wishlist (1)' })).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalled(); // the auth listener (services/authService) then clears the user
    expect(useNavigation().navigate).toHaveBeenCalledWith('Home');
    expect(screen.queryByRole('button', { name: 'Inventory' })).not.toBeOnTheScreen(); // customers don't manage stock
  });

  it('links admins to the inventory', async () => {
    resetApi({ role: 'admin' });
    await act(async () => shop.signIn({ uid: 'u1', name: 'Aanya Sharma', email: 'aanya@example.com' }));
    await render(<Profile />);
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Inventory' }));
    expect(useNavigation().navigate).toHaveBeenCalledWith('Inventory');
  });
});
