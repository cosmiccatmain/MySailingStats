// What a signed-in account carries between browsers: the plan and credits,
// the saved sailor and the preferred search level.

export const SYNCED_KEYS = { wallet: "mss:wallet", profile: "mss:profile", search: "mss:search" } as const;
export type SyncedKey = keyof typeof SYNCED_KEYS;

export type AppState = Partial<Record<SyncedKey, unknown>> & { savedAt?: string };

/**
 * Combine the account's saved state with this browser's. The account wins
 * key by key; anything the account doesn't have yet is kept from this browser,
 * so the first sign-in never loses what was set up before.
 */
export function mergeAppState(local: AppState, server: AppState | null | undefined): AppState {
  if (!server || !Object.keys(server).some((k) => k in SYNCED_KEYS)) {
    const out: AppState = {};
    for (const k of Object.keys(SYNCED_KEYS) as SyncedKey[]) if (local[k] !== undefined) out[k] = local[k];
    return out;
  }
  const out: AppState = {};
  for (const k of Object.keys(SYNCED_KEYS) as SyncedKey[]) {
    const v = server[k] ?? local[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}
