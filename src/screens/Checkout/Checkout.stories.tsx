import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import Checkout from './Checkout';
import { shop } from '../../store';
import { addAddress, resetApi } from '../../mocks/api'; // stories run on the in-memory API (.storybook/main.js)
import page from '../../mocks/productPage.json';

const meta: Meta<typeof Checkout> = { title: 'Screens/Checkout', component: Checkout };
export default meta;
type Story = StoryObj<typeof Checkout>;

const readyWith = (seed: Parameters<typeof resetApi>[0]) => async () => {
  shop.reset();
  resetApi(seed);
  page.data.slice(0, 2).forEach((p) => shop.addToCart(p));
  shop.signIn({ uid: 'story', name: 'Aanya Sharma', email: 'aanya@example.com' });
  await addAddress({ label: 'Home', name: 'Aanya Sharma', phone: '9876543210', line: 'Flat 4B, Rose Apartments, MG Road', city: 'New Delhi', pincode: '110001' });
};

export const NothingToPay: Story = { beforeEach: () => shop.reset() };
// every method open; PresentBox Cash covers the order
export const ReadyToPay: Story = { beforeEach: readyWith({ cash: 5000 }) };
// no Razorpay keys on the server, no PresentBox Cash: only cash on delivery
export const CodOnly: Story = { beforeEach: readyWith({ onlinePayments: false }) };
