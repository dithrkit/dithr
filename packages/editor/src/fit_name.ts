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
