// ─── What is wrong in a cart's maps and music ────────────────────────────────
//
// The rules PROBLEMS checks the assets by: a tile of a map that is not on the
// sprite sheet, an object drawn with such a tile, a pattern that plays a sound
// with no notes. None of them stops the game: each is something that is there
// and is not seen or heard. This file is the arithmetic and the wording;
// asset_checks.ts reads the maps and the music, and makes the rows.

/** The cells of a layer whose tile is not on the sheet: the first, row by row, and how many. */
export interface OffSheet {
    /** The tile of the first one, as the map holds it: a sprite's number plus one. */
    tile: number;
    x: number;
    y: number;
    cells: number;
}

/** What the row of such a layer says. `name` is the layer's. */
export function offSheetText(off: OffSheet, name: string): string {
    const first = `Tile ${off.tile - 1} on layer ${name} is not on the sprite sheet`;
    const more = off.cells - 1;

    if (more === 0) return first;
    return `${first}, nor ${more === 1 ? 'is 1 more cell' : `are ${more} more cells`} of the layer`;
}

/** Whether an object is drawn with a tile that is not on the sheet. 0 is no tile. */
export function gidOffSheet(gid: number, count: number): boolean {
    return gid > count || gid < 0;
}

/** A channel of a pattern that plays a sound with no notes. */
export interface SilentPlay {
    pattern: number;
    channel: number;
    sound: number;
}

/** The channels of the patterns that play a sound with no notes. */
export function silentPlays(
    patterns: readonly { ch: readonly number[] }[],
    hasNotes: (sound: number) => boolean,
): SilentPlay[] {
    const found: SilentPlay[] = [];
    // A sound many patterns play is asked about once
    const heard = new Map<number, boolean>();

    patterns.forEach((pattern, at) => {
        pattern.ch.forEach((sound, channel) => {
            if (sound < 0) return;
            let has = heard.get(sound);
            if (has === undefined) {
                has = hasNotes(sound);
                heard.set(sound, has);
            }
            if (!has) found.push({ pattern: at, channel, sound });
        });
    });
    return found;
}

/** What a problem says and where it is: a place on a tab that a press goes to, or a line of a file. */
interface Row {
    text: string;
    kind?: string;
    place?: string;
    go?: () => boolean;
    file?: string;
    line?: number;
    col?: number;
}

/**
 * The problems found now, with those that were found before as the messages
 * they were: the one last gone to is known by being the same message. A
 * message of before is one of now once, so two that read the same stay two.
 * Null when they are the ones found before, in their order.
 */
export function carryOver<T extends Row>(was: readonly T[], now: readonly T[]): T[] | null {
    const keyOf = (msg: T) =>
        `${msg.kind ?? ''}/${msg.place ?? `${msg.file}:${msg.line}:${msg.col}`}/${msg.text}`;
    const old = new Map<string, T[]>();

    for (const msg of was) {
        const alike = old.get(keyOf(msg));
        if (alike) alike.push(msg);
        else old.set(keyOf(msg), [msg]);
    }
    const list = now.map((msg) => {
        const same = old.get(keyOf(msg))?.shift();
        if (!same) return msg;
        // Where it leads may be another place by now: an object's number in its layer
        if (msg.go) same.go = msg.go;
        return same;
    });
    return list.length === was.length && list.every((msg, at) => msg === was[at]) ? null : list;
}
