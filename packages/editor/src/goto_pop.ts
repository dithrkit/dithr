// ─── GO TO ───────────────────────────────────────────────────────────────────
//
// Mod+P, on every tab and over the settings: a pop-up that finds a thing of
// the project by its name, and goes to it. What is typed is looked for in the
// names of the functions, classes and types of the code (what the outline
// lists), the files, the fonts, the maps and the objects on them, the sounds
// and the patterns. A number is a line of the file the code shows, a sprite,
// a sound and a pattern too. Each row says the tab it goes to, the name, with
// what was typed lit, and where the thing is.
//
// The objects of one name on one map are one row, with how many there are: it
// opens, with Right or a press on its +, to a row for each, and shuts with
// Left. Up and Down choose a row, Enter or a press goes there (to the first of
// a group), and Esc closes. How names match is goto_find.ts.

import { goToCell, goToMap } from './asset_checks.js';
import { openFile } from './buffer.js';
import {
    TAB_CODE,
    TAB_FONT,
    TAB_MAP,
    TAB_MUSIC,
    TAB_NAMES,
    TAB_SFX,
    TAB_SPRITES,
} from './config.js';
import { projectFiles } from './files_pane.js';
import { chooseFont, fontList } from './font_data.js';
import { Grouped, Named, Row, countOf, findNamed, matchAt, numberIn, rowsOf } from './goto_find.js';
import { tileH, tileW } from './helpers.js';
import { sheetTileCount } from './map_tiles.js';
import { musNames } from './music_data.js';
import { choosePattern } from './music_play.js';
import { NUM_PATTERNS } from './music_song.js';
import { CODE_FILE, goTo } from './outline_pane.js';
import { OutlineEntry, outlineOf } from './outline_text.js';
import { linesOf, textStamp } from './project_text.js';
import { toggleSettings } from './settings_screen.js';
import { chooseSfx, settleSfx, sfxNames, sfxNumber } from './sfx_data.js';
import { NUM_SFX } from './sfx_notes.js';
import { stopSfx } from './sfx_play.js';
import { showTab } from './shell.js';
import { showSprite } from './sprite_editor.js';
import { st } from './state.js';
import { askWith } from './tab_ask.js';
import * as kit from './uikit/index.js';

/** A thing GO TO can go to: its tab, its name, where it is, and how to go there. */
export interface Place extends Grouped {
    where: string;
    go: () => void;
    group?: Place[];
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

/** The column of the tab's name, the room between a name and where it is, and a row under a group. */
const TAG_W = 58;
const WHERE_GAP = 12;
const SUB_IN = 12;

/** Where a group's + or - is, left of its name. */
const MARK_W = 10;

/** The most rows listed: the count says how many there are. */
const MOST_ROWS = 200;

/** What is typed, what it finds, the groups that are open, and the row chosen. */
let text = '';
let found: Place[] = [];
let rows: Row<Place>[] = [];
let chosen = 0;
let open = false;
const opened = new Set<string>();

/** The files' text the rows were found in: when it changes, they are found again. */
let stamp = -1;
/** Everything there is a name for, found again when the files change. */
let named: Place[] | null = null;

/** The outline of each file read from disk, by its lines: those change when the file does. */
const outlines = new WeakMap<readonly string[], OutlineEntry[]>();

/** The name of a file without its folder, and its folder with a slash, or '' at the top. */
function fileName(path: string): string {
    return path.slice(path.lastIndexOf('/') + 1);
}
function folderOf(path: string): string {
    return path.slice(0, path.lastIndexOf('/') + 1);
}

// ─── Going there ─────────────────────────────────────────────────────────────

/** Show a file in the code, at a line, or as it was with -1. */
function goCode(path: string, line: number): void {
    showTab(TAB_CODE);
    if (path !== st.fname) openFile(path);
    // A file that could not be read is said so on the bar
    if (st.fname === path && line >= 0) goTo(line);
}

function goSound(slot: number): void {
    showTab(TAB_SFX);
    if (slot === st.sfxSel) return;
    settleSfx();
    stopSfx();
    chooseSfx(slot);
}

function goPattern(at: number): void {
    showTab(TAB_MUSIC);
    choosePattern(at);
}

function goSprite(index: number): void {
    showTab(TAB_SPRITES);
    // As big a block as the tab has chosen
    showSprite(index, st.sprSizeW, st.sprSizeH);
}

function goFont(path: string): void {
    // A font with changes that could not be saved stays shown, and says why
    if (chooseFont(path)) showTab(TAB_FONT);
}

// ─── What there is ───────────────────────────────────────────────────────────

/** The declarations of each file of code, then the files that are text. */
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
                go: () => goCode(path, entry.line),
            });
        }
    }
    for (const path of files) {
        if (NOT_TEXT.test(path)) continue;
        places.push({
            tab: TAB_CODE,
            name: fileName(path),
            where: folderOf(path),
            go: () => goCode(path, -1),
        });
    }
    return places;
}

function fontPlaces(): Place[] {
    return fontList().map((entry) => ({
        tab: TAB_FONT,
        name: entry.font?.name ?? fileName(entry.path),
        where: fileName(entry.path),
        go: () => goFont(entry.path),
    }));
}

/** Each map, and the objects on it that have a name: those of one name are a group. */
function mapPlaces(): Place[] {
    const places: Place[] = [];
    const wide = Math.max(1, tileW());
    const tall = Math.max(1, tileH());

    map.list().forEach((name, slot) => {
        if (!name) return;
        places.push({ tab: TAB_MAP, name, where: 'map', go: () => goToMap(slot, name) });
        const byName = new Map<string, Place[]>();
        map.layers(slot).forEach((_, layer) => {
            if (map.layerType(layer, slot) !== 'objectgroup') return;
            map.layerObjects(layer, slot).forEach((obj, idx) => {
                if (!obj.name) return;
                const x = Math.floor(obj.x / wide);
                const y = Math.floor(obj.y / tall);
                const one: Place = {
                    tab: TAB_MAP,
                    name: obj.name,
                    where: `tile ${x}, ${y}`,
                    go: () => goToCell(slot, name, layer, x, y, idx),
                };
                const same = byName.get(obj.name);
                if (same) same.push(one);
                else byName.set(obj.name, [one]);
            });
        });
        byName.forEach((list, objName) => {
            const first = list[0];
            if (list.length === 1) {
                places.push({ ...first, where: `${name}, ${first.where}` });
                return;
            }
            places.push({
                tab: TAB_MAP,
                name: objName,
                where: `${list.length} in ${name}`,
                key: `${slot}:${name}:${objName}`,
                group: list,
                go: first.go,
            });
        });
    });
    return places;
}

function soundPlaces(): Place[] {
    const places: Place[] = [];
    sfxNames.forEach((name, slot) => {
        if (name) {
            places.push({
                tab: TAB_SFX,
                name,
                where: `sound ${sfxNumber(slot)}`,
                go: () => goSound(slot),
            });
        }
    });
    musNames.forEach((name, at) => {
        if (name) {
            places.push({
                tab: TAB_MUSIC,
                name,
                where: `pattern ${sfxNumber(at)}`,
                go: () => goPattern(at),
            });
        }
    });
    return places;
}

/** What a number is: a line of the file the code shows, a sprite, a sound, a pattern. */
function numberPlaces(): Place[] {
    const number = numberIn(text);
    const places: Place[] = [];

    if (number === null) return places;
    const lines = st.fname ? linesOf(st.fname) : null;
    const path = st.fname;
    if (lines && number >= 1 && number <= lines.length) {
        places.push({
            tab: TAB_CODE,
            name: `line ${number}`,
            where: fileName(path),
            go: () => goCode(path, number - 1),
        });
    }
    if (number < sheetTileCount()) {
        places.push({
            tab: TAB_SPRITES,
            name: `sprite ${number}`,
            where: '',
            go: () => goSprite(number),
        });
    }
    if (number < NUM_SFX) {
        places.push({
            tab: TAB_SFX,
            name: sfxNames[number] || `sound ${sfxNumber(number)}`,
            where: sfxNames[number] ? `sound ${sfxNumber(number)}` : '',
            go: () => goSound(number),
        });
    }
    if (number < NUM_PATTERNS) {
        places.push({
            tab: TAB_MUSIC,
            name: musNames[number] || `pattern ${sfxNumber(number)}`,
            where: musNames[number] ? `pattern ${sfxNumber(number)}` : '',
            go: () => goPattern(number),
        });
    }
    return places;
}

/** The rows again, from the things found and the groups open; the row chosen stays in them. */
function layOut(): void {
    rows = rowsOf(found, opened).slice(0, MOST_ROWS);
    chosen = Math.max(0, Math.min(chosen, rows.length - 1));
}

/**
 * Find what the text names again: the best is chosen, at the top of the list.
 * With `keep`, because the files changed while the text did not, the row
 * chosen stays where it was, as far as there are rows.
 */
function find(keep = false): void {
    // Nothing but the files can change the names while the pop-up is open
    if (!named || textStamp() !== stamp) {
        named = [...codePlaces(), ...fontPlaces(), ...mapPlaces(), ...soundPlaces()];
        stamp = textStamp();
    }
    found = [...numberPlaces(), ...findNamed(named, text)];
    if (!keep) {
        chosen = 0;
        kit.scrollTo(LIST_ID, 0);
    }
    layOut();
}

/** Go to a place, and close. */
function goToPlace(place: Named): void {
    open = false;
    if (st.settingsOpen) toggleSettings();
    st.helpOverlay = false;
    (place as Place).go();
}

/** Open the group of a row, or shut it; the row chosen is the group's. */
function turnGroup(at: number, on: boolean): void {
    const row = rows[at];
    const head = row.parent >= 0 ? row.parent : at;
    const group = rows[head].thing as Place;

    if (!group.key || opened.has(group.key) === on) return;
    if (on) opened.add(group.key);
    else opened.delete(group.key);
    chosen = head;
    layOut();
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

/** Where the + or - of a group is, in a row's rect. */
function markRect(rect: DithrRect): DithrRect {
    return { x: rect.x + 3 + TAG_W - MARK_W - 2, y: rect.y, w: MARK_W + 2, h: rect.h };
}

/** Draw a row: the tab, the name with the text lit in it, and where the thing is. */
function drawRow(row: Row<Place>, rect: DithrRect, lit: boolean): void {
    const place = row.thing as Place;
    const midY = kit.textMid(rect.y, rect.h);
    const nameX = rect.x + 3 + TAG_W + (row.parent >= 0 ? SUB_IN : 0);
    const right = rect.x + rect.w - 4;
    const room = right - nameX;
    const where = kit.cutText(place.where, Math.max(0, room - kit.textW(place.name) - WHERE_GAP));
    const whereW = kit.textW(where);
    const name = kit.cutText(place.name, room - (whereW > 0 ? whereW + WHERE_GAP : 0));
    const hit = matchAt(name, text);
    const col = lit ? kit.theme.onText : kit.theme.text;

    // A thing of a group is on the group's tab
    if (row.parent < 0) kit.print(TAB_NAMES[place.tab], rect.x + 3, midY, kit.theme.textDim);
    if (place.key) {
        const mark = opened.has(place.key) ? '-' : '+';
        kit.print(mark, markRect(rect).x + 2, midY, kit.theme.textDim);
    }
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

/** Up, Down, Page Up and Page Down choose a row. */
function chooseWithKeys(page: number): void {
    const last = rows.length - 1;
    let next = chosen;

    if (key.btnr(key.UP)) next--;
    if (key.btnr(key.DOWN)) next++;
    if (key.btnr(key.PAGEUP)) next -= page;
    if (key.btnr(key.PAGEDOWN)) next += page;
    chosen = Math.max(0, Math.min(last, next));
}

/**
 * Right on a group that is shut opens it; Left on a group that is open, or on
 * one of its things, shuts it. True when an arrow did that: the caret stays.
 */
function turnWithKeys(): boolean {
    const row = rows[chosen];
    if (!row) return false;
    const head = (row.parent >= 0 ? rows[row.parent].thing : row.thing) as Place;
    if (!head.key) return false;
    const isOpen = opened.has(head.key);
    if (key.btnr(key.RIGHT) && row.parent < 0 && !isOpen) {
        turnGroup(chosen, true);
        return true;
    }
    if (key.btnr(key.LEFT) && isOpen) {
        turnGroup(chosen, false);
        return true;
    }
    return false;
}

/** Draw the pop-up and take its keys; true once it is closed. */
function draw(): boolean {
    const wide = Math.min(POP_W, sys.width() - 16);
    const tall = Math.min(POP_H, sys.height() - 16);
    let place: Named | null = null;
    let closed = false;

    const res = kit.popup(POP_ID, 'GO TO', wide, tall, (body) => {
        const line = kit.size.line;
        const field = { x: body.x, y: body.y, w: body.w, h: kit.size.ctrl };
        const headY = field.y + field.h + kit.size.gap;
        const listY = headY + line;
        const box = { x: body.x, y: listY, w: body.w, h: Math.max(line, body.y + body.h - listY) };

        if (kit.focus() !== FIELD_ID) kit.setFocus(FIELD_ID, true);
        // An arrow that opens or shuts a group leaves the caret where it is
        if (turnWithKeys()) kit.takeSideArrows();
        const typed = kit.textField(FIELD_ID, field, text, {
            hint: 'A name, or a number',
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
        chooseWithKeys(Math.max(1, Math.floor(box.h / line) - 1));

        let head = 'Code, files, fonts, maps, objects, sounds and patterns, by name';
        if (text.trim() !== '') {
            const count = countOf(found);
            head = count > 0 ? `${count} found` : 'Nothing found';
        }
        kit.label({ x: body.x, y: headY, w: body.w, h: line }, head, { kind: 'dim' });

        let markHit = -1;
        const list = kit.list(
            LIST_ID,
            box,
            rows.length,
            rows.length > 0 ? chosen : -1,
            (at, rect, look) => {
                const row = rows[at];
                if ((row.thing as Place).key && kit.pointerIn(markRect(rect))) markHit = at;
                drawRow(row, rect, look.chosen);
            },
        );
        if (list.chosen !== chosen && list.chosen >= 0) chosen = list.chosen;
        if (list.clicked !== null && list.clicked === markHit) {
            const key = (rows[markHit].thing as Place).key ?? '';
            turnGroup(markHit, !opened.has(key));
        } else if (list.clicked !== null) {
            place = rows[list.clicked].thing;
        } else if (typed.entered && rows.length > 0) {
            place = rows[chosen].thing;
        } else if (typed.entered && text.trim() === '') {
            closed = true;
        }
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
    rows = [];
    chosen = 0;
    stamp = -1;
    named = null;
    opened.clear();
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

/**
 * What GO TO has: the text, its rows as `TAB name · where` (a group's with
 * `+` or `-`, a thing under one with `  `), how many were found, and the row
 * chosen. For tests.
 */
export function shownGoto(): {
    text: string;
    rows: string[];
    count: number;
    chosen: number;
} | null {
    if (!open) return null;
    return {
        text,
        rows: rows.map(({ thing, parent }) => {
            const place = thing as Place;
            if (parent >= 0) return `  ${place.name} · ${place.where}`;
            const mark = place.key ? (opened.has(place.key) ? '- ' : '+ ') : '';
            return `${TAB_NAMES[place.tab]} ${mark}${place.name} · ${place.where}`;
        }),
        count: countOf(found),
        chosen,
    };
}
