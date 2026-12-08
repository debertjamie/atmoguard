import dotenv from "dotenv";
import { createApp } from "./app";
import { isSupabaseConfigured } from "./config/supabase";

dotenv.config();

// Tanpa Supabase, API memakai data contoh. Itu tidak boleh terjadi di production.
if (process.env.NODE_ENV === "production" && !isSupabaseConfigured()) {
  console.error("SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi di production");
  process.exit(1);
}

const app = createApp();
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Backend server running on port ${PORT}`);
});
