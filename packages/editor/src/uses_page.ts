// ─── The panel's USES page ───────────────────────────────────────────────────
//
// Where one thing is used: a sprite, a sound or a pattern, asked for with
// USES beside it on its tab (usesOf). The thing is the page's first line, and
// a press on it goes back to it. Under it are the uses in groups that fold: a
// group for each layer of a map that has the sprite, as a tile or as the
// picture of an object, with a row for each cell; one for the patterns that
// play the sound; and one for each file of the code that draws or plays it
// (uses_rules.ts has what is found in code, which is read as it is saved). A
// press on a row goes to its place. A group of more rows than FOLD_OVER
// starts folded.
//
// The engine looks through a layer's tiles (dev.tilesWith), which stay out of
// the editor's memory, and hands back the first MOST_CELLS of a layer: the
// group's count is of all of them, and its last row says how many more there
// are. The list is made again when what it was made from is another, once a
// map's changes have rested: not at every tile of a stroke. A page that was
// not drawn is made again as soon as it shows.

import { goToCell } from './asset_checks.js';
import { TAB_MUSIC, TAB_SFX, TAB_SPRITES } from './config.js';
import { readText } from './fileio.js';
import { projectFiles } from './files_pane.js';
import { tileH, tileW } from './helpers.js';
import { editsOf } from './live.js';
import { sheetTileCount } from './map_tiles.js';
import { musNames } from './music_data.js';
import { choosePattern } from './music_play.js';
import { goToPlace } from './problems.js';
import { isGameCode, textStamp } from './project_text.js';
import { chooseSfx, patternsWith, sfxNames, sfxNumber } from './sfx_data.js';
import { sheetCols } from './sheet_strip.js';
import { showTab } from './shell.js';
import { showSprite } from './sprite_editor.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';
import { Consts, UseKind, blockSprites, codeUses, constsOf, usesText } from './uses_rules.js';
import { jumpMade } from './way_back.js';

/** The page's place among the panel's. */
export const PAGE_USES = 4;

/** What the uses are listed of: a sprite with the size of its block in sprites, a sound, a pattern. */
export interface Subject {
    kind: UseKind;
    index: number;
    w: number;
    h: number;
}

/** A use: where it is as its row says, what more the row says, and how to go there. */
interface Row {
    place: string;
    text: string;
    go: (() => boolean) | null;
}

/** The uses in one layer, in the patterns, or in one file. */
interface Group {
    key: string;
    kind: string;
    name: string;
    /** How many uses it has: more than its rows when the engine handed back the first ones. */
    count: number;
    rows: Row[];
}

/** A group of more rows than this starts folded. */
export const FOLD_OVER = 20;

/** The most cells of a layer that are listed. */
export const MOST_CELLS = 500;

/** How long the maps have not changed for, in frames, before the list is made again. */
const REST = 20;

/** The characters of a row's place, and the room at a row's sides. */
const PLACE_CHARS = 12;
const ROW_PAD = 4;

let subject: Subject | null = null;
let groups: Group[] = [];
let summary = '';
/** What the list was made from, what it is to be made from once that rests, and since when. */
let madeFrom: string | null = null;
let wanted = '';
let wantedAt = 0;
/** The last frame the page was drawn in: a page shown again shows what is so now. */
let drawnAt = -1;
/** The groups that are folded, and those that were seen: a group starts folded or not once. */
let shut = new Set<string>();
let seen = new Set<string>();
/** How often the list was made, for tests. */
let made = 0;

/** List the uses of a thing, on the panel's USES page. */
export function usesOf(of: Subject): void {
    subject = { ...of, w: Math.max(1, of.w), h: Math.max(1, of.h) };
    groups = [];
    summary = '';
    madeFrom = null;
    shut = new Set();
    seen = new Set();
    kit.scrollTo('uses', 0);
    st.panelOpen = true;
    st.panelPage = PAGE_USES;
}

/** The sprites the subject is, when it is a sprite. */
function sprites(of: Subject): number[] {
    return blockSprites(of.index, of.w, of.h, sheetCols(), sheetTileCount());
}

/** What the subject is called: `Sprite 64 · 4x4`, `Sound 003 · lamp`. */
function subjectText(of: Subject): string {
    if (of.kind === 'sprite') {
        return `Sprite ${of.index}${of.w > 1 || of.h > 1 ? ` \u00b7 ${of.w}x${of.h}` : ''}`;
    }
    const name = (of.kind === 'sound' ? sfxNames : musNames)[of.index];
    const what = of.kind === 'sound' ? 'Sound' : 'Pattern';
    return `${what} ${sfxNumber(of.index)}${name ? ` \u00b7 ${name}` : ''}`;
}

/** Go to the subject on its tab. */
function goToSubject(of: Subject): void {
    st.helpOverlay = false;
    if (of.kind === 'sprite') {
        showTab(TAB_SPRITES);
        showSprite(of.index, of.w, of.h);
    } else if (of.kind === 'sound') {
        showTab(TAB_SFX);
        chooseSfx(of.index);
    } else {
        showTab(TAB_MUSIC);
        choosePattern(of.index);
    }
}

/** The row that says how many uses of a group are not listed. */
function moreRow(count: number): Row {
    return { place: '', text: `and ${count} more`, go: null };
}

/** The groups of the maps' layers that have one of some sprites. */
function mapGroups(of: Subject): Group[] {
    const drawn = sprites(of);
    const tiles = drawn.map((sprite) => sprite + 1);
    const list: Group[] = [];
    // A block says which of its sprites a cell has
    const which = (tile: number) => (drawn.length > 1 ? `sprite ${tile - 1}` : '');
    const join = (...parts: string[]) => parts.filter((part) => part !== '').join(' \u00b7 ');

    if (tiles.length === 0) return list;
    map.list().forEach((name, slot) => {
        if (!name) return;
        const room = dev.roomSize(slot);
        const roomOf = (x: number, y: number) =>
            room.w > 0 && room.h > 0
                ? `room ${Math.floor(x / room.w)},${Math.floor(y / room.h)}`
                : '';
        map.layers(slot).forEach((layer, at) => {
            const rows: Row[] = [];
            let count = 0;

            if (map.layerType(at, slot) === 'objectgroup') {
                map.layerObjects(at, slot).forEach((obj, idx) => {
                    if (!tiles.includes(obj.gid)) return;
                    const x = Math.floor(obj.x / tileW());
                    const y = Math.floor(obj.y / tileH());
                    count++;
                    if (rows.length >= MOST_CELLS) return;
                    rows.push({
                        place: `${x},${y}`,
                        text: join(
                            roomOf(x, y),
                            obj.name ? `object ${obj.name}` : 'an object',
                            which(obj.gid),
                        ),
                        go: () => goToCell(slot, name, at, x, y, idx),
                    });
                });
            } else {
                const cells = dev.tilesWith(at, tiles, slot, MOST_CELLS);
                if (!cells) return;
                count = cells.cells;
                for (let pos = 0; pos + 2 < cells.found.length; pos += 3) {
                    const x = cells.found[pos];
                    const y = cells.found[pos + 1];
                    rows.push({
                        place: `${x},${y}`,
                        text: join(roomOf(x, y), which(cells.found[pos + 2])),
                        go: () => goToCell(slot, name, at, x, y),
                    });
                }
            }
            if (count === 0) return;
            if (count > rows.length) rows.push(moreRow(count - rows.length));
            list.push({
                key: `map/${name}/${at}`,
                kind: 'MAP',
                name: `${name} \u00b7 ${layer}`,
                count,
                rows,
            });
        });
    });
    return list;
}

/** The group of the patterns that play a sound. */
function musicGroups(of: Subject): Group[] {
    const rows = patternsWith(of.index).map((pattern): Row => {
        const played = (st.musPatterns?.[pattern]?.ch ?? [])
            .map((sound, channel) => (sound === of.index ? `CH${channel + 1}` : ''))
            .filter((text) => text !== '');
        return {
            place: `pattern ${sfxNumber(pattern)}`,
            text: played.join(', '),
            go: () => {
                st.helpOverlay = false;
                showTab(TAB_MUSIC);
                choosePattern(pattern);
                return true;
            },
        };
    });

    if (rows.length === 0) return [];
    return [{ key: 'music', kind: 'MUSIC', name: 'patterns', count: rows.length, rows }];
}

/** The files of the game's code with their text, read again when one may be another. */
let code: { file: string; text: string; consts: Consts }[] = [];
let codeAt = -1;

function readCode(): void {
    const stamp = textStamp();

    if (stamp === codeAt) return;
    codeAt = stamp;
    code = [];
    for (const file of projectFiles()) {
        const text = isGameCode(file) ? readText(file) : undefined;
        if (text !== undefined) code.push({ file, text, consts: constsOf(text) });
    }
}

/**
 * The constants a file may use: its own, and those of the other files that
 * have one value in all of them.
 */
function constsFor(own: Consts): Consts {
    const all: Consts = new Map();
    const twice = new Set<string>();

    for (const { consts } of code) {
        for (const [name, value] of consts) {
            if (all.has(name) && all.get(name) !== value) twice.add(name);
            all.set(name, value);
        }
    }
    for (const name of twice) all.delete(name);
    for (const [name, value] of own) all.set(name, value);
    return all;
}

/** A group for each file of the code that draws or plays the subject. */
function codeGroups(of: Subject): Group[] {
    const drawn = of.kind === 'sprite' ? sprites(of) : [];
    const name = of.kind === 'sound' ? sfxNames[of.index] : musNames[of.index];
    const list: Group[] = [];

    readCode();
    for (const { file, text, consts } of code) {
        const lines = text.split('\n');
        const rows = codeUses(text, constsFor(consts))
            .filter(
                (use) =>
                    use.kind === of.kind &&
                    (of.kind === 'sprite'
                        ? drawn.includes(use.value as number)
                        : use.value === of.index || (name !== '' && use.value === name)),
            )
            .map((use): Row => ({
                place: `line ${use.line}`,
                text: (lines[use.line - 1] ?? '').trim(),
                go: () =>
                    goToPlace({
                        source: 'dev',
                        level: 'warning',
                        text: '',
                        file,
                        line: use.line,
                        col: use.col,
                    }),
            }));
        if (rows.length > 0) {
            list.push({ key: `code/${file}`, kind: 'CODE', name: file, count: rows.length, rows });
        }
    }
    return list;
}

/** Make the list of the subject's uses. */
function make(of: Subject): void {
    const inMaps = of.kind === 'sprite' ? mapGroups(of) : [];
    const inMusic = of.kind === 'sound' ? musicGroups(of) : [];
    const inCode = codeGroups(of);

    groups = [...inMaps, ...inMusic, ...inCode];
    summary = usesText(
        groups.reduce((sum, group) => sum + group.count, 0),
        inMaps.length,
        inMusic.length > 0 ? inMusic[0].count : 0,
        inCode.length,
    );
    for (const group of groups) {
        if (seen.has(group.key)) continue;
        seen.add(group.key);
        if (group.rows.length > FOLD_OVER) shut.add(group.key);
    }
    made++;
}

/** Make the list again if what it was made from is another, and has rested. */
function look(of: Subject): void {
    const frame = sys.frame();
    const names = of.kind === 'sprite' ? '' : (of.kind === 'sound' ? sfxNames : musNames)[of.index];
    const from = JSON.stringify([
        editsOf('map'),
        map.list(),
        tileW(),
        tileH(),
        sheetCols(),
        sheetTileCount(),
        textStamp(),
        names,
        of.kind === 'sound' ? st.musPatterns?.map((pattern) => pattern.ch) : 0,
    ]);

    const shownAgain = frame - drawnAt > 1 || frame < drawnAt;

    drawnAt = frame;
    if (from === madeFrom) return;
    if (from !== wanted) {
        wanted = from;
        wantedAt = frame;
    }
    // At once the first time, when the uses were just asked for, and on a page shown again
    if (madeFrom === null || shownAgain || frame - wantedAt >= REST || frame < wantedAt) {
        madeFrom = from;
        make(of);
    }
}

/** What the page lists, for tests: its two texts, and each group with its rows when it is open. */
export function usesShown(): {
    subject: string;
    summary: string;
    made: number;
    groups: { kind: string; name: string; count: number; open: boolean; rows: string[] }[];
} {
    return {
        subject: subject ? subjectText(subject) : '',
        summary,
        made,
        groups: groups.map((group) => ({
            kind: group.kind,
            name: group.name,
            count: group.count,
            open: !shut.has(group.key),
            rows: group.rows.map((row) => `${row.place}|${row.text}`),
        })),
    };
}

/** Draw the USES page in `rect`. */
export function drawUses(rect: DithrRect, disabled: boolean): void {
    const of = subject;

    kit.fill(rect, kit.theme.back);
    if (!of) {
        if (rect.h >= 2 * kit.size.line) {
            kit.emptyState('usesNone', rect, 'Nothing asked for', {
                detail: 'USES beside a sprite, a tile, a sound or a pattern lists where it is used',
            });
        }
        return;
    }
    look(of);

    // The first line: what the uses are of, which goes back to it, and how many there are
    const head = { x: rect.x, y: rect.y, w: rect.w, h: kit.size.line };
    const name = subjectText(of);
    const nameAt = { x: head.x + ROW_PAD, y: head.y, w: kit.textW(name), h: head.h };
    const back = kit.control('usesSubject', nameAt, {
        name: 'Go to it',
        disabled,
    });
    if ((back.hover || back.held) && !disabled) kit.fill(nameAt, kit.theme.over);
    kit.label(nameAt, name, { kind: 'link', cut: false });
    kit.label(
        {
            x: nameAt.x + nameAt.w + 2 * kit.charW(),
            y: head.y,
            w: head.x + head.w - ROW_PAD - (nameAt.x + nameAt.w + 2 * kit.charW()),
            h: head.h,
        },
        summary,
        { kind: 'dim' },
    );
    if (back.pressed) {
        jumpMade();
        goToSubject(of);
        return;
    }

    // Under it the groups, each over its rows unless it is folded
    const flat: { group: Group; row: Row | null }[] = [];
    for (const group of groups) {
        flat.push({ group, row: null });
        if (!shut.has(group.key)) for (const row of group.rows) flat.push({ group, row });
    }
    const box = { x: rect.x, y: head.y + head.h, w: rect.w, h: rect.h - head.h };
    const placeW = PLACE_CHARS * kit.charW();

    if (box.h < kit.size.line || flat.length === 0) return;
    const res = kit.list(
        'uses',
        box,
        flat.length,
        -1,
        (index, rowBox) => {
            const { group, row } = flat[index];

            if (!row) {
                const open = !shut.has(group.key);
                const fold = kit.foldRow(`usesFold:${group.key}`, rowBox, group.name, open, {
                    count: group.count,
                    kind: group.kind,
                    disabled,
                });
                if (fold.changed) {
                    if (fold.value) shut.delete(group.key);
                    else shut.add(group.key);
                }
                return;
            }
            const left = rowBox.x + ROW_PAD + 2 * kit.charW();
            if (row.place) {
                kit.label({ x: left, y: rowBox.y, w: placeW, h: rowBox.h }, row.place, {
                    kind: 'link',
                });
            }
            kit.label(
                {
                    x: left + placeW + 2 * kit.charW(),
                    y: rowBox.y,
                    w: rowBox.x + rowBox.w - ROW_PAD - (left + placeW + 2 * kit.charW()),
                    h: rowBox.h,
                },
                row.text,
                { kind: row.go ? 'plain' : 'dim' },
            );
        },
        { disabled, name: 'Uses' },
    );
    // The keys stay with the tab's own work
    if (kit.focus() === 'uses') kit.setFocus(null);
    const go = res.pressed !== null ? flat[res.pressed]?.row?.go : null;
    if (go) {
        jumpMade();
        go();
    }
}
