// app/(tabs)/profile.tsx — FULL REPLACEMENT. Style DNA (view + edit),
// stats, sign out, account deletion, and the privacy promise in plain sight.

import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BUDGETS, DEPTS, Dept, OCCASIONS, VIBES } from '../../constants/options';
import { colors, fonts, gradient, radius } from '../../constants/theme';
import { useAuth } from '../../context/AuthProvider';
import { deleteAccount } from '../../lib/api';
import { supabase } from '../../lib/supabase';

const DEPT_LABEL: Record<Dept, string> = {
  womens: 'Womenswear',
  mens: 'Menswear',
  all: 'All of it',
  unspecified: 'Neutral',
};

export default function ProfileScreen() {
  const { session, profile, refreshProfile } = useAuth();
  const [stats, setStats] = useState<{ count: number; avg: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // edit buffers
  const [dept, setDept] = useState<Dept>('all');
  const [vibes, setVibes] = useState<string[]>([]);
  const [occasions, setOccasions] = useState<string[]>([]);
  const [budgetIdx, setBudgetIdx] = useState<number>(BUDGETS.length - 1);

  useFocusEffect(useCallback(() => {
    (async () => {
      const { data } = await supabase.from('ratings').select('score');
      const scores = (data ?? []).map((r: any) => Number(r.score));
      setStats({
        count: scores.length,
        avg: scores.length
          ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
          : 0,
      });
    })();
  }, []));

  const startEdit = () => {
    if (!profile) return;
    setDept(profile.department);
    setVibes(profile.vibes ?? []);
    setOccasions(profile.occasions ?? []);
    const idx = BUDGETS.findIndex(
      (b) => b.min === profile.budget_min && b.max === profile.budget_max,
    );
    setBudgetIdx(idx >= 0 ? idx : BUDGETS.length - 1);
    setError(null);
    setEditing(true);
  };

  const saveEdit = async () => {
    if (!session?.user?.id) return;
    setBusy(true);
    const b = BUDGETS[budgetIdx];
    const { error: e } = await supabase
      .from('profiles')
      .update({
        department: dept,
        vibes,
        occasions,
        budget_min: b.min,
        budget_max: b.max,
      })
      .eq('id', session.user.id);
    setBusy(false);
    if (e) { setError(e.message); return; }
    await refreshProfile();
    setEditing(false);
  };

  const toggle = (list: string[], set: (v: string[]) => void, value: string) =>
    set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

  const confirmDelete = () => {
    Alert.alert(
      'Delete account?',
      'This permanently deletes your photos, ratings, closet, and saved fits. There is no undo.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () =>
            Alert.alert('Really delete everything?', 'Last chance.', [
              { text: 'Keep my account', style: 'cancel' },
              {
                text: 'Delete forever',
                style: 'destructive',
                onPress: async () => {
                  setBusy(true);
                  try {
                    await deleteAccount();
                    await supabase.auth.signOut(); // guard routes to /auth
                  } catch (e: any) {
                    setError(e.message);
                  }
                  setBusy(false);
                },
              },
            ]),
        },
      ],
    );
  };

  const initial =
    (profile?.display_name?.[0] ?? session?.user?.email?.[0] ?? '?').toUpperCase();
  const budgetLabel =
    BUDGETS.find((b) => b.min === profile?.budget_min && b.max === profile?.budget_max)
      ?.label ?? '\u2014';

  const Chip = ({ text, on, onPress }: { text: string; on: boolean; onPress?: () => void }) => (
    <Pressable onPress={onPress} disabled={!onPress}>
      {on ? (
        <LinearGradient
          colors={[...gradient]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={styles.chip}
        >
          <Text style={styles.chipTextOn}>{text}</Text>
        </LinearGradient>
      ) : (
        <View style={[styles.chip, styles.chipOff]}>
          <Text style={styles.chipText}>{text}</Text>
        </View>
      )}
    </Pressable>
  );

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.scroll}>
      {/* header */}
      <View style={styles.headerRow}>
        <LinearGradient
          colors={[...gradient]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={styles.avatar}
        >
          <Text style={styles.avatarText}>{initial}</Text>
        </LinearGradient>
        <View>
          <Text style={styles.email} numberOfLines={1}>
            {session?.user?.email ?? ''}
          </Text>
          <Text style={styles.statText}>
            {stats ? `${stats.count} fits rated \u00B7 avg score ${stats.avg.toFixed(1)}` : ' '}
          </Text>
        </View>
      </View>

      {/* style DNA */}
      <View style={styles.sectionRow}>
        <Text style={styles.eyebrow}>STYLE DNA</Text>
        {!editing && (
          <Pressable onPress={startEdit}>
            <Text style={styles.editLink}>Edit</Text>
          </Pressable>
        )}
      </View>

      {!editing ? (
        <View style={styles.card}>
          <View style={styles.dnaRow}>
            <Text style={styles.dnaKey}>Section</Text>
            <Text style={styles.dnaVal}>{DEPT_LABEL[profile?.department ?? 'unspecified']}</Text>
          </View>
          <View style={styles.chipWrap}>
            {(profile?.vibes ?? []).map((v) => <Chip key={v} text={v} on />)}
            {(profile?.vibes ?? []).length === 0 && (
              <Text style={styles.dnaVal}>No vibes set</Text>
            )}
          </View>
          <View style={[styles.chipWrap, { marginTop: 4 }]}>
            {(profile?.occasions ?? []).map((o) => (
              <View key={o} style={[styles.chip, styles.chipOff]}>
                <Text style={styles.chipText}>{o}</Text>
              </View>
            ))}
          </View>
          <View style={[styles.dnaRow, { marginTop: 14 }]}>
            <Text style={styles.dnaKey}>Budget band</Text>
            <Text style={styles.dnaVal}>{budgetLabel}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.editLabel}>Section</Text>
          <View style={styles.chipWrap}>
            {[...DEPTS.map((d) => ({ key: d.key, label: d.title })),
              { key: 'unspecified' as Dept, label: 'Neutral' }].map((d) => (
              <Chip
                key={d.key}
                text={d.label}
                on={dept === d.key}
                onPress={() => {
                  setDept(d.key);
                  setVibes((v) => v.filter((x) => VIBES[d.key].includes(x)));
                }}
              />
            ))}
          </View>

          <Text style={styles.editLabel}>Vibes</Text>
          <View style={styles.chipWrap}>
            {VIBES[dept].map((v) => (
              <Chip key={v} text={v} on={vibes.includes(v)}
                onPress={() => toggle(vibes, setVibes, v)} />
            ))}
          </View>

          <Text style={styles.editLabel}>Occasions</Text>
          <View style={styles.chipWrap}>
            {OCCASIONS.map((o) => (
              <Chip key={o} text={o} on={occasions.includes(o)}
                onPress={() => toggle(occasions, setOccasions, o)} />
            ))}
          </View>

          <Text style={styles.editLabel}>Budget per piece</Text>
          <View style={styles.chipWrap}>
            {BUDGETS.map((b, i) => (
              <Chip key={b.label} text={b.label} on={budgetIdx === i}
                onPress={() => setBudgetIdx(i)} />
            ))}
          </View>

          <View style={styles.editActions}>
            <Pressable style={styles.ghostBtn} onPress={() => setEditing(false)} disabled={busy}>
              <Text style={styles.ghostBtnText}>Cancel</Text>
            </Pressable>
            <Pressable style={{ flex: 1 }} onPress={saveEdit} disabled={busy}>
              <LinearGradient
                colors={[...gradient]}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                style={styles.saveBtn}
              >
                {busy
                  ? <ActivityIndicator color="#FFF6EF" size="small" />
                  : <Text style={styles.saveText}>Save</Text>}
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      )}

      {error && <Text style={styles.error}>{error}</Text>}

      {/* account */}
      <Text style={[styles.eyebrow, { marginTop: 22, marginBottom: 10 }]}>ACCOUNT</Text>
      <View style={styles.card}>
        <Pressable style={styles.row} onPress={() => supabase.auth.signOut()}>
          <Text style={styles.rowText}>Sign out</Text>
        </Pressable>
        <View style={styles.divider} />
        <Pressable style={styles.row} onPress={confirmDelete} disabled={busy}>
          <Text style={[styles.rowText, { color: colors.vermilion }]}>Delete account</Text>
        </Pressable>
      </View>

      <Text style={styles.privacy}>
        Your photos are analyzed, then stored privately in your account. They are never
        shared, sold, or used to train anything. Delete your account and they're gone.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.ink },
  scroll: { padding: 22, paddingTop: 60, paddingBottom: 48 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 26 },
  avatar: {
    width: 58, height: 58, borderRadius: 29,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.display, fontSize: 25, color: '#FFF6EF' },
  email: { fontFamily: fonts.medium, fontSize: 15, color: colors.text, maxWidth: 240 },
  statText: { fontFamily: fonts.light, fontSize: 12.5, color: colors.mist, marginTop: 3 },
  sectionRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 10,
  },
  eyebrow: {
    fontFamily: fonts.medium, fontSize: 10.5,
    letterSpacing: 2.5, color: colors.mist,
  },
  editLink: {
    fontFamily: fonts.regular, fontSize: 13, color: colors.vermilion,
    textDecorationLine: 'underline',
  },
  card: {
    backgroundColor: colors.veil, borderWidth: 1, borderColor: colors.line,
    borderRadius: radius.card, padding: 16,
  },
  dnaRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  dnaKey: { fontFamily: fonts.light, fontSize: 13, color: colors.mist },
  dnaVal: { fontFamily: fonts.regular, fontSize: 13, color: colors.text },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: { borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 14 },
  chipOff: { borderWidth: 1, borderColor: colors.line },
  chipText: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.mist },
  chipTextOn: { fontFamily: fonts.medium, fontSize: 12.5, color: '#FFF6EF' },
  editLabel: {
    fontFamily: fonts.medium, fontSize: 11, letterSpacing: 1.5,
    color: colors.mist, marginTop: 10, marginBottom: 8,
  },
  editActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  ghostBtn: {
    borderWidth: 1, borderColor: colors.line, borderRadius: radius.button,
    paddingVertical: 13, paddingHorizontal: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  ghostBtnText: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  saveBtn: {
    borderRadius: radius.button, paddingVertical: 13,
    alignItems: 'center', justifyContent: 'center',
  },
  saveText: { fontFamily: fonts.semibold, fontSize: 14, color: '#FFF6EF' },
  row: { paddingVertical: 14, paddingHorizontal: 2 },
  rowText: { fontFamily: fonts.regular, fontSize: 14.5, color: colors.text },
  divider: { height: 1, backgroundColor: colors.line },
  privacy: {
    fontFamily: fonts.light, fontSize: 11.5, lineHeight: 18,
    color: colors.mist, marginTop: 18, paddingHorizontal: 2,
  },
  error: {
    fontFamily: fonts.regular, fontSize: 12.5, color: colors.vermilion,
    marginTop: 12,
  },
});