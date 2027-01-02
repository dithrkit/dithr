// ─── The sky and the sun ─────────────────────────────────────────────────────
//
// The light that is everywhere in a scene, and that of its sun or its moon. They
// are first in the list of objects, with the lamps, and shown while no object is
// chosen: SKY AND SUN lies in the place of OBJECT then, and a line in the view
// points to where the sun stands.

import { clamp } from './helpers.js';
import { paneRow } from './pane_layout.js';
import { numberAt } from './scene_forms.js';
import { editSky } from './scene_history.js';
import { LABEL_W } from './scene_panes.js';
import { shortNumber } from './scene_objects.js';
import { camera } from './scene_view.js';
import type { Vec } from './scene_view.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** The most light that is set here, and the strongest tint. A file can have more. */
const MOST_LIGHT = 255;
const MOST_TINT = 255;

const DEGREES = 180 / Math.PI;

/** How many degrees a step of the sliders is. */
const SLIDE = 5;

/** How far the sun is drawn from the middle of the view, in parts of how far that is. */
const SUN_FAR = 0.3;

/** How large the sun is drawn in the view, and where its rays begin and end, in pixels from its middle. */
const SUN_R = 3;
const RAY_FROM = 5;
const RAY_TO = 7;

/** Times of the day to start from. The tints, and the side the sun is at, stay as they are. */
const TIMES: { label: string; tip: string; sky: Partial<DevSceneSky> }[] = [
    { label: 'DAY', tip: 'As a new scene has it', sky: { sky: 120, sun: 120, sunPitch: 0.9 } },
    { label: 'DUSK', tip: 'A low sun: long shadows', sky: { sky: 60, sun: 110, sunPitch: 0.26 } },
    { label: 'NIGHT', tip: 'A weak moon: for lamps', sky: { sky: 30, sun: 35, sunPitch: 0.9 } },
];

/** Change some of it: it shows in the view at once, in which there is light from now on. */
function change(to: Partial<DevSceneSky>): void {
    if (editSky(to)) st.sceneLight = true;
}

/** How much light one of them gives, and its tint. */
function drawLight(
    row: DithrRect,
    id: string,
    what: string,
    [light, tint]: readonly [number, number],
    disabled: boolean,
): { light: number | null; tint: number | null } {
    const half = Math.floor((row.w - kit.size.group) / 2);
    const much = kit.stepper(id, { ...row, w: half }, shortNumber(light), {
        min: 0,
        max: Math.max(MOST_LIGHT, light),
        move: (value, steps) => value + 5 * steps,
        name: `How much light ${what} gives`,
        tip: '0 is none, and 255 is full light',
        live: true,
        disabled,
    });
    const right = { ...row, x: row.x + half + kit.size.group, w: half };
    const hue = numberAt(`${id}Tint`, right, 'Tint', shortNumber(tint), {
        min: 0,
        max: Math.max(MOST_TINT, tint),
        move: (value, steps) => value + 5 * steps,
        name: 'The tint of its light',
        tip: '0 is the first color of gfx.makeShades, and 255 the last',
        disabled: disabled || light === 0,
    });
    return { light: much.changed ? much.value : null, tint: hue };
}

/** An angle, by a slider or in degrees; gives the new one in degrees, or null. */
function drawAngle(
    row: DithrRect,
    id: string,
    value: number,
    opts: Pick<kit.StepperOpts, 'min' | 'max' | 'name' | 'tip' | 'move' | 'disabled'> & {
        /** The ends of the slider. */
        ends: readonly [number, number];
    },
): number | null {
    const { ends, ...rest } = opts;
    const wide = kit.stepperW(3);
    const slid = kit.slider(
        `${id}Slide`,
        { ...row, w: row.w - wide - kit.size.group },
        clamp(value, ...ends),
        { ...rest, min: ends[0], max: ends[1], step: SLIDE },
    );
    const typed = kit.stepper(id, { ...row, x: row.x + row.w - wide, w: wide }, value, {
        ...rest,
        live: true,
    });
    return typed.changed ? typed.value : slid.changed ? slid.value : null;
}

/** An angle in degrees as the file has it, without more digits than anybody sees. */
function toRadians(degrees: number): number {
    return Math.round((degrees / DEGREES) * 10000) / 10000;
}

/** Draw SKY AND SUN. */
export function drawSkyPane(rect: DithrRect, disabled: boolean): void {
    const { body } = kit.pane('sceneSky', rect, 'SKY AND SUN');
    const now = dev.sceneSky();
    if (!now) return;
    let top = body.y;
    const row = (label: string): DithrRect => {
        const line = kit.formRow(paneRow(body, top), label, LABEL_W);
        top += kit.size.ctrl + kit.size.gap;
        return line;
    };

    const sky = drawLight(row('Sky'), 'sceneSky', 'the sky', [now.sky, now.skyTint], disabled);
    if (sky.light !== null) change({ sky: sky.light });
    if (sky.tint !== null) change({ skyTint: sky.tint });
    const sun = drawLight(row('Sun'), 'sceneSun', 'the sun', [now.sun, now.sunTint], disabled);
    if (sun.light !== null) change({ sun: sun.light });
    if (sun.tint !== null) change({ sunTint: sun.tint });

    const off = disabled || now.sun === 0;
    const turn = (value: number): number => ((value % 360) + 360) % 360;
    const side = drawAngle(row('From'), 'sceneSunYaw', turn(Math.round(now.sunYaw * DEGREES)), {
        // Further than once round, so that a step goes on past 0 either way
        min: -359,
        max: 719,
        ends: [0, 355],
        move: (value, steps) => turn(value + 5 * steps),
        name: 'The side the sun is at',
        tip: 'In degrees to the left, as yaw of scene.look: 0 is at the back',
        disabled: off,
    });
    if (side !== null) change({ sunYaw: toRadians(turn(side)) });
    const high = drawAngle(row('High'), 'sceneSunPitch', Math.round(now.sunPitch * DEGREES), {
        min: -90,
        max: 90,
        ends: [0, 90],
        move: (value, steps) => value + 5 * steps,
        name: 'How high the sun stands',
        tip: 'In degrees: 0 is at the horizon, with long shadows, and 90 overhead',
        disabled: off,
    });
    if (high !== null) change({ sunPitch: toRadians(high) });

    const times = row('Like');
    let { x } = times;
    for (const { label, tip, sky: to } of TIMES) {
        const w = kit.buttonW(label);
        const name = `${label[0]}${label.slice(1).toLowerCase()}`;
        const opts = { name, tip: `${tip}. The tints stay`, disabled };
        if (kit.button(`sceneSky:${label}`, { ...times, x, w }, label, opts).pressed) change(to);
        x += w + kit.size.gap;
    }
    for (const text of [
        'Press an object to choose it, or press',
        'with Shift to put a new one there.',
    ]) {
        const line = { ...body, y: top + 2, h: kit.size.line };
        if (line.y + line.h > body.y + body.h) break;
        kit.label(line, text, { kind: 'dim' });
        top += kit.size.line;
    }
}

/** Point to where the sun stands, from the middle of the view. */
export function drawSunMark(): void {
    const now = dev.sceneSky();
    if (!now || now.sun === 0) return;
    const { x, y, z, dist } = camera();
    const flat = Math.cos(now.sunPitch);
    const way: Vec = [
        -Math.sin(now.sunYaw) * flat,
        Math.sin(now.sunPitch),
        -Math.cos(now.sunYaw) * flat,
    ];
    const far = dist * SUN_FAR;
    const at: Vec = [x + way[0] * far, y + way[1] * far, z + way[2] * far];
    dev.sceneLine(x, y, z, ...at, kit.theme.focus);
    const seen = scene.project(...at);
    if (!seen) return;
    const [midX, midY] = [Math.round(seen.x), Math.round(seen.y)];
    gfx.circfill(midX, midY, RAY_TO + 1, kit.theme.back);
    gfx.circfill(midX, midY, SUN_R, kit.theme.focus);
    for (let ray = 0; ray < 8; ray++) {
        const [cos, sin] = [Math.cos((ray * Math.PI) / 4), Math.sin((ray * Math.PI) / 4)];
        gfx.line(
            Math.round(midX + cos * RAY_FROM),
            Math.round(midY + sin * RAY_FROM),
            Math.round(midX + cos * RAY_TO),
            Math.round(midY + sin * RAY_TO),
            kit.theme.focus,
        );
    }
}
