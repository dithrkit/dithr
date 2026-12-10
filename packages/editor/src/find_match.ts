// ─── Finding the next match ──────────────────────────────────────────────────
//
// The search itself, with no editor state, so that tests can run the real code.

/** A match: where it starts, and whether the search went past the end (or start) of the text to find it. */
export interface Match {
    y: number;
    x: number;
    wrapped: boolean;
}

/**
 * The match of `text` after (dir 1) or before (dir -1) the cursor at (cx, cy),
 * or after or before the selection when `anchor` is set. The search wraps
 * round the whole text and ends on the cursor's own line, so a match on that
 * line on the other side of the cursor is found. Null if there is none.
 */
export function findMatch(
    buf: string[],
    text: string,
    cy: number,
    cx: number,
    anchor: { x: number; y: number } | null,
    dir: number,
): Match | null {
    if (!text || buf.length === 0) return null;
    // The search leaves from the end of the selection going forward, its start going back
    let from = cx;
    if (anchor && anchor.y === cy) from = dir > 0 ? Math.max(anchor.x, cx) : Math.min(anchor.x, cx);

    const total = buf.length;
    for (let i = 0; i <= total; i++) {
        const y = (((cy + i * dir) % total) + total) % total;
        const line = buf[y];
        let x: number;
        if (i === 0) {
            // The part of the cursor's line ahead of it
            x = dir > 0 ? line.indexOf(text, from) : line.lastIndexOf(text, from - text.length);
            if (dir < 0 && from - text.length < 0) x = -1;
        } else if (i === total) {
            // Back on the cursor's line, the part the first look skipped
            x = dir > 0 ? line.indexOf(text) : line.lastIndexOf(text);
        } else {
            x = dir > 0 ? line.indexOf(text) : line.lastIndexOf(text);
        }
        if (x < 0) continue;
        const wrapped = i === total || (dir > 0 ? y < cy : y > cy);
        return { y, x, wrapped };
    }
    return null;
}
