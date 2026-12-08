import RazorpayCheckout from 'react-native-razorpay';
import type { RazorpayPayment } from '../api';
import { checkoutOptions } from './razorpayOptions';

// Android and iOS: Razorpay's native checkout. The web build uses razorpay.web.ts instead.
// Resolves with the signed payment for payOrder. Rejects with Razorpay's reason when the shopper closes it without
// paying or the payment fails (they can retry inside the checkout first).
export async function payWithRazorpay(...args: Parameters<typeof checkoutOptions>): Promise<RazorpayPayment> {
  try {
    const paid = await RazorpayCheckout.open(checkoutOptions(...args));
    return { paymentId: paid.razorpay_payment_id, signature: paid.razorpay_signature ?? '' };
  } catch (e) {
    throw new Error(failureReason(e));
  }
}

// Android sometimes sends the reason as Razorpay's whole JSON error body: {"error":{"description":"…",…}}
function failureReason(e: unknown) {
  const text = (e as { description?: string } | null)?.description;
  try {
    return JSON.parse(text!).error.description ?? text;
  } catch {
    return text || 'Payment not completed';
  }
}
