import React from 'react';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import PaymentMethods from './PaymentMethods';
import { getPaymentMethods, savePaymentMethod } from '../../api'; // the in-memory fake (jest.setup.js)
import { resetApi } from '../../mocks/api';
import { shop } from '../../store';

const signIn = () => act(async () => shop.signIn({ uid: 'u1', name: 'Riya', email: 'riya@example.com' }));

describe('PaymentMethods screen', () => {
  it('asks a signed-out visitor to sign in', async () => {
    await render(<PaymentMethods />);
    expect(screen.getByText('Sign in to save UPI IDs and wallets for a quicker checkout.')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Unlock the full experience')).toBeOnTheScreen();
  });

  it('saves a UPI ID and a wallet, the first one as the default', async () => {
    resetApi({ cash: 250 });
    await signIn();
    const user = userEvent.setup();
    await render(<PaymentMethods />);
    expect(await screen.findByText('INR 250')).toBeOnTheScreen(); // PresentBox Cash
    expect(screen.getByText('No saved payment methods yet.')).toBeOnTheScreen();

    const save = screen.getByRole('button', { name: 'Save' });
    await user.type(screen.getByLabelText('UPI ID'), 'riya');
    expect(save).toBeDisabled(); // not a UPI ID yet
    await user.type(screen.getByLabelText('UPI ID'), '@okicici');
    await user.press(save);
    expect(await screen.findByRole('radio', { name: 'riya@okicici, UPI' })).toBeChecked();
    expect(screen.getByLabelText('UPI ID')).toHaveDisplayValue('');

    await user.press(screen.getByRole('tab', { name: 'Wallet' }));
    await user.press(screen.getByRole('radio', { name: 'PhonePe' }));
    await user.type(screen.getByLabelText('Mobile number linked to the wallet'), '9876543210');
    await user.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('radio', { name: 'PhonePe Wallet, Linked to 9876543210' })).not.toBeChecked();
    expect(await getPaymentMethods()).toEqual([
      { id: expect.any(String), type: 'upi', vpa: 'riya@okicici', isDefault: true },
      { id: expect.any(String), type: 'wallet', provider: 'PhonePe', phone: '9876543210', isDefault: false },
    ]);
  });

  it('picks another default and removes a method', async () => {
    await signIn();
    await act(async () => {
      await savePaymentMethod({ type: 'upi', vpa: 'riya@okicici' });
      await savePaymentMethod({ type: 'wallet', provider: 'Paytm', phone: '9876543210' });
    });
    const user = userEvent.setup();
    await render(<PaymentMethods />);
    await user.press(await screen.findByRole('radio', { name: 'Paytm Wallet, Linked to 9876543210' }));
    expect(await screen.findByRole('radio', { name: 'Paytm Wallet, Linked to 9876543210', checked: true })).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Remove riya@okicici' }));
    expect(await screen.findByText('Paytm Wallet')).toBeOnTheScreen();
    expect(screen.queryByText('riya@okicici')).not.toBeOnTheScreen();
  });
});
