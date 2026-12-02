import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import Button from '../../components/atoms/Button/Button';
import Auth from '../Auth/Auth';
import { ChevronRight, Package, RefreshCcw } from '../../theme/icons';
import type { Order } from '../../api';
import { ordersQuery, productsQuery, useUid } from '../../queries';
import { formatPrice } from '../../utils';
import { shop } from '../../store';
import { colors, fonts, radius, shadows, type } from '../../theme';

// 'Awaiting payment' never reaches the list (the server leaves unpaid orders out)
export const STATUS_COLORS: Record<Order['status'], string> = { 'Awaiting payment': colors.textMuted, Placed: colors.primary, Shipped: colors.primary, Delivered: colors.success, Cancelled: colors.textMuted };

export const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
// order ids are long; their first block is enough to tell orders apart
export const shortId = (id: string) => id.slice(0, 8).toUpperCase();

// Adds an order's gifts as they are sold today (an order keeps only a snapshot) and opens the cart.
// Ones no longer sold are skipped.
export function useBuyAgain() {
  const navigation = useNavigation();
  const { data: catalog } = useQuery(productsQuery);
  return (order: Order) => {
    order.items.forEach(({ productId, qty }) => {
      const product = catalog?.data.find((p) => p.id === productId);
      if (product) shop.addToCart(product, qty);
    });
    navigation.navigate('Cart');
  };
}

// The signed-in account's orders from the server, newest first. Each line shows the gift as it was ordered.
function Orders() {
  const navigation = useNavigation();
  const uid = useUid();
  const { data: orders } = useQuery(ordersQuery(uid));
  const buyAgain = useBuyAgain();
  const [authOpen, setAuthOpen] = useState(false);

  const empty = (title: string, text: string, button: React.ReactNode) => (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Package size={30} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
      {button}
    </View>
  );

  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>
        Your Orders
      </Text>

      {!uid &&
        empty(
          'Sign in to see your orders',
          'Your orders are saved to your account, on every device.',
          <Button label="Sign in" color={colors.primary} onPress={() => setAuthOpen(true)} style={styles.center} />,
        )}
      {orders?.length === 0 &&
        empty(
          'No orders yet',
          'When you place an order it shows up here, with live delivery updates.',
          <Button label="Browse gifts" color={colors.primary} onPress={() => navigation.navigate('Products')} style={styles.center} />,
        )}

      <View style={styles.list}>
        {orders?.map((order) => {
          const statusColor = STATUS_COLORS[order.status] ?? colors.text;
          return (
            <View key={order.id} accessibilityLabel={`Order ${shortId(order.id)}, ${order.status}`} style={styles.card}>
              <View style={styles.cardHead}>
                <View style={styles.flex}>
                  <Text style={styles.orderId}>Order {shortId(order.id)}</Text>
                  <Text style={styles.placed}>{`Placed on ${formatDate(order.createdAt)} · ${order.payment}`}</Text>
                </View>
                <Text style={[styles.status, { color: statusColor, borderColor: statusColor }]}>{order.status}</Text>
              </View>
              {!!order.statusNote && <Text style={[styles.note, { color: statusColor }]}>{order.statusNote}</Text>}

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
                    <Text style={styles.itemName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.itemMeta}>{`Qty ${item.qty} · ${formatPrice(item.price)}`}</Text>
                  </View>
                </Pressable>
              ))}

              <View style={styles.cardFoot}>
                <Text style={styles.total}>Total {formatPrice(order.total)}</Text>
                <View style={styles.footActions}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Buy order ${shortId(order.id)} again`} onPress={() => buyAgain(order)} hitSlop={8} style={styles.again}>
                    <RefreshCcw size={14} color={colors.primary} />
                    <Text style={styles.againText}>Buy again</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`View details of order ${shortId(order.id)}`}
                    onPress={() => navigation.navigate('OrderDetail', { id: order.id })}
                    hitSlop={8}
                    style={styles.again}
                  >
                    <Text style={styles.againText}>View details</Text>
                    <ChevronRight size={14} color={colors.primary} />
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}
      </View>

      <Auth open={authOpen} onClose={() => setAuthOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  center: { alignSelf: 'center', marginTop: 12 },
  title: { ...type.largeTitle, color: colors.text, marginBottom: 20 },
  list: { gap: 16, width: '100%', maxWidth: 720, alignSelf: 'center' },

  card: { gap: 10, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, boxShadow: shadows.card },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  orderId: { ...type.headline, color: colors.text },
  placed: { ...type.footnote, color: colors.textMuted },
  status: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1, ...type.caption, fontFamily: fonts.semiBold, overflow: 'hidden' },
  note: { ...type.subhead, fontFamily: fonts.medium },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: colors.surface },
  itemName: { ...type.subhead, fontFamily: fonts.semiBold, color: colors.text },
  itemMeta: { ...type.footnote, color: colors.textMuted },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator,
  },
  total: { ...type.headline, color: colors.text },
  footActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  again: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  againText: { ...type.subhead, fontFamily: fonts.semiBold, color: colors.primary },

  empty: { alignItems: 'center', gap: 8, paddingVertical: 48 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryTint, marginBottom: 8 },
  emptyTitle: { ...type.title3, color: colors.text },
  emptyText: { ...type.subhead, color: colors.textMuted, textAlign: 'center', maxWidth: 320 },
});

export default Orders;
