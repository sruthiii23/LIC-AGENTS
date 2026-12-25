import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchAuthorizedSnapshot } from '../services/dataService';
import type { AppSnapshot } from '../types/domain';
import { useAuth } from './AuthContext';

interface AppDataContextValue {
  data: AppSnapshot | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  getProfileName: (profileId: string | null | undefined) => string;
  getAgentName: (agentId: string | null | undefined) => string;
  getDOName: (doId: string | null | undefined) => string;
  getStageName: (stageId: string | null | undefined) => string;
  getProductName: (productId: string | null | undefined) => string;
  getSourceName: (sourceId: string | null | undefined) => string;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export const AppDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session } = useAuth();
  const [data, setData] = useState<AppSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!session) {
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const snap = await fetchAuthorizedSnapshot(session);
      setData(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load application data.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const getProfileName = useCallback(
    (profileId: string | null | undefined) =>
      data?.profiles.find((p) => p.id === profileId)?.full_name ?? 'Unknown User',
    [data],
  );

  const getAgentName = useCallback(
    (agentId: string | null | undefined) => {
      const ag = data?.agents.find((a) => a.id === agentId);
      if (!ag) return 'Unassigned';
      return data?.profiles.find((p) => p.id === ag.profile_id)?.full_name ?? ag.agent_code;
    },
    [data],
  );

  const getDOName = useCallback(
    (doId: string | null | undefined) => {
      const d = data?.development_officers.find((item) => item.id === doId);
      if (!d) return '—';
      return data?.profiles.find((p) => p.id === d.profile_id)?.full_name ?? d.employee_code;
    },
    [data],
  );

  const getStageName = useCallback(
    (stageId: string | null | undefined) =>
      data?.lead_stages.find((s) => s.id === stageId)?.name ?? 'Unknown',
    [data],
  );

  const getProductName = useCallback(
    (productId: string | null | undefined) =>
      data?.products.find((p) => p.id === productId)?.name ?? '—',
    [data],
  );

  const getSourceName = useCallback(
    (sourceId: string | null | undefined) =>
      data?.lead_sources.find((s) => s.id === sourceId)?.name ?? '—',
    [data],
  );

  return (
    <AppDataContext.Provider
      value={{
        data,
        loading,
        error,
        refresh,
        getProfileName,
        getAgentName,
        getDOName,
        getStageName,
        getProductName,
        getSourceName,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
};

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider');
  return ctx;
}
