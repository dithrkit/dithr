// ─── uikit ───────────────────────────────────────────────────────────────────
//
// The editor's controls, written on the engine's `ui` functions. Nothing here
// imports from the rest of the editor, so that the kit can be given to games
// later as it is.
//
//     kit.begin();
//     if (kit.button('save', rect, 'SAVE', { key: 'Ctrl+S' }).pressed) save();
//     zoom = kit.stepper('zoom', rect2, zoom, { min: 1, max: 8 }).value;
//     kit.end();
//
// The caller places every control: a control is given its rect. The
// functions ending in `W` give the width a control needs.
//
// A game's menus are used with the keys and a gamepad too when the frame
// begins with `kit.begin({ nav: true })`: see core.ts.
//
// Menus are drawn by end(), over everything. Pop-ups and questions are drawn
// where they are called, so call them last. While one of them is open, the
// controls under it are told nothing.

export * from './theme.js';
export * from './text.js';
// Not all of core.ts: what only the kit's own controls use to have the focus is left out
export {
    type BeginOpts,
    type ControlOpts,
    type KeyEntry,
    type TipShown,
    TIP_FRAMES,
    appeared,
    arrowsGone,
    back,
    begin,
    blocked,
    clipPop,
    clipPush,
    control,
    cover,
    covered,
    declareKey,
    drawLater,
    end,
    enterLayer,
    focus,
    focusLit,
    focusMoved,
    focusShown,
    hasKeys,
    hovered,
    keys,
    keysSoFar,
    leaveLayer,
    overlayOpen,
    pointerIn,
    setFocus,
    sideArrowsGone,
    takeArrows,
    takeSideArrows,
    tipAvoid,
    tipOver,
    tipShown,
    typing,
    unclipped,
    visible,
} from './core.js';
export { navInput, type NavActions } from './nav.js';
export * from './button.js';
export * from './stepper.js';
export * from './slider.js';
export * from './label.js';
export * from './field.js';
export * from './scroll.js';
export * from './list.js';
export * from './tabs.js';
export * from './menu.js';
export * from './pane.js';
export * from './popup.js';
