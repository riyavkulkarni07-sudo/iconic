// app/onboarding.tsx — FULL REPLACEMENT (Phase 7): identical behavior,
// options now imported from constants/options.ts (shared with Profile editing).

import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, fonts, gradient, radius } from '../constants/theme';
import { useAuth } from '../context/AuthProvider';
import { supabase } from '../lib/supabase';

import { BUDGETS, DEPTS, Dept, OCCASIONS, VIBES } from '../constants/options';

const TITLES = ['Where do\nyou shop?', 'What\u2019s\nyour vibe?', 'What do you\ndress for?', 'Budget\nper piece?'];
const SUBS = [
  'Tunes fit advice, sizing, and your vibe options. Change anytime in Profile.',
  'Pick as many as you want. Every rating is judged against your style, not a generic one.',
  'So a gym fit isn\u2019t judged like a date fit.',
  'Shop suggestions will respect this. Roughly is fine.',
];

export default function Onboarding() {
  const { session, refreshProfile } = useAuth();
  const [step, setStep] = useState(0);
  const [dept, setDept] = useState<Dept>('all');
  const [vibes, setVibes] = useState<string[]>([]);
  const [occasions, setOccasions] = useState<string[]>([]);
  const [budgetIdx, setBudgetIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vibeOptions = useMemo(() => VIBES[dept], [dept]);

  const toggle = (list: string[], setList: (v: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const canContinue =
    step === 0 ? true :
    step === 1 ? vibes.length > 0 :
    step === 2 ? occasions.length > 0 :
    budgetIdx !== null;

  const pickDeptAndSkip = () => {
    setDept('unspecified');
    setVibes([]);
    setStep(1);
  };

  const next = async () => {
    setError(null);
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    // Final step: save everything.
    if (!session?.user?.id || budgetIdx === null) return;
    const b = BUDGETS[budgetIdx];
    setBusy(true);
    const { error: err } = await supabase
      .from('profiles')
      .update({
        department: dept,
        vibes,
        occasions,
        budget_min: b.min,
        budget_max: b.max,
        onboarded: true,
      })
      .eq('id', session.user.id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await refreshProfile(); // guard in _layout sees onboarded=true and routes to tabs
  };

  return (
    <View style={styles.wrap}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* progress */}
        <View style={styles.progressRow}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[styles.progressSeg, i > step && styles.progressOff]}>
              {i <= step && (
                <LinearGradient
                  colors={[...gradient]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={StyleSheet.absoluteFill}
                />
              )}
            </View>
          ))}
        </View>

        <Text style={styles.eyebrow}>STEP {step + 1} OF 4</Text>
        <Text style={styles.title}>{TITLES[step]}</Text>
        <Text style={styles.sub}>{SUBS[step]}</Text>

        {step === 0 && (
          <View style={{ gap: 10 }}>
            {DEPTS.map((d) => (
              <Pressable
                key={d.key}
                onPress={() => { setDept(d.key); setVibes([]); }}
                style={[styles.dept, dept === d.key && styles.deptOn]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.deptTitle}>{d.title}</Text>
                  <Text style={styles.deptSub}>{d.sub}</Text>
                </View>
                <View style={[styles.tick, dept === d.key && styles.tickOn]} />
              </Pressable>
            ))}
            <Pressable onPress={pickDeptAndSkip}>
              <Text style={styles.skip}>Prefer not to say — use neutral defaults</Text>
            </Pressable>
          </View>
        )}

        {step === 1 && (
          <View style={styles.chipWrap}>
            {vibeOptions.map((v) => {
              const on = vibes.includes(v);
              return (
                <Pressable key={v} onPress={() => toggle(vibes, setVibes, v)}>
                  {on ? (
                    <LinearGradient
                      colors={[...gradient]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.chip}
                    >
                      <Text style={styles.chipTextOn}>{v}</Text>
                    </LinearGradient>
                  ) : (
                    <View style={[styles.chip, styles.chipOff]}>
                      <Text style={styles.chipText}>{v}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        )}

        {step === 2 && (
          <View style={styles.chipWrap}>
            {OCCASIONS.map((o) => {
              const on = occasions.includes(o);
              return (
                <Pressable key={o} onPress={() => toggle(occasions, setOccasions, o)}>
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
        )}

        {step === 3 && (
          <View style={{ gap: 10 }}>
            {BUDGETS.map((b, i) => (
              <Pressable
                key={b.label}
                onPress={() => setBudgetIdx(i)}
                style={[styles.dept, budgetIdx === i && styles.deptOn]}
              >
                <Text style={styles.deptTitle}>{b.label}</Text>
                <View style={[styles.tick, budgetIdx === i && styles.tickOn]} />
              </Pressable>
            ))}
          </View>
        )}

        {error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>

      {/* footer */}
      <View style={styles.footer}>
        {step > 0 && (
          <Pressable onPress={() => setStep(step - 1)} style={styles.backBtn} disabled={busy}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
        )}
        <Pressable onPress={next} disabled={!canContinue || busy} style={{ flex: 1 }}>
          <LinearGradient
            colors={[...gradient]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.cta, (!canContinue || busy) && styles.ctaDisabled]}
          >
            {busy
              ? <ActivityIndicator color="#FFF6EF" />
              : <Text style={styles.ctaText}>{step === 3 ? 'Done' : 'Continue'}</Text>}
          </LinearGradient>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.ink },
  scroll: { padding: 24, paddingTop: 64, paddingBottom: 24 },
  progressRow: { flexDirection: 'row', gap: 6, marginBottom: 30 },
  progressSeg: {
    flex: 1, height: 4, borderRadius: 2, overflow: 'hidden',
    backgroundColor: colors.veil2,
  },
  progressOff: { backgroundColor: colors.veil2 },
  eyebrow: {
    fontFamily: fonts.medium, fontSize: 11, letterSpacing: 2.5,
    color: colors.mist, marginBottom: 8,
  },
  title: {
    fontFamily: fonts.display, fontSize: 42, lineHeight: 46,
    color: colors.text, marginBottom: 10,
  },
  sub: {
    fontFamily: fonts.light, fontSize: 14, lineHeight: 21,
    color: colors.mist, marginBottom: 26,
  },
  dept: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: colors.line, borderRadius: radius.button,
    paddingVertical: 15, paddingHorizontal: 18, backgroundColor: 'transparent',
  },
  deptOn: { borderColor: colors.red, backgroundColor: 'rgba(216,38,31,0.08)' },
  deptTitle: { fontFamily: fonts.regular, fontSize: 15.5, color: colors.text },
  deptSub: { fontFamily: fonts.light, fontSize: 12, color: colors.mist, marginTop: 2 },
  tick: {
    width: 10, height: 10, borderRadius: 5,
    backgroundColor: 'transparent', marginLeft: 12,
  },
  tickOn: { backgroundColor: colors.vermilion },
  skip: {
    fontFamily: fonts.regular, fontSize: 12.5, color: colors.mist,
    textDecorationLine: 'underline', marginTop: 10,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 17,
  },
  chipOff: { borderWidth: 1, borderColor: colors.line },
  chipText: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.mist },
  chipTextOn: { fontFamily: fonts.medium, fontSize: 13.5, color: '#FFF6EF' },
  error: {
    fontFamily: fonts.regular, fontSize: 13, color: colors.vermilion,
    marginTop: 18, textAlign: 'center',
  },
  footer: {
    flexDirection: 'row', gap: 10, padding: 24, paddingTop: 8,
    alignItems: 'center',
  },
  backBtn: {
    borderWidth: 1, borderColor: colors.line, borderRadius: radius.button,
    paddingVertical: 16, paddingHorizontal: 22,
  },
  backText: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  cta: {
    borderRadius: radius.button, paddingVertical: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  ctaDisabled: { opacity: 0.4 },
  ctaText: { fontFamily: fonts.semibold, fontSize: 15, color: '#FFF6EF' },
});