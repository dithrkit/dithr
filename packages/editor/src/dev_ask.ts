// ─── Work asked of dithrkit dev ──────────────────────────────────────────────
//
// Some work is Node's and not the editor's: an export builds the code again
// and packs it with a player. The editor asks `dithrkit dev` for it, which
// started the editor and reads what it writes: a request is one line of JSON
// (dev.request), and so is its answer (dev.replies), which names the request by
// its id. `dithrkit dev` says first what it can be asked for; an editor
// started without it hears nothing, and can ask for nothing. src/dev_msg.h in
// the engine has the lines, and lib/dev-requests.js in the SDK answers them.

/** An answer: `ok` says whether the work was done, and the rest is the work's own. */
export interface DevReply {
    id?: unknown;
    ok?: unknown;
    hello?: unknown;
    [key: string]: unknown;
}

/** What dithrkit dev said it can be asked for. */
let abilities: string[] = [];
/** The id of the next request: an answer names its request by it. */
let nextId = 1;
/** Who waits for the answer to each request sent. */
const waiting = new Map<number, (reply: DevReply) => void>();

/** Whether dithrkit dev is there and does this kind of work. */
export function canAsk(what: string): boolean {
    return abilities.includes(what);
}

/**
 * Ask dithrkit dev for work: `done` gets its answer, in a later frame. Gives
 * the request's id, or 0, with nothing asked, when dithrkit dev is not there
 * or does no such work.
 */
export function ask(
    what: string,
    more: Record<string, unknown>,
    done: (reply: DevReply) => void,
): number {
    if (!canAsk(what)) return 0;
    const id = nextId++;

    if (!dev.request(JSON.stringify({ id, do: what, ...more }))) return 0;
    waiting.set(id, done);
    return id;
}

/** Stop waiting for a request's answer: one that comes later is dropped. */
export function forgetAsked(id: number): void {
    waiting.delete(id);
}

/** Take dithrkit dev's answers, and hand each to who asked; call every frame. */
export function takeReplies(): void {
    if (typeof dev === 'undefined') return;
    for (const line of dev.replies()) {
        let reply: DevReply | null | undefined;

        try {
            reply = (JSON.parse(line) as { reply?: DevReply | null }).reply;
        } catch {
            continue;
        }
        if (typeof reply !== 'object' || reply === null) continue;
        if (Array.isArray(reply.hello)) {
            abilities = reply.hello.filter((name): name is string => typeof name === 'string');
            continue;
        }
        const done = typeof reply.id === 'number' ? waiting.get(reply.id) : undefined;

        if (done) {
            waiting.delete(reply.id as number);
            done(reply);
        }
    }
}
