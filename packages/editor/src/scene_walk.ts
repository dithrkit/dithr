// ─── Walking through the scene ───────────────────────────────────────────────
//
// The view from the eyes of somebody in the scene, to see what a player will: how
// large it looks, whether a door is wide enough, and what has the flag that stops
// them. They are moved as scene.walk moves a player, and nothing is changed. All of
// the tab is the view then, with how large they are and the flag over its corner.

import { clamp, modKey, status } from './helpers.js';
import { hintOver } from './hint.js';
import { inRect } from './layout.js';
import type { Shell } from './layout.js';
import { askPointer } from './pointer.js';
import { sceneFile } from './scene_files.js';
import { sceneShell } from './scene_layout.js';
import { WALK_ZOOM, aimCamera, camera, faceAt, goBehind, sceneParts } from './scene_view.js';
import type { Vec } from './scene_view.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** Who walks through the scene, where they stand, and which way they look. */
export interface SceneWalker {
    /** The scene's file: with another shown they are gone. */
    file: string;
    at: Vec;
    /** The height their feet are seen at: a little behind, so that steps are a climb. */
    shown: number;
    yaw: number;
    pitch: number;
    /** How fast they fall, in cells a second. */
    fall: number;
    ground: boolean;
    /** Where they stood last. */
    stood: Vec;
    /** Every block is in their way: none has the flag where they began. */
    all: boolean;
}

/** Cells a second, and how many times that with Shift. */
const SPEED = 3.3;
const RUN = 2;

/** Radians a second that the arrows turn. */
const TURN = 2.2;

/** Cells a second each second, and how fast a jump begins: it goes 1.2 cells high. */
const GRAVITY = 16;
const JUMP = 6.2;
const MOST_FALL = 30;

/** The longest frame they move for: a slow one does not throw them through the scene. */
const MOST_DT = 0.05;

/** How far up and down they look. */
const MOST_PITCH = 1.45;

/** How far under the scene they fall before they are put back. */
const UNDER = 3;

/** The sizes they can have, in cells. */
const LEAST_SIDE = 0.1;
const MOST_SIDE = 8;

/** Where the view is looked at for a place to stand, from its middle: in quarters of it. */
const LOOKED_AT = [-1, 0, 1].flatMap((down) => [-1, 0, 1].map((right) => [right, down]));
LOOKED_AT.sort((one, two) => Math.hypot(...one) - Math.hypot(...two));

/** How far a drag has gone since it began. */
let drag: { x: number; y: number } | null = null;

/** The key that began it is still down: it does not walk yet. */
let fresh = false;

/** Move somebody who walks as scene.walk does. null without a scene. */
function moved(at: Vec, by: Vec, all: boolean): DithrSceneWalk | null {
    return dev.sceneWalk(...at, st.walkWide, st.walkTall, ...by, all ? -1 : st.walkFlag);
}

/** Whether they fit at a place. */
function fits(at: Vec, all: boolean): boolean {
    return moved(at, [0, 0, 0], all)?.wall === false;
}

/** Where they come to stand that fall from a place, or from over what is there; null for nowhere. */
function landing([x, y, z]: Vec, all: boolean): Vec | null {
    const top = Math.max(y, ...sceneParts().map((part) => part.top)) + 1;
    for (let from = y; from <= top; from += 0.5) {
        if (!fits([x, from, z], all)) continue;
        const to = moved([x, from, z], [0, -64, 0], all);
        return to?.ground ? [to.x, to.y, to.z] : null;
    }
    return null;
}

/** Where somebody stands who is put at a pixel of the view, or null. */
function standingAt(px: number, py: number, all: boolean): Vec | null {
    const hit = faceAt(px, py)?.hit;
    if (!hit) return null;
    // Away from a wall, by half of how wide they are
    const off = st.walkWide / 2 + 0.01;
    return landing([hit.x + hit.nx * off, hit.y + 0.01, hit.z + hit.nz * off], all);
}

/** Say that nothing here has the flag, so that a player would fall. */
function sayNoFlag(): void {
    status(`No floor here has flag ${st.walkFlag}, so a game would fall through: all blocks count`);
}

/** Begin at a pixel of the view, or else near its middle. */
export function startWalk(over: readonly [number, number] | null): void {
    const { view } = sceneShell();
    const places = LOOKED_AT.map(([right, down]): [number, number] => [
        Math.round(view.x + view.w * (0.5 + right / 4)),
        Math.round(view.y + view.h * (0.5 + down / 4)),
    ]);
    if (over) places.unshift([...over]);
    aimCamera();
    for (const all of [false, true]) {
        for (const [px, py] of places) {
            const at = standingAt(px, py, all);
            if (!at) continue;
            st.sceneWalker = {
                file: sceneFile(),
                at,
                shown: at[1],
                yaw: camera().yaw,
                pitch: 0,
                fall: 0,
                ground: true,
                stood: at,
                all,
            };
            drag = null;
            fresh = true;
            if (all) sayNoFlag();
            return;
        }
    }
    status('Nothing to stand on here: turn the view to a floor');
}

/** End the walk: the view goes round where they stand, from behind them. */
export function endWalk(): void {
    const who = st.sceneWalker;
    st.sceneWalker = null;
    drag = null;
    if (who && who.file === sceneFile()) {
        goBehind([who.at[0], who.at[1] + st.walkTall / 2, who.at[2]], who.yaw);
    }
}

/** Forget a drag: the help lies over the tab, or another tab is shown. */
export function restWalk(): void {
    drag = null;
}

/** Whether somebody walks through the scene shown. */
export function walking(): boolean {
    if (st.sceneWalker && st.sceneWalker.file !== sceneFile()) st.sceneWalker = null;
    return st.sceneWalker !== null;
}

/** Look round by a drag: what was pressed stays under the pointer. */
function lookRound(who: SceneWalker, { view, walkBox }: Shell): void {
    const px = mouse.x();
    const py = mouse.y();
    if (!drag && (!inRect(view, px, py) || inRect(walkBox, px, py))) return;
    const held = [mouse.LEFT, mouse.RIGHT, mouse.MIDDLE]
        .map((button) => ui.press('sceneView', view, button))
        .find((press) => press.held);
    if (!held) {
        drag = null;
        return;
    }
    if (!drag || held.pressed) drag = { x: 0, y: 0 };
    askPointer('move');
    const perPx = 1 / (WALK_ZOOM * Math.max(1, view.h));
    who.yaw = (who.yaw + (held.dragX - drag.x) * perPx) % (2 * Math.PI);
    who.pitch = clamp(who.pitch + (held.dragY - drag.y) * perPx, -MOST_PITCH, MOST_PITCH);
    drag.x = held.dragX;
    drag.y = held.dragY;
}

/** Where the keys walk to in a second: to the right, and ahead. */
function wayOfKeys(): { right: number; ahead: number } {
    const held = (...codes: number[]): number => (codes.some((code) => key.btn(code)) ? 1 : 0);
    const right = held(key.D) - held(key.A);
    const ahead = held(key.W, key.UP) - held(key.S, key.DOWN);
    const far = Math.hypot(right, ahead);
    if (far === 0) return { right, ahead };
    const speed = (SPEED * (held(key.LSHIFT, key.RSHIFT) ? RUN : 1)) / far;
    return { right: right * speed, ahead: ahead * speed };
}

/** They fell past the scene: put them back, and say why there was nothing under them. */
function putBack(who: SceneWalker): void {
    // From where the floor ends they are still over the blocks that let them through
    const [x, , z] = who.at;
    const through = !who.all && landing([x, who.stood[1] + 0.01, z], true) !== null;
    status(
        through
            ? `Fell through: what is there has no flag ${st.walkFlag}`
            : 'Nothing is under there: back to where you stood',
    );
    who.at = who.stood;
    who.shown = who.at[1];
    who.fall = 0;
}

/** Walk for a frame. `keys` is false while the keys are another's. */
export function updateWalk(shell: Shell, keys: boolean, dt: number): void {
    const who = st.sceneWalker;
    if (!who) return;
    const secs = Math.min(dt, MOST_DT);
    if (!key.btn(key.W)) fresh = false;
    const go = keys && !modKey() && !fresh;
    const { right, ahead } = go ? wayOfKeys() : { right: 0, ahead: 0 };

    hintOver(
        shell.view,
        'W A S D: walk  Drag: look round  Left and Right: turn  Shift: run  Space: jump  Esc: done',
    );
    if (keys) lookRound(who, shell);
    if (go) {
        who.yaw += ((key.btn(key.LEFT) ? 1 : 0) - (key.btn(key.RIGHT) ? 1 : 0)) * TURN * secs;
        if (key.btnp(key.SPACE) && who.ground) who.fall = -JUMP;
    }
    who.fall = Math.min(MOST_FALL, who.fall + GRAVITY * secs);
    const sinYaw = Math.sin(who.yaw);
    const cosYaw = Math.cos(who.yaw);
    const to = moved(
        who.at,
        [
            (cosYaw * right - sinYaw * ahead) * secs,
            -who.fall * secs,
            (-sinYaw * right - cosYaw * ahead) * secs,
        ],
        who.all,
    );
    if (!to) return;
    // Something was put where they stand, by UNDO or in the file: up on top of it
    if (to.wall && !to.ground && !fits(who.at, who.all)) {
        who.at = landing(who.at, who.all) ?? who.at;
        who.fall = 0;
        return;
    }
    who.at = [to.x, to.y, to.z];
    who.ground = to.ground;
    if (to.ground) {
        who.fall = 0;
        who.stood = who.at;
        who.shown += (to.y - who.shown) * (1 - Math.exp(-secs * 18));
    } else {
        if (to.roof) who.fall = Math.max(0, who.fall);
        who.shown = to.y;
    }
    const low = Math.min(...sceneParts().map((part) => part.bottom));
    if (to.y < low - UNDER) putBack(who);
}

// ─── What lies over the view ─────────────────────────────────────────────────

/** How wide the box is: two sizes, the flag and DONE. */
export function walkBoxW(): number {
    return (
        2 * kit.size.inner +
        ['Tall', 'Wide', 'Flag'].reduce((sum, label) => sum + kit.textW(label), 0) +
        2 * kit.stepperW(4) +
        kit.stepperW(2) +
        kit.buttonW('DONE') +
        9 * kit.size.gap
    );
}

/** Give them another size, if they have the room for it where they stand. */
function resize(tall: number, wide: number): void {
    const was = [st.walkTall, st.walkWide];
    st.walkTall = tall;
    st.walkWide = wide;
    const who = st.sceneWalker;
    if (!who || fits(who.at, who.all)) return;
    [st.walkTall, st.walkWide] = was;
    status(tall > was[0] ? 'No room here to be that tall' : 'No room here to be that wide');
}

/** Have another flag stop them. */
function stopBy(flag: number): void {
    st.walkFlag = flag;
    const who = st.sceneWalker;
    if (!who) return;
    const at = landing(who.at, false);
    who.all = at === null;
    if (who.all) sayNoFlag();
}

/** Draw the box over the view: how large they are, what stops them, and DONE. */
export function drawWalkBox({ walkBox }: Shell, disabled: boolean): void {
    const row = { ...walkBox, y: walkBox.y + 2, h: kit.size.ctrl };
    let x = walkBox.x + kit.size.inner;
    const number = (
        id: string,
        label: string,
        value: number,
        digits: number,
        opts: kit.StepperOpts,
    ): number | null => {
        const labelW = kit.textW(label);
        const wide = kit.stepperW(digits);
        kit.label({ ...row, x, w: labelW }, label, { kind: 'dim' });
        x += labelW + kit.size.gap;
        const res = kit.stepper(id, { ...row, x, w: wide }, value, { ...opts, disabled });
        x += wide + 2 * kit.size.gap;
        return res.changed ? res.value : null;
    };
    const side = { min: LEAST_SIDE, max: MOST_SIDE, step: 0.1, grain: 0.01 };

    kit.fill(walkBox, kit.theme.panel);
    const tall = number('sceneWalkTall', 'Tall', st.walkTall, 4, {
        ...side,
        name: 'How tall you are',
        tip: 'In cells, as h of scene.walk',
    });
    const wide = number('sceneWalkWide', 'Wide', st.walkWide, 4, {
        ...side,
        name: 'How wide you are',
        tip: 'In cells, as w of scene.walk',
    });
    const flag = number('sceneWalkFlag', 'Flag', st.walkFlag, 2, {
        min: 0,
        max: 15,
        name: 'What stops you',
        tip: 'Tiles with this flag, as f of scene.walk. Flags are set on the Sprites tab',
    });
    const done = kit.button('sceneWalkDone', { ...row, x, w: kit.buttonW('DONE') }, 'DONE', {
        name: 'Stop walking',
        key: 'Esc',
        disabled,
    });
    if (tall !== null) resize(tall, st.walkWide);
    if (wide !== null) resize(st.walkTall, wide);
    if (flag !== null) stopBy(flag);
    if (done.pressed) endWalk();
}
