// app/(tabs)/closet.tsx — FULL REPLACEMENT (thumbnails). Real garment crops
// where they exist, color swatches as fallback.
// Unconfirmed extractions arrive as amber cards: confirm / merge / remove.
// Confirmed items live in the grid with "worn in N fits".

import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { generateGarmentImage } from '../../lib/api';
import { colors, fonts, gradient, radius } from '../../constants/theme';
import { supabase } from '../../lib/supabase';

type Item = {
  id: string;
  category: 'top' | 'bottom' | 'shoes' | 'layer' | 'accessory';
  label: string;
  color: string | null;
  pattern: string | null;
  thumb_path: string | null;
  vibe_tags: string[];
  status: 'unconfirmed' | 'confirmed' | 'merged';
  dup_candidate: string | null;
  created_at: string;
};

const CATS: { label: string; value: Item['category'] | null }[] = [
  { label: 'All', value: null },
  { label: 'Tops', value: 'top' },
  { label: 'Bottoms', value: 'bottom' },
  { label: 'Shoes', value: 'shoes' },
  { label: 'Layers', value: 'layer' },
  { label: 'Accessories', value: 'accessory' },
];

// crude but effective: garment color name -> swatch hex
const COLOR_HEX: Record<string, string> = {
  black: '#1F1D1B', white: '#E9E4DC', cream: '#E4D6BE', ivory: '#E7DfCf',
  beige: '#CBB49A', tan: '#B98A5E', brown: '#6B4A32', camel: '#B08454',
  navy: '#22304A', blue: '#3A5A8C', denim: '#4A6A96', teal: '#2E6B6B',
  red: '#A8302B', maroon: '#6B2430', burgundy: '#5E2233', pink: '#C97B93',
  purple: '#6B4A8C', lavender: '#9C8CBF', green: '#3F6B4A', olive: '#6B6B3F',
  sage: '#8CA48C', yellow: '#C9A83A', mustard: '#B8862E', orange: '#BF6B2E',
  grey: '#7A7672', gray: '#7A7672', charcoal: '#3F3B38', gold: '#B08D3E',
  silver: '#9CA0A4', mid: '#4A6A96', light: '#8CA0B8', dark: '#3A3632',
};
function swatch(color: string | null): string {
  if (!color) return colors.veil2;
  const first = color.toLowerCase().split(/[\s-]+/)[0];
  return COLOR_HEX[first] ?? colors.veil2;
}

export default function ClosetScreen() {
  const [items, setItems] = useState<Item[]>([]);
  const [wornCounts, setWornCounts] = useState<Record<string, number>>({});
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<Item['category'] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const { data: rows, error: e1 } = await supabase
      .from('closet_items')
      .select('*')
      .in('status', ['unconfirmed', 'confirmed'])
      .order('created_at', { ascending: false });
    if (e1) { setError(e1.message); return; }
    setItems((rows ?? []) as Item[]);

    // signed URLs for garment thumbs (private bucket)
    const withThumbs = ((rows ?? []) as Item[]).filter((i) => i.thumb_path);
    if (withThumbs.length) {
      const { data: signed } = await supabase.storage
        .from('fit-pics')
        .createSignedUrls(withThumbs.map((i) => i.thumb_path!), 3600);
      const byPath: Record<string, string> = {};
      for (const s of signed ?? []) {
        if (s.signedUrl && s.path) byPath[s.path] = s.signedUrl;
      }
      const map: Record<string, string> = {};
      for (const i of withThumbs) {
        if (i.thumb_path && byPath[i.thumb_path]) map[i.id] = byPath[i.thumb_path];
      }
      setThumbs(map);
    } else {
      setThumbs({});
    }

    const { data: links } = await supabase.from('rating_items').select('item_id');
    const counts: Record<string, number> = {};
    for (const l of links ?? []) counts[l.item_id] = (counts[l.item_id] ?? 0) + 1;
    setWornCounts(counts);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const labelById = useMemo(() => {
    const m: Record<string, string> = {};
    for (const it of items) m[it.id] = it.label;
    return m;
  }, [items]);

  const unconfirmed = items.filter((i) => i.status === 'unconfirmed');
  const confirmed = items.filter(
    (i) => i.status === 'confirmed' && (filter === null || i.category === filter),
  );

  // ---- actions ----
  const confirmNew = async (item: Item) => {
    setBusyId(item.id);
    const { error: e } = await supabase
      .from('closet_items')
      .update({ status: 'confirmed', dup_candidate: null })
      .eq('id', item.id);
    if (e) {
      setError(e.message);
    } else {
      // every confirmed item generates — tiny items now have zoomed crops
      // as source material, so the model has something real to look at
      generateGarmentImage(item.id).catch((err) =>
        console.warn('flat-lay skipped:', err?.message),
      );
    }
    await load();
    setBusyId(null);
  };

  const mergeInto = async (item: Item) => {
    if (!item.dup_candidate) return;
    setBusyId(item.id);
    try {
      const target = item.dup_candidate;
      const { data: links } = await supabase
        .from('rating_items').select('rating_id').eq('item_id', item.id);
      if (links && links.length) {
        await supabase.from('rating_items').upsert(
          links.map((l) => ({ rating_id: l.rating_id, item_id: target })),
          { onConflict: 'rating_id,item_id', ignoreDuplicates: true },
        );
        await supabase.from('rating_items').delete().eq('item_id', item.id);
      }
      const { error: e } = await supabase
        .from('closet_items')
        .update({ status: 'merged', merged_into: target })
        .eq('id', item.id);
      if (e) setError(e.message);
    } catch (e: any) {
      setError(e.message);
    }
    await load();
    setBusyId(null);
  };

  const remove = async (item: Item) => {
    setBusyId(item.id);
    const { error: e } = await supabase.from('closet_items').delete().eq('id', item.id);
    if (e) setError(e.message);
    await load();
    setBusyId(null);
  };

  return (
    <ScrollView
      style={styles.wrap}
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.vermilion}
          colors={[colors.vermilion]}
          progressBackgroundColor={colors.veil}
        />
      }
    >
      <Text style={styles.title}>Closet</Text>
      <Text style={styles.subtitle}>
        {items.filter((i) => i.status === 'confirmed').length} items \u00B7 built from your fit pics
      </Text>

      {/* filters */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
        {CATS.map((c) => {
          const on = filter === c.value;
          return (
            <Pressable key={c.label} onPress={() => setFilter(c.value)} style={{ marginRight: 8 }}>
              {on ? (
                <LinearGradient
                  colors={[...gradient]}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={styles.chip}
                >
                  <Text style={styles.chipTextOn}>{c.label}</Text>
                </LinearGradient>
              ) : (
                <View style={[styles.chip, styles.chipOff]}>
                  <Text style={styles.chipText}>{c.label}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      {error && <Text style={styles.error}>{error}</Text>}

      {/* unconfirmed queue */}
      {unconfirmed.map((item) => (
        <View key={item.id} style={styles.newCard}>
          <View style={styles.newCardTop}>
            {thumbs[item.id] ? (
              <Image source={{ uri: thumbs[item.id] }} style={styles.swatch} />
            ) : (
              <View style={[styles.swatch, { backgroundColor: swatch(item.color) }]} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.itemLabel}>{item.label}</Text>
              <Text style={styles.newQuestion}>
                {item.dup_candidate
                  ? `New from a fit pic \u2014 or the same as \u201C${labelById[item.dup_candidate] ?? 'an existing item'}\u201D?`
                  : 'New from a fit pic \u2014 add to your closet?'}
              </Text>
            </View>
            <Pressable onPress={() => remove(item)} hitSlop={10} disabled={busyId === item.id}>
              <Feather name="x" size={16} color={colors.mist} />
            </Pressable>
          </View>
          <View style={styles.newActions}>
            <Pressable
              style={styles.actionBtn}
              onPress={() => confirmNew(item)}
              disabled={busyId === item.id}
            >
              <Text style={styles.actionText}>{'It\u2019s new \u2713'}</Text>
            </Pressable>
            {item.dup_candidate && (
              <Pressable
                style={styles.actionBtn}
                onPress={() => mergeInto(item)}
                disabled={busyId === item.id}
              >
                <Text style={styles.actionText}>{'Same item \u21C6'}</Text>
              </Pressable>
            )}
          </View>
        </View>
      ))}

      {/* confirmed grid */}
      {confirmed.length === 0 && unconfirmed.length === 0 ? (
        <View style={styles.empty}>
          <Feather name="camera" size={26} color={colors.mist} />
          <Text style={styles.emptyText}>
            Rate a fit and your closet builds itself.
          </Text>
        </View>
      ) : (
        <View style={styles.grid}>
          {confirmed.map((item) => (
            <View key={item.id} style={styles.card}>
              {thumbs[item.id] ? (
                <Image source={{ uri: thumbs[item.id] }} style={styles.cardSwatch} />
              ) : (
                <View style={[styles.cardSwatch, { backgroundColor: swatch(item.color) }]} />
              )}
              <Text style={styles.itemLabel} numberOfLines={2}>{item.label}</Text>
              <Text style={styles.wornText}>
                {`worn in ${wornCounts[item.id] ?? 0} ${((wornCounts[item.id] ?? 0) === 1) ? 'fit' : 'fits'}`}
              </Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.ink },
  scroll: { padding: 22, paddingTop: 60, paddingBottom: 40 },
  title: { fontFamily: fonts.display, fontSize: 38, color: colors.text },
  subtitle: { fontFamily: fonts.light, fontSize: 13, color: colors.mist, marginTop: 4, marginBottom: 16 },
  filterRow: { marginBottom: 18, flexGrow: 0 },
  chip: { borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 16 },
  chipOff: { borderWidth: 1, borderColor: colors.line },
  chipText: { fontFamily: fonts.regular, fontSize: 13, color: colors.mist },
  chipTextOn: { fontFamily: fonts.medium, fontSize: 13, color: '#FFF6EF' },
  newCard: {
    borderWidth: 1, borderColor: 'rgba(232,161,61,0.45)',
    backgroundColor: colors.veil, borderRadius: radius.card,
    padding: 14, marginBottom: 12,
  },
  newCardTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  swatch: { width: 46, height: 46, borderRadius: 12 },
  newQuestion: { fontFamily: fonts.light, fontSize: 12, color: colors.amber, marginTop: 3, lineHeight: 17 },
  newActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  actionBtn: {
    flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: radius.button,
    paddingVertical: 10, alignItems: 'center',
  },
  actionText: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 },
  card: {
    width: '47.5%', backgroundColor: colors.veil,
    borderWidth: 1, borderColor: colors.line,
    borderRadius: radius.card, padding: 12,
  },
  cardSwatch: { width: '100%', aspectRatio: 1.4, borderRadius: 12, marginBottom: 9 },
  itemLabel: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.text, lineHeight: 18 },
  wornText: { fontFamily: fonts.light, fontSize: 11.5, color: colors.mist, marginTop: 3 },
  empty: { alignItems: 'center', paddingVertical: 70, gap: 14 },
  emptyText: {
    fontFamily: fonts.light, fontSize: 13.5, color: colors.mist,
    textAlign: 'center', maxWidth: 220, lineHeight: 20,
  },
  error: {
    fontFamily: fonts.regular, fontSize: 12.5, color: colors.vermilion,
    marginBottom: 12,
  },
});