// ─── uikit: colours and sizes ────────────────────────────────────────────────
//
// A control asks for a colour by what it is for, never by number. One table
// ties each role to a colour. In the editor a role's number never changes:
// the interface layer gives the roles colours of their own, in the order of
// ROLES, and a theme changes what those colours are (see themes.ts). A game
// ties the roles to numbers of its own palette with setTheme.

/** The roles, in the order the editor's interface layer gives them colours. */
export const ROLES = [
    // Surfaces
    'back', // behind everything; fields
    'panel', // panes and pop-ups
    'raised', // buttons, menus, a chosen row
    'over', // what the pointer is over
    'held', // held down; the text chosen in a field
    'bar', // the tab strip and the status bar
    // Lines
    'edge', // between panes
    'edgeStrong', // around a control, a pop-up and a menu
    // Text
    'text', // what you read
    'textDim', // labels, headings, units, hints
    'textOff', // what is disabled
    'onText', // text on "on"
    // States
    'on', // a lit button, a selection
    'focus', // what has the keys; the part of a slider up to its value
    'ok', // play, saved, built; the one bright button of a screen
    'error', // errors, the unsaved dot; a button that deletes
    'warning', // warnings, pause
    // Marks: six colours for things told apart by colour
    'mark1',
    'mark2',
    'mark3',
    'mark4',
    'mark5',
    'mark6',
    // Tips
    'tipBack',
    'tipText',
    // Code
    'codeKeyword',
    'codeString',
    'codeNumber',
    'codeComment',
    // Shade
    'shadow', // under pop-ups; the dimming
] as const;

/** What a colour is for. */
export type Role = (typeof ROLES)[number];

/** The colour of each role: a number to draw with. */
export type Theme = Record<Role, number>;

/** The first number of the editor's interface layer that is not one of its fixed 16. */
export const FIRST_OWN = 17;

/** The colours in use. In the editor a role's number is FIRST_OWN and its place in ROLES. */
export const theme = Object.fromEntries(ROLES.map((role, at) => [role, FIRST_OWN + at])) as Theme;

/** The colours a game must give. */
export type MainRole = 'back' | 'panel' | 'raised' | 'text' | 'textDim' | 'focus';

/** A game's colours: the six main roles, and any others it wants apart from those. */
export type GameTheme = Pick<Theme, MainRole> & Partial<Theme>;

/** The main role that each other one takes its colour from when a game leaves it out. */
const FROM: Record<Exclude<Role, MainRole>, MainRole> = {
    over: 'raised',
    held: 'raised',
    bar: 'panel',
    edge: 'textDim',
    edgeStrong: 'textDim',
    textOff: 'textDim',
    onText: 'back',
    on: 'text',
    ok: 'focus',
    error: 'focus',
    warning: 'focus',
    mark1: 'text',
    mark2: 'text',
    mark3: 'text',
    mark4: 'text',
    mark5: 'text',
    mark6: 'text',
    tipBack: 'raised',
    tipText: 'text',
    codeKeyword: 'text',
    codeString: 'text',
    codeNumber: 'text',
    codeComment: 'text',
    shadow: 'back',
};

/**
 * Draw the controls in a game's own colours, by their numbers in its
 * palette. Six roles must be given; each one left out takes the colour of
 * the one of those it is most like, also when it was given before. Give
 * `error` too when a field can be `invalid` or a button is `danger`: it is
 * the colour of `focus` otherwise.
 */
export function setTheme(colors: GameTheme): void {
    const given: Partial<Theme> = colors;
    for (const role of ROLES) {
        const from = role in FROM ? FROM[role as keyof typeof FROM] : (role as MainRole);
        theme[role] = given[role] ?? colors[from];
    }
}

/**
 * Whether the theme has no colour of its own for what the pointer or the
 * focus is on: it is then shown in another way.
 */
export function plainOver(): boolean {
    return theme.over === theme.raised;
}

/** The colour of a role. */
export function col(role: Role): number {
    return theme[role];
}

/** The sizes the controls are drawn to, in pixels. */
export const size = {
    /** A button, a field, a stepper: how tall. */
    ctrl: 14,
    /** A line of text and the space below it. */
    line: 12,
    /** Between the edge of a button and its text. */
    pad: 5,
    /** Between two controls. */
    gap: 4,
    /** Between two groups of controls. */
    group: 10,
    /** An icon: how wide and how tall. */
    icon: 12,
    /** A tick box: how wide and how tall. */
    box: 9,
    /** A pip of a slider: how wide. */
    pip: 12,
    /** Characters in a line of a tip before it wraps. */
    tipChars: 35,
    /** The title of a pane and of a pop-up: how tall. */
    title: 18,
    /** Between the edge of a pane and what is inside it. */
    inner: 6,
    /** A scroll bar: how wide. */
    bar: 4,
    /** The label of a form row: how wide. */
    label: 84,
    /** Characters in a line of a question before it wraps. */
    askChars: 36,
};

/** The sizes that setSizes takes: all but an icon's, since the kit's own pictures are 12 pixels. */
export type Sizes = Omit<typeof size, 'icon'>;

/** Change some of the sizes, for a larger font or a smaller screen: `setSizes({ ctrl: 20, line: 16 })`. */
export function setSizes(sizes: Partial<Sizes>): void {
    for (const name of Object.keys(size) as (keyof Sizes)[]) size[name] = sizes[name] ?? size[name];
}

/** How tall the title of a pane or a pop-up is: its buttons fit in it, whatever the sizes. */
export function titleH(): number {
    return Math.max(size.title, size.ctrl + 4);
}

/**
 * Where a font's capital letters sit in a line of text: the rows above them
 * and their height. Text is centred in a control by its capitals.
 */
export interface Caps {
    top: number;
    h: number;
}

/** Those of the engine's fonts, by how tall a line is: xs, sm, md, lg and xl, in both families. */
const BUILT_IN = new Map<number, Caps>([
    [6, { top: 0, h: 5 }],
    [9, { top: 1, h: 6 }],
    [13, { top: 2, h: 9 }],
    [15, { top: 2, h: 10 }],
    [20, { top: 3, h: 13 }],
]);

/** Those the game gave for a font of its own, or null. */
let ownCaps: Caps | null = null;

/**
 * Say where the capitals of a font of the game's own sit: `setCaps({ top: 2, h: 7 })`.
 * It holds until setCaps(null), which is for the engine's fonts: the kit knows those.
 */
export function setCaps(own: Caps | null): void {
    ownCaps = own === null ? null : { ...own };
}

/** Where the capitals of the font in use sit. For a font it does not know it is a guess. */
export function caps(): Caps {
    if (ownCaps !== null) return ownCaps;
    const line = gfx.textHeight('0');
    return (
        BUILT_IN.get(line) ?? {
            top: Math.round(line * 0.12),
            h: Math.max(1, Math.round(line * 0.66)),
        }
    );
}
