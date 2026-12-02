import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import Cart from './Cart';
import { shop } from '../../store';
import { addAddress, resetApi } from '../../mocks/api'; // stories run on the in-memory API (.storybook/main.js)
import page from '../../mocks/productPage.json';

const meta: Meta<typeof Cart> = { title: 'Screens/Cart', component: Cart };
export default meta;
type Story = StoryObj<typeof Cart>;

const withItems = () => {
  shop.reset();
  resetApi();
  page.data.slice(0, 3).forEach((p) => shop.addToCart(p));
  shop.addToCart(page.data[0]);
};

export const Empty: Story = { beforeEach: () => shop.reset() };
// signed out: checkout asks to sign in
export const WithItems: Story = { beforeEach: withItems };
// signed in with a saved address: "Continue to pay" opens the checkout
export const ReadyToOrder: Story = {
  beforeEach: async () => {
    withItems();
    shop.signIn({ uid: 'story', name: 'Aanya Sharma', email: 'aanya@example.com' });
    await addAddress({ label: 'Home', name: 'Aanya Sharma', phone: '9876543210', line: 'Flat 4B, Rose Apartments, MG Road', city: 'New Delhi', pincode: '110001' });
  },
};
