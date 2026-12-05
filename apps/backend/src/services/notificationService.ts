import { createHmac } from "node:crypto";
import { getPgPool, isPgConfigured } from "../config/pg";
import { encryptPii } from "../utils/crypto";

export interface BroadcastSummary {
  schoolId: number;
  queued: boolean;
  provider: "azure-communication-services" | "dry-run";
  recipientCount: number;
}

const optedOutPhones = new Set<string>();
const schoolContacts = new Map<number, Set<string>>();

/**
 * Normalizes Indonesian phone numbers to E.164 format (+62...).
 */
export function normalizeIndoPhone(raw: string): string {
  const digits = raw.replace(/[\s()-]/g, "").replace(/^\+/, "");
  if (digits.startsWith("0")) {
    return `+62${digits.slice(1)}`;
  }
  if (digits.startsWith("62")) {
    return `+${digits}`;
  }
  return `+${digits}`;
}

function hashPhoneForLookup(normalizedPhone: string): string {
  const secret = process.env.WA_ENCRYPTION_KEY || "atmoguard-dev-hash";
  return createHmac("sha256", secret).update(normalizedPhone).digest("hex");
}

export function registerSchoolContact(schoolId: number, phone: string): void {
  const normalized = normalizeIndoPhone(phone);
  const existing = schoolContacts.get(schoolId) ?? new Set<string>();
  existing.add(normalized);
  schoolContacts.set(schoolId, existing);
}

export async function optOutWhatsApp(phone: string): Promise<void> {
  const normalized = normalizeIndoPhone(phone);
  optedOutPhones.add(normalized);

  if (isPgConfigured() && process.env.WA_ENCRYPTION_KEY) {
    try {
      const encrypted = encryptPii(normalized);
      const phoneHash = hashPhoneForLookup(normalized);
      await getPgPool().query(
        `UPDATE broadcast_contacts
         SET opted_out_at = NOW(), wa_number = $1
         WHERE phone_hash = $2`,
        [encrypted, phoneHash],
      );
    } catch (err) {
      console.warn("[whatsapp] opt-out DB update skipped:", (err as Error).message);
    }
  }
}

export function isOptedOutWhatsApp(phone: string): boolean {
  return optedOutPhones.has(normalizeIndoPhone(phone));
}

export function dispatchSchoolBroadcast(schoolId: number): BroadcastSummary {
  const acsConfigured = Boolean(process.env.ACS_CONNECTION_STRING);
  const contacts = schoolContacts.get(schoolId) ?? new Set<string>();
  const activeRecipients = Array.from(contacts).filter(
    (phone) => !isOptedOutWhatsApp(phone),
  );

  return {
    schoolId,
    queued: true,
    provider: acsConfigured ? "azure-communication-services" : "dry-run",
    recipientCount: activeRecipients.length,
  };
}

export function resetNotificationStoreForTest(): void {
  optedOutPhones.clear();
  schoolContacts.clear();
}
