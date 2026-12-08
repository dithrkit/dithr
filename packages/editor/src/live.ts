// ─── Live edits ──────────────────────────────────────────────────────────────
//
// While the game plays, every asset edit is pushed into it: the host copies
// the editor's asset into the game before the game's next frame. The time of
// each asset's last edit is kept for autosave (save.ts).

const lastEdit: Partial<Record<DevAsset, number>> = {};

/** Push an edited asset into the game, if one is playing. */
export function pushAsset(kind: DevAsset): void {
    lastEdit[kind] = sys.time();
    // Outside the dev runtime (the editor's logic tests) there is no game
    if (typeof dev !== 'undefined' && dev.playing()) dev.push(kind);
}

/** When an asset was last pushed (sys.time()), or 0 if never. */
export function lastEditOf(kind: DevAsset): number {
    return lastEdit[kind] ?? 0;
}
