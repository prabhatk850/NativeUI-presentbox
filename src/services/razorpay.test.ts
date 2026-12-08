import RazorpayCheckout from 'react-native-razorpay';
import { payWithRazorpay } from './razorpay';

// the Android and iOS checkout (Jest resolves ./razorpay to razorpay.ts, not razorpay.web.ts)
const order = { keyId: 'rzp_test_key', orderId: 'order_1', amount: 94700 };
const upi = { key: 'upi', label: 'UPI' };
const prefill = { name: 'Aanya', email: 'a@b.com', contact: '+919876543210' };

describe('payWithRazorpay on Android and iOS', () => {
  it('opens the checkout on the server’s order, showing only the chosen method, and returns the signed payment', async () => {
    jest.mocked(RazorpayCheckout.open).mockResolvedValueOnce({ razorpay_payment_id: 'pay_1', razorpay_order_id: 'order_1', razorpay_signature: 'signed' });
    await expect(payWithRazorpay(order, upi, prefill)).resolves.toEqual({ paymentId: 'pay_1', signature: 'signed' });
    expect(RazorpayCheckout.open).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'rzp_test_key',
        order_id: 'order_1',
        amount: 94700,
        prefill,
        config: { display: expect.objectContaining({ blocks: { chosen: { name: 'UPI', instruments: [{ method: 'upi' }] } } }) },
      }),
    );
  });

  it('rejects with Razorpay’s reason, unwrapping the JSON body Android sometimes sends', async () => {
    const fail = (error: object) => jest.mocked(RazorpayCheckout.open).mockRejectedValueOnce(error);

    fail({ code: 0, description: '{"error":{"code":"BAD_REQUEST_ERROR","description":"Payment processing cancelled by user"}}' });
    await expect(payWithRazorpay(order, upi, prefill)).rejects.toThrow('Payment processing cancelled by user');

    fail({ code: 2, description: 'Your payment was declined by the bank.' });
    await expect(payWithRazorpay(order, upi, prefill)).rejects.toThrow('Your payment was declined by the bank.');

    fail({ code: 0 });
    await expect(payWithRazorpay(order, upi, prefill)).rejects.toThrow('Payment not completed');
  });
});
