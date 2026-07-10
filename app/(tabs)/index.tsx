// app/(tabs)/index.tsx — FULL REPLACEMENT (Phase 7). Core loop + the
// three-state home: first-run hint, or a tappable recent-scores row.

import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { colors, fonts, gradient, radius, tierMeta } from '../../constants/theme';
import { useAuth } from '../../context/AuthProvider';
import { rateOutfit } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { compressAndUpload, generateThumbs, pickFromCamera, pickFromGallery } from '../../lib/photo';

type Stage = 'idle' | 'preview' | 'analyzing';
const JUST_RATE = 'Just rate it';

export default function RateScreen() {
  const { session, profile } = useAuth();
  const router = useRouter();
  const [stage, setStage] = useState<Stage>('idle');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [occasion, setOccasion] = useState<string>(JUST_RATE);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<
    { id: string; score: number; tier: keyof typeof tierMeta; occasion: string | null }[]
  >([]);

  useFocusEffect(useCallback(() => {
    (async () => {
      const { data } = await supabase
        .from('ratings')
        .select('id,score,tier,occasion')
        .order('created_at', { ascending: false })
        .limit(10);
      setRecent((data ?? []) as any);
    })();
  }, []));

  // the breathing halo on the idle screen
  const breathe = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 2200, useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 2200, useNativeDriver: true }),
      ]),
    ).start();
  }, [breathe]);
  const haloScale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });
  const haloOpacity = breathe.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0.6] });

  const occasionOptions = [...(profile?.occasions ?? []), JUST_RATE];

  const pick = async (source: 'camera' | 'gallery') => {
    setError(null);
    try {
      const uri = source === 'camera' ? await pickFromCamera() : await pickFromGallery();
      if (!uri) return; // user cancelled
      setPhotoUri(uri);
      setOccasion(JUST_RATE);
      setStage('preview');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const rate = async () => {
    if (!photoUri || !session?.user?.id) return;
    setStage('analyzing');
    setError(null);
    try {
      const up = await compressAndUpload(photoUri, session.user.id);
      const { rating, items } = await rateOutfit(up.path, occasion === JUST_RATE ? null : occasion);
      // thumbs crop from the SAME compressed image Gemini saw, in the background
      generateThumbs(up.compressedUri, up.width, up.height, session.user.id, items)
        .catch((e) => console.warn('thumbs skipped:', e?.message));
      reset();
      router.push(`/result/${rating.id}`);
    } catch (e: any) {
      setError(e.message);
      setStage('preview');
    }
  };

  const reset = () => {
    setPhotoUri(null);
    setError(null);
    setStage('idle');
  };

  // ---------- idle ----------
  if (stage === 'idle') {
    return (
      <View style={styles.wrapCentered}>
        <Text style={styles.wordmark}>Iconic</Text>
        <Text style={styles.tag}>Time for a fit check.</Text>

        <View style={styles.haloZone}>
          <Animated.View
            style={[styles.halo, { transform: [{ scale: haloScale }], opacity: haloOpacity }]}
          >
            <LinearGradient
              colors={[...gradient]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.haloFill}
            />
          </Animated.View>
          <Pressable style={styles.cameraBtn} onPress={() => pick('camera')}>
            <Feather name="camera" size={32} color={colors.vermilion} />
            <Text style={styles.cameraBtnText}>Take a fit pic</Text>
          </Pressable>
        </View>

        <Pressable style={styles.ghostBtn} onPress={() => pick('gallery')}>
          <Text style={styles.ghostBtnText}>Upload from gallery</Text>
        </Pressable>
        {recent.length === 0 ? (
          <Text style={styles.hint}>Good light, full fit in frame, mirror pics welcome.</Text>
        ) : (
          <View style={styles.recentBlock}>
            <Text style={styles.recentEyebrow}>RECENT SCORES</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {recent.map((r) => (
                <Pressable
                  key={r.id}
                  style={styles.recentCard}
                  onPress={() => router.push(`/result/${r.id}`)}
                >
                  <Text style={[styles.recentScore, { color: tierMeta[r.tier].color }]}>
                    {Number(r.score).toFixed(1)}
                  </Text>
                  <Text style={styles.recentMeta} numberOfLines={1}>
                    {r.occasion ?? tierMeta[r.tier].label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }

  // ---------- analyzing ----------
  if (stage === 'analyzing') {
    return (
      <View style={styles.wrapCentered}>
        <ActivityIndicator size="large" color={colors.vermilion} />
        <Text style={[styles.tag, { marginTop: 18, color: colors.text }]}>Reading your fit…</Text>
        <Text style={styles.hint}>Scoring fit, color, and occasion. ~10 seconds.</Text>
      </View>
    );
  }

  // ---------- preview + occasion ----------
  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.previewScroll}>
      {photoUri && <Image source={{ uri: photoUri }} style={styles.preview} />}

      <Text style={styles.label}>What's the occasion?</Text>
      <View style={styles.chipWrap}>
        {occasionOptions.map((o) => {
          const on = occasion === o;
          return (
            <Pressable key={o} onPress={() => setOccasion(o)}>
              {on ? (
                <LinearGradient
                  colors={[...gradient]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.chip}
                >
                  <Text style={styles.chipTextOn}>{o}</Text>
                </LinearGradient>
              ) : (
                <View style={[styles.chip, styles.chipOff]}>
                  <Text style={styles.chipText}>{o}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      <Pressable onPress={rate}>
        <LinearGradient
          colors={[...gradient]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.cta}
        >
          <Text style={styles.ctaText}>Get my rating</Text>
        </LinearGradient>
      </Pressable>
      <Pressable style={[styles.ghostBtn, { alignSelf: 'center', marginTop: 12 }]} onPress={reset}>
        <Text style={styles.ghostBtnText}>Retake</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.ink },
  wrapCentered: {
    flex: 1, backgroundColor: colors.ink,
    alignItems: 'center', justifyContent: 'center', padding: 28,
  },
  wordmark: { fontFamily: fonts.display, fontSize: 30, color: colors.text },
  tag: { fontFamily: fonts.light, fontSize: 14, color: colors.mist, marginTop: 6 },
  haloZone: {
    width: 230, height: 230, marginVertical: 44,
    alignItems: 'center', justifyContent: 'center',
  },
  halo: { position: 'absolute', width: 230, height: 230, borderRadius: 115, overflow: 'hidden' },
  haloFill: { flex: 1, borderRadius: 115 },
  cameraBtn: {
    width: 176, height: 176, borderRadius: 88,
    backgroundColor: colors.veil, borderWidth: 1, borderColor: colors.line,
    alignItems: 'center', justifyContent: 'center', gap: 10,
  },
  cameraBtnText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  ghostBtn: {
    borderWidth: 1, borderColor: colors.line, borderRadius: radius.button,
    paddingVertical: 12, paddingHorizontal: 26,
  },
  ghostBtnText: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  recentBlock: { marginTop: 24, alignSelf: 'stretch' },
  recentEyebrow: {
    fontFamily: fonts.medium, fontSize: 10, letterSpacing: 2.5,
    color: colors.mist, marginBottom: 10, textAlign: 'center',
  },
  recentCard: {
    backgroundColor: colors.veil, borderWidth: 1, borderColor: colors.line,
    borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14,
    marginRight: 8, alignItems: 'center', minWidth: 74,
  },
  recentScore: { fontFamily: fonts.display, fontSize: 22 },
  recentMeta: { fontFamily: fonts.light, fontSize: 10.5, color: colors.mist, marginTop: 2, maxWidth: 76 },
  hint: {
    fontFamily: fonts.light, fontSize: 12.5, color: colors.mist,
    marginTop: 20, textAlign: 'center', maxWidth: 250, lineHeight: 19,
  },
  previewScroll: { padding: 24, paddingTop: 56, paddingBottom: 40 },
  preview: {
    width: '100%', aspectRatio: 3 / 4, borderRadius: radius.card,
    backgroundColor: colors.veil, marginBottom: 22,
  },
  label: { fontFamily: fonts.medium, fontSize: 13, color: colors.mist, marginBottom: 12 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 26 },
  chip: { borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 17 },
  chipOff: { borderWidth: 1, borderColor: colors.line },
  chipText: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.mist },
  chipTextOn: { fontFamily: fonts.medium, fontSize: 13.5, color: '#FFF6EF' },
  cta: {
    borderRadius: radius.button, paddingVertical: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  ctaText: { fontFamily: fonts.semibold, fontSize: 15, color: '#FFF6EF' },
  error: {
    fontFamily: fonts.regular, fontSize: 13, color: colors.vermilion,
    textAlign: 'center', marginBottom: 14, marginTop: 4,
  },
});