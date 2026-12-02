import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import MainLayout from '../../components/templates/MainLayout/MainLayout';
import Button from '../../components/atoms/Button/Button';
import { Clock, CreditCard, Gift, Smartphone, Truck, Wallet, type LucideIcon } from '../../theme/icons';
import { ApiError, dropOrder, payOrder, placeOrder, type PaymentMethod } from '../../api';
import { meQuery, ordersQuery, paymentMethodsQuery, stockQuery, useAddresses, useDeliveryAddress, useUid } from '../../queries';
import { ONLINE_PAYMENTS, payWithRazorpay } from '../../services/razorpay';
import { shop, useShop } from '../../store';
import { cartTotals, formatPrice } from '../../utils';
import { colors, fonts, radius, type } from '../../theme';

const METHODS: { key: PaymentMethod; label: string; detail: string; icon: LucideIcon }[] = [
  { key: 'upi', label: 'UPI', detail: 'Google Pay, PhonePe, Paytm or any UPI app', icon: Smartphone },
  { key: 'card', label: 'Credit or debit card', detail: 'Visa, Mastercard, RuPay and Amex', icon: CreditCard },
  { key: 'wallet', label: 'Wallets', detail: 'Paytm, PhonePe, Amazon Pay and more', icon: Wallet },
  { key: 'paylater', label: 'Pay Later', detail: 'Simpl, LazyPay and more', icon: Clock },
  { key: 'cash', label: 'PresentBox Cash', detail: '', icon: Gift }, // detail: the balance
  { key: 'cod', label: 'Cash on delivery', detail: 'Pay when your gift arrives', icon: Truck },
];
const isOnline = (m: PaymentMethod) => m !== 'cash' && m !== 'cod';

// Pick how to pay for the cart, then pay. Online methods open Razorpay's checkout; the order counts once the
// server has checked Razorpay's signed response (POST /api/orders/:id/pay).
function Checkout() {
  const uid = useUid();
  const user = useShop((s) => s.user);
  const cart = useShop((s) => s.cart);
  const { data: addresses } = useAddresses();
  const address = useDeliveryAddress();
  const { data: me } = useQuery(meQuery(uid));
  const { data: saved } = useQuery(paymentMethodsQuery(uid));
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<PaymentMethod | null>(null);
  const [notice, setNotice] = useState('');

  const { total } = cartTotals(cart);
  const cash = me?.cash ?? 0;
  const online = ONLINE_PAYMENTS && !!me?.onlinePayments;
  // why a method can't be used for this order, or null when it can
  const unavailable = (m: PaymentMethod) =>
    isOnline(m) && !online
      ? ONLINE_PAYMENTS
        ? 'Not available yet'
        : 'Pay online on our website for now'
      : m === 'cash' && cash < total
        ? `Balance ${formatPrice(cash)}: not enough for this order`
        : null;
  // the default saved method (Payment methods screen) comes first: its kind, upi or wallet
  const method = picked ?? (online ? (saved?.find((m) => m.isDefault)?.type ?? 'upi') : 'cod');

  const pay = useMutation({
    // null once the order is placed, else why Razorpay's checkout didn't take the payment
    mutationFn: async () => {
      const order = await placeOrder({ items: cart.map((l) => ({ productId: l.product.id, qty: l.qty })), addressId: address!.id, payment: method });
      if (!order.razorpay) return null;
      const chosen = METHODS.find((m) => m.key === method)!;
      // contact in the +91 form Razorpay's checkout expects
      const paid = await payWithRazorpay(order.razorpay, chosen, { name: user!.name, email: user!.email, contact: `+91${address!.phone}` }).catch((e: Error) => e);
      if (paid instanceof Error) {
        await dropOrder(order.id); // its stock goes back
        return `${paid.message.replace(/\.$/, '')}. The order wasn’t placed: try again or choose another way to pay.`;
      }
      await payOrder(order.id, paid);
      return null;
    },
    onSuccess: (unpaid) => {
      if (unpaid) return setNotice(unpaid);
      shop.clearCart();
      queryClient.invalidateQueries({ queryKey: ordersQuery(uid).queryKey });
      queryClient.invalidateQueries({ queryKey: meQuery(uid).queryKey }); // the PresentBox Cash balance
      navigation.navigate('Orders');
    },
    // the server explains refusals: "Only 2 left of …", not enough PresentBox Cash, a payment it couldn't verify
    onError: (e) => setNotice(e instanceof ApiError && e.status !== 500 ? e.message : 'We couldn’t place your order. Please try again.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: stockQuery.queryKey }),
  });

  const title = (
    <Text accessibilityRole="header" style={styles.title}>
      Payment
    </Text>
  );
  if (user && cart.length && (!me || !addresses)) return <View style={styles.page}>{title}</View>; // loading
  if (!user || !cart.length || !address) {
    return (
      <View style={styles.page}>
        {title}
        <Text style={styles.subtitle}>Nothing to pay for yet: add gifts and a delivery address in your cart.</Text>
        <Button label="Go to cart" color={colors.primary} onPress={() => navigation.navigate('Cart')} style={styles.start} />
      </View>
    );
  }

  return (
    <View style={styles.page}>
      {title}
      <Text style={styles.subtitle}>{`Deliver to ${address.name} · ${address.label}, ${address.city}`}</Text>

      <View accessibilityRole="radiogroup" style={styles.group}>
        {METHODS.map((m, i) => {
          const why = unavailable(m.key);
          const detail = why ?? (m.key === 'cash' ? `Balance ${formatPrice(cash)}` : m.detail);
          const selected = m.key === method && !why;
          const Icon = m.icon;
          return (
            <Pressable
              key={m.key}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: !!why }}
              accessibilityLabel={`${m.label}, ${detail}`}
              disabled={!!why}
              onPress={() => setPicked(m.key)}
              style={[styles.row, i < METHODS.length - 1 && styles.divider, !!why && styles.dim]}
            >
              <View style={styles.iconTile}>
                <Icon size={18} color={colors.primary} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.label}>{m.label}</Text>
                <Text style={styles.detail}>{detail}</Text>
              </View>
              <View style={[styles.radio, selected && styles.radioOn]} />
            </Pressable>
          );
        })}
      </View>

      <View style={styles.totalRow}>
        <Text style={styles.total}>To pay</Text>
        <Text style={styles.total}>{formatPrice(total)}</Text>
      </View>
      {!!notice && (
        <Text accessibilityRole="alert" style={styles.notice}>
          {notice}
        </Text>
      )}
      <Button
        label={pay.isPending ? 'Please wait…' : method === 'cod' ? `Place order · ${formatPrice(total)}` : `Pay ${formatPrice(total)}`}
        color={colors.primary}
        onPress={() => {
          setNotice('');
          pay.mutate();
        }}
        disabled={pay.isPending || !!unavailable(method)}
        style={styles.block}
        pillStyle={styles.blockPill}
      />
    </View>
  );
}

// its own route (/checkout) rather than a CMS page: a step of the cart, not content
export function CheckoutScreen() {
  return (
    <MainLayout>
      <Checkout />
    </MainLayout>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  page: { gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  title: { ...type.largeTitle, color: colors.text },
  subtitle: { ...type.subhead, color: colors.textMuted, marginBottom: 4 },
  start: { alignSelf: 'flex-start' },
  group: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
  dim: { opacity: 0.5 },
  iconTile: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryTint },
  label: { ...type.headline, color: colors.text },
  detail: { ...type.footnote, color: colors.textMuted },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.borderHover },
  radioOn: { borderWidth: 6, borderColor: colors.primary },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8 },
  total: { ...type.headline, color: colors.text },
  notice: { padding: 12, borderRadius: 12, backgroundColor: colors.primaryTint, ...type.footnote, fontFamily: fonts.medium, color: colors.primary },
  block: { alignSelf: 'stretch' },
  blockPill: { flex: 1, justifyContent: 'center', minHeight: 50, borderRadius: radius.md },
});

export default Checkout;
