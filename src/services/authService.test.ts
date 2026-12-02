import { act, renderHook } from '@testing-library/react-native';
import { createUserWithEmailAndPassword, onAuthStateChanged, updateProfile, type User } from 'firebase/auth';
import { registerUser, watchAuth } from './authService';
import { useShop } from '../store';

describe('authService', () => {
  it('mirrors the Firebase user into the store', async () => {
    watchAuth();
    const listener = jest.mocked(onAuthStateChanged).mock.lastCall![1] as (u: Partial<User> | null) => void;
    const { result } = await renderHook(() => useShop());

    await act(async () => listener({ displayName: null, email: 'aanya@example.com' }));
    expect(result.current.user).toEqual({ name: 'aanya', email: 'aanya@example.com' });

    await act(async () => listener(null));
    expect(result.current.user).toBeNull();
  });

  it('saves the full name on sign up', async () => {
    const user = { displayName: null, email: 'a@b.com' };
    jest.mocked(createUserWithEmailAndPassword).mockResolvedValueOnce({ user } as never);
    jest.mocked(updateProfile).mockImplementationOnce(async (u, profile) => {
      Object.assign(u, profile);
    });
    const { result } = await renderHook(() => useShop());

    await act(() => registerUser('Aanya Sharma', 'a@b.com', 'secret'));
    expect(updateProfile).toHaveBeenCalledWith(user, { displayName: 'Aanya Sharma' });
    expect(result.current.user).toEqual({ name: 'Aanya Sharma', email: 'a@b.com' });
  });
});
