"use client";

import { ClerkProvider, useClerk, useUser } from "@clerk/nextjs";
import { idID } from "@clerk/localizations/id-ID";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { ALERTS_KEY } from "./alerts";
import { isMockApi, setTokenGetter } from "./api";
import { disablePush } from "./push";
import { mockCurrentUser, mockSignIn, mockSignOut } from "./mockApi";

/** Tanpa publishable key Clerk, aplikasi memakai login tiruan. */
export const isClerkEnabled = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

/** Teks yang belum diterjemahkan di paket bahasa Indonesia Clerk. */
const localization = {
  ...idID,
  formFieldInputPlaceholder__emailAddress: "kamu@contoh.com",
  signIn: {
    ...idID.signIn,
    start: { ...idID.signIn?.start, titleCombined: "Masuk atau daftar ke {{applicationName}}" },
  },
};

interface SessionUser {
  displayName: string;
  email: string;
  /** Hanya untuk menampilkan menu admin. Backend tetap memeriksa perannya. */
  isAdmin?: boolean;
}

interface Session {
  /** false sampai sesi selesai dimuat (hindari redirect sebelum waktunya). */
  ready: boolean;
  user: SessionUser | null;
  signOut: () => Promise<void>;
  /** Hanya berfungsi untuk login tiruan; Clerk memakai formulirnya sendiri. */
  mockSignIn: (displayName: string, email: string, isNewUser: boolean) => void;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  if (!isClerkEnabled) return <MockSession>{children}</MockSession>;
  return (
    <ClerkProvider
      localization={localization}
      signInUrl="/masuk"
      signUpUrl="/masuk"
      afterSignOutUrl="/masuk"
      appearance={{
        variables: {
          colorPrimary: "#1f5f99",
          colorPrimaryForeground: "#ffffff",
          colorBackground: "#ffffff",
          colorForeground: "#12233f",
          colorMutedForeground: "#44546c",
          colorNeutral: "#12233f",
          colorInput: "#ffffff",
          colorInputForeground: "#12233f",
          fontFamily: "var(--font-gabarito)",
          borderRadius: "0.75rem",
        },
      }}
    >
      <ClerkSession>{children}</ClerkSession>
    </ClerkProvider>
  );
}

function ClerkSession({ children }: { children: ReactNode }) {
  const clerk = useClerk();
  const { isLoaded, user: clerkUser } = useUser();
  const [session, setSession] = useState<Pick<Session, "ready" | "user">>({ ready: false, user: null });

  const email = clerkUser?.primaryEmailAddress?.emailAddress ?? "";
  const displayName = clerkUser ? clerkUser.fullName || email.split("@")[0] || "Kamu" : "";
  const userId = clerkUser?.id;
  const isAdmin = clerkUser?.publicMetadata.role === "admin";

  // `user` baru diisi setelah token siap, supaya permintaan pertama tidak terkena 401.
  useEffect(() => {
    if (!isLoaded) {
      // Clerk tidak bisa dimuat tanpa internet. Pengguna terakhir tetap bisa melihat data yang tersimpan.
      const saved = navigator.onLine ? null : localStorage.getItem(LAST_USER_KEY);
      if (!saved) return;
      setSession({ ready: true, user: JSON.parse(saved) });
      const reload = () => window.location.reload();
      window.addEventListener("online", reload);
      return () => window.removeEventListener("online", reload);
    }
    if (userId) localStorage.setItem(LAST_USER_KEY, JSON.stringify({ displayName, email }));
    else clearDeviceData();
    setTokenGetter(async () => (await clerk.session?.getToken()) ?? null);
    if (userId && isMockApi && mockCurrentUser()?.email !== email) mockSignIn(displayName, email, true);
    setSession({ ready: true, user: userId ? { displayName, email, isAdmin } : null });
  }, [isLoaded, clerk, userId, displayName, email, isAdmin]);

  const signOut = useCallback(async () => {
    await disablePush().catch(() => {}); // Perangkat ini tidak boleh terus menerima peringatan akun yang keluar.
    clearDeviceData();
    await clerk.signOut({ redirectUrl: "/masuk" });
  }, [clerk]);

  return (
    <SessionContext.Provider value={{ ...session, signOut, mockSignIn: noop }}>
      {children}
    </SessionContext.Provider>
  );
}

function noop() {}

const LAST_USER_KEY = "atmoguard.lastUser";

/** Menghapus data pengguna yang tersimpan untuk mode offline. */
function clearDeviceData() {
  localStorage.removeItem(LAST_USER_KEY);
  localStorage.removeItem(ALERTS_KEY);
  if ("caches" in window) void caches.delete("atmoguard-data");
}

/** Di mode tiruan semua akun bisa membuka panel admin, supaya fiturnya bisa dicoba. */
function withAdmin(user: SessionUser | null): SessionUser | null {
  return user && { ...user, isAdmin: true };
}

function MockSession({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    setUser(withAdmin(mockCurrentUser()));
    setReady(true);
  }, []);

  const signIn = useCallback((displayName: string, email: string, isNewUser: boolean) => {
    mockSignIn(displayName, email, isNewUser);
    setUser(withAdmin(mockCurrentUser()));
  }, []);

  const signOut = useCallback(async () => {
    await disablePush().catch(() => {});
    clearDeviceData();
    mockSignOut();
    setUser(null);
  }, []);

  return (
    <SessionContext.Provider value={{ ready, user, signOut, mockSignIn: signIn }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession harus dipakai di dalam SessionProvider");
  return session;
}
