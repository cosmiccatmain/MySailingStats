// What a signed-in account carries between browsers: the plan and credits,
// the saved sailor, and the recruiting program and board.

export const SYNCED_KEYS = { wallet: "mss:wallet", recruit: "mss:recruit", profile: "mss:profile" } as const;
export type SyncedKey = keyof typeof SYNCED_KEYS;

type Board = Record<string, { added?: string } & Record<string, unknown>>;
type Recruit = { program?: unknown; board?: Board };
export type AppState = Partial<Record<SyncedKey, unknown>> & { savedAt?: string };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Combine the account's saved state with this browser's. The account wins for
 * the plan and saved sailor; recruiting boards are merged so a board built
 * before signing in is never lost.
 */
export function mergeAppState(local: AppState, server: AppState | null | undefined): AppState {
  if (!server || !Object.keys(server).some((k) => k in SYNCED_KEYS)) return { ...local };
  const out: AppState = {};
  for (const k of Object.keys(SYNCED_KEYS) as SyncedKey[]) {
    if (k === "recruit") continue;
    const v = server[k] ?? local[k];
    if (v !== undefined) out[k] = v;
  }
  const s = (isObj(server.recruit) ? server.recruit : {}) as Recruit;
  const l = (isObj(local.recruit) ? local.recruit : {}) as Recruit;
  if (Object.keys(s).length || Object.keys(l).length) {
    out.recruit = { program: s.program ?? l.program ?? null, board: { ...(l.board ?? {}), ...(s.board ?? {}) } };
  }
  return out;
}
