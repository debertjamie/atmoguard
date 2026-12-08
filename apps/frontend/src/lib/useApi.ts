"use client";

import type { EndpointName } from "@atmoguard/shared";
import { useCallback, useEffect, useState } from "react";
import { api, type ApiInput, type ApiOutput } from "./api";

const REFRESH_AFTER_MS = 5 * 60 * 1000;

type State<T> =
  | { status: "loading"; data?: T; error?: undefined }
  | { status: "success"; data: T; error?: undefined }
  | { status: "error"; data?: T; error: unknown };

/**
 * Memanggil endpoint saat komponen tampil dan setiap `input` berubah.
 * `input = null` menunda panggilan (mis. menunggu lokasi aktif).
 */
export function useApi<N extends EndpointName>(name: N, input: ApiInput<N> | null) {
  const [state, setState] = useState<State<ApiOutput<N>>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const key = input === null ? null : JSON.stringify(input);

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    setState((prev) => ({ status: "loading", data: prev.data }));
    const call = api as (n: N, input?: unknown) => Promise<ApiOutput<N>>;
    call(name, JSON.parse(key)).then(
      (data) => !cancelled && setState({ status: "success", data }),
      (error: unknown) => !cancelled && setState((prev) => ({ status: "error", data: prev.data, error })),
    );
    return () => {
      cancelled = true;
    };
  }, [name, key, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  // Muat ulang saat tab dibuka lagi setelah 5 menit, supaya data tidak tertinggal saat aplikasi dibiarkan terbuka.
  useEffect(() => {
    if (key === null) return;
    let loadedAt = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || Date.now() - loadedAt < REFRESH_AFTER_MS) return;
      loadedAt = Date.now();
      reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [key, attempt, reload]);

  return { ...state, reload };
}
