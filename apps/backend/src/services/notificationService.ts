export interface BroadcastSummary {
  schoolId: number;
  queued: boolean;
  provider: "azure-communication-services" | "dry-run";
  recipientCount: number;
}

const optedOutPhones = new Set<string>();
const schoolContactCount = new Map<number, number>();

export function optOutWhatsApp(phone: string): void {
  optedOutPhones.add(phone.trim());
}

export function isOptedOutWhatsApp(phone: string): boolean {
  return optedOutPhones.has(phone.trim());
}

export function dispatchSchoolBroadcast(schoolId: number): BroadcastSummary {
  const acsConfigured = Boolean(process.env.ACS_CONNECTION_STRING);
  const recipientCount = schoolContactCount.get(schoolId) ?? 0;

  return {
    schoolId,
    queued: true,
    provider: acsConfigured ? "azure-communication-services" : "dry-run",
    recipientCount,
  };
}

export function resetNotificationStoreForTest(): void {
  optedOutPhones.clear();
  schoolContactCount.clear();
}
