"use client";

import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { LandingScreen } from "@/screens/LandingScreen";

export default function LandingPage() {
  const router = useRouter();
  const { user } = useSession();
  return <LandingScreen onGetStarted={() => router.push(user ? "/beranda" : "/masuk")} />;
}
