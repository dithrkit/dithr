// What the player types. The letters come from the system as text, so they are right in any keyboard
// layout. A key that is held repeats its letter, which would count as a mistake, so a letter that comes
// again counts only when a key went down for it.

/** All keys that type something. */
const KEYS = [
    ...[key.A, key.B, key.C, key.D, key.E, key.F, key.G, key.H, key.I, key.J, key.K, key.L, key.M],
    ...[key.N, key.O, key.P, key.Q, key.R, key.S, key.T, key.U, key.V, key.W, key.X, key.Y, key.Z],
    ...[key.NUM0, key.NUM1, key.NUM2, key.NUM3, key.NUM4],
    ...[key.NUM5, key.NUM6, key.NUM7, key.NUM8, key.NUM9],
    ...[key.SPACE, key.MINUS, key.EQUALS, key.LBRACKET, key.RBRACKET, key.BACKSLASH],
    ...[key.SEMICOLON, key.APOSTROPHE, key.GRAVE, key.COMMA, key.PERIOD, key.SLASH],
];

let waiting: string[] = [];
let last = '';

export function initTyping(): void {
    sys.textInput(true);
    evt.on('text:input', (text: unknown) => {
        if (typeof text === 'string') waiting.push(...text);
    });
}

/** The characters typed since the last frame. Call it once a frame, from _update. */
export function readTyped(): string[] {
    const typed: string[] = [];
    let repeats = waiting.length - KEYS.filter((code) => key.btnp(code)).length;
    for (const char of waiting) {
        if (repeats > 0 && char === last) {
            repeats--;
            continue;
        }
        last = char;
        typed.push(char);
    }
    waiting = [];
    // A shortcut types nothing. Ctrl and Alt together are AltGr.
    const ctrl = (key.btn(key.LCTRL) || key.btn(key.RCTRL)) && !key.btn(key.RALT);
    return ctrl || key.btn(key.LGUI) || key.btn(key.RGUI) ? [] : typed;
}
