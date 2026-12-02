import React, { useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import MainLayout from '../../components/templates/MainLayout/MainLayout';
import Button from '../../components/atoms/Button/Button';
import Search from '../../components/atoms/Search/Search';
import { setStock } from '../../api';
import { meQuery, productsQuery, stockQuery, useStock, useUid } from '../../queries';
import { LOW_STOCK, type Product } from '../../utils';
import { colors, fonts, radius, type } from '../../theme';

const status = (stock?: number) =>
  stock === undefined ? 'Not tracked' : stock === 0 ? 'Out of stock' : stock <= LOW_STOCK ? `Low: ${stock} left` : `${stock} in stock`;

// One gift: type the stock and save. Empty stops tracking it (unlimited); orders take from a tracked number.
function StockRow({ product, stock }: { product: Product; stock?: number }) {
  const saved = stock === undefined ? '' : String(stock);
  const [value, setValue] = useState(saved);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: () => setStock(product.id, value.trim() === '' ? null : Number(value.trim())),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: stockQuery.queryKey }),
  });
  const canSave = /^\d{0,5}$/.test(value.trim()) && value.trim() !== saved && !save.isPending;
  const alert = stock !== undefined && stock <= LOW_STOCK;

  return (
    <View style={styles.row}>
      <Image source={{ uri: product.img }} style={styles.thumb} />
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={1}>
          {product.name}
        </Text>
        <Text style={[styles.status, alert && styles.alert]}>{status(stock)}</Text>
        {save.isError && <Text style={styles.alert}>Couldn’t save. Please try again.</Text>}
      </View>
      <TextInput
        accessibilityLabel={`Stock for ${product.name}`}
        value={value}
        onChangeText={setValue}
        keyboardType="number-pad"
        maxLength={5}
        placeholder="∞"
        placeholderTextColor={colors.textSubtle}
        style={styles.input}
      />
      <Button
        label={save.isPending ? 'Saving…' : 'Save'}
        accessibilityLabel={`Save stock for ${product.name}`}
        color={colors.primary}
        onPress={() => save.mutate()}
        disabled={!canSave}
        style={!canSave && styles.dim}
      />
    </View>
  );
}

// Admins only (the server checks the role too): stock for every gift in the catalog.
function Inventory() {
  const uid = useUid();
  const { data: me } = useQuery(meQuery(uid));
  const { data: catalog } = useQuery(productsQuery);
  const stock = useStock();
  const [query, setQuery] = useState('');

  const title = (
    <Text accessibilityRole="header" style={styles.title}>
      Inventory
    </Text>
  );
  if (!uid || (me && me.role !== 'admin')) {
    return (
      <View style={styles.page}>
        {title}
        <Text style={styles.subtitle}>Only admins can manage inventory.</Text>
      </View>
    );
  }
  if (!me || !catalog) return <View style={styles.page}>{title}</View>;

  const words = query.trim().toLowerCase();
  const products = catalog.data.filter((p) => p.name.toLowerCase().includes(words));
  const count = (test: (n: number) => boolean) => catalog.data.filter((p) => stock[p.id] !== undefined && test(stock[p.id])).length;

  return (
    <View style={styles.page}>
      {title}
      <Text style={styles.subtitle}>
        {`${count((n) => n === 0)} out of stock · ${count((n) => n > 0 && n <= LOW_STOCK)} low. Leave a gift empty to sell it without a limit.`}
      </Text>
      <Search placeholder="Search gifts" value={query} onChangeText={setQuery} fullWidth />
      <View style={styles.list}>
        {products.map((p) => (
          // keyed by the saved stock too, so the field shows the new number after a save
          <StockRow key={`${p.id}:${stock[p.id]}`} product={p} stock={stock[p.id]} />
        ))}
      </View>
    </View>
  );
}

// its own route (/inventory) rather than a CMS page: an admin tool, not content
export function InventoryScreen() {
  return (
    <MainLayout>
      <Inventory />
    </MainLayout>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  page: { gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  title: { ...type.largeTitle, color: colors.text },
  subtitle: { ...type.subhead, color: colors.textMuted, marginBottom: 4 },
  list: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.separator,
  },
  thumb: { width: 48, height: 48, borderRadius: 10, backgroundColor: colors.surface },
  name: { ...type.headline, color: colors.text },
  status: { ...type.footnote, color: colors.textMuted },
  alert: { ...type.footnote, fontFamily: fonts.semiBold, color: colors.primary },
  input: {
    width: 72,
    height: 40,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    backgroundColor: colors.input,
    textAlign: 'right',
    ...type.body,
    color: colors.text,
  },
  dim: { opacity: 0.4 },
});

export default Inventory;
