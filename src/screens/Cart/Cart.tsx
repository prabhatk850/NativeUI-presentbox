import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import AddressModal from '../../components/organisms/AddressModal/AddressModal';
import Auth from '../Auth/Auth';
import Button from '../../components/atoms/Button/Button';
import Stepper from '../../components/atoms/Stepper/Stepper';
import { MapPin, ShoppingCart, Trash } from '../../theme/icons';
import { useDeliveryAddress, useStock } from '../../queries';
import { cartCount, shop, useShop, type CartLine } from '../../store';
import { FREE_DELIVERY_FROM, cartTotals, formatPrice, priceValue } from '../../utils';
import { breakpoints, colors, fonts, radius, shadows, type } from '../../theme';

// stock: what's left (undefined = not tracked). More in the cart than that can't be ordered, so say so here.
function Line({ line, stock }: { line: CartLine; stock?: number }) {
  const { product: p, qty } = line;
  const short = stock !== undefined && qty > stock;
  return (
    <View style={styles.line}>
      <Image source={{ uri: p.img }} accessibilityLabel={p.name} style={styles.thumb} />
      <View style={styles.lineInfo}>
        <Text style={styles.lineName} numberOfLines={2}>
          {p.name}
        </Text>
        <Text style={styles.linePrice}>{p.price}</Text>
        {short && <Text style={styles.short}>{stock ? `Only ${stock} left: lower the quantity` : 'Out of stock: remove it to check out'}</Text>}
        <View style={styles.lineActions}>
          <Stepper value={qty} onChange={(n) => shop.setQty(p.id, n)} label={p.name} max={stock} />
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`} onPress={() => shop.setQty(p.id, 0)} style={styles.remove} hitSlop={8}>
            <Trash size={16} color={colors.textMuted} />
          </Pressable>
        </View>
      </View>
      <Text style={styles.lineTotal}>{formatPrice(priceValue(p.price) * qty)}</Text>
    </View>
  );
}

function Cart() {
  const user = useShop((s) => s.user);
  const cart = useShop((s) => s.cart);
  const address = useDeliveryAddress();
  const count = useShop(cartCount);
  const stock = useStock();
  const navigation = useNavigation();
  const wide = useWindowDimensions().width >= breakpoints.tablet;
  const [addressOpen, setAddressOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  // The server prices the order itself; these are what it will charge with today's prices.
  const { subtotal, delivery, total } = cartTotals(cart);
  const ready = !!user && !!address;
  // Checkout needs an account, then somewhere to deliver, then a way to pay (Checkout screen).
  // Signing in keeps the cart (see shop.loadAccount).
  const checkout = () => {
    if (!user) return setAuthOpen(true);
    if (!address) return setAddressOpen(true);
    navigation.navigate('Checkout');
  };

  return (
    <>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={styles.title}>
          Your Cart
        </Text>
        {count > 0 && <Text style={styles.count}>{`${count} item${count === 1 ? '' : 's'}`}</Text>}
      </View>

      {count === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <ShoppingCart size={30} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>Your cart is empty</Text>
          <Text style={styles.emptyText}>Find something they’ll love — flowers, cakes, room decor and more.</Text>
          <Button label="Browse gifts" color={colors.primary} onPress={() => navigation.navigate('Products')} style={styles.center} />
        </View>
      ) : (
        <View style={[styles.body, wide && styles.bodyWide]}>
          <View style={[styles.items, wide && styles.itemsWide]}>
            <View style={styles.address}>
              <MapPin size={20} color={colors.primary} />
              <View style={styles.addressInfo}>
                {address ? (
                  <>
                    <Text style={styles.addressName}>
                      Deliver to {address.name} · {address.label}
                    </Text>
                    <Text style={styles.addressLine} numberOfLines={2}>
                      {address.line}, {address.city} – {address.pincode}
                    </Text>
                  </>
                ) : (
                  <Text style={styles.addressName}>Where should we deliver?</Text>
                )}
              </View>
              <Pressable accessibilityRole="button" onPress={() => setAddressOpen(true)} hitSlop={8}>
                <Text style={styles.change}>{address ? 'Change' : 'Add address'}</Text>
              </Pressable>
            </View>
            {cart.map((l) => (
              <Line key={l.product.id} line={l} stock={stock[l.product.id]} />
            ))}
          </View>

          <View style={[styles.summary, wide && styles.summaryWide]}>
            <Text style={styles.summaryTitle}>Order summary</Text>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>Subtotal</Text>
              <Text style={styles.sumValue}>{formatPrice(subtotal)}</Text>
            </View>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>Delivery</Text>
              <Text style={[styles.sumValue, delivery === 0 && styles.free]}>{delivery ? formatPrice(delivery) : 'Free'}</Text>
            </View>
            {delivery > 0 && <Text style={styles.hint}>Add {formatPrice(FREE_DELIVERY_FROM - subtotal)} more for free delivery.</Text>}
            <View style={[styles.sumRow, styles.totalRow]}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text accessibilityLabel={`Total ${formatPrice(total)}`} style={styles.totalValue}>
                {formatPrice(total)}
              </Text>
            </View>
            <Button
              label={ready ? 'Continue to pay' : 'Proceed to checkout'}
              color={colors.primary}
              onPress={checkout}
              style={styles.block}
              pillStyle={styles.blockPill}
            />
          </View>
        </View>
      )}

      <AddressModal open={addressOpen} onClose={() => setAddressOpen(false)} />
      <Auth open={authOpen} onClose={() => setAuthOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  center: { alignSelf: 'center', marginTop: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginBottom: 20 },
  title: { ...type.largeTitle, color: colors.text },
  count: { ...type.subhead, color: colors.textMuted },

  body: { gap: 24 },
  bodyWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 40 },
  items: {},
  itemsWide: { flex: 1.6 },

  address: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    marginBottom: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  addressInfo: { flex: 1, gap: 2 },
  addressName: { ...type.subhead, fontFamily: fonts.semiBold, color: colors.text },
  addressLine: { ...type.footnote, color: colors.textMuted },
  change: { ...type.subhead, fontFamily: fonts.semiBold, color: colors.primary },

  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.separator,
  },
  thumb: { width: 84, height: 84, borderRadius: 12, backgroundColor: colors.surface },
  lineInfo: { flex: 1, gap: 2 },
  lineName: { ...type.headline, color: colors.text },
  linePrice: { ...type.footnote, color: colors.textMuted },
  short: { ...type.footnote, fontFamily: fonts.semiBold, color: colors.primary },
  lineActions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  remove: { padding: 6 },
  lineTotal: { ...type.subhead, fontFamily: fonts.semiBold, color: colors.text },

  summary: { gap: 12, padding: 20, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, boxShadow: shadows.card },
  summaryWide: { flex: 1, maxWidth: 380 },
  summaryTitle: { ...type.title3, color: colors.text, marginBottom: 4 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumLabel: { ...type.subhead, color: colors.textMuted },
  sumValue: { ...type.subhead, color: colors.text },
  free: { fontFamily: fonts.semiBold, color: colors.primary },
  hint: { ...type.footnote, color: colors.textMuted },
  totalRow: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator },
  totalLabel: { ...type.headline, color: colors.text },
  totalValue: { ...type.headline, color: colors.text },
  block: { alignSelf: 'stretch', marginTop: 4 },
  blockPill: { flex: 1, justifyContent: 'center', minHeight: 50, borderRadius: radius.md },

  empty: { alignItems: 'center', gap: 8, paddingVertical: 48 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryTint, marginBottom: 8 },
  emptyTitle: { ...type.title3, color: colors.text },
  emptyText: { ...type.subhead, color: colors.textMuted, textAlign: 'center', maxWidth: 320 },
});

export default Cart;
