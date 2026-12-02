import {
  type Favorite,
  fixtures,
  type Profile,
  type UpdateProfileBody,
} from "@atmoguard/shared";

const MAX_FAVORITES = 10;

const profilesByUser = new Map<string, Profile>();
const favoritesByUser = new Map<string, number[]>();
let nextFavId = 1;

function getOrCreateProfile(authUserId: string, email?: string): Profile {
  let profile = profilesByUser.get(authUserId);
  if (!profile) {
    profile = {
      ...fixtures.fixtureProfile,
      email: email ?? fixtures.fixtureProfile.email,
      createdAt: new Date().toISOString(),
    };
    profilesByUser.set(authUserId, profile);
  }
  return profile;
}

export function getProfile(authUserId: string, email?: string): Profile {
  return getOrCreateProfile(authUserId, email);
}

export function updateProfile(
  authUserId: string,
  patch: UpdateProfileBody,
  email?: string,
): Profile {
  const current = getOrCreateProfile(authUserId, email);
  const updated: Profile = {
    ...current,
    ...(patch.conditions !== undefined ? { conditions: patch.conditions } : {}),
    ...(patch.threshold !== undefined ? { threshold: patch.threshold } : {}),
    ...(patch.onboarded !== undefined ? { onboarded: patch.onboarded } : {}),
    prefs: {
      ...current.prefs,
      ...(patch.prefs ?? {}),
    },
  };
  profilesByUser.set(authUserId, updated);
  return updated;
}

export function getFavorites(authUserId: string): Favorite[] {
  const ids = favoritesByUser.get(authUserId) ?? [];
  return ids
    .map((locationId, idx): Favorite | null => {
      const location = fixtures.fixtureLocations.find(
        (loc) => loc.id === locationId,
      );
      if (!location) return null;
      return {
        id: idx + 1,
        location,
        current: {
          aqi: fixtures.fixtureCurrentAqi.reading.aqi,
          category: fixtures.fixtureCurrentAqi.reading.category,
          observedAt: fixtures.fixtureCurrentAqi.reading.observedAt,
          stale: fixtures.fixtureCurrentAqi.reading.stale,
        },
      };
    })
    .filter((item): item is Favorite => item !== null);
}

export type AddFavoriteResult =
  | { ok: true; favorite: Favorite }
  | {
      ok: false;
      status: 404 | 409 | 400;
      code: "NOT_FOUND" | "CONFLICT" | "BAD_REQUEST";
      message: string;
    };

export function addFavorite(
  authUserId: string,
  locationId: number,
): AddFavoriteResult {
  const location = fixtures.fixtureLocations.find(
    (loc) => loc.id === locationId,
  );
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
      code: "BAD_REQUEST",
      message: `Maksimal ${MAX_FAVORITES} lokasi favorit`,
    };
  }

  favoritesByUser.set(authUserId, [...ids, locationId]);
  return {
    ok: true,
    favorite: {
      id: nextFavId++,
      location,
      current: {
        aqi: fixtures.fixtureCurrentAqi.reading.aqi,
        category: fixtures.fixtureCurrentAqi.reading.category,
        observedAt: fixtures.fixtureCurrentAqi.reading.observedAt,
        stale: fixtures.fixtureCurrentAqi.reading.stale,
      },
    },
  };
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

export function deleteUserMeData(authUserId: string): void {
  profilesByUser.delete(authUserId);
  favoritesByUser.delete(authUserId);
}

export function deleteUserMe(authUserId: string): boolean {
  const hadProfile = profilesByUser.delete(authUserId);
  const hadFavorites = favoritesByUser.delete(authUserId);
  return hadProfile || hadFavorites;
}

export function resetMeStoreForTest(): void {
  profilesByUser.clear();
  favoritesByUser.clear();
  nextFavId = 1;
}
