import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import PaymentMethods from './PaymentMethods';
import { shop } from '../../store';
import { resetApi, savePaymentMethod } from '../../mocks/api'; // stories run on the in-memory API (.storybook/main.js)

const meta: Meta<typeof PaymentMethods> = { title: 'Screens/PaymentMethods', component: PaymentMethods };
export default meta;
type Story = StoryObj<typeof PaymentMethods>;

const signedIn = () => {
  shop.reset();
  resetApi({ cash: 450 });
  shop.signIn({ uid: 'story', name: 'Aanya Sharma', email: 'aanya@example.com' });
};

export const Default: Story = {
  beforeEach: async () => {
    signedIn();
    await savePaymentMethod({ type: 'upi', vpa: 'aanya@okicici' });
    await savePaymentMethod({ type: 'wallet', provider: 'Paytm', phone: '9876543210' });
  },
};
export const NoneSaved: Story = { beforeEach: signedIn };
export const SignedOut: Story = { beforeEach: () => shop.reset() };
