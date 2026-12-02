import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Button from '../../components/atoms/Button/Button';
import Field from '../../components/atoms/Field/Field';
import Tabs from '../../components/atoms/Tabs/Tabs';
import Auth from '../Auth/Auth';
import { Gift, Smartphone, Trash, Wallet } from '../../theme/icons';
import { ApiError, removePaymentMethod, savePaymentMethod, setDefaultPaymentMethod, type SavedPaymentMethod } from '../../api';
import { meQuery, paymentMethodsQuery, useUid } from '../../queries';
import { WALLETS, formatPrice } from '../../utils';
import { colors, fonts, radius, type } from '../../theme';

const KINDS = [
  { value: 'upi', label: 'UPI ID' },
  { value: 'wallet', label: 'Wallet' },
];
// the server's rules (readPaymentMethod in server/src/app.js), so Save only lights up for what it will take
const VPA = /^[\w.-]{2,256}@[a-z][a-z0-9]{1,63}$/i;
const MOBILE = /^[6-9]\d{9}$/;

const display = (m: SavedPaymentMethod) =>
  m.type === 'upi' ? { label: m.vpa, detail: 'UPI', Icon: Smartphone } : { label: `${m.provider} Wallet`, detail: `Linked to ${m.phone}`, Icon: Wallet };

// Save a UPI ID or a wallet. Cards are paid in Razorpay's window at checkout and never saved here.
function AddMethod({ uid }: { uid: string }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState('upi');
  const [vpa, setVpa] = useState('');
  const [provider, setProvider] = useState(WALLETS[0]);
  const [phone, setPhone] = useState('');
  const save = useMutation({
    mutationFn: () => savePaymentMethod(kind === 'upi' ? { type: 'upi', vpa: vpa.trim() } : { type: 'wallet', provider, phone }),
    onSuccess: () => {
      setVpa('');
      setPhone('');
      queryClient.invalidateQueries({ queryKey: paymentMethodsQuery(uid).queryKey });
    },
  });
  const valid = kind === 'upi' ? VPA.test(vpa.trim()) : MOBILE.test(phone);

  return (
    <View style={styles.form}>
      <Text accessibilityRole="header" style={styles.section}>
        Add a payment method
      </Text>
      <Tabs variant="segmented" tabs={KINDS} value={kind} onChange={setKind} />
      {kind === 'upi' ? (
        <Field label="UPI ID" placeholder="name@okicici" keyboardType="email-address" autoComplete="off" value={vpa} onChangeText={setVpa} />
      ) : (
        <>
          <View accessibilityRole="radiogroup" accessibilityLabel="Wallet" style={styles.chips}>
            {WALLETS.map((w) => (
              <Pressable
                key={w}
                accessibilityRole="radio"
                accessibilityState={{ checked: w === provider }}
                onPress={() => setProvider(w)}
                style={[styles.chip, w === provider && styles.chipOn]}
              >
                <Text style={[styles.chipText, w === provider && styles.chipTextOn]}>{w}</Text>
              </Pressable>
            ))}
          </View>
          <Field label="Mobile number linked to the wallet" placeholder="98765 43210" keyboardType="phone-pad" autoComplete="tel" maxLength={10} value={phone} onChangeText={setPhone} />
        </>
      )}
      {save.isError && (
        <Text accessibilityRole="alert" style={styles.error}>
          {save.error instanceof ApiError && save.error.status < 500 ? save.error.message : 'Couldn’t save. Please try again.'}
        </Text>
      )}
      <Button
        label={save.isPending ? 'Saving…' : 'Save'}
        color={colors.primary}
        onPress={() => save.mutate()}
        disabled={!valid || save.isPending}
        style={[styles.save, !valid && styles.dim]}
      />
      <Text style={styles.small}>Cards aren’t saved: for your security, pay by card at checkout in Razorpay’s window.</Text>
    </View>
  );
}

// The account's saved UPI IDs and wallets: the default is picked first at checkout. Tap one to make it the default.
function PaymentMethods() {
  const uid = useUid();
  const { data: methods = [] } = useQuery(paymentMethodsQuery(uid));
  const { data: me } = useQuery(meQuery(uid));
  const queryClient = useQueryClient();
  const [authOpen, setAuthOpen] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: paymentMethodsQuery(uid).queryKey });
  const makeDefault = useMutation({ mutationFn: setDefaultPaymentMethod, onSettled: refresh });
  const remove = useMutation({ mutationFn: removePaymentMethod, onSettled: refresh });

  const title = (
    <Text accessibilityRole="header" style={styles.title}>
      Payment Methods
    </Text>
  );
  if (!uid) {
    return (
      <View style={styles.page}>
        {title}
        <Text style={styles.subtitle}>Sign in to save UPI IDs and wallets for a quicker checkout.</Text>
        <Button label="Sign in" color={colors.primary} onPress={() => setAuthOpen(true)} style={styles.start} />
        <Auth open={authOpen} onClose={() => setAuthOpen(false)} />
      </View>
    );
  }

  return (
    <View style={styles.page}>
      {title}
      <Text style={styles.subtitle}>Your default method is picked first at checkout.</Text>

      <View style={styles.cash}>
        <View style={styles.iconTile}>
          <Gift size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.label}>PresentBox Cash</Text>
          <Text style={styles.detail}>Refunds land here; use it at checkout.</Text>
        </View>
        <Text style={styles.label}>{formatPrice(me?.cash ?? 0)}</Text>
      </View>

      {methods.length > 0 ? (
        <View accessibilityRole="radiogroup" style={styles.group}>
          {methods.map((m, i) => {
            const { label, detail, Icon } = display(m);
            return (
              <View key={m.id} style={[styles.row, i < methods.length - 1 && styles.divider]}>
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: m.isDefault }}
                  accessibilityLabel={`${label}, ${detail}`}
                  onPress={() => !m.isDefault && makeDefault.mutate(m.id)}
                  style={styles.main}
                >
                  <View style={styles.iconTile}>
                    <Icon size={18} color={colors.primary} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.label}>{label}</Text>
                    <Text style={styles.detail}>{detail}</Text>
                  </View>
                  {m.isDefault ? <Text style={styles.default}>Default</Text> : <View style={styles.radio} />}
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${label}`} onPress={() => remove.mutate(m.id)} style={styles.remove} hitSlop={8}>
                  <Trash size={16} color={colors.textMuted} />
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={styles.subtitle}>No saved payment methods yet.</Text>
      )}

      <AddMethod uid={uid} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  page: { gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  title: { ...type.largeTitle, color: colors.text },
  subtitle: { ...type.subhead, color: colors.textMuted },
  start: { alignSelf: 'flex-start' },
  cash: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: radius.lg, backgroundColor: colors.primaryTint },
  group: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingLeft: 16 },
  iconTile: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  label: { ...type.headline, color: colors.text },
  detail: { ...type.footnote, color: colors.textMuted },
  default: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryTint,
    ...type.caption,
    fontFamily: fonts.semiBold,
    color: colors.primary,
    overflow: 'hidden',
  },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.borderHover },
  remove: { padding: 16 },

  form: { gap: 12, marginTop: 12, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  section: { ...type.title3, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  chipText: { ...type.subhead, color: colors.text },
  chipTextOn: { fontFamily: fonts.semiBold, color: colors.primary },
  error: { ...type.footnote, fontFamily: fonts.medium, color: colors.primary },
  save: { alignSelf: 'flex-start' },
  dim: { opacity: 0.4 },
  small: { ...type.footnote, color: colors.textMuted },
});

export default PaymentMethods;
