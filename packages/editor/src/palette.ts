// ─── The project's palette ───────────────────────────────────────────────────
//
// The sprite editor adds, edits and removes the project's colours. The
// project's palette is the content layer's palette, so an edit shows at once.
// Each edit is pushed into the game and saved to palette.hex, one rrggbb line
// per colour, like the other assets.
//
// A PNG sprite sheet stores colours, not numbers: an edited or removed colour
// changes its pixels, so the sheet is saved again too. A PNG sheet loaded
// again with colours the palette does not have brings up a question: add
// them to the palette, or use the nearest colours.

import { writeText } from './fileio.js';
import { st } from './state.js';
import { files, sheetIsHex } from './project.js';
import { pushAsset } from './live.js';
import { status } from './helpers.js';
import { refuseSave } from './unloaded.js';
import { disarm, ready } from './question.js';
import { dialog, fillRect } from './layout.js';
import { CH, CW, FG, PANELBG, TABHOV, UI_LIGHT_GREY } from './config.js';

/** The most colours a palette holds. */
export const MAX_COLORS = 256;

/** A colour as the hex prompt shows it: rrggbb. */
export function colorHex(rgb: number): string {
    return rgb.toString(16).padStart(6, '0');
}

/** A colour from rrggbb or #rrggbb text; null if it is not one. */
export function parseColor(text: string): number | null {
    const match = /^#?([0-9a-fA-F]{6})$/.exec(text.trim());
    return match ? parseInt(match[1], 16) : null;
}

/** palette.hex text for a list of colours. */
export function paletteText(colors: number[]): string {
    return `${colors.map(colorHex).join('\n')}\n`;
}

/** Push an edited palette, with the sheet when its pixels changed too. */
function paletteEdited(sheetChanged: boolean): void {
    st.palDirty = true;
    pushAsset('palette');
    if (sheetChanged) {
        st.sprDirty = true;
        pushAsset('sheet');
    }
    st.invalidateCaches();
}

/** Add a colour after the last; returns its number, or -1 if the palette is full. */
export function addColor(rgb: number): number {
    const colors = dev.palette();
    if (colors.length >= MAX_COLORS || !dev.setPalette([...colors, rgb])) return -1;
    paletteEdited(false);
    return colors.length;
}

/** Change colour idx's RGB value; its number stays. */
export function setColor(idx: number, rgb: number): boolean {
    const colors = dev.palette();
    if (idx < 0 || idx >= colors.length) return false;
    if (colors[idx] === rgb) return true;
    colors[idx] = rgb;
    if (!dev.setPalette(colors)) return false;
    paletteEdited(!sheetIsHex());
    return true;
}

/**
 * Remove colour idx: its pixels become colour replacement, and the colours
 * above it move down one number, in the palette and the sprite sheet.
 * Colour 0 cannot be removed.
 */
export function removeColor(idx: number, replacement: number): boolean {
    if (!dev.removeColor(idx, replacement)) return false;
    // The sheet's numbers are written before the palette that has fewer colours
    st.palRemoved = true;
    paletteEdited(true);
    return true;
}

/** A colour's number once colour idx is removed and replaced by colour replacement. */
export function renumber(col: number, idx: number, replacement: number): number {
    if (col === idx) return replacement > idx ? replacement - 1 : replacement;
    return col > idx ? col - 1 : col;
}

/** Save the palette; quiet and path as saveSheetToDisk. */
export function savePaletteToDisk(quiet = false, path = files.palette): boolean {
    if (refuseSave(path)) return false;
    const ok = writeText(path, paletteText(dev.palette()));
    if (ok && path === files.palette) {
        st.palDirty = false;
        st.palRemoved = false;
    }
    if (!quiet || !ok) status(ok ? 'Palette saved' : `Could not save ${path}`);
    return ok;
}

/** Load palette.hex text; false, keeping the palette, if it is not one. */
export function loadPaletteText(text: string): boolean {
    return dev.loadPalette(text);
}

// ─── A PNG sheet's new colours ───────────────────────────────────────────────

/** Colours of the PNG sheet just loaded that the palette does not have. */
let newColors: number[] = [];

/** After a PNG sheet loaded again: ask about its colours the palette does not have. */
export function checkSheetColors(): void {
    newColors = sheetIsHex() ? [] : dev.sheetNewColors();
}

/**
 * Whether the question about a PNG sheet's new colours is open: it takes the
 * keyboard. Colours the palette has gained since, as when palette.hex changed
 * on disk too, are no longer asked about.
 */
export function newColorsOpen(): boolean {
    if (newColors.length > 0) {
        const have = new Set(dev.palette());
        newColors = newColors.filter((rgb) => !have.has(rgb));
    }
    return newColors.length > 0;
}

/** How many of the new colours fit in the palette. */
function newColorsFit(): number {
    return Math.min(newColors.length, MAX_COLORS - dev.paletteSize());
}

/** Add the new colours that fit, and load the sheet again to use them; or keep the nearest. */
function answerNewColors(add: boolean): void {
    disarm('newColors');
    const fit = newColorsFit();
    if (add && fit > 0) {
        if (!dev.setPalette([...dev.palette(), ...newColors.slice(0, fit)])) {
            status('Could not add the colours');
        } else {
            paletteEdited(false);
            const loaded = dev.loadSheet(files.sheet);
            if (loaded) pushAsset('sheet');
            const added = `Added ${fit} colour${fit === 1 ? '' : 's'} to the palette`;
            status(loaded ? added : `${added}; could not load ${files.sheet} again`);
        }
    }
    newColors = [];
}

/** Answer the question: A adds the colours, N keeps the nearest. */
export function updateNewColors(): void {
    if (!ready('newColors', [key.A, key.N])) return;
    if (key.btnp(key.A)) answerNewColors(true);
    else if (key.btnp(key.N)) answerNewColors(false);
}

export function drawNewColors(): void {
    if (!newColorsOpen()) return;
    const fit = newColorsFit();
    const { box, title, body, hint } = dialog(CW * 52, CH * 8);
    fillRect(box, PANELBG);
    gfx.rect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, FG);
    gfx.print('New colours', title.x, title.y, FG);
    const count = newColors.length;
    gfx.print(`${files.sheet} has ${count} colour${count === 1 ? '' : 's'}`, body.x, body.y, FG);
    let note = 'that the palette does not have.';
    if (fit === 0) note = 'The palette is full: they use the nearest.';
    else if (fit < count) note = `Only ${fit} fit; the rest use the nearest.`;
    gfx.print(note, body.x, body.y + CH + 2, UI_LIGHT_GREY);

    // Two buttons along the bottom
    const addText = ' A: add them ';
    const nearText = ' N: use the nearest ';
    const addRect = ui.rect(hint.x, hint.y - 2, addText.length * CW, CH + 2);
    const nearW = nearText.length * CW;
    const nearRect = ui.rect(hint.x + hint.w - nearW, hint.y - 2, nearW, CH + 2);
    const addBtn = ui.press('newColorsAdd', addRect);
    const nearBtn = ui.press('newColorsNear', nearRect);
    if (addBtn.hover && fit > 0) fillRect(addRect, TABHOV);
    if (nearBtn.hover) fillRect(nearRect, TABHOV);
    gfx.print(addText, addRect.x, hint.y, fit > 0 ? FG : UI_LIGHT_GREY);
    gfx.print(nearText, nearRect.x, hint.y, FG);
    if (addBtn.pressed) answerNewColors(true);
    else if (nearBtn.pressed) answerNewColors(false);
}
