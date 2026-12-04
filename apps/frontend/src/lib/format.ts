/**
 * Format waktu untuk tampilan. API selalu mengirim UTC; sementara semua lokasi
 * ditampilkan dalam WIB sampai kontrak menyertakan zona waktu per lokasi.
 */
const TIME_ZONE = "Asia/Jakarta";

const hourFmt = new Intl.DateTimeFormat("id-ID", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
const weekdayFmt = new Intl.DateTimeFormat("id-ID", { timeZone: TIME_ZONE, weekday: "long" });
const dayFmt = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", weekday: "short" });
const dateFmt = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", day: "numeric", month: "short" });
const monthYearFmt = new Intl.DateTimeFormat("id-ID", { timeZone: TIME_ZONE, month: "long", year: "numeric" });
const wibHourFmt = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, hour: "numeric", hourCycle: "h23" });

/** Tanggal YYYY-MM-DD di WIB. */
export function wibDate(time: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(time);
}

/** "Jumat" */
export function formatWeekday(iso: string) {
  return weekdayFmt.format(new Date(iso));
}

/** "14.00" */
export function formatHour(iso: string) {
  return hourFmt.format(new Date(iso));
}

/** Untuk tanggal kalender "YYYY-MM-DD": { day: "Sen", date: "1 Des" } */
export function formatCalendarDay(ymd: string) {
  const d = new Date(`${ymd}T00:00:00Z`);
  return { day: dayFmt.format(d), date: dateFmt.format(d) };
}

/** "Desember 2026" */
export function formatMonthYear(iso: string) {
  return monthYearFmt.format(new Date(iso));
}

/** "baru saja", "12 menit lalu", "3 jam lalu", "2 hari lalu" */
export function formatRelative(iso: string, now = Date.now()) {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "baru saja";
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  return `${Math.round(hours / 24)} hari lalu`;
}

/** Sapaan sesuai jam WIB. */
export function greeting(now = new Date()) {
  const h = Number(wibHourFmt.format(now));
  if (h < 11) return "Selamat pagi";
  if (h < 15) return "Selamat siang";
  if (h < 18) return "Selamat sore";
  return "Selamat malam";
}
