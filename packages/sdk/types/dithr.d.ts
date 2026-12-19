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

interface DithrMapObject {
    name: string;
    type: string;
    x: number;
    y: number;
    w: number;
    h: number;
    gid: number;
    props: Record<string, unknown>;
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
    tileW: number;
    tileH: number;
    /** The size of a room in tiles, given in the editor's MAP SETTINGS; absent for a map with no rooms. */
    roomW?: number;
    roomH?: number;
    layers: DithrMapLayer[];
}

interface DithrSynthNote {
    pitch: number;
    /** 0-7 are the built-in waves, and 8-15 the cart's own. */
    waveform: number;
    volume: number;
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
    id: number;
    done: Promise<void>;
}

interface DithrPerfResult {
    cpu: number;
    fixed_update_ms: number;
    update_ms: number;
    draw_ms: number;
    fps: number;
    frame: number;
    markers: Record<string, number>;
}

// ---------------------------------------------------------------------------
// gfx — Drawing, Palette, Sprites
// ---------------------------------------------------------------------------

interface DithrGfx {
    // Drawing primitives
    cls(col?: number): void;
    pset(x?: number, y?: number, col?: number): void;
    pget(x?: number, y?: number): number;
    line(x0?: number, y0?: number, x1?: number, y1?: number, col?: number): void;
    rect(x0?: number, y0?: number, x1?: number, y1?: number, col?: number): void;
    rectfill(x0?: number, y0?: number, x1?: number, y1?: number, col?: number): void;
    circ(x?: number, y?: number, r?: number, col?: number): void;
    circfill(x?: number, y?: number, r?: number, col?: number): void;
    tri(
        x0?: number,
        y0?: number,
        x1?: number,
        y1?: number,
        x2?: number,
        y2?: number,
        col?: number,
    ): void;
    trifill(
        x0?: number,
        y0?: number,
        x1?: number,
        y1?: number,
        x2?: number,
        y2?: number,
        col?: number,
    ): void;
    poly(pts: number[], col?: number): void;
    polyfill(pts: number[], col?: number): void;

    // Text
    /**
     * Print text at x, y, or at the text cursor when both are left out.
     * `scale` is a whole number from 1 to 16, default 1: each font pixel is
     * drawn as `scale` by `scale` pixels, and the letters and lines are
     * spaced that much further apart. Throws a RangeError for any other
     * scale.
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
     * built-in one until `font(size)` or `font()`. With no arguments, go back
     * to the built-in font at xs.
     */
    font(
        sx?: number,
        sy?: number,
        char_w?: number,
        char_h?: number,
        first?: number,
        count?: number,
    ): void;

    // Sprites
    spr(
        idx?: number,
        x?: number,
        y?: number,
        w?: number,
        h?: number,
        flip_x?: boolean,
        flip_y?: boolean,
    ): void;
    sprBatch(data: Int32Array, count?: number): void;
    sspr(
        sx?: number,
        sy?: number,
        sw?: number,
        sh?: number,
        dx?: number,
        dy?: number,
        dw?: number,
        dh?: number,
    ): void;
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
    sprRot(idx?: number, x?: number, y?: number, angle?: number, cx?: number, cy?: number): void;
    sprAffine(
        idx?: number,
        x?: number,
        y?: number,
        origin_x?: number,
        origin_y?: number,
        rot_x?: number,
        rot_y?: number,
    ): void;

    // Indexed tilemap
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
    sget(x?: number, y?: number): number;
    sset(x?: number, y?: number, col?: number): void;
    sheetW(): number;
    sheetH(): number;
    sheetCreate(w?: number, h?: number, tileW?: number, tileH?: number): boolean;

    // Spritesheet & flag serialization
    sheetData(): string;
    sheetLoad(hex: string): boolean;
    /** Every sprite's flags as hex text, four digits a sprite. */
    flagsData(): string;
    flagsLoad(hex: string): boolean;
    exportPNG(path: string): boolean;

    // Raw framebuffer access
    poke(addr: number, col: number): void;
    peek(addr: number): number;

    // Palette
    pal(src?: number, dst?: number, screen?: number): void;
    palt(col?: number, transparent?: boolean): void;
    /**
     * Set the colour of palette slot `index` to `rgb`, written as 0xRRGGBB.
     * Use it to fade or cycle colours. Throws a TypeError unless both
     * arguments are numbers; an index outside the palette is ignored. The
     * palette.hex colours come back when the cart's assets reload.
     */
    palSet(index: number, rgb: number): void;

    // State
    camera(x?: number, y?: number): void;
    clip(x?: number, y?: number, w?: number, h?: number): void;
    fillp(pattern?: number): void;
    color(col?: number): void;
    cursor(x?: number, y?: number): void;

    // Draw list (sprite batch)
    dlBegin(): void;
    dlEnd(): void;
    dlSpr(
        layer: number,
        idx: number,
        x: number,
        y: number,
        w?: number,
        h?: number,
        flip_x?: boolean,
        flip_y?: boolean,
    ): void;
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
        border: number,
    ): void;
    dlSprRot(
        layer: number,
        idx: number,
        x: number,
        y: number,
        angle?: number,
        cx?: number,
        cy?: number,
    ): void;
    dlSprAffine(
        layer: number,
        idx: number,
        x: number,
        y: number,
        origin_x?: number,
        origin_y?: number,
        rot_x?: number,
        rot_y?: number,
    ): void;
}

// ---------------------------------------------------------------------------
// map — Tilemaps
// ---------------------------------------------------------------------------

interface DithrMap {
    get(cx: number, cy: number, layer?: number, slot?: number): number;
    set(cx: number, cy: number, tile: number, layer?: number, slot?: number): void;
    flag(cx: number, cy: number, f: number, slot?: number): boolean;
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
    width(slot?: number): number;
    height(slot?: number): number;
    layers(slot?: number): string[];
    /** The names of the cart's maps. Each is at the index that is its `slot`. */
    list(): string[];
    /** The name of the map in use. It is the one `startMap` gives, or the first, until `load`. */
    current(): string;
    load(name: string): boolean;
    objects(name?: string, slot?: number): DithrMapObject[];
    object(name: string, slot?: number): DithrMapObject | undefined;
    objectsIn(x: number, y: number, w: number, h: number, slot?: number): DithrMapObject[];
    objectsWith(prop: string, value?: string, slot?: number): DithrMapObject[];
    create(w: number, h: number, name?: string): boolean;
    resize(w: number, h: number, slot?: number): boolean;
    addLayer(name?: string, slot?: number): number;
    removeLayer(idx: number, slot?: number): boolean;
    renameLayer(idx: number, name: string, slot?: number): boolean;
    layerType(idx: number, slot?: number): string;
    addObjectLayer(name?: string, slot?: number): number;
    layerObjects(idx: number, slot?: number): DithrMapObject[];
    addObject(layerIdx: number, obj: Partial<DithrMapObject>, slot?: number): number;
    removeObject(layerIdx: number, objIdx: number, slot?: number): boolean;
    setObject(
        layerIdx: number,
        objIdx: number,
        fields: Partial<DithrMapObject>,
        slot?: number,
    ): boolean;
    data(slot?: number): DithrMapData | null;
}

// ---------------------------------------------------------------------------
// key — Keyboard
// ---------------------------------------------------------------------------

interface DithrKey {
    btn(keycode: number): boolean;
    btnp(keycode: number): boolean;
    btnr(keycode: number): boolean;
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

interface DithrMouse {
    x(): number;
    y(): number;
    dx(): number;
    dy(): number;
    wheel(): number;
    btn(button?: number): boolean;
    btnp(button?: number): boolean;
    show(): void;
    hide(): void;

    readonly LEFT: number;
    readonly MIDDLE: number;
    readonly RIGHT: number;
}

// ---------------------------------------------------------------------------
// touch — Touch Input
// ---------------------------------------------------------------------------

interface DithrTouch {
    count(): number;
    active(index?: number): boolean;
    pressed(index?: number): boolean;
    released(index?: number): boolean;
    x(index?: number): number;
    y(index?: number): number;
    dx(index?: number): number;
    dy(index?: number): number;
    pressure(index?: number): number;

    readonly MAX_FINGERS: number;
}

// ---------------------------------------------------------------------------
// pad — Gamepads
// ---------------------------------------------------------------------------

interface DithrPad {
    btn(button?: number, index?: number): boolean;
    btnp(button?: number, index?: number): boolean;
    axis(axis?: number, index?: number): number;
    connected(index?: number): boolean;
    count(): number;
    name(index?: number): string;
    deadzone(value?: number, index?: number): number;
    rumble(index?: number, lo?: number, hi?: number, duration?: number): void;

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
    readonly LX: number;
    readonly LY: number;
    readonly RX: number;
    readonly RY: number;
    readonly TL: number;
    readonly TR: number;
}

// ---------------------------------------------------------------------------
// input — Virtual Actions
// ---------------------------------------------------------------------------

interface DithrInputBinding {
    type: number;
    code: number;
    threshold?: number;
}

interface DithrInput {
    btn(action: string): boolean;
    btnp(action: string): boolean;
    axis(action: string): number;
    map(action: string, bindings: DithrInputBinding[]): void;
    clear(action?: string): void;

    readonly KEY: number;
    readonly PAD_BTN: number;
    readonly PAD_AXIS: number;
    readonly MOUSE_BTN: number;
    readonly TOUCH: number;
}

// ---------------------------------------------------------------------------
// evt — Event Bus
// ---------------------------------------------------------------------------

interface DithrEvt {
    on(name: string, callback: (payload?: any) => void): number;
    once(name: string, callback: (payload?: any) => void): number;
    off(handle: number): void;
    emit(name: string, payload?: any): void;
}

// ---------------------------------------------------------------------------
// sfx — Sound Effects
// ---------------------------------------------------------------------------

interface DithrSfx {
    /**
     * Play a synth sound effect on `channel` (0-3): the one with the number
     * `sound` (0-127), or the one the editor's SFX tab gives that name. The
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
}

// ---------------------------------------------------------------------------
// mus — Music
// ---------------------------------------------------------------------------

/**
 * One music pattern: the sound effect each of the four channels plays, and
 * what happens when the pattern ends.
 */
interface DithrMusPattern {
    /** The SFX (0-127) for each channel, or -1 for a silent one. Up to four. */
    sfx: number[];
    /**
     * After the pattern: 0 goes on to the next, 1 does too and marks a loop
     * start, 2 jumps back to the nearest loop start above (or pattern 0), 3 stops.
     */
    flags: number;
}

interface DithrMus {
    /**
     * Play the cart's music from a pattern on, following each pattern's loop
     * and stop flags: the one with the number `pattern` (0-127), or the one the
     * editor's Music tab gives that name. Any music already playing stops first.
     * @returns false if the pattern has no sound effects or there is no audio,
     *   or, with a warning in the log, if no pattern has the name.
     */
    play(pattern?: number | string): boolean;
    /** Stop the music, and the channels it was using. */
    stop(): void;
    playing(): boolean;
    /** The pattern playing, or -1. */
    current(): number;
    /**
     * Set pattern `n` (0-127). Channels left out are silent, and `flags`
     * defaults to 0. A pattern playing is heard with the change when it next
     * starts.
     * @returns false, changing nothing, for a bad index, an SFX number other
     *   than -1 to 127, or a flag other than 0 to 3.
     */
    set(n: number, pattern: Partial<DithrMusPattern>): boolean;
    /** Pattern `n` (0-127), or undefined for a bad index. */
    get(n: number): DithrMusPattern | undefined;
    /**
     * Silence one of the four channels of the music, or with `muted` false,
     * restore it. A muted channel plays on silently, so it is back in time
     * when restored. The setting lasts until changed. Sound effects on a
     * channel the music is not using are not muted.
     */
    mute(channel: number, muted?: boolean): void;
}

// ---------------------------------------------------------------------------
// math — Maths Utilities
// ---------------------------------------------------------------------------

interface DithrMath {
    // Random number generation
    rnd(max?: number): number;
    rndInt(max?: number): number;
    rndRange(lo?: number, hi?: number): number;
    seed(s?: number): void;

    // Basic maths
    flr(x: number): number;
    ceil(x: number): number;
    round(x: number): number;
    trunc(x: number): number;
    abs(x: number): number;
    sign(x: number): number;
    sqrt(x: number): number;
    pow(base: number, exp: number): number;
    min(a: number, b: number): number;
    max(a: number, b: number): number;
    mid(a: number, b: number, c: number): number;

    // Trigonometry (turn-based: 0–1 = full rotation)
    sin(t: number): number;
    cos(t: number): number;
    tan(t: number): number;
    asin(x: number): number;
    acos(x: number): number;
    atan(x: number): number;
    atan2(dy: number, dx: number): number;

    // Interpolation
    lerp(a: number, b: number, t: number): number;
    unlerp(a: number, b: number, v: number): number;
    remap(v: number, a: number, b: number, c: number, d: number): number;
    clamp(val: number, lo: number, hi: number): number;
    smoothstep(a: number, b: number, t: number): number;
    pingpong(t: number, len: number): number;

    // Distance and angle
    dist(x1: number, y1: number, x2: number, y2: number): number;
    angle(x1: number, y1: number, x2: number, y2: number): number;

    // Perlin noise (Ken Perlin's improved noise, deterministic, returns ~-1..1)
    noise2d(x: number, y: number): number;
    noise3d(x: number, y: number, z: number): number;

    // Constants
    readonly PI: number;
    readonly TAU: number;
    readonly HUGE: number;
}

// ---------------------------------------------------------------------------
// cart — Persistence and Metadata
// ---------------------------------------------------------------------------

interface DithrCart {
    // Key-value persistence
    save(key: string, value: string): void;
    load(key: string): string | undefined;
    has(key: string): boolean;
    delete(key: string): void;

    // Numeric data slots
    dset(slot: number, value: number): void;
    dget(slot: number): number;

    // Metadata
    title(): string;
    author(): string;
    version(): string;

    // Asset management
    reloadAssets(): boolean;
}

// ---------------------------------------------------------------------------
// sys — System
// ---------------------------------------------------------------------------

interface DithrSys {
    // Timing
    time(): number;
    delta(): number;
    frame(): number;
    fps(): number;
    targetFps(): number;
    setTargetFps(fps: number): void;
    fixedDelta(): number;
    targetUps(): number;
    setTargetUps(ups: number): void;

    // Audio
    volume(vol?: number): number;

    // Display
    /** Framebuffer width; with display.scaleMode "expand" it follows the window (sys:resize). */
    width(): number;
    /** Framebuffer height; with display.scaleMode "expand" it follows the window (sys:resize). */
    height(): number;
    windowSize(): { width: number; height: number };
    windowSize(width: number, height: number): boolean;

    // Identity
    version(): string;
    platform(): string;

    // Logging
    log(msg: string): void;
    warn(msg: string): void;
    error(msg: string): void;

    // Lifecycle
    pause(): void;
    resume(): void;
    quit(): void;
    restart(): void;
    paused(): boolean;
    fullscreen(enabled?: boolean): boolean;
    setFullscreen(enabled: boolean): void;
    /**
     * Whether the window waits for the display's refresh before showing a
     * frame, after setting it when `enabled` is given. Starts from
     * `display.vsync` in cart.json. Always true on the web.
     */
    vsync(enabled?: boolean): boolean;
    /** Ask for the window to wait for the display's refresh, or not. */
    setVsync(enabled: boolean): void;

    // Text Input
    textInput(enabled?: boolean): void;
    /**
     * The system clipboard in the frame the player presses V with Ctrl or
     * Cmd held. At any other time, and always on the web, the text this cart
     * last set.
     */
    clipboardGet(): string;
    /** Write to the system clipboard. */
    clipboardSet(text: string): void;

    // File I/O (sandboxed to cart directory)
    readFile(path: string): string | undefined;
    writeFile(path: string, content: string): boolean;
    deleteFile(path: string): boolean;
    listFiles(dir?: string): string[];
    listDirs(dir?: string): string[];

    // Configuration
    config(path?: string): unknown;
    limit(key: string): number;
    stat(n: number): number | string | boolean;

    // Profiling
    perf(): DithrPerfResult;
    perfBegin(label: string): void;
    perfEnd(label: string): number | undefined;

    // HUD
    /**
     * Draw an FPS counter and graph in the top-right corner. It is drawn over
     * the frame in the editor's colours, whatever the cart's palette and
     * camera.
     */
    drawFps(): void;
}

// ---------------------------------------------------------------------------
// col — Collision Helpers
// ---------------------------------------------------------------------------

interface DithrCol {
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
    circ(x1: number, y1: number, r1: number, x2: number, y2: number, r2: number): boolean;
    pointRect(px: number, py: number, rx: number, ry: number, rw: number, rh: number): boolean;
    pointCirc(px: number, py: number, cx: number, cy: number, r: number): boolean;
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

/** Handle returned by ui.group() — call .end() when drawing is complete. */
interface DithrUiGroup {
    /** The rect this group was pushed with. */
    readonly rect: DithrRect;
    /** Pop the group (and restore clip if clip was requested). */
    end(): void;
}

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

interface DithrUi {
    rect(x: number, y: number, w: number, h: number): DithrRect;
    inset(rect: DithrRect, n: number): DithrRect;
    anchor(ax: number, ay: number, w: number, h: number): DithrRect;
    hsplit(rect: DithrRect, t?: number, gap?: number): [DithrRect, DithrRect];
    vsplit(rect: DithrRect, t?: number, gap?: number): [DithrRect, DithrRect];
    hstack(rect: DithrRect, n: number, gap?: number): DithrRect[];
    vstack(rect: DithrRect, n: number, gap?: number): DithrRect[];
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
    dur: number;
    ease?: string;
}

interface DithrTween {
    start(from: number, to: number, dur: number, ease?: string, delay?: number): DithrTweenHandle;
    tick(dt: number): void;
    val(handle_or_id: DithrTweenHandle | number, defaultVal?: number): number;
    done(handle_or_id: DithrTweenHandle | number): boolean;
    cancel(handle_or_id: DithrTweenHandle | number): void;
    cancelAll(): void;
    ease(t: number, name: string): number;
    sequence(steps: DithrTweenStepConfig[]): DithrTweenHandle;
    parallel(steps: DithrTweenStepConfig[]): DithrTweenHandle;
    seqVal(handle_or_id: DithrTweenHandle | number): number;
    seqDone(handle_or_id: DithrTweenHandle | number): boolean;
    seqCancel(handle_or_id: DithrTweenHandle | number): void;
}

// ---------------------------------------------------------------------------
// cam — Camera Helpers
// ---------------------------------------------------------------------------

interface DithrCam {
    set(x: number, y: number): void;
    get(): { x: number; y: number };
    reset(): void;
    follow(tx: number, ty: number, speed?: number): void;
}

// ---------------------------------------------------------------------------
// synth — Procedural Sound Synthesis
// ---------------------------------------------------------------------------

interface DithrSynth {
    // Definitions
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
    get(idx: number): DithrSynthSfx | undefined;
    count(): number;
    /**
     * Set one of the cart's own waves, 8 to 15, which notes then use as their `waveform`: one
     * turn of the wave in 64 steps from -127 to 127.
     */
    setWave(idx: number, steps: readonly number[]): boolean;
    /** The 64 steps of one of the cart's own waves, 8 to 15. */
    getWave(idx: number): number[] | undefined;

    // Playback
    play(idx: number, channel?: number, sampleOffset?: number): void;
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
    stop(channel?: number): void;
    playing(channel?: number): boolean;
    noteIdx(channel?: number): number;

    // Rendering
    render(idx: number): ArrayBuffer;
    exportWav(idx: number, path: string): boolean;

    // Utilities
    noteName(pitch: number): string;
    pitchFreq(pitch: number): number;
    waveNames(): string[];
    fxNames(): string[];
}

// ---------------------------------------------------------------------------
// particles — Fixed-pool particle system
// ---------------------------------------------------------------------------

interface DithrParticleSpawn {
    x?: number;
    y?: number;
    vx?: number;
    vy?: number;
    ax?: number;
    ay?: number;
    /** Per-second velocity decay, 0 (none) .. 1 (instant). */
    drag?: number;
    /** Lifetime in seconds (default 1). */
    life?: number;
    /** Palette index at birth (default: the current drawing colour). */
    color?: number;
    /** Optional palette index at death (interpolates from `color`). */
    color1?: number;
    /** Render size in pixels (default 1). */
    size?: number;
    /** Render kind: particles.PIXEL | RECT | CIRCLE. */
    kind?: number;
    /** Burst size; > 1 enables `spread`/`speedMin`/`speedMax`. */
    count?: number;
    /** Cone half-angle (radians) around the (vx,vy) direction. */
    spread?: number;
    speedMin?: number;
    speedMax?: number;
}

interface DithrParticles {
    readonly PIXEL: number;
    readonly RECT: number;
    readonly CIRCLE: number;

    /** Spawn one or more particles; returns the count actually emitted. */
    emit(cfg: DithrParticleSpawn): number;
    /** Advance simulation; defaults to `sys.delta()` when omitted. */
    update(dt?: number): void;
    /** Render every active particle via gfx primitives. */
    draw(): void;
    clear(): void;
    count(): number;
}

// ---------------------------------------------------------------------------
// Global declarations
// ---------------------------------------------------------------------------

declare const gfx: DithrGfx;
declare const map: DithrMap;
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

declare function _init(): void;
declare function _update(dt: number): void;
declare function _draw(): void;
declare function _fixedUpdate(dt: number): void;
declare function _save(): unknown;
declare function _restore(state: unknown): void;
