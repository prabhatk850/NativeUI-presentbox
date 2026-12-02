import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';

// Razorpay takes the online payments (UPI, cards, wallets, Pay Later) in its own checkout window, so card and UPI
// details never reach this server. https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/
// null when the keys aren't set: the API then refuses online payments, and COD / PresentBox Cash still work.
export function createRazorpay({ keyId, keySecret }) {
  if (!keyId || !keySecret) return null;
  const authorization = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  return {
    keyId,
    // amount in paise; receipt = our order id (Razorpay allows 40 characters)
    async createOrder({ amount, receipt }) {
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: authorization },
        body: JSON.stringify({ amount, currency: 'INR', receipt }),
      });
      if (!res.ok) throw new Error(`Razorpay order failed with ${res.status}: ${await res.text()}`);
      return res.json();
    },
    // The checkout's success response is signed with our secret, so the app can't claim a payment it didn't make.
    verify(orderId, paymentId, signature) {
      const expected = createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex');
      return typeof signature === 'string' && signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    },
  };
}
