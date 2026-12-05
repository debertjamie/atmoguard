import {
  type AddFamilyMemberBody,
  type CitizenReport,
  type CleanAirPlace,
  type CreateCitizenReportBody,
  type FamilyMember,
  type ReportUploadUrlResponse,
} from "@atmoguard/shared";
import { haversineKm } from "../db/aqiRepo";

const reports: CitizenReport[] = [];
const familyByUser = new Map<string, FamilyMember[]>();
let nextReportId = 1;
let nextFamilyId = 1;

const SEEDED_SHELTERS: Array<Omit<CleanAirPlace, "distanceKm">> = [
  {
    id: 1,
    name: "Perpustakaan Daerah Palangkaraya",
    type: "library",
    lat: -2.2089,
    lon: 113.9165,
    hours: "08:00-16:00 WIB",
    activeDuringHaze: true,
  },
  {
    id: 2,
    name: "Puskesmas Pahandut",
    type: "clinic",
    lat: -2.2121,
    lon: 113.9212,
    hours: "24 Jam",
    activeDuringHaze: true,
  },
];

export function createReportUploadUrl(userId: string): ReportUploadUrlResponse {
  const blobPath = `reports/${userId}/${Date.now()}.jpg`;
  return {
    uploadUrl: `https://atmoguard.blob.core.windows.net/${blobPath}?sas=pending`,
    blobPath,
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  };
}

export function createCitizenReport(
  input: CreateCitizenReportBody,
): CitizenReport {
  const report: CitizenReport = {
    id: nextReportId++,
    lat: input.lat,
    lon: input.lon,
    reportedAt: new Date().toISOString(),
    photoBlob: input.photoBlob,
    smell: input.smell ?? null,
    visibility: input.visibility ?? null,
    aiHazeScore: null,
    status: "needs_review",
  };
  reports.push(report);
  return report;
}

export function listVerifiedReports(): CitizenReport[] {
  return reports.filter((r) => r.status === "verified");
}

export function listFamilyMembers(userId: string): FamilyMember[] {
  return familyByUser.get(userId) ?? [];
}

export function addFamilyMember(
  userId: string,
  input: AddFamilyMemberBody,
): FamilyMember {
  const member: FamilyMember = {
    id: nextFamilyId++,
    memberName: input.memberName,
    locationId: input.locationId,
    sensitivity: input.sensitivity,
    threshold: input.threshold,
  };
  const current = familyByUser.get(userId) ?? [];
  familyByUser.set(userId, [...current, member]);
  return member;
}

export function removeFamilyMember(userId: string, id: number): boolean {
  const current = familyByUser.get(userId) ?? [];
  const next = current.filter((m) => m.id !== id);
  if (next.length === current.length) return false;
  familyByUser.set(userId, next);
  return true;
}

export function listNearbyShelters(lat: number, lon: number): CleanAirPlace[] {
  return SEEDED_SHELTERS.map((s) => ({
    ...s,
    distanceKm: haversineKm(lat, lon, s.lat, s.lon),
  })).sort((a, b) => a.distanceKm - b.distanceKm);
}

export function resetSprint6StoreForTest(): void {
  reports.length = 0;
  familyByUser.clear();
  nextReportId = 1;
  nextFamilyId = 1;
}
