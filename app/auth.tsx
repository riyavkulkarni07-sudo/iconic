// app/auth.tsx — email OTP sign-in. Two steps: email -> 6-digit code.
// Google sign-in gets added here at dev-build time (deferred by decision).

import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, fonts, gradient, radius } from '../constants/theme';
import { supabase } from '../lib/supabase';

type Step = 'email' | 'code';

export default function AuthScreen() {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const codeInputRef = useRef<TextInput>(null);

  const sendCode = async () => {
    const cleaned = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleaned)) {
      setError('That email doesn\u2019t look right.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithOtp({
      email: cleaned,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (err) {
      setError(err.message);
    } else {
      setStep('code');
      setTimeout(() => codeInputRef.current?.focus(), 300);
    }
  };

  const verifyCode = async () => {
    if (code.trim().length < 6) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: code.trim(),
      type: 'email',
    });
    setBusy(false);
    if (err) setError(err.message);
    // On success the root layout's guard redirects automatically.
  };

  return (
    <KeyboardAvoidingView
      style={styles.wrap}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.inner}>
        <Text style={styles.wordmark}>Iconic</Text>
        <Text style={styles.tag}>Rate the fit. Build the closet.</Text>

        {step === 'email' ? (
          <>
            <Text style={styles.label}>Sign in with email</Text>
            <TextInput
              style={styles.input}
              placeholder="you@email.com"
              placeholderTextColor={colors.mist}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={(t) => { setEmail(t); setError(null); }}
              onSubmitEditing={sendCode}
              returnKeyType="send"
            />
            <Pressable onPress={sendCode} disabled={busy}>
              <LinearGradient
                colors={[...gradient]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.button, busy && styles.buttonBusy]}
              >
                {busy
                  ? <ActivityIndicator color={colors.text} />
                  : <Text style={styles.buttonText}>Send code</Text>}
              </LinearGradient>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.label}>Code sent to {email.trim().toLowerCase()}</Text>
            <TextInput
              ref={codeInputRef}
              style={[styles.input, styles.codeInput]}
              placeholder="000000"
              placeholderTextColor={colors.mist}
              keyboardType="number-pad"
              maxLength={6}
              value={code}
              onChangeText={(t) => { setCode(t); setError(null); }}
              onSubmitEditing={verifyCode}
            />
            <Pressable onPress={verifyCode} disabled={busy}>
              <LinearGradient
                colors={[...gradient]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.button, busy && styles.buttonBusy]}
              >
                {busy
                  ? <ActivityIndicator color={colors.text} />
                  : <Text style={styles.buttonText}>Verify</Text>}
              </LinearGradient>
            </Pressable>
            <Pressable
              onPress={() => { setStep('email'); setCode(''); setError(null); }}
              disabled={busy}
            >
              <Text style={styles.linkText}>Wrong email / resend code</Text>
            </Pressable>
          </>
        )}

        {error && <Text style={styles.error}>{error}</Text>}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.ink },
  inner: { flex: 1, justifyContent: 'center', padding: 28 },
  wordmark: {
    fontFamily: fonts.display,
    fontSize: 56,
    color: colors.text,
    textAlign: 'center',
  },
  tag: {
    fontFamily: fonts.light,
    fontSize: 13.5,
    color: colors.mist,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 48,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.mist,
    marginBottom: 10,
    letterSpacing: 0.3,
  },
  input: {
    backgroundColor: colors.veil,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.button,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
    marginBottom: 14,
  },
  codeInput: {
    textAlign: 'center',
    fontSize: 24,
    letterSpacing: 10,
    fontFamily: fonts.semibold,
  },
  button: {
    borderRadius: radius.button,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonBusy: { opacity: 0.7 },
  buttonText: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: '#FFF6EF',
  },
  linkText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mist,
    textAlign: 'center',
    marginTop: 18,
    textDecorationLine: 'underline',
  },
  error: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.vermilion,
    textAlign: 'center',
    marginTop: 16,
  },
});