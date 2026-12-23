import React, { createContext, useContext, useEffect, useState } from "react";
import { apiFetch, getToken, setToken } from "../api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState({ currency_symbol: "₹", business_name: "SmartMoney Capital" });
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadBootstrap = async () => {
    try {
      const [me, cfg, notifs] = await Promise.all([
        apiFetch("/api/auth/me"),
        apiFetch("/api/settings"),
        apiFetch("/api/notifications"),
      ]);
      setUser(me);
      setSettings(cfg);
      setUnreadCount(notifs?.unread_count || 0);
    } catch {
      setUser(null);
      setToken(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (getToken()) {
      loadBootstrap();
    } else {
      setLoading(false);
    }

    const onUnauthorized = () => {
      setUser(null);
    };
    window.addEventListener("smartmoney:unauthorized", onUnauthorized);
    return () => window.removeEventListener("smartmoney:unauthorized", onUnauthorized);
  }, []);

  const login = async (username, password) => {
    const res = await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    setToken(res.access_token);
    setUser(res.user);
    await loadBootstrap();
    return res.user;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
  };

  const refreshNotifications = async () => {
    try {
      const res = await apiFetch("/api/notifications");
      setUnreadCount(res?.unread_count || 0);
    } catch {
      // ignore
    }
  };

  const refreshSettings = async () => {
    try {
      const cfg = await apiFetch("/api/settings");
      setSettings(cfg);
    } catch {
      // ignore
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin: user?.role === "admin",
        settings,
        currency: settings?.currency_symbol || "₹",
        unreadCount,
        loading,
        login,
        logout,
        refreshNotifications,
        refreshSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
