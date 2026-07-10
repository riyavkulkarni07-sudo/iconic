// context/AuthProvider.tsx — FULL REPLACEMENT (2b version).
// Now also loads the user's profile row, so the router can fork on `onboarded`.

import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { supabase } from '../lib/supabase';

export type Profile = {
  id: string;
  display_name: string | null;
  department: 'womens' | 'mens' | 'all' | 'unspecified';
  vibes: string[];
  occasions: string[];
  budget_min: number | null;
  budget_max: number | null;
  onboarded: boolean;
};

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean; // true until session known AND (if signed in) profile fetched
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  session: null,
  profile: null,
  loading: true,
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);

  const fetchProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (error) {
      console.warn('profile fetch failed:', error.message);
      setProfile(null);
    } else {
      setProfile(data as Profile);
    }
    setProfileReady(true);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user?.id) await fetchProfile(session.user.id);
  }, [session, fetchProfile]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setSessionReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // (Re)fetch profile whenever the signed-in user changes.
  useEffect(() => {
    if (!sessionReady) return;
    if (session?.user?.id) {
      setProfileReady(false);
      fetchProfile(session.user.id);
    } else {
      setProfile(null);
      setProfileReady(true); // signed out: nothing to fetch
    }
  }, [sessionReady, session?.user?.id, fetchProfile]);

  const loading = !sessionReady || !profileReady;

  return (
    <AuthContext.Provider value={{ session, profile, loading, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}