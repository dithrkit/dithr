// ─── The light of the game ───────────────────────────────────────────────────
//
// What colors light has is in the game's code (gfx.shades, gfx.makeShades), not
// in a scene's file. So the 3D tab takes it from the game while that plays, and
// keeps it once the game has stopped. Until then it shows light in white.

/** How often the game is asked, in frames: it may set its light late, or anew. */
const EVERY = 20;

interface Taken extends DevShades {
    /** How many times it was taken: another number when it may be another. */
    taken: number;
    /** The palette it is for: its table has the numbers of colors. */
    colors: string;
}

let now: Taken | null = null;

/** What is known of the run that goes on: null while no game plays, or whether it has had light. */
let run: { lit: boolean } | null = null;

/** Whether two tables are the same: a game keeps its own when the palette is changed under it. */
function sameTable(one: Uint8Array, two: Uint8Array): boolean {
    return one.length === two.length && one.every((color, at) => color === two[at]);
}

/** Take the light of the game, if one plays: call once a frame, on every tab. */
export function watchShades(): void {
    if (!dev.playing()) {
        // A game that had no light in all its run has none
        if (run && !run.lit) now = null;
        run = null;
        return;
    }
    run ??= { lit: false };
    if (sys.frame() % EVERY !== 0) return;
    const shades = dev.gameShades();
    if (!shades) return;
    // The one it has had is for the palette it was made for, not for what that is now
    if (run.lit && now && sameTable(now.table, shades.table)) return;
    run.lit = true;
    now = { ...shades, taken: (now?.taken ?? 0) + 1, colors: dev.palette().join() };
}

/** The light that the game had last; null before it has run, or when the palette is another since. */
export function gameShades(colors: readonly number[]): Taken | null {
    return now && now.colors === colors.join() ? now : null;
}
