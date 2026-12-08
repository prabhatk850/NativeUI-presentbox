import { Platform } from 'react-native';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { auth } from '../config/firebase';
import { pullCart } from './cartSync';
import { shop } from '../store';

const toUser = (u: FirebaseUser) => ({ uid: u.uid, name: u.displayName || u.email?.split('@')[0] || '', email: u.email ?? '' });

// The one auth listener (registered by App): Firebase replays the saved session on start and fires on every
// sign-in / sign-out, so screens only read `user` from the store. Returns the unsubscribe.
export const watchAuth = () =>
  onAuthStateChanged(auth, (u) => {
    if (u) shop.signIn(toUser(u));
    else shop.signOut();
    // each account, and the signed-out guest, has its own cart, wishlist and searches; a signed-in account's cart
    // comes from the server (the first request also creates its MongoDB profile). No API_URL: this device only.
    shop.loadAccount(u?.uid ?? null, u && process.env.API_URL ? pullCart : undefined);
  });

export const loginUser = (email: string, password: string) => signInWithEmailAndPassword(auth, email, password);

export const registerUser = async (name: string, email: string, password: string) => {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  if (name) {
    await updateProfile(user, { displayName: name });
    shop.signIn(toUser(user)); // the listener already fired, before the name was saved
  }
};

// Web: Firebase's popup. Android and iOS (Firebase's React Native build has no popup): Google's own sign-in sheet,
// whose ID token Firebase then accepts. Native needs the client IDs from .env (see .env.example); without them the
// Auth screen hides the button, since tapping it could only fail (and on iOS, crash without the URL scheme).
export const canSignInWithGoogle = () =>
  Platform.OS === 'web' || (!!process.env.GOOGLE_WEB_CLIENT_ID && (Platform.OS !== 'ios' || !!process.env.GOOGLE_IOS_CLIENT_ID));

export async function loginWithGoogle() {
  if (Platform.OS === 'web') return signInWithPopup(auth, new GoogleAuthProvider());
  GoogleSignin.configure({ webClientId: process.env.GOOGLE_WEB_CLIENT_ID, iosClientId: process.env.GOOGLE_IOS_CLIENT_ID || undefined });
  await GoogleSignin.hasPlayServices(); // Android: offers to update Google Play services if needed
  const res = await GoogleSignin.signIn();
  // backed out: nothing to show, as when the web popup is closed
  if (res.type === 'cancelled') throw Object.assign(new Error('Google sign-in cancelled'), { code: 'auth/popup-closed-by-user' });
  return signInWithCredential(auth, GoogleAuthProvider.credential(res.data.idToken));
}

export const logoutUser = async () => {
  // native: forget the Google account too, so the next Google sign-in asks which account (never configured: no-op)
  if (Platform.OS !== 'web') await GoogleSignin.signOut().catch(() => {});
  return signOut(auth);
};

// Firebase emails a link to set a new password. It also lets an account made with Google add a password, and it
// never reveals whether the email has an account (no error for unknown emails).
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);

// '' = the user backed out themselves (closed the Google window), nothing to show
const MESSAGES: Record<string, string> = {
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
  'auth/operation-not-allowed': 'This sign-in method is not enabled yet.',
  // Firebase gives this for a wrong password and for an email whose account has no password (made with Google)
  'auth/invalid-credential': 'Incorrect email or password. Signed up with Google? Use Continue with Google, or reset your password.',
  'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
  'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/too-many-requests': 'Too many attempts. Please try again later.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
};
export const authErrorMessage = (e: unknown) => MESSAGES[(e as { code?: string })?.code ?? ''] ?? 'Something went wrong. Please try again.';
