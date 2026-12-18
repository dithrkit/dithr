// ─── Editor entry point (ES module) ──────────────────────────────────────────

import { fileExists, readText } from './fileio.js';
import { files, loadProjectFiles, sheetIsHex } from './project.js';
import { st } from './state.js';
import {
    TAB_CODE,
    TAB_SPRITES,
    TAB_MAP,
    TAB_SFX,
    TAB_MUSIC,
    TAB_GAME,
    BG,
    AUTO_CLOSE,
    CH,
    FG,
    GUTFG,
    UI_FONT,
    useFont,
} from './config.js';
import { bodyRect, fillRect } from './layout.js';
import { updateDividers } from './dividers.js';
import { closeSheetView } from './sheet_strip.js';
import { clearToolTip, drawToolTip } from './toolbar.js';
import { clearCommand, command } from './commands.js';
import { clearHint } from './hint.js';
import {
    ensureVisible,
    resetBlink,
    status,
    handleTabSwitch,
    modKey,
    IS_MAC,
    MOD_NAME,
    tileW,
    tileH,
    mapOpenZoom,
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
import { closeAskOpen, drawCloseAsk, updateCloseAsk } from './close_ask.js';
import { scrollCode, updateEdit } from './edit.js';
import { updateGameKeys, drawGameTab, hideGame } from './game.js';
import { takeMessages, reportEditorError } from './console_panel.js';
import { drawPanel, drawPanelButton, syncPanel, updatePanelKeys } from './panel.js';
import { updateProblemKeys } from './problems.js';
import { drawTopBar } from './shell.js';
import * as kit from './uikit/index.js';
import {
    autosave,
    checkFiles,
    conflictOpen,
    drawConflict,
    loadPrefs,
    saveAssets,
    savePrefs,
    updateConflict,
} from './save.js';
import { drawFileTabs, drawEditor } from './draw.js';
import { drawNewColors, loadPaletteText, newColorsOpen, updateNewColors } from './palette.js';
import { updateGoto, drawGoto } from './goto.js';
import { loadSharedSettings, loadUserSettings, updateSettingsKeys } from './settings.js';
import { drawSettingsScreen, questionOpen, updateSettingsScreen } from './settings_screen.js';
import { filesChanged, filesFocused } from './files_pane.js';
import { searchFocused } from './search_pane.js';
import { cancelFileOp, drawFileOp, fileOpOpen } from './file_ops.js';
import { updateSpriteEditor, drawSpriteEditor, leaveSprites } from './sprite_editor.js';
import { cancelTabAsk, drawTabAsk, tabAskOpen } from './tab_ask.js';
import { updateMapEditor, drawMapEditor, loadMapFromDisk, settleMap } from './map_editor.js';
import { loadSfxFromDisk } from './sfx_data.js';
import { drawSfxEditor, updateSfxEditor } from './sfx_editor.js';
import { followSfx } from './sfx_play.js';
import { loadMusFromDisk } from './music_data.js';
import { drawMusicEditor, updateMusicEditor } from './music_editor.js';
import { syncMusic } from './music_play.js';

import { markUnloaded, unloadedPaths } from './unloaded.js';

// ─── Text input event handler ────────────────────────────────────────────────

function onTextInput(ch: string) {
    // The prompts (find, go to, rename, …) read the keyboard with ui.textField
    if (st.activeTab !== TAB_CODE) return;
    // The tree of files, or another of the kit's controls, has the keys
    if (kit.hasKeys()) return;
    // Nothing is typed under the settings page or the help
    if (st.settingsOpen || st.helpOverlay) return;
    // A question is answered with a key: what is typed under it is not for the code
    if (conflictOpen() || newColorsOpen() || closeAskOpen()) return;
    if (modKey()) return;
    if (st.gotoMode) return;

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
}

// ─── Lifecycle ───────────────────────────────────────────────────────────────

/** The tab shown on the last frame. */
let shownTab = TAB_CODE;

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
    status(`Could not load ${path}: the editor will not save over it`, 8);
}

function initEditor(): void {
    // Text is measured in the font, so it is chosen first, with the settings
    // that size the code's text and the window
    useFont(UI_FONT);
    loadUserSettings();
    loadSharedSettings();
    sys.textInput(true);
    evt.on('text:input', onTextInput);
    // The last save, as the window closes
    evt.on('sys:quit', () => {
        saveAssets(true);
        // Code is not written over the file without being asked: it is kept for next time
        keepUnsavedCode();
        savePrefs();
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
        const flags = readText(files.flags);
        if (flags?.trim() && !gfx.flagsLoad(flags)) notLoaded(files.flags);
        loadSfxFromDisk();
        loadMusFromDisk();
        if (map.width() === 0) loadMapFromDisk();
        // The map view opens with tiles of a size to see; the zoom last chosen is in the settings
        st.mapZoom = mapOpenZoom();
        loadPrefs();
        openFile('src/main.ts');
        // Said last, so that it is what the status line shows when the editor opens
        const bad = unloadedPaths();
        if (bad.length > 0) {
            const them = bad.length > 1 ? 'them' : 'it';
            status(`Could not load ${bad.join(', ')}: the editor will not save over ${them}`, 10);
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
        mapZoom: st.mapZoom,
        mapGhostLayers: st.mapGhostLayers,
        mapLayerVis: st.mapLayerVis,
        mapMinimap: st.mapMinimap,
        mapAutoTile: st.mapAutoTile,
        mapAutoGroups: st.mapAutoGroups,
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
        sheetHex: gfx.sheetData(),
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
    st.mapZoom = s.mapZoom || mapOpenZoom();
    st.mapGhostLayers = s.mapGhostLayers || false;
    st.mapLayerVis = s.mapLayerVis || [];
    st.mapMinimap = s.mapMinimap !== undefined ? s.mapMinimap : true;
    st.mapAutoTile = s.mapAutoTile || false;
    st.mapAutoGroups = s.mapAutoGroups || [];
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

function updateEditor(dt: number): void {
    clearHint();
    // Whatever was being moved on the tab left is put down: it is saved as shown
    if (st.activeTab !== shownTab) {
        if (shownTab === TAB_SPRITES) leaveSprites();
        else if (shownTab === TAB_MAP) settleMap();
        closeSheetView();
        clearToolTip();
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

    // Status decay
    if (st.msgT > 0) {
        st.msgT -= dt;
        if (st.msgT <= 0) st.msg = '';
    }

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
    // The engine's music player gets every pattern edit, whichever tab made it,
    // and edits are saved a moment after they stop.
    takeMessages();
    syncPanel();
    syncMusic();
    followSfx(st.activeTab === TAB_SFX);
    checkFiles();
    autosave();
    updateGameKeys();
    // While a divider is dragged, nothing else takes the mouse or the keys
    if (updateDividers()) return;

    // A question of the editor's own comes before one of a tab's
    const asked = closeAskOpen() || conflictOpen() || newColorsOpen();
    if (fileOpOpen() && (asked || st.activeTab !== TAB_CODE)) cancelFileOp();
    if (tabAskOpen() && asked) cancelTabAsk();
    // A question about a file changed on disk takes the keyboard until answered
    if (closeAskOpen()) {
        updateCloseAsk();
        return;
    }
    if (conflictOpen()) {
        updateConflict();
        return;
    }
    if (newColorsOpen()) {
        updateNewColors();
        return;
    }
    // The FILES pane asks for a name, or about a delete: its keys are taken where it is drawn
    // So do the other tabs, for a map, a layer or a sound
    if (fileOpOpen() || tabAskOpen()) return;

    // Code font size and UI scale (Ctrl+= and Ctrl+-, with Shift for the scale)
    if (updateSettingsKeys()) return;
    // The settings page (Ctrl+,) takes the keyboard while it is open
    if (updateSettingsScreen()) return;

    // The panel opens and shuts on every tab (Ctrl+J)
    if (updatePanelKeys()) return;
    // The next problem and the one before, from every tab (F8, Shift+F8)
    if (updateProblemKeys()) return;

    // Tab switching (Ctrl+1 to 6) — handled once here for all tabs
    if (handleTabSwitch()) {
        mouse.show(); // restore cursor when leaving sprite editor
        return;
    }

    // Save All (Ctrl+Shift+S)
    const saveKeys = modKey() && (key.btn(key.LSHIFT) || key.btn(key.RSHIFT)) && key.btnp(key.S);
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

    // Help overlay toggle (F1)
    if (key.btnp(key.F1)) {
        st.helpOverlay = !st.helpOverlay;
        return;
    }
    if (st.helpOverlay) {
        if (key.btnp(key.ESCAPE)) st.helpOverlay = false;
        return; // block all input while help is shown
    }

    if (st.activeTab === TAB_SPRITES) {
        updateSpriteEditor(dt);
        return;
    }
    if (st.activeTab === TAB_MAP) {
        updateMapEditor();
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
        const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
        const chord =
            modKey() && (CODE_CHORDS.some((code) => key.btnp(code)) || (shift && key.btnp(key.E)));
        if ((!filesFocused() && !searchFocused()) || !chord) {
            scrollCode();
            return;
        }
        kit.setFocus(null);
    }
    if (st.gotoMode) updateGoto();
    else updateEdit();
}

/** Draw the tab shown and the shell round it. */
function drawTabScreen(): void {
    const covered = st.helpOverlay || questionOpen();

    if (st.activeTab === TAB_GAME) {
        drawGameTab(covered);
    } else if (st.activeTab === TAB_SPRITES) {
        drawSpriteEditor(covered);
    } else if (st.activeTab === TAB_MAP) {
        drawMapEditor(covered);
    } else if (st.activeTab === TAB_SFX) {
        drawSfxEditor(covered);
    } else if (st.activeTab === TAB_MUSIC) {
        drawMusicEditor(covered);
    } else {
        drawFileTabs();
        drawEditor();
        if (st.gotoMode) drawGoto();
    }
    // The shell lies around the tab: the top bar, the panel, the status bar's end
    drawTopBar();
    drawPanel();
    drawPanelButton();
    // The game shows on its own tab alone, with nothing over it: the top bar
    // may just have opened help or the settings, or shown another tab
    if (st.activeTab !== TAB_GAME || st.helpOverlay || st.settingsOpen) hideGame();
    // The tip of the tab's tool button under the pointer
    drawToolTip();
    if (st.helpOverlay) drawHelpOverlay();
}

function drawEditorScreen(): void {
    gfx.cls(BG);
    // A command of the top bar that no update took is dropped: a prompt had the keys
    clearCommand();
    kit.begin();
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
    // The tip of the shell's control under the pointer, over everything
    kit.end();
}

// ─── Help overlay ────────────────────────────────────────────────────────────

function drawHelpOverlay() {
    const MOD = MOD_NAME;
    const pad = 4;
    // Two columns over the tab, each half as wide; the shell around it stays
    const body = bodyRect();
    const col1X = body.x + pad;
    const col2X = body.x + (body.w >> 1) + pad;
    const lh = CH + 2;

    fillRect(body, BG);
    gfx.clip(body.x, body.y, body.w, body.h);

    let y = body.y + pad;
    gfx.print('KEYBOARD SHORTCUTS  (F1 to close)', col1X, y, FG);
    y += lh + 4;

    if (st.activeTab === TAB_CODE) {
        const left = [
            '── Editing ──',
            `${MOD}+Z      Undo`,
            `${MOD}+Y      Redo`,
            `${MOD}+X      Cut`,
            `${MOD}+C      Copy`,
            `${MOD}+V      Paste`,
            `${MOD}+A      Select all`,
            `${MOD}+D      Duplicate line`,
            `${MOD}+Sh+D   Dup selection`,
            `${MOD}+Sh+K   Delete line`,
            `${MOD}+/      Toggle comment`,
            `${MOD}+Sh+Up  Move line up`,
            `${MOD}+Sh+Dn  Move line down`,
            `${MOD}+Sh+Ent Insert line above`,
            `${MOD}+Bksp   Delete word left`,
            `${MOD}+Del    Delete word right`,
            'Tab         Indent',
            'Shift+Tab   Dedent',
        ];
        const right = [
            '── Navigation ──',
            `${MOD}+F      Search every file`,
            IS_MAC ? 'Cmd+Opt+F  Search & replace' : `${MOD}+H      Search & replace`,
            'F3          Next match',
            `${MOD}+G      Go to line`,
            `${MOD}+Space  Autocomplete`,
            `${MOD}+O      Choose a file with the keys`,
            'F2          Rename what is chosen there',
            `${MOD}+B      Hide files and search`,
            `${MOD}+S      Save`,
            `${MOD}+Sh+S   Save all`,
            `${MOD}+W      Close file`,
            `${MOD}+Tab    Next file`,
            `${MOD}+Sh+Tab Prev file`,
            `${MOD}+Left   Word left`,
            `${MOD}+Right  Word right`,
            'Home        Smart home',
            'DblClick    Select word',
            'TrplClick   Select line',
            '',
            '── Tabs ──',
            `${MOD}+1-6    Code/Spr/Map/SFX/Mus/Game`,
            `${MOD}+J      Open or shut the panel`,
            'F8/Sh+F8    Next/previous problem',
            '',
            '── Settings ──',
            `${MOD}+=/-    Code text size`,
            `${MOD}+0      Code text default`,
            `${MOD}+Sh+=/- UI scale`,
            `${MOD}+Sh+0   UI scale automatic`,
            `${MOD}+,      All settings`,
        ];
        for (let i = 0; i < Math.max(left.length, right.length); i++) {
            if (i < left.length)
                gfx.print(left[i], col1X, y + i * lh, left[i][0] === '\u2500' ? FG : GUTFG);
            if (i < right.length)
                gfx.print(right[i], col2X, y + i * lh, right[i][0] === '\u2500' ? FG : GUTFG);
        }
    } else if (st.activeTab === TAB_SPRITES) {
        const left = [
            '── Tools ──',
            'B           Pen',
            'E           Eraser',
            'F           Flood fill',
            'R           Rectangle',
            'L           Line',
            'O           Circle',
            'S           Selection',
            'G           Toggle filled',
            'M           Cycle size',
            'Space or P  Anim play/stop',
            'A           Anim range start',
            'Sh+A        Anim range end',
            '[/]         Anim FPS -/+',
            '',
            '── Drawing ──',
            'Left/Right  Draw in L or R color',
            '0-9         Color on L',
            ',/.         Prev/next color',
            'X           Swap L and R',
            'Alt+click   Eyedropper',
            'Sh+X        Mirror X',
            'Sh+Y        Mirror Y',
            'D           Cycle dither',
        ];
        const right = [
            '── Transforms ──',
            'Sh+H        Flip horiz',
            'Sh+V        Flip vert',
            'Sh+R        Rotate 90\xB0',
            'Sh+Arrows   Nudge',
            'Delete      Clear sprite',
            `${MOD}+C      Copy`,
            `${MOD}+V      Paste`,
            `${MOD}+Z      Undo`,
            `${MOD}+Y      Redo`,
            `${MOD}+S      Save sprites`,
            `${MOD}+Sh+S   Save all`,
            `${MOD}+Sh+E   Export PNG`,
            'Escape      Cancel shape',
            '',
            '── Navigation ──',
            'Arrows      Select sprite',
            'N           Goto sprite',
            'Wheel, -/=  Zoom canvas',
            'Mid-drag    Pan canvas',
            'Home        Reset view',
            'Wheel       Scroll sheet',
            `${MOD}+Wheel  Zoom sheet`,
            'Tab         Whole sheet',
            '',
            '── Tabs ──',
            `${MOD}+1-6    Code/Spr/Map/SFX/Mus/Game`,
            `${MOD}+J      Open or shut the panel`,
            'F8/Sh+F8    Next/previous problem',
        ];
        for (let i = 0; i < Math.max(left.length, right.length); i++) {
            if (i < left.length)
                gfx.print(left[i], col1X, y + i * lh, left[i][0] === '\u2500' ? FG : GUTFG);
            if (i < right.length)
                gfx.print(right[i], col2X, y + i * lh, right[i][0] === '\u2500' ? FG : GUTFG);
        }
    } else if (st.activeTab === TAB_MAP) {
        const left = [
            '── Tools ──',
            'B           Pen',
            'E           Eraser',
            'F           Flood fill',
            'R           Rectangle',
            'S           Selection',
            'O           Object tool',
            'L/R click   Paint the tile of L or R',
            'X           Swap L and R',
            'Alt+click   Pick up a tile for that button',
            'Alt+drag    Pick up a stamp of tiles',
            'Sh+drag     Stamp from sheet',
            'Tab         Whole sheet',
            '',
            '── Selection ──',
            `${MOD}+C      Copy`,
            `${MOD}+V      Paste`,
            'Delete      Clear',
            'Escape      Deselect',
            '',
            '── View ──',
            'Arrows      Pan, faster with Shift',
            'Mid-click   Drag pan',
            'Space+drag  Pan camera',
            'Wheel       Pan vertical',
            'Sh+Wheel    Pan horizontal',
            '-/=         Zoom out/in',
            `${MOD}+Wheel  Zoom map or sheet`,
            'Home        Reset view',
            'M           Toggle minimap',
        ];
        const right = [
            '── Editing ──',
            '[/]         Layer below/above',
            'F2          Rename layer',
            'G           Toggle grid',
            'H           Show the other layers',
            'Escape      Cancel shape',
            `${MOD}+Z      Undo`,
            `${MOD}+Y      Redo`,
            `${MOD}+S      Save map`,
            `${MOD}+Sh+S   Save all`,
            '',
            '── Auto-tile ──',
            `${MOD}+A      Toggle auto-tile`,
            `${MOD}+Sh+A   Define/remove group`,
            '',
            '── Objects ──',
            `${MOD}+Sh+O   Add object layer`,
            'Click, drag Choose, move',
            'Drag        Draw one on an empty place',
            'Sh+click    A copy of the one chosen',
            'Delete      Delete the one chosen',
            '',
            '── Maps and layers ──',
            `${MOD}+Sh+R   Settings of the map`,
            'DblClick    Rename',
            'Click dot   Show or hide a layer',
            'Drag        Move a layer up or down',
            '',
            '── Tabs ──',
            `${MOD}+1-6    Code/Spr/Map/SFX/Mus/Game`,
            `${MOD}+J      Open or shut the panel`,
            'F8/Sh+F8    Next/previous problem',
        ];
        for (let i = 0; i < Math.max(left.length, right.length); i++) {
            if (i < left.length)
                gfx.print(left[i], col1X, y + i * lh, left[i][0] === '\u2500' ? FG : GUTFG);
            if (i < right.length)
                gfx.print(right[i], col2X, y + i * lh, right[i][0] === '\u2500' ? FG : GUTFG);
        }
    } else if (st.activeTab === TAB_SFX) {
        const left = [
            '── Notes ──',
            'Z X C V B N M  The white keys',
            'S D G H J   The black keys',
            '[/]         Octave down/up',
            'Enter       Put a rest in',
            'Backspace   Take the note out',
            'Delete      Clear the note',
            '0-7         Volume, or the value in the row',
            'W / E       Next wave / effect',
            'Sh+Up/Down  Change the value',
            `${MOD}+Sh+Up/Dn Notes up/down a step`,
            '',
            '── Moving about ──',
            'Arrows      Move the cursor',
            'Sh+Left/Rt  Select notes',
            `${MOD}+A      Select them all`,
            'Esc         Select none',
            'Home/End    First/last note',
            'Tab         Next row',
            `${MOD}+Up/Dn  The sound before/after`,
        ];
        const right = [
            '── The mouse ──',
            'Left/right  Draw / clear',
            'Shift+drag  Draw a line',
            'Alt+click   Pick up a note',
            'Drag above  Select, or set the loop',
            '',
            '── The sound ──',
            'Space       Play / stop',
            'Shift+Space Play from the cursor',
            '-/=         Speed down/up: lower is faster',
            `${MOD}+L      Loop starts here`,
            `${MOD}+Sh+L   Loop ends here`,
            'F2          Name it',
            `${MOD}+D      Duplicate it`,
            `${MOD}+Sh+E   Export a WAV`,
            '',
            '── Edit ──',
            `${MOD}+Z      Undo`,
            `${MOD}+Y      Redo`,
            `${MOD}+C / V  Copy / paste notes, or the sound`,
            `${MOD}+S      Save`,
            `${MOD}+Sh+S   Save all`,
        ];
        for (let i = 0; i < Math.max(left.length, right.length); i++) {
            if (i < left.length)
                gfx.print(left[i], col1X, y + i * lh, left[i][0] === '\u2500' ? FG : GUTFG);
            if (i < right.length)
                gfx.print(right[i], col2X, y + i * lh, right[i][0] === '\u2500' ? FG : GUTFG);
        }
    } else if (st.activeTab === TAB_MUSIC) {
        const left = [
            '── The pattern ──',
            'Up/Down     The one before/after',
            `${MOD}+Up/Dn  Eight up/down`,
            'Home/End    First/last pattern',
            'F2          Name it',
            'F           The next ending',
            'Sh+F        It just goes on',
            `${MOD}+D      Duplicate it`,
            `${MOD}+Sh+I   Insert one here`,
            `${MOD}+Sh+Del Clear it`,
            '',
            '── The channel ──',
            'Left/Right  The one before/after',
            '0-9         Its sound, by number',
            '-/=         The sound before/after',
            'Delete      No sound',
            'Enter       Hear its sound',
            'Tab         Its sound on the SFX tab',
            'M           Silence it',
            'S           Hear it alone',
        ];
        const right = [
            '── The mouse ──',
            'Left/right  Put the sound in / clear',
            'Drag down   Fill the cells',
            'Alt+click   Pick up a sound',
            'Esc         Give up the drag',
            '',
            '── Playing ──',
            'Space       Play / stop',
            'Shift+Space Play this pattern alone',
            '',
            '── Edit ──',
            `${MOD}+Z      Undo`,
            `${MOD}+Y      Redo`,
            `${MOD}+C / V  Copy / paste the pattern`,
            `${MOD}+S      Save`,
            `${MOD}+Sh+S   Save all`,
        ];
        for (let i = 0; i < Math.max(left.length, right.length); i++) {
            if (i < left.length)
                gfx.print(left[i], col1X, y + i * lh, left[i][0] === '\u2500' ? FG : GUTFG);
            if (i < right.length)
                gfx.print(right[i], col2X, y + i * lh, right[i][0] === '\u2500' ? FG : GUTFG);
        }
    } else if (st.activeTab === TAB_GAME) {
        const left = [
            '── Game ──',
            'F5          Save, and play from the start',
            'Shift+F5    Stop',
            '',
            '── While the game has the keys ──',
            'Esc         Stop',
            'F5          Reload its code',
            'Click the editor to take the keys back',
        ];
        const right = [
            '── Tabs ──',
            `${MOD}+1-6    Code/Spr/Map/SFX/Mus/Game`,
            `${MOD}+J      Open or shut the panel`,
            'F8/Sh+F8    Next/previous problem',
            `${MOD}+Sh+S   Save all`,
        ];
        for (let i = 0; i < Math.max(left.length, right.length); i++) {
            if (i < left.length)
                gfx.print(left[i], col1X, y + i * lh, left[i][0] === '\u2500' ? FG : GUTFG);
            if (i < right.length)
                gfx.print(right[i], col2X, y + i * lh, right[i][0] === '\u2500' ? FG : GUTFG);
        }
    }
    gfx.clip();
}
