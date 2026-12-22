// ─── uikit: colours and sizes ────────────────────────────────────────────────
//
// A control asks for a colour by what it is for, never by number. One table
// ties each role to a colour. In the editor a role's number never changes:
// the interface layer gives the roles colours of their own, in the order of
// ROLES, and a theme changes what those colours are (see themes.ts). A game
// would tie the roles to numbers of its own palette with setTheme.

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

/** Change the colour of some roles. */
export function setTheme(colors: Partial<Theme>): void {
    Object.assign(theme, colors);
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

/**
 * Where the font's capital letters sit in a line of text: the rows above
 * them and their height. Text is centred in a control by its capitals. The
 * numbers here are those of the engine's `sm` font, which the editor uses.
 */
export const caps = { top: 1, h: 6 };
