import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setAuthToken } from '../lib/api';
import type { SystemStatus, UserProfile } from '../types/cybershield';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  systemStatus: SystemStatus | null;
  login: (username: string, password: string) => Promise<UserProfile>;
  register: (payload: { username: string; display_name: string; password: string; bio: string }) => Promise<UserProfile>;
  loginSimulated: (username: string) => Promise<UserProfile>;
  claimAdmin: (passcode: string) => Promise<UserProfile>;
  loginAdmin: (passcode: string) => Promise<UserProfile>;
  logout: () => void;
  refreshSystemStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);

  const applySession = useCallback((nextToken: string, nextUser: UserProfile) => {
    setAuthToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const refreshSystemStatus = useCallback(async () => {
    try {
      const res = await api.get<SystemStatus>('/system/status');
      setSystemStatus(res.data);
    } catch {
      // Ignore transient status fetch issues
    }
  }, []);

  useEffect(() => {
    refreshSystemStatus();
  }, [refreshSystemStatus]);

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await api.post<{ token: string; user: UserProfile }>('/auth/login', {
        username,
        password,
      });
      applySession(res.data.token, res.data.user);
      return res.data.user;
    },
    [applySession]
  );

  const register = useCallback(
    async (payload: { username: string; display_name: string; password: string; bio: string }) => {
      const res = await api.post<{ token: string; user: UserProfile }>('/auth/register', payload);
      applySession(res.data.token, res.data.user);
      return res.data.user;
    },
    [applySession]
  );

  const loginSimulated = useCallback(
    async (username: string) => {
      const res = await api.post<{ token: string; user: UserProfile }>('/auth/simulated-login', {
        username,
      });
      applySession(res.data.token, res.data.user);
      return res.data.user;
    },
    [applySession]
  );

  const claimAdmin = useCallback(
    async (passcode: string) => {
      const res = await api.post<{ token: string; user: UserProfile }>('/auth/admin-claim', {
        passcode,
      });
      applySession(res.data.token, res.data.user);
      return res.data.user;
    },
    [applySession]
  );

  const loginAdmin = useCallback(
    async (passcode: string) => {
      const res = await api.post<{ token: string; user: UserProfile }>('/auth/admin-login', {
        passcode,
      });
      applySession(res.data.token, res.data.user);
      return res.data.user;
    },
    [applySession]
  );

  const logout = useCallback(() => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        systemStatus,
        login,
        register,
        loginSimulated,
        claimAdmin,
        loginAdmin,
        logout,
        refreshSystemStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
