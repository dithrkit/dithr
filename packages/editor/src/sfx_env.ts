// ─── The envelope of a sound ─────────────────────────────────────────────────
//
// In SOUND: how loud a note is from its start to its end, as a line with three
// handles and as four numbers, in percent. One envelope shapes every note of
// the sound, on top of the volume each note has.

import { BG, UI_LIGHT_GREY, UI_RAISED, UI_WHITE } from './config.js';
import { paneRow } from './pane_layout.js';
import { envCorners, envPercent, hasEnv } from './sfx_notes.js';
import type { EnvPart, SfxData } from './sfx_notes.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** What a press on the envelope asks for. */
export interface EnvAsk {
    /** Put it on, or take it away. */
    envOn?: boolean;
    /** Numbers to change, in percent. */
    env?: { part: EnvPart; percent: number }[];
}

/** The height of the line: it takes the room there is. */
const LINE_MIN_H = 26;
const LINE_MAX_H = 56;

/** Between the edge of the line's box and the line, so that a handle is whole. */
const EDGE = 3;

/** How near the pointer takes hold of a handle where it is; from further off the handle comes to it. */
const NEAR = 6;

const PARTS: { part: EnvPart; name: string; tip: string }[] = [
    {
        part: 'envAttack',
        name: 'Attack',
        tip: 'From silence up to the volume of the note: how much of the note it takes, in percent',
    },
    {
        part: 'envDecay',
        name: 'Decay',
        tip: 'From there down to the sustain: how much of the note it takes, in percent',
    },
    {
        part: 'envSustain',
        name: 'Sustain',
        tip: 'How loud the note stays then, in percent of its volume',
    },
    {
        part: 'envRelease',
        name: 'Release',
        tip: 'Down to silence at the end: how much of the note it takes, in percent',
    },
];

/** The handle that is dragged, of which sound, and how far from the pointer it was taken. */
let drag: { slot: number; handle: number; dx: number; dy: number } | null = null;

/** Whether a handle is dragged: the keys wait for it, as for a press on the board. */
export function envDragging(): boolean {
    return drag !== null && mouse.btn(mouse.LEFT);
}

/** Let the handle go, though the button is still down. */
export function dropEnvDrag(): void {
    drag = null;
}

/** The handle for a point: the nearest, and of those in one place the one that can come to it. */
function handleAt(places: { x: number; y: number }[], x: number, y: number): number {
    const away = places.map((place) => Math.hypot(place.x - x, place.y - y));
    const least = Math.min(...away);
    const first = away.indexOf(least);
    return x > places[first].x ? away.lastIndexOf(least) : first;
}

/** Draw the line with its handles; what a drag of one asks for. */
function drawLine(box: DithrRect, data: SfxData, disabled: boolean): EnvAsk['env'] {
    const wide = box.w - 2 * EDGE - 1;
    const high = box.h - 2 * EDGE - 1;
    const left = box.x + EDGE;
    const floor = box.y + EDGE + high;
    const places = envCorners(data).map(({ at, level }) => ({
        x: left + Math.round(at * wide),
        y: floor - Math.round(level * high),
    }));
    const res = kit.control('sfxEnv', box, {
        name: 'Envelope',
        tip: 'Drag a handle: how loud each note is from its start to its end',
        disabled,
    });
    const x = box.x + res.x;
    const y = box.y + res.y;
    let ask: EnvAsk['env'];

    if (res.pressed) {
        const handle = handleAt(places, x, y);
        const dx = places[handle].x - x;
        const dy = places[handle].y - y;
        const near = Math.abs(dx) <= NEAR && Math.abs(dy) <= NEAR;
        drag = { slot: st.sfxSel, handle, dx: near ? dx : 0, dy: near ? dy : 0 };
    }
    if (!res.held || drag?.slot !== st.sfxSel) drag = null;
    if (drag) {
        const at = Math.round(((x + drag.dx - left) * 100) / wide);
        const sustain = {
            part: 'envSustain' as const,
            percent: Math.round(((floor - y - drag.dy) * 100) / high),
        };
        if (drag.handle === 0) ask = [{ part: 'envAttack', percent: at }];
        else if (drag.handle === 1) {
            ask = [{ part: 'envDecay', percent: at - envPercent(data.envAttack) }, sustain];
        } else ask = [{ part: 'envRelease', percent: 100 - at }, sustain];
    }

    const line = [{ x: left, y: floor }, ...places, { x: left + wide, y: floor }];
    kit.fill(box, BG);
    gfx.polyfill(
        line.flatMap((place) => [place.x, place.y]),
        UI_RAISED,
    );
    for (let i = 1; i < line.length; i++) {
        gfx.line(line[i - 1].x, line[i - 1].y, line[i].x, line[i].y, UI_LIGHT_GREY);
    }
    const hot = drag?.handle ?? (res.hover ? handleAt(places, x, y) : -1);
    places.forEach((place, at) => {
        const grip = { x: place.x - 2, y: place.y - 2, w: 5, h: 5 };
        kit.fill(grip, at === hot && !disabled ? UI_WHITE : UI_LIGHT_GREY);
    });
    return ask;
}

/**
 * Draw the envelope from `top` to `foot` in a pane's body. With less room than
 * it needs it is left out.
 */
export function drawEnvelope(
    body: DithrRect,
    top: number,
    foot: number,
    labelW: number,
    data: SfxData,
    disabled: boolean,
): EnvAsk {
    const high = kit.size.ctrl;
    const step = high + kit.size.gap;
    const lineH = Math.min(foot - top - 3 * step, LINE_MAX_H);
    const ask: EnvAsk = {};

    if (lineH < LINE_MIN_H) return ask;
    const on = hasEnv(data);
    const row = kit.formRow(paneRow(body, top), 'Envelope', labelW);
    const onOff = kit.choice('sfxEnvOn', row, ['ON', 'OFF'], on ? 0 : 1, {
        name: 'Envelope',
        tip: 'How loud each note is from its start to its end: it swells, falls or fades out',
        disabled,
    });
    if (onOff.changed) ask.envOn = onOff.value === 0;
    if (!on) return ask;

    const line = { x: body.x, y: top + step, w: body.w, h: lineH };
    ask.env = drawLine(line, data, disabled);
    const numberW = kit.stepperW(3) - 2;
    const colW = (body.w - kit.size.gap) >> 1;
    PARTS.forEach(({ part, name, tip }, at) => {
        const cell = {
            x: body.x + (at & 1) * (colW + kit.size.gap),
            y: top + step + lineH + kit.size.gap + (at >> 1) * step,
            w: colW,
            h: high,
        };
        kit.label({ ...cell, w: colW - numberW }, name, { kind: 'dim' });
        const number = { ...cell, x: cell.x + colW - numberW, w: numberW };
        const res = kit.stepper(`sfxEnv:${part}`, number, envPercent(data[part]), {
            min: 0,
            max: 100,
            name,
            tip,
            disabled,
        });
        // Two in one frame: a press on one ends the typing in another
        if (res.changed) (ask.env ??= []).push({ part, percent: res.value });
    });
    return ask;
}
