"use client";

import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { AuthScreen } from "@/screens/AuthScreen";

export default function SignInPage() {
  const router = useRouter();
  const { signIn } = useSession();

  return (
    <AuthScreen
      onBack={() => router.push("/")}
      onAuthenticated={(name, email, isNewUser) => {
        signIn(name, email, isNewUser);
        router.replace(isNewUser ? "/onboarding" : "/beranda");
      }}
    />
  );
}
