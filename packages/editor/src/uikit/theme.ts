// ─── uikit: colours and sizes ────────────────────────────────────────────────
//
// A control asks for a colour by what it is for, never by number. One table
// ties each role to a colour. Its numbers here are the editor's interface
// colours; a game would set its own with setTheme.

/** The colour of each role. */
export interface Theme {
    /** What lies behind every pane. */
    back: number;
    /** A pane. */
    panel: number;
    /** The bar along the top of a screen and the one along its foot. */
    bar: number;
    /** A button, a tab, anything that stands on a pane. */
    raised: number;
    /** The thin edge of a field and of a tick box. */
    edge: number;
    /** A button under the pointer. */
    hover: number;
    /** A button held down. */
    held: number;
    /** Text. */
    text: number;
    /** A label beside a control, a unit, a hint. */
    textDim: number;
    /** A heading over a group of controls. */
    heading: number;
    /** The text of a control that is disabled. */
    textOff: number;
    /** A button that is on: the tool chosen, a switch set. */
    on: number;
    /** The text of a button that is on. */
    onText: number;
    /** The one bright button of a screen. */
    accent: number;
    /** That button under the pointer. */
    accentHover: number;
    /** Its text. */
    accentText: number;
    /** A button that stops or deletes: its text, and its fill under the pointer. */
    danger: number;
    /** The edge of the control that has the keys. */
    focus: number;
    /** The part of a slider up to its value. */
    value: number;
    /** A share that is good: the lit pips of a slider. */
    good: number;
    /** A message that something is wrong. */
    error: number;
    /** A message that something may be wrong. */
    warning: number;
    /** The text chosen in a field. */
    select: number;
    /** The edge of a pop-up and of a menu. */
    popEdge: number;
    /** A tip. */
    tipBack: number;
    /** The first line of a tip. */
    tipText: number;
    /** The other lines of a tip. */
    tipDim: number;
}

/** The colours in use. Change them with setTheme. */
export const theme: Theme = {
    back: 1, // black
    panel: 2, // #111111
    bar: 5, // dark blue
    raised: 3, // #222222
    edge: 4, // #333333
    hover: 4, // #333333
    held: 8, // dark grey
    text: 10, // white
    textDim: 9, // light grey
    heading: 9, // light grey
    textOff: 8, // dark grey
    on: 6, // dark purple
    onText: 10, // white
    accent: 14, // green
    accentHover: 7, // dark green
    accentText: 1, // black
    danger: 11, // red
    focus: 12, // orange
    value: 12, // orange
    good: 14, // green
    error: 11, // red
    warning: 13, // yellow
    select: 8, // dark grey
    popEdge: 8, // dark grey
    tipBack: 10, // white
    tipText: 1, // black
    tipDim: 4, // #333333
};

/** Change the colour of some roles. */
export function setTheme(colors: Partial<Theme>): void {
    Object.assign(theme, colors);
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
 * numbers here are those of the engine's `sm` font; setCaps gives another's.
 */
export const caps = { top: 1, h: 6 };

/** Tell the kit where the capitals of the font in use sit. */
export function setCaps(top: number, h: number): void {
    caps.top = top;
    caps.h = h;
}
