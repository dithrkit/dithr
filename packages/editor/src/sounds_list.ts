// ─── The list of sounds ──────────────────────────────────────────────────────
//
// SOUNDS, the pane that the SFX tab and the Music tab share: every sound with
// its name, the mark of one the music uses, and its shape. The sound chosen is
// the same on both tabs.

import { UI_GREEN } from './config.js';
import { columnPane, foldW } from './fold_pane.js';
import type { Column } from './fold_pane.js';
import { hasNotes, sfxNames, sfxNumber, sfxPitches } from './sfx_data.js';
import { NUM_NOTES, NUM_SFX } from './sfx_notes.js';
import { heardSound } from './sfx_play.js';
import { nameClash } from './sound_names.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** A note of music, at the sounds that the music uses: six wide. */
export const MUSIC_MARK: kit.Icon = [
    [3, 0, 1],
    [3, 1, 2],
    [3, 2, 3],
    [3, 3, 1],
    [5, 3, 1],
    [3, 4, 1],
    [1, 5, 3],
    [0, 6, 4],
    [1, 7, 2],
];

/** The arrow at a sound that plays it, and the square that stops it: five by seven. */
const PLAY_MARK: kit.Icon = [
    [0, 0, 1],
    [0, 1, 2],
    [0, 2, 3],
    [0, 3, 4],
    [0, 4, 3],
    [0, 5, 2],
    [0, 6, 1],
];
const STOP_MARK: kit.Icon = [1, 2, 3, 4, 5].map((y) => [0, y, 5]);

/** What a press on SOUNDS asks for: a sound to choose or to hear, or to open the one chosen. */
export interface SoundsAsk {
    choose?: number;
    opened?: boolean;
    hear?: number;
}

/** The width of a sound's shape in its row, and its height. */
const SHAPE_W = NUM_NOTES;
const SHAPE_H = 8;

/** The least a shape's height stands for, in semitones: a step of one does not look like a leap. */
const SHAPE_SPAN = 12;

/** Draw a sound's shape, a dot for each note: its lowest at the foot, its highest at the top. */
function drawShape(pitches: number[], x: number, y: number, col: number): void {
    const played = pitches.filter((pitch) => pitch > 0);
    const low = Math.min(...played);
    const high = Math.max(...played);
    const span = Math.max(high - low, SHAPE_SPAN);
    // One flatter than that lies in the middle
    const base = low - (span - (high - low)) / 2;

    pitches.forEach((pitch, note) => {
        if (pitch === 0) return;
        const up = Math.round(((pitch - base) / span) * (SHAPE_H - 1));
        gfx.pset(x + note, y + SHAPE_H - 1 - up, col);
    });
}

/** How the pane differs between the tabs, and the column of the tab it is at the head of. */
export interface SoundsOpts extends Column {
    /** The list's id. */
    list: string;
    /** Each sound has an arrow that plays it; its press is `<list>:hear:<n>`. */
    hear?: boolean;
    /** Room left free under the list. */
    foot?: number;
    disabled: boolean;
}

/** Draw SOUNDS in a pane `id`. */
export function drawSounds(id: string, rect: DithrRect, opts: SoundsOpts): SoundsAsk {
    const { disabled } = opts;
    const { body } = columnPane(id, rect, 'SOUNDS', opts, { disabled });
    const inMusic = new Set(st.musPatterns?.flatMap((pattern) => pattern.ch));
    const ask: SoundsAsk = {};
    const used = { x: body.x, y: rect.y, w: body.w - foldW(opts), h: kit.size.title };
    const numberAt = opts.hear ? 11 : 2;

    let count = 0;
    for (let i = 0; i < NUM_SFX; i++) if (hasNotes(i)) count++;
    kit.label(used, `${count} of ${NUM_SFX}`, { kind: 'dim', align: 'right' });
    const list = kit.list(
        opts.list,
        { ...body, h: body.h - (opts.foot ?? 0) },
        NUM_SFX,
        st.sfxSel,
        (row, at, state) => {
            const full = hasNotes(row);
            const quiet = state.chosen ? kit.theme.onText : kit.theme.textDim;
            const numberCol = full || sfxNames[row] ? quiet : kit.theme.textOff;
            const shapeX = at.x + at.w - SHAPE_W - 2;
            const nameX = at.x + numberAt + kit.textW('000 ');
            const hidden = nameClash('sfx', row)?.hidden;

            if (opts.hear && full) {
                const box = { x: at.x, y: at.y, w: numberAt - 1, h: at.h };
                const playing = heardSound() === row;
                const res = kit.control(`${opts.list}:hear:${row}`, box, {
                    name: playing ? 'Stop it' : 'Hear it',
                    disabled,
                });
                const col = playing ? UI_GREEN : res.hover ? kit.theme.onText : quiet;
                const mark = playing ? STOP_MARK : PLAY_MARK;
                kit.drawRuns(mark, at.x + 3, at.y + ((at.h - 7) >> 1), col);
                if (res.pressed) ask.hear = row;
            }
            kit.label(
                { x: at.x + numberAt, y: at.y, w: nameX - at.x - numberAt, h: at.h },
                sfxNumber(row),
                { col: state.chosen ? kit.theme.onText : numberCol },
            );
            kit.label(
                { x: nameX, y: at.y, w: shapeX - 8 - nameX, h: at.h },
                sfxNames[row],
                // One that a cart does not get by its name, as another has it too
                { col: state.chosen ? kit.theme.onText : hidden ? kit.theme.warning : undefined },
            );
            if (inMusic.has(row)) kit.drawRuns(MUSIC_MARK, shapeX - 8, at.y + 2, UI_GREEN);
            if (!full) return;
            drawShape(sfxPitches(row), shapeX, at.y + ((at.h - SHAPE_H) >> 1), quiet);
        },
        { disabled },
    );
    if (list.opened) ask.opened = true;
    if (list.changed) ask.choose = list.chosen;
    // The arrows are the tab's, not the list's
    if (kit.focus() === opts.list) kit.setFocus(null);
    return ask;
}
