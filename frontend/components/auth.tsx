"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ApiError, api, session } from "@/lib/api";
import type { User } from "@/lib/types";

interface AuthCtx {
  user: User | null;
  status: "loading" | "authed" | "guest";
  login: (username: string, password: string) => Promise<void>;
  register: (input: { username: string; email: string; fullName: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
  setSession: (accessToken: string, refreshToken?: string, user?: User | null) => Promise<void> | void;
  refreshUser: () => Promise<User | null>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth must be used within AuthProvider");
  return c;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthCtx["status"]>("loading");

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const token = session.accessToken;
    if (!token) {
      setStatus("guest");
      setUser(null);
      return null;
    }

    try {
      // Dùng api.users.me() để tự động thử refreshToken nếu accessToken đã hết hạn và hỗ trợ cả mode mock
      const profile = await api.users.me();
      setUser(profile);
      setStatus("authed");
      return profile;
    } catch (err: any) {
      const isUnauthorized =
        (err instanceof ApiError && err.status === 401) ||
        err?.message?.includes("401") ||
        err?.message?.includes("hết hạn");
      if (isUnauthorized) {
        session.clear();
        setUser(null);
        setStatus("guest");
        return null;
      }

      // Nếu lỗi mạng tạm thời nhưng có token, duy trì đăng nhập
      setUser((prev) => prev ?? {
        id: "me",
        username: "user",
        email: "",
        fullName: "Người dùng",
        role: "USER",
        status: "ACTIVE",
        createdAt: new Date().toISOString(),
      });
      setStatus("authed");
      return null;
    }
  }, []);

  useEffect(() => {
    if (!session.accessToken) {
      setStatus("guest");
      return;
    }
    refreshUser();
  }, [refreshUser]);

  const setSession = useCallback(async (accessToken: string, refreshToken?: string, u?: User | null) => {
    session.save(accessToken, refreshToken);
    if (u) {
      setUser(u);
      setStatus("authed");
    } else {
      // Tự động gọi API GET /users/me ngay khi vừa lưu session
      try {
        const profile = await api.users.me();
        setUser(profile);
      } catch {
        setUser({
          id: "me",
          username: "user",
          email: "",
          fullName: "Người dùng",
          role: "USER",
          status: "ACTIVE",
          createdAt: new Date().toISOString(),
        });
      }
      setStatus("authed");
    }
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.auth.login(username, password);
    session.save(res.accessToken, res.refreshToken);
    setUser(res.user ?? (await api.users.me()));
    setStatus("authed");
  }, []);

  const register = useCallback(async (input: { username: string; email: string; fullName: string; password: string }) => {
    const res = await api.auth.register(input);
    if (res?.accessToken) {
      session.save(res.accessToken, res.refreshToken);
      setUser(res.user ?? (await api.users.me()));
      setStatus("authed");
    }
  }, []);

  const logout = useCallback(async () => {
    await api.auth.logout().catch(() => {});
    session.clear();
    setUser(null);
    setStatus("guest");
  }, []);

  return (
    <Ctx.Provider value={{ user, status, login, register, logout, setUser, setSession, refreshUser }}>
      {children}
    </Ctx.Provider>
  );
}
