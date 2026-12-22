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
