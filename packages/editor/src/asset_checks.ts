// ─── The checks of a cart's maps, music and names ────────────────────────────
//
// What PROBLEMS lists besides the code's errors and the files that are
// missing: a tile of a map that is not on the sprite sheet, an object drawn
// with one, a pattern that plays a sound with no notes (asset_rules.ts has the
// rules), and a limit of the engine that the project has used 90% of or more,
// or that a map has gone past (limit_rules.ts). Each is a warning with a place on its tab, and a press on its row
// goes there. And a name the code asks for that no sound, pattern, map or font
// has (name_rules.ts): a warning at its line of the code.
//
// The code is read as it is saved, as the build and the type check read it:
// the marks in the text are put by the saved text too.
//
// The engine looks through a layer's tiles (dev.tilesOver), which stay out of
// the editor's memory. The maps are still looked through only when one may
// have changed, and once the changes have rested: not at every tile of a
// stroke.

import { carryOver, gidOffSheet, offSheetText, silentPlays } from './asset_rules.js';
import { TAB_MAP, TAB_MUSIC } from './config.js';
import { readText } from './fileio.js';
import { projectFiles } from './files_pane.js';
import { fontList } from './font_data.js';
import { status, tileH, tileW } from './helpers.js';
import { editsOf } from './live.js';
import { LIMIT_NAMES, limitProblemText, limitWarns } from './limit_rules.js';
import { limitsStamp, projectLimits, slotOf } from './limits.js';
import { showLimits } from './limits_page.js';
import { mapDrawing, settleMap } from './map_editor.js';
import { showMap, shownSlot } from './map_files.js';
import { chooseLayer } from './map_layers.js';
import { sheetTileCount } from './map_tiles.js';
import { showCell } from './map_view.js';
import { musNames, patterns } from './music_data.js';
import { choosePattern } from './music_play.js';
import { NamedCalls, NamedKind, namedCalls, unknownCalls, unknownText } from './name_rules.js';
import { isGameCode, textStamp } from './project_text.js';
import { hasNotes, sfxNames, sfxNumber } from './sfx_data.js';
import { showTab } from './shell.js';
import { st } from './state.js';

/** A problem of an asset: a message with a place that is not a line of a file. */
export interface AssetProblem extends DevMessage {
    /** The tab it is on, as its row names it: MAP. */
    kind: string;
    /** Where on the tab, as its row says: `cavern · 41,12`. */
    place: string;
    /** Go there. False when the place is not there to show any more. */
    go: () => boolean;
}

/** How long the maps have not changed for, in frames, before they are read again. */
const REST = 20;

/** How many frames pass between two looks at the music and the names: they are small. */
const MUSIC_EVERY = 10;

let found: readonly DevMessage[] = [];
let ofMaps: AssetProblem[] = [];
let ofMusic: AssetProblem[] = [];
let ofCode: DevMessage[] = [];
let ofLimits: AssetProblem[] = [];
/** The limits' counts the limits' problems were made from. */
let limitsFrom = -1;
/**
 * The calls with a name in each file of the game's code, with the text they
 * were read from; what the files were when they were looked at, and how often
 * one was another since.
 */
let named = new Map<string, { text: string; found: NamedCalls }>();
let namedAt = -1;
let namedReads = 0;
/** What the names' problems were made from. */
let namesFrom: string | null = null;
/** What the maps' problems were made from, and what they are to be made from once it rests. */
let madeFrom: string | null = null;
let wanted = '';
let wantedAt = 0;
let musicAt = -MUSIC_EVERY;
let lookedAt = -1;
let looks = 0;

/**
 * How many tiles there are to draw with: those of the sheet, as far as the
 * engine counts them. Past its limit a sprite is not drawn.
 */
function tileCount(): number {
    const most = sys.limit('max_sprites');
    return most > 0 ? Math.min(sheetTileCount(), most) : sheetTileCount();
}

/**
 * Show a cell of a layer of the map in a slot, and choose an object of the
 * layer if one is given. `name` is the map's: another map in the slot by now
 * is not the one meant.
 */
export function goToCell(
    slot: number,
    name: string,
    layer: number,
    x: number,
    y: number,
    obj = -1,
): boolean {
    if (layer >= map.layers(slot).length || !goToMap(slot, name)) return false;
    chooseLayer(layer);
    if (obj >= 0 && obj < map.layerObjects(layer).length) st.mapObjSel = obj;
    showCell(x, y);
    return true;
}

/**
 * Show the map in a slot on the Map tab. `name` is the map's: another map in
 * the slot by now is not the one meant.
 */
export function goToMap(slot: number, name: string): boolean {
    // A stroke that goes on stays on the layer and the map it started on
    if (mapDrawing()) {
        status('Let go of the map first');
        return false;
    }
    if (map.list()[slot] !== name) return false;
    // What was being moved is put down before another layer or map is shown
    settleMap();
    if (shownSlot() !== slot) showMap(slot);
    // A map that could not be put away has said why
    if (shownSlot() !== slot) return false;
    showTab(TAB_MAP);
    st.helpOverlay = false;
    return true;
}

/** The problems of every map that is loaded. */
function checkMaps(): AssetProblem[] {
    const count = tileCount();
    const list: AssetProblem[] = [];

    // With no sheet no tile is on it: that is one problem, and the files' list has it
    if (count === 0) return list;
    map.list().forEach((name, slot) => {
        if (!name) return;
        map.layers(slot).forEach((layer, at) => {
            if (map.layerType(at, slot) === 'objectgroup') {
                map.layerObjects(at, slot).forEach((obj, idx) => {
                    if (!gidOffSheet(obj.gid, count)) return;
                    const x = Math.floor(obj.x / tileW());
                    const y = Math.floor(obj.y / tileH());
                    const who = obj.name ? `Object ${obj.name}` : 'An object';
                    list.push({
                        source: 'dev',
                        level: 'warning',
                        kind: 'MAP',
                        text: `${who} on layer ${layer} is drawn with tile ${obj.gid - 1}, which is not on the sprite sheet`,
                        place: `${name} · ${x},${y}`,
                        go: () => goToCell(slot, name, at, x, y, idx),
                    });
                });
                return;
            }
            const off = dev.tilesOver(at, count, slot);
            if (!off) return;
            list.push({
                source: 'dev',
                level: 'warning',
                kind: 'MAP',
                text: offSheetText(off, layer),
                place: `${name} · ${off.x},${off.y}`,
                go: () => goToCell(slot, name, at, off.x, off.y),
            });
        });
    });
    return list;
}

/** The problems of the music. */
function checkMusic(): AssetProblem[] {
    return silentPlays(patterns(), hasNotes).map(({ pattern, channel, sound }) => ({
        source: 'dev',
        level: 'warning',
        kind: 'MUSIC',
        text: `Plays sound ${sfxNumber(sound)}, which has no notes`,
        place: `pattern ${sfxNumber(pattern)} · CH${channel}`,
        go: () => {
            showTab(TAB_MUSIC);
            st.helpOverlay = false;
            choosePattern(pattern);
            return true;
        },
    }));
}

/** Read the calls with a name again in the files of code that are other files now. */
function readCode(): void {
    const stamp = textStamp();
    const now = new Map<string, { text: string; found: NamedCalls }>();
    let same = true;

    if (stamp === namedAt) return;
    namedAt = stamp;
    for (const file of projectFiles()) {
        const text = isGameCode(file) ? readText(file) : undefined;
        if (text === undefined) continue;
        const had = named.get(file);
        // Most writes are of one file, or of none that is code
        if (had?.text === text) now.set(file, had);
        else {
            now.set(file, { text, found: namedCalls(text) });
            same = false;
        }
    }
    if (!same || now.size !== named.size) namedReads++;
    named = now;
}

/**
 * A warning for each name the code asks for that nothing has, in the order of
 * the files. Null when the code and the names are what they were made from
 * last time.
 */
function checkCode(): DevMessage[] | null {
    readCode();
    const fonts = fontList();
    const files = [...named];
    const names: Record<NamedKind, readonly string[] | null> = {
        sound: sfxNames,
        pattern: musNames,
        // A map the game makes has a name that no file gives
        map: files.some(([, { found: made }]) => made.makesMaps) ? null : map.list(),
        // A font that did not load has a name all the same
        font: fonts.some((entry) => !entry.font)
            ? null
            : fonts.map((entry) => entry.font?.name ?? ''),
    };
    const from = JSON.stringify([namedReads, names]);
    // What a name's row says, looked for among the names once
    const said = new Map<string, string>();

    if (from === namesFrom) return null;
    namesFrom = from;
    return files.flatMap(
        ([
            file,
            {
                found: { calls },
            },
        ]) =>
            unknownCalls(calls, names).map((call): DevMessage => {
                const key = `${call.kind}/${call.name}`;
                const text = said.get(key) ?? unknownText(call, names[call.kind] ?? []);
                said.set(key, text);
                return {
                    source: 'dev',
                    level: 'warning',
                    text,
                    file,
                    line: call.line,
                    col: call.col,
                };
            }),
    );
}

/** The limits the project has used 90% of or more, or a map has gone past. */
function checkLimits(): AssetProblem[] {
    return projectLimits()
        .filter(limitWarns)
        .map((count) => {
            const slot = slotOf(count);
            const name = count.map ?? '';
            return {
                source: 'dev',
                level: 'warning',
                kind: 'LIMIT',
                text: limitProblemText(count),
                place: count.map ? `${LIMIT_NAMES[count.kind]} · ${name}` : LIMIT_NAMES[count.kind],
                // A limit of a map shows the map; the others, the page with them all
                go: () => {
                    if (slot >= 0) return goToMap(slot, name);
                    showLimits();
                    return true;
                },
            };
        });
}

/** Look at the assets again, where they may have changed. */
function look(frame: number): void {
    const size = `${tileCount()}/${tileW()}x${tileH()}`;
    const from = `${editsOf('map')}/${size}/${map.list().join('|')}`;
    let changed = false;

    if (from !== madeFrom) {
        if (from !== wanted) {
            wanted = from;
            wantedAt = frame;
        }
        // The first time at once: the project was just opened
        if (madeFrom === null || frame - wantedAt >= REST || frame < wantedAt) {
            const list = carryOver(ofMaps, checkMaps());
            madeFrom = from;
            if (list) {
                ofMaps = list;
                changed = true;
            }
        }
    }
    if (frame - musicAt >= MUSIC_EVERY || frame < musicAt) {
        const list = carryOver(ofMusic, checkMusic());
        const asked = checkCode();
        const names = asked && carryOver(ofCode, asked);
        musicAt = frame;
        if (list) {
            ofMusic = list;
            changed = true;
        }
        if (names) {
            ofCode = names;
            changed = true;
        }
    }
    const limits = limitsStamp();
    if (limits !== limitsFrom) {
        const list = carryOver(ofLimits, checkLimits());
        limitsFrom = limits;
        if (list) {
            ofLimits = list;
            changed = true;
        }
    }
    if (changed) {
        found = [...ofCode, ...ofMaps, ...ofMusic, ...ofLimits];
        looks++;
    }
}

/**
 * The problems of the maps and the music and the names that nothing has, and a
 * number that is another when they are others.
 */
export function assetProblems(): { list: readonly DevMessage[]; stamp: number } {
    const frame = sys.frame();

    if (frame !== lookedAt) {
        lookedAt = frame;
        look(frame);
    }
    return { list: found, stamp: looks };
}
