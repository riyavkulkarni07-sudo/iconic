// app/(tabs)/fits.tsx — FULL REPLACEMENT. Outfits you already own.
// Combos come from generate-fits (cached until the closet changes).

import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { Combo } from '../../lib/api';
import { generateFits } from '../../lib/api';
import { colors, fonts, gradient, radius } from '../../constants/theme';
import { supabase } from '../../lib/supabase';

type ClosetItem = {
  id: string; label: string; category: string;
  color: string | null; thumb_path: string | null;
};
type Sparse = { count: number; needed: number; missing: string[] };

// same crude color map as closet.tsx (refactor-to-lib candidate, deliberately deferred)
const COLOR_HEX: Record<string, string> = {
  black: '#1F1D1B', white: '#E9E4DC', cream: '#E4D6BE', ivory: '#E7DFCF',
  beige: '#CBB49A', tan: '#B98A5E', brown: '#6B4A32', camel: '#B08454',
  navy: '#22304A', blue: '#3A5A8C', denim: '#4A6A96', teal: '#2E6B6B',
  red: '#A8302B', maroon: '#6B2430', burgundy: '#5E2233', pink: '#C97B93',
  purple: '#6B4A8C', lavender: '#9C8CBF', green: '#3F6B4A', olive: '#6B6B3F',
  sage: '#8CA48C', yellow: '#C9A83A', mustard: '#B8862E', orange: '#BF6B2E',
  grey: '#7A7672', gray: '#7A7672', charcoal: '#3F3B38', gold: '#B08D3E',
  silver: '#9CA0A4', mid: '#4A6A96', light: '#8CA0B8', dark: '#3A3632',
};
const swatch = (c: string | null) =>
  c ? (COLOR_HEX[c.toLowerCase().split(/[\s-]+/)[0]] ?? colors.veil2) : colors.veil2;

export default function FitsScreen() {
  const [loading, setLoading] = useState(true);
  const [shuffling, setShuffling] = useState(false);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [sparse, setSparse] = useState<Sparse | null>(null);
  const [itemsById, setItemsById] = useState<Record<string, ClosetItem>>({});
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [savedIdx, setSavedIdx] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    setError(null);
    force ? setShuffling(true) : setLoading(true);
    try {
      const { data: items } = await supabase
        .from('closet_items')
        .select('id,label,category,color,thumb_path')
        .eq('status', 'confirmed');
      const map: Record<string, ClosetItem> = {};
      for (const it of (items ?? []) as ClosetItem[]) map[it.id] = it;
      setItemsById(map);

      const withThumbs = ((items ?? []) as ClosetItem[]).filter((i) => i.thumb_path);
      if (withThumbs.length) {
        const { data: signed } = await supabase.storage
          .from('fit-pics')
          .createSignedUrls(withThumbs.map((i) => i.thumb_path!), 3600);
        const byPath: Record<string, string> = {};
        for (const s of signed ?? []) {
          if (s.signedUrl && s.path) byPath[s.path] = s.signedUrl;
        }
        const tm: Record<string, string> = {};
        for (const i of withThumbs) {
          if (i.thumb_path && byPath[i.thumb_path]) tm[i.id] = byPath[i.thumb_path];
        }
        setThumbs(tm);
      } else {
        setThumbs({});
      }

      const res = await generateFits(force);
      if (res.sparse) {
        setSparse(res.sparse);
        setCombos([]);
      } else {
        setSparse(null);
        setCombos(res.combos ?? []);
        if (force) setSavedIdx(new Set());
      }
    } catch (e: any) {
      setError(e.message);
    }
    setLoading(false);
    setShuffling(false);
  }, []);

  useFocusEffect(useCallback(() => { load(false); }, [load]));

  const saveFit = async (combo: Combo, idx: number) => {
    const { error: e } = await supabase.from('saved_fits').insert({
      user_id: (await supabase.auth.getUser()).data.user?.id,
      item_ids: combo.item_ids,
      label: combo.label,
      why: combo.why,
    });
    if (e) { setError(e.message); return; }
    setSavedIdx(new Set([...savedIdx, idx]));
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.vermilion} />
        <Text style={styles.loadingText}>Styling your closet…</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.scroll}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Fits</Text>
          <Text style={styles.subtitle}>Outfits you already own</Text>
        </View>
        {!sparse && (
          <Pressable style={styles.shuffleBtn} onPress={() => load(true)} disabled={shuffling}>
            {shuffling
              ? <ActivityIndicator size="small" color={colors.text} />
              : <Text style={styles.shuffleText}>{'Shuffle \u21BB'}</Text>}
          </Pressable>
        )}
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {sparse ? (
        <View style={styles.sparseCard}>
          <Feather name="unlock" size={20} color={colors.mist} />
          <Text style={styles.sparseTitle}>Unlock combos</Text>
          <Text style={styles.sparseBody}>
            {`Confirm at least ${sparse.needed} closet items \u2014 you have ${sparse.count}.`}
            {sparse.missing.length > 0 &&
              ` Missing: ${sparse.missing.join(', ')}. Rate fits wearing those and confirm them in Closet.`}
          </Text>
          <View style={styles.progressTrack}>
            <LinearGradient
              colors={[...gradient]}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={[styles.progressFill,
                { width: `${Math.min(100, (sparse.count / sparse.needed) * 100)}%` }]}
            />
          </View>
        </View>
      ) : (
        combos.map((combo, idx) => (
          <View key={idx} style={styles.card}>
            <Text style={styles.comboLabel}>{combo.label.toUpperCase()}</Text>
            <View style={styles.itemRow}>
              {combo.item_ids.map((id) => {
                const it = itemsById[id];
                if (!it) return null;
                return (
                  <View key={id} style={styles.itemCell}>
                    {thumbs[id] ? (
                      <Image source={{ uri: thumbs[id] }} style={styles.itemSwatch} />
                    ) : (
                      <View style={[styles.itemSwatch, { backgroundColor: swatch(it.color) }]} />
                    )}
                    <Text style={styles.itemLabel} numberOfLines={2}>{it.label}</Text>
                  </View>
                );
              })}
            </View>
            <Text style={styles.why}>{combo.why}</Text>
            <Pressable
              onPress={() => saveFit(combo, idx)}
              disabled={savedIdx.has(idx)}
            >
              <LinearGradient
                colors={[...gradient]}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                style={[styles.saveBtn, savedIdx.has(idx) && { opacity: 0.5 }]}
              >
                <Text style={styles.saveText}>
                  {savedIdx.has(idx) ? 'Saved \u2713' : 'Save fit'}
                </Text>
              </LinearGradient>
            </Pressable>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.ink },
  scroll: { padding: 22, paddingTop: 60, paddingBottom: 40 },
  center: {
    flex: 1, backgroundColor: colors.ink,
    alignItems: 'center', justifyContent: 'center',
  },
  loadingText: { fontFamily: fonts.light, fontSize: 13.5, color: colors.mist, marginTop: 16 },
  headerRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'flex-end', marginBottom: 20,
  },
  title: { fontFamily: fonts.display, fontSize: 38, color: colors.text },
  subtitle: { fontFamily: fonts.light, fontSize: 13, color: colors.mist, marginTop: 4 },
  shuffleBtn: {
    borderWidth: 1, borderColor: colors.line, borderRadius: radius.button,
    paddingVertical: 9, paddingHorizontal: 15, minWidth: 90, alignItems: 'center',
  },
  shuffleText: { fontFamily: fonts.regular, fontSize: 13, color: colors.text },
  card: {
    backgroundColor: colors.veil, borderWidth: 1, borderColor: colors.line,
    borderRadius: radius.card, padding: 17, marginBottom: 14,
  },
  comboLabel: {
    fontFamily: fonts.medium, fontSize: 10.5, letterSpacing: 2.5,
    color: colors.mist, marginBottom: 13,
  },
  itemRow: { flexDirection: 'row', gap: 9, marginBottom: 13 },
  itemCell: { flex: 1 },
  itemSwatch: { width: '100%', aspectRatio: 0.85, borderRadius: 12, marginBottom: 6 },
  itemLabel: { fontFamily: fonts.light, fontSize: 11, color: colors.mist, lineHeight: 15 },
  why: { fontFamily: fonts.light, fontSize: 13, lineHeight: 20, color: colors.text, marginBottom: 14 },
  saveBtn: {
    borderRadius: radius.button, paddingVertical: 13,
    alignItems: 'center', justifyContent: 'center',
  },
  saveText: { fontFamily: fonts.semibold, fontSize: 14, color: '#FFF6EF' },
  sparseCard: {
    borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed',
    borderRadius: radius.card, padding: 22, alignItems: 'center', gap: 10,
    marginTop: 12,
  },
  sparseTitle: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  sparseBody: {
    fontFamily: fonts.light, fontSize: 12.5, lineHeight: 19,
    color: colors.mist, textAlign: 'center',
  },
  progressTrack: {
    width: '100%', height: 5, borderRadius: 3,
    backgroundColor: colors.veil2, overflow: 'hidden', marginTop: 8,
  },
  progressFill: { height: 5, borderRadius: 3 },
  error: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.vermilion, marginBottom: 12 },
});