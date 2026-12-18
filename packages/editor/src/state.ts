// ─── Mutable state ───────────────────────────────────────────────────────────
//
// All editor state lives on this single exported object so that every module
// can freely read *and* write it via `st.cx`, `st.buf`, etc.

import { STATUS_END_W, TAB_CODE } from './config.js';
import type { Brush } from './map_tiles.js';

export const st = {
    buf: [''], // line buffer
    cx: 0,
    cy: 0, // cursor col / row in buffer
    ox: 0,
    oy: 0, // scroll offset col / row
    anchor: null as { x: number; y: number } | null, // selection anchor {x,y} or null

    blink: 0,
    curOn: true, // cursor blink state
    fname: '', // current filename
    dirty: false,
    openFiles: [] as any[], // [{path,buf,cx,cy,ox,oy,targetOy,anchor,undoStack,redoStack,dirty,savedBuf}]
    fileIdx: -1, // active file index (-1 = no files open)
    closeAsk: '', // path of the open file with unsaved edits being asked about before it closes
    msg: '',
    msgT: 0, // status message + timer
    restored: false, // set by _restore to skip default open in _init

    // undo / redo
    MAXUNDO: 200,
    undoStack: [] as any[],
    redoStack: [] as any[],

    // find & replace

    // go to line
    gotoMode: false,
    gotoText: '',

    // smooth scrolling
    targetOy: 0,

    // modified line tracking (since last save)
    savedBuf: [] as string[], // snapshot at last save/open

    // tab state
    activeTab: TAB_CODE,
    editTab: TAB_CODE, // the last tab shown that is not the game's: the one kept for next time
    gameScale: 0, // the game's scale on its tab: 0 fits the tab, n is n pixels per game pixel
    panelOpen: false, // the panel above the status bar is open (panel.ts)
    panelPage: 0, // the page it shows: 0 PROBLEMS, 1 CONSOLE
    panelH: 0, // its height, as its top edge was left; 0 is the height it starts at
    statusEndW: STATUS_END_W, // the right end of the status bar: the counts and PANEL
    dividerHeld: false, // the panel's top edge is being dragged
    stripZoom: 0, // the sheet's zoom in its pane; 0 fits the sheet's columns
    sheetView: false, // the sheet view is open: the sheet alone, filling the tab

    // sprite editor state
    sprSel: 0,
    sprCol: 7, // the colour the left button draws in
    sprColR: 0, // ... and the right one
    sprTool: 0, // 0=pen, 1=eraser, 2=fill, 3=rect, 4=line, 5=circle
    sprScrollX: 0, // the sheet's first column and row in the sprite tab
    sprScrollY: 0,
    sprHoverX: -1, // pixel coord under cursor (-1 = none)
    sprHoverY: -1,
    sprRectAnchor: null as { x: number; y: number } | null, // {x,y} for rectangle drag start
    sprLineAnchor: null as { x: number; y: number } | null, // {x,y} for line tool start
    sprCircAnchor: null as { x: number; y: number } | null, // {x,y} for circle tool center
    sprSelAnchor: null as { x: number; y: number } | null, // {x,y} for selection marquee drag start
    sprDirty: false, // sprite sheet has unsaved changes
    flagsDirty: false, // sprite flags have unsaved changes
    palDirty: false, // palette has unsaved changes
    palRemoved: false, // a colour was removed: the sheet is saved before the palette
    sprPalEdit: false, // colour edit prompt open (for st.sprCol)
    sprPalEditTxt: '', // colour edit prompt text, rrggbb
    sprPalRemove: null as { index: number; replacement: number } | null, // colour removal being asked about
    sprSizeW: 1, // multi-tile width in tiles
    sprSizeH: 1, // multi-tile height in tiles
    sprZoom: 0, // canvas zoom override (0 = auto-fit)
    sprPanX: 0, // canvas pan offset X (pixels)
    sprPanY: 0, // canvas pan offset Y (pixels)
    sprPanning: false, // middle-click pan in progress
    sprGoto: false, // sprite goto input active
    sprGotoTxt: '', // sprite goto input text
    sprClipboard: null as { w: number; h: number; pixels: number[] } | null, // {w,h,pixels[]} for copy/paste
    sprFilled: false, // filled shape mode for rect/circle
    sprDither: 0, // dither pattern index (0=off, 1-4=presets)
    sprMirrorX: false, // horizontal symmetry
    sprMirrorY: false, // vertical symmetry
    sprPalScrollY: 0, // palette vertical scroll (in rows)
    sprAnimPlay: false, // animation preview playing
    sprAnimFrom: 0, // animation range start sprite
    sprAnimTo: 0, // animation range end sprite
    sprAnimFps: 8, // animation frames per second
    sprAnimTimer: 0, // accumulator for animation frame timing
    sprAnimFrame: 0, // the step of the round it is at (sprite_frames.ts)
    sprAnimLoop: true, // it plays round and round; else once
    sprAnimBack: false, // each round goes there and back
    animShut: false, // ANIMATION and PREVIEW are folded away. Kept with the editor's settings.
    sprSwatch: 0, // the size of the palette's swatches: 1 to 3 for S, M, L; 0 suits the palette
    sprSelRect: null as { x0: number; y0: number; x1: number; y1: number } | null, // {x0,y0,x1,y1} marquee selection in sprite pixels
    sprSelFloat: null as { x: number; y: number; w: number; h: number; pixels: number[] } | null, // {x,y,w,h,pixels[]} floating selection being moved
    sprSelDrag: null as { ox: number; oy: number } | null, // {ox,oy} drag offset when moving float
    sprLastPenX: -1, // last pen pixel X for line interpolation
    sprLastPenY: -1, // last pen pixel Y for line interpolation
    helpOverlay: false, // show keyboard shortcut help
    settingsOpen: false, // show the settings screen (settings_screen.ts)
    settingsRow: 0, // the setting chosen on it

    // map editor state
    mapCamX: 0, // viewport offset in tiles
    mapCamY: 0,
    mapLayer: 0,
    mapTile: 0,
    mapLeft: 'sheet' as 'sheet' | Brush | null, // what the left button paints: what is chosen on the sheet (mapTile, mapStampRect), tiles picked from the map, or nothing (it erases)
    mapRight: null as Brush | null, // what the right button paints, or nothing
    mapPickFrom: null as { x: number; y: number } | null, // where a drag with Alt began to pick tiles from the map
    mapTool: 0, // 0=pen, 1=eraser, 2=fill, 3=rect
    mapGridOn: true,
    // The tiles and stamps painted with last, the latest first: the top-left tile and the size in tiles
    mapRecent: [] as Brush[],
    /** The folders open in the code tab's FILES pane, by path. Kept with the editor's settings. */
    filesOpen: [] as string[],
    /** The pane the code tab's left column shows: FILES (0) or SEARCH (1). */
    sideTab: 0,
    /** That column is folded away. Kept with the editor's settings. */
    sideShut: false,
    /** MAPS and LAYERS are folded away. Kept with the editor's settings. */
    mapSideShut: false,
    mapPickScrollX: 0, // the sheet's first column and row in the map tab
    mapPickScrollY: 0,
    mapZoom: 1, // zoom of the map view, 1 to MAP_ZOOM_MAX; set from mapOpenZoom when a project opens
    mapHoverX: -1, // tile coord under cursor (-1 = none)
    mapHoverY: -1,
    mapDirty: false, // unsaved map changes
    mapRectAnchor: null as { x: number; y: number } | null, // {x,y} for rect tool drag start
    mapLastPenX: -1, // last pen tile X for interpolation
    mapLastPenY: -1,
    mapGhostLayers: false, // the layers that are not chosen are left out
    mapSelAnchor: null as { x: number; y: number } | null, // {x,y} for selection marquee start
    mapSelRect: null as { x0: number; y0: number; x1: number; y1: number } | null, // {x0,y0,x1,y1} selected tile region
    mapSelFloat: null as { x: number; y: number; w: number; h: number; tiles: number[] } | null, // {x,y,w,h,tiles[]} floating selection
    mapSelDrag: null as { ox: number; oy: number } | null, // {ox,oy} drag offset when moving float
    mapClipboard: null as { w: number; h: number; tiles: number[] } | null, // {w,h,tiles[]} for copy/paste
    mapStampAnchor: null as { x: number; y: number; right: boolean } | null, // sheet column and row where a stamp's drag started, and its button
    mapStampRect: null as { x0: number; y0: number; x1: number; y1: number } | null, // {x0,y0,x1,y1} in sheet columns and rows
    mapLayerVis: [] as boolean[], // bool per layer (true=visible)
    mapMinimap: true, // show minimap overlay
    mapAutoTile: false, // auto-tile mode active
    mapAutoGroups: [] as number[], // array of base sprite indices (each group = 16 tiles)
    mapObjSel: -1, // selected object index (-1 = none)
    mapObjDrag: null as {
        resize: boolean;
        x: number;
        y: number;
        w: number;
        h: number;
    } | null, // the drag of an object: where it was taken, or where its sizing began and from what size
    mapSpacePan: false, // spacebar+drag panning active

    // sfx editor state
    sfxSel: 0, // selected SFX index (0-63)
    sfxNote: 0, // selected note column (0-31)
    sfxField: 0, // 0=pitch, 1=waveform, 2=volume, 3=effect
    sfxScrollX: 0, // horizontal scroll in note columns
    sfxSpeed: 16, // current SFX speed
    sfxLoopStart: 0, // loop start note
    sfxLoopEnd: 0, // loop end note (0 = no loop)
    sfxPlaying: false, // preview playing
    sfxDirty: false, // unsaved changes
    sfxWave: 0, // current waveform for painting
    sfxVol: 7, // current volume for painting (0-7)
    sfxFx: 0, // current effect for painting (0-7)
    sfxListScroll: 0, // SFX list scroll offset
    sfxClipboard: null as any, // copied SFX data {notes[], speed, loopStart, loopEnd}
    sfxPlayStart: 0, // sys.time() when playback started (for position cursor)
    sfxSpaceHeld: false, // guard against Space key repeat toggling
    sfxUndoStack: [] as any[], // undo snapshots for current SFX
    sfxRedoStack: [] as any[], // redo snapshots
    sfxSelStart: -1, // multi-note selection start (-1 = no sel)
    sfxSelEnd: -1, // multi-note selection end
    sfxNoteClip: null as any, // copied note range [{pitch,waveform,volume,effect},...]
    sfxRenaming: false, // SFX rename mode active
    sfxRenameTxt: '', // SFX rename input text

    // music editor state
    musPatterns: null as { ch: number[]; flags: number }[] | null, // lazy init: [{ch:[-1,-1,-1,-1], flags:0}] × 64
    musSel: 0, // selected pattern row (0-63)
    musCol: 0, // selected channel column (0-3)
    musScrollY: 0, // pattern list scroll offset
    musPlaying: false, // music playback active
    musPlayRow: 0, // current playback pattern index
    musPlayStart: 0, // sys.time() when current SFX started
    musDirty: false, // unsaved music changes
    musClipboard: null as { ch: number[]; flags: number } | null, // copied pattern {ch[], flags}
    musUndoStack: [] as any[], // undo snapshots
    musRedoStack: [] as any[], // redo snapshots
    musMute: [false, false, false, false], // per-channel mute
    musRenaming: false, // pattern rename mode active
    musRenameTxt: '', // pattern rename input text

    // caches (invalidated on edit)
    _blockStateCache: [] as boolean[],
    _blockStateDirty: true,
    _bracketMatchCache: null as {
        cy: number;
        cx: number;
        result: { y: number; x: number } | null;
    } | null,
    _bracketDepthCache: [] as number[],
    _cacheLines: [] as string[], // the lines the two caches above were made from
    _bracketDepthDirty: true,
    _bufVersion: 0,
    _lastCacheVersion: -1,

    // minimap cache
    _mmCacheVersion: -1,
    _mmLineLens: [] as number[],

    // token cache (per-line tokenization results)
    _tokenCache: [] as any[], // [{src, inBlock, toks}] per line, made when a line is shown
    _tokenCacheVersion: -1, // buf version when cache was last built

    // autocomplete state
    acActive: false, // completion menu visible
    acItems: [] as string[], // completion candidates (strings)
    acIdx: 0, // selected item index
    acPrefix: '', // prefix being completed
    acX: 0, // screen X of popup
    acY: 0, // screen Y of popup

    invalidateCaches() {
        this._bufVersion++;
    },
};
