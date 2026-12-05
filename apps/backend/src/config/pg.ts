import { Pool } from "pg";

let cachedPool: Pool | null = null;

export function isPgConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getPgPool(): Pool {
  if (cachedPool) return cachedPool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Missing DATABASE_URL environment variable");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(connectionString);
  } catch {
    throw new Error("Invalid DATABASE_URL environment variable");
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const isSupabaseHost =
    hostname === "supabase.com" || hostname.endsWith(".supabase.com");
  const requiresSsl =
    isSupabaseHost || parsedUrl.searchParams.get("sslmode") === "require";

  const sslConfig = requiresSsl
    ? process.env.DATABASE_CA_CERT
      ? { ca: process.env.DATABASE_CA_CERT }
      : { rejectUnauthorized: true }
    : undefined;

  cachedPool = new Pool({
    connectionString,
    ...(sslConfig ? { ssl: sslConfig } : {}),
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 3_000,
  });

  return cachedPool;
}

export async function closePgPool(): Promise<void> {
  if (cachedPool) {
    await cachedPool.end();
    cachedPool = null;
  }
}
