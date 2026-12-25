import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  buildSessionUser,
  getSavedDemoSessionUserId,
  loadDemoSnapshot,
  saveDemoSessionUserId,
} from '../services/dataService';
import type { AuthSessionUser } from '../types/domain';

interface AuthContextValue {
  session: AuthSessionUser | null;
  loading: boolean;
  isDemoMode: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSupabaseSession = useCallback(async (userId: string) => {
    const sb = getSupabaseClient();
    if (!sb) return null;
    const { data: profile, error } = await sb
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (error || !profile) return null;
    if (!profile.is_active) {
      await sb.auth.signOut();
      throw new Error('Your account has been deactivated. Contact Master Admin.');
    }
    const [{ data: doRec }, { data: agRec }] = await Promise.all([
      sb.from('development_officers').select('*').eq('profile_id', userId).maybeSingle(),
      sb.from('agents').select('*').eq('profile_id', userId).maybeSingle(),
    ]);
    return {
      profile,
      doRecord: doRec ?? null,
      agentRecord: agRec ?? null,
    } as AuthSessionUser;
  }, []);

  const refreshSession = useCallback(async () => {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      if (!sb) return;
      const { data } = await sb.auth.getSession();
      if (!data.session?.user) {
        setSession(null);
        return;
      }
      const user = await loadSupabaseSession(data.session.user.id);
      setSession(user);
    } else {
      const savedId = getSavedDemoSessionUserId();
      if (!savedId) {
        setSession(null);
        return;
      }
      const db = loadDemoSnapshot();
      const user = buildSessionUser(db, savedId);
      if (!user || !user.profile.is_active) {
        saveDemoSessionUserId(null);
        setSession(null);
        return;
      }
      setSession(user);
    }
  }, [loadSupabaseSession]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await refreshSession();
      } catch {
        if (active) setSession(null);
      } finally {
        if (active) setLoading(false);
      }
    })();

    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const sub = sb?.auth.onAuthStateChange((_event, nextSession) => {
        if (!nextSession?.user) {
          setSession(null);
        } else {
          void loadSupabaseSession(nextSession.user.id)
            .then((u) => {
              if (active) setSession(u);
            })
            .catch(() => {
              if (active) setSession(null);
            });
        }
      });
      return () => {
        active = false;
        sub?.data.subscription.unsubscribe();
      };
    }

    return () => {
      active = false;
    };
  }, [loadSupabaseSession, refreshSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (isSupabaseConfigured) {
        const sb = getSupabaseClient();
        if (!sb) throw new Error('Supabase client unavailable.');
        const { data, error } = await sb.auth.signInWithPassword({ email: cleanEmail, password });
        if (error || !data.user) {
          throw new Error(error?.message || 'Invalid email or password.');
        }
        const user = await loadSupabaseSession(data.user.id);
        if (!user) throw new Error('User profile is missing. Contact Master Admin.');
        setSession(user);
        return;
      }

      // Demo mode authentication
      const db = loadDemoSnapshot();
      const profile = db.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
      if (!profile || password !== 'LeadTrack@123') {
        throw new Error('Invalid email or password. Use LeadTrack@123 for demo accounts.');
      }
      if (!profile.is_active) {
        throw new Error('This account has been deactivated by Master Admin.');
      }
      const user = buildSessionUser(db, profile.id);
      if (!user) throw new Error('Unable to load user profile.');
      saveDemoSessionUserId(profile.id);
      setSession(user);
    },
    [loadSupabaseSession],
  );

  const logout = useCallback(async () => {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      await sb?.auth.signOut();
    } else {
      saveDemoSessionUserId(null);
    }
    setSession(null);
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<string> => {
    if (!email.trim()) throw new Error('Enter your registered email address.');
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('Supabase client unavailable.');
      const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) throw new Error(error.message);
      return 'Password reset instructions have been sent to your email.';
    }
    return 'Demo Mode: Password reset email is simulated. Use LeadTrack@123 to sign in with any active demo account.';
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        isDemoMode: !isSupabaseConfigured,
        login,
        logout,
        requestPasswordReset,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
