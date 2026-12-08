// ─── Live edits ──────────────────────────────────────────────────────────────
//
// While the game plays, every asset edit is pushed into it: the host copies
// the editor's asset into the game before the game's next frame.

/** Push an edited asset into the game, if one is playing. */
export function pushAsset(kind: DevAsset): void {
    // Outside the dev runtime (the editor's logic tests) there is no game
    if (typeof dev !== 'undefined' && dev.playing()) dev.push(kind);
}
