"use client";

import { SignIn } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { isClerkEnabled, useSession } from "@/lib/session";
import { AuthScreen } from "@/screens/AuthScreen";

export default function SignInPage() {
  const router = useRouter();
  const { mockSignIn } = useSession();

  if (isClerkEnabled) {
    // Pengguna baru diarahkan ke /onboarding oleh layout (app).
    return (
      <div className="m-auto px-4 py-10">
        <SignIn
          routing="hash"
          withSignUp
          fallbackRedirectUrl="/beranda"
          signUpFallbackRedirectUrl="/beranda"
        />
      </div>
    );
  }

  return (
    <AuthScreen
      onBack={() => router.push("/")}
      onAuthenticated={(name, email, isNewUser) => {
        mockSignIn(name, email, isNewUser);
        router.replace(isNewUser ? "/onboarding" : returnPath());
      }}
    />
  );
}

/** Halaman yang tadi dituju sebelum diminta masuk. Hanya alamat di situs ini, supaya tidak bisa dipakai mengalihkan ke situs lain. */
function returnPath() {
  const target = new URLSearchParams(location.search).get("redirect_url");
  return target?.startsWith("/") && !target.startsWith("//") ? target : "/beranda";
}
