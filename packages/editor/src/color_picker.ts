// ─── The colour picker ───────────────────────────────────────────────────────
//
// The pop-up that changes one of the project's colours: a square with every
// strength and brightness of a hue, a bar of the hues, the colour as it was
// and as it is now, its six hex digits, and a slider for each of its parts.
// OK or Enter changes the colour, and CANCEL, the cross or Esc leaves it.
//
// The interface has its fixed 16 colours and the theme's, and these are all
// others: they are given to the interface layer after the theme's. There are
// too few numbers for every pixel of the square, so a cell of it mixes its
// colour with its neighbours' in a pattern.

import { Hsv, hsvToRgb, ofParts, partsOf, rgbToHsv } from './color_math.js';
import { statusError } from './helpers.js';
import { colorHex, parseColor, setColor } from './palette.js';
import { askWith } from './tab_ask.js';
import { FIRST_FREE, useColoursAfter } from './themes.js';
import * as kit from '../../sdk/uikit/index.js';

/** The square: cells across and down, and how large one is. */
const CELLS = 13;
const CELL = 8;
const SQUARE = CELLS * CELL;
/** The bar of hues: how many, and how tall one is. */
const HUES = 26;
const HUE_H = SQUARE / HUES;
const HUE_W = 12;

/** Where each kind of colour starts among those given to the interface layer. */
const HUE_AT = FIRST_FREE + CELLS * CELLS;
const WAS = HUE_AT + HUES;
const NOW = WAS + 1;

const POP_W = 300;
/** How wide and how tall the colour as it was is drawn, and as it is now. */
const SAMPLE_W = 44;
const SAMPLE_H = 18;
/** The rows at the right of the square, from its top, and the letters before them. */
const HEX_Y = 31;
const PART_Y = 49;
const PART_H = 15;
const MODE_Y = 97;
const MARK_W = 24;
/** Room for a part's number, after its slider. */
const NUMBER_W = 24;

/** A colour's six digits, and what typing them may hold. */
const HEX_DIGITS = '0123456789abcdefABCDEF';
const HEX_ID = 'colour:hex';

const MODES = ['RGB', 'HSV'];
/** The parts of a colour the sliders show: their letters and their largest numbers. */
const PARTS = [
    [
        { mark: 'R', name: 'Red', most: 255 },
        { mark: 'G', name: 'Green', most: 255 },
        { mark: 'B', name: 'Blue', most: 255 },
    ],
    [
        { mark: 'H', name: 'Hue', most: 359 },
        { mark: 'S', name: 'Strength', most: 100 },
        { mark: 'V', name: 'Brightness', most: 100 },
    ],
];

/** Which parts the sliders show: kept from one colour to the next. */
let mode = 0;

/** What the pop-up is changing. */
interface Picked {
    /** The colour's number in the palette, and how it was. */
    index: number;
    was: number;
    rgb: number;
    /** The same colour as a hue, finer than `rgb` can say. */
    hsv: Hsv;
    /** The digits as typed: not always a colour. */
    hex: string;
    /** The digits have not had the keys yet. */
    start: boolean;
}

let picked: Picked | null = null;

/** What the pop-up has, or null. For tests. */
export function shownColour(): { index: number; rgb: number; hex: string } | null {
    return picked && { index: picked.index, rgb: picked.rgb, hex: picked.hex };
}

/** Open the picker on a colour of the palette. */
export function pickColour(index: number): void {
    const rgb = dev.palette()[index] ?? 0;

    picked = { index, was: rgb, rgb, hsv: rgbToHsv(rgb), hex: colorHex(rgb), start: true };
    askWith(drawPicker, () => {
        picked = null;
    });
}

/** Take a colour by its red, green and blue. */
function takeRgb(pick: Picked, rgb: number): void {
    pick.rgb = rgb;
    pick.hsv = rgbToHsv(rgb, pick.hsv);
    pick.hex = colorHex(rgb);
}

/** Take a colour by its hue. */
function takeHsv(pick: Picked, hsv: Hsv): void {
    pick.hsv = hsv;
    pick.rgb = hsvToRgb(hsv);
    pick.hex = colorHex(pick.rgb);
}

const share = (at: number, of: number): number => Math.max(0, Math.min(1, at / of));

/** Give the interface layer the colours that the pop-up shows. */
function mixColours(pick: Picked): void {
    const colours: number[] = [];

    for (let row = 0; row < CELLS; row++) {
        for (let col = 0; col < CELLS; col++) {
            const s = col / (CELLS - 1);
            const v = 1 - row / (CELLS - 1);
            colours.push(hsvToRgb({ h: pick.hsv.h, s, v }));
        }
    }
    for (let at = 0; at < HUES; at++) {
        colours.push(hsvToRgb({ h: (at / HUES) * 360, s: 1, v: 1 }));
    }
    colours.push(pick.was, pick.rgb);
    useColoursAfter(colours);
}

/** The square of strengths, to the right, and brightnesses, up. */
function drawSquare(pick: Picked, left: number, top: number): void {
    const rect = { x: left, y: top, w: SQUARE, h: SQUARE };
    const half = CELL / 2;
    const numberAt = (col: number, row: number): number =>
        FIRST_FREE + Math.min(row, CELLS - 1) * CELLS + Math.min(col, CELLS - 1);

    for (let row = 0; row < CELLS; row++) {
        for (let col = 0; col < CELLS; col++) {
            const x = left + col * CELL;
            const y = top + row * CELL;
            kit.fill({ x, y, w: CELL, h: CELL }, numberAt(col, row));
            // Its right half and its lower half go over into the cells beside it
            gfx.fillp(0xa5a5);
            kit.fill({ x: x + half, y, w: half, h: half }, numberAt(col + 1, row));
            kit.fill({ x, y: y + half, w: half, h: half }, numberAt(col, row + 1));
            kit.fill({ x: x + half, y: y + half, w: half, h: half }, numberAt(col + 1, row + 1));
            gfx.fillp(0);
        }
    }
    const res = kit.control('colour:square', rect);
    if (res.held) {
        takeHsv(pick, {
            h: pick.hsv.h,
            s: share(res.x, SQUARE - 1),
            v: 1 - share(res.y, SQUARE - 1),
        });
    }
    // A ring that shows on every colour, within the square
    const atX = left + Math.round(pick.hsv.s * (SQUARE - 1));
    const atY = top + Math.round((1 - pick.hsv.v) * (SQUARE - 1));
    gfx.clip(left, top, SQUARE, SQUARE);
    kit.edge({ x: atX - 3, y: atY - 3, w: 7, h: 7 }, kit.theme.back);
    kit.edge({ x: atX - 2, y: atY - 2, w: 5, h: 5 }, kit.theme.text);
    gfx.clip();
}

/** The bar of hues, red at its top. */
function drawHues(pick: Picked, left: number, top: number): void {
    for (let at = 0; at < HUES; at++) {
        kit.fill({ x: left, y: top + at * HUE_H, w: HUE_W, h: HUE_H }, HUE_AT + at);
    }
    const res = kit.control('colour:hue', { x: left, y: top, w: HUE_W, h: SQUARE });
    // The foot of the bar is nearly red again: not all the way round, which is its top
    if (res.held) takeHsv(pick, { ...pick.hsv, h: share(res.y, SQUARE) * 359 });
    const at = top + Math.round((pick.hsv.h / 360) * (SQUARE - 1));
    kit.fill({ x: left - 2, y: at - 2, w: HUE_W + 4, h: 5 }, kit.theme.back);
    kit.fill({ x: left - 1, y: at - 1, w: HUE_W + 2, h: 3 }, kit.theme.text);
}

/** The numbers the sliders show. */
function partValues(pick: Picked): number[] {
    if (mode === 0) return partsOf(pick.rgb);
    const { h, s, v } = pick.hsv;
    return [Math.min(359, Math.round(h)), Math.round(s * 100), Math.round(v * 100)];
}

/** Take the colour with one of the sliders' numbers changed. */
function takePart(pick: Picked, at: number, value: number): void {
    if (mode === 0) {
        const parts = partsOf(pick.rgb);
        parts[at] = value;
        takeRgb(pick, ofParts(...parts));
        return;
    }
    const { h, s, v } = pick.hsv;
    if (at === 0) takeHsv(pick, { h: value, s, v });
    else if (at === 1) takeHsv(pick, { h, s: value / 100, v });
    else takeHsv(pick, { h, s, v: value / 100 });
}

/** What is at the right of the square: the samples, the digits and the sliders. True on Enter. */
function drawNumbers(pick: Picked, rect: DithrRect): { entered: boolean; cancelled: boolean } {
    const sample = (x: number, text: string, col: number): void => {
        kit.fill({ x, y: rect.y, w: SAMPLE_W, h: SAMPLE_H }, col);
        kit.label({ x, y: rect.y + SAMPLE_H, w: SAMPLE_W, h: kit.size.line }, text, {
            kind: 'dim',
        });
    };
    const row = (y: number): DithrRect => ({
        x: rect.x,
        y: rect.y + y,
        w: rect.w,
        h: kit.size.ctrl,
    });

    sample(rect.x, 'Was', WAS);
    sample(rect.x + SAMPLE_W + 1, 'Now', NOW);

    const field = kit.textField(HEX_ID, kit.formRow(row(HEX_Y), 'Hex', MARK_W), pick.hex, {
        max: 6,
        allow: HEX_DIGITS,
        invalid: parseColor(pick.hex) === null,
        keepKeys: true,
    });
    if (field.changed) {
        const rgb = parseColor(field.text);
        if (rgb !== null) takeRgb(pick, rgb);
        // As it was typed: whole or not, with the letters it has
        pick.hex = field.text;
    }

    const values = partValues(pick);
    PARTS[mode].forEach((part, at) => {
        const line = kit.formRow(row(PART_Y + at * PART_H), part.mark, MARK_W);
        const next = kit.slider(`colour:part${at}`, { ...line, w: line.w - NUMBER_W }, values[at], {
            min: 0,
            max: part.most,
            name: part.name,
        });
        if (next.changed) takePart(pick, at, next.value);
        kit.label({ ...line, x: line.x + line.w - NUMBER_W, w: NUMBER_W }, `${next.value}`, {
            align: 'right',
        });
    });
    const shown = kit.choice('colour:mode', row(MODE_Y), MODES, mode, {
        tip: 'What the sliders change',
    });
    mode = shown.value;
    return { entered: field.entered, cancelled: field.cancelled };
}

/** Give the keys to the digits, or with Tab to the sliders in turn. */
function moveKeys(pick: Picked): void {
    if (pick.start) {
        // A menu the pop-up was opened from may take them as it shuts: they
        // are given until a frame has ended with them
        if (kit.focus() === HEX_ID) pick.start = false;
        kit.setFocus(HEX_ID, true);
        return;
    }
    if (!key.btnp(key.TAB)) return;
    const ids = [HEX_ID, 'colour:part0', 'colour:part1', 'colour:part2'];
    const step = key.btn(key.LSHIFT) || key.btn(key.RSHIFT) ? ids.length - 1 : 1;
    const at = ids.indexOf(kit.focus() ?? '');
    const next = at < 0 ? 0 : (at + step) % ids.length;
    kit.setFocus(ids[next], next === 0);
}

/** Draw the pop-up; true once it is answered. */
function drawPicker(): boolean {
    const pick = picked;
    // The palette lost the colour on disk under the pop-up
    if (!pick || pick.index >= dev.paletteSize()) return true;
    // It opens, or it is back after a question that lay over it
    if (kit.appeared('colour:keys')) pick.start = true;
    // With no control to take it, Enter is OK's
    let done = !pick.start && kit.focus() === null && key.btnp(key.ENTER);
    let quit = false;

    moveKeys(pick);
    mixColours(pick);
    const high = kit.size.title + SQUARE + kit.size.group + kit.size.ctrl + kit.size.inner + 1;
    const res = kit.popup('colour', `EDIT COLOR ${pick.index}`, POP_W, high, (body) => {
        drawSquare(pick, body.x, body.y);
        const hueX = body.x + SQUARE + 8;
        drawHues(pick, hueX, body.y);
        const left = hueX + HUE_W + 10;
        const keys = drawNumbers(pick, {
            x: left,
            y: body.y,
            w: body.x + body.w - left,
            h: SQUARE,
        });
        const valid = parseColor(pick.hex) !== null;
        const foot = kit.popupFoot('colour', body, 'OK', {
            error: valid ? '' : 'Six hex digits: rrggbb',
            disabled: !valid,
        });
        done ||= keys.entered || foot.done;
        quit = keys.cancelled || foot.quit;
        done &&= valid;
    });
    if (res.closed || quit) return true;
    if (!done) return false;
    if (!setColor(pick.index, pick.rgb)) statusError(`Could not change color ${pick.index}`);
    return true;
}
