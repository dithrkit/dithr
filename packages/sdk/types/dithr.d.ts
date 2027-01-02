// dithr engine type definitions
// Hand-written to match the C API and docs/api-reference.md. Keep them in sync;
// packages/sdk/test/api-parity.test.js checks the function names.

// ---------------------------------------------------------------------------
// Common types
// ---------------------------------------------------------------------------

interface DithrRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Something that gives light, for `gfx.relight`. */
interface DithrLight {
    /** Its middle. */
    x: number;
    y: number;
    /** How far it reaches, in pixels. */
    r: number;
    /** How far it reaches up and down, if not as far as to the side. */
    ry?: number;
}

interface DithrMapObject {
    /** The name it has on the MAP tab. */
    name: string;
    /** What sort of thing it is, as you named it. */
    type: string;
    /** Its left edge in pixels. */
    x: number;
    /** Its top edge in pixels. */
    y: number;
    w: number;
    h: number;
    /** The tile it is drawn with, or 0 for none. */
    gid: number;
    /** What else is set on it, by name. */
    props: Record<string, unknown>;
}

/** An object of a 3D scene: a point with a name, and maybe a picture or a light. */
interface DithrSceneObject {
    /** Which one it is, for `scene.setObject`: its place in the file, from 0 on. */
    readonly id: number;
    name: string;
    /** What sort of thing it is, as you named it. */
    type: string;
    /** Where it is, in cells. */
    x: number;
    y: number;
    z: number;
    /** The tile of its picture, or 0 for none. It is one more than the sprite's number. */
    tile: number;
    /** The size of the picture, in tiles. */
    w: number;
    h: number;
    /** The light it gives, 0 for none, and the tint of that. */
    light: number;
    tint: number;
    /** How far its light shines, in cells. */
    reach: number;
    /** How far above its point the light is. */
    lightY: number;
    /** What else is set on it, by name. */
    props: Record<string, unknown>;
}

/** Where a walk in a 3D scene came to. */
interface DithrSceneWalk {
    /** The middle of the box's foot, in cells. */
    x: number;
    y: number;
    z: number;
    /** It stands on something. */
    ground: boolean;
    /** Something was in its way to the side. */
    wall: boolean;
    /** Something was in its way up. */
    roof: boolean;
}

/** What a line meets in a 3D scene. */
interface DithrSceneHit {
    /** Where, in cells. */
    x: number;
    y: number;
    z: number;
    /** How far from the start of the line that is. */
    dist: number;
    /** What the face is turned to: 1 long, so `ny` is 1 on a floor. */
    nx: number;
    ny: number;
    nz: number;
    /** The middle of the block, to use with `scene.get` and `scene.set`. Of a loose face, the point. */
    cx: number;
    cy: number;
    cz: number;
    /** The side of the block, such as `scene.TOP`, or -1 for a loose face. */
    side: number;
    /** The tile on it: one more than its sprite. */
    tile: number;
    /** The name of the part it belongs to. */
    part: string;
}

interface DithrMapLayer {
    name: string;
    type: string;
    data?: number[];
    width?: number;
    height?: number;
    objects?: DithrMapObject[];
}

interface DithrMapData {
    name: string;
    width: number;
    height: number;
    /** The size of a tile in pixels, which is the cart's: `sprites.tileW` and `sprites.tileH`. */
    tileW: number;
    tileH: number;
    /** The size of a room in tiles, given in the editor's MAP SETTINGS; absent for a map with no rooms. */
    roomW?: number;
    roomH?: number;
    layers: DithrMapLayer[];
}

interface DithrSynthNote {
    /** 1 to 96, where 1 is C-0 and 49 is C-4, or 0 for silence. */
    pitch: number;
    /** 0-7 are the built-in waves, and 8-15 the cart's own. */
    waveform: number;
    /** 0 to 7. */
    volume: number;
    /** 0 to 7, in the order of `synth.fxNames()`. */
    effect: number;
}

interface DithrSynthSfx {
    notes: DithrSynthNote[];
    /** Ticks per note, 1-32 (a larger value given to `synth.set` is clamped to 32). */
    speed: number;
    /** The loop's first note. Those before it play once. */
    loopStart: number;
    /** The loop's last note, after which none is heard; 0 is no loop. */
    loopEnd: number;
    /**
     * The envelope: how loud each note is from its start to its end. The times are 0-255 for
     * a part of the note, and the sustain is 0-255 for a part of its volume. With the three
     * times 0 there is none.
     */
    envAttack: number;
    envDecay: number;
    envSustain: number;
    envRelease: number;
}

interface DithrTweenHandle {
    /** Its number, which `tween.val` takes in place of the handle. -1 for one that did not start. */
    id: number;
    /** A Promise for its end, rejected when it is canceled. */
    done: Promise<void>;
}

/** How much of a limit the game uses, from `sys.usage`. */
interface DithrUsage {
    /** What it uses now: at the end of the last frame, or the last draw list. */
    now: number;
    /**
     * The most since the game started, or since its code was last reloaded. Past `limit` when
     * something was refused or dropped: what was asked for.
     */
    most: number;
    /** The most there can be. */
    limit: number;
}

interface DithrPerfResult {
    /**
     * How long the last frame was beside the time there is for one: 1 when the game keeps up, 2 when
     * it takes twice as long. It counts the wait for the screen: for how busy the game is, add up
     * the milliseconds.
     */
    cpu: number;
    /** The milliseconds in `_fixedUpdate`. */
    fixedUpdateMs: number;
    /** The milliseconds in `_update`. */
    updateMs: number;
    /** The milliseconds in `_draw`. */
    drawMs: number;
    /** The frames in a second. */
    fps: number;
    /** How many frames the game has run. */
    frame: number;
    /** The milliseconds of each part timed with `perfBegin`, by its name. */
    markers: Record<string, number>;
}

// ---------------------------------------------------------------------------
// gfx — Drawing, Palette, Sprites
// ---------------------------------------------------------------------------

/**
 * Drawing: shapes, text, sprites and the palette. Colors are places in the palette, and one that
 * is left out is the drawing color of `gfx.color`. A place between two pixels is rounded down.
 */
interface DithrGfx {
    // Drawing primitives
    /** Clear the whole screen to color `col`, 0 unless given. */
    cls(col?: number): void;
    /** Draw one pixel at x, y. */
    pset(x?: number, y?: number, col?: number): void;
    /** The color of the pixel at x, y. 0 outside the screen. */
    pget(x?: number, y?: number): number;
    /** Draw a line from x0, y0 to x1, y1, both ends included. */
    line(x0?: number, y0?: number, x1?: number, y1?: number, col?: number): void;
    /**
     * Draw the outline of a rectangle between two opposite corners, both included: one at 0, 0 and
     * 7, 7 is 8 pixels wide.
     */
    rect(x0?: number, y0?: number, x1?: number, y1?: number, col?: number): void;
    /**
     * Draw a filled rectangle between two opposite corners, both included: one at 0, 0 and 7, 7 is
     * 8 pixels wide.
     */
    rectfill(x0?: number, y0?: number, x1?: number, y1?: number, col?: number): void;
    /** Draw the outline of a circle around x, y with radius `r`, 4 unless given. */
    circ(x?: number, y?: number, r?: number, col?: number): void;
    /** Draw a filled circle around x, y with radius `r`, 4 unless given. */
    circfill(x?: number, y?: number, r?: number, col?: number): void;
    /** Draw the outline of a triangle between three points. */
    tri(
        x0?: number,
        y0?: number,
        x1?: number,
        y1?: number,
        x2?: number,
        y2?: number,
        col?: number,
    ): void;
    /** Draw a filled triangle between three points. */
    trifill(
        x0?: number,
        y0?: number,
        x1?: number,
        y1?: number,
        x2?: number,
        y2?: number,
        col?: number,
    ): void;
    /**
     * Draw the outline of a shape with up to 64 corners: those after them are left out. `pts` has
     * them in a row: `[x0, y0, x1, y1, ...]`. The last is joined to the first.
     */
    poly(pts: number[], col?: number): void;
    /**
     * Draw a filled shape with up to 64 corners, given as in `poly`. It must be convex: one
     * with a dent is filled wrong.
     */
    polyfill(pts: number[], col?: number): void;

    // Text
    /**
     * Print text at x, y. Where one of them is left out, it is the text cursor's.
     * `scale` is a whole number from 1 to 16, default 1: each font pixel is
     * drawn as `scale` by `scale` pixels, and the letters and lines are
     * spaced that much further apart. Throws a RangeError for any other
     * scale. A character that the font does not have is a box with an X in it.
     */
    print(text: string | number, x?: number, y?: number, col?: number, scale?: number): void;
    /** Width of the text in pixels at scale 1 (widest line); times the scale at a scale. */
    textWidth(text: string): number;
    /** Height of the text in pixels at scale 1 (all lines); times the scale at a scale. */
    textHeight(text: string): number;
    /** Draw text with word-wrap within maxW pixels. Returns total pixel height consumed. */
    printWrapped(text: string, x: number, y: number, maxW: number, col?: number): number;
    /** Measure the pixel height printWrapped would consume without drawing. */
    textWrapHeight(text: string, maxW: number): number;
    /**
     * Use the built-in font at a size. xs (the default) has 4×6 glyphs, a
     * 5-pixel letter advance and 6-pixel lines; sm, md, lg and xl advance 6,
     * 8, 9 and 10 pixels per letter, with 9, 13, 15 and 20-pixel lines.
     * `family` is "mavee mono" unless given. In "mavee" each letter has its
     * own width, so most text takes about a sixth less room: measure it with
     * `textWidth`. `style` is "regular" unless given. In "mavee" bold letters
     * have widths of their own; in "mavee mono" every letter has one width.
     * Throws a RangeError for any other size, family or style, and at xs for
     * "mavee" and for any style but "regular".
     */
    font(size: DithrFontSize, family?: DithrFontFamily, style?: DithrFontStyle): void;
    /**
     * Use one of the cart's own fonts, by the name in its file: `cart.json`
     * lists the files in `fonts`. `style` is "regular" unless given.
     * Throws a RangeError for a name that no font of the cart has, and for a
     * style that the font does not have.
     */
    font(name: string, style?: DithrFontStyle): void;
    /**
     * Use a custom monospaced font drawn on the sprite sheet, in place of the
     * built-in one until `font(size)` or `font()`. `first` is the code point of
     * the first character of the grid, 32 (the space) unless given: 0x410 starts
     * one of Russian letters. With no arguments, go back to the built-in font
     * at xs.
     */
    font(
        sx?: number,
        sy?: number,
        charW?: number,
        charH?: number,
        first?: number,
        count?: number,
    ): void;

    // Sprites
    /**
     * Draw sprite `idx` with its top-left corner at x, y. Sprites are counted from 0, along each
     * row of the sheet. `w` and `h` draw a block of that many sprites, 1 by 1 unless given.
     * `flipX` mirrors it left to right, and `flipY` upside down.
     */
    spr(
        idx?: number,
        x?: number,
        y?: number,
        w?: number,
        h?: number,
        flipX?: boolean,
        flipY?: boolean,
    ): void;
    /**
     * Draw many sprites in one call, which is faster than a `spr` for each. `data` has five numbers
     * for a sprite: `idx, x, y, flipX, flipY`. `count` is how many sprites to draw, all of them
     * unless given. An `Int32Array` itself rounds what is put in it toward 0: put in
     * `math.flr(x)` where x can be less than 0.
     */
    sprBatch(data: Int32Array, count?: number): void;
    /**
     * Draw any part of the sprite sheet, stretched to a size. `sx, sy, sw, sh` is the part in
     * pixels of the sheet, and `dx, dy, dw, dh` where it goes. Each size is 8 unless given.
     * `flipX` mirrors it left to right, and `flipY` upside down, in the same place.
     */
    sspr(
        sx?: number,
        sy?: number,
        sw?: number,
        sh?: number,
        dx?: number,
        dy?: number,
        dw?: number,
        dh?: number,
        flipX?: boolean,
        flipY?: boolean,
    ): void;
    /**
     * Set the part of the sprite sheet that `tline` draws from, in pixels of the sheet. Each size
     * is 8 unless given. It stays set until the next call. Without arguments it is the whole
     * sheet again, as when a game starts.
     */
    tex(x?: number, y?: number, w?: number, h?: number): void;
    /**
     * Make `tline` draw from a layer of a map in place of the sheet, until the next call of `tex`.
     * `u` and `v` are then pixels of the map from its top left. `layer` is 0, the first, unless
     * given. `slot` is the place of a map in `map.list()`: without it, a line is drawn from the
     * map in use at the time. The map does not repeat, and nothing is drawn for an empty cell,
     * outside the map, or if there is no such layer of tiles.
     */
    texMap(layer?: number, slot?: number): void;
    /**
     * Draw a line from `x0, y0` to `x1, y1` with colors from the texture that `tex` or `texMap`
     * set. Its first pixel is the one at `u, v` in the texture, and each pixel after it moves on
     * by `du, dv`. A part of the sheet repeats, and `u, v, du, dv` may have fractions. A row of
     * floor or a column of wall in a first-person view is one such line. If any of the numbers is
     * `NaN` or infinite, nothing is drawn.
     */
    tline(
        x0?: number,
        y0?: number,
        x1?: number,
        y1?: number,
        u?: number,
        v?: number,
        du?: number,
        dv?: number,
    ): void;
    /**
     * Turn light on for `tline`, and set the table for `relight`. `table` says which color each
     * color becomes in each level of light: `table[(tint * levels + level) * 256 + color]`. Level 0
     * is the darkest, and there are up to 64. `tints` are whole sets of levels, for light of other
     * colors: up to 8, 1 unless given. A light between two levels is a pattern of both, or with
     * `dither` `false` the nearer one. The table is copied. Without arguments light is off, as when
     * a game starts.
     */
    shades(table?: Uint8Array, levels?: number, tints?: number, dither?: boolean): void;
    /**
     * Work out a table for `shades` from the palette, and turn light on with it: each color becomes
     * the nearest one of the palette in each light. `tints` are the colors of the light as
     * `0xRRGGBB`, `[0xffffff]` unless given, and `levels` is 2 to 64, 16 unless given. `bright` is
     * how strong the last level is: at 1, the default, white light leaves the colors as they are.
     * Returns the table. Call it again after a change of the palette.
     */
    makeShades(tints?: number[], levels?: number, bright?: number): Uint8Array;
    /**
     * Light the lines from here on evenly. `level` is 0 to 255, from the darkest level of `shades`
     * to the brightest, which is what it is when a game starts. `tint` is 0 unless given, and 255
     * is the last tint.
     */
    light(level?: number, tint?: number): void;
    /**
     * Set the light at points of the scene, for `lightFrom`: `w` points in each of `h` rows, up to
     * 512 by 512. `levels` has a number from 0 to 255 for each point, and `tints` too, if given.
     * Both are copied, so call it again when they change. Without arguments there is no map.
     */
    lightMap(w?: number, h?: number, levels?: Uint8Array, tints?: Uint8Array): void;
    /**
     * Light the lines from here on from the light map. A pixel at `u, v` of its texture has the
     * light at `u * step + x, v * step + y`, blended from the four points around it. `u` and `v`
     * are what `tline` counts, before the texture repeats. Past the map's edge, the edge counts.
     */
    lightFrom(x?: number, y?: number, step?: number): void;
    /**
     * Light what is drawn already, by the table of `shades`. Where no light reaches, colors take the
     * table's darkest level. `rings` says how far each step of the light reaches, as a share of
     * a light's `r`, from the outer one in: the innermost has the brightest level, and the others are
     * spread evenly between. `step` is the size of the blocks at a light's edge, 1 unless given. Draw
     * what is always bright after this. The camera and the clip apply. Up to 256 lights and 16
     * rings.
     */
    relight(lights: readonly DithrLight[], rings?: readonly number[], step?: number): void;
    /** Draw a 9-slice / 9-patch from the sprite sheet into the destination rect. */
    nineSlice(
        sx?: number,
        sy?: number,
        sw?: number,
        sh?: number,
        dx?: number,
        dy?: number,
        dw?: number,
        dh?: number,
        border?: number,
    ): void;
    /**
     * Draw sprite `idx` turned by `angle`, in radians, clockwise. `cx, cy` is the point of the
     * sprite that it turns around, its center unless given, and x, y is where that point goes.
     */
    sprRot(idx?: number, x?: number, y?: number, angle?: number, cx?: number, cy?: number): void;
    /**
     * Draw sprite `idx` turned and scaled. `rotX, rotY` is where one pixel to the right in the
     * sprite goes: 1, 0 draws it as it is, 2, 0 twice as large, and 0, 1 turned a quarter
     * clockwise. `originX, originY` is the point of the sprite that goes to x, y, its top-left
     * corner unless given.
     */
    sprAffine(
        idx?: number,
        x?: number,
        y?: number,
        originX?: number,
        originY?: number,
        rotX?: number,
        rotY?: number,
    ): void;

    // Indexed tilemap
    /**
     * Draw a grid of single-color tiles. `tiles` has a number for each cell, row by row, and
     * `colors` the color of each number. `mapW` and `mapH` are the cells across and down, and a
     * tile is 8 by 8 pixels unless `tileW` and `tileH` say so. For a map of sprites, use
     * `map.draw`.
     */
    tilemap(
        tiles: number[] | Uint8Array,
        mapW: number,
        mapH: number,
        colors: number[] | Uint8Array,
        tileW?: number,
        tileH?: number,
    ): void;

    // Sprite flags: 16 for each sprite, numbered from 0
    /** Every flag of sprite `n` as a bitmask, flag 0 the lowest bit. */
    fget(n: number): number;
    /** Whether flag `bit` (0 to 15) of sprite `n` is set. */
    fget(n: number, bit: number): boolean;
    /** Replace all 16 flags of sprite `n` with the bitmask `mask`. */
    fset(n: number, mask: number): void;
    /** Set (`val` non-zero) or clear (`val` 0) flag `bit` of sprite `n`. */
    fset(n: number, bit: number, val: number): void;

    // Spritesheet pixel access
    /** The color of a pixel of the sprite sheet. */
    sget(x?: number, y?: number): number;
    /**
     * Set the color of a pixel of the sprite sheet, while the game runs. The file does not change.
     */
    sset(x?: number, y?: number, col?: number): void;
    /** The width of the sprite sheet in pixels. 0 without one. */
    sheetW(): number;
    /** The height of the sprite sheet in pixels. 0 without one. */
    sheetH(): number;
    /**
     * Make an empty sprite sheet in place of the one there is: 128 by 128 pixels with sprites of 8
     * by 8, unless given. Every sprite's flags are cleared. Returns false for a side over 1024, or
     * of 0 or less.
     */
    sheetCreate(w?: number, h?: number, tileW?: number, tileH?: number): boolean;

    // Spritesheet & flag serialization
    /** Every pixel of the sprite sheet as hex text, with no line breaks. */
    sheetData(): string;
    /**
     * Load the sprite sheet from hex text: that of `sheetData` for a sheet of the same size, or
     * that of a .hex file, whose lines give the size, at most 1024 by 1024 pixels. Returns false,
     * changing nothing, for any other.
     */
    sheetLoad(hex: string): boolean;
    /**
     * The sprites' flags as hex text, four digits a sprite: those of the first 1024, or of all
     * 4096 when one past the first 1024 has a flag.
     */
    flagsData(): string;
    /**
     * Set every sprite's flags from hex text, as `flagsData` gives it. Text for the first 1024
     * sprites clears the flags of the others. With two digits for each of those it sets their
     * flags 0 to 7 and clears the rest. Returns false, changing nothing, for any other.
     */
    flagsLoad(hex: string): boolean;
    /**
     * Save the sprite sheet as a PNG file in the cart's folder. Returns false if it could not, as
     * in a cart that is one file.
     */
    exportPNG(path: string): boolean;

    // Raw framebuffer access
    /**
     * Set a pixel of the screen by its place, counted from 0 along each row: `y * sys.width() + x`.
     * The camera, the clip and the colors that `pal` changes for drawing do not apply.
     */
    poke(addr: number, col: number): void;
    /** The color of a pixel of the screen by its place, counted as in `poke`. */
    peek(addr: number): number;

    // Palette
    /**
     * Draw color `dst` wherever color `src` is drawn, from now on. With `screen` 1 it is the
     * whole screen that shows so, what is drawn already included. With no arguments, every color
     * is itself again.
     */
    pal(src?: number, dst?: number, screen?: number): void;
    /**
     * Choose whether a color of a sprite is left out, so that what is behind shows through:
     * `transparent` is true unless given. At the start that is color 0 alone, and it is again with
     * no arguments.
     */
    palt(col?: number, transparent?: boolean): void;
    /**
     * Set the color of palette slot `index` to `rgb`, written as 0xRRGGBB.
     * Use it to fade or cycle colors. Throws a TypeError unless both
     * arguments are numbers; an index outside the palette is ignored. The
     * palette.hex colors come back when the cart's assets reload.
     */
    palSet(index: number, rgb: number): void;

    // State
    /**
     * Move the view: what is drawn from now on is shifted by -x, -y, so that the place x, y is at
     * the top-left of the screen. With no arguments, back to 0, 0.
     */
    camera(x?: number, y?: number): void;
    /**
     * Draw only inside a rectangle of the screen from now on, which the camera does not move. With
     * no arguments, on the whole screen again.
     */
    clip(x?: number, y?: number, w?: number, h?: number): void;
    /**
     * Draw through a pattern of 4 by 4 pixels from now on. `pattern` has a bit for each, row by row
     * from the lowest bit, and a pixel whose bit is 0 is not drawn. 0 is no pattern.
     */
    fillp(pattern?: number): void;
    /** Set the drawing color: the one used where a color is left out. With no argument, 7. */
    color(col?: number): void;
    /** Set where `print` writes when it is given no place. */
    cursor(x?: number, y?: number): void;

    // Draw list (sprite batch)
    /**
     * Start a list of sprites to draw by layer. The `dl` functions put sprites in it, and `dlEnd`
     * draws them.
     */
    dlBegin(): void;
    /**
     * Draw the list that `dlBegin` started, the lowest layer first. In a layer, what was put in
     * first is drawn first. The list holds 4096 sprites; more are not drawn, and the console
     * says so once.
     */
    dlEnd(): void;
    /** Put a sprite in the list, as `spr` draws it. */
    dlSpr(
        layer: number,
        idx: number,
        x: number,
        y: number,
        w?: number,
        h?: number,
        flipX?: boolean,
        flipY?: boolean,
    ): void;
    /** Put a part of the sprite sheet in the list, as `sspr` draws it. */
    dlSspr(
        layer: number,
        sx: number,
        sy: number,
        sw: number,
        sh: number,
        dx: number,
        dy: number,
        dw: number,
        dh: number,
        flipX?: boolean,
        flipY?: boolean,
    ): void;
    /** Enqueue a 9-slice draw command on the draw list at the given layer. */
    dlNineSlice(
        layer: number,
        sx: number,
        sy: number,
        sw: number,
        sh: number,
        dx: number,
        dy: number,
        dw: number,
        dh: number,
        border?: number,
    ): void;
    /** Put a turned sprite in the list, as `sprRot` draws it. */
    dlSprRot(
        layer: number,
        idx: number,
        x: number,
        y: number,
        angle?: number,
        cx?: number,
        cy?: number,
    ): void;
    /** Put a turned and scaled sprite in the list, as `sprAffine` draws it. */
    dlSprAffine(
        layer: number,
        idx: number,
        x: number,
        y: number,
        originX?: number,
        originY?: number,
        rotX?: number,
        rotY?: number,
    ): void;
}

// ---------------------------------------------------------------------------
// map — Tilemaps
// ---------------------------------------------------------------------------

/**
 * The maps drawn on the MAP tab: their tiles, their layers and their objects. `slot` is the place
 * of a map in `map.list()`, the one in use unless given.
 */
interface DithrMap {
    /**
     * The tile in a cell, counted in tiles from the top left. 0 is an empty cell, and 1 is sprite
     * 0. `layer` is 0, the first, unless given. Outside the map, or on a layer of objects, it gives
     * undefined.
     */
    get(cx: number, cy: number, layer?: number, slot?: number): number | undefined;
    /**
     * Put a tile in a cell, while the game runs: 0 empties it, and 1 is sprite 0. `layer` is 0, the
     * first, unless given.
     */
    set(cx: number, cy: number, tile: number, layer?: number, slot?: number): void;
    /**
     * Whether the sprite in a cell has flag `f`, 0 to 15. False for an empty cell and outside the
     * map. `layer` is 0, the first, unless given.
     */
    flag(cx: number, cy: number, f: number, layer?: number, slot?: number): boolean;
    /**
     * Whether a rectangle is over a tile whose sprite has flag `f`. `x, y, w, h` are pixels: 8 by 8
     * for a sprite of that size. Ask it where something is about to go, to stop it at a wall. There
     * are no tiles outside the map. `layer` is 0, the first, unless given.
     */
    hits(
        x: number,
        y: number,
        w: number,
        h: number,
        f: number,
        layer?: number,
        slot?: number,
    ): boolean;
    /**
     * Draw a part of a layer. `sx, sy` is its first cell, in tiles, and `dx, dy` where that goes,
     * in pixels. `tw` and `th` are how many tiles across and down, the size of the map unless
     * given, and `layer` is 0, the first, unless given.
     */
    draw(
        sx: number,
        sy: number,
        dx: number,
        dy: number,
        tw?: number,
        th?: number,
        layer?: number,
        slot?: number,
    ): void;
    /** The width of the map in tiles. */
    width(slot?: number): number;
    /** The height of the map in tiles. */
    height(slot?: number): number;
    /**
     * The names of the map's layers, those of objects too. Each is at the index that is its
     * `layer`.
     */
    layers(slot?: number): string[];
    /** The names of the cart's maps. Each is at the index that is its `slot`. */
    list(): string[];
    /** The name of the map in use. It is the one `startMap` gives, or the first, until `load`. */
    current(): string;
    /** Use the map with this name from now on. Returns false if none has it. */
    load(name: string): boolean;
    /** Every object of the map, or only those with a name. */
    objects(name?: string, slot?: number): DithrMapObject[];
    /** The first object with a name, or undefined. */
    object(name: string, slot?: number): DithrMapObject | undefined;
    /** The objects that touch a rectangle, given in pixels. */
    objectsIn(x: number, y: number, w: number, h: number, slot?: number): DithrMapObject[];
    /**
     * The objects of a type, or with a property named `prop`. With `value`, only those whose
     * property has that value.
     */
    objectsWith(prop: string, value?: string, slot?: number): DithrMapObject[];
    /**
     * Make an empty map with one layer of tiles, and use it. A side is at most 1024 tiles. Returns
     * false if it could not.
     */
    create(w: number, h: number, name?: string): boolean;
    /**
     * Change the size of the map, in tiles, at its right and its foot. What still fits is kept. A
     * side is at most 1024. Returns false if it could not.
     */
    resize(w: number, h: number, slot?: number): boolean;
    /** Add an empty layer of tiles on top. Returns its index, or -1 if it could not. */
    addLayer(name?: string, slot?: number): number;
    /** Remove a layer. Returns false for the only one. */
    removeLayer(idx: number, slot?: number): boolean;
    /** Give a layer another name. Returns false if there is no such layer. */
    renameLayer(idx: number, name: string, slot?: number): boolean;
    /**
     * What a layer has: `"tilelayer"` for tiles, `"objectgroup"` for objects, or `""` if there is
     * no such layer.
     */
    layerType(idx: number, slot?: number): string;
    /** Add an empty layer of objects on top. Returns its index, or -1 if it could not. */
    addObjectLayer(name?: string, slot?: number): number;
    /** Every object of one layer. */
    layerObjects(idx: number, slot?: number): DithrMapObject[];
    /**
     * Add an object to a layer of objects. Returns its index in the layer, or -1 if it could not,
     * as when the layer holds 2048 already (`sys.limit("maxMapObjects")`). It does not check that
     * the layer is one of objects.
     */
    addObject(layerIdx: number, obj: Partial<DithrMapObject>, slot?: number): number;
    /** Remove an object from a layer. Those after it move up one index. */
    removeObject(layerIdx: number, objIdx: number, slot?: number): boolean;
    /**
     * Change some fields of an object: its name, type, place, size, `gid` or `props`. Those left
     * out stay as they are. New `props` take the place of all the old ones.
     */
    setObject(
        layerIdx: number,
        objIdx: number,
        fields: Partial<DithrMapObject>,
        slot?: number,
    ): boolean;
    /** All of the map, its tiles and its objects, to save it. Null if there is no such map. */
    data(slot?: number): DithrMapData | null;
}

// ---------------------------------------------------------------------------
// scene — 3D scenes
// ---------------------------------------------------------------------------

/**
 * The 3D scenes of the cart, made of blocks and flat tiles with sprites on them. A cell is 1 wide,
 * high and deep. `x` goes right, `y` up, and `z` towards a camera that is not turned.
 */
interface DithrScene {
    /**
     * Use the scene with this name from now on. It works out the light first, which takes some
     * milliseconds in a large scene. Returns false if none has the name.
     */
    load(name: string): boolean;
    /** The names of the cart's scenes, in the order of `scenes` in cart.json. */
    list(): string[];
    /** The name of the scene in use: the first, until `load`. */
    current(): string;
    /**
     * Put the camera at a point, and start a new picture: what is drawn from now on is not hidden
     * by what was drawn before. `yaw` turns it to the left and `pitch` up, in radians. At 0 it
     * looks along `-z`. `zoom` is 1 unless given: something 1 high then fills the screen from
     * 1 away, and with 2 from 2 away. Call it before `draw` and `spr`.
     */
    look(x: number, y: number, z: number, yaw?: number, pitch?: number, zoom?: number): void;
    /**
     * Draw the scene in use, with the pictures of its objects, where the camera is. The light in
     * it shows once `gfx.shades` has set a table. `gfx.clip`, `gfx.pal` and `gfx.palt` apply.
     */
    draw(): void;
    /**
     * Draw a sprite that stands in the scene and turns to the camera. `x, y, z` is the middle of
     * its foot. `w` and `h` are its size in tiles, 1 unless given, and a tile is as large as a
     * cell. It has the light of the place it stands at, and is hidden by what is in front.
     */
    spr(
        idx: number,
        x: number,
        y: number,
        z: number,
        w?: number,
        h?: number,
        flipX?: boolean,
        flipY?: boolean,
    ): void;
    /**
     * Draw a round shadow on the ground under a point, for something drawn with `spr` or in the air.
     * `r` is its radius in cells, 0.5 unless given. It is weaker the lower it falls, and ends 4 below
     * the point. It darkens what is drawn already, so call it after `draw` and before `spr`.
     */
    shadow(x: number, y: number, z: number, r?: number): void;

    /**
     * Move a part away from where the file has it, by so many cells, and turn it to the left about
     * its pivot by `turn`, in radians. It stays like that until the next `move`; `move(part, 0, 0,
     * 0)` puts it back. What it stops and where its shadow falls move along. A part that stands in
     * many places moves in all of them. Returns false if none has the name.
     */
    move(part: string, x: number, y: number, z: number, turn?: number): boolean;
    /**
     * Show a part, or hide it with false: then it is not drawn, throws no shadow and stops nothing.
     * Returns false if none has the name.
     */
    show(part: string, on?: boolean): boolean;
    /**
     * The block at a point: its number in `blocks` of the file, from 1 on, or 0 for none. Without
     * `part` it is looked for in all parts that show, in the order of the file.
     */
    get(x: number, y: number, z: number, part?: string): number;
    /**
     * Put a block in the cell at a point, or 0 for none. It changes the part that has a block there,
     * or else the first that reaches there, in all places it stands at. In place of half-size cubes it
     * puts the whole block. Returns false if no part does, or there is no such block. It lasts until the cart is loaded again.
     */
    set(x: number, y: number, z: number, block: number, part?: string): boolean;
    /** The tile on a side of the block at a point, or 0. `side` is one such as `scene.TOP`. */
    tile(x: number, y: number, z: number, side: number, part?: string): number;
    /**
     * Change the tile on one side of the block at a point, or take it away with 0. Returns false if
     * there is no block.
     */
    setTile(x: number, y: number, z: number, side: number, tile: number, part?: string): boolean;
    /** Whether the tile on a side of the block at a point has a flag, 0 to 15. */
    flag(x: number, y: number, z: number, side: number, f: number, part?: string): boolean;
    /**
     * Whether a box touches a block or a loose face that has a flag on one of its tiles. `x, y, z`
     * is the middle of the box's foot, and `w`, `h` and `d` are its width, height and depth, in
     * cells. What only stands against it does not touch it. `f` is 0 unless given.
     */
    hits(x: number, y: number, z: number, w?: number, h?: number, d?: number, f?: number): boolean;
    /**
     * Move a player or a monster through the scene, and return where it comes to. It is a box: `x, y,
     * z` is the middle of its foot, `w` its width and depth, and `h` its height. It goes by `dx, dy,
     * dz` until something with flag `f`, 0 unless given, is in the way: it slides along walls, and
     * while it stands it goes up and down slopes, and steps of up to `step` cells, 0.5 unless given.
     * It falls by `dy`, so give it a little to fall even on the ground. Set the player's place to what
     * is returned. It goes up to 64 cells in one call.
     */
    walk(
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        dx: number,
        dy: number,
        dz: number,
        step?: number,
        f?: number,
    ): DithrSceneWalk;
    /**
     * The first face that a line from a point in the direction `dx, dy, dz` meets, or undefined.
     * `far` is how long the line is, in cells. With `f`, only tiles that have this flag stop it.
     */
    ray(
        x: number,
        y: number,
        z: number,
        dx: number,
        dy: number,
        dz: number,
        far?: number,
        f?: number,
    ): DithrSceneHit | undefined;
    /**
     * The face that is drawn at a pixel of the screen, as the camera is now, or undefined: for a
     * click or a tap. Pictures of objects and sprites are not looked at.
     */
    pick(sx: number, sy: number): DithrSceneHit | undefined;
    /**
     * Where a point of the scene is on the screen, in pixels, and how many pixels a cell is there.
     * Undefined if it is behind the camera. It can be past the edge of the screen, or hidden.
     */
    project(x: number, y: number, z: number): { x: number; y: number; scale: number } | undefined;
    /** Every object of the scene, or only those with a name. */
    objects(name?: string): DithrSceneObject[];
    /** The first object with a name, or undefined. */
    object(name: string): DithrSceneObject | undefined;
    /**
     * The objects of a type, or with a property named `prop`. With `value`, only those whose
     * property is that.
     */
    objectsWith(prop: string, value?: string): DithrSceneObject[];
    /**
     * Change some fields of an object, by its name, the first that has it, or by its `id`. Those left
     * out stay as they are, and new `props` take the place of all the old ones. A lamp that moves
     * lights what it passes. It lasts until the cart is loaded again. Returns false, with nothing
     * changed, if there is no such object or a number is out of range.
     */
    setObject(which: string | number, fields: Partial<DithrSceneObject>): boolean;
    /** The sides of a block, as they are in the scene: `RIGHT` is `+x`, `TOP` `+y`, `FRONT` `+z`. */
    readonly RIGHT: number;
    readonly LEFT: number;
    readonly TOP: number;
    readonly BOTTOM: number;
    readonly FRONT: number;
    readonly BACK: number;
}

// ---------------------------------------------------------------------------
// key — Keyboard
// ---------------------------------------------------------------------------

/** The keyboard. Each function takes one of the keys below, such as `key.LEFT`. */
interface DithrKey {
    /** Whether a key is held down. */
    btn(keycode: number): boolean;
    /** Whether a key was just pressed: true in one frame for a press. */
    btnp(keycode: number): boolean;
    /**
     * Whether a key was just pressed, or repeats while it is held: after 350 ms, then every 40 ms.
     * For menus and typing.
     */
    btnr(keycode: number): boolean;
    /** The name of a key, to show to the player. */
    name(keycode: number): string;

    // Key constants
    readonly UP: number;
    readonly DOWN: number;
    readonly LEFT: number;
    readonly RIGHT: number;
    readonly Z: number;
    readonly X: number;
    readonly C: number;
    readonly V: number;
    readonly SPACE: number;
    readonly ENTER: number;
    readonly ESCAPE: number;
    readonly LSHIFT: number;
    readonly RSHIFT: number;
    readonly A: number;
    readonly B: number;
    readonly D: number;
    readonly E: number;
    readonly F: number;
    readonly G: number;
    readonly H: number;
    readonly I: number;
    readonly J: number;
    readonly K: number;
    readonly L: number;
    readonly M: number;
    readonly N: number;
    readonly O: number;
    readonly P: number;
    readonly Q: number;
    readonly R: number;
    readonly S: number;
    readonly T: number;
    readonly U: number;
    readonly W: number;
    readonly Y: number;
    readonly NUM0: number;
    readonly NUM1: number;
    readonly NUM2: number;
    readonly NUM3: number;
    readonly NUM4: number;
    readonly NUM5: number;
    readonly NUM6: number;
    readonly NUM7: number;
    readonly NUM8: number;
    readonly NUM9: number;
    readonly F1: number;
    readonly F2: number;
    readonly F3: number;
    readonly F4: number;
    readonly F5: number;
    readonly F6: number;
    readonly F7: number;
    readonly F8: number;
    readonly F9: number;
    readonly F10: number;
    readonly F11: number;
    readonly F12: number;
    readonly BACKSPACE: number;
    readonly DELETE: number;
    readonly TAB: number;
    readonly HOME: number;
    readonly END: number;
    readonly PAGEUP: number;
    readonly PAGEDOWN: number;
    readonly LCTRL: number;
    readonly RCTRL: number;
    readonly LALT: number;
    readonly RALT: number;
    readonly LGUI: number;
    readonly RGUI: number;
    readonly LBRACKET: number;
    readonly RBRACKET: number;
    readonly MINUS: number;
    readonly EQUALS: number;
    readonly GRAVE: number;
    readonly SLASH: number;
    readonly BACKSLASH: number;
    readonly SEMICOLON: number;
    readonly APOSTROPHE: number;
    readonly COMMA: number;
    readonly PERIOD: number;
}

// ---------------------------------------------------------------------------
// mouse — Mouse
// ---------------------------------------------------------------------------

/** The mouse. Its place is in pixels of the game's screen. */
interface DithrMouse {
    /** Where the pointer is, from the left of the screen. */
    x(): number;
    /** Where the pointer is, from the top of the screen. */
    y(): number;
    /**
     * How far the pointer moved to the right since the last frame, in whole pixels. While the
     * mouse is locked, how far the mouse itself moved, with fractions.
     */
    dx(): number;
    /**
     * How far the pointer moved down since the last frame, in whole pixels. While the mouse is
     * locked, how far the mouse itself moved, with fractions.
     */
    dy(): number;
    /** How far the wheel turned in this frame: above 0 away from you, below 0 toward you. */
    wheel(): number;
    /** Whether a button is held down, `mouse.LEFT` unless given. */
    btn(button?: number): boolean;
    /**
     * Whether a button was just pressed, `mouse.LEFT` unless given: true in one frame for a press.
     */
    btnp(button?: number): boolean;
    /** Show the system's pointer over the game. */
    show(): void;
    /** Hide the system's pointer over the game, to draw one of your own. */
    hide(): void;
    /** Whether the game has the mouse locked: `mouse.setLocked` asks for it. */
    locked(): boolean;
    /**
     * Ask for the mouse to be locked to the game, to look round with it, or let go of it. While it is
     * locked the pointer is hidden and stays where it is, and `mouse.dx` and `mouse.dy` never stop at an
     * edge. Esc ends the lock, and so does another window: ask again, best on a click.
     */
    setLocked(on: boolean): void;

    /** The left button. */
    readonly LEFT: number;
    /** The middle button, or the wheel pressed. */
    readonly MIDDLE: number;
    /** The right button. */
    readonly RIGHT: number;
}

// ---------------------------------------------------------------------------
// touch — Touch Input
// ---------------------------------------------------------------------------

/**
 * Fingers on a touch screen, up to 10 at once. `index` is which of them, 0 unless given. A finger
 * keeps its index until it lifts.
 */
interface DithrTouch {
    /** How many fingers touch the screen. */
    count(): number;
    /** Whether a finger touches the screen. */
    active(index?: number): boolean;
    /** Whether a finger has just touched the screen: true in one frame. */
    pressed(index?: number): boolean;
    /** Whether a finger has just lifted: true in one frame. */
    released(index?: number): boolean;
    /** Where a finger is, in pixels from the left of the screen. */
    x(index?: number): number;
    /** Where a finger is, in pixels from the top of the screen. */
    y(index?: number): number;
    /** How far a finger moved to the right since the last frame, in pixels. */
    dx(index?: number): number;
    /** How far a finger moved down since the last frame, in pixels. */
    dy(index?: number): number;
    /** How hard a finger presses, 0 to 1. Not every screen can tell. */
    pressure(index?: number): number;

    /** How many fingers are followed at once: 10. */
    readonly MAX_FINGERS: number;
}

// ---------------------------------------------------------------------------
// pad — Gamepads
// ---------------------------------------------------------------------------

/** Gamepads, up to 4. `index` is which of them, 0 unless given. */
interface DithrPad {
    /** Whether a button is held down, such as `pad.A`. */
    btn(button?: number, index?: number): boolean;
    /** Whether a button was just pressed, such as `pad.A`: true in one frame for a press. */
    btnp(button?: number, index?: number): boolean;
    /**
     * How far a stick or a trigger is moved, such as `pad.LX`: -1 to 1, 0 at rest. Below 0 is left
     * or up.
     */
    axis(axis?: number, index?: number): number;
    /** Whether there is a gamepad at this index. */
    connected(index?: number): boolean;
    /** How many gamepads there are. */
    count(): number;
    /** The name of the gamepad, as the system gives it. */
    name(index?: number): string;
    /** How far a stick moves before it counts, 0.15 at the start. */
    deadzone(index?: number): number;
    /** Set how far a stick moves before it counts, 0 to 1. */
    setDeadzone(value: number, index?: number): void;
    /**
     * Shake the gamepad. `lo` and `hi` are how strong its slow and its fast motor turn, 0 to 1, and 1
     * unless given. `seconds` is 0.2 unless given. With more than 60 it only warns, as those are
     * likely milliseconds.
     */
    rumble(lo?: number, hi?: number, seconds?: number, index?: number): void;

    // Button constants
    readonly UP: number;
    readonly DOWN: number;
    readonly LEFT: number;
    readonly RIGHT: number;
    readonly A: number;
    readonly B: number;
    readonly X: number;
    readonly Y: number;
    readonly L1: number;
    readonly R1: number;
    readonly L2: number;
    readonly R2: number;
    readonly START: number;
    readonly SELECT: number;

    // Axis constants
    /** The left stick, from left (-1) to right (1). */
    readonly LX: number;
    /** The left stick, from up (-1) to down (1). */
    readonly LY: number;
    /** The right stick, from left (-1) to right (1). */
    readonly RX: number;
    /** The right stick, from up (-1) to down (1). */
    readonly RY: number;
    /** The left trigger, 0 to 1. */
    readonly TL: number;
    /** The right trigger, 0 to 1. */
    readonly TR: number;
}

// ---------------------------------------------------------------------------
// input — Virtual Actions
// ---------------------------------------------------------------------------

interface DithrInputBinding {
    /** What it is: `input.KEY`, `input.PAD_BTN` and the others. */
    type: number;
    /** Which one: `key.Z`, `pad.A` and so on. */
    code: number;
    /**
     * How far a stick or a trigger moves before the action is pressed, 0 to 1. 0.5 unless given.
     */
    threshold?: number;
}

/**
 * Actions with a name, such as `"jump"`, so that one check is for the keyboard, the gamepad and the
 * rest. Set which keys do what in the `input` part of cart.json, or here with `input.map`.
 */
interface DithrInput {
    /** Whether an action is held: any of the keys and buttons it is set to. */
    btn(action: string): boolean;
    /** Whether an action was just pressed: true in one frame for a press. */
    btnp(action: string): boolean;
    /**
     * How far the stick or the trigger that an action is set to is moved, -1 to 1. 0 for an action
     * with keys and buttons alone.
     */
    axis(action: string): number;
    /** Set the keys and the buttons of an action, in place of those it had. Up to 8. */
    map(action: string, bindings: DithrInputBinding[]): void;
    /**
     * The keys and the buttons an action is set to, in cart.json or with `input.map`, as `input.map`
     * takes them. Empty for an action that has none. The list is a copy: to change them, use
     * `input.map`.
     */
    get(action: string): DithrInputBinding[];
    /**
     * The name of a key or a button, to show to the player: `"Z"`, `"PAD A"`, `"LEFT STICK"`.
     * `"NONE"` for no binding, as `input.get("jump")[0]` is for an action that has none, and for a
     * key or a button there is not.
     */
    name(binding?: DithrInputBinding): string;
    /** Take the keys and the buttons from an action, or from every action with no argument. */
    clear(action?: string): void;

    /** The type of a binding to a key: its `code` is one such as `key.Z`. */
    readonly KEY: number;
    /** The type of a binding to a gamepad's button: its `code` is one such as `pad.A`. */
    readonly PAD_BTN: number;
    /** The type of a binding to a stick or a trigger: its `code` is one such as `pad.LX`. */
    readonly PAD_AXIS: number;
    /** The type of a binding to a mouse button: its `code` is one such as `mouse.LEFT`. */
    readonly MOUSE_BTN: number;
    /** The type of a binding to a finger on the screen: its `code` is the finger's index. */
    readonly TOUCH: number;
}

// ---------------------------------------------------------------------------
// evt — Event Bus
// ---------------------------------------------------------------------------

/** Messages between the parts of your game. The engine sends some too, such as `"sys:resize"`. */
interface DithrEvt {
    /**
     * Call a function each time an event with this name is sent. Returns a number for `off`, or -1
     * when there is no room: there are 128 at once.
     */
    on(name: string, callback: (payload?: any) => void): number;
    /**
     * Call a function the next time an event with this name is sent, and not again. Returns what
     * `on` does.
     */
    once(name: string, callback: (payload?: any) => void): number;
    /** Stop the calls that `on` or `once` set up, given the number it returned. */
    off(handle: number): void;
    /**
     * Send an event, with anything as its `payload`. The functions are called at the start of the
     * next frame, not at once. An event sent from one of those functions comes in the same frame.
     */
    emit(name: string, payload?: any): void;
}

// ---------------------------------------------------------------------------
// sfx — Sound Effects
// ---------------------------------------------------------------------------

/** The sounds made on the SFX tab. */
interface DithrSfx {
    /**
     * Play a synth sound effect on `channel` (0-3): the one with the number
     * `sound` (0-255), or the one the editor's SFX tab gives that name. The
     * default channel, -1, picks one the music is not using, a silent one if
     * it can. On a channel the music is using, the next pattern or
     * `mus.stop()` cuts it off.
     * @returns The channel used, or -1 if nothing was played. A name no sound
     *   has plays nothing, with a warning in the log.
     */
    play(sound?: number | string, channel?: number): number;
    /** Stop `channel`; -1 (default) stops every channel the music is not using. */
    stop(channel?: number): void;
    /** Whether `channel` is playing; -1 (default) checks the channels the music is not using. */
    playing(channel?: number): boolean;
    /**
     * How loud the sounds are, 0 to 1: everything but the music, also what `synth` plays.
     */
    volume(): number;
    /** Set how loud the sounds are, 0 to 1. `sys.setVolume` is for the music too. */
    setVolume(vol: number): void;
}

// ---------------------------------------------------------------------------
// mus — Music
// ---------------------------------------------------------------------------

/**
 * One music pattern: the sound effect each of the four channels plays, and
 * what happens when the pattern ends.
 */
interface DithrMusPattern {
    /** The SFX (0-255) for each channel, or -1 for a silent one. Up to four. */
    sfx: number[];
    /**
     * After the pattern: 0 goes on to the next, 1 does too and marks a loop
     * start, 2 jumps back to the nearest loop start above (or pattern 0), 3 stops.
     */
    flags: number;
}

/** The music made on the MUSIC tab: patterns that play one after the other. */
interface DithrMus {
    /**
     * Play the cart's music from a pattern on, following each pattern's loop
     * and stop flags: the one with the number `pattern` (0-255), or the one the
     * editor's Music tab gives that name. Any music already playing stops first.
     * @returns false if the pattern has no sound effects or there is no audio,
     *   or, with a warning in the log, if no pattern has the name.
     */
    play(pattern?: number | string): boolean;
    /** Stop the music, and the channels it was using. */
    stop(): void;
    /** Whether music is playing. */
    playing(): boolean;
    /** The pattern playing, or -1. */
    current(): number;
    /**
     * Set pattern `n` (0-255). Channels left out are silent, and `flags`
     * defaults to 0. A pattern playing is heard with the change when it next
     * starts.
     * @returns false, changing nothing, for a bad index, an SFX number other
     *   than -1 to 255, or a flag other than 0 to 3.
     */
    set(n: number, pattern: Partial<DithrMusPattern>): boolean;
    /** Pattern `n` (0-255), or undefined for a bad index. */
    get(n: number): DithrMusPattern | undefined;
    /**
     * Silence one of the four channels of the music, or with `muted` false,
     * restore it. A muted channel plays on silently, so it is back in time
     * when restored. The setting lasts until changed. Sound effects on a
     * channel the music is not using are not muted.
     */
    mute(channel: number, muted?: boolean): void;
    /** How loud the music is, 0 to 1. */
    volume(): number;
    /**
     * Set how loud the music is, 0 to 1. At 0 it plays on silently. `sys.setVolume` is for the
     * sounds too.
     */
    setVolume(vol: number): void;
}

// ---------------------------------------------------------------------------
// math — Maths Utilities
// ---------------------------------------------------------------------------

/** Maths for games. `Math` is there too. */
interface DithrMath {
    // Random number generation
    /** A random number from 0 up to `max`, which it never is. `max` is 1 unless given. */
    rnd(max?: number): number;
    /** A random whole number from 0 to `max` - 1: `rndInt(6)` is 0 to 5. */
    rndInt(max?: number): number;
    /** A random number from `lo` up to `hi`, which it never is. 0 and 1 unless given. */
    rndRange(lo?: number, hi?: number): number;
    /**
     * Start the random numbers from a place of your choice: the same seed gives the same numbers
     * again.
     */
    seed(s?: number): void;

    // Basic maths
    /** The whole number at or below `x`: `flr(-1.5)` is -2. */
    flr(x: number): number;
    /** The whole number at or above `x`. */
    ceil(x: number): number;
    /** The nearest whole number. Halves go away from 0. */
    round(x: number): number;
    /** `x` without what is after its point: `trunc(-1.5)` is -1. */
    trunc(x: number): number;
    /** `x` without its minus sign. */
    abs(x: number): number;
    /** -1 below 0, 1 above it, and 0 for 0. */
    sign(x: number): number;
    /** The square root. */
    sqrt(x: number): number;
    /** `base` to the power of `exp`. */
    pow(base: number, exp: number): number;
    /** The smaller of two numbers. */
    min(a: number, b: number): number;
    /** The larger of two numbers. */
    max(a: number, b: number): number;
    /** The middle one of three numbers. */
    mid(a: number, b: number, c: number): number;

    // Trigonometry (in radians, as JavaScript's own Math: math.TAU is a whole turn)
    /**
     * The sine of an angle in radians: how far down the screen the angle points, -1 to 1. With y
     * down the screen, `cos` and `sin` go round clockwise as the angle grows.
     */
    sin(angle: number): number;
    /** The cosine of an angle in radians: how far right the angle points, -1 to 1. */
    cos(angle: number): number;
    /** The tangent of an angle in radians. */
    tan(angle: number): number;
    /** The angle that has this sine, in radians. */
    asin(x: number): number;
    /** The angle that has this cosine, in radians. */
    acos(x: number): number;
    /** The angle that has this tangent, in radians. */
    atan(x: number): number;
    /**
     * The direction of `dx, dy` in radians, -`math.PI` to `math.PI`, which `cos`, `sin` and
     * `gfx.sprRot` take. `dy` comes first. `math.angle` gives it from two points.
     */
    atan2(dy: number, dx: number): number;

    // Interpolation
    /** The number between `a` and `b` at `t`: `a` at 0, `b` at 1, and halfway at 0.5. */
    lerp(a: number, b: number, t: number): number;
    /** Where `v` is between `a` and `b`: 0 at `a`, and 1 at `b`. */
    unlerp(a: number, b: number, v: number): number;
    /** Take `v` from the range `a` to `b` to the same place in the range `c` to `d`. */
    remap(v: number, a: number, b: number, c: number, d: number): number;
    /** `val`, or the nearest of `lo` and `hi` when it is not between them. */
    clamp(val: number, lo: number, hi: number): number;
    /** 0 when `t` is below `a`, 1 when it is above `b`, and a smooth curve between them. */
    smoothstep(a: number, b: number, t: number): number;
    /** Go from 0 to `len` and back, over and over, as `t` grows. */
    pingpong(t: number, len: number): number;

    // Distance and angle
    /** How far one point is from another. */
    dist(x1: number, y1: number, x2: number, y2: number): number;
    /**
     * The direction from one point to another, in radians, which `cos`, `sin` and `gfx.sprRot`
     * take.
     */
    angle(x1: number, y1: number, x2: number, y2: number): number;

    // Perlin noise (Ken Perlin's improved noise, deterministic, returns ~-1..1)
    /**
     * Smooth random hills: places near each other have values near each other, about -1 to 1. The
     * same place always has the same value. At whole numbers it is 0, so use steps such as 0.1.
     */
    noise2d(x: number, y: number): number;
    /** As `noise2d`, with a third number: let it grow with time, and the hills move. */
    noise3d(x: number, y: number, z: number): number;

    // Constants
    /** Half a turn in radians, 3.14159. */
    readonly PI: number;
    /** A whole turn in radians, 6.28319. */
    readonly TAU: number;
    /** A very large number, 1e308, to start a search for the smallest from. */
    readonly HUGE: number;
}

// ---------------------------------------------------------------------------
// cart — Persistence and Metadata
// ---------------------------------------------------------------------------

/** What the game keeps for the next time it is played, and what cart.json says of it. */
interface DithrCart {
    // Key-value persistence
    /**
     * Keep a text under a name, for the next time the game is played. A text has room for 4095
     * bytes, and there are 64 names. Gives false, keeping what was there, for a longer text or a
     * 65th name; the console says so once.
     */
    save(key: string, value: string): boolean;
    /** The text kept under a name, or undefined. */
    load(key: string): string | undefined;
    /** Whether something is kept under a name. */
    has(key: string): boolean;
    /** Forget the text kept under a name. */
    delete(key: string): void;

    // Numeric data slots
    /**
     * Keep a number in one of 64 slots, 0 to 63, for the next time the game is played: a high
     * score.
     */
    dset(slot: number, value: number): void;
    /** The number kept in a slot, 0 to 63. 0 for one that was never set. */
    dget(slot: number): number;

    // Metadata
    /** The game's title, from cart.json. */
    title(): string;
    /** The game's author, from cart.json. */
    author(): string;
    /** The game's version, from cart.json. */
    version(): string;

    // Asset management
    /**
     * Read the sprites, the maps and the sounds from their files again, which stops the music and
     * the sounds that play. The log says what could not be read; it returns true all the same.
     */
    reloadAssets(): boolean;
}

// ---------------------------------------------------------------------------
// sys — System
// ---------------------------------------------------------------------------

/** The time, the window, the log, files and the rest of the system. */
interface DithrSys {
    // Timing
    /** How long the game has run, in seconds. */
    time(): number;
    /** How long the last frame took, in seconds: the `dt` of `_update`. */
    delta(): number;
    /** How many frames the game has run. */
    frame(): number;
    /** How many frames there are in a second now. */
    fps(): number;
    /** How many frames a second the game is meant to have. */
    targetFps(): number;
    /**
     * Set how many frames a second the game is meant to have, 1 to 240. cart.json sets it at the
     * start, with `timing.fps`.
     */
    setTargetFps(fps: number): void;
    /** How long a step of `_fixedUpdate` is, in seconds. */
    fixedDelta(): number;
    /** How many steps of `_fixedUpdate` there are in a second. */
    targetUps(): number;
    /**
     * Set how many steps of `_fixedUpdate` there are in a second, 15 to 240. cart.json sets it at
     * the start, with `timing.ups`.
     */
    setTargetUps(ups: number): void;

    // Audio
    /** How loud everything is, 0 to 1. */
    volume(): number;
    /**
     * Set how loud everything is, 0 to 1. `sfx.setVolume` and `mus.setVolume` are for the sounds and
     * the music alone.
     */
    setVolume(vol: number): void;

    // Display
    /** Framebuffer width; with display.scaleMode "expand" it follows the window (sys:resize). */
    width(): number;
    /** Framebuffer height; with display.scaleMode "expand" it follows the window (sys:resize). */
    height(): number;
    /**
     * The size of the window, which the player may have changed. The size of the game's screen is
     * `width` and `height`.
     */
    windowSize(): { width: number; height: number };
    /** Change the size of the window. Returns false if it could not, as on the web. */
    setWindowSize(width: number, height: number): boolean;

    // Identity
    /** The version of dithr. */
    version(): string;
    /** What the game runs on: `"windows"`, `"macos"`, `"linux"`, `"web"` or `"unknown"`. */
    platform(): string;
    /**
     * The languages the player's system or browser is set to, the preferred one first, as in
     * `["fr-CA", "en-US"]`. Compare the part before the first `-` with the languages the game has.
     * The list is empty when the system does not say. Call it when the game starts, not in every
     * frame: it asks the system each time.
     */
    locales(): string[];

    // Logging
    /** Write a line in the log, which the editor shows in its CONSOLE. */
    log(msg: string): void;
    /** Write a warning in the log. */
    warn(msg: string): void;
    /** Write an error in the log. The game goes on. */
    error(msg: string): void;

    // Lifecycle
    /** End the game. */
    quit(): void;
    /** Start the game from the beginning. */
    restart(): void;
    /** Whether the game has the whole screen. */
    fullscreen(): boolean;
    /**
     * Give the game the whole screen, or put it back in its window. On the web it does nothing.
     */
    setFullscreen(enabled: boolean): void;
    /**
     * Whether the window waits for the display's refresh before showing a frame. Starts from
     * `display.vsync` in cart.json. Always true on the web.
     */
    vsync(): boolean;
    /** Ask for the window to wait for the display's refresh, or not. */
    setVsync(enabled: boolean): void;

    // Text Input
    /**
     * Take typed text, or stop: true unless given. While it is on, each text typed is sent as the
     * event `"text:input"`, and `ui.textField` works.
     */
    textInput(enabled?: boolean): void;
    /**
     * The system clipboard in the frame the player presses V with Ctrl or
     * Cmd held. At any other time, and always on the web, the text this cart
     * last set.
     */
    clipboardGet(): string;
    /**
     * Write to the system clipboard. In a browser it works only from a press of a key, a button
     * or a finger, on a page served by HTTPS or from `localhost`. A page that shows the game in a
     * frame from another site has to allow it with `allow="clipboard-write"`.
     */
    clipboardSet(text: string): void;

    // File I/O (sandboxed to cart directory)
    /**
     * The text of a file in the cart's folder, or undefined if there is none. Throws a RangeError
     * for a path outside the cart.
     */
    readFile(path: string): string | undefined;
    /**
     * Write a text file in the cart's folder. Returns false if it could not, as in a cart that is
     * one file. Throws a RangeError for a path outside the cart, and for a file that a game may not
     * change, such as cart.json and what is in `src`. For what the player should find again, use
     * `cart.save`.
     */
    writeFile(path: string, content: string): boolean;
    /**
     * Delete a file in the cart's folder. Returns false if it could not. Throws a RangeError for
     * the paths that `writeFile` does.
     */
    deleteFile(path: string): boolean;
    /**
     * Everything in a folder of the cart, the top one unless given: its files, its folders and what
     * is in those, as `"src"` and `"src/main.ts"`. Throws a RangeError for a path outside the cart.
     */
    listFiles(dir?: string): string[];
    /**
     * The names of the folders in a folder of the cart, the top one unless given. Throws a
     * RangeError for a path outside the cart.
     */
    listDirs(dir?: string): string[];

    // Configuration
    /**
     * A setting of cart.json, by its path there such as `"display.width"`, or all of them with no
     * argument. It knows `display.width`, `display.height`, `display.windowWidth`,
     * `display.windowHeight`, `timing.fps`, `sprites.tileW`, `sprites.tileH` and `audio.enabled`.
     */
    config(path?: string): unknown;
    /**
     * One of dithr's limits, such as `"maxSprites"`, `"maxMaps"`, `"maxMapSize"`,
     * `"maxMapLayers"`, `"maxMapObjects"`, `"maxScenes"`, `"maxFonts"`, `"paletteSize"`, or one that
     * `usage` counts: `"maxDrawCmds"`, `"maxTweens"`, `"maxParticles"`, `"maxSaveKeys"` or
     * `"maxSaveValue"`.
     */
    limit(key: DithrLimit): number;
    /**
     * How much of a limit the game uses while it runs, and the most it has: `"maxDrawCmds"`
     * (sprites in one `dlBegin` to `dlEnd` list), `"maxTweens"` (running at once),
     * `"maxParticles"` (alive at once), `"maxSaveKeys"` (names `cart.save` keeps),
     * `"maxSaveValue"` (bytes of the longest value it keeps) or `"jsHeapMB"` (the memory the
     * game's code holds, in MiB, of cart.json's `runtime.memoryLimitMB`: measured on the call,
     * so not for every frame).
     */
    usage(key: DithrUsageKey): DithrUsage;

    // Profiling
    /** How long the last frame took, part by part, and the times of your own from `perfBegin`. */
    perf(): DithrPerfResult;
    /** Start to time a part of your code under a name. There are 16 in a frame. */
    perfBegin(label: string): void;
    /**
     * Stop the time that `perfBegin` started. Returns the milliseconds, or undefined if there was
     * none.
     */
    perfEnd(label: string): number | undefined;

    // HUD
    /**
     * Draw an FPS counter and graph in the top-right corner. It is drawn over
     * the frame in the editor's colors, whatever the cart's palette and
     * camera.
     */
    drawFps(): void;
}

// ---------------------------------------------------------------------------
// col — Collision Helpers
// ---------------------------------------------------------------------------

/** Whether two shapes overlap. Each gives true or false. */
interface DithrCol {
    /**
     * Whether two rectangles overlap, each with its top-left corner, its width and its height. Two
     * that only touch, side by side, do not, and that goes for circles too.
     */
    rect(
        x1: number,
        y1: number,
        w1: number,
        h1: number,
        x2: number,
        y2: number,
        w2: number,
        h2: number,
    ): boolean;
    /** Whether two circles overlap, each with its center and its radius. */
    circ(x1: number, y1: number, r1: number, x2: number, y2: number, r2: number): boolean;
    /**
     * Whether the point px, py is in a rectangle. Its left and top edges are in it, its right and
     * bottom ones are not: they are in the next one.
     */
    pointRect(px: number, py: number, rx: number, ry: number, rw: number, rh: number): boolean;
    /** Whether the point px, py is in a circle with its center at cx, cy. */
    pointCirc(px: number, py: number, cx: number, cy: number, r: number): boolean;
    /** Whether a circle and a rectangle overlap. The circle comes first. */
    circRect(
        cx: number,
        cy: number,
        cr: number,
        rx: number,
        ry: number,
        rw: number,
        rh: number,
    ): boolean;
}

// ---------------------------------------------------------------------------
// ui — UI Layout Helpers
// ---------------------------------------------------------------------------

// The string unions below are marked prettier-ignore because this file is also
// copied into scaffolded carts, whose Prettier config prefers the other quote.

/** A size of the built-in font, for `gfx.font`. */
// prettier-ignore
type DithrFontSize = "xs" | "sm" | "md" | "lg" | "xl";

/** A family of the built-in font, for `gfx.font`. */
// prettier-ignore
type DithrFontFamily = "mavee mono" | "mavee";

/** A style of a font, for `gfx.font`. */
// prettier-ignore
type DithrFontStyle = "regular" | "bold" | "italic" | "bold italic";

/** The name of one of dithr's limits, for `sys.limit`. */
// prettier-ignore
type DithrLimit =
    | "fbWidth" | "fbHeight" | "paletteSize" | "maxSprites" | "maxMaps" | "maxMapSize"
    | "maxMapLayers" | "maxMapObjects" | "maxScenes" | "maxFonts" | "maxFontSize" | "maxFontLetters"
    | "maxChannels"
    | "maxDrawCmds" | "maxTweens" | "maxParticles" | "maxSaveKeys" | "maxSaveValue"
    | "jsHeapMB" | "jsStackKB";

/** The name of a limit that the game can come near as it runs, for `sys.usage`. */
// prettier-ignore
type DithrUsageKey =
    | "maxDrawCmds" | "maxTweens" | "maxParticles" | "maxSaveKeys" | "maxSaveValue" | "jsHeapMB";

/** Direction a `ui.layout` node lays its children out in. */
// prettier-ignore
type DithrUiDir = "row" | "col" | "row-reverse" | "col-reverse";

/** How a `ui.layout` node shares free space along its direction. */
// prettier-ignore
type DithrUiJustify = "start" | "center" | "end" | "between" | "around" | "evenly";

/** How a `ui.layout` node places children across its direction. */
// prettier-ignore
type DithrUiAlign = "start" | "center" | "end" | "stretch";

/** How a wrapping `ui.layout` node places its lines across its direction. */
// prettier-ignore
type DithrUiAlignContent = "stretch" | "start" | "center" | "end" | "between" | "around" | "evenly";

/** Whether a `ui.layout` node is laid out with its siblings or over them. */
// prettier-ignore
type DithrUiPosition = "relative" | "absolute";

/** Way a `ui.scroll` area scrolls: `"col"` up and down, `"row"` sideways. */
// prettier-ignore
type DithrUiScrollDir = "row" | "col";

/** A `ui.layout` length: pixels, or a percentage of the parent such as `"50%"`. */
type DithrUiLength = number | `${number}%`;

/**
 * A rect returned by `ui.layout`, with the size the node's content needs.
 * `contentW - w` and `contentH - h` are how far the content overflows the
 * node, which is how far a scroll area can scroll.
 */
interface DithrUiRect extends DithrRect {
    /** Width of the children or text plus padding; at least `w`. */
    contentW: number;
    /** Height of the children or text plus padding; at least `h`. */
    contentH: number;
}

/** One node of a `ui.layout` tree. */
interface DithrUiNode {
    /** Key under which this node's rect is returned. Must be unique in the tree. */
    id?: string | number;
    /** Direction the children are laid out in. Default `"row"`. */
    dir?: DithrUiDir;
    /** Width including padding. Omit to size to the content. */
    w?: DithrUiLength;
    /** Height including padding. Omit to size to the content. */
    h?: DithrUiLength;
    /**
     * Size along the parent's `dir` before growing or shrinking, used instead
     * of `w` or `h`. `basis: 0` with `grow: 1` gives equal shares.
     */
    basis?: DithrUiLength;
    /** Share of the parent's free space this node takes. Default 0. */
    grow?: number;
    /** Share of the parent's overflow this node gives up. Default 1. */
    shrink?: number;
    minW?: DithrUiLength;
    maxW?: DithrUiLength;
    minH?: DithrUiLength;
    maxH?: DithrUiLength;
    /** Inner padding: one number for all sides, or `[top, right, bottom, left]`. */
    pad?: number | [number, number, number, number];
    /** Space between adjacent children, and between lines when wrapping. */
    gap?: number;
    /** Space between rows, instead of `gap`. */
    rowGap?: number;
    /** Space between columns, instead of `gap`. */
    colGap?: number;
    /**
     * Children that do not fit along `dir` continue on a new line. On a
     * `text` node, wraps the text to the node's width instead, as
     * `gfx.printWrapped` does. Default `false`.
     */
    wrap?: boolean;
    /** How the lines of a wrapping node are placed across `dir`. Default `"stretch"`. */
    alignContent?: DithrUiAlignContent;
    /**
     * Children that do not fit keep their size and run past the end, where
     * `contentW` and `contentH` of the result say how far. Default `false`.
     */
    scroll?: boolean;
    /**
     * Width divided by height to keep. One of `w` and `h` gives the other.
     * With neither, a node with `basis` or `grow` takes its size across the
     * parent's `dir` from its size along it; a stretched node does the reverse.
     */
    aspect?: number;
    /**
     * Rounds the node's size inside its padding down to a whole number of
     * cells: one cell size for both axes, or `[width, height]` with 0 for an
     * axis to leave alone.
     */
    snap?: number | [number, number];
    /** How children share free space along `dir`. Default `"start"`. */
    justify?: DithrUiJustify;
    /** How children are placed across `dir`. Default `"stretch"`. */
    align?: DithrUiAlign;
    /** Overrides the parent's `align` for this node. */
    alignSelf?: DithrUiAlign;
    /**
     * `"absolute"` takes the node out of the flow and places it against the
     * parent's whole rect with the insets below. Default `"relative"`.
     */
    position?: DithrUiPosition;
    /**
     * Insets, which may be negative. On an absolute node they are distances
     * from the parent's edges; on a relative node they shift it from where
     * the layout put it. `left` wins over `right`, and `top` over `bottom`.
     */
    left?: DithrUiLength;
    top?: DithrUiLength;
    right?: DithrUiLength;
    bottom?: DithrUiLength;
    /**
     * Removes the node and its children from the layout. They are still
     * returned, as zero-size rects.
     */
    hidden?: boolean;
    /**
     * Sizes a childless node to this string in the current font. With `wrap`
     * the height is that of the text wrapped to the node's width.
     */
    text?: string;
    children?: DithrUiNode[];
}

/** What the mouse is doing to one rect this frame; see `ui.press`. */
interface DithrUiPress {
    /** The pointer is over the rect and no other rect holds a button. */
    hover: boolean;
    /** The button went down on the rect and is still down. */
    held: boolean;
    /** The button went down on the rect this frame. */
    pressed: boolean;
    /** The button came up this frame after a press on the rect. */
    released: boolean;
    /** Released while the pointer was still over the rect. */
    clicked: boolean;
    /**
     * Pointer position in whole pixels, counted from the rect's top-left
     * corner. Reported outside the rect too, so it can be negative or past
     * the rect's size.
     */
    x: number;
    y: number;
    /**
     * How far the pointer has moved, in whole pixels, since the press began
     * on the rect. Set while `held` and on the frame of `released`; 0
     * otherwise.
     */
    dragX: number;
    dragY: number;
    /**
     * Presses in a row on the rect: 1 for a single press, 2 for a double
     * click, 3 for a triple click. Set while `held` and on the frame of
     * `released`; 0 otherwise.
     */
    clicks: number;
}

/**
 * Options for `ui.scroll`. `size`, `content`, `step` and the position share
 * one unit: pixels by default, or rows or cells if you give all of them.
 */
interface DithrUiScrollOpts {
    /** `'col'` (default) scrolls up and down, `'row'` sideways. */
    dir?: DithrUiScrollDir;
    /** How much shows at once. Default: the height of `view` (width for `'row'`). */
    size?: number;
    /** Total amount of content. Default: `view.contentH` (`contentW` for `'row'`). */
    content?: number;
    /** Distance per wheel notch. Default: an eighth of `size`, at least 1. */
    step?: number;
    /** Scrollbar track. Gives `thumb` in the result and makes it draggable. */
    bar?: DithrRect;
    /** Shortest the thumb gets, in pixels. Default 4. */
    minThumb?: number;
}

/** Result of `ui.scroll`. */
interface DithrUiScroll {
    /** The new position, from 0 to `max`. */
    pos: number;
    /** The furthest position; 0 when everything shows. */
    max: number;
    /** Where to draw the scrollbar thumb; `null` without `bar` or when everything shows. */
    thumb: DithrRect | null;
    /** The thumb is being dragged. */
    dragging: boolean;
}

/** Options for `ui.cell`. */
interface DithrUiCellOpts {
    /** Column showing at the left edge of the rect. Default 0. */
    firstCol?: number;
    /** Row showing at the top edge of the rect. Default 0. */
    firstRow?: number;
    /** Number of columns in the grid. Default: as many whole cells as fit across the rect. */
    cols?: number;
    /** Number of cells; a cell at this index or later is not reported. Default: no limit. */
    count?: number;
    /** Point to test instead of the pointer. Default: the mouse position. */
    x?: number;
    y?: number;
}

/** A grid cell found by `ui.cell`: its place in the grid and its rect on screen. */
interface DithrUiCell extends DithrRect {
    col: number;
    row: number;
    /** `row * columns + col`. */
    index: number;
}

/** Options for `ui.textField`. */
interface DithrUiTextFieldOpts {
    /** Where the caret is, as an index into the text. Default: the end of the text. */
    caret?: number;
    /** Longest the text may get, as `text.length`. Default: no limit. */
    max?: number;
    /** The only characters that may be typed, such as `'0123456789'`. Default: any. */
    allow?: string;
}

/** Result of `ui.textField`. */
interface DithrUiTextField {
    /** The text after this frame's typing. */
    text: string;
    /** Where the caret is now, as an index into `text`. */
    caret: number;
    /** The text itself changed (not only the caret). */
    changed: boolean;
    /** Enter was pressed this frame. */
    submitted: boolean;
    /** Escape was pressed this frame. */
    cancelled: boolean;
}

/**
 * For menus and what is shown over the game. A rect is `{ x, y, w, h }`, and these make rects,
 * split them, and tell what the mouse does to them.
 */
interface DithrUi {
    /** Make a rect from its place and its size. */
    rect(x: number, y: number, w: number, h: number): DithrRect;
    /** The rect with `n` pixels taken off each side. */
    inset(rect: DithrRect, n: number): DithrRect;
    /**
     * A rect of a size, placed on the screen: 0, 0 is the top left, 0.5, 0.5 the middle, and 1, 1
     * the bottom right.
     */
    anchor(ax: number, ay: number, w: number, h: number): DithrRect;
    /**
     * Split a rect into a left and a right part. `t` is the left one's share, 0.5 unless given, and
     * `gap` the pixels between them.
     */
    hsplit(rect: DithrRect, t?: number, gap?: number): [DithrRect, DithrRect];
    /**
     * Split a rect into a top and a bottom part. `t` is the top one's share, 0.5 unless given, and
     * `gap` the pixels between them.
     */
    vsplit(rect: DithrRect, t?: number, gap?: number): [DithrRect, DithrRect];
    /**
     * Split a rect into `n` columns of the same width, up to 64, with `gap` pixels between them.
     */
    hstack(rect: DithrRect, n: number, gap?: number): DithrRect[];
    /** Split a rect into `n` rows of the same height, up to 64, with `gap` pixels between them. */
    vstack(rect: DithrRect, n: number, gap?: number): DithrRect[];
    /** A rect of a size, placed in another as `anchor` places one on the screen. */
    place(parent: DithrRect, ax: number, ay: number, w: number, h: number): DithrRect;
    /** Push a group rect onto the stack.  Returns true on success. */
    groupPush(rect: DithrRect, clip?: boolean): boolean;
    /** Pop the innermost group (safe to call on empty stack). */
    groupPop(): void;
    /** Return the current group rect, or {x:0,y:0,w:0,h:0} if no group is active. */
    groupRect(): DithrRect;
    /** Clamp child to the intersection with the current group rect. */
    fit(child: DithrRect): DithrRect;
    /** Draw a 9-slice panel from the sprite sheet, clamped to the active group bounds. */
    panel(rect: DithrRect, sx: number, sy: number, sw: number, sh: number, border: number): void;
    /** Push a group, call fn, then pop.  opts.clip applies gfx.clip automatically. */
    withGroup(rect: DithrRect, fn: () => void, opts?: { clip?: boolean }): void;
    /**
     * Lay out a flexbox-style tree inside `rect`; the root node fills it.
     * Returns the rect and content size of every node that has an `id`,
     * keyed by that id. Throws on more than 256 nodes, more than 16 levels,
     * a duplicate id or an unknown option value.
     */
    layout(rect: DithrRect, spec: DithrUiNode): Record<string, DithrUiRect>;
    /**
     * Report what the mouse is doing to `rect` this frame. A press belongs to
     * the rect it started on until the button comes up, so a drag keeps
     * reporting `held` after the pointer leaves the rect. `id` names the rect
     * from one frame to the next; `button` defaults to `mouse.LEFT`.
     */
    press(id: string | number, rect: DithrRect, button?: number): DithrUiPress;
    /**
     * Move the scroll position `pos` of the area `view` with the mouse wheel
     * and, if `opts.bar` is given, a draggable scrollbar, and keep it within
     * the content. Returns the new position; store it and pass it back next
     * frame. `view` is usually a `ui.layout` result, whose `contentW` or
     * `contentH` gives the content size.
     */
    scroll(
        id: string | number,
        view: DithrRect | DithrUiRect,
        pos?: number,
        opts?: DithrUiScrollOpts,
    ): DithrUiScroll;
    /**
     * Find the cell of a grid laid over `rect` that the pointer is over, or
     * `null` when it is on none. Cells are `cellW` by `cellH` pixels (square
     * when `cellH` is left out) and count from the rect's top-left corner.
     * Keeps no state.
     */
    cell(rect: DithrRect, cellW: number, opts?: DithrUiCellOpts): DithrUiCell | null;
    cell(
        rect: DithrRect,
        cellW: number,
        cellH: number | undefined,
        opts?: DithrUiCellOpts,
    ): DithrUiCell | null;
    /**
     * Apply this frame's typing to a line of text: typed characters go in at
     * the caret, and Left, Right, Home, End, Backspace and Delete work as
     * usual. Keeps no state: store the returned `text` and `caret`, and call
     * it only for the field that has the keyboard. Typing needs
     * `sys.textInput(true)`.
     */
    textField(text: string, opts?: DithrUiTextFieldOpts): DithrUiTextField;
}

// ---------------------------------------------------------------------------
// tween — Tweening Engine
// ---------------------------------------------------------------------------

interface DithrTweenStepConfig {
    from: number;
    to: number;
    /** In seconds. */
    dur: number;
    /** The name of the curve, `"linear"` unless given. */
    ease?: string;
}

/**
 * Numbers that go from one value to another over time. Call `tween.update()` once in each
 * `_update`. There are 256 at once, and 16 sequences and parallels. One past that does not start:
 * its id is -1, and it counts as done at once.
 */
interface DithrTween {
    /**
     * Go from one number to another in `dur` seconds. `ease` is the name of the curve, `"linear"`
     * unless given, and `delay` the seconds before it starts. Read the number with `val`. `done` of
     * what it returns is a Promise for its end.
     */
    start(from: number, to: number, dur: number, ease?: string, delay?: number): DithrTweenHandle;
    /** Move every tween on by `dt` seconds, `sys.delta()` unless given. Call it in each `_update`. */
    update(dt?: number): void;
    /**
     * The number a tween is at now, or the step that a sequence is at. For a parallel, use `vals`.
     * `defaultVal`, 0 unless given, is for a tween that is no more.
     */
    val(handle: DithrTweenHandle | number, defaultVal?: number): number;
    /**
     * The numbers that all the steps of a parallel or a sequence are at, in the order they were
     * given: `const [x, y] = tween.vals(move)`. An empty list for one that is no more.
     */
    vals(handle: DithrTweenHandle | number): number[];
    /**
     * Whether a tween has reached its end, or was canceled. A sequence and a parallel have when all
     * their steps have.
     */
    done(handle: DithrTweenHandle | number): boolean;
    /** Stop a tween, a sequence or a parallel. Its Promise is rejected. */
    cancel(handle: DithrTweenHandle | number): void;
    /** Stop every tween. */
    cancelAll(): void;
    /**
     * Put `t`, 0 to 1, on a curve by its name: `"linear"`, `"easeIn"`, `"easeOut"`, `"easeInOut"`,
     * `"easeOutBack"`, `"easeOutElastic"` or `"easeOutBounce"`. `easeIn`, `easeOut` and `easeInOut`
     * can have `Quad` or `Cubic` after them, as `"easeInCubic"`. Any other name is `"linear"`.
     */
    ease(t: number, name: string): number;
    /** Run up to 8 tweens one after the other. Read the number with `val`. */
    sequence(steps: DithrTweenStepConfig[]): DithrTweenHandle;
    /** Run up to 8 tweens at the same time. Read the numbers with `vals`. */
    parallel(steps: DithrTweenStepConfig[]): DithrTweenHandle;
}

// ---------------------------------------------------------------------------
// cam — Camera Helpers
// ---------------------------------------------------------------------------

/** The camera: which place of your world is at the top left of the screen. */
interface DithrCam {
    /**
     * Put the place x, y at the top left of the screen, as `gfx.camera` does. `follow` goes on from
     * there.
     */
    set(x: number, y: number): void;
    /** Where the camera is. */
    get(): { x: number; y: number };
    /**
     * Put the camera back at 0, 0, to draw what does not move with the world, such as a score.
     * `follow` still goes on from where it was: to start it from 0, 0, use `set`. A frame without a
     * `follow` draws the world from 0, 0 then: `follow(0, 0, 0)` puts the camera back where it was.
     */
    reset(): void;
    /**
     * Move the camera a part of the way to tx, ty, from where the last `follow` or `set` put it.
     * Call it in each `_update`. `speed` is that part, 0.1 unless given: 1 goes there at once.
     */
    follow(tx: number, ty: number, speed?: number): void;
}

// ---------------------------------------------------------------------------
// synth — Procedural Sound Synthesis
// ---------------------------------------------------------------------------

/**
 * Make and change sounds from code. `idx` is the number of a sound on the SFX tab, 0 to 255, and
 * `channel` one of the four that `sfx` and `mus` use too.
 */
interface DithrSynth {
    // Definitions
    /**
     * Set a sound: up to 32 notes, and how long each is. `speed` is 1 to 32, 8 unless given, and a
     * lower one is faster. `loopStart` and `loopEnd` are the first and the last note of its loop,
     * and a `loopEnd` of 0 is none. The envelope is 0 to 255 for each of its four. Returns false if
     * it could not.
     */
    set(
        idx: number,
        notes: DithrSynthNote[],
        speed?: number,
        loopStart?: number,
        loopEnd?: number,
        envAttack?: number,
        envDecay?: number,
        envSustain?: number,
        envRelease?: number,
    ): boolean;
    /**
     * A sound as it is set, or undefined for a number that is not 0 to 255. One that is not set has
     * a speed of 0 and only silent notes.
     */
    get(idx: number): DithrSynthSfx | undefined;
    /** The number of the last sound that is set, and 1 more: how many places are used. */
    count(): number;
    /**
     * Set one of the cart's own waves, 8 to 15, which notes then use as their `waveform`: one
     * turn of the wave in 64 steps from -127 to 127.
     */
    setWave(idx: number, steps: readonly number[]): boolean;
    /** The 64 steps of one of the cart's own waves, 8 to 15. */
    getWave(idx: number): number[] | undefined;

    // Playback
    /**
     * Play a sound on a channel, 0 unless given. With a `sampleOffset` above 0, a sound that plays
     * there already goes on instead of starting again. Use `sfx.play` unless you need that.
     */
    play(idx: number, channel?: number, sampleOffset?: number): void;
    /**
     * Play one note on a channel, 0 unless given. It cuts off the note before it on that channel,
     * and no other. `pitch` is 0 to 96, with 49 the C of octave 4 and 0 silence, and `volume` 0 to
     * 7, 5 unless given. `speed` is 8 unless given.
     */
    playNote(
        pitch: number,
        waveform: number,
        volume?: number,
        effect?: number,
        speed?: number,
        channel?: number,
        envAttack?: number,
        envDecay?: number,
        envSustain?: number,
        envRelease?: number,
    ): void;
    /** Stop a channel, with the note that `playNote` plays on it, or all of them with no argument. */
    stop(channel?: number): void;
    /** Whether a channel is playing, 0 unless given. */
    playing(channel?: number): boolean;
    /** Which note of its sound a channel is at, 0 to 31, or -1 when it is silent. */
    noteIdx(channel?: number): number;

    // Rendering
    /**
     * A sound as 16-bit numbers, 44100 a second: silence for one that is not set. One with a loop
     * goes round for about a minute.
     */
    render(idx: number): ArrayBuffer;
    /**
     * Write a sound as a WAV file in the cart's folder, as `render` gives it. Returns false if it
     * could not, as in a cart that is one file.
     */
    exportWav(idx: number, path: string): boolean;

    // Utilities
    /** The name of a pitch, such as `"C-4"`. */
    noteName(pitch: number): string;
    /** The frequency of a pitch, 0 to 96, in Hz. */
    pitchFreq(pitch: number): number;
    /** The names of the 8 waves that dithr has. */
    waveNames(): string[];
    /** The names of the 8 effects a note can have. */
    fxNames(): string[];
}

// ---------------------------------------------------------------------------
// particles — Fixed-pool particle system
// ---------------------------------------------------------------------------

interface DithrParticleSpawn {
    /** Where it starts. */
    x?: number;
    y?: number;
    /** How fast it moves, in pixels a second. */
    vx?: number;
    vy?: number;
    /** How fast that changes, in pixels a second, each second. */
    ax?: number;
    ay?: number;
    /**
     * How fast it slows down: 0 not at all, and at 1 it loses about two thirds of its speed in a
     * second.
     */
    drag?: number;
    /** Lifetime in seconds (default 1). */
    life?: number;
    /** Palette index at birth (default: the current drawing color). */
    color?: number;
    /** Optional palette index at death (interpolates from `color`). */
    color1?: number;
    /** How big it is, in pixels (default 1): the side of a square, or the radius of a circle. */
    size?: number;
    /** Render kind: particles.PIXEL | RECT | CIRCLE. */
    kind?: number;
    /** Burst size; > 1 enables `spread`/`speedMin`/`speedMax`. */
    count?: number;
    /** Cone half-angle (radians) around the (vx,vy) direction. */
    spread?: number;
    /** The least and the most speed in a burst, when the most is above the least. */
    speedMin?: number;
    speedMax?: number;
}

/**
 * Many small things that fly and fade: sparks, dust, rain. Call `update` and `draw` once in each
 * frame. There is room for 1024.
 */
interface DithrParticles {
    /** Draw each particle as a pixel, or as a square when its `size` is over 1. */
    readonly PIXEL: number;
    /** Draw each particle as a filled square. */
    readonly RECT: number;
    /** Draw each particle as a filled circle. */
    readonly CIRCLE: number;

    /** Spawn one or more particles; returns the count actually emitted. */
    emit(cfg: DithrParticleSpawn): number;
    /** Advance simulation; defaults to `sys.delta()` when omitted. */
    update(dt?: number): void;
    /** Render every active particle via gfx primitives. */
    draw(): void;
    /** Remove every particle. */
    clear(): void;
    /** How many particles there are now. */
    count(): number;
}

// ---------------------------------------------------------------------------
// Global declarations
// ---------------------------------------------------------------------------

declare const gfx: DithrGfx;
declare const map: DithrMap;
declare const scene: DithrScene;
declare const key: DithrKey;
declare const mouse: DithrMouse;
declare const touch: DithrTouch;
declare const pad: DithrPad;
declare const input: DithrInput;
declare const evt: DithrEvt;
declare const sfx: DithrSfx;
declare const mus: DithrMus;
declare const math: DithrMath;
declare const cart: DithrCart;
declare const sys: DithrSys;
declare const col: DithrCol;
declare const ui: DithrUi;
declare const tween: DithrTween;
declare const cam: DithrCam;
declare const synth: DithrSynth;
declare const particles: DithrParticles;

// ---------------------------------------------------------------------------
// Global callbacks (implement these in your cart)
// ---------------------------------------------------------------------------

/**
 * Called when the game starts. Set things up here. While you work on the game it is called again
 * each time new code takes the place of the old, after `_restore`.
 */
declare function _init(): void;
/**
 * Called in every frame, before `_draw`. Move things here: `dt` is the seconds since the last
 * frame.
 */
declare function _update(dt: number): void;
/** Called in every frame, after `_update`. Draw here. */
declare function _draw(): void;
/**
 * Called a set number of times a second, `timing.ups` in cart.json, however many frames there are.
 * `dt` is always the same. For physics.
 */
declare function _fixedUpdate(dt: number): void;
/**
 * Called before new code takes the place of the old, while you work on the game. What it returns is
 * given to `_restore`, as JSON: numbers, texts, lists and plain objects.
 */
declare function _save(): unknown;
/**
 * Called once the new code is there, with what `_save` returned, so that the game goes on where it
 * was. `_init` is called after it: do not let that set the same things again.
 */
declare function _restore(state: unknown): void;
