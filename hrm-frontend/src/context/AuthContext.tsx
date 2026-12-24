import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { apiClient, REFRESH_TOKEN_STORAGE_KEY, TOKEN_STORAGE_KEY } from '../api/client';

export interface AuthUser {
  id: string;
  username: string;
  email: string | null;
  category:
    | 'CEO'
    | 'CIO'
    | 'HR'
    | 'MANAGER'
    | 'PPC'
    | 'SUPERVISOR'
    | 'EMPLOYEE';
  status: string;
  mustChangePassword: boolean;
  roles: string[];
  departmentScopeIds?: string[];
  effectivePermissions?: string[];
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  hasPermission: (code: string) => boolean;
  refreshUser: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_STORAGE_KEY),
  );
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(!!token);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    apiClient
      .get<AuthUser>('/auth/me', {
        headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      })
      .then((res) => {
        if (!cancelled) setUser(res.data);
      })
      .catch(() => {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const login = async (username: string, password: string) => {
    const res = await apiClient.post<{
      accessToken: string;
      refreshToken?: string;
      user: AuthUser;
    }>('/auth/login', { username, password });
    localStorage.setItem(TOKEN_STORAGE_KEY, res.data.accessToken);
    if (res.data.refreshToken) {
      localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, res.data.refreshToken);
    }
    setToken(res.data.accessToken);
    setUser(res.data.user);
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
  };

  const hasPermission = (code: string) =>
    user?.effectivePermissions?.includes(code) ?? false;

  const refreshUser = async () => {
    if (!token) return;
    const res = await apiClient.get<AuthUser>('/auth/me', {
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
    });
    setUser(res.data);
  };

  return (
    <AuthContext.Provider
      value={{ user, token, isLoading, hasPermission, refreshUser, login, logout }}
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
