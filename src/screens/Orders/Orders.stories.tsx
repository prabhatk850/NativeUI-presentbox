import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import Orders from './Orders';
import { shop } from '../../store';
import { resetApi } from '../../mocks/api'; // stories run on the in-memory API (.storybook/main.js)
import orders from '../../mocks/orders.json';
import type { Order } from '../../api';

const meta: Meta<typeof Orders> = { title: 'Screens/Orders', component: Orders };
export default meta;
type Story = StoryObj<typeof Orders>;

const signedIn = () => {
  shop.reset();
  shop.signIn({ uid: 'story', name: 'Aanya Sharma', email: 'aanya@example.com' });
};

export const Default: Story = {
  beforeEach: () => {
    signedIn();
    resetApi({ orders: orders.data as Order[] });
  },
};
export const NoOrders: Story = {
  beforeEach: () => {
    signedIn();
    resetApi();
  },
};
export const SignedOut: Story = { beforeEach: () => shop.reset() };
