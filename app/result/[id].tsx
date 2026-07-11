// app/result/[id].tsx — FULL REPLACEMENT (Phase 6). The halo screen,
// now with tap-to-load inspo rows (get-looks) on each suggestion.

import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { LookImage, Rating } from '../../lib/api';
import { getLooks } from '../../lib/api';
import { colors, fonts, gradient, radius, tierMeta } from '../../constants/theme';
import { supabase } from '../../lib/supabase';

export default function ResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [rating, setRating] = useState<Rating | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picks, setPicks] = useState<
    { item_id: string; how: string; label: string; thumb?: string }[]
  >([]);
  const [looks, setLooks] = useState<Record<number, {
    loading?: boolean; images?: LookImage[]; error?: string;
  }>>({});

  const showLooks = async (idx: number, query: string) => {
    setLooks((p) => ({ ...p, [idx]: { loading: true } }));
    try {
      const images = await getLooks(query);
      setLooks((p) => ({ ...p, [idx]: { images } }));
    } catch (e: any) {
      setLooks((p) => ({ ...p, [idx]: { error: e.message } }));
    }
  };

  useEffect(() => {
    (async () => {
      const { data, error: err } = await supabase
        .from('ratings').select('*').eq('id', id).single();
      if (err || !data) {
        setError('Couldn\u2019t load this rating.');
        return;
      }
      setRating(data as Rating);

      // resolve "from your closet" picks to labels + thumbs
      const cp: { item_id: string; how: string }[] = (data as any).closet_picks ?? [];
      if (cp.length) {
        const { data: items } = await supabase
          .from('closet_items')
          .select('id,label,thumb_path')
          .in('id', cp.map((p) => p.item_id));
        const paths = (items ?? []).filter((i) => i.thumb_path).map((i) => i.thumb_path!);
        const urlByPath: Record<string, string> = {};
        if (paths.length) {
          const { data: signedThumbs } = await supabase.storage
            .from('fit-pics')
            .createSignedUrls(paths, 3600);
          for (const s of signedThumbs ?? []) {
            if (s.signedUrl && s.path) urlByPath[s.path] = s.signedUrl;
          }
        }
        setPicks(cp.map((p) => {
          const it = (items ?? []).find((i) => i.id === p.item_id);
          return {
            ...p,
            label: it?.label ?? 'closet item',
            thumb: it?.thumb_path ? urlByPath[it.thumb_path] : undefined,
          };
        }));
      }

      const { data: signed } = await supabase.storage
        .from('fit-pics')
        .createSignedUrl((data as Rating).photo_path, 3600);
      if (signed?.signedUrl) setPhotoUrl(signed.signedUrl);
    })();
  }, [id]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.ghostBtn} onPress={() => router.back()}>
          <Text style={styles.ghostBtnText}>Back</Text>
        </Pressable>
      </View>
    );
  }
  if (!rating) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.vermilion} />
      </View>
    );
  }

  const tier = tierMeta[rating.tier];
  const isHot = rating.tier === 'serving' || rating.tier === 'iconic';

  const Bar = ({ label, value }: { label: string; value: number }) => (
    <View style={styles.barRow}>
      <Text style={styles.barLabel}>{label}</Text>
      <View style={styles.barTrack}>
        <LinearGradient
          colors={isHot ? [...gradient] : [tier.color, tier.color]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.barFill, { width: `${Math.min(100, value * 10)}%` }]}
        />
      </View>
      <Text style={styles.barValue}>{value.toFixed(1)}</Text>
    </View>
  );

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.scroll}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.mist} />
        </Pressable>
        <Text style={styles.topBarText}>
          {rating.occasion ? rating.occasion.toUpperCase() : 'FIT CHECK'}
        </Text>
        <View style={{ width: 22 }} />
      </View>

      {/* halo photo */}
      <View style={styles.haloZone}>
        <View style={styles.haloGlowWrap}>
          {isHot ? (
            <LinearGradient
              colors={[...gradient]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.haloGlow}
            />
          ) : (
            <View style={[styles.haloGlow, { backgroundColor: tier.color }]} />
          )}
        </View>
        {photoUrl ? (
          <Image source={{ uri: photoUrl }} style={styles.photo} />
        ) : (
          <View style={[styles.photo, styles.photoLoading]}>
            <ActivityIndicator color={colors.mist} />
          </View>
        )}
      </View>

      <View style={styles.scoreBlock}>
        <Text style={[styles.score, isHot && { color: colors.vermilion }]}>
          {rating.score.toFixed(1)}
        </Text>
        <Text style={[styles.tierLabel, { color: tier.color }]}>
          {tier.label.toUpperCase()}
        </Text>
      </View>

      <View style={styles.card}>
        <Bar label="Fit" value={rating.fit_score} />
        <Bar label="Color" value={rating.color_score} />
        <Bar label="Occasion" value={rating.occasion_score} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardEyebrow}>WORKING</Text>
        <Text style={styles.cardBody}>{rating.working}</Text>
        <Text style={[styles.cardEyebrow, { color: colors.amber, marginTop: 16 }]}>FIX</Text>
        <Text style={styles.cardBody}>{rating.fix}</Text>
      </View>

      {picks.length > 0 && (
        <>
          <Text style={styles.sectionEyebrow}>FROM YOUR CLOSET</Text>
          {picks.map((p) => (
            <View key={p.item_id} style={[styles.card, styles.pickCard]}>
              <View style={styles.pickRow}>
                {p.thumb ? (
                  <Image source={{ uri: p.thumb }} style={styles.pickThumb} />
                ) : (
                  <View style={[styles.pickThumb, { backgroundColor: colors.veil2 }]} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.sugTitle}>{p.label}</Text>
                  <Text style={styles.sugMeta}>{p.how}</Text>
                </View>
              </View>
            </View>
          ))}
        </>
      )}

      {rating.suggestions.length > 0 && (
        <>
          <Text style={styles.sectionEyebrow}>COMPLETE THE LOOK</Text>
          {rating.suggestions.map((s, i) => (
            <View key={i} style={styles.card}>
              <Text style={styles.sugTitle}>{s.item}</Text>
              <Text style={styles.sugMeta}>
                {s.reason}{s.budget_hint ? ` \u00B7 ${s.budget_hint}` : ''}
              </Text>

              {looks[i]?.images ? (
                <View style={styles.looksRow}>
                  {looks[i].images!.map((img, j) => (
                    <Pressable
                      key={j}
                      style={styles.lookCell}
                      onPress={() => Linking.openURL(img.source || img.url)}
                    >
                      <Image source={{ uri: img.thumb || img.url }} style={styles.lookImg} />
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Pressable
                  style={styles.looksBtn}
                  onPress={() => showLooks(i, s.search_query)}
                  disabled={looks[i]?.loading}
                >
                  {looks[i]?.loading
                    ? <ActivityIndicator size="small" color={colors.mist} />
                    : <Text style={styles.looksBtnText}>Show looks</Text>}
                </Pressable>
              )}
              {looks[i]?.error && <Text style={styles.looksErr}>{looks[i].error}</Text>}

              <Pressable onPress={() => Linking.openURL(s.shop_url)}>
                <LinearGradient
                  colors={[...gradient]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.shopBtn}
                >
                  <Text style={styles.shopBtnText}>{'Shop this \u2192'}</Text>
                </LinearGradient>
              </Pressable>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.ink },
  scroll: { padding: 22, paddingTop: 56, paddingBottom: 48 },
  center: {
    flex: 1, backgroundColor: colors.ink,
    alignItems: 'center', justifyContent: 'center', padding: 28,
  },
  topBar: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginBottom: 18,
  },
  topBarText: {
    fontFamily: fonts.medium, fontSize: 11,
    letterSpacing: 2.5, color: colors.mist,
  },
  haloZone: { alignItems: 'center', justifyContent: 'center', marginVertical: 8 },
  haloGlowWrap: { position: 'absolute', width: 245, height: 320 },
  haloGlow: { flex: 1, borderRadius: 28, opacity: 0.45 },
  photo: {
    width: 225, height: 300, borderRadius: radius.card + 6,
    backgroundColor: colors.veil,
  },
  photoLoading: { alignItems: 'center', justifyContent: 'center' },
  scoreBlock: { alignItems: 'center', marginTop: 20, marginBottom: 22 },
  score: { fontFamily: fonts.display, fontSize: 64, color: colors.text, lineHeight: 68 },
  tierLabel: { fontFamily: fonts.medium, fontSize: 11, letterSpacing: 4, marginTop: 2 },
  card: {
    backgroundColor: colors.veil, borderWidth: 1, borderColor: colors.line,
    borderRadius: radius.card, padding: 17, marginBottom: 13,
  },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 5 },
  barLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.mist, width: 62 },
  barTrack: {
    flex: 1, height: 5, borderRadius: 3,
    backgroundColor: colors.veil2, overflow: 'hidden',
  },
  barFill: { height: 5, borderRadius: 3 },
  barValue: {
    fontFamily: fonts.medium, fontSize: 13, color: colors.text,
    width: 30, textAlign: 'right',
  },
  cardEyebrow: {
    fontFamily: fonts.medium, fontSize: 10.5,
    letterSpacing: 2.5, color: colors.mist, marginBottom: 7,
  },
  cardBody: { fontFamily: fonts.light, fontSize: 13.5, lineHeight: 21, color: colors.text },
  sectionEyebrow: {
    fontFamily: fonts.medium, fontSize: 10.5, letterSpacing: 2.5,
    color: colors.mist, marginTop: 8, marginBottom: 11, marginLeft: 3,
  },
  pickCard: { borderLeftWidth: 2, borderLeftColor: colors.vermilion },
  pickRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  pickThumb: { width: 54, height: 54, borderRadius: 12 },
  sugTitle: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.text },
  sugMeta: {
    fontFamily: fonts.light, fontSize: 12.5, lineHeight: 19,
    color: colors.mist, marginTop: 4, marginBottom: 13,
  },
  shopBtn: {
    borderRadius: radius.button, paddingVertical: 13,
    alignItems: 'center', justifyContent: 'center',
  },
  shopBtnText: { fontFamily: fonts.semibold, fontSize: 14, color: '#FFF6EF' },
  looksRow: { flexDirection: 'row', gap: 8, marginBottom: 13 },
  lookCell: { flex: 1 },
  lookImg: {
    width: '100%', aspectRatio: 3 / 4, borderRadius: 12,
    backgroundColor: colors.veil2,
  },
  looksBtn: {
    borderWidth: 1, borderColor: colors.line, borderRadius: radius.button,
    paddingVertical: 11, alignItems: 'center', marginBottom: 13,
  },
  looksBtnText: { fontFamily: fonts.regular, fontSize: 13, color: colors.text },
  looksErr: {
    fontFamily: fonts.light, fontSize: 11.5, color: colors.amber,
    marginBottom: 11, textAlign: 'center',
  },
  errorText: {
    fontFamily: fonts.regular, fontSize: 14, color: colors.vermilion,
    textAlign: 'center', marginBottom: 20,
  },
  ghostBtn: {
    borderWidth: 1, borderColor: colors.line, borderRadius: radius.button,
    paddingVertical: 12, paddingHorizontal: 26,
  },
  ghostBtnText: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
});