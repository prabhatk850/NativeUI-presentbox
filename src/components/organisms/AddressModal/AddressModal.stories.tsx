import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import AddressModal from './AddressModal';
import { shop } from '../../../store';
import { addAddress, resetApi } from '../../../mocks/api'; // stories run on the in-memory API (.storybook/main.js)
import addresses from '../../../mocks/addresses.json';
import type { NewAddress } from '../../../api';

const meta: Meta<typeof AddressModal> = { title: 'Organisms/AddressModal', component: AddressModal, args: { open: true, onClose: () => {} } };
export default meta;
type Story = StoryObj<typeof AddressModal>;

const signedIn = () => {
  shop.reset();
  resetApi();
  shop.signIn({ uid: 'story', name: 'Aanya Sharma', email: 'aanya@example.com' });
};

export const SignedOut: Story = { beforeEach: () => shop.reset() };
export const NoSavedAddresses: Story = { beforeEach: signedIn };
export const WithSavedAddresses: Story = {
  beforeEach: async () => {
    signedIn();
    for (const a of addresses.data.map(({ id: _id, ...rest }) => rest)) await addAddress(a as NewAddress);
  },
};
