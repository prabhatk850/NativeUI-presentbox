import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import OrderDetail from './OrderDetail';
import { shop } from '../../store';
import { resetApi } from '../../mocks/api'; // stories run on the in-memory API (.storybook/main.js)
import orders from '../../mocks/orders.json';
import type { Order } from '../../api';

const meta: Meta<typeof OrderDetail> = {
  title: 'Screens/OrderDetail',
  component: OrderDetail,
  beforeEach: () => {
    shop.reset();
    shop.signIn({ uid: 'story', name: 'Aanya Sharma', email: 'aanya@example.com' });
    resetApi({ orders: orders.data as Order[] });
  },
};
export default meta;
type Story = StoryObj<typeof OrderDetail>;

export const Shipped: Story = { args: { id: 'PB-20481' } };
export const Delivered: Story = { args: { id: 'PB-20317' } };
export const Cancelled: Story = { args: { id: 'PB-19620' } };
export const NotFound: Story = { args: { id: 'nope' } };
