"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { useSession } from "@/lib/session";
import { OnboardingScreen } from "@/screens/OnboardingScreen";

export default function OnboardingPage() {
  const router = useRouter();
  const { ready, user } = useSession();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready && !user) router.replace("/masuk");
  }, [ready, user, router]);

  if (!ready || !user) return null;

  return (
    <OnboardingScreen
      saving={saving}
      error={error}
      onBack={() => router.push("/masuk")}
      onComplete={async (result) => {
        setSaving(true);
        setError(null);
        try {
          await api("updateProfile", { body: { ...result, onboarded: true } });
          router.replace("/beranda");
        } catch (e) {
          setError(errorMessage(e));
          setSaving(false);
        }
      }}
    />
  );
}
