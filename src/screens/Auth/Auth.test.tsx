import React from 'react';
import { Platform } from 'react-native';
import { render, screen, userEvent } from '@testing-library/react-native';
import { sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import Auth from './Auth';

describe('Auth', () => {
  it('renders nothing when closed', async () => {
    await render(<Auth open={false} />);
    expect(screen.queryByText('Unlock the full experience')).not.toBeOnTheScreen();
  });

  it('validates the email before signing in', async () => {
    await render(<Auth open />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.getByText('Please enter a valid email address.')).toBeOnTheScreen();
  });

  it('signs in with Firebase and closes', async () => {
    const onClose = jest.fn();
    const user = userEvent.setup();
    await render(<Auth open onClose={onClose} />);
    await user.type(screen.getByLabelText('Email Address'), ' a@b.com ');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.press(screen.getByRole('button', { name: 'Sign In' }));
    expect(signInWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), 'a@b.com', 'secret');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows a readable Firebase error and stays open', async () => {
    jest.mocked(signInWithEmailAndPassword).mockRejectedValueOnce({ code: 'auth/invalid-credential' });
    const onClose = jest.fn();
    const user = userEvent.setup();
    await render(<Auth open onClose={onClose} />);
    await user.type(screen.getByLabelText('Email Address'), 'a@b.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.press(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText(/^Incorrect email or password\. Signed up with Google\?/)).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('emails a password reset link to the typed address', async () => {
    const user = userEvent.setup();
    await render(<Auth open />);
    await user.press(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(screen.getByText(/^Enter your email address above/)).toBeOnTheScreen();
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Email Address'), 'a@b.com');
    await user.press(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(expect.anything(), 'a@b.com');
    expect(await screen.findByText(/a link to set a new password is on its way/)).toBeOnTheScreen();
  });

  it('signs in with Google on web, and says nothing when the popup is closed', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    const onClose = jest.fn();
    const user = userEvent.setup();
    await render(<Auth open onClose={onClose} />);
    const google = screen.getByRole('button', { name: 'Continue with Google' });

    jest.mocked(signInWithPopup).mockRejectedValueOnce({ code: 'auth/popup-closed-by-user' });
    await user.press(google);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(/went wrong/)).not.toBeOnTheScreen();

    await user.press(google);
    expect(signInWithPopup).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(1);
    os.restore();
  });

  it('has no Google button on native until a native Google SDK is added', async () => {
    await render(<Auth open />);
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeOnTheScreen();
  });

  it('requires matching passwords and terms on sign up', async () => {
    const user = userEvent.setup();
    await render(<Auth open />);
    await user.press(screen.getByRole('tab', { name: 'Sign Up' }));
    await user.type(screen.getByLabelText('Email Address'), 'a@b.com');
    await user.type(screen.getByLabelText('Password'), 'one');
    await user.type(screen.getByLabelText('Confirm Password'), 'two');
    await user.press(screen.getByRole('button', { name: 'Create Account' }));
    expect(screen.getByText('Passwords do not match.')).toBeOnTheScreen();

    await user.clear(screen.getByLabelText('Confirm Password'));
    await user.type(screen.getByLabelText('Confirm Password'), 'one');
    await user.press(screen.getByRole('button', { name: 'Create Account' }));
    expect(screen.getByText('You must agree to the Terms & Conditions.')).toBeOnTheScreen();
  });

  it('toggles password visibility', async () => {
    await render(<Auth open />);
    expect(screen.getByLabelText('Password')).toHaveProp('secureTextEntry', true);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Show Password' }));
    expect(screen.getByLabelText('Password')).toHaveProp('secureTextEntry', false);
  });

  it('closes from the close button', async () => {
    const onClose = jest.fn();
    await render(<Auth open onClose={onClose} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});
