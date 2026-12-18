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

export * from './theme.js';
export * from './text.js';
export * from './core.js';
export * from './button.js';
export * from './stepper.js';
export * from './slider.js';
export * from './label.js';
