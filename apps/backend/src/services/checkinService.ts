import {
  type CheckinRecord,
  type CreateCheckin,
  type PersonalThresholdResponse,
} from "@atmoguard/shared";

const checkinsByUser = new Map<string, CheckinRecord[]>();
const idempotencyIndex = new Map<string, CheckinRecord>();
let nextId = 1;

export function createCheckin(
  authUserId: string,
  input: CreateCheckin,
): { record: CheckinRecord; created: boolean } {
  if (input.idempotencyKey) {
    const cacheKey = `${authUserId}:${input.idempotencyKey}`;
    const existing = idempotencyIndex.get(cacheKey);
    if (existing) {
      return { record: existing, created: false };
    }
  }

  const record: CheckinRecord = {
    id: nextId++,
    locationId: input.locationId,
    checkedAt: new Date().toISOString(),
    symptoms: input.symptoms,
    inhalerUsed: input.inhalerUsed,
    exposurePm2524h: 21.0,
  };

  const list = checkinsByUser.get(authUserId) ?? [];
  checkinsByUser.set(authUserId, [...list, record]);

  if (input.idempotencyKey) {
    idempotencyIndex.set(`${authUserId}:${input.idempotencyKey}`, record);
  }

  return { record, created: true };
}

export function getPersonalThreshold(
  authUserId: string,
): PersonalThresholdResponse {
  const list = checkinsByUser.get(authUserId) ?? [];
  const nSamples = list.length;
  const isPersonalized = nSamples >= 14;

  return {
    pm25Threshold: isPersonalized ? 28.0 : 35.4,
    nSamples,
    isPersonalized,
    updatedAt: new Date().toISOString(),
  };
}

export function getCheckinsByUser(authUserId: string): CheckinRecord[] {
  return checkinsByUser.get(authUserId) ?? [];
}

export function deleteCheckinsByUser(authUserId: string): void {
  checkinsByUser.delete(authUserId);
  for (const key of idempotencyIndex.keys()) {
    if (key.startsWith(`${authUserId}:`)) {
      idempotencyIndex.delete(key);
    }
  }
}

export function getUserCheckins(authUserId: string): CheckinRecord[] {
  return checkinsByUser.get(authUserId) ?? [];
}

export function deleteUserCheckins(authUserId: string): void {
  checkinsByUser.delete(authUserId);
}

export function resetCheckinStoreForTest(): void {
  checkinsByUser.clear();
  idempotencyIndex.clear();
  nextId = 1;
}
