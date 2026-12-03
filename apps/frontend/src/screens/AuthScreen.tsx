"use client";

import { ProfileSchema } from "@atmoguard/shared";
import { useState, type SubmitEvent } from "react";
import { LogoMark } from "@/components/Logo";
import { Button, Field } from "@/components/ui";
import { ArrowLeftIcon } from "@/components/icons";

type Mode = "login" | "register";

interface AuthScreenProps {
  initialMode?: Mode;
  onBack: () => void;
  onAuthenticated: (name: string, email: string, isNewUser: boolean) => void;
}

export function AuthScreen({
  initialMode = "register",
  onBack,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const isRegister = mode === "register";

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const displayName =
      isRegister && name.trim()
        ? name.trim()
        : email.split("@")[0] || "Kamu";
    onAuthenticated(displayName, email.trim(), isRegister);
  }

  return (
    <div className="mx-auto flex flex-1 w-full max-w-md flex-col px-6 pb-10 pt-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex h-10 w-10 items-center justify-center rounded-full text-slate transition-colors hover:bg-foreground/8"
        aria-label="Kembali"
      >
        <ArrowLeftIcon className="h-5 w-5" />
      </button>

      <div className="mb-6 flex flex-col items-center text-center">
        <LogoMark size={64} />
        <h1 className="mt-4 text-2xl font-bold text-foreground">
          {isRegister ? "Buat Akun" : "Selamat datang kembali"}
        </h1>
        <p className="mt-1 text-sm text-slate">
          {isRegister
            ? "Mulai pantau udara di sekitarmu"
            : "Masuk untuk lanjut memantau udaramu"}
        </p>
      </div>

      {/* Mode toggle */}
      <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl border border-foreground/20 bg-white p-1">
        {(["register", "login"] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`rounded-xl py-2.5 text-sm font-semibold transition-all ${
              mode === m
                ? "bg-foreground text-white"
                : "text-slate hover:text-foreground"
            }`}
          >
            {m === "register" ? "Buat Akun" : "Masuk"}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {isRegister && (
          <Field
            label="Nama Lengkap"
            placeholder="Nama kamu"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
          maxLength={80}
            required
          />
        )}
        <Field
          label="Alamat Email"
          type="email"
          placeholder="kamu@contoh.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            // Browser menerima "nama@x", kontrak API tidak.
            const valid = ProfileSchema.shape.email.safeParse(e.target.value).success;
            e.target.setCustomValidity(valid ? "" : "Tulis email lengkap, contohnya kamu@contoh.com");
          }}
          autoComplete="email"
          required
        />
        <Field
          label="Kata Sandi"
          type="password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={isRegister ? "new-password" : "current-password"}
          hint={isRegister ? "Minimal 8 karakter" : undefined}
          minLength={isRegister ? 8 : undefined}
          required
        />

        <p className="pt-1 text-center text-sm text-slate">
          {isRegister ? "Sudah punya akun? " : "Belum punya akun? "}
          <button
            type="button"
            onClick={() => setMode(isRegister ? "login" : "register")}
            className="font-semibold text-primary"
          >
            {isRegister ? "Masuk" : "Buat Akun"}
          </button>
        </p>

        <Button type="submit" fullWidth className="mt-2">
          {isRegister ? "Buat Akun" : "Masuk"}
        </Button>
      </form>
    </div>
  );
}
