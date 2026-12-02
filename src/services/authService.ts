import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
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

// Web only: Firebase's React Native build has no popup sign-in.
// ponytail: native Google sign-in needs @react-native-google-signin/google-signin + the app's SHA-1 in Firebase,
// then signInWithCredential(auth, GoogleAuthProvider.credential(idToken)).
export const loginWithGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());

export const logoutUser = () => signOut(auth);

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
