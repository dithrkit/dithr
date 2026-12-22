// ─── Themes ──────────────────────────────────────────────────────────────────
//
// A theme says what colour each role of the kit is. The editor gives the
// interface layer the roles' colours, in the order of ROLES, as the first of
// the colours after its fixed 16 (dev.uiColors); the colour picker's colours
// follow them. A role's number never changes, so a theme changes the whole
// editor without anything being drawn differently.

import { FIRST_OWN, ROLES, Role } from './uikit/index.js';

/** A theme: the colour of each role, as 0xrrggbb. */
export type ThemeColours = Record<Role, number>;

/** The editor's own theme: the wireframes' colours. */
export const DARK: ThemeColours = {
    back: 0x0b0d12,
    panel: 0x12151c,
    raised: 0x1f2430,
    over: 0x2a3142,
    held: 0x3d4660,
    bar: 0x1d2b53,
    edge: 0x2e3440,
    edgeStrong: 0x4a5263,
    text: 0xe8e8e8,
    textDim: 0xaab3c5,
    textOff: 0x5f6a85,
    onText: 0xffffff,
    on: 0x7e2553,
    focus: 0xffb000,
    ok: 0x3ddc84,
    error: 0xff6b6b,
    warning: 0xffe066,
    mark1: 0x29adff,
    mark2: 0xffa300,
    mark3: 0xa99bc4,
    mark4: 0xff77a8,
    mark5: 0x3ddc84,
    mark6: 0xffe066,
    tipBack: 0xe8e8e8,
    tipText: 0x111111,
    codeKeyword: 0x29adff,
    codeString: 0x3ddc84,
    codeNumber: 0xffa300,
    codeComment: 0x7d879c,
    shadow: 0x000000,
};

/** For a bright room: the wireframes' light theme. */
export const LIGHT: ThemeColours = {
    back: 0xffffff,
    panel: 0xf1f3f6,
    raised: 0xe3e7ee,
    over: 0xd5dbe6,
    held: 0xbfc7d6,
    bar: 0xcdd6ec,
    edge: 0xc3c9d4,
    edgeStrong: 0x7f8898,
    text: 0x1a1d24,
    textDim: 0x4a5262,
    textOff: 0x9199a8,
    onText: 0xffffff,
    on: 0xa02c6c,
    focus: 0xb85c00,
    ok: 0x0c6e3b,
    error: 0xc0211f,
    warning: 0x7a5600,
    mark1: 0x0b67b3,
    mark2: 0xb85c00,
    mark3: 0x6b4fa3,
    mark4: 0xc02672,
    mark5: 0x0c6e3b,
    mark6: 0x7a5600,
    tipBack: 0x1a1d24,
    tipText: 0xf1f3f6,
    codeKeyword: 0x0b67b3,
    codeString: 0x0c6e3b,
    codeNumber: 0xa34e00,
    codeComment: 0x667085,
    shadow: 0x8a92a3,
};

/** White on black, with every colour as strong as it goes. */
export const HIGH_CONTRAST: ThemeColours = {
    back: 0x000000,
    panel: 0x000000,
    raised: 0x1c1c1c,
    over: 0x2e2e2e,
    held: 0x4a4a4a,
    bar: 0x000000,
    edge: 0xffffff,
    edgeStrong: 0xffffff,
    text: 0xffffff,
    textDim: 0xe0e0e0,
    textOff: 0x8f8f8f,
    onText: 0x000000,
    on: 0xffff00,
    focus: 0x00ffff,
    ok: 0x00ff66,
    error: 0xff8080,
    warning: 0xffd000,
    mark1: 0x00b7ff,
    mark2: 0xffa500,
    mark3: 0xd0a8ff,
    mark4: 0xff8cff,
    mark5: 0x00ff66,
    mark6: 0xffff00,
    tipBack: 0xffffff,
    tipText: 0x000000,
    codeKeyword: 0x00d5ff,
    codeString: 0x9dff7a,
    codeNumber: 0xffd000,
    codeComment: 0xb8b8b8,
    shadow: 0x000000,
};

/** A theme that can be chosen: its name in the settings and its colours. */
export interface NamedTheme {
    /** How the settings file names it. */
    id: string;
    /** How the THEME setting names it. */
    name: string;
    colours: ThemeColours;
}

/** The themes the editor comes with, its own first. */
export const BUILT_IN: NamedTheme[] = [
    { id: 'dark', name: 'Dark', colours: DARK },
    { id: 'light', name: 'Light', colours: LIGHT },
    { id: 'high-contrast', name: 'High contrast', colours: HIGH_CONTRAST },
];

/** A theme by its id; Dark when there is none of that name. */
export function themeById(id: unknown): NamedTheme {
    return BUILT_IN.find((one) => one.id === id) ?? BUILT_IN[0];
}

/** The first number free after the roles' colours. */
export const FIRST_FREE = FIRST_OWN + ROLES.length;

/** The theme in use. */
let using: ThemeColours = DARK;
/** The colours given after the roles', by the colour picker. */
let after: number[] = [];

/** Give the interface layer the roles' colours and those after them. */
function give(): void {
    dev.uiColors([...ROLES.map((role) => using[role]), ...after]);
}

/** Use a theme. */
export function useTheme(colours: ThemeColours): void {
    using = colours;
    give();
}

/** The theme in use. */
export function themeInUse(): ThemeColours {
    return using;
}

/**
 * Give the interface layer colours of its own after the roles', numbered
 * from FIRST_FREE. They stay until they are given again.
 */
export function useColoursAfter(colours: number[]): void {
    after = colours.slice();
    give();
}
