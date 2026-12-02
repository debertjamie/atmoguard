"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { mockCurrentUser, mockSignIn, mockSignOut } from "./mockApi";

/**
 * Sesi tiruan sampai Clerk dipasang. Bentuk context ini sengaja kecil supaya
 * nanti cukup diganti isinya dengan hook Clerk (useUser/useClerk).
 */
interface SessionUser {
  displayName: string;
  email: string;
}

interface Session {
  /** false sampai sesi dibaca dari penyimpanan (hindari redirect sebelum waktunya). */
  ready: boolean;
  user: SessionUser | null;
  signIn: (displayName: string, email: string, isNewUser: boolean) => void;
  signOut: () => void;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    setUser(mockCurrentUser());
    setReady(true);
  }, []);

  const signIn = useCallback((displayName: string, email: string, isNewUser: boolean) => {
    mockSignIn(displayName, email, isNewUser);
    setUser(mockCurrentUser());
  }, []);

  const signOut = useCallback(() => {
    mockSignOut();
    setUser(null);
  }, []);

  return (
    <SessionContext.Provider value={{ ready, user, signIn, signOut }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession harus dipakai di dalam SessionProvider");
  return session;
}
