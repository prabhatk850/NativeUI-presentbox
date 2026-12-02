import { Platform } from 'react-native';
import type { PlacedOrder, RazorpayPayment } from '../api';
import { colors } from '../theme';

// Razorpay's checkout window takes the UPI, card, wallet and Pay Later payments: those details go to Razorpay, never
// to our server. https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/
// ponytail: web only (Checkout.js); add react-native-razorpay for the Android and iOS apps
export const ONLINE_PAYMENTS = Platform.OS === 'web';

type RazorpayCheckout = new (options: object) => {
  open(): void;
  on(event: 'payment.failed', listener: (response: { error: { description: string } }) => void): void;
};
// the browser globals used below (the app's TypeScript has no DOM types)
type ScriptTag = { src: string; onload: () => void; onerror: () => void };
declare const document: { createElement(tag: 'script'): ScriptTag; body: { appendChild(tag: ScriptTag): void } };
declare const window: { Razorpay: RazorpayCheckout };
let script: Promise<RazorpayCheckout> | undefined;
const loadCheckout = () =>
  (script ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://checkout.razorpay.com/v1/checkout.js';
    tag.onload = () => resolve(window.Razorpay);
    tag.onerror = () => {
      script = undefined; // try again next time
      reject(new Error('Couldn’t load Razorpay'));
    };
    document.body.appendChild(tag);
  }));

// Opens the checkout showing only the chosen method (upi, card, wallet or paylater). Resolves with the signed
// payment for payOrder. Rejects when the shopper closes it without paying, with the last failure's reason if an
// attempt failed (they can retry inside the checkout first).
export async function payWithRazorpay(
  { keyId, orderId, amount }: NonNullable<PlacedOrder['razorpay']>,
  method: { key: string; label: string },
  prefill: { name: string; email: string; contact: string },
): Promise<RazorpayPayment> {
  const Razorpay = await loadCheckout();
  return new Promise((resolve, reject) => {
    let failure: string | undefined;
    const checkout = new Razorpay({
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
      handler: (r: { razorpay_payment_id: string; razorpay_signature: string }) => resolve({ paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }),
      modal: { ondismiss: () => reject(new Error(failure ?? 'Payment not completed')) },
    });
    checkout.on('payment.failed', (r) => (failure = r.error.description));
    checkout.open();
  });
}
