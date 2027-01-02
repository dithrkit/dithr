// ─── Names that fit ──────────────────────────────────────────────────────────

/**
 * A name cut to what fits in `most` bytes of UTF-8, as the engine keeps it,
 * between two characters.
 */
export function fitName(text: string, most: number): string {
    let used = 0;
    let out = '';
    for (const ch of text) {
        const code = ch.codePointAt(0) ?? 0;
        used += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
        if (used > most) break;
        out += ch;
    }
    return out;
}

/** The most digits of a number at the end of a name that is counted on from. */
const ENDS_IN_NUMBER = /^(.*)_(\d{1,6})$/s;

/**
 * A name like another that is not taken: with a number after it, from `first` on, or from the one
 * after its own if it has one. It fits in `most` bytes.
 */
export function numberedName(
    name: string,
    taken: readonly string[],
    most: number,
    first: number,
): string {
    const ends = ENDS_IN_NUMBER.exec(name);
    const base = fitName(ends ? ends[1] : name, most - 8);
    const has = new Set(taken);
    let count = ends ? Number(ends[2]) + 1 : first;
    while (has.has(`${base}_${count}`)) count++;
    return `${base}_${count}`;
}
