import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';

// HMAC-SHA256 hex of message with secret, compared in constant time with what the sender claims
const signedBy = (secret, message, signature) => {
  const expected = createHmac('sha256', secret).update(message).digest('hex');
  return typeof signature === 'string' && signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
};

// Razorpay takes the online payments (UPI, cards, wallets, Pay Later) in its own checkout window, so card and UPI
// details never reach this server. https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/
// null when the keys aren't set: the API then refuses online payments, and COD / PresentBox Cash still work.
// webhookSecret: the secret typed in Dashboard → Webhooks (not the API key secret); without it webhooks are refused.
export function createRazorpay({ keyId, keySecret, webhookSecret }) {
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
    verify: (orderId, paymentId, signature) => signedBy(keySecret, `${orderId}|${paymentId}`, signature),
    // X-Razorpay-Signature: signed over the body exactly as sent, so check the raw bytes before parsing them
    verifyWebhook: (rawBody, signature) => !!webhookSecret && Buffer.isBuffer(rawBody) && signedBy(webhookSecret, rawBody, signature),
  };
}
