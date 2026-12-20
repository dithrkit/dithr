// ─── Commands from the top bar ───────────────────────────────────────────────
//
// The buttons of the top bar ask for what a key asks for elsewhere: undo and
// redo in the tab shown, and Save All. SAVE, over the code, asks to save the
// file shown. A button is pressed while the bar is drawn; the tab takes the
// command in its next update, where its key is handled, so that the two do
// the same.

export type Command = 'undo' | 'redo' | 'save' | 'saveAll';

let pending: Command | null = null;

/** Ask for a command: the next update takes it. */
export function askCommand(cmd: Command): void {
    pending = cmd;
}

/** Was this command asked for? It is taken: asked once, done once. */
export function command(cmd: Command): boolean {
    if (pending !== cmd) return false;
    pending = null;
    return true;
}

/** Drop a command that no update took: a prompt had the keys. */
export function clearCommand(): void {
    pending = null;
}
