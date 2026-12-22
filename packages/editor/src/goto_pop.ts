// ─── GO TO ───────────────────────────────────────────────────────────────────
//
// Mod+P, on every tab and over the settings: a pop-up that finds a thing of
// the project by its name, and goes to it. What is typed is looked for in the
// names of the functions, classes and types of every file of code (what the
// outline lists) and of the files; a number is a line of the file the code
// shows, too. Each row says the tab it goes to, the name, with what was
// typed lit, and where the thing is. Up and Down choose a row, Enter or a
// press goes there, and Esc closes. How names match is goto_find.ts.

import { openFile } from './buffer.js';
import { TAB_CODE, TAB_NAMES } from './config.js';
import { projectFiles } from './files_pane.js';
import { findNamed, matchAt, Named, numberIn } from './goto_find.js';
import { CODE_FILE, goTo } from './outline_pane.js';
import { OutlineEntry, outlineOf } from './outline_text.js';
import { linesOf, textStamp } from './project_text.js';
import { toggleSettings } from './settings_screen.js';
import { showTab } from './shell.js';
import { st } from './state.js';
import { askWith } from './tab_ask.js';
import * as kit from './uikit/index.js';

/** A thing GO TO can go to: a line of a file. A whole file is at line -1. */
export interface Place extends Named {
    where: string;
    path: string;
    line: number;
}

/** Files of the tools, whose declarations are not the game's: as the completion leaves them out. */
const TOOL_FILE = /\.config\.[cm]?[jt]s$/i;

/** Files that are not text, which the code would show as noise: as the search leaves them out. */
const NOT_TEXT = /\.(png|jpe?g|gif|bmp|ico|wav|ogg|mp3|ttf|otf|zip|dithr|wasm|bin|pdf)$/i;

const POP_ID = 'goto';
const FIELD_ID = 'goto:field';
const LIST_ID = 'goto:list';

/** The pop-up's size, when the window has room for it. */
const POP_W = 440;
const POP_H = 262;

/** The column of the tab's name, and the room between a name and where it is. */
const TAG_W = 58;
const WHERE_GAP = 12;

/** The most rows listed: the count says how many there are. */
const MOST_ROWS = 200;

/** What is typed, the rows it finds, and the one chosen. */
let text = '';
let found: Place[] = [];
let chosen = 0;
let open = false;

/** The files' text the rows were found in: when it changes, they are found again. */
let stamp = -1;

/** The outline of each file read from disk, by its lines: those change when the file does. */
const outlines = new WeakMap<readonly string[], OutlineEntry[]>();

/** The name of a file without its folder, and its folder with a slash, or '' at the top. */
function fileName(path: string): string {
    return path.slice(path.lastIndexOf('/') + 1);
}
function folderOf(path: string): string {
    return path.slice(0, path.lastIndexOf('/') + 1);
}

/** Every thing of the code that has a name: the declarations of each file of code, then the files. */
function codePlaces(): Place[] {
    const places: Place[] = [];
    const files = projectFiles();

    textStamp();
    for (const path of files) {
        if (!CODE_FILE.test(path) || TOOL_FILE.test(path)) continue;
        const lines = linesOf(path);
        if (lines === null) continue;
        // An open file's lines are edited where they are
        const edited = path === st.fname || st.openFiles.some((file) => file.path === path);
        let list = edited ? undefined : outlines.get(lines);
        if (!list) {
            list = outlineOf(lines);
            if (!edited) outlines.set(lines, list);
        }
        for (const entry of list) {
            places.push({
                tab: TAB_CODE,
                name: entry.name,
                where: `${fileName(path)}:${entry.line + 1}`,
                path,
                line: entry.line,
            });
        }
    }
    for (const path of files) {
        if (NOT_TEXT.test(path)) continue;
        places.push({ tab: TAB_CODE, name: fileName(path), where: folderOf(path), path, line: -1 });
    }
    return places;
}

/** A line of the file the code shows, when the text is its number. */
function linePlace(): Place | null {
    const number = numberIn(text);
    const lines = st.fname ? linesOf(st.fname) : null;

    if (number === null || number < 1 || !lines || number > lines.length) return null;
    return {
        tab: TAB_CODE,
        name: `line ${number}`,
        where: fileName(st.fname),
        path: st.fname,
        line: number - 1,
    };
}

/**
 * Find what the text names again: the best is chosen, at the top of the list.
 * With `keep`, because the files changed while the text did not, the row
 * chosen stays where it was, as far as there are rows.
 */
function find(keep = false): void {
    const line = linePlace();

    found = findNamed(codePlaces(), text);
    if (line) found.unshift(line);
    stamp = textStamp();
    if (keep) {
        chosen = Math.max(0, Math.min(chosen, Math.min(found.length, MOST_ROWS) - 1));
        return;
    }
    chosen = 0;
    kit.scrollTo(LIST_ID, 0);
}

/** Go to a place, and close. */
function goToPlace(place: Place): void {
    open = false;
    if (st.settingsOpen) toggleSettings();
    showTab(place.tab);
    if (place.path !== st.fname) openFile(place.path);
    // A file that could not be read is said so on the bar
    if (st.fname !== place.path) return;
    if (place.line >= 0) goTo(place.line);
}

/** Draw a row: the tab, the name with the text lit in it, and where the thing is. */
function drawRow(place: Place, rect: DithrRect, lit: boolean): void {
    const midY = kit.textMid(rect.y, rect.h);
    const nameX = rect.x + 3 + TAG_W;
    const right = rect.x + rect.w - 4;
    const room = right - nameX;
    const where = kit.cutText(place.where, Math.max(0, room - kit.textW(place.name) - WHERE_GAP));
    const whereW = kit.textW(where);
    const name = kit.cutText(place.name, room - (whereW > 0 ? whereW + WHERE_GAP : 0));
    const hit = matchAt(name, text);
    const col = lit ? kit.theme.onText : kit.theme.text;

    kit.print(TAB_NAMES[place.tab], rect.x + 3, midY, kit.theme.textDim);
    if (hit) {
        const before = name.slice(0, hit.at);
        const match = name.slice(hit.at, hit.at + hit.len);
        kit.print(before, nameX, midY, col);
        kit.print(match, nameX + kit.textW(before), midY, kit.theme.value);
        kit.print(name.slice(hit.at + hit.len), nameX + kit.textW(before + match), midY, col);
    } else {
        kit.print(name, nameX, midY, col);
    }
    kit.print(where, right - whereW, midY, kit.theme.textDim);
}

/** Up, Down, Page Up and Page Down choose a row while the field has the keys. */
function chooseWithKeys(page: number): void {
    const last = Math.min(found.length, MOST_ROWS) - 1;
    let next = chosen;

    if (key.btnr(key.UP)) next--;
    if (key.btnr(key.DOWN)) next++;
    if (key.btnr(key.PAGEUP)) next -= page;
    if (key.btnr(key.PAGEDOWN)) next += page;
    chosen = Math.max(0, Math.min(last, next));
}

/** Draw the pop-up and take its keys; true once it is closed. */
function draw(): boolean {
    const wide = Math.min(POP_W, sys.width() - 16);
    const tall = Math.min(POP_H, sys.height() - 16);
    let place: Place | null = null;
    let closed = false;

    const res = kit.popup(POP_ID, 'GO TO', wide, tall, (body) => {
        const line = kit.size.line;
        const field = { x: body.x, y: body.y, w: body.w, h: kit.size.ctrl };
        const headY = field.y + field.h + kit.size.gap;
        const listY = headY + line;
        const rows = { x: body.x, y: listY, w: body.w, h: Math.max(line, body.y + body.h - listY) };

        if (kit.focus() !== FIELD_ID) kit.setFocus(FIELD_ID, true);
        const typed = kit.textField(FIELD_ID, field, text, {
            hint: 'A function, a file, or a line number',
            keepKeys: true,
        });
        if (typed.cancelled) {
            closed = true;
            return;
        }
        if (typed.text !== text) {
            text = typed.text;
            find();
        } else if (text.trim() !== '' && textStamp() !== stamp) {
            // A file changed on disk, or was read again, while the pop-up is open
            find(true);
        }
        chooseWithKeys(Math.max(1, Math.floor(rows.h / line) - 1));

        let head = 'Functions, files and lines of the code, by name';
        if (text.trim() !== '') head = found.length > 0 ? `${found.length} found` : 'Nothing found';
        kit.label({ x: body.x, y: headY, w: body.w, h: line }, head, { kind: 'dim' });

        const count = Math.min(found.length, MOST_ROWS);
        const list = kit.list(LIST_ID, rows, count, count > 0 ? chosen : -1, (at, rect, look) =>
            drawRow(found[at], rect, look.chosen),
        );
        if (list.chosen !== chosen && list.chosen >= 0) chosen = list.chosen;
        if (list.clicked !== null) place = found[list.clicked];
        else if (typed.entered && count > 0) place = found[chosen];
        else if (typed.entered && text.trim() === '') closed = true;
    });
    if (place) {
        goToPlace(place);
        return true;
    }
    return closed || res.closed;
}

/** Open GO TO, empty. */
export function openGoto(): void {
    text = '';
    found = [];
    chosen = 0;
    stamp = -1;
    open = true;
    askWith(draw, () => {
        open = false;
        kit.setFocus(null);
    });
}

/** Whether GO TO is open. */
export function gotoOpen(): boolean {
    return open;
}

/** What GO TO has: the text, its rows as `TAB name · where`, and the one chosen. For tests. */
export function shownGoto(): { text: string; rows: string[]; chosen: number } | null {
    if (!open) return null;
    return {
        text,
        rows: found.map((place) => `${TAB_NAMES[place.tab]} ${place.name} · ${place.where}`),
        chosen,
    };
}
