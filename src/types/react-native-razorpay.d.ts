// react-native-razorpay ships its types as source but no declaration for the package itself
declare module 'react-native-razorpay' {
  import type { PaymentSuccessData, RazorpayOptions } from 'react-native-razorpay/src/types';

  const RazorpayCheckout: { open(options: RazorpayOptions): Promise<PaymentSuccessData> };
  export default RazorpayCheckout;
}
