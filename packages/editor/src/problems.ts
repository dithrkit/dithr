// ─── Problems ────────────────────────────────────────────────────────────────
//
// What the last build and the last type check found wrong: the errors and
// warnings among the console's `build` and `types` messages (console_panel.ts),
// after the files that cart.json names and that are not there (cart_files.ts).
// A new build or check replaces the last one's, so the list is always the
// current state. After them come the names in the code that nothing has, and
// the problems of the maps and the music, which have a place on a tab and no
// line of a file (asset_checks.ts). The
// PROBLEMS page of the panel lists them (panel.ts), the status bar counts
// them, and F8 and Shift+F8 step through them from any tab: each step goes to
// the problem's place.

import { st } from './state.js';
import { TAB_CODE } from './config.js';
import { assetProblems } from './asset_checks.js';
import type { AssetProblem } from './asset_checks.js';
import { openFile } from './buffer.js';
import { markOf } from './code_marks.js';
import { consoleEntries, consoleStamp, placeOf } from './console_panel.js';
import { missingFiles } from './cart_files.js';
import { fileExists, normalPath } from './fileio.js';
import { filesFocused } from './files_pane.js';
import { clamp, ensureVisible, modKey, resetBlink, snapCol, status } from './helpers.js';
import { drawLeftOut, filterStamp, lists } from './panel_filter.js';
import * as kit from '../../sdk/uikit/index.js';
import { jumpMade } from './way_back.js';

/** The longest place a row shows whole, in characters: longer ones are cut. */
const PLACE_CHARS = 32;

/** Between a row's edge and its mark, and between its parts. */
const ROW_PAD = 4;

/** A problem: a message of the build, the type check or the editor, or one of an asset. */
export type Problem = DevMessage | AssetProblem;

/** Whether a problem is an asset's, which has a place of its own to go to. */
function ofAsset(msg: Problem): msg is AssetProblem {
    return 'go' in msg;
}

/** What a problem is in, as its row names it: the tab of an asset, CART for cart.json, CODE. */
export function kindOf(msg: Problem): string {
    if (ofAsset(msg)) return msg.kind;
    if (!msg.file) return '';
    return msg.file === 'cart.json' ? 'CART' : 'CODE';
}

/** Where a problem is, as its row says it. */
export function placeText(msg: Problem): string {
    return ofAsset(msg) ? msg.place : placeOf(msg);
}

/** The widest of the kinds, in characters. */
const KIND_CHARS = 5;

/** The list, its counts and its widest place, made again only when what it is made from changes. */
let found: Problem[] = [];
let broken: DevMessage[] = [];
let counted = { errors: 0, warnings: 0 };
let placeChars = 0;
let foundStamp = '';

/** The problem last gone to, while it is still listed. */
let current: Problem | null = null;

/** Make the list again if the console's messages changed, or the files that are missing. */
function refresh(): void {
    const { list, stamp: looks } = missingFiles();
    const assets = assetProblems();
    const stamp = `${consoleStamp()}/${looks}/${assets.stamp}`;
    if (stamp === foundStamp) return;
    foundStamp = stamp;
    found = [];
    broken = [];
    counted = { errors: 0, warnings: 0 };
    placeChars = 0;
    const add = (msg: Problem): void => {
        found.push(msg);
        if (msg.level === 'error') counted.errors++;
        else counted.warnings++;
        placeChars = Math.max(placeChars, placeText(msg).length);
    };
    for (const msg of [...list, ...consoleEntries()]) {
        if (!list.includes(msg) && msg.source !== 'build' && msg.source !== 'types') continue;
        if (msg.level !== 'error' && msg.level !== 'warning') continue;
        add(msg);
        if (msg.source === 'build' && msg.level === 'error') broken.push(msg);
    }
    assets.list.forEach(add);
    placeChars = Math.min(placeChars, PLACE_CHARS);
    if (current !== null && !found.includes(current)) current = null;
}

/** The problems, in the order they were found. */
export function problems(): readonly Problem[] {
    refresh();
    return found;
}

/** The errors of the last build: with any, there is no new code for the game to play. */
export function buildErrors(): readonly DevMessage[] {
    refresh();
    return broken;
}

/** How many of them are errors, and how many warnings. */
export function problemCounts(): { errors: number; warnings: number } {
    refresh();
    return counted;
}

/** Where the problem last gone to is in the list, or -1. */
export function problemAt(): number {
    refresh();
    return current === null ? -1 : found.indexOf(current);
}

/**
 * Show the place a message names: its file on the code tab, at its line and
 * column. False, with a status message, when the file is not there to open.
 */
export function goToPlace(msg: DevMessage): boolean {
    if (!msg.file) return false;
    jumpMade();
    // One file has one name, however the message spells it: it is opened once
    const path = normalPath(msg.file);
    if (!fileExists(path)) {
        status(`${path} is not a file of this project`, 4);
        return false;
    }
    // The code shows, with nothing over it
    st.activeTab = TAB_CODE;
    mouse.show();
    st.helpOverlay = false;
    // ... and the keys, if the tree of files had them
    if (filesFocused()) kit.setFocus(null);
    openFile(path);
    if (st.fname !== path) return false;
    if (msg.line) {
        // Where the edits since it was found have put it
        const mark = markOf(msg);
        const at = mark
            ? { line: mark.line, col: mark.col + mark.into }
            : { line: msg.line - 1, col: (msg.col ?? 1) - 1 };
        st.cy = clamp(at.line, 0, st.buf.length - 1);
        st.cx = snapCol(st.buf[st.cy], clamp(at.col, 0, st.buf[st.cy].length));
        st.anchor = null;
        ensureVisible();
        resetBlink();
    }
    return true;
}

/** Go to a problem of the list: its place, and its text on the status bar. */
export function showProblem(at: number): void {
    const all = problems();
    const msg = all[at];
    if (msg === undefined) return;
    current = msg;
    jumpMade();
    // One with no place is only named
    if (ofAsset(msg) ? !msg.go() : msg.file && !goToPlace(msg)) return;
    status(`${at + 1} of ${all.length}: ${msg.text.split('\n')[0]}`, 6);
}

/** Go to the next problem (1) or the one before (-1), round the ends of the list. */
export function stepProblem(dir: number): void {
    const count = problems().length;
    const at = problemAt();
    if (count === 0) {
        status('No problems');
        return;
    }
    if (at < 0) showProblem(dir > 0 ? 0 : count - 1);
    else showProblem((at + dir + count) % count);
}

/** An arrow pressed with Alt is still down, or came up in the last frame. */
let arrowTaken = false;

/**
 * F8 goes to the next problem and Shift+F8 to the one before, as Alt+Down and
 * Alt+Up do. True when they have this frame's keys: an arrow pressed
 * with Alt is theirs until it has come up, and moves nothing on the tab.
 */
export function updateProblemKeys(): boolean {
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const alt = key.btn(key.LALT) || key.btn(key.RALT);

    if (key.btnp(key.F8)) {
        stepProblem(shift ? -1 : 1);
        return true;
    }
    const mine = arrowTaken;
    if (mine) kit.takeArrows();
    // A key can repeat once more in the frame it comes up: that one is taken too
    if (!key.btn(key.DOWN) && !key.btn(key.UP)) arrowTaken = false;
    // A menu that is open has the arrows
    if (!alt || shift || modKey() || kit.overlayOpen()) return mine;
    const down = key.btnp(key.DOWN);
    if (!down && !key.btnp(key.UP)) return mine;
    stepProblem(down ? 1 : -1);
    arrowTaken = true;
    kit.takeArrows();
    return true;
}

/** The problems the page lists, as their places among all of them: its funnel leaves some out. */
let listed: number[] = [];
let listedFrom = '';

/** Where each problem that the page lists is among all of them. */
export function problemsListed(): readonly number[] {
    const all = problems();
    const from = `${foundStamp}/${filterStamp()}`;

    if (from !== listedFrom) {
        listedFrom = from;
        listed = [];
        all.forEach((msg, at) => {
            if (lists('problems', msg)) listed.push(at);
        });
    }
    return listed;
}

/** Draw the list of problems in `rect`, and go to the one that is pressed. */
export function drawProblemList(rect: DithrRect, disabled: boolean): void {
    const all = problems();
    const rows = problemsListed();
    const placeW = placeChars * kit.charW();
    const kindW = KIND_CHARS * kit.charW();

    if (rows.length === 0) {
        kit.fill(rect, kit.theme.back);
        if (all.length > 0) {
            drawLeftOut('problems', rect, all.length, 'problem', disabled);
        } else if (rect.h >= 2 * kit.size.line) {
            kit.emptyState('problemsNone', rect, 'No problems', {
                tone: 'good',
                detail: 'What a build or a type check finds wrong is listed here, files that are missing, and what is wrong in the maps and the music',
            });
        }
        return;
    }
    const res = kit.list(
        'problems',
        rect,
        rows.length,
        rows.indexOf(problemAt()),
        (row, box, state) => {
            const msg = all[rows[row]];
            const bad = msg.level === 'error';
            const col = bad ? kit.theme.error : kit.theme.warning;
            const place = placeText(msg);
            const markY = box.y + ((box.h - kit.MARK_W) >> 1);
            let left = box.x + ROW_PAD;

            // The one last gone to is marked with a fill its colour reads on
            if (state.chosen) kit.fill(box, kit.theme.over);
            kit.drawRuns(bad ? kit.ERROR_MARK : kit.WARNING_MARK, left, markY, col);
            left += kit.MARK_W + ROW_PAD;
            kit.label({ x: left, y: box.y, w: kindW, h: box.h }, kindOf(msg), { kind: 'dim' });
            left += kindW + 2 * kit.charW();
            if (place) {
                kit.label({ x: left, y: box.y, w: placeW, h: box.h }, place, {
                    kind: 'link',
                    col,
                });
            }
            if (placeW > 0) left += placeW + 2 * kit.charW();
            kit.label(
                { x: left, y: box.y, w: box.x + box.w - ROW_PAD - left, h: box.h },
                msg.text.replace(/\s*\n\s*/g, ' '),
                { col },
            );
        },
        { disabled },
    );
    // The keys stay the code's: the list is stepped through with F8
    if (kit.focus() === 'problems') kit.setFocus(null);
    if (res.pressed !== null) showProblem(rows[res.pressed]);
}
