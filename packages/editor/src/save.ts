// ─── Saving and files changed on disk ────────────────────────────────────────
//
// Asset edits save on their own, AUTOSAVE_DELAY seconds after the last change,
// and always before Play and on quit. Code is saved with Ctrl+S. The editor's
// own settings are kept in the project's .dithr folder.
//
// The host keeps the paths of project files changed on disk until the editor
// asks for them (dev.fileChanges), each frame and just before it saves. An
// asset or open code file with no unsaved edits is loaded again, and pushed
// into the game. One with unsaved edits brings up a question: keep the
// editor's version, or load the one on disk.

import {
    fileExists,
    fileThere,
    isFileAt,
    normalPath,
    readText,
    removeText,
    writeText,
} from './fileio.js';
import { jsonText } from './json_text.js';
import { st } from './state.js';
import { CartFile, cartFilesChanged, cartFilesIn } from './cart_files.js';
import { setPath } from './json_edit.js';
import { withFormat, withNewNames } from './cart_format.js';
import { filesChanged } from './files_pane.js';
import { files, loadProjectFiles, sheetIsHex } from './project.js';
import {
    MAP_RECENT_MAX,
    FILES_OPEN_MAX,
    MAP_ZOOM_LEAST,
    MAP_ZOOM_MAX,
    TAB_CODE,
    TAB_GAME,
    TAB_NAMES,
} from './config.js';
import { MOD_NAME, restoreStatus, status, statusError, tileH, tileW } from './helpers.js';
import { NUM_PATTERNS } from './music_song.js';
import { NUM_SFX } from './sfx_notes.js';
import { OWN_COUNT, OWN_FIRST } from './waves.js';
import { lastEditOf, pushAsset } from './live.js';
import {
    fileDirty,
    lineEnding,
    loadFileState,
    saveOpenFile,
    storeFileState,
    textHash,
} from './buffer.js';
import { failedPaths, saveEnded, settleFailed, takeAgain } from './save_fail.js';
import {
    clearSpriteHistory,
    saveFlagsToDisk,
    saveSheetToDisk,
    settleSprites,
    spritesFloating,
} from './sprite_editor.js';
import { currentLevelFile, engineLevelName, resetLevelFiles, setLevelFile } from './levels.js';
import { clearMapHistory, mapFloating, saveMapToDisk, settleMap } from './map_editor.js';
import { reloadScene, saveSceneToDisk, sceneFile, scenesListed, showScene } from './scene_files.js';
import { sceneHist, settleScene } from './scene_history.js';
import { moving } from './scene_move.js';
import {
    fontClash,
    isFontFile,
    listFonts,
    reloadFont,
    saveFontToDisk,
    settleFont,
} from './font_data.js';
import { TRY_MAX } from './font_panes.js';
import { clearSfxHistory, loadSfxFromDisk, saveSfxToDisk } from './sfx_data.js';
import { clearSongHistory, loadMusFromDisk, saveMusToDisk } from './music_data.js';
import { GAME_SCALES } from './game.js';
import {
    askSheetColorsLater,
    checkSheetColors,
    loadPaletteText,
    savePaletteToDisk,
} from './palette.js';
import { loadSharedSettings } from './settings.js';
import { STRIP_MAX_ZOOM } from './sheet_strip.js';
import { clearUnloaded, isUnloaded, markUnloaded } from './unloaded.js';
import { titleChanged } from './window_title.js';
import * as kit from '../../sdk/uikit/index.js';

/** Seconds after an asset's last edit that it is saved. */
export const AUTOSAVE_DELAY = 0.5;

/** The editor's settings for this project; .dithr/ is never shared. */
export const PREFS_FILE = '.dithr/editor.json';

/** The assets the editor saves, one file each: of the maps, the scenes and the fonts, the one shown. */
type SaveKind = 'palette' | 'font' | 'sheet' | 'flags' | 'map' | 'scene' | 'sfx' | 'music';

const KINDS: SaveKind[] = ['palette', 'font', 'sheet', 'flags', 'map', 'scene', 'sfx', 'music'];

/** The file of an asset; '' when no font is chosen, or there is no scene. */
function fileOf(kind: SaveKind): string {
    if (kind === 'scene') return sceneFile();
    return kind === 'font' ? st.fontPath : files[kind];
}

function isDirty(kind: SaveKind): boolean {
    switch (kind) {
        case 'palette':
            return st.palDirty;
        case 'font':
            return st.fontDirty;
        case 'sheet':
            return st.sprDirty;
        case 'flags':
            return st.flagsDirty;
        case 'map':
            return st.mapDirty;
        case 'scene':
            return st.sceneDirty;
        case 'sfx':
            return st.sfxDirty;
        case 'music':
            return st.musDirty;
    }
}

function setClean(kind: SaveKind): void {
    if (kind === 'palette') st.palDirty = false;
    else if (kind === 'font') st.fontDirty = false;
    else if (kind === 'sheet') st.sprDirty = false;
    else if (kind === 'flags') st.flagsDirty = false;
    else if (kind === 'map') st.mapDirty = false;
    else if (kind === 'scene') st.sceneDirty = false;
    else if (kind === 'sfx') st.sfxDirty = false;
    else st.musDirty = false;
}

/** Save an asset to its file, or a copy to \p path. */
function saveKind(kind: SaveKind, quiet: boolean, path?: string): boolean {
    if (kind === 'map') return saveMapToDisk(quiet, path);
    if (kind === 'scene') return saveSceneToDisk(quiet, path);
    path ??= fileOf(kind);
    if (kind === 'palette') return savePaletteToDisk(quiet, path);
    if (kind === 'font') return saveFontToDisk(quiet, path);
    if (kind === 'sheet') return saveSheetToDisk(quiet, path);
    if (kind === 'flags') return saveFlagsToDisk(quiet, path);
    if (kind === 'sfx') return saveSfxToDisk(quiet, path);
    return saveMusToDisk(quiet, path);
}

/**
 * The order assets are written in. After a colour was removed the sheet goes
 * first: stopped between the two files, the sheet's numbers still all lie in
 * the palette, which would not be so the other way round.
 */
function inSaveOrder(kinds: SaveKind[]): SaveKind[] {
    if (!st.palRemoved) return kinds;
    return [...kinds].sort((a, b) => Number(b === 'sheet') - Number(a === 'sheet'));
}

/** When autosave first saw each asset with unsaved edits, for edits not pushed. */
const dirtySince: Record<SaveKind, number | null> = {
    palette: null,
    font: null,
    sheet: null,
    flags: null,
    map: null,
    scene: null,
    sfx: null,
    music: null,
};

/** The assets autosave saw with unsaved edits: one with none any more was saved, by hand perhaps. */
const edited = new Set<SaveKind>();

/** Paths changed on disk while the editor had unsaved edits to them, oldest first. */
const conflicts: string[] = [];

/** The asset files deleted in the FILES pane. */
const deleted = new Set<string>();

/** Whether an asset's file was deleted in the FILES pane and is still gone. */
export function wasDeleted(path: string): boolean {
    return deleted.has(normalPath(path)) && !fileExists(path);
}

/** Whether an asset waits on a question about a change on disk. */
function waiting(kind: SaveKind): boolean {
    return conflicts.some((path) => assetOf(path) === kind && holdsEdits(kind, path));
}

/** Whether the project can have several assets of a kind, of which one is edited. */
function isOneOfMany(kind: SaveKind): boolean {
    return kind === 'map' || kind === 'scene' || kind === 'font';
}

/**
 * Whether the editor's unsaved edits of an asset are to the file at a path. The
 * map editor holds one level, so edits to it are to that level's file only; and
 * of the scenes and the fonts only the one shown has any.
 */
function holdsEdits(kind: SaveKind, path: string): boolean {
    if (!isDirty(kind)) return false;
    if (!isOneOfMany(kind)) return true;
    const own = kind === 'map' ? currentLevelFile() : fileOf(kind);
    return own !== null && own !== '' && isFileAt(own, path);
}

/** Whether the project file at a path is an asset with edits that are not saved. */
export function assetDirty(path: string): boolean {
    const kind = assetOf(path);
    return kind !== null && holdsEdits(kind, path);
}

/** Take in the files changed on disk; now: look at once, as before a save. */
export function checkFiles(now = false): void {
    // Outside the dev runtime (the editor's logic tests) nothing is watched
    if (typeof dev !== 'undefined') onFilesChanged(dev.fileChanges(now));
    if (st.activeTab === TAB_CODE && st.fname) askSavedUnder(st.fname);
}

/** Save each asset whose last edit was AUTOSAVE_DELAY ago or more. Call every frame. */
export function autosave(): void {
    const now = sys.time();
    const due: SaveKind[] = [];
    let saved = false;
    for (const kind of KINDS) {
        if (!isDirty(kind)) {
            if (edited.delete(kind)) saved = true;
            dirtySince[kind] = null;
            continue;
        }
        edited.add(kind);
        // A selection floats: its source is a hole in the sheet or map, which is not written.
        // Autosave skips it (the edit stays dirty and is written once the selection is put
        // down) rather than putting it down: that would drop it under the pointer mid-drag.
        // Save, Play, quit and leaving the tab settle it first.
        if ((kind === 'sheet' && spritesFloating()) || (kind === 'map' && mapFloating())) continue;
        // Half a stroke is not written either
        if (kind === 'scene' && (sceneHist.pending.length > 0 || moving())) continue;
        if (dirtySince[kind] === null) dirtySince[kind] = now;
        const since = Math.max(lastEditOf(kind), dirtySince[kind] ?? now);
        if (now - since >= AUTOSAVE_DELAY) due.push(kind);
    }
    if (due.length > 0) {
        // A change on disk since the host last looked is asked about, not overwritten
        checkFiles(true);
        for (const kind of inSaveOrder(due)) {
            if (!isDirty(kind) || waiting(kind)) continue;
            // A palette with a colour fewer is not written while the sheet still counts it
            if (kind === 'palette' && st.palRemoved && isDirty('sheet')) continue;
            saveKind(kind, true);
            // A save that failed is tried again after another delay
            dirtySince[kind] = isDirty(kind) ? now : null;
            if (!isDirty(kind) && edited.delete(kind)) saved = true;
        }
    }
    if (saved) nameFiles();
    savePrefs();
}

// ─── Saves that failed ───────────────────────────────────────────────────────

/** Forget the failed saves there is nothing left of, and do what TRY AGAIN asked. Every frame. */
export function watchFailed(): void {
    const again = takeAgain();

    settleFailed((path) => {
        const idx = openFileIndex(path);
        return (idx >= 0 && codeDirty(idx)) || assetDirty(path);
    });
    if (!again) return;
    const paths = failedPaths();
    for (const path of paths) {
        const idx = openFileIndex(path);
        if (idx >= 0 && codeDirty(idx)) saveOpenFile(idx);
    }
    if (paths.some(assetDirty)) saveAssets();
    if (paths.length > 0 && failedPaths().length === 0) status(`Saved ${paths.join(', ')}`);
}

// ─── The files cart.json does not name ───────────────────────────────────────

/**
 * The files of the cart's that are there, and that cart.json (its text) does not
 * name: the editor has a name of its own for those, the player loads none.
 */
function unnamedFiles(text: string): CartFile[] {
    return cartFilesIn(text).filter((file) => {
        if (file.at === null || file.named || isUnloaded(file.path)) return false;
        if (file.at.join('.') === 'sprites.sheet') {
            // A sheet all on one line is of the size the cart gives: named in a cart that
            // gives another, it would not load. One with a line for each row has its own
            const oneLine = !readText(file.path)?.trim().includes('\n');
            const { sheetW = 128, sheetH = 128 } = JSON.parse(text).sprites ?? {};
            if (oneLine && (sheetW !== gfx.sheetW() || sheetH !== gfx.sheetH())) return false;
        }
        return Boolean(readText(file.path)?.trim());
    });
}

/**
 * Name in cart.json the files the editor made under names of its own, as in a
 * new project: the game has what is in them while it plays in the editor, but
 * an export and the player load only what cart.json names. Left for the next
 * save while cart.json has edits that are not saved.
 */
function nameFiles(): void {
    let named: string[] = [];
    const edit = (text: string): string => {
        named = [];
        for (const { at, path } of unnamedFiles(text)) {
            const next = at && setPath(text, at, path);
            if (!next) continue;
            text = next;
            named.push(path);
        }
        return text;
    };

    edit(readText('cart.json') ?? '');
    if (named.length === 0) return;
    // cart.json may itself have changed on disk
    checkFiles(true);
    const idx = openFileIndex('cart.json');
    if (hasConflict('cart.json') || (idx >= 0 && codeDirty(idx))) return;
    // What the status bar says of the save stays: it may be that a file was not saved
    if (!rewriteFile('cart.json', edit, true)) return;
    if (!st.msg) status(`Saved, and named in cart.json: ${named.join(', ')}`, 5);
}

/** Where the unsaved edits of the project file at a path are kept: .dithr/unsaved-<file>. */
function keptName(path: string): string {
    return `.dithr/unsaved-${normalPath(path).replace(/\//g, '-')}`;
}

/** The file an asset is saved to: for the map, the file of the level being edited. */
function ownFile(kind: SaveKind): string {
    return kind === 'map' ? (currentLevelFile() ?? fileOf(kind)) : fileOf(kind);
}

/**
 * The copy kept in .dithr of an asset's unsaved edits: asset-unsaved-<file>.
 * Not the name a code file's kept edits have (unsaved-<file>): opened in the
 * code tab, the asset's file would take the copy for edits to its text.
 */
function keptPath(kind: SaveKind): string {
    return keptName(ownFile(kind)).replace('.dithr/', '.dithr/asset-');
}

/** Whether anything has edits that are not saved: a code file that is open, or an asset. */
export function somethingToSave(): boolean {
    return st.openFiles.some((_, at) => fileDirty(at)) || KINDS.some(isDirty);
}

/**
 * Whether there are edits that will not be saved unless something is done: to
 * code, to an asset whose file could not be written or did not load, or to a
 * file asked about. Not those that autosave is about to write.
 */
export function editsWait(): boolean {
    return (
        conflictOpen() ||
        failedPaths().length > 0 ||
        st.openFiles.some((_, at) => codeDirty(at)) ||
        KINDS.some((kind) => isDirty(kind) && isUnloaded(ownFile(kind)))
    );
}

/**
 * Save every asset with unsaved edits now: before Play, for Save All, and on
 * quit (quitting). One waiting on a question is not written over the disk's
 * version. On quit, the edits of one that is not written, or could not be
 * (a file that cannot be written, or that did not load), are kept in .dithr/
 * instead, as asset-unsaved-<file>. False if an asset with edits was not saved.
 *
 * missing: also write the assets with no edits that have no file yet (Save
 * All in a new project). One with no edits that has a file is never written:
 * it is as its file is, and writing it could only lose something (a PNG sheet
 * is written in the palette's colours, a file may have just changed on disk).
 */
export function saveAssets(quitting = false, missing = false): boolean {
    let all = true;
    let saved = false;
    // A selection being moved is put down first, or it would be saved lifted
    settleSprites();
    settleMap();
    settleScene();
    settleFont();
    checkFiles(true);
    for (const kind of inSaveOrder(KINDS)) {
        if (!isDirty(kind)) {
            // A cart may have no palette.hex: one is not made for it, nor a font, nor a scene,
            // nor a map file before there is a map
            const wanted =
                kind !== 'palette' &&
                kind !== 'font' &&
                kind !== 'scene' &&
                (kind !== 'map' || map.width() > 0) &&
                !wasDeleted(ownFile(kind));
            if (missing && wanted && !fileExists(ownFile(kind)) && !saveKind(kind, true)) {
                all = false;
            }
            continue;
        }
        const held = kind === 'palette' && st.palRemoved && isDirty('sheet');
        if (!held && !waiting(kind) && saveKind(kind, true)) {
            saved = true;
            continue;
        }
        all = false;
        if (quitting) saveKind(kind, true, keptPath(kind));
    }
    // A project that was opened and closed is left as it was
    if (saved || !quitting) nameFiles();
    return all;
}

/** The files of the assets whose edits are not saved. */
export function unsavedAssets(): string[] {
    return KINDS.filter(isDirty).map(ownFile);
}

// ─── The editor's settings ───────────────────────────────────────────────────

/** The tabs by the numbers they had in the settings. */
const OLD_TABS: Record<number, string> = ['CODE', 'SPRITES', 'MAP', 'SFX', 'MUSIC'];

/** The most widths of columns that are kept: more than there are. */
const PANE_W_MAX = 32;

/** The most a wave, a volume and an effect of the SFX brush can be. */
const BRUSH_MAX = [OWN_FIRST + OWN_COUNT - 1, 7, 7];

let prefsSaved = '';
/** The pattern last chosen by hand: one that follows the music as it plays is not kept. */
let patternKept = 0;

function prefsJson(): string {
    if (!st.musPlaying) patternKept = st.musSel;
    return jsonText({
        // The tab to open on next time; the game's shows nothing until it plays
        tab: TAB_NAMES[st.editTab],
        fontTry: st.fontTry,
        fontTryScale: st.fontTryScale,
        gameScale: st.gameScale,
        panel: st.panelOpen,
        panelPage: st.panelPage,
        panelH: st.panelH,
        paneW: st.paneW,
        stripZoom: st.stripZoom,
        mapZoom: st.mapZoom,
        mapFit: st.mapFit,
        mapRecent: st.mapRecent.map((used) => [used.tile, used.w, used.h]),
        // What was chosen on each tab, to open on next time
        sprite: st.sprSel,
        map: map.width() > 0 ? map.current() : '',
        mapLayer: st.mapLayer,
        scene: sceneFile(),
        sound: st.sfxSel,
        brush: [st.sfxWave, st.sfxVol, st.sfxFx],
        pattern: patternKept,
        filesOpen: st.filesOpen,
        sideShut: st.sideShut,
        apiShut: st.apiShut,
        outlineShut: st.outlineShut,
        swatch: st.sprSwatch,
        animShut: st.animShut,
        mapSideShut: st.mapSideShut,
        sceneSideShut: st.sceneSideShut,
        musSongShut: st.musSongShut,
        // The game's own window: whether it is used, and where it was last
        popOut: dev.popOut(),
        gameWindow: dev.gameWindow(),
        // The editor's, once it has rested somewhere
        editorWindow: dev.editorWindow(),
    });
}

/** Whether a value read from the settings is a whole number from 0 to `most`. */
function isUpTo(value: unknown, most: number): value is number {
    return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= most;
}

/**
 * Choose what was chosen on each tab when the project was last closed. What is
 * no longer there, as a sprite of a sheet since made smaller or a map since
 * deleted, leaves the first one chosen.
 */
function loadChosen(prefs: Record<string, unknown>): void {
    const sprites = Math.floor(gfx.sheetW() / tileW()) * Math.floor(gfx.sheetH() / tileH());
    const brush = prefs.brush;

    if (isUpTo(prefs.sprite, sprites - 1)) st.sprSel = prefs.sprite;
    if (isUpTo(prefs.sound, NUM_SFX - 1)) st.sfxSel = prefs.sound;
    // A wave that is empty now is left by the SFX tab as it opens
    if (
        Array.isArray(brush) &&
        brush.length === BRUSH_MAX.length &&
        brush.every((value, at) => isUpTo(value, BRUSH_MAX[at]))
    ) {
        [st.sfxWave, st.sfxVol, st.sfxFx] = brush;
    }
    if (isUpTo(prefs.pattern, NUM_PATTERNS - 1)) st.musSel = prefs.pattern;
    const scene = files.scenes.indexOf(prefs.scene as string);
    if (scene >= 0) showScene(scene);
    // The layer is one of the map that was shown: with another map it is the first
    const name = prefs.map;
    if (typeof name !== 'string' || name === '' || !map.list().includes(name)) return;
    if (name !== map.current() && !map.load(name)) return;
    if (isUpTo(prefs.mapLayer, map.layers().length - 1)) st.mapLayer = prefs.mapLayer;
}

/** Whether a value in the settings is a window's place. */
function isPlace(value: any): value is DevPlace {
    return (
        typeof value === 'object' &&
        value !== null &&
        ['x', 'y', 'w', 'h'].every((k) => Number.isInteger(value[k]) && Math.abs(value[k]) < 1e6)
    );
}

/** Read the editor's settings for this project. */
export function loadPrefs(): void {
    const raw = readText(PREFS_FILE);
    if (!raw) return;
    try {
        const prefs = JSON.parse(raw);
        // First: whatever else is wrong with the settings, the window opens where it was
        const place = prefs.editorWindow;
        if (isPlace(place)) dev.editorWindow({ ...place, maximized: place.maximized === true });
        // Kept as a number before there was a FONT tab
        const tab = TAB_NAMES.indexOf(OLD_TABS[prefs.tab] ?? prefs.tab);
        if (tab >= 0 && tab !== TAB_GAME) {
            st.activeTab = tab;
            st.editTab = tab;
        }
        if (typeof prefs.fontTry === 'string') st.fontTry = prefs.fontTry.slice(0, TRY_MAX);
        if ([1, 2, 3].includes(prefs.fontTryScale)) st.fontTryScale = prefs.fontTryScale;
        if (GAME_SCALES.includes(prefs.gameScale)) st.gameScale = prefs.gameScale;
        if (typeof prefs.panel === 'boolean') st.panelOpen = prefs.panel;
        if ([0, 1, 2, 3, 4].includes(prefs.panelPage as number))
            st.panelPage = prefs.panelPage as number;
        // The panel's top edge; kept within the window as it is laid out
        if (Number.isInteger(prefs.panelH) && prefs.panelH >= 0) st.panelH = prefs.panelH;
        // The columns' edges, the same
        if (typeof prefs.paneW === 'object' && prefs.paneW !== null) {
            st.paneW = Object.fromEntries(
                Object.entries(prefs.paneW as Record<string, number>)
                    .filter(([, wide]) => Number.isInteger(wide) && wide > 0 && wide < 1e5)
                    .slice(0, PANE_W_MAX),
            );
        }
        if (Number.isInteger(prefs.stripZoom) && prefs.stripZoom >= 0) {
            st.stripZoom = Math.min(prefs.stripZoom, STRIP_MAX_ZOOM);
        }
        // A whole zoom, or a half, a quarter or an eighth
        const zoom = prefs.mapZoom;
        if (
            typeof zoom === 'number' &&
            zoom >= MAP_ZOOM_LEAST &&
            zoom <= MAP_ZOOM_MAX &&
            (Number.isInteger(zoom) || Number.isInteger(Math.log2(zoom)))
        ) {
            st.mapZoom = zoom;
        }
        if (typeof prefs.mapFit === 'boolean') st.mapFit = prefs.mapFit;
        // Tiles that are no longer on the sheet are left out where the list is shown
        if (Array.isArray(prefs.mapRecent)) {
            st.mapRecent = prefs.mapRecent
                .filter(
                    (used: unknown) =>
                        Array.isArray(used) &&
                        used.length === 3 &&
                        used.every((n) => Number.isInteger(n) && n >= 0 && n < 1e6) &&
                        used[1] > 0 &&
                        used[2] > 0,
                )
                .slice(0, MAP_RECENT_MAX)
                .map((used: number[]) => ({ tile: used[0], w: used[1], h: used[2] }));
        }
        loadChosen(prefs);
        // Folders that are no longer there are left out when the tree is read
        if (Array.isArray(prefs.filesOpen)) {
            st.filesOpen = [
                ...new Set<string>(
                    prefs.filesOpen.filter(
                        (dir: unknown) =>
                            typeof dir === 'string' && dir.length > 0 && dir.length <= 1024,
                    ),
                ),
            ]
                .slice(0, FILES_OPEN_MAX)
                .sort();
        }
        if (typeof prefs.sideShut === 'boolean') st.sideShut = prefs.sideShut;
        if (typeof prefs.apiShut === 'boolean') st.apiShut = prefs.apiShut;
        if (typeof prefs.outlineShut === 'boolean') st.outlineShut = prefs.outlineShut;
        if ([0, 1, 2, 3].includes(prefs.swatch)) st.sprSwatch = prefs.swatch;
        if (typeof prefs.animShut === 'boolean') st.animShut = prefs.animShut;
        if (typeof prefs.mapSideShut === 'boolean') st.mapSideShut = prefs.mapSideShut;
        if (typeof prefs.sceneSideShut === 'boolean') st.sceneSideShut = prefs.sceneSideShut;
        if (typeof prefs.musSongShut === 'boolean') st.musSongShut = prefs.musSongShut;
        // Where the game's window was, before it is opened
        if (isPlace(prefs.gameWindow)) dev.gameWindow(prefs.gameWindow);
        if (prefs.popOut === true) dev.popOut(true);
    } catch {
        // Settings that cannot be read are replaced at the next save
    }
    prefsSaved = prefsJson();
}

/** Write the editor's settings if they changed. */
export function savePrefs(): void {
    const json = prefsJson();
    // Not while the panel is being resized: once it is let go
    if (json === prefsSaved || st.dividerHeld) return;
    // Tried once per change: a folder that cannot be written is not tried every frame
    writeText(PREFS_FILE, json);
    prefsSaved = json;
}

// ─── Files changed on disk ───────────────────────────────────────────────────

/** The asset a project file holds, if it is one: any of its maps, its scenes and its fonts is. */
function assetOf(path: string): SaveKind | null {
    if (files.maps.some((mapPath) => isFileAt(mapPath, path))) return 'map';
    if (files.scenes.some((own) => isFileAt(own, path))) return 'scene';
    if (isFontFile(path)) return 'font';
    return KINDS.find((kind) => isFileAt(fileOf(kind), path)) ?? null;
}

/** The open code file at a path, or -1. */
function openFileIndex(path: string): number {
    const norm = normalPath(path);
    return st.openFiles.findIndex((f: any) => normalPath(f.path) === norm);
}

/** Whether open code file idx has unsaved edits. */
function codeDirty(idx: number): boolean {
    return idx === st.fileIdx ? st.dirty : st.openFiles[idx].dirty;
}

/** The open code file at a path when it has unsaved edits, or -1: rewriteFile then leaves it. */
export function unsavedCode(path: string): number {
    const idx = openFileIndex(path);
    return idx >= 0 && codeDirty(idx) ? idx : -1;
}

/** Read an asset file (at path) into the editor; false if it could not be. */
function loadKind(kind: SaveKind, text: string, path: string): boolean {
    switch (kind) {
        case 'palette':
            return loadPaletteText(text);
        case 'font':
            return reloadFont(path, text);
        case 'sheet':
            // The engine reads it as it did at the start: a PNG, or a .hex file, which is of the
            // size cart.json gives when it is all on one line, whatever size the sheet is now
            return dev.loadSheet(files.sheet);
        case 'flags':
            return gfx.flagsLoad(text);
        case 'map':
            return loadLevel(text, path);
        case 'scene':
            return reloadScene(path);
        case 'sfx':
            return loadSfxFromDisk(true);
        case 'music':
            // syncMusic gives the engine and the game the new patterns
            return loadMusFromDisk(true);
    }
}

/** Why the last map file that was not loaded was left out, or '' when it is not a map. */
let whyNotLoaded = '';

/**
 * Replace the level in the slot a map file is listed at, as the file now is.
 * The names the levels are saved under are read again: it may have been renamed.
 * Not one with the name of another level: a level is found, and saved to its
 * file, by its name, so one of the two would be written over the other's file.
 */
function loadLevel(text: string, path: string): boolean {
    const norm = normalPath(path);
    const slot = Math.max(
        0,
        files.maps.findIndex((mapPath) => normalPath(mapPath) === norm),
    );
    let name = '';
    whyNotLoaded = '';
    const given = dev.mapName(path);
    // One that is not a map the engine speaks of
    if (typeof given === 'string') name = engineLevelName(given) || `map_${slot}`;
    if (map.list().some((level, idx) => idx !== slot && level === name)) {
        whyNotLoaded = `another map is named ${name}`;
        return false;
    }
    if (!dev.loadMap(path, slot)) return false;
    resetLevelFiles();
    if (name) setLevelFile(name, path);
    return true;
}

/**
 * Load an asset file again and push it; false if it is gone or could not be
 * read. file: which, for an asset of several (the levels). why: for the status bar.
 */
function reloadAsset(
    kind: SaveKind,
    file: string = fileOf(kind),
    why = 'it changed on disk',
): boolean {
    const path = normalPath(file);
    const text = readText(path);
    if (text === undefined) {
        // Nothing is left to save over
        clearUnloaded(path);
        if (kind === 'font') reloadFont(path, undefined);
        status(`${path} was removed`);
        return false;
    }
    if (!loadKind(kind, text, path)) {
        // What the editor shows is not this file: it is not saved over it
        markUnloaded(path);
        const wrong = kind === 'map' && whyNotLoaded ? `${whyNotLoaded}. The` : 'the';
        statusError(`Could not load ${path}: ${wrong} editor will not save over it`);
        return false;
    }
    clearUnloaded(path);
    // The steps in the history are of the content that was replaced: applied to the new they
    // would write a mixture. The map keeps the history of the level on screen only.
    if (kind === 'sheet') clearSpriteHistory();
    else if (kind === 'map' && normalPath(currentLevelFile() ?? '') === path) clearMapHistory();
    else if (kind === 'sfx') clearSfxHistory();
    else if (kind === 'music') clearSongHistory();
    // (syncMusic pushes the music, and a font is pushed as it is read)
    if (kind !== 'music' && kind !== 'font') pushAsset(kind);
    // The edits of a level or a font other than the one reloaded are still to be saved
    if (!isOneOfMany(kind) || holdsEdits(kind, path) || !isDirty(kind)) setClean(kind);
    st.invalidateCaches();
    status(`Loaded ${path}: ${why}`);
    // A PNG sheet is quantised to the palette: load it again with the new colours,
    // and ask about a reloaded sheet's colours the palette does not have
    if (kind === 'palette' && !sheetIsHex() && !isDirty('sheet') && dev.loadSheet(files.sheet)) {
        pushAsset('sheet');
        // One held back for want of its palette
        if (isUnloaded(files.sheet)) {
            clearUnloaded(files.sheet);
            askSheetColorsLater();
        }
    }
    if (kind === 'sheet') checkSheetColors();
    const clash = kind === 'font' ? fontClash(path) : '';
    if (clash)
        statusError(`The game does not get ${path}: ${clash[0].toLowerCase()}${clash.slice(1)}`);
    return true;
}

/** Load open code file idx again, as it is on disk. `quiet` says nothing of it. */
function reloadCode(idx: number, quiet = false): void {
    const path = st.openFiles[idx].path;
    const text = readText(path);
    if (text === undefined) {
        status(`${path} was removed`);
        return;
    }
    storeFileState();
    const f = st.openFiles[idx];
    let buf = text.replace(/\r\n/g, '\n').split('\n');
    if (!buf.length) buf = [''];
    f.buf = buf;
    f.eol = lineEnding(text);
    f.baseHash = textHash(text);
    // What was kept from an earlier session was made to a file that has changed since
    removeText(keptName(path));
    f.savedBuf = buf.map((line: string) => line);
    f.dirty = false;
    f.anchor = null;
    f.cy = Math.min(f.cy, buf.length - 1);
    f.cx = Math.min(f.cx, buf[f.cy].length);
    if (idx === st.fileIdx) loadFileState(idx);
    if (!quiet) status(`Loaded ${path}: it changed on disk`);
}

/**
 * The project file at a path has other text now: the code tab takes it in if it
 * has the file open, or the person is asked about the edits made to it there.
 */
function codeFollows(path: string, quiet = false): void {
    const idx = openFileIndex(path);

    if (idx < 0) return;
    if (!codeDirty(idx)) reloadCode(idx, quiet);
    else if (!hasConflict(path)) conflicts.push(normalPath(path));
}

/**
 * The files saved from an asset's own tab while the code tab has edits to their
 * text. The question waits until they are shown or saved there: asked at once, it
 * would come again after every edit of the asset.
 */
const savedUnder = new Set<string>();

/** The question open is about a file in `savedUnder`, not about a change on disk. */
let askedUnder = '';

/**
 * How the save of an asset's file went. Its text in the code tab is another now
 * too, and cart.json says the format it was written in.
 */
export function assetSaved(path: string, ok: boolean): void {
    const idx = openFileIndex(path);

    saveEnded(path, ok);
    if (ok && !normalPath(path).startsWith('.dithr/')) sayFormat();
    if (!ok || idx < 0) return;
    if (codeDirty(idx)) savedUnder.add(normalPath(path));
    else reloadCode(idx, true);
}

/**
 * Say in cart.json the format the editor saves in, once it has written a file
 * of the project. Left for a later save while cart.json has edits that are not
 * saved, as what the status bar says of the save is.
 */
function sayFormat(): void {
    const text = readText('cart.json');
    if (text === undefined || withFormat(text) === text) return;
    const idx = openFileIndex('cart.json');
    if (hasConflict('cart.json') || (idx >= 0 && codeDirty(idx))) return;
    // Not "Saved cart.json" when it is open: the person saved something else, or nothing
    rewriteFile('cart.json', withFormat, true);
}

/** Ask about the edits the code tab has to a file, if an asset's tab saved it meanwhile. */
export function askSavedUnder(path: string): void {
    const name = normalPath(path);
    const idx = openFileIndex(path);

    if (!savedUnder.delete(name) || idx < 0 || !codeDirty(idx) || hasConflict(path)) return;
    conflicts.push(name);
    askedUnder = name;
}

/** The assets cart.json names one file for. */
const ONE_FILE = ['palette', 'sheet', 'flags', 'sfx', 'music'] as const;

/** Where the last cart.json taken in has put edits, as the status bar says it. */
let keptSaid = '';

/** Files that did not load as an asset cart.json named them for, while they are another's. */
const misnamed = new Set<string>();

/**
 * cart.json names another file for an asset: the unsaved edits were made to the
 * old one, and go there. If it cannot be written now, or waits for an answer about a
 * change on disk, they go beside it in .dithr/, and `kept` says where. False when
 * that cannot be done either: the asset then stays with its file.
 */
function leaveFile(kind: SaveKind, kept: string[]): boolean {
    const path = normalPath(fileOf(kind));

    if (isDirty(kind) && (waiting(kind) || !saveKind(kind, true))) {
        if (!saveKind(kind, true, keptPath(kind))) return false;
        kept.push(`Your edits to ${path} are in ${keptPath(kind)}`);
        setClean(kind);
    }
    if (misnamed.delete(path)) clearUnloaded(path);
    const idx = openFileIndex(path);
    const asked = conflicts.findIndex((other) => normalPath(other) === path);
    // The question was about the asset's edits, unless the code tab has some too
    if (asked >= 0 && !keptOffers.has(path) && (idx < 0 || !codeDirty(idx))) {
        conflicts.splice(asked, 1);
        if (idx >= 0) reloadCode(idx, true);
    }
    return true;
}

/**
 * Take in a cart.json that changed. It may name another file for an asset: the
 * editor then shows that one, rather than write the old asset over it at the next
 * edit. With no file there yet, what the editor has is what it will hold.
 */
export function cartChanged(): void {
    titleChanged();
    // Its editor section holds the settings shared with the project
    loadSharedSettings();
    const was = { ...files };
    loadProjectFiles();
    const now = { ...files };
    let other = ONE_FILE.filter((kind) => normalPath(was[kind]) !== normalPath(now[kind]));
    const kept: string[] = [];
    if (other.length > 0) {
        Object.assign(files, was);
        // The flags have their history with the sprites, which is cleared below
        if (other.includes('sheet') || other.includes('flags')) settleSprites();
        const left = inSaveOrder([...other]).filter((kind) => leaveFile(kind, kept));
        for (const kind of other) if (!left.includes(kind)) now[kind] = was[kind];
        other = other.filter((kind) => left.includes(kind));
        Object.assign(files, now);
    }
    resetLevelFiles();
    if (was.scenes.join('\n') !== now.scenes.join('\n')) {
        // The edits are to the file the scene shown had, and go there
        files.scenes = was.scenes;
        settleScene();
        const shown = sceneFile();
        const left = shown === '' || leaveFile('scene', kept);
        if (left) {
            files.scenes = now.scenes;
            scenesListed(shown);
        }
    }
    for (const kind of other) {
        const path = normalPath(files[kind]);
        if (!fileThere(path)) continue;
        const before = isUnloaded(path);
        const loaded = reloadAsset(kind, path, 'cart.json names it now');
        if (loaded && kind === 'flags') clearSpriteHistory();
        // The asset whose file it is can still be saved once cart.json is put right
        const shared = ONE_FILE.some((one) => one !== kind && normalPath(files[one]) === path);
        if (!loaded && !before && shared) misnamed.add(path);
    }
    keptSaid = kept.join('. ');
    if (keptSaid) status(keptSaid, 10);
}

/** Take in a project file changed on disk. */
function onFileChanged(path: string): void {
    if (normalPath(path) === 'cart.json') cartChanged();
    // The file is another once more: the question is about that now
    savedUnder.delete(normalPath(path));
    if (askedUnder === normalPath(path)) askedUnder = '';
    if (conflicts.includes(path)) return;
    const kind = assetOf(path);
    if (kind && holdsEdits(kind, path)) {
        conflicts.push(path);
        return;
    }
    codeFollows(path);
    // After the code tab has it: what is said of an asset is said last
    if (kind) reloadAsset(kind, path);
}

/** Take in project files changed on disk. */
function onFilesChanged(paths: string[]): void {
    // The tree of files may have one more, or one fewer
    if (paths.length > 0) {
        filesChanged();
        cartFilesChanged();
    }
    keptSaid = '';
    // Asked about first: with a cart.json that names another file now, the edits go elsewhere
    for (const path of paths) {
        const kind = assetOf(path);
        if (kind && holdsEdits(kind, path) && !hasConflict(path)) conflicts.push(path);
    }
    for (const path of paths) {
        onFileChanged(path);
    }
    // Once the fonts' files are taken in: one that is not listed any more may have changed too
    if (paths.some((path) => normalPath(path) === 'cart.json')) listFonts();
    // Not lost under what is said of the other files, and kept in CONSOLE once
    if (keptSaid) restoreStatus({ msg: keptSaid, msgT: 10, msgError: false });
    keptSaid = '';
}

/**
 * The code tab saved a project file. The host does not report the editor's own
 * writes as changes on disk, so an asset's file is taken in here: loaded again,
 * or asked about if the asset has unsaved edits. This is also how a file that
 * did not load is fixed from inside the editor.
 */
export function codeSaved(path: string): void {
    const kind = assetOf(path);
    if (!kind) {
        if (typeof dev !== 'undefined' && normalPath(path) === 'cart.json') listFonts();
        return;
    }
    if (!holdsEdits(kind, path)) reloadAsset(kind, path);
    else if (!hasConflict(path)) conflicts.push(normalPath(path));
}

/**
 * What to do once the editor has deleted a project file: the unsaved edits of
 * an asset in it go with it, and Save All does not make it again. The next
 * edit does. Ask before the delete, while the disk can tell which file it is.
 */
export function whenDeleted(path: string): () => void {
    const kind = assetOf(path);
    const edited = kind !== null && holdsEdits(kind, path);
    const named = [...files.maps, ...files.scenes, ...files.fonts, ...KINDS.map(fileOf)].filter(
        (own) => isFileAt(own, path),
    );

    return () => {
        clearUnloaded(path);
        for (const own of named) deleted.add(normalPath(own));
        if (kind && edited) setClean(kind);
        // The next game played does not have it, nor does an export
        if (kind === 'font') reloadFont(path, undefined);
    };
}

/**
 * Change a project file the editor writes outside its code buffers, such as
 * cart.json's editor section: edit gets its text and gives the new text, or
 * null to leave it. Not while it is open with unsaved edits or asked about;
 * an open copy is loaded again, and the status bar says it is saved unless
 * `quiet`. False, with a message, when not written.
 */
export function rewriteFile(
    path: string,
    edit: (text: string) => string | null,
    quiet = false,
): boolean {
    checkFiles(true);
    const idx = openFileIndex(path);
    if (conflicts.some((p) => normalPath(p) === normalPath(path)) || (idx >= 0 && codeDirty(idx))) {
        status(`${path} has edits that are not saved: save it first`);
        return false;
    }
    const cart = normalPath(path) === 'cart.json';
    const text = readText(path);
    if (text === undefined) {
        statusError(`Could not read ${path}`);
        return false;
    }
    // cart.json is changed under the names its members have now: see OLD_NAMES
    let changed = edit(cart ? withNewNames(text) : text);
    // What the editor writes may be new to an older dithr: see sayFormat
    if (changed !== null && cart) changed = withFormat(withNewNames(changed));
    if (changed === null) {
        statusError(`Could not change ${path} as it is now`);
        return false;
    }
    if (!writeText(path, changed)) {
        statusError(`Could not write ${path}`);
        return false;
    }
    if (idx >= 0) {
        // The editor wrote it: not news of a change on disk
        reloadCode(idx, true);
        if (!quiet) status(`Saved ${path}`);
    }
    return true;
}

/** Keep the editor's version of the first path asked about, or load the disk's. */
function answer(load: boolean): void {
    const path = conflicts.shift();
    if (path === undefined) return;
    const kind = assetOf(path);
    const idx = openFileIndex(path);
    if (askedUnder === normalPath(path)) {
        askedUnder = '';
        if (load && idx >= 0) reloadCode(idx);
        else status(`Kept your edits to ${path}: ${MOD_NAME}+S writes them`);
        return;
    }
    const offered = keptOffers.get(normalPath(path));
    if (offered !== undefined) {
        keptOffers.delete(normalPath(path));
        if (load) {
            removeText(keptName(path));
        } else if (idx >= 0) {
            // The kept edits come back over the disk's text, unsaved
            storeFileState();
            const f = st.openFiles[idx];
            f.buf = offered.replace(/\r\n/g, '\n').split('\n');
            f.dirty = true;
            f.cx = 0;
            f.cy = 0;
            f.anchor = null;
            if (idx === st.fileIdx) loadFileState(idx);
            status(`Brought back your kept edits to ${path}`);
        }
        return;
    }
    if (load) {
        // An asset that could not be loaded keeps the editor's version, which is not
        // saved over the file while it does not load
        if (idx >= 0) reloadCode(idx);
        if (kind) reloadAsset(kind, path);
        // cart.json may have dropped the font meanwhile
        if (kind === 'font') listFonts();
        return;
    }
    // The editor's version: an asset is written now, code at the next Ctrl+S.
    // Asked for by name, it is written even over a file that had not loaded
    if (kind && holdsEdits(kind, path)) {
        clearUnloaded(path);
        saveKind(kind, false);
        if (kind === 'font') listFonts();
    } else status(`Kept your edits to ${path}: Ctrl+S writes them`);
}

/** Edits kept from an earlier session that the person is asked about, by path. */
const keptOffers = new Map<string, string>();

/**
 * Ask whether to bring back the edits kept for a file that has changed on disk
 * since: K brings them back, L keeps the disk's text.
 */
export function offerKept(path: string, text: string): void {
    keptOffers.set(normalPath(path), text);
    if (!conflicts.includes(path)) conflicts.push(path);
}

/** Whether the editor is waiting to be told what to do about a change on disk to a file. */
export function hasConflict(path: string): boolean {
    return conflicts.some((p) => normalPath(p) === normalPath(path));
}

/** Whether a question about a change on disk is open: it takes the keyboard. */
export function conflictOpen(): boolean {
    return conflicts.length > 0;
}

/**
 * Draw the question, over everything, and do what is answered. Neither answer
 * is safe: one lets the edits go, the other may write over the file.
 */
export function drawConflict(): void {
    const path = conflicts[0];
    if (path === undefined) return;
    const name = normalPath(path);
    const text = keptOffers.has(name)
        ? `${name} changed on disk after your last edits to it, which were not saved.`
        : askedUnder === name
          ? `${name} was saved from its own tab. Your edits to its text here are older, and not saved.`
          : `${name} changed on disk, and your edits to it are not saved.`;
    const picked = kit.ask(
        'conflict',
        text,
        [
            { label: 'KEEP MINE', code: key.K, key: 'K' },
            { label: 'LOAD FROM DISK', code: key.L, key: 'L' },
        ],
        { unsafe: true },
    );
    if (picked !== null) answer(picked === 1);
}
