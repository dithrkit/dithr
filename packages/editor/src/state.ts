// ─── Mutable state ───────────────────────────────────────────────────────────
//
// All editor state lives on this single exported object so that every module
// can freely read *and* write it via `st.cx`, `st.buf`, etc.

import { STATUS_END_W, TAB_CODE } from './config.js';
import type { Brush } from './map_tiles.js';
import type { Pattern, Song } from './music_song.js';
import type { FontStep, LetterClip } from './font_data.js';
import type { Style } from './fonts.js';
import type { Flat } from './scene_flats.js';
import type { Vec } from './scene_view.js';
import type { SceneWalker } from './scene_walk.js';
import type { SfxStep } from './sfx_data.js';
import type { SfxData, SfxNote } from './sfx_notes.js';

/** A box of cells of a part that is selected, where the part stands in one of its places. */
export interface SceneSelection {
    part: number;
    /** What the part is called: with another name it is another part. */
    name: string;
    place: number;
    /** The lowest of its cells, and how many it has each way, as the part has them. */
    low: Vec;
    size: Vec;
}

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
    msgError: false, // the message says that something went wrong
    restored: false, // set by _restore to skip default open in _init

    // undo / redo
    MAXUNDO: 200,
    undoStack: [] as any[],
    redoStack: [] as any[],

    // smooth scrolling
    targetOy: 0,

    // modified line tracking (since last save)
    savedBuf: [] as string[], // snapshot at last save/open

    // tab state
    activeTab: TAB_CODE,
    editTab: TAB_CODE, // the last tab shown that is not the game's: the one kept for next time
    gameScale: 0, // the game's scale on its tab: 0 fits the tab, n is n pixels per game pixel
    panelOpen: false, // the panel above the status bar is open (panel.ts)
    panelPage: 0, // the page it shows: 0 PROBLEMS, 1 CONSOLE, 2 PERFORMANCE, 3 LIMITS, 4 USES
    panelH: 0, // its height, as its top edge was left; 0 is the height it starts at
    statusEndW: STATUS_END_W, // the right end of the status bar: the counts and PANEL
    paneW: {} as Record<string, number>, // the side columns' widths, as their edges were left (pane_width.ts)
    dividerHeld: false, // the panel's top edge or a column's is being dragged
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
    sprSizeW: 1, // multi-tile width in tiles
    sprSizeH: 1, // multi-tile height in tiles
    sprZoom: 0, // canvas zoom override (0 = auto-fit)
    sprPanX: 0, // canvas pan offset X (pixels)
    sprPanY: 0, // canvas pan offset Y (pixels)
    sprPanning: false, // middle-click pan in progress
    sprClipboard: null as { w: number; h: number; pixels: number[] } | null, // {w,h,pixels[]} for copy/paste
    sprFilled: false, // filled shape mode for rect/circle
    sprDither: 0, // dither pattern index (0=off, 1-4=presets)
    sprMirrorX: false, // horizontal symmetry
    sprMirrorY: false, // vertical symmetry
    sprTiled: false, // the sprite is shown with copies of itself round it
    sprOnion: false, // the frame before the sprite shows under it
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
    helpOverlay: false, // the help is open: the tour of the tab's parts, or the list of keys
    helpKeys: false, // ... the list of keys
    settingsOpen: false, // show the settings page (settings_screen.ts)
    settingsRow: 0, // the setting chosen on it
    settingsPage: 0, // which of its pages shows: the editor's, or the cart's (cart_page.ts)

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
    mapRooms: true, // show where the map's rooms end
    mapFlags: false, // mark the tiles whose sprite has a flag
    mapFlagMask: 0xffff, // the flags that are marked, a bit each: on the 3D tab too
    // The tiles and stamps painted with last, the latest first: the top-left tile and the size in tiles
    mapRecent: [] as Brush[],
    /** The folders open in the code tab's FILES pane, by path. Kept with the editor's settings. */
    filesOpen: [] as string[],
    /** The pane the code tab's left column shows: FILES (0) or SEARCH (1). */
    sideTab: 0,
    /** That column is folded away. Kept with the editor's settings. */
    sideShut: false,
    /** The API HELP column at its right is folded away. Kept with the editor's settings. */
    apiShut: false,
    /** OUTLINE, under FILES, is folded down to its title. Kept with the editor's settings. */
    outlineShut: false,
    /** MAPS and LAYERS are folded away. Kept with the editor's settings. */
    mapSideShut: false,
    // 3D tab state
    sceneTool: 0, // place blocks, paint a side, take blocks away (scene_blocks.ts)
    sceneShape: 0, // the shape of the block that is placed, as in the scene's file
    sceneHalf: false, // it is a cube half as large, eight to a cell
    sceneTiles: [1, 1, 1, 1, 1, 1], // its tiles: right, left, top, bottom, front, back
    sceneSides: 0, // which of them a press on the sheet changes: all, top, sides, under
    sceneTile: 1, // the tile a side is painted with
    sceneFlatKind: 0, // how a flat tile stands (scene_flat_shape.ts)
    sceneFlatTurn: 0, // ...and how it is turned, in eighths
    sceneFlatTile: { tile: 1, w: 1, h: 1 }, // its picture: the first tile, and how many
    sceneFlatBoth: true, // it shows from behind too
    /** The flat tile chosen, facesNumber() when it was, and editNumber() when it was looked at last. */
    sceneFlat: null as (Flat & { count: number; edit: number }) | null,
    scenePart: 0, // the part chosen
    scenePlace: 0, // ...and which of the places it stands at
    /** The blocks selected (scene_select.ts). */
    sceneSelected: null as SceneSelection | null,
    sceneObject: -1, // the object chosen, by its id; -1 for none
    sceneLevel: 0, // how high the grid lies
    sceneGrid: true,
    sceneCut: false, // what is above the level is hidden
    sceneLight: true,
    sceneFlags: false, // mark the tiles whose sprite has a flag: those of mapFlagMask
    /** Who walks through the scene (scene_walk.ts): the view is from their eyes. */
    sceneWalker: null as SceneWalker | null,
    walkTall: 1.4, // how large they are, in cells
    walkWide: 0.5,
    walkFlag: 0, // the flag of the tiles that stop them
    sceneDirty: false, // unsaved changes to the scene
    /** SCENES and PARTS are folded away. Kept with the editor's settings. */
    sceneSideShut: false,
    mapPickScrollX: 0, // the sheet's first column and row in the map tab
    mapPickScrollY: 0,
    mapZoom: 1, // zoom of the map view, a step of zoomRungs: MAP_ZOOM_LEAST to MAP_ZOOM_MAX; set from mapOpenZoom when a project opens
    mapFit: false, // the view shows the whole map instead, at the largest tile that lets it
    mapHoverX: -1, // tile coord under cursor (-1 = none)
    mapHoverY: -1,
    mapDirty: false, // unsaved map changes
    mapRectAnchor: null as { x: number; y: number } | null, // {x,y} for rect tool drag start
    mapLastPenX: -1, // last pen tile X for interpolation
    mapLastPenY: -1,
    mapGhostLayers: false, // the layers that are not chosen are left out
    mapSelAnchor: null as { x: number; y: number } | null, // {x,y} for selection marquee start
    mapSelRect: null as { x0: number; y0: number; x1: number; y1: number } | null, // {x0,y0,x1,y1} selected tile region
    mapSelFloat: null as { x: number; y: number; w: number; h: number; tiles: Int32Array } | null, // {x,y,w,h,tiles[]} floating selection
    mapSelDrag: null as { ox: number; oy: number } | null, // {ox,oy} drag offset when moving float
    mapClipboard: null as { w: number; h: number; tiles: Int32Array } | null, // {w,h,tiles[]} for copy/paste
    mapStampAnchor: null as { x: number; y: number; right: boolean } | null, // sheet column and row where a stamp's drag started, and its button
    mapStampRect: null as { x0: number; y0: number; x1: number; y1: number } | null, // {x0,y0,x1,y1} in sheet columns and rows
    mapLayerVis: [] as boolean[], // bool per layer (true=visible)
    mapMinimap: true, // show minimap overlay
    mapObjSel: -1, // selected object index (-1 = none)
    mapObjDrag: null as {
        resize: boolean;
        x: number;
        y: number;
        w: number;
        h: number;
    } | null, // the drag of an object: where it was taken, or where its sizing began and from what size
    mapSpacePan: false, // spacebar+drag panning active

    // font editor state
    fontPath: '', // the file of the font chosen, as cart.json lists it ('' = none)
    fontChar: 'A', // the letter chosen
    fontStyle: 0 as Style, // what is shown of it: 0=regular, 1=bold, 2=italic
    fontTool: 0, // 0=pen, 1=eraser, 2=fill, 3=rectangle, 4=line, 5=circle
    fontFilled: false, // shapes are filled
    fontMirrorX: false, // what is drawn is mirrored left to right
    fontMirrorY: false, // ... and top to bottom
    fontTry: 'The moths fly to the brightest light!', // the text to try the font on
    fontTryScale: 2, // ... and how large it is shown (1-3)
    fontDirty: false, // the font chosen has unsaved changes
    fontClip: null as LetterClip | null, // a letter copied
    fontUndoStack: [] as FontStep[], // the fonts as they were before each change
    fontRedoStack: [] as FontStep[], // ... and before each was taken back

    // sfx editor state
    sfxSel: 0, // the sound chosen (0-255)
    sfxNote: 0, // the note the cursor is on (0-31)
    sfxField: 0, // the row it is on: 0=note, 1=octave, 2=wave, 3=volume, 4=effect
    sfxSelStart: -1, // the notes selected, from where the selection began (-1 = none)
    sfxSelEnd: -1, // ... to where it was drawn
    sfxTool: 0, // 0=draw, 1=line, 2=erase
    sfxHear: true, // a note is heard as it is written
    sfxRepeat: false, // PLAY starts the sound again at its end
    sfxOct: 2, // the octave the piano's keys write in (0-5)
    sfxWave: 0, // the brush: its wave,
    sfxVol: 5, // ... its volume (0-7)
    sfxFx: 0, // ... and its effect (0-7)
    sfxPlaying: false, // the sound plays, alone
    sfxDirty: false, // unsaved changes
    sfxClipboard: null as SfxData | null, // a sound copied whole
    sfxNoteClip: null as SfxNote[] | null, // notes copied
    sfxUndoStack: [] as SfxStep[], // the sounds as they were before each change
    sfxRedoStack: [] as SfxStep[], // ... and before each was taken back

    // music editor state
    musPatterns: null as Pattern[] | null, // all 256, once they are read (music_data.ts)
    musSel: 0, // the pattern chosen (0-255)
    musCol: 0, // the channel chosen (0-3)
    musFollow: true, // the pattern that plays is chosen
    /** SONG is folded away. Kept with the editor's settings. */
    musSongShut: false,
    musPlaying: false, // the music plays
    musRound: false, // ... one pattern of it, round and round
    musPlayRow: 0, // the pattern that plays
    musPlayStart: 0, // sys.time() when it started
    musDirty: false, // unsaved changes
    musClipboard: null as Pattern | null, // a pattern copied
    musUndoStack: [] as Song[], // the song as it was before each change
    musRedoStack: [] as Song[], // ... and before each was taken back
    musMute: [false, false, false, false], // the channels that are silent

    // caches (invalidated on edit)
    _blockStateCache: [] as boolean[],
    _bracketMatchCache: null as {
        cy: number;
        cx: number;
        result: { y: number; x: number } | null;
    } | null,
    _bracketDepthCache: [] as number[],
    _cacheLines: [] as string[], // the lines the two caches above were made from
    _bufVersion: 0,
    _lastCacheVersion: -1,

    // minimap cache
    _mmCacheVersion: -1,
    _mmLineLens: [] as number[],

    // token cache (per-line tokenization results)
    _tokenCache: [] as any[], // [{src, inBlock, toks}] per line, made when a line is shown

    invalidateCaches() {
        this._bufVersion++;
    },
};
