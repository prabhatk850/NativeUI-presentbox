import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, Heart, ShoppingCart, Star } from '../../../theme/icons';
import { stockLabel } from '../../../utils';
import { colors, fonts, radius, type } from '../../../theme';

export type ProductLayout = 'list' | 'grid';
type Props = {
  type?: string; // badge such as "New", shown like Apple's orange "New" label
  rating: number;
  name: string;
  price: string;
  img: string;
  layout?: ProductLayout; // list = row with thumbnail, grid = square tile
  onPress?: () => void;
  wishlisted?: boolean;
  onToggleWishlist?: () => void; // shows the heart on the image
  onAddToCart?: () => void; // shows the "Add to cart" button
  cartVerb?: 'Add' | 'Move'; // "Move to cart" in the wishlist
  stock?: number; // left in stock; undefined = not tracked. 0 disables adding to the cart
};

// The whole card is one tap target, as in native store apps (no separate arrow button).
function ProductCard({ type: badge, rating, name, price, img, layout = 'grid', onPress, wishlisted = false, onToggleWishlist, onAddToCart, cartVerb = 'Add', stock }: Props) {
  const list = layout === 'list';
  const soldOut = stock === 0;
  const stockNote = stockLabel(stock);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${name}`}
      onPress={onPress}
      style={({ pressed }) => [list ? styles.row : styles.tile, pressed && styles.pressed]}
    >
      <View style={list ? styles.thumb : styles.image}>
        <Image source={{ uri: img }} accessibilityLabel={name} style={styles.fill} resizeMode="cover" />
        {onToggleWishlist && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={wishlisted ? `Remove ${name} from wishlist` : `Add ${name} to wishlist`}
            accessibilityState={{ selected: wishlisted }}
            onPress={onToggleWishlist}
            style={[styles.heart, list && styles.heartSmall]}
            hitSlop={6}
          >
            <Heart size={list ? 13 : 16} color={wishlisted ? colors.primary : colors.text} fill={wishlisted ? colors.primary : 'transparent'} />
          </Pressable>
        )}
      </View>
      <View style={list ? styles.rowInfo : styles.tileInfo}>
        {/* Badge and stock note sit inline (not on their own lines) so every grid tile is the same height. */}
        <View style={styles.inline}>
          <Text style={[list ? styles.rowName : styles.tileName, styles.shrink]} numberOfLines={list ? 2 : 1}>
            {name}
          </Text>
          {!!badge && <Text style={styles.badge} numberOfLines={1}>{badge}</Text>}
        </View>
        <Text style={styles.price}>{price}</Text>
        <View style={[styles.inline, styles.rating]}>
          <View style={styles.stars}>
            <Star size={12} color={colors.star} fill={colors.star} />
            <Text style={styles.ratingText}>{rating}</Text>
          </View>
          {!!stockNote && <Text style={[styles.stock, styles.shrink]} numberOfLines={1}>{stockNote}</Text>}
        </View>
        {onAddToCart && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${cartVerb} ${name} to cart`}
            accessibilityState={{ disabled: soldOut }}
            disabled={soldOut}
            onPress={onAddToCart}
            style={({ pressed }) => [styles.add, soldOut && styles.addDisabled, pressed && styles.pressed]}
          >
            <ShoppingCart size={14} color={colors.white} />
            <Text style={styles.addText}>{cartVerb} to cart</Text>
          </Pressable>
        )}
      </View>
      {list && !onAddToCart && <ChevronRight size={18} color={colors.textSubtle} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  fill: { width: '100%', height: '100%' },

  // grid tile
  tile: { flex: 1 },
  image: { width: '100%', aspectRatio: 1, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
  tileInfo: { paddingTop: 10, gap: 2 },
  tileName: { ...type.subhead, fontFamily: fonts.semiBold, color: colors.text },

  // list row
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  thumb: { width: 88, height: 88, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface },
  rowInfo: { flex: 1, gap: 2 },
  rowName: { ...type.headline, color: colors.text },

  inline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  shrink: { flexShrink: 1 },
  badge: {
    ...type.caption,
    fontFamily: fonts.semiBold,
    color: colors.white,
    backgroundColor: colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: 'hidden', // iOS Text ignores borderRadius without it
    flexShrink: 0, // the title truncates instead (web shrank this to "Ne/w")
  },
  price: { ...type.subhead, color: colors.text },
  rating: { marginTop: 2 },
  stars: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingText: { ...type.footnote, color: colors.textMuted },
  heart: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
  },
  heartSmall: { top: 4, right: 4, width: 26, height: 26, borderRadius: 13 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  addText: { ...type.caption, fontFamily: fonts.semiBold, color: colors.white },
  addDisabled: { backgroundColor: colors.textSubtle },
  stock: { ...type.caption, fontFamily: fonts.semiBold, color: colors.primary },
});

export default ProductCard;
