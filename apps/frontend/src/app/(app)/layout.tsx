"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Skeleton, SlowNotice, StateMessage } from "@/components/ui";
import { ActiveLocationProvider } from "@/lib/activeLocation";
import { ApiRequestError, errorMessage } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/useApi";
import { AppShell } from "@/screens/AppShell";

/** Halaman di grup ini butuh login dan onboarding selesai. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { ready, user, signOut } = useSession();
  const profile = useApi("getProfile", user ? {} : null);

  const unauthorized =
    profile.status === "error" && profile.error instanceof ApiRequestError && profile.error.status === 401;

  useEffect(() => {
    // Setelah masuk, Clerk membuka lagi halaman yang tadi dituju lewat redirect_url.
    if (ready && !user) router.replace(`/masuk?redirect_url=${encodeURIComponent(location.pathname + location.search)}`);
    else if (profile.status === "success" && !profile.data.onboarded) router.replace("/onboarding");
  }, [ready, user, profile.status, profile.data, router]);

  if (profile.status === "error") {
    return (
      <div className="m-auto w-full max-w-sm p-6">
        <StateMessage
          tone="error"
          title="Gagal memuat profil"
          description={errorMessage(profile.error)}
          // Tidak redirect otomatis ke /masuk: sesi Clerk yang masih aktif akan langsung balik ke sini.
          action={
            unauthorized
              ? { label: "Masuk lagi", onClick: signOut }
              : { label: "Coba lagi", onClick: profile.reload }
          }
        />
      </div>
    );
  }

  if (profile.status !== "success" || !profile.data.onboarded) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 px-5 pt-12" aria-busy="true">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="mx-auto h-52 w-52 rounded-full" />
        <Skeleton className="h-24" />
        <SlowNotice className="text-center" />
      </div>
    );
  }

  return (
    <ActiveLocationProvider>
      <AppShell>{children}</AppShell>
    </ActiveLocationProvider>
  );
}
