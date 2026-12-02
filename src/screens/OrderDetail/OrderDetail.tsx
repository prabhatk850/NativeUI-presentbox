import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import MainLayout from '../../components/templates/MainLayout/MainLayout';
import Button from '../../components/atoms/Button/Button';
import { Check, CircleX, LifeBuoy, MapPin, Package, RefreshCcw, Wallet, type LucideIcon } from '../../theme/icons';
import type { Order, OrderStatus } from '../../api';
import { ordersQuery, useUid } from '../../queries';
import { formatPrice } from '../../utils';
import type { RootStackParamList } from '../../app/navigation';
import { STATUS_COLORS, formatDate, shortId, useBuyAgain } from '../Orders/Orders';
import { colors, fonts, radius, shadows, type } from '../../theme';

const STEPS: OrderStatus[] = ['Placed', 'Shipped', 'Delivered'];
const formatTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

// when the order reached a status: placing is createdAt, later ones come from the admin's updates (order.history)
const reachedAt = (order: Order, status: OrderStatus) =>
  status === 'Placed' ? order.createdAt : order.history?.filter((h) => h.status === status).pop()?.at;

// what happened to the money. Orders from before payments were tracked have no `paid`; delivered ones were paid.
function paymentState(order: Order) {
  if (order.status === 'Cancelled') return order.paid ? `Refunded ${formatPrice(order.total)} as PresentBox Cash` : 'Not charged';
  if (order.paid || order.status === 'Delivered') return order.paidAt ? `Paid on ${formatDate(order.paidAt)}` : 'Paid';
  return `Pay ${formatPrice(order.total)} when it arrives`;
}

function Section({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Icon size={18} color={colors.primary} />
        <Text accessibilityRole="header" style={styles.cardTitle}>
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

function BillRow({ label, value, total }: { label: string; value: string; total?: boolean }) {
  return (
    <View style={styles.billRow}>
      <Text style={total ? styles.strong : styles.muted}>{label}</Text>
      <Text accessibilityLabel={`${label} ${value}`} style={total ? styles.strong : styles.value}>
        {value}
      </Text>
    </View>
  );
}

// One of the signed-in account's orders: progress, gifts, bill, delivery address and payment.
// ponytail: read from the newest 50 orders the Orders screen loads; add GET /api/orders/:id when links to older ones matter
function OrderDetail({ id }: { id: string }) {
  const navigation = useNavigation();
  const uid = useUid();
  const { data: orders } = useQuery(ordersQuery(uid));
  const buyAgain = useBuyAgain();
  const order = orders?.find((o) => o.id === id);

  if (uid && !orders) return null; // loading
  if (!order) {
    return (
      <View style={styles.empty}>
        <View style={styles.emptyIcon}>
          <Package size={30} color={colors.primary} />
        </View>
        <Text style={styles.emptyTitle}>We couldn’t find this order</Text>
        <Text style={styles.emptyText}>Sign in with the account that placed it, or find it in your orders.</Text>
        <Button label="Your orders" color={colors.primary} onPress={() => navigation.navigate('Orders')} style={styles.center} />
      </View>
    );
  }

  const color = STATUS_COLORS[order.status];
  const reached = STEPS.indexOf(order.status); // -1 when cancelled
  const cancelledAt = reachedAt(order, 'Cancelled');
  const { address } = order;

  return (
    <View style={styles.page}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.title}>
            Order {shortId(order.id)}
          </Text>
          <Text style={styles.muted}>Placed on {formatTime(order.createdAt)}</Text>
        </View>
        <Text style={[styles.status, { color, borderColor: color }]}>{order.status}</Text>
      </View>

      <View style={styles.card}>
        {reached < 0 ? (
          <View style={styles.cancelled}>
            <CircleX size={20} color={colors.textMuted} />
            <Text style={styles.strong}>{cancelledAt ? `Cancelled on ${formatDate(cancelledAt)}` : 'Cancelled'}</Text>
          </View>
        ) : (
          <View style={styles.steps}>
            {STEPS.map((step, i) => {
              const done = i <= reached;
              const at = done ? reachedAt(order, step) : undefined;
              return (
                <View key={step} accessibilityLabel={done ? `${step}${at ? ` on ${formatDate(at)}` : ''}` : `${step}: not yet`} style={styles.step}>
                  {i > 0 && <View style={[styles.line, done && styles.lineDone]} />}
                  <View style={[styles.dot, done && styles.dotDone]}>{done && <Check size={14} color={colors.white} />}</View>
                  <Text style={[styles.stepLabel, done && styles.stepDone]}>{step}</Text>
                  {!!at && <Text style={styles.small}>{formatDate(at)}</Text>}
                </View>
              );
            })}
          </View>
        )}
        {!!order.statusNote && <Text style={[styles.note, { color }]}>{order.statusNote}</Text>}
      </View>

      <Section icon={Package} title={`${order.items.length} ${order.items.length === 1 ? 'gift' : 'gifts'}`}>
        {order.items.map((item) => (
          <Pressable
            key={item.productId}
            accessibilityRole="button"
            accessibilityLabel={`View ${item.name}`}
            onPress={() => navigation.navigate('ProductDetail', { id: item.productId })}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <Image source={{ uri: item.img }} style={styles.thumb} />
            <View style={styles.flex}>
              <Text style={styles.itemName} numberOfLines={2}>
                {item.name}
              </Text>
              <Text style={styles.muted}>{`Qty ${item.qty} × ${formatPrice(item.price)}`}</Text>
            </View>
            <Text style={styles.value}>{formatPrice(item.price * item.qty)}</Text>
          </Pressable>
        ))}
        <View style={styles.bill}>
          <BillRow label="Subtotal" value={formatPrice(order.subtotal)} />
          <BillRow label="Delivery" value={order.delivery ? formatPrice(order.delivery) : 'Free'} />
          <BillRow label="Total" value={formatPrice(order.total)} total />
        </View>
      </Section>

      <Section icon={MapPin} title="Delivery address">
        <Text style={styles.strong}>{`${address.name} · ${address.label}`}</Text>
        <Text style={styles.muted}>{address.line}</Text>
        <Text style={styles.muted}>{`${address.city} – ${address.pincode}`}</Text>
        <Text style={styles.muted}>{`Phone ${address.phone}`}</Text>
      </Section>

      <Section icon={Wallet} title="Payment">
        <Text style={styles.strong}>{order.payment}</Text>
        <Text style={styles.muted}>{paymentState(order)}</Text>
        {/* selectable, to quote when contacting support */}
        {!!order.paymentId && (
          <Text selectable style={styles.small}>
            Payment ID {order.paymentId}
          </Text>
        )}
        <Text selectable style={styles.small}>
          Order ID {order.id}
        </Text>
      </Section>

      <View style={styles.actions}>
        <Button label="Buy again" icon={RefreshCcw} color={colors.primary} onPress={() => buyAgain(order)} />
        <Button label="Need help?" icon={LifeBuoy} onPress={() => navigation.navigate('Help')} pillStyle={styles.outline} />
      </View>
    </View>
  );
}

// its own route (/orders/:id) rather than a CMS page: one account's data
export function OrderDetailScreen({ route }: NativeStackScreenProps<RootStackParamList, 'OrderDetail'>) {
  return (
    <MainLayout>
      <OrderDetail id={route.params.id} />
    </MainLayout>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  center: { alignSelf: 'center', marginTop: 12 },
  page: { gap: 16, width: '100%', maxWidth: 720, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { ...type.largeTitle, color: colors.text },
  status: { marginTop: 8, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1, ...type.caption, fontFamily: fonts.semiBold, overflow: 'hidden' },
  muted: { ...type.subhead, color: colors.textMuted },
  small: { ...type.footnote, color: colors.textMuted },
  value: { ...type.subhead, color: colors.text },
  strong: { ...type.headline, color: colors.text },
  note: { ...type.subhead, fontFamily: fonts.medium, textAlign: 'center' },

  card: { gap: 10, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, boxShadow: shadows.card },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { ...type.headline, color: colors.text },

  // progress: one column per step, each line joining a dot to the one before it
  steps: { flexDirection: 'row' },
  step: { flex: 1, alignItems: 'center', gap: 4 },
  line: { position: 'absolute', top: 13, left: '-50%', right: '50%', marginLeft: 18, marginRight: 18, height: 2, backgroundColor: colors.border },
  lineDone: { backgroundColor: colors.primary },
  dot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  dotDone: { borderColor: colors.primary, backgroundColor: colors.primary },
  stepLabel: { ...type.subhead, color: colors.textMuted },
  stepDone: { fontFamily: fonts.semiBold, color: colors.text },
  cancelled: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: colors.surface },
  itemName: { ...type.subhead, fontFamily: fonts.semiBold, color: colors.text },
  bill: { gap: 6, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator },
  billRow: { flexDirection: 'row', justifyContent: 'space-between' },

  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  outline: { borderWidth: 1, borderColor: colors.border },

  empty: { alignItems: 'center', gap: 8, paddingVertical: 48 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryTint, marginBottom: 8 },
  emptyTitle: { ...type.title3, color: colors.text },
  emptyText: { ...type.subhead, color: colors.textMuted, textAlign: 'center', maxWidth: 320 },
});

export default OrderDetail;
