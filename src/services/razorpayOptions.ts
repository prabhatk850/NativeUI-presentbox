import type { PlacedOrder } from '../api';
import { colors } from '../theme';

// Razorpay's checkout takes the UPI, card, wallet and Pay Later payments: those details go to Razorpay, never to our
// server. The web (razorpay.web.ts, Checkout.js) and the Android/iOS apps (razorpay.ts, react-native-razorpay) open it
// with the same options: the order the server created, and only the method the shopper picked.
export const checkoutOptions = (
  { keyId, orderId, amount }: NonNullable<PlacedOrder['razorpay']>,
  method: { key: string; label: string },
  prefill: { name: string; email: string; contact: string },
) => ({
  key: keyId,
  order_id: orderId,
  amount,
  currency: 'INR',
  name: 'PresentBox',
  prefill,
  theme: { color: colors.primary },
  config: {
    display: {
      blocks: { chosen: { name: method.label, instruments: [{ method: method.key }] } },
      sequence: ['block.chosen'],
      preferences: { show_default_blocks: false },
    },
  },
});
