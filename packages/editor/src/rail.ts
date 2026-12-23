// ─── The tool rail ───────────────────────────────────────────────────────────
//
// A column of icon buttons between a tab's panes and what is drawn on: the
// tools, of which one is chosen and filled, then the switches, which have a
// mark at their left while they are on. The rail lies on the background, not
// in a pane. Each button's tip names it and its key.

import * as kit from '../../sdk/uikit/index.js';

/** A button of the rail; its press is `<rail>:<id>`. */
export interface RailButton {
    id: string;
    icon: kit.Icon;
    name: string;
    key: string;
    /** What its key does, in the list of keys, where its name does not say it. */
    does?: string;
    tip?: string;
    /** The tool is the one chosen; or the switch is on. */
    on: boolean;
}

/** A button's side, and the gap between the tools and the switches. */
const SIDE = 18;
const GAP = 8;

/** A button's height in a rail with too little room: its picture and a pixel round it. */
const LOW = 14;

/** How a rail of `tools` and `switches` buttons is set in `room` pixels: its columns and their buttons' height. */
function railGrid(room: number, tools: number, switches: number): { cols: number; high: number } {
    for (const [cols, high] of [
        [1, SIDE],
        [1, LOW],
        [2, LOW],
    ]) {
        const rows = Math.ceil(tools / cols) + Math.ceil(switches / cols);
        if (rows * high + GAP <= room) return { cols, high };
    }
    return { cols: 3, high: LOW };
}

/** The width of a rail in `room` pixels of height: more columns where there is little. */
export function railW(room: number, tools: number, switches: number): number {
    return railGrid(room, tools, switches).cols * SIDE;
}

/** The part of its rect that the rail last drawn has buttons in. */
let used: DithrRect = { x: 0, y: 0, w: 0, h: 0 };

/** The part of its rect that the rail last drawn has buttons in: the rest of its column is empty. */
export function railUsed(): DithrRect {
    return used;
}

/** Draw a rail in `rect` and take its presses: the id of the button pressed, or null. */
export function drawRail(
    id: string,
    rect: DithrRect,
    tools: RailButton[],
    switches: RailButton[],
    disabled: boolean,
): string | null {
    const { cols, high } = railGrid(rect.h, tools.length, switches.length);
    let pressed: string | null = null;
    let top = rect.y;

    const group = (items: RailButton[], isSwitch: boolean) => {
        items.forEach((item, at) => {
            const box = {
                x: rect.x + (at % cols) * SIDE,
                y: top + Math.floor(at / cols) * high,
                w: SIDE,
                h: high,
            };
            const marked = isSwitch && item.on;
            const res = kit.button(`${id}:${item.id}`, box, '', {
                icon: item.icon,
                name: item.name,
                key: item.key,
                does: item.does,
                tip: item.tip,
                on: !isSwitch && item.on,
                // A switch that is on is lit as under the pointer, with its mark
                kind: marked ? 'plain' : undefined,
                disabled,
            });
            if (marked) kit.fill({ x: box.x, y: box.y + 1, w: 2, h: high - 2 }, kit.theme.focus);
            if (res.pressed) pressed = item.id;
        });
        top += Math.ceil(items.length / cols) * high;
    };
    group(tools, false);
    const line = { x: rect.x + 3, y: top + (GAP >> 1), w: cols * SIDE - 6, h: 1 };
    kit.fill(line, kit.theme.edge);
    top += GAP;
    group(switches, true);
    used = { ...rect, h: top - rect.y };
    return pressed;
}
