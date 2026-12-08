/* eslint-env jest */
// Native modules that have no JS implementation under Jest.
jest.mock('react-native-video', () => ({ __esModule: true, default: 'Video', ViewType: { TEXTURE: 0, SURFACE: 1 } }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// Google's native sign-in sheet and Razorpay's native checkout: tests say how the user leaves them
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: { configure: jest.fn(), hasPlayServices: jest.fn(async () => true), signIn: jest.fn(), signOut: jest.fn(async () => null) },
}));
jest.mock('react-native-razorpay', () => ({ __esModule: true, default: { open: jest.fn() } }));

// Navigation hooks: components only need navigate / goBack / setParams / route name / linkTo.
// Tests read the shared mocks back with useNavigation().navigate and useLinkTo().
const mockNavigate = jest.fn();
const mockLinkTo = jest.fn();
const mockGoBack = jest.fn();
const mockSetParams = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, setParams: mockSetParams }),
  useRoute: () => ({ name: 'Home', params: undefined }),
  useLinkTo: () => mockLinkTo,
}));

beforeEach(() => {
  mockNavigate.mockClear();
  mockLinkTo.mockClear();
  mockGoBack.mockClear();
  mockSetParams.mockClear();
});

// Firebase never runs in tests (no network, no API key). Tests drive these mocks, e.g.
// jest.mocked(signInWithEmailAndPassword).mockRejectedValueOnce({ code: 'auth/invalid-credential' }).
jest.mock('firebase/app', () => ({ initializeApp: jest.fn() }));
jest.mock('firebase/auth', () => ({
  getAuth: jest.fn(() => ({})),
  onAuthStateChanged: jest.fn(() => () => {}),
  signInWithEmailAndPassword: jest.fn(),
  createUserWithEmailAndPassword: jest.fn(),
  updateProfile: jest.fn(),
  signOut: jest.fn(),
  signInWithPopup: jest.fn(),
  signInWithCredential: jest.fn(),
  sendPasswordResetEmail: jest.fn(),
  GoogleAuthProvider: Object.assign(jest.fn(), { credential: jest.fn((idToken) => ({ idToken })) }),
}));

// the store saves to AsyncStorage: use the package's in-memory mock
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest'));

// The account API (addresses, orders, saved cart) runs on the in-memory fake: no server, and seeded by calling the
// same functions the app calls, e.g. `await addAddress(home)`. src/api/api.test.ts unmocks it to test the real one.
jest.mock('./src/api', () => require('./src/mocks/api'));

// cart / wishlist live in the Zustand store, addresses and orders behind the fake API: start every test empty
beforeEach(() => {
  require('./src/store').shop.reset();
  require('./src/mocks/api').resetApi();
});

// Components load server data with TanStack Query, so every render() gets a QueryClientProvider with its own
// empty cache (no data leaking between tests). No retries, and no garbage-collection timers left running.
jest.mock('@testing-library/react-native', () => {
  const actual = jest.requireActual('@testing-library/react-native');
  const React = require('react');
  const { QueryClientProvider } = require('@tanstack/react-query');
  const { createQueryClient } = require('./src/queries');
  const mocked = {
    ...actual,
    render: (ui, options) => {
      const client = createQueryClient({ queries: { retry: false, gcTime: Infinity } });
      const wrapper = ({ children }) => React.createElement(QueryClientProvider, { client }, children);
      return actual.render(ui, { wrapper, ...options });
    },
  };
  // `screen` is reassigned by every render(), so read it live instead of the copy the spread took
  return Object.defineProperty(mocked, 'screen', { get: () => actual.screen });
});

// tests run on src/mocks even if the shell exports a Contentful token (src/cms/cms.test.ts sets its own)
delete process.env.CONTENTFUL_DELIVERY_TOKEN;
