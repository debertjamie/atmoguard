import { ApiErrorSchema, endpoints, type EndpointName } from "@atmoguard/shared";
import type { z } from "zod";
import { ApiRequestError } from "./apiError";
import { mockHandlers } from "./mockApi";

export { ApiRequestError };

type Def<N extends EndpointName> = (typeof endpoints)[N];
type ZIn<T> = T extends z.ZodType ? z.input<T> : never;

/** Argumen per endpoint: hanya `params`/`query`/`body` yang didefinisikan di kontrak. */
export type ApiInput<N extends EndpointName> = (Def<N> extends { params: infer P }
  ? { params: ZIn<P> }
  : unknown) &
  (Def<N> extends { query: infer Q } ? { query?: ZIn<Q> } : unknown) &
  (Def<N> extends { body: infer B } ? { body: ZIn<B> } : unknown);

export type ApiOutput<N extends EndpointName> = Def<N>["response"] extends z.ZodType
  ? z.output<Def<N>["response"]>
  : void;

type AnyInput = {
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
};

const BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");

/** Tanpa `NEXT_PUBLIC_API_URL`, semua panggilan dilayani data tiruan di browser. */
// Data contoh hanya untuk pengembangan. Build production tanpa alamat API gagal memuat, bukan menampilkan data palsu.
export const isMockApi = BASE_URL === "" && process.env.NODE_ENV !== "production";

type TokenGetter = () => Promise<string | null>;
let getToken: TokenGetter = async () => null;

/** Dipasang oleh penyedia auth (Clerk) agar endpoint `/me/*` mendapat header Bearer. */
export function setTokenGetter(fn: TokenGetter) {
  getToken = fn;
}

function buildPath(path: string, params: Record<string, unknown> = {}) {
  return path.replace(/:(\w+)/g, (_, key: string) =>
    encodeURIComponent(String(params[key])),
  );
}

function buildQuery(query: Record<string, unknown> = {}) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    qs.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export async function api<N extends EndpointName>(
  name: N,
  ...[input]: keyof ApiInput<N> extends never ? [] : [ApiInput<N>]
): Promise<ApiOutput<N>> {
  const def = endpoints[name] as {
    method: string;
    path: string;
    auth: "none" | "optional" | "required";
    response: z.ZodType | null;
  };
  const args = (input ?? {}) as AnyInput;

  let raw: unknown;
  if (isMockApi) {
    raw = await mockHandlers[name](args);
  } else {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (args.body !== undefined) headers["Content-Type"] = "application/json";
    if (def.auth !== "none") {
      const token = await getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(
      `${BASE_URL}${buildPath(def.path, args.params)}${buildQuery(args.query)}`,
      {
        method: def.method,
        headers,
        body: args.body === undefined ? undefined : JSON.stringify(args.body),
        // Hanya GET: permintaan yang menyimpan data bisa saja sudah berhasil di server.
        signal: def.method === "GET" ? AbortSignal.timeout(30_000) : undefined,
      },
    );

    if (!res.ok) {
      const parsed = ApiErrorSchema.safeParse(await res.json().catch(() => null));
      throw parsed.success
        ? new ApiRequestError(res.status, parsed.data.error.code, parsed.data.error.message)
        : new ApiRequestError(res.status, "INTERNAL", `Permintaan gagal (${res.status})`);
    }
    raw = res.status === 204 ? undefined : await res.json();
  }

  if (!def.response) return undefined as ApiOutput<N>;
  const parsed = def.response.safeParse(raw);
  if (!parsed.success) {
    console.error(`Respons ${name} tidak sesuai kontrak`, parsed.error.issues);
    throw new ApiRequestError(500, "INTERNAL", "Data dari server tidak sesuai format.");
  }
  return parsed.data as ApiOutput<N>;
}

/** Pesan galat yang aman ditampilkan ke pengguna. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 401) return "Sesi kamu berakhir. Silakan masuk lagi.";
    if (error.code === "RATE_LIMITED") return "Terlalu banyak permintaan. Coba lagi sebentar lagi.";
    return error.message;
  }
  if (error instanceof DOMException && error.name === "TimeoutError") return "Server terlalu lama menjawab. Coba lagi.";
  if (error instanceof TypeError) return "Tidak bisa terhubung ke server. Periksa koneksi internetmu.";
  return "Terjadi kesalahan. Coba lagi.";
}
