// ─── The project's palette ───────────────────────────────────────────────────
//
// The sprite editor adds, edits and removes the project's colours. The
// project's palette is the content layer's palette, so an edit shows at once.
// Each edit is pushed into the game and saved to palette.hex, one rrggbb line
// per colour, like the other assets.
//
// A PNG sprite sheet stores colours, not numbers: an edited or removed colour
// changes its pixels, so the sheet is saved again too. A PNG sheet with colours
// the palette does not have brings up a question, when it is loaded again and as
// the Sprites tab first opens: add them to the palette, or use the nearest colours.

import { TAB_SPRITES } from './config.js';
import { writeText } from './fileio.js';
import { st } from './state.js';
import { files, sheetIsHex } from './project.js';
import { pushAsset } from './live.js';
import { status, statusError } from './helpers.js';
import { assetSaved } from './save.js';
import { refuseSave } from './unloaded.js';
import * as kit from '../../sdk/uikit/index.js';

/** The most colours a palette holds. */
export const MAX_COLORS = 256;

/** A colour as the colour picker shows it: rrggbb. */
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
    if (path === files.palette) {
        st.palDirty = !ok;
        if (ok) st.palRemoved = false;
    }
    assetSaved(path, ok);
    if (!quiet && ok) status('Palette saved');
    return ok;
}

/** Load palette.hex text; false, keeping the palette, if it is not one. */
export function loadPaletteText(text: string): boolean {
    return dev.loadPalette(text);
}

// ─── A PNG sheet's new colours ───────────────────────────────────────────────

/** Colours of the PNG sheet just loaded that the palette does not have. */
let newColors: number[] = [];

/** Whether the colours of the sheet the project opened with are still to be asked about. */
let askOnSprites = false;

/** After a PNG sheet loaded again: ask about its colours the palette does not have. */
export function checkSheetColors(): void {
    askOnSprites = false;
    newColors = sheetIsHex() ? [] : dev.sheetNewColors();
}

/**
 * Ask about the sheet's colours once the Sprites tab is shown: before anything can
 * be drawn, as a save writes the palette's colours, and not over code being typed.
 */
export function askSheetColorsLater(): void {
    askOnSprites = true;
}

/**
 * Whether the question about a PNG sheet's new colours is open: it takes the
 * keyboard. Colours the palette has gained since, as when palette.hex changed
 * on disk too, are no longer asked about.
 */
export function newColorsOpen(): boolean {
    if (askOnSprites && st.activeTab === TAB_SPRITES) checkSheetColors();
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
    const fit = newColorsFit();
    if (add && fit > 0) {
        if (!dev.setPalette([...dev.palette(), ...newColors.slice(0, fit)])) {
            statusError('Could not add the colors');
        } else {
            paletteEdited(false);
            const loaded = dev.loadSheet(files.sheet);
            if (loaded) pushAsset('sheet');
            const added = `Added ${fit} color${fit === 1 ? '' : 's'} to the palette`;
            if (loaded) status(added);
            else statusError(`${added}; could not load ${files.sheet} again`);
        }
    }
    newColors = [];
}

/**
 * Draw the question, over everything, and do what is answered. It opens by
 * itself, when the sheet changes on disk, so no answer is given by an Enter or
 * an Esc that was meant for the code.
 */
export function drawNewColors(): void {
    if (!newColorsOpen()) return;
    const fit = newColorsFit();
    const count = newColors.length;
    const have = `${files.sheet} has ${count} color${count === 1 ? '' : 's'}`;
    const nearest = { label: 'USE THE NEAREST', code: key.N, key: 'N' };

    if (fit === 0) {
        const text = `${have} that the palette does not have, and the palette is full.`;
        const only = kit.ask('newColors', text, [nearest], { unsafe: true });
        if (only !== null) answerNewColors(false);
        return;
    }
    const some = fit < count ? ` Only ${fit} fit: the rest use the nearest.` : '';
    const answer = kit.ask(
        'newColors',
        `${have} that the palette does not have.${some}`,
        [nearest, { label: 'ADD THEM', kind: 'accent', code: key.A, key: 'A' }],
        { unsafe: true },
    );
    if (answer !== null) answerNewColors(answer === 1);
}
