import React from 'react';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import AddressModal from './AddressModal';
import { addAddress } from '../../../api'; // the in-memory fake (jest.setup.js)
import { shop } from '../../../store';

const riya = { uid: 'u1', name: 'Riya', email: 'riya@example.com' };
const home = { label: 'Home' as const, name: 'Riya', phone: '9876543210', line: '12 MG Road', city: 'Pune', pincode: '411001' };

describe('AddressModal', () => {
  it('asks a signed-out shopper to sign in before saving addresses', async () => {
    await render(<AddressModal open onClose={() => {}} />);
    expect(screen.queryByLabelText('Receiver’s name')).not.toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Unlock the full experience')).toBeOnTheScreen();
  });

  it('validates, saves to the account, and lists the new address under the form as the selected one', async () => {
    await act(async () => shop.signIn(riya));
    const user = userEvent.setup();
    await render(<AddressModal open onClose={() => {}} />);
    expect(screen.getByRole('header', { name: 'Delivery address' })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: /^Saved addresses/ })).not.toBeOnTheScreen();

    await user.type(screen.getByLabelText('Receiver’s name'), 'Aanya');
    await user.type(screen.getByLabelText('Mobile number'), '12345');
    await user.press(screen.getByRole('button', { name: 'Save address' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter a valid 10-digit mobile number.');

    await user.clear(screen.getByLabelText('Mobile number'));
    await user.type(screen.getByLabelText('Mobile number'), '9876543210');
    await user.type(screen.getByLabelText('Pincode'), '110001');
    await user.type(screen.getByLabelText('House no., building, street'), 'Flat 4B, MG Road');
    await user.type(screen.getByLabelText('City'), 'New Delhi');
    await user.press(screen.getByRole('tab', { name: 'Work' }));
    await user.press(screen.getByRole('button', { name: 'Save address' }));

    expect(await screen.findByRole('header', { name: 'Saved addresses (1)' })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: /^Work: Aanya, Flat 4B, MG Road, New Delhi 110001/ })).toBeChecked();
    expect(screen.getByLabelText('Receiver’s name')).toHaveDisplayValue(''); // form is ready for the next one
  });

  it('lists the saved addresses with the form, and picking one closes', async () => {
    await act(async () => {
      shop.signIn(riya);
      await addAddress(home);
      await addAddress({ ...home, label: 'Work', line: '5 Tech Park' });
    });
    const onClose = jest.fn();
    await render(<AddressModal open onClose={onClose} />);
    expect(await screen.findByRole('header', { name: 'Saved addresses (2)' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Receiver’s name')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: /^Home/ })).toBeChecked(); // the first one until another is picked

    await userEvent.setup().press(screen.getByRole('radio', { name: /^Work/ }));
    expect(screen.getByRole('radio', { name: /^Work/ })).toBeChecked();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('removes a saved address', async () => {
    await act(async () => {
      shop.signIn(riya);
      await addAddress(home);
    });
    await render(<AddressModal open onClose={() => {}} />);
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Remove Home address' }));
    await waitFor(() => expect(screen.queryByRole('radio')).not.toBeOnTheScreen());
  });
});
