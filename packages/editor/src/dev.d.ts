// The dev runtime's `dev` namespace. Only the editor program has it, so it is
// declared here rather than in the SDK's dithr.d.ts.

type DevLayer = 'ui' | 'content';

/** An asset dev.push copies from the editor into the game. */
type DevAsset = 'sheet' | 'flags' | 'map' | 'scene' | 'sfx' | 'music' | 'palette' | 'font';

/** What the start of a PNG says of it. */
interface DevPngInfo {
    width: number;
    height: number;
    interlaced: boolean;
    bytes: number;
}

/** Where the host draws the game, in editor pixels, and its scale. */
interface DevGameView {
    x: number;
    y: number;
    w: number;
    h: number;
    /** Physical pixels per game pixel. */
    zoom: number;
}

/** How the game is doing. */
interface DevGameStats {
    /** Its frames over the last whole second of them; 0 in its first second. */
    fps: number;
    /** The frames a second it asks for. */
    target: number;
    /** How many frames it has run. */
    frame: number;
    /** The message, then the stack, of the uncaught error that stopped its code; null while it runs. */
    error: string | null;
}

/** What one frame of the game took. */
interface DevGameFrame {
    /** Its number: the first frame the game runs is 1. */
    frame: number;
    /** The seconds it lasted for the game. */
    dt: number;
    /** The game's frames over the last whole second, as it ended; 0 in the game's first second. */
    fps: number;
    /** The milliseconds its _fixedUpdate steps took. */
    fixed: number;
    /** The milliseconds its _update took. */
    update: number;
    /** The milliseconds its _draw took. */
    draw: number;
    /** The milliseconds of each sys.perfBegin that was ended in it, by name. */
    markers: Record<string, number>;
}

/** The memory the game's code has, in bytes. */
interface DevGameMemory {
    /** What its code and its values take. */
    used: number;
    /** The most they may: cart.json's runtime.memoryLimitMB. */
    limit: number;
}

/** The names of the limits `sys.usage` counts, which `dev.gameUsage` gives all of. */
type DevUsageName =
    'maxDrawCmds' | 'maxTweens' | 'maxParticles' | 'maxSaveKeys' | 'maxSaveValue' | 'jsHeapMB';

/** The system pointers the editor may show; the last is arrows in all four directions. */
type DevCursor = 'arrow' | 'text' | 'resizeX' | 'resizeY' | 'move';

/** A rectangle in whole desktop coordinates. */
interface DevRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Where the editor's window is when it is not maximized, and whether it is. */
interface DevPlace extends DevRect {
    maximized: boolean;
}

/** Where a console panel message comes from. */
type DevSource = 'game' | 'dev' | 'build' | 'types' | 'editor';

type DevLevel = 'info' | 'warning' | 'error';

/** A console panel message (dev.messages). */
interface DevMessage {
    /**
     * 'game': the game's sys.log, sys.warn, sys.error and uncaught errors.
     * 'dev': the dev runtime's notes on the game. 'build' and 'types': from
     * dithrkit dev, esbuild's results and the TypeScript compiler's errors.
     * 'editor': what the editor's status bar said; never sent by the runtime.
     */
    source: DevSource;
    level: DevLevel;
    /** May be empty on a message that only clears. */
    text: string;
    file?: string;
    /** From 1. */
    line?: number;
    /** From 1. */
    col?: number;
    /** Drop the source's earlier messages first: a new build or check replaces the last. */
    clear?: true;
}

/** Where a part stands: x, y, z and quarters to the left, 0 to 3. */
type DevScenePlace = [x: number, y: number, z: number, turn: number];

/** What a part turns about in scene.move, in cells from its corner; null for its middle. */
type DevScenePivot = [x: number | null, z: number | null];

/** The light a game has: what gfx.shades takes. */
interface DevShades {
    table: Uint8Array;
    levels: number;
    tints: number;
    dither: boolean;
}

/** The light that is everywhere in a 3D scene, and its sun's, as `light` of its file. */
interface DevSceneSky {
    sky: number;
    skyTint: number;
    sun: number;
    sunTint: number;
    /** Where the sun stands: a camera turned so, in radians, looks at it. */
    sunYaw: number;
    sunPitch: number;
}

/** A part of the 3D scene in use: its name, its size in cells, and what it has. */
interface DevScenePart {
    name: string;
    w: number;
    h: number;
    d: number;
    /** How many loose faces it has. */
    faces: number;
    /** Where it stands: its lowest corner there, and quarters to the left it is turned. */
    places: DevScenePlace[];
    pivot: DevScenePivot;
    /** scene.show has hidden it. */
    hidden: boolean;
    /** The box round all the places it stands in, in the scene. */
    left: number;
    right: number;
    bottom: number;
    top: number;
    back: number;
    front: number;
}

/** A cell of a part. */
interface DevSceneCell {
    /** The part's number, and the cell in it: the numbers setSceneCell takes. */
    part: number;
    x: number;
    y: number;
    z: number;
    /** Which of its eight half-size cubes is there, or -1 when it has none. */
    half: number;
    /** Which of those the point would be in, also of a cell that has none. */
    corner: number;
    /** How many quarters to the left the part is turned there. */
    turn: number;
    /** The number of its block, 0 for none, or those of its eight half-size cubes. */
    blocks: number[];
}

/** What is in a box of cells: along x first, then z, then y. */
interface DevSceneBlocks {
    /** The number of each cell's block, 0 for none; 0x8000 and more is a place in `halves`. */
    cells: Uint16Array;
    /** The half-size cubes of those cells, eight for each. */
    halves: Uint16Array;
}

/** A kind of block, as it is in the scene: its shape, and its tiles from the right to the back. */
interface DevSceneBlock {
    shape: number;
    tiles: number[];
}

/** A loose face under a pixel: its part, which of that part's places it is at, and its number there. */
interface DevSceneFace {
    part: number;
    place: number;
    face: number;
}

declare const dev: {
    /**
     * The layer shapes and text are drawn into: 'ui', the interface layer in
     * the editor palette (colour 0 shows the content below), or 'content',
     * the screen in the project's palette. Sprites and tiles always draw into
     * the content layer. Each layer keeps its own gfx.font size. Returns the
     * layer now in use.
     */
    layer(name?: DevLayer): DevLayer;
    /** Colours in the project's palette. */
    paletteSize(): number;
    /** The project's palette, as 0xRRGGBB numbers. */
    palette(): number[];
    /**
     * Replace the palette with 1 to 256 colours, as 0xRRGGBB numbers. The
     * sprite sheet keeps its colour numbers. false, changing nothing, for
     * any other count.
     */
    setPalette(colors: number[]): boolean;
    /**
     * Give the interface layer colours besides its 16, as 0xRRGGBB numbers:
     * they are numbered from 17, and replace those given before. false,
     * changing nothing, for more than 239.
     */
    uiColors(colors: number[]): boolean;
    /** Replace the palette with palette.hex text. false, changing nothing, if it is not one. */
    loadPalette(text: string): boolean;
    /**
     * Remove colour index: its pixels in the sprite sheet become colour
     * replacement, and every colour above it moves down one number. false,
     * changing nothing, for colour 0, numbers out of range or the same two.
     */
    removeColor(index: number, replacement: number): boolean;
    /**
     * The colours of the PNG sprite sheet last loaded that the palette does
     * not have, as 0xRRGGBB numbers, at most 256. Empty for a hex sheet.
     */
    sheetNewColors(): number[];
    /**
     * Load the project's sprite sheet again from the file its cart.json names,
     * PNG or hex, as the engine loaded it at the start; or from another, which
     * is then the project's. false if it could not.
     */
    loadSheet(path?: string): boolean;
    /**
     * Replace the project's fonts with those in the files at paths. Returns
     * the paths of the ones that could not be loaded. One with an error in it
     * leaves the font as it was; one that is not there leaves none.
     */
    loadFonts(paths: readonly string[]): string[];
    /**
     * Give the font of one of those files another text, as it is being edited: the
     * file is not read. false, changing nothing, when the text has an error in it
     * or the name of another font. The game gets it with push('font').
     */
    setFont(path: string, text: string): boolean;
    /**
     * One of dithr's own fonts, as a font's file has it but with no name, to start
     * a font from. It has no corgi. null when the family does not have the size.
     */
    builtInFont(size: DithrFontSize, family: DithrFontFamily): object | null;
    /**
     * The shape that the editor's text shows for a character past ASCII, where dithr's own fonts
     * have a box: its rows, with the leftmost pixel in bit 31. null for one that has none.
     */
    standIn(char: string): { width: number; rows: number[] } | null;
    /** Whether text shows those shapes, as it does until false is given, or the box as in a game. */
    standIns(on: boolean): void;
    /**
     * Replace the map in a slot (the first) with the project file at path, in
     * the editor's map.json format. The cart gets the slots up to it that it
     * does not have, with no map in them. false, keeping the map, if a cart
     * can have no such slot or the file could not be read.
     */
    loadMap(path: string, slot?: number): boolean;
    /**
     * Take the map in a slot out of the project in memory: the ones after it
     * move down a slot. The map in use stays in use; when it is the one
     * removed, the next is, or the last. false if there is no such slot or it
     * is the only map. No file is touched.
     */
    removeMap(slot: number): boolean;
    /**
     * Save the map in a slot (the one in use) to a project file, under another
     * name if one is given. As sys.writeFile does with the JSON of
     * map.data(slot), without its tile size, for a map of any size: that of a
     * large one does not fit in the editor's memory. Throws for a path that is not allowed.
     */
    saveMap(path: string, slot?: number, name?: string): boolean;
    /**
     * Replace the 3D scene in a slot (the first) with the project file at path.
     * false, keeping the scene, if a cart can have no such slot or the file
     * could not be read.
     */
    loadScene(path: string, slot?: number): boolean;
    /**
     * Take the scene in a slot out of the project in memory: the ones after it
     * move down a slot. The last one can go too. No file is touched.
     */
    removeScene(slot: number): boolean;
    /**
     * Save the scene in a slot (the one in use) to a project file. Kinds of block
     * that were added since it was loaded and that no cell has are left out.
     * Throws for a path that is not allowed.
     */
    saveScene(path: string, slot?: number): boolean;
    /** The names of the scenes, by slot; null for one that is not loaded. */
    sceneSlots(): (string | null)[];
    /** The slot of the scene in use, once that in `slot` is if it is given; -1 when none is loaded there. */
    sceneSlot(slot?: number): number;
    /** Give the scene in use another name, at most 63 bytes; false if it cannot have it. */
    nameScene(name: string): boolean;
    /** The parts of the scene in use, in the order of its file. */
    sceneParts(): DevScenePart[];
    /**
     * Give a part another size. Returns 0 when it has it, -1 when it cannot,
     * and otherwise how many of its blocks are past the new edge: nothing is
     * changed then, unless `force` is true.
     */
    resizeScenePart(part: number, w: number, h: number, d: number, force?: boolean): number;
    /**
     * Give a part a name that no other has, and say where it stands and, if `pivot`
     * is given, what it turns about. false, with nothing changed, if the scene
     * cannot have that.
     */
    setScenePart(
        part: number,
        name: string,
        places: readonly DevScenePlace[],
        pivot?: DevScenePivot,
    ): boolean;
    /** All of a part, for addScenePart of the same scene: the numbers of its blocks are this scene's. */
    scenePartText(part: number): string | null;
    /**
     * Add a part: what scenePartText gave, or `name`, `size` and `at` as a scene
     * file has them. It goes before the part with the number `at`, or after all,
     * and gets `name` in place of its own. Returns its number, -1 when it cannot be.
     */
    addScenePart(text: string, at?: number, name?: string): number;
    /** Take a part out of the scene: those after it have a number less. */
    removeScenePart(part: number): boolean;
    /**
     * Add an object, for scene.setObject to fill in, before the one with the id
     * `at` or after all. Returns its id, -1 when the scene has as many as it can.
     */
    addSceneObject(at?: number): number;
    /** Take an object out of the scene: those after it have an id less. */
    removeSceneObject(id: number): boolean;
    /**
     * The cell at a point of the scene, of the part with a number. Without one
     * it is of the first part that has a block there, or else of the first that
     * reaches there, and hidden parts are passed over. null where none reaches.
     */
    sceneCell(x: number, y: number, z: number, part?: number): DevSceneCell | null;
    /** Put a block in a cell of a part, or its eight half-size cubes; false if it cannot. */
    setSceneCell(part: number, x: number, y: number, z: number, blocks: readonly number[]): boolean;
    /** All that is in a box of a part, by its lowest cell and its size; null if it is not inside the part. */
    sceneBox(
        part: number,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
    ): DevSceneBlocks | null;
    /**
     * Put blocks in a box of a part, in place of all that is there. false, with
     * nothing changed, if they cannot be there.
     */
    setSceneBox(
        part: number,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        cells: Uint16Array,
        halves: Uint16Array,
    ): boolean;
    /**
     * The number of the kind of block with this shape and these six tiles, as
     * it is in the scene in a part that is turned by `turn`. It is added if the
     * scene has none like it; 0 when it has no room for one.
     */
    sceneBlock(shape: number, tiles: readonly number[], turn?: number): number;
    /** What the block with a number is like in the scene, in a part that is turned so. */
    sceneBlockAt(block: number, turn?: number): DevSceneBlock | null;
    /**
     * Loose faces of a part, `count` from the number `at` on or all of them: 22
     * numbers for each, as in the scene's file. null without such a part, or so many.
     */
    sceneFaces(part: number, at?: number, count?: number): Int32Array | null;
    /**
     * Put loose faces in a part in place of `less` of those it has from `at` on:
     * those after them have other numbers then. false, with nothing changed, if
     * they cannot be there.
     */
    setSceneFaces(part: number, at: number, less: number, faces: Int32Array): boolean;
    /** The loose face that shows at a pixel; null for a block, or nothing. */
    sceneFaceAt(sx: number, sy: number): DevSceneFace | null;
    /** Have the camera of scene.look look at the middle of a part of the screen, as large as fits it. */
    sceneView(x: number, y: number, w: number, h: number): void;
    /**
     * Leave out what is from a height on when the scene is drawn, lit and picked, with tops on the
     * blocks that are cut off; null for all of it. It holds until the scene is another.
     */
    sceneCut(height: number | null): void;
    /**
     * Mark the blocks and flat tiles of the scene, as scene.draw has just drawn it, that have a flag
     * of `shown`, a bit each: with a line round each side in the color that `inks` has for the flag,
     * 16 in all, and dots in it for flags 0 to 7. A block has the flags of all its tiles, as for
     * scene.hits. A side with several is divided among them. It is drawn into the layer in use.
     */
    sceneMarks(shown: number, inks: readonly number[]): void;
    /** Draw a line between two points of the scene into the layer in use, where nothing hides it. */
    sceneLine(
        x0: number,
        y0: number,
        z0: number,
        x1: number,
        y1: number,
        z1: number,
        col: number,
    ): void;
    /** The way a pixel of the screen looks: 1 long along the camera's own way. null before scene.look. */
    sceneWay(sx: number, sy: number): [number, number, number] | null;
    /** The sky and the sun of the scene in use; null without one. */
    sceneSky(): DevSceneSky | null;
    /** Change what is given of them; false, with nothing changed, if a number cannot be that. */
    setSceneSky(sky: Partial<DevSceneSky>): boolean;
    /**
     * scene.walk with steps of half a cell, where a tile with `flag` is in the way, or with -1
     * every tile. null without a scene.
     */
    sceneWalk(
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        dx: number,
        dy: number,
        dz: number,
        flag: number,
    ): DithrSceneWalk | null;
    /**
     * The name a map file gives its map: '' if it gives none, null if the file
     * is not JSON, undefined if it cannot be read.
     */
    mapName(path: string): string | null | undefined;
    /**
     * The first cell, row by row, of a tile layer of the map in a slot (the
     * one in use) whose tile is not one of 0 to `most`, and how many such
     * cells the layer has. Null when it has none, and for another layer.
     */
    tilesOver(
        layer: number,
        most: number,
        slot?: number,
    ): { tile: number; x: number; y: number; cells: number } | null;
    /**
     * The cells of a tile layer of the map in a slot (the one in use) that
     * hold one of the tiles of a list (whole numbers from 1; others are left
     * out): how many there are, and the first
     * `most` of them (4096 at most, and unless given) row by row, each as
     * three numbers of `found`: x, y and its tile. Null for another layer.
     */
    tilesWith(
        layer: number,
        tiles: number[],
        slot?: number,
        most?: number,
    ): { cells: number; found: number[] } | null;
    /**
     * Draw a part of a tile layer of the map in use as map.draw does, with each
     * tile shrunk to `cellW` by `cellH` pixels, 1 to the cart's tile size: the
     * view of the map below zoom 1, a layer in one call. Nothing for another
     * layer or size.
     */
    drawMapSmall(
        layer: number,
        sx: number,
        sy: number,
        dx: number,
        dy: number,
        cols: number,
        rows: number,
        cellW: number,
        cellH: number,
    ): void;
    /** The tiles of a tile layer of the map in use, in rows of w; null for another layer. */
    layerTiles(layer: number): { w: number; tiles: Int32Array } | null;
    /**
     * Give a tile layer of the map in use the tiles of a list with rows of w:
     * those that do not fit are left out, and the rest of the layer is empty.
     */
    setLayerTiles(layer: number, tiles: Int32Array, w: number): boolean;
    /**
     * Put a layer of the map in use at another place in its stack, `to` being
     * its index once it is moved. False if there is no such layer or place.
     */
    moveLayer(from: number, to: number): boolean;
    /**
     * The room size of the map in a slot (the one in use), in tiles; zeroes
     * for a map with no rooms, and for a slot with no map.
     */
    roomSize(slot?: number): { w: number; h: number };
    /** Give the map in use a room size in tiles; 0, 0 is no rooms. False for a size it cannot have. */
    setRoomSize(w: number, h: number): boolean;
    /**
     * Play a sound of the editor's from a note on, where synth.play starts at
     * the first one. False if there is no such sound, note
     * or channel (the first unless given), or nothing to hear it on.
     */
    playSfx(idx: number, note: number, channel?: number): boolean;
    /**
     * Play one of the editor's music patterns (mus.set) round and round,
     * whatever its flag says, until mus.stop or mus.play. False, with the
     * music stopped, if it has no sound or there is nothing to hear it on.
     */
    playPattern(idx: number): boolean;
    /**
     * What the editor calls its sounds or its music patterns, a name for each
     * in order, '' for none. sfx.play and mus.play then know them, here and in
     * the game that plays, which goes on with its music.
     */
    setNames(kind: 'sfx' | 'music', names: readonly string[]): void;
    /** Seconds into the pattern that the editor's music plays, as the audio counts it, or -1. */
    musicTime(): number;
    /**
     * Project files changed on disk since the last call, relative to the
     * project folder: not the editor's own writes, nor dist/, node_modules/,
     * dot names or temporary files. The host looks every 250 ms; now looks at
     * once, as before a save.
     */
    fileChanges(now?: boolean): string[];
    /**
     * The names of the files and of the folders in one folder of the project
     * (its own folder with no argument), in no order and without links, or
     * null when it cannot be listed. Nothing below the folder is read, where
     * sys.listFiles reads the whole tree.
     */
    listFolder(dir?: string): { files: string[]; dirs: string[] } | null;
    /**
     * Give a project file another name, its bytes as they are. False when
     * `from` is not a file, `to` is there already, `to`'s folder is not there
     * or a path is not allowed. Not reported by fileChanges.
     */
    moveFile(from: string, to: string): boolean;
    /** Make a second file of a project file, under the rules of moveFile. */
    copyFile(from: string, to: string): boolean;
    /** Make a folder in one that is there; false when something has the name. No name in it starts with a dot. */
    makeFolder(path: string): boolean;
    /**
     * Put a project folder somewhere else with all that is in it, under the
     * rules of makeFolder and moveFile; false for one put inside itself.
     */
    moveFolder(from: string, to: string): boolean;
    /** Delete a project folder and all that is in it; false if something is left. A link in it is not followed. */
    deleteFolder(path: string): boolean;
    /** Play the project from its files once this frame ends; a game playing restarts. */
    play(): void;
    /** Stop the game once this frame ends, discarding everything it changed. */
    stop(): void;
    /** Whether a game is playing. */
    playing(): boolean;
    /** The light that the game has set with gfx.shades; null when none is playing, or it has none. */
    gameShades(): DevShades | null;
    /**
     * Whether the game has the keyboard. Give true to give it to a game in its
     * panel; one in a window of its own has it while that window does.
     */
    gameFocused(take?: true): boolean;
    /**
     * Make the game stand still from its next frame on (true), or go on
     * (false). Paused, it runs no code and makes no sound, and its picture
     * stays; edits still reach it, and saved code is loaded. The game does not
     * know. A game played anew is not paused. Returns whether a game is playing
     * and is paused.
     */
    pause(on?: boolean): boolean;
    /**
     * Run one frame of the paused game, which lasts one frame of its target
     * rate. False, doing nothing, when no paused game is there.
     */
    step(): boolean;
    /** How the game is doing, or null when no game is playing. */
    gameStats(): DevGameStats | null;
    /**
     * The frames the game ran after frame number `after`, oldest first, of the
     * last 64 it ran. A frame in which it stood still, paused or stopped on an
     * error, is not one. Empty when no game is playing.
     */
    gameFrames(after?: number): DevGameFrame[];
    /**
     * The memory the game's code has, or null when no game is playing.
     * Counting walks everything the game holds: it is not for every frame.
     */
    gameMemory(): DevGameMemory | null;
    /**
     * What `sys.usage` gives the game, for every name it takes, or null when no game is
     * playing. Measures the game's memory, so it is not for every frame.
     */
    gameUsage(): Record<DevUsageName, DithrUsage> | null;
    /**
     * Save the picture the game shows to a project file, as a PNG: the label of
     * the project's cartridge, made as small as one may be (640x360). A game
     * that expands draws once more for it, at its own size. False when no game is
     * playing, its code threw or it could not be written. Throws for a path that is
     * not allowed.
     */
    savePicture(path: string): boolean;
    /** The size of a PNG of the project, or null for a file that is not there or is none. */
    pngInfo(path: string): DevPngInfo | null;
    /**
     * Reserve the game's panel, in editor pixels. scale 0 fits the panel; n
     * shows exactly n physical pixels per game pixel, cropped to the panel.
     * Returns where the game is drawn, or null when no game is playing.
     * While the game is in its own window the panel is kept for its return
     * and the scale applies in that window; x, y, w and h are then in that
     * window's physical pixels.
     */
    gameView(x: number, y: number, w: number, h: number, scale?: number): DevGameView | null;
    /**
     * Show the game in a window of its own (true) or in its panel (false), at
     * once and for every game played after. Closing the game's window brings
     * it back to its panel. Returns whether it is shown in its own window:
     * false when that window could not open.
     */
    popOut(out?: boolean): boolean;
    /**
     * Where the game's window opens, in desktop coordinates, or null before
     * it has been anywhere. Give one to set it, for a window not yet open;
     * returns whether it was taken (w and h from 1 to 16384).
     */
    gameWindow(): DevRect | null;
    gameWindow(rect: DevRect): boolean;
    /**
     * Where the editor's own window is, in desktop coordinates, once it has
     * rested there for half a second; null while it is where it opens by
     * default. Give one as the editor starts, to open there: returns whether it
     * was taken (w and h from 1 to 16384), which it is not once the window is
     * shown. Out of reach, the window opens in the middle of the main display.
     */
    editorWindow(): DevPlace | null;
    editorWindow(place: DevPlace): boolean;
    /** Copy an edited asset into the game before its next frame. */
    push(kind: DevAsset): void;
    /**
     * The editor's UI scale: window pixels per editor pixel, or the panel's own
     * pixels where the system shrinks the window to them (macOS). Give a whole
     * number from 1 to 8, or 1.25, 1.5 or 1.75, to choose one, or 0 for
     * automatic; it applies from the next frame. Automatic is the largest
     * whole scale at which 960×500 editor pixels fit the window when that is
     * 2 or more. In a smaller window it is 2 while 640×480 fit, and then the
     * fraction at which 640×500 fill the window. A window too small for
     * 640×480 at the scale chosen shows as automatic does. Returns the scale
     * in use now, which may be such a fraction.
     */
    uiScale(scale?: number): number;
    /**
     * The pointer to show over the editor, until another is given. The game has
     * the arrow over its panel and in its own window, or none if it hid it.
     */
    cursor(name: DevCursor): void;
    /** Give the editor's window a title. The game's own window keeps its. */
    windowTitle(text: string): void;
    /**
     * Whether the system is set to light or dark, as it is now; null when it
     * does not say, as on a Linux desktop without the setting.
     */
    systemTheme(): 'light' | 'dark' | null;
    /**
     * The editor's personal settings file, the same for every project: its
     * text, or undefined when there is none. Give text to write it instead;
     * returns whether it was written.
     */
    settings(): string | undefined;
    settings(text: string): boolean;
    /** Where the personal settings file is, or undefined when there is nowhere to keep it. */
    settingsPath(): string | undefined;
    /**
     * The themes folder, beside the personal settings file, and the theme
     * files in it (`<name>.json`, at most 32, in no order): when each was
     * last changed, in milliseconds, and its size in bytes. Undefined when
     * there is nowhere to keep settings; no files while there is no folder.
     */
    themeFiles():
        { path: string; files: { file: string; modified: number; size: number }[] } | undefined;
    /** A theme file's text, by its name; undefined when it cannot be read or is over 64 KiB. */
    themeFile(file: string): string | undefined;
    /**
     * Open the themes folder in the system's file manager, making it when it
     * is not there. Whether the system was asked to.
     */
    showThemes(): boolean;
    /** Why the last write of a file failed, in a few words. Ask right after it did. */
    saveError(): string;
    /** Console panel messages since the last call, oldest first. */
    messages(): DevMessage[];
    /**
     * Ask dithrkit dev for work only it can do, such as an export: text is one
     * line of JSON. false when nothing was sent: the editor was started without
     * dithrkit dev, or the text is empty, has a line break or is too long.
     */
    request(text: string): boolean;
    /**
     * What dithrkit dev answered since the last call, oldest first: each a line
     * of JSON, `{"reply": ...}`. It sends one unasked when it starts,
     * `{"reply":{"hello":[...]}}`, with what it can be asked for.
     */
    replies(): string[];
};
