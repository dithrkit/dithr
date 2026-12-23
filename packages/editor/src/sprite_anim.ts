// ─── The ANIMATION and PREVIEW panes ─────────────────────────────────────────
//
// Along the foot of the sprite tab. ANIMATION has the frames, from one sprite
// to another, how fast they play and whether they go round, and each frame as
// a picture: a press on one chooses its sprite. PREVIEW plays them, or shows
// the sprite chosen while nothing plays. The two fold away together.
//
// An animation here is for looking at: a game plays its frames from its code.
// Nothing of it is saved in the project.

import { st } from './state.js';
import { tileH, tileW } from './helpers.js';
import { beginContent, clipRect, endContent } from './layout.js';
import { DOWN_ICON, UP_ICON } from './panel.js';
import { paneRow } from './pane_layout.js';
import { sheetCols } from './sheet_strip.js';
import {
    fitBlock,
    frameList,
    frameOfStep,
    frameOn,
    nextBlock,
    prevBlock,
    roundSteps,
} from './sprite_frames.js';
import { animFolded, blocks } from './sprite_layout.js';
import { ICONS } from './icons.js';
import * as kit from '../../sdk/uikit/index.js';

/** How many frames Play gives an animation that has only one. */
const FRAMES_FIRST = 4;

/** A frame's picture, the space after it, and the most the preview's is. */
const THUMB = 40;
const THUMB_GAP = 6;
const PREVIEW_PIC = 56;

/** The width of the labels before the steppers, and of the controls beside the frames. */
const LABEL_W = 46;
const CONTROLS_W = 196;

/** The most frames a second. */
const FPS_MAX = 60;

/** How far the row of frames is scrolled, in pixels. */
let scroll = 0;

/** The sprites that the animation's frames start at. */
export function animFrames(): number[] {
    return frameList(st.sprAnimFrom, st.sprAnimTo, blocks());
}

/** Keep the frames on the sheet, whose size or whose block's may have changed. */
export function fitAnim(): void {
    const sheet = blocks();
    st.sprAnimFrom = fitBlock(st.sprAnimFrom, sheet);
    st.sprAnimTo = Math.max(st.sprAnimFrom, fitBlock(st.sprAnimTo, sheet));
}

/** Which frame plays now. */
function frameNow(count: number): number {
    return Math.min(frameOfStep(st.sprAnimFrame, count), count - 1);
}

/** Start the animation from its first frame, or stop it. */
export function toggleAnim(): void {
    st.sprAnimPlay = !st.sprAnimPlay;
    st.sprAnimFrame = 0;
    st.sprAnimTimer = 0;
    if (st.sprAnimPlay && animFrames().length < 2) {
        // One frame is no animation: the sprite chosen and those after it
        st.sprAnimFrom = st.sprSel;
        st.sprAnimTo = frameOn(st.sprSel, FRAMES_FIRST - 1, blocks());
    }
}

/** Make the sprite chosen the first frame, or the last. The two change places to stay in order. */
export function setAnimEnd(last: boolean): void {
    if (last) st.sprAnimTo = st.sprSel;
    else st.sprAnimFrom = st.sprSel;
    if (st.sprAnimFrom > st.sprAnimTo) {
        [st.sprAnimFrom, st.sprAnimTo] = [st.sprAnimTo, st.sprAnimFrom];
    }
    st.sprAnimFrame = 0;
}

/** Play the animation on by `dt` seconds. */
export function stepAnim(dt: number): void {
    if (!st.sprAnimPlay) return;
    const interval = 1 / st.sprAnimFps;

    st.sprAnimTimer += dt;
    if (st.sprAnimTimer < interval) return;
    // After a long frame it goes on from here: it does not run to catch up
    st.sprAnimTimer = Math.min(st.sprAnimTimer - interval, interval);
    st.sprAnimFrame++;
    if (st.sprAnimFrame < roundSteps(animFrames().length, st.sprAnimBack, st.sprAnimLoop)) return;
    st.sprAnimFrame = 0;
    if (!st.sprAnimLoop) st.sprAnimPlay = false;
}

/** Draw the block of sprites at `index` in `pic`, in the project's colours, cut to `room`. */
function drawBlock(index: number, pic: DithrRect, room: DithrRect): void {
    const cols = Math.max(1, sheetCols());
    beginContent(clipRect(pic, room));
    gfx.sspr(
        (index % cols) * tileW(),
        Math.floor(index / cols) * tileH(),
        st.sprSizeW * tileW(),
        st.sprSizeH * tileH(),
        pic.x,
        pic.y,
        pic.w,
        pic.h,
    );
    endContent();
}

/** The largest picture of the block chosen, at a whole zoom, in the middle of a square at `x`, `y`. */
function fitted(x: number, y: number, side: number, most: number): DithrRect {
    const wide = st.sprSizeW * tileW();
    const tall = st.sprSizeH * tileH();
    const zoom = Math.min(most, Math.floor(side / Math.max(wide, tall)));
    // Larger than the square at 1x: shrunk into it
    const scale = zoom >= 1 ? zoom : side / Math.max(wide, tall);
    const w = Math.max(1, Math.floor(wide * scale));
    const h = Math.max(1, Math.floor(tall * scale));
    return { x: x + ((side - w) >> 1), y: y + ((side - h) >> 1), w, h };
}

/** The steppers and the switches at the left of ANIMATION. */
function drawControls(body: DithrRect, disabled: boolean): void {
    const sheet = blocks();
    const last = fitBlock(sheet.cols * sheet.rows - 1, sheet);
    const digits = Math.max(3, `${last}`.length);
    const wide = kit.stepperW(digits);
    const high = kit.size.ctrl;
    const gap = kit.size.gap;
    let top = body.y;

    /** One end of the frames. A press moves it a frame. */
    const end = (
        id: string,
        left: number,
        value: number,
        limits: { min: number; max: number },
        move: (value: number, steps: number) => number,
        name: string,
    ) =>
        kit.stepper(id, { x: left, y: top, w: wide, h: high }, value, {
            ...limits,
            big: 1,
            move,
            name,
            disabled,
        });

    let row = kit.formRow(paneRow(body, top), 'Frames', LABEL_W);
    const from = end(
        'sprAnimFrom',
        row.x,
        st.sprAnimFrom,
        { min: 0, max: st.sprAnimTo },
        (value, steps) => (steps > 0 ? nextBlock(value, sheet) : prevBlock(value, sheet)),
        'First frame',
    );
    const toX = row.x + wide + gap;
    kit.label({ x: toX, y: top, w: kit.textW('to'), h: high }, 'to', { kind: 'dim' });
    const to = end(
        'sprAnimTo',
        toX + kit.textW('to') + gap,
        st.sprAnimTo,
        { min: st.sprAnimFrom, max: last },
        (value, steps) => {
            // From the last frame up to the end, which is after it when typed inside a block
            const frames = frameList(st.sprAnimFrom, value, sheet);
            const at = frames.length - 1;
            if (steps > 0) return nextBlock(frames[at], sheet);
            return frames[Math.max(0, at - 1)] ?? value;
        },
        'Last frame',
    );
    if (from.changed) st.sprAnimFrom = Math.min(from.value, st.sprAnimTo);
    if (to.changed) st.sprAnimTo = Math.max(to.value, st.sprAnimFrom);
    if (from.changed || to.changed) {
        fitAnim();
        st.sprAnimFrame = 0;
    }

    top += high + gap;
    row = kit.formRow(paneRow(body, top), 'FPS', LABEL_W);
    const fps = kit.stepper(
        'sprAnimFps',
        { x: row.x, y: top, w: kit.stepperW(digits), h: high },
        st.sprAnimFps,
        {
            min: 1,
            max: FPS_MAX,
            name: 'Frames a second',
            key: '[ and ]',
            does: 'Frames slower · faster',
            disabled,
        },
    );
    if (fps.changed) st.sprAnimFps = fps.value;

    top += high + gap + 2;
    const label = st.sprAnimPlay ? 'STOP' : 'PLAY';
    const playOpts: kit.ButtonOpts = {
        kind: st.sprAnimPlay ? 'danger' : 'accent',
        icon: st.sprAnimPlay ? ICONS.stop : ICONS.play,
        key: 'Space',
        does: 'Play the animation, or stop it',
        tip: st.sprAnimPlay ? 'Stop the animation' : 'Play the frames in PREVIEW',
        disabled,
    };
    let left = body.x;
    const place = (wideAs: number) => {
        const rect = { x: left, y: top, w: wideAs, h: high };
        left += wideAs + gap;
        return rect;
    };
    if (kit.button('sprAnimPlay', place(kit.buttonW('PLAY', playOpts)), label, playOpts).pressed) {
        toggleAnim();
    }
    const loop = kit.toggle('sprAnimLoop', place(kit.buttonW('LOOP')), 'LOOP', st.sprAnimLoop, {
        tip: 'Play round and round, and not once',
        disabled,
    });
    if (loop.changed) st.sprAnimLoop = loop.value;
    const back = kit.toggle(
        'sprAnimBack',
        place(kit.buttonW('BACK AND FORTH')),
        'BACK AND FORTH',
        st.sprAnimBack,
        { tip: 'From the last frame, go back through them to the first', disabled },
    );
    if (back.changed) {
        st.sprAnimBack = back.value;
        st.sprAnimFrame = 0;
    }
}

/**
 * The frames as pictures, with their numbers, and the place to add one. A
 * press on a frame gives its sprite, or null.
 */
function drawFrames(room: DithrRect, frames: number[], disabled: boolean): number | null {
    const pitch = THUMB + THUMB_GAP;
    const next = frameOn(frames[frames.length - 1], 1, blocks());
    const more = next > st.sprAnimTo;
    const cells = frames.length + (more ? 1 : 0);
    const content = cells * pitch - THUMB_GAP;
    const bar = { x: room.x, y: room.y + room.h - kit.size.bar, w: room.w, h: kit.size.bar };
    const view = { x: room.x, y: room.y, w: room.w, h: room.h - kit.size.bar };
    const lit = st.sprAnimPlay ? frameNow(frames.length) : frames.indexOf(st.sprSel);
    const numberY = room.y + THUMB + 3;
    let picked: number | null = null;

    if (content > room.w) {
        let thumb: DithrRect | null = null;
        if (disabled || kit.blocked()) {
            scroll = Math.min(scroll, content - room.w);
        } else {
            const res = ui.scroll('sprFramesScroll', view, scroll, {
                dir: 'row',
                size: room.w,
                content,
                step: pitch,
                bar,
                minThumb: 8,
            });
            scroll = res.pos;
            thumb = res.thumb;
        }
        kit.fill(bar, kit.theme.raised);
        if (thumb) kit.fill(thumb, kit.theme.held);
    } else {
        scroll = 0;
    }

    kit.clipPush(view);
    for (let at = Math.floor(scroll / pitch); at < cells; at++) {
        const left = room.x + at * pitch - scroll;
        if (left >= room.x + room.w) break;
        const box = { x: left, y: room.y, w: THUMB, h: THUMB };
        const under = { x: left - 3, y: numberY, w: THUMB + 6, h: kit.size.line };
        if (at === frames.length) {
            // Not a frame yet: a press makes it one
            const add = kit.control('sprFrameAdd', box, { name: 'Add a frame', disabled });
            const col = add.hover && !disabled ? kit.theme.text : kit.theme.textDim;
            gfx.fillp(0xa5a5);
            kit.edge(box, col);
            gfx.fillp(0);
            kit.label(box, '+', { align: 'center', col });
            kit.label(under, 'add', { align: 'center', kind: 'dim' });
            if (add.pressed) {
                st.sprAnimTo = next;
                // It stays in view, with the place for the one after it
                scroll = Math.max(0, content + pitch - room.w);
            }
            continue;
        }
        const index = frames[at];
        const res = kit.control(`sprFrame:${at}`, box, { name: `Sprite ${index}`, disabled });
        const inner = { x: box.x + 1, y: box.y + 1, w: THUMB - 2, h: THUMB - 2 };
        kit.fill(box, kit.theme.back);
        drawBlock(index, fitted(inner.x, inner.y, inner.w, 8), clipRect(inner, view));
        const hot = res.hover && !disabled;
        kit.edge(box, at === lit ? kit.theme.text : hot ? kit.theme.textDim : kit.theme.edge);
        kit.label(under, `${index}`, { align: 'center', kind: at === lit ? 'plain' : 'dim' });
        if (res.pressed) picked = index;
    }
    kit.clipPop();
    return picked;
}

/** Draw ANIMATION in `rect`, and take its presses: the sprite of a frame pressed, or null. */
export function drawAnimation(rect: DithrRect, disabled: boolean): number | null {
    const { body } = kit.pane('sprAnim', rect, 'ANIMATION');
    const frames = animFrames();
    const count = `${frames.length} frame${frames.length === 1 ? '' : 's'}`;
    const countW = kit.textW(count);

    kit.label(
        { x: rect.x + rect.w - kit.size.inner - countW, y: rect.y, w: countW, h: kit.size.title },
        count,
        { kind: 'dim' },
    );
    if (animFolded()) return null;
    drawControls(body, disabled);
    const left = body.x + CONTROLS_W + kit.size.group;
    return drawFrames(
        { x: left, y: body.y, w: body.x + body.w - left, h: body.h },
        frames,
        disabled,
    );
}

/** Draw PREVIEW in `rect`: the animation as it plays, or the sprite chosen. */
export function drawPreview(rect: DithrRect, disabled: boolean): void {
    const folded = animFolded();
    const pane = kit.pane('sprPreview', rect, 'PREVIEW', {
        after: [
            {
                id: 'fold',
                icon: folded ? UP_ICON : DOWN_ICON,
                name: folded ? 'Show the animation' : 'Hide the animation',
                // Folded for want of room: the arrow has nothing to do
                disabled: disabled || (folded && !st.animShut),
            },
        ],
    });
    if (pane.pressed === 'fold') st.animShut = !st.animShut;
    if (folded) return;

    const { body } = pane;
    const frames = animFrames();
    const at = st.sprAnimPlay ? frameNow(frames.length) : frames.indexOf(st.sprSel);
    const index = st.sprAnimPlay ? frames[at] : st.sprSel;
    const box = { x: body.x, y: body.y, w: PREVIEW_PIC, h: PREVIEW_PIC };
    const text = { x: box.x + box.w + kit.size.inner, w: body.w - box.w - kit.size.inner, h: 12 };

    kit.fill(box, kit.theme.back);
    drawBlock(index, fitted(box.x, box.y, PREVIEW_PIC, 4), box);
    kit.label(
        { ...text, y: body.y },
        at >= 0 ? `frame ${at + 1} of ${frames.length}` : `sprite ${index}`,
    );
    kit.label({ ...text, y: body.y + kit.size.line }, st.sprAnimPlay ? 'playing' : 'stopped', {
        kind: 'dim',
    });
}
