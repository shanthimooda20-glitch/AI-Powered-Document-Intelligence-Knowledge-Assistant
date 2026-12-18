import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  ACCESS_TOKEN_KEY,
  clearAuthStorage,
  REFRESH_TOKEN_KEY,
  USER_STORAGE_KEY,
} from '../lib/api';
import { authService, userService } from '../services/apiServices';
import type { AuthResponse, UserSummary } from '../types';
import { useTheme } from './ThemeContext';

interface AuthContextValue {
  user: UserSummary | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  updateUser: (user: UserSummary) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setTheme } = useTheme();
  const [user, setUser] = useState<UserSummary | null>(() => {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as UserSummary;
    } catch {
      return null;
    }
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(localStorage.getItem(ACCESS_TOKEN_KEY)));

  const persistAuth = useCallback(
    (auth: AuthResponse) => {
      localStorage.setItem(ACCESS_TOKEN_KEY, auth.accessToken);
      localStorage.setItem(REFRESH_TOKEN_KEY, auth.refreshToken);
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(auth.user));
      setUser(auth.user);
      if (auth.user.themePreference) {
        setTheme(auth.user.themePreference);
      }
    },
    [setTheme]
  );

  const logout = useCallback(() => {
    void authService.logout().catch(() => undefined).finally(() => {
      clearAuthStorage();
      setUser(null);
    });
  }, []);

  useEffect(() => {
    const onUnauthorized = () => logout();
    window.addEventListener('documind:unauthorized', onUnauthorized);
    return () => window.removeEventListener('documind:unauthorized', onUnauthorized);
  }, [logout]);

  useEffect(() => {
    const token = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (!token) {
      setIsLoading(false);
      return;
    }
    userService
      .getProfile()
      .then((profile) => {
        const summary: UserSummary = {
          id: profile.id,
          fullName: profile.fullName,
          email: profile.email,
          role: profile.role,
          themePreference: profile.themePreference,
        };
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(summary));
        setUser(summary);
      })
      .catch(() => {
        logout();
      })
      .finally(() => setIsLoading(false));
  }, [logout]);

  const login = async (email: string, password: string) => {
    const auth = await authService.login({ email, password });
    persistAuth(auth);
  };

  const register = async (fullName: string, email: string, password: string) => {
    const auth = await authService.register({ fullName, email, password });
    persistAuth(auth);
  };

  const updateUser = (updated: UserSummary) => {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updated));
    setUser(updated);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user && localStorage.getItem(ACCESS_TOKEN_KEY)),
        isLoading,
        login,
        register,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
