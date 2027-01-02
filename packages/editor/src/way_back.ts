// ─── The way back ────────────────────────────────────────────────────────────
//
// BACK and FORWARD, as in a web browser: Alt+Left and Alt+Right, and the two
// arrows at the left of the top bar. A jump leaves a mark where it left from:
// GO TO, Ctrl+G, a press in the outline, a problem gone to, SEARCH's results
// and its matches in another file, GO TO SPRITE, GO TO A LETTER, a USES line,
// and a change of tab. A mark keeps where you were on that tab (the file, the caret and the
// scroll; the map, its view, layer and object; the sprite, sound, pattern or
// letter chosen). Back goes to the last mark and keeps where you were for
// Forward; a new jump after going back clears the way forward. A place that
// is gone is passed over, and the status bar says so. A right press on an
// arrow lists its way, the nearest first, and goes as far along it as the
// line pressed.
//
// The place is taken at the start of each frame, so that a jump made in the
// frame leaves the place it started from, wherever in the frame it was made.

import { goToMap } from './asset_checks.js';
import {
    TAB_CODE,
    TAB_FONT,
    TAB_GAME,
    TAB_MAP,
    TAB_MUSIC,
    TAB_NAMES,
    TAB_SCENE,
    TAB_SFX,
    TAB_SPRITES,
} from './config.js';
import { fileExists } from './fileio.js';
import { fontList } from './font_data.js';
import { goCode, goFont, goPattern, goScene, goSound, goSprite } from './go_places.js';
import { clamp, ensureVisible, modKey, status } from './helpers.js';
import { chooseLayer } from './map_layers.js';
import { shownSlot } from './map_files.js';
import { canFit, clampCam } from './map_view.js';
import { musNames } from './music_data.js';
import { files } from './project.js';
import { sceneFile, sceneNames } from './scene_files.js';
import { sfxNames, sfxNumber } from './sfx_data.js';
import { showTab } from './shell.js';
import { charText } from './stand_in.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** Where you were on a tab. */
export type Mark =
    | { tab: typeof TAB_CODE; path: string; cx: number; cy: number; oy: number }
    | { tab: typeof TAB_FONT; path: string; char: string }
    | { tab: typeof TAB_SPRITES; sprite: number }
    | {
          tab: typeof TAB_MAP;
          name: string;
          camX: number;
          camY: number;
          zoom: number;
          fit: boolean;
          layer: number;
          obj: number;
      }
    | { tab: typeof TAB_SCENE; path: string }
    | { tab: typeof TAB_SFX; sound: number }
    | { tab: typeof TAB_MUSIC; pattern: number }
    | { tab: typeof TAB_GAME };

/** How many marks are kept each way. */
const MOST_MARKS = 50;

/** The marks behind, the last last, and those ahead, the next last. */
const behind: Mark[] = [];
const ahead: Mark[] = [];

/** Where you were at the start of this frame, and whether a jump was made since. */
let before: Mark | null = null;
let jumped = false;

/** Where you are on the tab shown. */
export function here(): Mark {
    switch (st.activeTab) {
        case TAB_CODE:
            return { tab: TAB_CODE, path: st.fname, cx: st.cx, cy: st.cy, oy: st.targetOy };
        case TAB_FONT:
            return { tab: TAB_FONT, path: st.fontPath, char: st.fontChar };
        case TAB_SPRITES:
            return { tab: TAB_SPRITES, sprite: st.sprSel };
        case TAB_MAP:
            return {
                tab: TAB_MAP,
                name: map.list()[shownSlot()] ?? '',
                camX: st.mapCamX,
                camY: st.mapCamY,
                zoom: st.mapZoom,
                fit: st.mapFit,
                layer: st.mapLayer,
                obj: st.mapObjSel,
            };
        case TAB_SCENE:
            return { tab: TAB_SCENE, path: sceneFile() };
        case TAB_SFX:
            return { tab: TAB_SFX, sound: st.sfxSel };
        case TAB_MUSIC:
            return { tab: TAB_MUSIC, pattern: st.musSel };
        default:
            return { tab: TAB_GAME };
    }
}

function same(one: Mark, other: Mark): boolean {
    return JSON.stringify(one) === JSON.stringify(other);
}

/** Put a mark on a way, unless it is the one there already; the oldest goes past the most. */
function push(way: Mark[], mark: Mark): void {
    const last = way[way.length - 1];
    if (last && same(last, mark)) return;
    way.push(mark);
    if (way.length > MOST_MARKS) way.shift();
}

/** A jump is made: where it started from is marked. */
export function jumpMade(): void {
    jumped = true;
}

/**
 * Called at the start of each frame: a jump since the last, or another tab,
 * leaves a mark where the last frame started, and clears the way forward.
 */
export function watchWay(): void {
    if (before && (jumped || before.tab !== st.activeTab) && !same(before, here())) {
        push(behind, before);
        ahead.length = 0;
    }
    jumped = false;
    before = here();
}

/** The name of the scene in a file, or '' when it has none. */
function sceneNameOf(path: string): string {
    return sceneNames()[files.scenes.indexOf(path)] ?? '';
}

/** What a mark is, for a tip and the status bar: `CODE main.ts:12`. */
export function markName(mark: Mark): string {
    const tab = TAB_NAMES[mark.tab];
    switch (mark.tab) {
        case TAB_CODE:
            return mark.path ? `${tab} ${mark.path}:${mark.cy + 1}` : tab;
        case TAB_FONT: {
            const font = fontList().find((entry) => entry.path === mark.path)?.font;
            return mark.path ? `${tab} ${font?.name ?? mark.path}` : tab;
        }
        case TAB_SPRITES:
            return `${tab} sprite ${mark.sprite}`;
        case TAB_MAP:
            return mark.name ? `${tab} ${mark.name}` : tab;
        case TAB_SCENE:
            return `${tab} ${sceneNameOf(mark.path)}`.trimEnd();
        case TAB_SFX:
            return `${tab} ${sfxNames[mark.sound] || `sound ${sfxNumber(mark.sound)}`}`;
        case TAB_MUSIC:
            return `${tab} ${musNames[mark.pattern] || `pattern ${sfxNumber(mark.pattern)}`}`;
        default:
            return tab;
    }
}

/**
 * How going to a mark went: there, or gone (what it was on is no more), or
 * refused for now (a stroke on the map, a font that could not be put away),
 * which has said why.
 */
type Went = 'there' | 'gone' | 'refused';

/** Show the map of a mark as it was. */
function goMap(mark: Extract<Mark, { tab: typeof TAB_MAP }>): Went {
    if (!mark.name) {
        showTab(TAB_MAP);
        return 'there';
    }
    const slot = map.list().indexOf(mark.name);
    if (slot < 0) return 'gone';
    if (!goToMap(slot, mark.name)) return 'refused';
    const layer = mark.layer < map.layers().length;
    if (layer) chooseLayer(mark.layer);
    st.mapZoom = mark.zoom;
    st.mapFit = mark.fit && canFit();
    st.mapCamX = mark.camX;
    st.mapCamY = mark.camY;
    clampCam();
    // The object, if its layer is still there to choose it on
    const objects =
        layer && map.layerType(st.mapLayer) === 'objectgroup' ? map.layerObjects(st.mapLayer) : [];
    st.mapObjSel = mark.obj < objects.length ? mark.obj : -1;
    return 'there';
}

/** Show the code of a mark as it was, with the caret in sight. */
function goCodeMark(mark: Extract<Mark, { tab: typeof TAB_CODE }>): Went {
    if (!mark.path) {
        showTab(TAB_CODE);
        return 'there';
    }
    const open = st.openFiles.some((file: { path: string }) => file.path === mark.path);
    if (!open && !fileExists(mark.path)) return 'gone';
    if (!goCode(mark.path, -1)) return 'gone';
    st.cy = clamp(mark.cy, 0, st.buf.length - 1);
    st.cx = clamp(mark.cx, 0, st.buf[st.cy].length);
    st.anchor = null;
    st.oy = clamp(mark.oy, 0, st.buf.length - 1);
    ensureVisible();
    return 'there';
}

function goFontMark(mark: Extract<Mark, { tab: typeof TAB_FONT }>): Went {
    if (!mark.path) {
        showTab(TAB_FONT);
        return 'there';
    }
    if (!fontList().some((entry) => entry.path === mark.path)) return 'gone';
    if (!goFont(mark.path)) return 'refused';
    st.fontChar = mark.char;
    return 'there';
}

function goSceneMark(mark: Extract<Mark, { tab: typeof TAB_SCENE }>): Went {
    if (!mark.path) {
        showTab(TAB_SCENE);
        return 'there';
    }
    const slot = files.scenes.indexOf(mark.path);
    if (slot < 0 || sceneNames()[slot] === null) return 'gone';
    return goScene(slot) ? 'there' : 'refused';
}

/** Go to a mark. */
function goMark(mark: Mark): Went {
    switch (mark.tab) {
        case TAB_CODE:
            return goCodeMark(mark);
        case TAB_FONT:
            return goFontMark(mark);
        case TAB_SPRITES:
            goSprite(mark.sprite);
            return 'there';
        case TAB_MAP:
            return goMap(mark);
        case TAB_SCENE:
            return goSceneMark(mark);
        case TAB_SFX:
            goSound(mark.sound);
            return 'there';
        case TAB_MUSIC:
            goPattern(mark.pattern);
            return 'there';
        default:
            showTab(TAB_GAME);
            return 'there';
    }
}

/**
 * Go `steps` marks along a way, and keep where you were on the other, with the
 * marks stepped over. A mark whose place is gone is passed over; one refused
 * for now stays where it was. False when there was no mark to go to.
 */
function travel(from: Mark[], to: Mark[], steps = 1): boolean {
    const start = here();
    let gone = 0;
    let went: Went = 'gone';
    // The marks stepped over, the nearest first: not gone to, so not checked
    const over = from.splice(Math.max(0, from.length - (steps - 1))).reverse();

    while (from.length > 0) {
        const mark = from.pop() as Mark;
        // Where you are already is not a step
        if (same(mark, start)) continue;
        went = goMark(mark);
        if (went === 'there') {
            push(to, start);
            for (const mark of over) push(to, mark);
            st.helpOverlay = false;
            break;
        }
        if (went === 'refused') {
            // It is tried again next time; what refused has said why
            from.push(mark);
            break;
        }
        gone++;
    }
    if (went !== 'there') {
        // Nowhere was gone to: the marks stepped over are where they were
        for (const mark of over.reverse()) from.push(mark);
        // A file that could not be read may have shown the code: back to where you were
        if (st.activeTab !== start.tab) showTab(start.tab);
        if (went === 'gone' && gone > 0) {
            status(gone === 1 ? 'That place is gone' : 'Those places are gone');
        }
    } else if (gone > 0) {
        status(gone === 1 ? 'A place passed over is gone' : `${gone} places passed over are gone`);
    }
    // Going there, or not, is not a jump of its own
    jumped = false;
    before = here();
    return went !== 'gone' || gone > 0;
}

/** Go back to the last mark, or `steps` marks back. */
export function goBack(steps = 1): boolean {
    return travel(behind, ahead, steps);
}

/** Go forward again, or `steps` marks forward. */
export function goForward(steps = 1): boolean {
    return travel(ahead, behind, steps);
}

/** An arrow pressed with Alt is still down, or came up in the last frame. */
let arrowTaken = false;

/**
 * Alt+Left goes back and Alt+Right forward. True when they have this frame's
 * keys: an arrow pressed with Alt is theirs until it has come up, and moves
 * nothing on the tab.
 */
export function updateWayKeys(): boolean {
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const alt = key.btn(key.LALT) || key.btn(key.RALT);
    const mine = arrowTaken;

    // A key can repeat once more in the frame it comes up: that one is taken too
    if (!key.btn(key.LEFT) && !key.btn(key.RIGHT)) arrowTaken = false;
    // A menu that is open has the arrows
    if (!alt || shift || modKey() || kit.overlayOpen()) return mine;
    const left = key.btnp(key.LEFT);
    if (!left && !key.btnp(key.RIGHT)) return mine;
    st.helpOverlay = false;
    if (!(left ? goBack() : goForward()))
        status(left ? 'Nowhere to go back to' : 'Nowhere to go forward to');
    arrowTaken = true;
    return true;
}

/** Whether Alt and an arrow have Left and Right: a field drawn this frame leaves them be. */
export function wayArrowsTaken(): boolean {
    return arrowTaken;
}

/** Where Back and Forward go, or null. */
export function backMark(): Mark | null {
    return behind[behind.length - 1] ?? null;
}
export function forwardMark(): Mark | null {
    return ahead[ahead.length - 1] ?? null;
}

/** How many marks a list shows: as many as fit under the top bar. */
const LISTED = 25;

/** The list a right press on an arrow has open, if one has. */
let listOpen: 'back' | 'forward' | null = null;

/** A mark as a line of a list: its tab and what it is on, then where in it. */
function markLine(mark: Mark): { label: string; key: string } {
    const tab = TAB_NAMES[mark.tab].padEnd(8);
    switch (mark.tab) {
        case TAB_CODE:
            return mark.path
                ? { label: tab + (mark.path.split('/').pop() ?? ''), key: `line ${mark.cy + 1}` }
                : { label: tab, key: '' };
        case TAB_FONT: {
            const font = fontList().find((entry) => entry.path === mark.path)?.font;
            return {
                label: tab + (font?.name ?? mark.path),
                key: mark.path ? `letter ${charText(mark.char)}` : '',
            };
        }
        case TAB_SPRITES:
            return { label: `${tab}sprite ${mark.sprite}`, key: '' };
        case TAB_MAP:
            return {
                label: tab + mark.name,
                key: mark.name ? `x ${Math.round(mark.camX)}, y ${Math.round(mark.camY)}` : '',
            };
        case TAB_SCENE:
            return { label: (tab + sceneNameOf(mark.path)).trimEnd(), key: '' };
        case TAB_SFX: {
            const num = `sound ${sfxNumber(mark.sound)}`;
            const name = sfxNames[mark.sound];
            return name ? { label: tab + name, key: num } : { label: tab + num, key: '' };
        }
        case TAB_MUSIC: {
            const num = `pattern ${sfxNumber(mark.pattern)}`;
            const name = musNames[mark.pattern];
            return name ? { label: tab + name, key: num } : { label: tab + num, key: '' };
        }
        default:
            return { label: tab.trimEnd(), key: '' };
    }
}

/**
 * The lists of BACK and FORWARD: a right press on an arrow shows its way, where
 * you are first and ticked, then the marks, the nearest first. A press on one
 * goes there.
 */
export function wayLists(backRect: DithrRect, forwardRect: DithrRect, asking: boolean): void {
    // A top bar that was not drawn, as under the settings, shut the list
    const away = kit.appeared('top:wayLists');
    if (asking || away) listOpen = null;
    else if (!kit.blocked()) {
        if (ui.press('top:backList', backRect, mouse.RIGHT).pressed && behind.length > 0)
            listOpen = 'back';
        if (ui.press('top:forwardList', forwardRect, mouse.RIGHT).pressed && ahead.length > 0)
            listOpen = 'forward';
    }
    const way = listOpen === 'back' ? behind : ahead;
    if (listOpen === null || way.length === 0) {
        listOpen = null;
        return;
    }
    const items: kit.MenuItem[] = [
        { ...markLine(here()), tick: true },
        'line',
        ...way
            .slice(-LISTED)
            .reverse()
            .map((mark) => ({ ...markLine(mark), tick: false })),
    ];
    const back = listOpen === 'back';
    const res = kit.menu('top:wayList', back ? backRect : forwardRect, items);
    if (res.closed) listOpen = null;
    // The lines under the rule are one step, two, and on
    if (res.picked !== null && res.picked >= 2) {
        st.helpOverlay = false;
        if (back) goBack(res.picked - 1);
        else goForward(res.picked - 1);
    }
}

/** Whether BACK's or FORWARD's list is open. */
export function wayListOpen(): boolean {
    return listOpen !== null;
}

/** The list open, its way and its lines, or null. For tests. */
export function shownList(): { way: string; lines: string[] } | null {
    if (listOpen === null) return null;
    const way = listOpen === 'back' ? behind : ahead;
    return { way: listOpen, lines: [here(), ...way.slice(-LISTED).reverse()].map(markName) };
}

/** The marks each way, the next first. For tests. */
export function shownWay(): { back: string[]; forward: string[] } {
    return {
        back: behind.map(markName).reverse(),
        forward: ahead.map(markName).reverse(),
    };
}
