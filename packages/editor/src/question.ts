// ─── Questions that take the keyboard ────────────────────────────────────────
//
// A question (a file changed on disk, a sheet's new colours, a file closed with
// unsaved edits) is answered with a key. A key already held when the question
// opens is not an answer: it may be part of what the person was typing.

const armed = new Set<string>();

/**
 * Whether question `id` may take an answer now: not while one of `keys` that
 * was held when it opened is still held. Ask every frame the question is open.
 */
export function ready(id: string, keys: number[]): boolean {
    if (armed.has(id)) return true;
    if (keys.some((k) => key.btn(k))) return false;
    armed.add(id);
    return true;
}

/** The question is closed: the next one waits for its keys to be let go. */
export function disarm(id: string): void {
    armed.delete(id);
}
