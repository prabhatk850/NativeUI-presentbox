import React from 'react';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import Inventory from './Inventory';
import { getStock } from '../../api'; // the in-memory fake (jest.setup.js)
import { resetApi } from '../../mocks/api';
import { shop } from '../../store';
import page from '../../mocks/productPage.json';

const [tulips, , , , cake] = page.data; // ids 1 and 5
const signIn = () => act(async () => shop.signIn({ uid: 'u1', name: 'Riya', email: 'riya@example.com' }));

describe('Inventory screen', () => {
  it('is for admins only', async () => {
    await signIn(); // the fake API's default role is customer
    await render(<Inventory />);
    expect(await screen.findByText('Only admins can manage inventory.')).toBeOnTheScreen();
    expect(screen.queryByLabelText(`Stock for ${tulips.name}`)).not.toBeOnTheScreen();
  });

  it('shows every gift’s stock and saves a new number, or stops tracking one', async () => {
    resetApi({ role: 'admin', stock: { [tulips.id]: 2, [cake.id]: 0 } });
    await signIn();
    const user = userEvent.setup();
    await render(<Inventory />);
    expect(await screen.findByText('1 out of stock · 1 low. Leave a gift empty to sell it without a limit.')).toBeOnTheScreen();
    expect(screen.getByLabelText(`Stock for ${tulips.name}`)).toHaveDisplayValue('2');
    expect(screen.getAllByText('Not tracked').length).toBe(page.data.length - 2);

    await user.clear(screen.getByLabelText(`Stock for ${tulips.name}`));
    await user.type(screen.getByLabelText(`Stock for ${tulips.name}`), '40');
    await user.press(screen.getByRole('button', { name: `Save stock for ${tulips.name}` }));
    expect(await screen.findByText('40 in stock')).toBeOnTheScreen();

    await user.clear(screen.getByLabelText(`Stock for ${cake.name}`));
    await user.press(screen.getByRole('button', { name: `Save stock for ${cake.name}` }));
    expect(await screen.findByText('0 out of stock · 0 low. Leave a gift empty to sell it without a limit.')).toBeOnTheScreen();
    expect(await getStock()).toEqual({ [tulips.id]: 40 });
  });

  it('only saves whole numbers that changed', async () => {
    resetApi({ role: 'admin' });
    await signIn();
    await render(<Inventory />);
    const save = await screen.findByRole('button', { name: `Save stock for ${tulips.name}` });
    expect(save).toBeDisabled(); // nothing changed yet
    await userEvent.setup().type(screen.getByLabelText(`Stock for ${tulips.name}`), '1.5');
    expect(save).toBeDisabled();
  });
});
