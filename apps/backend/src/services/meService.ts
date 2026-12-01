import {
  type Favorite,
  fixtures,
  type Location,
  type Profile,
  type UpdateProfile,
} from "@atmoguard/shared";

const MAX_FAVORITES = 10;

const KNOWN_LOCATIONS: Location[] = [
  fixtures.fixtureLocationYogyakarta,
  fixtures.fixtureLocationPalangkaraya,
];

const profilesByUser = new Map<string, Profile>();
const favoritesByUser = new Map<string, number[]>();

function getOrCreateProfile(authUserId: string): Profile {
  let profile = profilesByUser.get(authUserId);
  if (!profile) {
    profile = {
      displayName: null,
      conditions: ["umum"],
      alertThreshold: 100,
      notificationsEnabled: true,
    };
    profilesByUser.set(authUserId, profile);
  }
  return profile;
}

export function getProfile(authUserId: string): Profile {
  return getOrCreateProfile(authUserId);
}

export function updateProfile(
  authUserId: string,
  patch: UpdateProfile,
): Profile {
  const current = getOrCreateProfile(authUserId);
  const updated: Profile = {
    ...current,
    ...patch,
  };
  profilesByUser.set(authUserId, updated);
  return updated;
}

export function getFavorites(authUserId: string): Favorite[] {
  const ids = favoritesByUser.get(authUserId) ?? [];
  return ids
    .map((locationId) => {
      const location = KNOWN_LOCATIONS.find((loc) => loc.id === locationId);
      return location ? { locationId, location } : null;
    })
    .filter((item): item is Favorite => item !== null);
}

export type AddFavoriteResult =
  | { ok: true; favorite: Favorite }
  | { ok: false; status: 404 | 409 | 400; code: string; message: string };

export function addFavorite(
  authUserId: string,
  locationId: number,
): AddFavoriteResult {
  const location = KNOWN_LOCATIONS.find((loc) => loc.id === locationId);
  if (!location) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Lokasi tidak ditemukan",
    };
  }

  const ids = favoritesByUser.get(authUserId) ?? [];
  if (ids.includes(locationId)) {
    return {
      ok: false,
      status: 409,
      code: "CONFLICT",
      message: "Lokasi sudah ada di daftar favorit",
    };
  }

  if (ids.length >= MAX_FAVORITES) {
    return {
      ok: false,
      status: 400,
      code: "LIMIT_EXCEEDED",
      message: `Maksimal ${MAX_FAVORITES} lokasi favorit`,
    };
  }

  favoritesByUser.set(authUserId, [...ids, locationId]);
  return { ok: true, favorite: { locationId, location } };
}

export function removeFavorite(authUserId: string, locationId: number): boolean {
  const ids = favoritesByUser.get(authUserId) ?? [];
  if (!ids.includes(locationId)) return false;
  favoritesByUser.set(
    authUserId,
    ids.filter((id) => id !== locationId),
  );
  return true;
}

export function resetMeStoreForTest(): void {
  profilesByUser.clear();
  favoritesByUser.clear();
}
