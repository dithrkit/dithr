// ─── Live edits ──────────────────────────────────────────────────────────────
//
// While the game plays, every asset edit is pushed into it: the host copies
// the editor's asset into the game before the game's next frame. The time of
// each asset's last edit is kept for autosave (save.ts), and how many there
// were, for what is made from an asset and made again when it changes
// (asset_checks.ts).

const lastEdit: Partial<Record<DevAsset, number>> = {};
const edits: Partial<Record<DevAsset, number>> = {};

/** Push an edited asset into the game, if one is playing. */
export function pushAsset(kind: DevAsset): void {
    lastEdit[kind] = sys.time();
    edits[kind] = (edits[kind] ?? 0) + 1;
    // Outside the dev runtime (the editor's logic tests) there is no game
    if (typeof dev !== 'undefined' && dev.playing()) dev.push(kind);
}

/** When an asset was last pushed (sys.time()), or 0 if never. */
export function lastEditOf(kind: DevAsset): number {
    return lastEdit[kind] ?? 0;
}

/** How many times an asset was pushed: another number when it may be another asset. */
export function editsOf(kind: DevAsset): number {
    return edits[kind] ?? 0;
}
