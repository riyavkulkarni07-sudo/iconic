// components/Placeholder.tsx — Phase 1 stand-in for real screens.
// Deleted phase by phase as real screens land.

import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../constants/theme';

type Props = { title: string; note: string };

export default function Placeholder({ title, note }: Props) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.note}>{note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 46,
    color: colors.text,
    marginBottom: 12,
  },
  note: {
    fontFamily: fonts.light,
    fontSize: 14,
    color: colors.mist,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 260,
  },
});