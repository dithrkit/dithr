// ─── Editor entry point (ES module) ──────────────────────────────────────────

import { fileExists, fileThere, readText } from './fileio.js';
import { files, loadProjectFiles, sheetIsHex } from './project.js';
import { st } from './state.js';
import {
    TAB_CODE,
    TAB_FONT,
    TAB_SPRITES,
    TAB_MAP,
    TAB_SCENE,
    TAB_SFX,
    TAB_MUSIC,
    TAB_GAME,
    BG,
    AUTO_CLOSE,
    UI_FONT,
    useFont,
} from './config.js';
import { drawDividers, updateDividers } from './dividers.js';
import { closeSheetView } from './sheet_strip.js';
import { settleCartPage } from './cart_page.js';
import { clearCommand, command } from './commands.js';
import { clearHint } from './hint.js';
import {
    ensureVisible,
    resetBlink,
    status,
    handleTabSwitch,
    modKey,
    tileW,
    tileH,
    mapOpenZoom,
    ageStatus,
    statusError,
} from './helpers.js';
import {
    deleteSel,
    pushUndo,
    openFile,
    storeFileState,
    loadFileState,
    saveAllCode,
    keepUnsavedCode,
} from './buffer.js';
import { closeAskOpen, drawCloseAsk } from './close_ask.js';
import { typedCall } from './call_hint.js';
import { typedText } from './complete_list.js';
import { scrollCode, updateEdit } from './edit.js';
import { updateGameKeys, drawGameTab, hideGame, settleGame } from './game.js';
import { watchShades } from './game_shades.js';
import { watchExport } from './cart_export.js';
import { takeMessages, reportEditorError } from './console_panel.js';
import { takeReplies } from './dev_ask.js';
import { drawPanel, drawPanelButton, syncPanel, updatePanelKeys } from './panel.js';
import { samplePerf } from './perf_page.js';
import { updateProblemKeys } from './problems.js';
import { drawTopBar } from './shell.js';
import * as kit from '../../sdk/uikit/index.js';
import {
    autosave,
    editsWait,
    checkFiles,
    conflictOpen,
    drawConflict,
    loadPrefs,
    saveAssets,
    savePrefs,
    watchFailed,
} from './save.js';
import { askCodePointer, drawFileTabs, drawEditor } from './draw.js';
import { givePointer } from './pointer.js';
import { giveTitle } from './window_title.js';
import { updateFolds } from './fold.js';
import { askSheetColorsLater, drawNewColors, loadPaletteText, newColorsOpen } from './palette.js';
import {
    followTheme,
    loadSharedSettings,
    loadUserSettings,
    updateSettingsKeys,
} from './settings.js';
import { drawSettingsScreen, questionOpen, updateSettingsScreen } from './settings_screen.js';
import { filesChanged, filesFocused, renameShown } from './files_pane.js';
import { drawHelp } from './help.js';
import { drawTour, toggleHelp, tourOpen, updateHelpScreen } from './help_tour.js';
import { searchFocused } from './search_pane.js';
import { apiFocused } from './api_pane.js';
import { cancelFileOp, drawFileOp, fileOpOpen } from './file_ops.js';
import { updateSpriteEditor, drawSpriteEditor, leaveSprites, sheetText } from './sprite_editor.js';
import { stepAnim } from './sprite_anim.js';
import { drawTabAsk, dropTabAsk, tabAskOpen } from './tab_ask.js';
import { openGoto } from './goto_pop.js';
import { updateWayKeys, watchWay, wayArrowsTaken, wayListOpen } from './way_back.js';
import { showLoaded } from './map_files.js';
import { updateMapEditor, drawMapEditor, loadFirstMap, settleMap } from './map_editor.js';
import { drawSceneEditor, restScene, updateSceneEditor } from './scene_editor.js';
import { alignScenes, showLoadedScene, sceneShown, unloadedScenes } from './scene_files.js';
import { listFonts } from './font_data.js';
import { drawFontEditor, leaveFonts, updateFontEditor } from './font_editor.js';
import { loadSfxFromDisk } from './sfx_data.js';
import { drawSfxEditor, updateSfxEditor } from './sfx_editor.js';
import { followSfx } from './sfx_play.js';
import { loadMusFromDisk } from './music_data.js';
import { drawMusicEditor, updateMusicEditor, watchMusic } from './music_editor.js';
import { syncMusic } from './music_play.js';
import { syncNames } from './sound_names.js';

import { isUnloaded, markUnloaded, unloadedPaths } from './unloaded.js';
import { DARK, useTheme } from './themes.js';

// ─── Text input event handler ────────────────────────────────────────────────

function onTextInput(ch: string) {
    // The fields read the keyboard themselves
    if (st.activeTab !== TAB_CODE || st.openFiles.length === 0) return;
    // The tree of files, or another of the kit's controls, has the keys
    if (kit.hasKeys()) return;
    // Nothing is typed under the settings page or the help
    if (st.settingsOpen || st.helpOverlay) return;
    // A question is answered with a key: what is typed under it is not for the code
    if (questionOpen()) return;
    if (modKey()) return;

    // Skip over matching closing bracket already at cursor
    if ((ch === ')' || ch === ']' || ch === '}') && st.buf[st.cy][st.cx] === ch) {
        st.cx++;
        ensureVisible();
        resetBlink();
        return;
    }

    deleteSel();
    pushUndo();
    const closer = AUTO_CLOSE[ch];
    if (closer) {
        st.buf[st.cy] = st.buf[st.cy].slice(0, st.cx) + ch + closer + st.buf[st.cy].slice(st.cx);
        st.cx += 1;
    } else {
        st.buf[st.cy] = st.buf[st.cy].slice(0, st.cx) + ch + st.buf[st.cy].slice(st.cx);
        st.cx += ch.length;
    }
    st.dirty = true;
    ensureVisible();
    resetBlink();
    typedText(ch);
    typedCall(ch);
}

// ─── Lifecycle ───────────────────────────────────────────────────────────────

/** The tab shown on the last frame. */
let shownTab = TAB_CODE;
/** This frame's Esc shut the list of keys: it is not for the field that has the keys too. */
let escTaken = false;

/**
 * Run one of the editor's callbacks so that an exception in it costs the frame,
 * not the session: the engine stops a program that throws and the editor has no
 * way to start again. The error is listed in the console panel.
 */
function guarded(where: string, run: () => void): void {
    try {
        run();
    } catch (err) {
        reportEditorError(where, err);
        // Put back what a frame cut short may have left switched
        try {
            dev.layer('ui');
            gfx.clip();
            gfx.font(UI_FONT);
        } catch {
            // Nothing more can be done about it
        }
    }
}

export function _init(): void {
    guarded('init', initEditor);
}

export function _update(dt: number): void {
    guarded('update', () => updateEditor(dt));
}

export function _draw(): void {
    guarded('draw', drawEditorScreen);
}

/** A project file that is there did not load: say so, and do not save over it. */
function notLoaded(path: string): void {
    markUnloaded(path);
    statusError(`Could not load ${path}: the editor will not save over it`);
}

/** Whether there is anything in a project file to lose: one that cannot be read may have. */
function holdsSomething(path: string): boolean {
    const text = readText(path);
    return text === undefined ? fileThere(path) : text.trim() !== '';
}

function initEditor(): void {
    // Text is measured in the font, so it is chosen first, with the settings
    // that size the code's text and the window
    useFont(UI_FONT);
    // Every role's colour, before anything is drawn
    useTheme(DARK);
    loadUserSettings();
    loadSharedSettings();
    sys.textInput(true);
    evt.on('text:input', onTextInput);
    // The last save, as the window closes
    evt.on('sys:quit', () => {
        // A text being typed on the settings' CART page is cart.json's
        settleCartPage();
        try {
            saveAssets(true);
        } finally {
            // Code is not written over the file without being asked: it is kept for next time,
            // whatever became of the rest
            keepUnsavedCode();
            savePrefs();
        }
    });

    // Create a default spritesheet if none was loaded from cart
    const noSheet = gfx.sheetW() === 0 || gfx.sheetH() === 0;
    if (noSheet) {
        // Cut into the cart's tiles, as the game's own sheet is: map.draw cuts by the sheet's
        gfx.sheetCreate(128, 128, tileW(), tileH());
    }

    // Load the project. The engine loaded what its cart.json names; files it
    // does not name are read from the default names the editor saves to.
    if (!st.restored) {
        loadProjectFiles();
        // A palette.hex the cart does not name is read as the other default files are;
        // a PNG sheet quantised before it came is loaded again in its colours
        const palText = readText(files.palette);
        // A file that is there but does not load is not saved over: see unloaded.ts
        if (palText) {
            const before = dev.palette().join();
            if (!loadPaletteText(palText)) {
                notLoaded(files.palette);
            } else if (dev.palette().join() !== before && !sheetIsHex()) {
                dev.loadSheet();
            }
        }
        // (a file of nothing but whitespace holds nothing to lose)
        if (sheetIsHex()) {
            const hex = readText(files.sheet);
            if (hex?.trim() && !gfx.sheetLoad(hex)) notLoaded(files.sheet);
        } else if (noSheet && fileExists(files.sheet)) {
            // A PNG sheet is the engine's to load, and it did not
            notLoaded(files.sheet);
        }
        if (!sheetIsHex()) {
            // In another palette than its own the sheet has lost its colours: a save would write that
            if (isUnloaded(files.palette) && fileExists(files.sheet)) notLoaded(files.sheet);
            else askSheetColorsLater();
        }
        const flags = readText(files.flags);
        if (flags?.trim() && !gfx.flagsLoad(flags)) notLoaded(files.flags);
        listFonts();
        loadSfxFromDisk();
        loadMusFromDisk();
        if (map.list()[0] === undefined) loadFirstMap();
        // Each that did not load is marked, shown or not: another map may have its name, and
        // be saved to its file
        const levels = map.list();
        files.maps.forEach((path, slot) => {
            if (levels[slot] === undefined && holdsSomething(path)) notLoaded(path);
        });
        alignScenes();
        for (const path of unloadedScenes()) notLoaded(path);
        if (!sceneShown()) showLoadedScene();
        // The one the game starts on did not load, and another may have
        if (map.width() === 0) showLoaded();
        // Of two maps of one name the first is the one edited, as its file is found by the name
        map.load(map.current());
        // The map view opens with tiles of a size to see; the zoom last chosen is in the settings
        st.mapZoom = mapOpenZoom();
        loadPrefs();
        openFile('src/main.ts');
        // Said last, so that it is what the status line shows when the editor opens
        const bad = unloadedPaths();
        if (bad.length > 0) {
            const them = bad.length > 1 ? 'them' : 'it';
            statusError(`Could not load ${bad.join(', ')}: the editor will not save over ${them}`);
        }
    }
    st.restored = false;
}

export function _save() {
    storeFileState();
    return {
        openFiles: st.openFiles,
        fileIdx: st.fileIdx,
        activeTab: st.activeTab,
        sprSel: st.sprSel,
        sprCol: st.sprCol,
        sprColR: st.sprColR,
        sprTool: st.sprTool,
        sprScrollY: st.sprScrollY,
        sprSizeW: st.sprSizeW,
        sprSizeH: st.sprSizeH,
        sprFilled: st.sprFilled,
        sprMirrorX: st.sprMirrorX,
        sprMirrorY: st.sprMirrorY,
        sprTiled: st.sprTiled,
        sprOnion: st.sprOnion,
        sprPalScrollY: st.sprPalScrollY,
        sprZoom: st.sprZoom,
        sprPanX: st.sprPanX,
        sprPanY: st.sprPanY,
        sprAnimFrom: st.sprAnimFrom,
        sprAnimTo: st.sprAnimTo,
        sprAnimFps: st.sprAnimFps,
        mapCamX: st.mapCamX,
        mapCamY: st.mapCamY,
        mapLayer: st.mapLayer,
        mapTile: st.mapTile,
        mapLeft: st.mapLeft,
        mapRight: st.mapRight,
        mapTool: st.mapTool,
        mapGridOn: st.mapGridOn,
        mapRooms: st.mapRooms,
        mapFlags: st.mapFlags,
        mapFlagMask: st.mapFlagMask,
        mapZoom: st.mapZoom,
        mapFit: st.mapFit,
        mapGhostLayers: st.mapGhostLayers,
        mapLayerVis: st.mapLayerVis,
        mapMinimap: st.mapMinimap,
        sceneTool: st.sceneTool,
        sceneShape: st.sceneShape,
        sceneTiles: st.sceneTiles,
        sceneTile: st.sceneTile,
        sceneGrid: st.sceneGrid,
        sceneLight: st.sceneLight,
        sceneCut: st.sceneCut,
        sceneFlags: st.sceneFlags,
        walkTall: st.walkTall,
        walkWide: st.walkWide,
        walkFlag: st.walkFlag,
        fontPath: st.fontPath,
        fontChar: st.fontChar,
        fontStyle: st.fontStyle,
        fontTool: st.fontTool,
        sfxSel: st.sfxSel,
        sfxNote: st.sfxNote,
        sfxField: st.sfxField,
        sfxOct: st.sfxOct,
        sfxTool: st.sfxTool,
        sfxHear: st.sfxHear,
        sfxRepeat: st.sfxRepeat,
        sfxWave: st.sfxWave,
        sfxVol: st.sfxVol,
        sfxFx: st.sfxFx,
        musPatterns: st.musPatterns,
        musSel: st.musSel,
        musCol: st.musCol,
        musFollow: st.musFollow,
        sheetHex: sheetText(),
        flagsHex: gfx.flagsData(),
    };
}

export function _restore(s: any): void {
    if (s.openFiles) {
        st.openFiles = s.openFiles;
        st.fileIdx = s.fileIdx;
        if (st.fileIdx >= 0 && st.fileIdx < st.openFiles.length) {
            loadFileState(st.fileIdx);
        }
    } else {
        // Legacy single-file format
        st.buf = s.buf;
        st.cx = s.cx;
        st.cy = s.cy;
        st.ox = s.ox;
        st.oy = s.oy;
        st.fname = s.fname;
        st.dirty = s.dirty;
        st.undoStack = s.undoStack || [];
        st.redoStack = s.redoStack || [];
        st.anchor = s.anchor || null;
        st.savedBuf = s.savedBuf || [];
        if (st.fname) {
            st.openFiles = [
                {
                    path: st.fname,
                    buf: st.buf,
                    cx: st.cx,
                    cy: st.cy,
                    ox: st.ox,
                    oy: st.oy,
                    targetOy: st.oy,
                    anchor: st.anchor,
                    undoStack: st.undoStack,
                    redoStack: st.redoStack,
                    dirty: st.dirty,
                    savedBuf: st.savedBuf,
                },
            ];
            st.fileIdx = 0;
        }
    }
    st.activeTab = s.activeTab || TAB_CODE;
    st.sprSel = s.sprSel || 0;
    st.sprCol = s.sprCol ?? 7;
    st.sprColR = s.sprColR ?? 0;
    st.sprTool = s.sprTool || 0;
    st.sprScrollY = s.sprScrollY || 0;
    st.sprSizeW = s.sprSizeW || 1;
    st.sprSizeH = s.sprSizeH || 1;
    st.sprFilled = s.sprFilled || false;
    st.sprMirrorX = s.sprMirrorX || false;
    st.sprMirrorY = s.sprMirrorY || false;
    st.sprTiled = s.sprTiled === true;
    st.sprOnion = s.sprOnion === true;
    st.sprPalScrollY = s.sprPalScrollY || 0;
    st.sprZoom = s.sprZoom || 0;
    st.sprPanX = s.sprPanX || 0;
    st.sprPanY = s.sprPanY || 0;
    st.sprAnimFrom = s.sprAnimFrom || 0;
    st.sprAnimTo = s.sprAnimTo || 0;
    st.sprAnimFps = s.sprAnimFps || 8;
    st.mapCamX = s.mapCamX || 0;
    st.mapCamY = s.mapCamY || 0;
    st.mapLayer = s.mapLayer || 0;
    st.mapTile = s.mapTile || 0;
    st.mapLeft = s.mapLeft !== undefined ? s.mapLeft : 'sheet';
    st.mapRight = s.mapRight ?? null;
    st.mapTool = s.mapTool || 0;
    st.mapGridOn = s.mapGridOn !== undefined ? s.mapGridOn : true;
    st.mapRooms = s.mapRooms !== undefined ? s.mapRooms : true;
    st.mapFlags = s.mapFlags === true;
    st.mapFlagMask = typeof s.mapFlagMask === 'number' ? s.mapFlagMask & 0xffff : 0xffff;
    st.mapZoom = s.mapZoom || mapOpenZoom();
    st.mapFit = s.mapFit || false;
    st.mapGhostLayers = s.mapGhostLayers || false;
    st.mapLayerVis = s.mapLayerVis || [];
    st.mapMinimap = s.mapMinimap !== undefined ? s.mapMinimap : true;
    st.sceneTool = s.sceneTool || 0;
    st.sceneShape = s.sceneShape || 0;
    st.sceneTiles = s.sceneTiles || [1, 1, 1, 1, 1, 1];
    st.sceneTile = s.sceneTile || 1;
    st.sceneGrid = s.sceneGrid ?? true;
    st.sceneLight = s.sceneLight ?? true;
    st.sceneCut = s.sceneCut ?? false;
    st.sceneFlags = s.sceneFlags ?? false;
    st.walkTall = s.walkTall || 1.4;
    st.walkWide = s.walkWide || 0.5;
    st.walkFlag = s.walkFlag || 0;
    st.fontPath = s.fontPath || '';
    st.fontChar = s.fontChar || 'A';
    st.fontStyle = s.fontStyle || 0;
    st.fontTool = s.fontTool || 0;
    st.sfxSel = s.sfxSel || 0;
    st.sfxNote = s.sfxNote || 0;
    st.sfxField = s.sfxField || 0;
    st.sfxOct = s.sfxOct ?? 2;
    st.sfxTool = s.sfxTool || 0;
    st.sfxHear = s.sfxHear ?? true;
    st.sfxRepeat = s.sfxRepeat || false;
    st.sfxWave = s.sfxWave || 0;
    st.sfxVol = s.sfxVol ?? 5;
    st.sfxFx = s.sfxFx || 0;
    st.musPatterns = s.musPatterns || null;
    st.musSel = s.musSel || 0;
    st.musCol = s.musCol || 0;
    st.musFollow = s.musFollow ?? true;
    if (s.sheetHex) gfx.sheetLoad(s.sheetHex);
    if (s.flagsHex) gfx.flagsLoad(s.flagsHex);
    // Clamp sprite editor values to valid range for current sheet
    const sprMax = Math.max(
        0,
        Math.floor(gfx.sheetW() / tileW()) * Math.floor(gfx.sheetH() / tileH()) - 1,
    );
    st.sprSel = Math.min(st.sprSel, sprMax);
    st.sprAnimFrom = Math.min(st.sprAnimFrom, sprMax);
    st.sprAnimTo = Math.min(st.sprAnimTo, sprMax);
    if (st.sprAnimFrom > st.sprAnimTo) st.sprAnimTo = st.sprAnimFrom;
    st.targetOy = st.oy;
    st.restored = true;
    st.invalidateCaches();
}

/** The keys that, with Mod, are the code's while the tree of files has the keys. */
const CODE_CHORDS = [key.S, key.W, key.TAB, key.F, key.H, key.G, key.O, key.B];

/** The tab under the help: the pointer is on nothing of it, and what plays in it goes on. */
function restTab(dt: number): void {
    st.sprHoverX = -1;
    st.sprHoverY = -1;
    st.mapHoverX = -1;
    st.mapHoverY = -1;
    restScene();
    if (st.activeTab === TAB_SPRITES) stepAnim(dt);
    if (st.activeTab === TAB_MUSIC) watchMusic();
}

function updateEditor(dt: number): void {
    // Where the frame starts from: a jump in it leaves a mark here
    watchWay();
    followTheme();
    clearHint();
    updateFolds();
    escTaken = false;
    // Whatever was being moved on the tab left is put down: it is saved as shown
    if (st.activeTab !== shownTab) {
        if (shownTab === TAB_SPRITES) leaveSprites();
        else if (shownTab === TAB_MAP) settleMap();
        else if (shownTab === TAB_SCENE) restScene();
        else if (shownTab === TAB_FONT) leaveFonts();
        closeSheetView();
        // The tree of files is read again when its tab is shown
        if (st.activeTab === TAB_CODE) filesChanged();
        shownTab = st.activeTab;
    }
    // The tab the editor opens on next time: the last one that is not the game's
    if (st.activeTab !== TAB_GAME) st.editTab = st.activeTab;

    // Cursor blink
    st.blink += dt;
    if (st.blink >= 0.5) {
        st.blink -= 0.5;
        st.curOn = !st.curOn;
    }

    ageStatus(dt);

    // Smooth scroll interpolation
    if (st.oy !== st.targetOy) {
        const diff = st.targetOy - st.oy;
        if (Math.abs(diff) <= 1) {
            st.oy = st.targetOy;
        } else {
            const step = diff * 0.3;
            let newOy = diff < 0 ? Math.floor(st.oy + step) : Math.ceil(st.oy + step);
            newOy = Math.max(0, newOy);
            if (newOy === st.oy) {
                st.oy = st.targetOy;
            } else {
                st.oy = newOy;
            }
        }
    }

    // Play and Stop work from every tab, and the console lists every message.
    // The engine gets every pattern edit and every name, whichever tab made it,
    // and edits are saved a moment after they stop.
    takeMessages();
    takeReplies();
    watchExport();
    watchShades();
    samplePerf();
    syncPanel();
    syncMusic();
    syncNames();
    followSfx(st.activeTab === TAB_SFX);
    checkFiles();
    autosave();
    watchFailed();
    updateGameKeys();
    // While a divider is dragged, nothing else takes the mouse or the keys
    if (updateDividers()) return;

    // A question of the editor's own comes before one of a tab's
    const asked = closeAskOpen() || conflictOpen() || newColorsOpen();
    if (fileOpOpen() && (asked || st.activeTab !== TAB_CODE)) cancelFileOp();
    if (tabAskOpen() && asked) dropTabAsk();
    // A question, a name asked for, the colour picker: the keys are taken where it is drawn
    if (questionOpen()) {
        // The sprite canvas hides the pointer while it is over it
        mouse.show();
        st.sprHoverX = -1;
        st.sprHoverY = -1;
        return;
    }
    // BACK's or FORWARD's list has the pointer and the keys until it shuts: a press on it
    // is not the code's, and its Esc does not shut the help under it
    if (wayListOpen()) {
        restTab(dt);
        return;
    }

    // GO TO, on every tab and over the settings (Ctrl+P)
    if (modKey() && !key.btn(key.LSHIFT) && !key.btn(key.RSHIFT) && key.btnp(key.P)) {
        st.helpOverlay = false;
        openGoto();
        return;
    }

    // Code font size and UI scale (Ctrl+= and Ctrl+-, with Shift for the scale)
    if (updateSettingsKeys()) return;
    // The settings page (Ctrl+,) takes the keyboard while it is open
    if (updateSettingsScreen()) return;

    // The panel opens and shuts on every tab (Ctrl+J)
    if (updatePanelKeys()) return;
    // The next problem and the one before, from every tab (F8, Shift+F8)
    if (updateProblemKeys()) return;
    // Back and forward, from every tab (Alt+Left, Alt+Right)
    if (updateWayKeys()) return;

    // Tab switching (Ctrl+1 to 8) — handled once here for all tabs
    if (handleTabSwitch()) {
        mouse.show(); // restore cursor when leaving sprite editor
        return;
    }

    // Save All (Ctrl+Shift+S)
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const saveKeys = modKey() && shift && key.btnp(key.S);
    if (saveKeys || command('saveAll')) {
        const saved = saveAllCode();
        // The assets with edits are written, after a look at the disk, and those
        // that have no file yet: one with no edits is as its file is
        const assets = saveAssets(false, true);
        savePrefs();
        // A file that could not be written has said so: not "All saved" over it
        if (saved >= 0 && assets) status('All saved');
        return;
    }

    // The help (F1, Ctrl+?, which is Ctrl+Shift+/)
    // With Alt, Ctrl is AltGr, which types
    const alt = key.btn(key.LALT) || key.btn(key.RALT);
    if (key.btnp(key.F1) || (modKey() && shift && !alt && key.btnp(key.SLASH))) {
        toggleHelp();
        return;
    }
    if (st.helpOverlay) {
        if (key.btnp(key.ESCAPE)) {
            st.helpOverlay = false;
            escTaken = true;
        } else {
            updateHelpScreen();
            restTab(dt);
        }
        return; // block all input while help is shown
    }

    if (st.activeTab === TAB_FONT) {
        updateFontEditor();
        return;
    }
    if (st.activeTab === TAB_SPRITES) {
        updateSpriteEditor(dt);
        return;
    }
    if (st.activeTab === TAB_MAP) {
        updateMapEditor();
        return;
    }
    if (st.activeTab === TAB_SCENE) {
        updateSceneEditor(dt);
        return;
    }
    if (st.activeTab === TAB_SFX) {
        updateSfxEditor();
        return;
    }
    if (st.activeTab === TAB_MUSIC) {
        updateMusicEditor();
        return;
    }
    // The GAME tab's controls are pressed where they are drawn
    if (st.activeTab === TAB_GAME) return;

    // While the tree of files or a field of the search has the keys the
    // code takes none; a press in the code takes them back, and is the code's
    if (kit.hasKeys() && !mouse.btnp(mouse.LEFT)) {
        // Save, close, the next file, search, replace, go to a line and Mod+O
        // are the code's from the tree and the search too, and take the
        // keys with them
        // ... and Mod+Shift+E, which shows the tree
        const chord =
            modKey() && (CODE_CHORDS.some((code) => key.btnp(code)) || (shift && key.btnp(key.E)));
        if ((!filesFocused() && !searchFocused() && !apiFocused()) || !chord) {
            scrollCode();
            return;
        }
        kit.setFocus(null);
    }
    // As on the other tabs: the file shown, or what is lit in the tree
    if (key.btnp(key.F2)) {
        renameShown();
        return;
    }
    updateEdit();
}

/** Draw the tab shown and the shell round it. */
function drawTabScreen(): void {
    const covered = st.helpOverlay || questionOpen();
    // Under the tour the tab is drawn as it is when it can be used, for the part that is lit
    const off = covered && (questionOpen() || !tourOpen());

    // The help lies over the tab: its controls take no press and no wheel
    kit.cover(st.helpOverlay || escTaken);
    if (st.activeTab === TAB_GAME) {
        drawGameTab(covered);
    } else if (st.activeTab === TAB_FONT) {
        drawFontEditor(off);
    } else if (st.activeTab === TAB_SPRITES) {
        drawSpriteEditor(off);
    } else if (st.activeTab === TAB_MAP) {
        drawMapEditor(off);
    } else if (st.activeTab === TAB_SCENE) {
        drawSceneEditor(off);
    } else if (st.activeTab === TAB_SFX) {
        drawSfxEditor(off);
    } else if (st.activeTab === TAB_MUSIC) {
        drawMusicEditor(off);
    } else {
        drawFileTabs();
        drawEditor();
        if (!covered) askCodePointer();
    }
    const own = kit.keysSoFar();
    kit.cover(false);
    // The shell lies around the tab: the top bar, the panel, the status bar's end
    drawTopBar();
    // The tour is of the panel too, and lies over it
    kit.cover(tourOpen());
    drawDividers();
    drawPanel();
    kit.cover(false);
    drawPanelButton();
    // The game shows on its own tab alone, with nothing over it: the top bar
    // may just have opened help or the settings, or shown another tab
    if (st.activeTab !== TAB_GAME || st.helpOverlay || st.settingsOpen) hideGame();
    if (tourOpen()) drawTour();
    else if (st.helpOverlay) drawHelp(own, kit.keysSoFar().slice(own.length));
}

function drawEditorScreen(): void {
    gfx.cls(BG);
    // A command of the top bar that no update took is dropped: a prompt had the keys
    clearCommand();
    kit.begin();
    // Alt and an arrow went back or forward: a field with the keys does not move its caret too
    if (wayArrowsTaken()) kit.takeSideArrows();
    // The settings have the whole window
    if (st.settingsOpen) {
        hideGame();
        drawSettingsScreen();
    } else {
        drawTabScreen();
    }
    if (closeAskOpen()) drawCloseAsk();
    else if (conflictOpen()) drawConflict();
    else if (newColorsOpen()) drawNewColors();
    else if (fileOpOpen()) drawFileOp();
    else if (tabAskOpen()) drawTabAsk();
    settleGame();
    // The tip of the shell's control under the pointer, over everything
    kit.end();
    givePointer();
    giveTitle(editsWait());
}
