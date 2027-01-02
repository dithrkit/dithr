// ─── What the API HELP column says ───────────────────────────────────────────
//
// Written by packages/sdk/scripts/build-api-list.js from the SDK's
// types/dithr.d.ts. Do not edit it: change the types, and run the script.

/** One way to make a call. */
export interface ApiWay {
    /** Its arguments with their types: `x?: number`. */
    args: string[];
    /** The type of what it returns. */
    gives: string;
    text: string;
}

/** A function, with the ways to call it, or a value, which has none. */
export interface ApiEntry {
    name: string;
    ways: ApiWay[];
    /** What a value is. */
    text: string;
}

/** The functions and the values that belong together, as a heading in the types has them. */
export interface ApiGroup {
    title: string;
    entries: ApiEntry[];
}

/** A part of the API, such as `gfx`. */
export interface ApiPart {
    text: string;
    groups: ApiGroup[];
}

/** An object that a function takes or returns, with its fields as `x?: number`. */
export interface ApiType {
    text: string;
    fields: { field: string; text: string }[];
}

/** Each part of the API, in the order of the types. The functions of a cart that the engine calls are the part `''`. */
export const API_TEXT: Record<string, ApiPart> = {
    gfx: {
        text: 'Drawing: shapes, text, sprites and the palette. Colors are places in the palette, and one that is left out is the drawing color of `gfx.color`. A place between two pixels is rounded down.',
        groups: [
            {
                title: 'Drawing primitives',
                entries: [
                    {
                        name: 'cls',
                        ways: [
                            {
                                args: ['col?: number'],
                                gives: 'void',
                                text: 'Clear the whole screen to color `col`, 0 unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'pset',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number', 'col?: number'],
                                gives: 'void',
                                text: 'Draw one pixel at x, y.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'pget',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number'],
                                gives: 'number',
                                text: 'The color of the pixel at x, y. 0 outside the screen.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'line',
                        ways: [
                            {
                                args: [
                                    'x0?: number',
                                    'y0?: number',
                                    'x1?: number',
                                    'y1?: number',
                                    'col?: number',
                                ],
                                gives: 'void',
                                text: 'Draw a line from x0, y0 to x1, y1, both ends included.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'rect',
                        ways: [
                            {
                                args: [
                                    'x0?: number',
                                    'y0?: number',
                                    'x1?: number',
                                    'y1?: number',
                                    'col?: number',
                                ],
                                gives: 'void',
                                text: 'Draw the outline of a rectangle between two opposite corners, both included: one at 0, 0 and 7, 7 is 8 pixels wide.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'rectfill',
                        ways: [
                            {
                                args: [
                                    'x0?: number',
                                    'y0?: number',
                                    'x1?: number',
                                    'y1?: number',
                                    'col?: number',
                                ],
                                gives: 'void',
                                text: 'Draw a filled rectangle between two opposite corners, both included: one at 0, 0 and 7, 7 is 8 pixels wide.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'circ',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number', 'r?: number', 'col?: number'],
                                gives: 'void',
                                text: 'Draw the outline of a circle around x, y with radius `r`, 4 unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'circfill',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number', 'r?: number', 'col?: number'],
                                gives: 'void',
                                text: 'Draw a filled circle around x, y with radius `r`, 4 unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'tri',
                        ways: [
                            {
                                args: [
                                    'x0?: number',
                                    'y0?: number',
                                    'x1?: number',
                                    'y1?: number',
                                    'x2?: number',
                                    'y2?: number',
                                    'col?: number',
                                ],
                                gives: 'void',
                                text: 'Draw the outline of a triangle between three points.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'trifill',
                        ways: [
                            {
                                args: [
                                    'x0?: number',
                                    'y0?: number',
                                    'x1?: number',
                                    'y1?: number',
                                    'x2?: number',
                                    'y2?: number',
                                    'col?: number',
                                ],
                                gives: 'void',
                                text: 'Draw a filled triangle between three points.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'poly',
                        ways: [
                            {
                                args: ['pts: number[]', 'col?: number'],
                                gives: 'void',
                                text: 'Draw the outline of a shape with up to 64 corners: those after them are left out. `pts` has them in a row: `[x0, y0, x1, y1, ...]`. The last is joined to the first.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'polyfill',
                        ways: [
                            {
                                args: ['pts: number[]', 'col?: number'],
                                gives: 'void',
                                text: 'Draw a filled shape with up to 64 corners, given as in `poly`. It must be convex: one with a dent is filled wrong.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Text',
                entries: [
                    {
                        name: 'print',
                        ways: [
                            {
                                args: [
                                    'text: string | number',
                                    'x?: number',
                                    'y?: number',
                                    'col?: number',
                                    'scale?: number',
                                ],
                                gives: 'void',
                                text: "Print text at x, y. Where one of them is left out, it is the text cursor's. `scale` is a whole number from 1 to 16, default 1: each font pixel is drawn as `scale` by `scale` pixels, and the letters and lines are spaced that much further apart. Throws a RangeError for any other scale. A character that the font does not have is a box with an X in it.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'textWidth',
                        ways: [
                            {
                                args: ['text: string'],
                                gives: 'number',
                                text: 'Width of the text in pixels at scale 1 (widest line); times the scale at a scale.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'textHeight',
                        ways: [
                            {
                                args: ['text: string'],
                                gives: 'number',
                                text: 'Height of the text in pixels at scale 1 (all lines); times the scale at a scale.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'printWrapped',
                        ways: [
                            {
                                args: [
                                    'text: string',
                                    'x: number',
                                    'y: number',
                                    'maxW: number',
                                    'col?: number',
                                ],
                                gives: 'number',
                                text: 'Draw text with word-wrap within maxW pixels. Returns total pixel height consumed.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'textWrapHeight',
                        ways: [
                            {
                                args: ['text: string', 'maxW: number'],
                                gives: 'number',
                                text: 'Measure the pixel height printWrapped would consume without drawing.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'font',
                        ways: [
                            {
                                args: [
                                    'size: "xs" | "sm" | "md" | "lg" | "xl"',
                                    'family?: "mavee mono" | "mavee"',
                                    'style?: "regular" | "bold" | "italic" | "bold italic"',
                                ],
                                gives: 'void',
                                text: 'Use the built-in font at a size. xs (the default) has 4x6 glyphs, a 5-pixel letter advance and 6-pixel lines; sm, md, lg and xl advance 6, 8, 9 and 10 pixels per letter, with 9, 13, 15 and 20-pixel lines. `family` is "mavee mono" unless given. In "mavee" each letter has its own width, so most text takes about a sixth less room: measure it with `textWidth`. `style` is "regular" unless given. In "mavee" bold letters have widths of their own; in "mavee mono" every letter has one width. Throws a RangeError for any other size, family or style, and at xs for "mavee" and for any style but "regular".',
                            },
                            {
                                args: [
                                    'name: string',
                                    'style?: "regular" | "bold" | "italic" | "bold italic"',
                                ],
                                gives: 'void',
                                text: 'Use one of the cart\'s own fonts, by the name in its file: `cart.json` lists the files in `fonts`. `style` is "regular" unless given. Throws a RangeError for a name that no font of the cart has, and for a style that the font does not have.',
                            },
                            {
                                args: [
                                    'sx?: number',
                                    'sy?: number',
                                    'charW?: number',
                                    'charH?: number',
                                    'first?: number',
                                    'count?: number',
                                ],
                                gives: 'void',
                                text: 'Use a custom monospaced font drawn on the sprite sheet, in place of the built-in one until `font(size)` or `font()`. `first` is the code point of the first character of the grid, 32 (the space) unless given: 0x410 starts one of Russian letters. With no arguments, go back to the built-in font at xs.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Sprites',
                entries: [
                    {
                        name: 'spr',
                        ways: [
                            {
                                args: [
                                    'idx?: number',
                                    'x?: number',
                                    'y?: number',
                                    'w?: number',
                                    'h?: number',
                                    'flipX?: boolean',
                                    'flipY?: boolean',
                                ],
                                gives: 'void',
                                text: 'Draw sprite `idx` with its top-left corner at x, y. Sprites are counted from 0, along each row of the sheet. `w` and `h` draw a block of that many sprites, 1 by 1 unless given. `flipX` mirrors it left to right, and `flipY` upside down.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sprBatch',
                        ways: [
                            {
                                args: ['data: Int32Array', 'count?: number'],
                                gives: 'void',
                                text: 'Draw many sprites in one call, which is faster than a `spr` for each. `data` has five numbers for a sprite: `idx, x, y, flipX, flipY`. `count` is how many sprites to draw, all of them unless given. An `Int32Array` itself rounds what is put in it toward 0: put in `math.flr(x)` where x can be less than 0.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sspr',
                        ways: [
                            {
                                args: [
                                    'sx?: number',
                                    'sy?: number',
                                    'sw?: number',
                                    'sh?: number',
                                    'dx?: number',
                                    'dy?: number',
                                    'dw?: number',
                                    'dh?: number',
                                    'flipX?: boolean',
                                    'flipY?: boolean',
                                ],
                                gives: 'void',
                                text: 'Draw any part of the sprite sheet, stretched to a size. `sx, sy, sw, sh` is the part in pixels of the sheet, and `dx, dy, dw, dh` where it goes. Each size is 8 unless given. `flipX` mirrors it left to right, and `flipY` upside down, in the same place.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'tex',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number', 'w?: number', 'h?: number'],
                                gives: 'void',
                                text: 'Set the part of the sprite sheet that `tline` draws from, in pixels of the sheet. Each size is 8 unless given. It stays set until the next call. Without arguments it is the whole sheet again, as when a game starts.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'texMap',
                        ways: [
                            {
                                args: ['layer?: number', 'slot?: number'],
                                gives: 'void',
                                text: 'Make `tline` draw from a layer of a map in place of the sheet, until the next call of `tex`. `u` and `v` are then pixels of the map from its top left. `layer` is 0, the first, unless given. `slot` is the place of a map in `map.list()`: without it, a line is drawn from the map in use at the time. The map does not repeat, and nothing is drawn for an empty cell, outside the map, or if there is no such layer of tiles.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'tline',
                        ways: [
                            {
                                args: [
                                    'x0?: number',
                                    'y0?: number',
                                    'x1?: number',
                                    'y1?: number',
                                    'u?: number',
                                    'v?: number',
                                    'du?: number',
                                    'dv?: number',
                                ],
                                gives: 'void',
                                text: 'Draw a line from `x0, y0` to `x1, y1` with colors from the texture that `tex` or `texMap` set. Its first pixel is the one at `u, v` in the texture, and each pixel after it moves on by `du, dv`. A part of the sheet repeats, and `u, v, du, dv` may have fractions. A row of floor or a column of wall in a first-person view is one such line. If any of the numbers is `NaN` or infinite, nothing is drawn.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'shades',
                        ways: [
                            {
                                args: [
                                    'table?: Uint8Array',
                                    'levels?: number',
                                    'tints?: number',
                                    'dither?: boolean',
                                ],
                                gives: 'void',
                                text: 'Turn light on for `tline`, and set the table for `relight`. `table` says which color each color becomes in each level of light: `table[(tint * levels + level) * 256 + color]`. Level 0 is the darkest, and there are up to 64. `tints` are whole sets of levels, for light of other colors: up to 8, 1 unless given. A light between two levels is a pattern of both, or with `dither` `false` the nearer one. The table is copied. Without arguments light is off, as when a game starts.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'makeShades',
                        ways: [
                            {
                                args: ['tints?: number[]', 'levels?: number', 'bright?: number'],
                                gives: 'Uint8Array',
                                text: 'Work out a table for `shades` from the palette, and turn light on with it: each color becomes the nearest one of the palette in each light. `tints` are the colors of the light as `0xRRGGBB`, `[0xffffff]` unless given, and `levels` is 2 to 64, 16 unless given. `bright` is how strong the last level is: at 1, the default, white light leaves the colors as they are. Returns the table. Call it again after a change of the palette.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'light',
                        ways: [
                            {
                                args: ['level?: number', 'tint?: number'],
                                gives: 'void',
                                text: 'Light the lines from here on evenly. `level` is 0 to 255, from the darkest level of `shades` to the brightest, which is what it is when a game starts. `tint` is 0 unless given, and 255 is the last tint.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'lightMap',
                        ways: [
                            {
                                args: [
                                    'w?: number',
                                    'h?: number',
                                    'levels?: Uint8Array',
                                    'tints?: Uint8Array',
                                ],
                                gives: 'void',
                                text: 'Set the light at points of the scene, for `lightFrom`: `w` points in each of `h` rows, up to 512 by 512. `levels` has a number from 0 to 255 for each point, and `tints` too, if given. Both are copied, so call it again when they change. Without arguments there is no map.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'lightFrom',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number', 'step?: number'],
                                gives: 'void',
                                text: "Light the lines from here on from the light map. A pixel at `u, v` of its texture has the light at `u * step + x, v * step + y`, blended from the four points around it. `u` and `v` are what `tline` counts, before the texture repeats. Past the map's edge, the edge counts.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'relight',
                        ways: [
                            {
                                args: [
                                    'lights: readonly DithrLight[]',
                                    'rings?: readonly number[]',
                                    'step?: number',
                                ],
                                gives: 'void',
                                text: "Light what is drawn already, by the table of `shades`. Where no light reaches, colors take the table's darkest level. `rings` says how far each step of the light reaches, as a share of a light's `r`, from the outer one in: the innermost has the brightest level, and the others are spread evenly between. `step` is the size of the blocks at a light's edge, 1 unless given. Draw what is always bright after this. The camera and the clip apply. Up to 256 lights and 16 rings.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'nineSlice',
                        ways: [
                            {
                                args: [
                                    'sx?: number',
                                    'sy?: number',
                                    'sw?: number',
                                    'sh?: number',
                                    'dx?: number',
                                    'dy?: number',
                                    'dw?: number',
                                    'dh?: number',
                                    'border?: number',
                                ],
                                gives: 'void',
                                text: 'Draw a 9-slice / 9-patch from the sprite sheet into the destination rect.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sprRot',
                        ways: [
                            {
                                args: [
                                    'idx?: number',
                                    'x?: number',
                                    'y?: number',
                                    'angle?: number',
                                    'cx?: number',
                                    'cy?: number',
                                ],
                                gives: 'void',
                                text: 'Draw sprite `idx` turned by `angle`, in radians, clockwise. `cx, cy` is the point of the sprite that it turns around, its center unless given, and x, y is where that point goes.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sprAffine',
                        ways: [
                            {
                                args: [
                                    'idx?: number',
                                    'x?: number',
                                    'y?: number',
                                    'originX?: number',
                                    'originY?: number',
                                    'rotX?: number',
                                    'rotY?: number',
                                ],
                                gives: 'void',
                                text: 'Draw sprite `idx` turned and scaled. `rotX, rotY` is where one pixel to the right in the sprite goes: 1, 0 draws it as it is, 2, 0 twice as large, and 0, 1 turned a quarter clockwise. `originX, originY` is the point of the sprite that goes to x, y, its top-left corner unless given.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Indexed tilemap',
                entries: [
                    {
                        name: 'tilemap',
                        ways: [
                            {
                                args: [
                                    'tiles: number[] | Uint8Array',
                                    'mapW: number',
                                    'mapH: number',
                                    'colors: number[] | Uint8Array',
                                    'tileW?: number',
                                    'tileH?: number',
                                ],
                                gives: 'void',
                                text: 'Draw a grid of single-color tiles. `tiles` has a number for each cell, row by row, and `colors` the color of each number. `mapW` and `mapH` are the cells across and down, and a tile is 8 by 8 pixels unless `tileW` and `tileH` say so. For a map of sprites, use `map.draw`.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Sprite flags',
                entries: [
                    {
                        name: 'fget',
                        ways: [
                            {
                                args: ['n: number'],
                                gives: 'number',
                                text: 'Every flag of sprite `n` as a bitmask, flag 0 the lowest bit.',
                            },
                            {
                                args: ['n: number', 'bit: number'],
                                gives: 'boolean',
                                text: 'Whether flag `bit` (0 to 15) of sprite `n` is set.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'fset',
                        ways: [
                            {
                                args: ['n: number', 'mask: number'],
                                gives: 'void',
                                text: 'Replace all 16 flags of sprite `n` with the bitmask `mask`.',
                            },
                            {
                                args: ['n: number', 'bit: number', 'val: number'],
                                gives: 'void',
                                text: 'Set (`val` non-zero) or clear (`val` 0) flag `bit` of sprite `n`.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Spritesheet pixel access',
                entries: [
                    {
                        name: 'sget',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number'],
                                gives: 'number',
                                text: 'The color of a pixel of the sprite sheet.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sset',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number', 'col?: number'],
                                gives: 'void',
                                text: 'Set the color of a pixel of the sprite sheet, while the game runs. The file does not change.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sheetW',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'The width of the sprite sheet in pixels. 0 without one.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sheetH',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'The height of the sprite sheet in pixels. 0 without one.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sheetCreate',
                        ways: [
                            {
                                args: [
                                    'w?: number',
                                    'h?: number',
                                    'tileW?: number',
                                    'tileH?: number',
                                ],
                                gives: 'boolean',
                                text: "Make an empty sprite sheet in place of the one there is: 128 by 128 pixels with sprites of 8 by 8, unless given. Every sprite's flags are cleared. Returns false for a side over 1024, or of 0 or less.",
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Spritesheet & flag serialization',
                entries: [
                    {
                        name: 'sheetData',
                        ways: [
                            {
                                args: [],
                                gives: 'string',
                                text: 'Every pixel of the sprite sheet as hex text, with no line breaks.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sheetLoad',
                        ways: [
                            {
                                args: ['hex: string'],
                                gives: 'boolean',
                                text: 'Load the sprite sheet from hex text: that of `sheetData` for a sheet of the same size, or that of a .hex file, whose lines give the size, at most 1024 by 1024 pixels. Returns false, changing nothing, for any other.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'flagsData',
                        ways: [
                            {
                                args: [],
                                gives: 'string',
                                text: "The sprites' flags as hex text, four digits a sprite: those of the first 1024, or of all 4096 when one past the first 1024 has a flag.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'flagsLoad',
                        ways: [
                            {
                                args: ['hex: string'],
                                gives: 'boolean',
                                text: "Set every sprite's flags from hex text, as `flagsData` gives it. Text for the first 1024 sprites clears the flags of the others. With two digits for each of those it sets their flags 0 to 7 and clears the rest. Returns false, changing nothing, for any other.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'exportPNG',
                        ways: [
                            {
                                args: ['path: string'],
                                gives: 'boolean',
                                text: "Save the sprite sheet as a PNG file in the cart's folder. Returns false if it could not, as in a cart that is one file.",
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Raw framebuffer access',
                entries: [
                    {
                        name: 'poke',
                        ways: [
                            {
                                args: ['addr: number', 'col: number'],
                                gives: 'void',
                                text: 'Set a pixel of the screen by its place, counted from 0 along each row: `y * sys.width() + x`. The camera, the clip and the colors that `pal` changes for drawing do not apply.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'peek',
                        ways: [
                            {
                                args: ['addr: number'],
                                gives: 'number',
                                text: 'The color of a pixel of the screen by its place, counted as in `poke`.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Palette',
                entries: [
                    {
                        name: 'pal',
                        ways: [
                            {
                                args: ['src?: number', 'dst?: number', 'screen?: number'],
                                gives: 'void',
                                text: 'Draw color `dst` wherever color `src` is drawn, from now on. With `screen` 1 it is the whole screen that shows so, what is drawn already included. With no arguments, every color is itself again.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'palt',
                        ways: [
                            {
                                args: ['col?: number', 'transparent?: boolean'],
                                gives: 'void',
                                text: 'Choose whether a color of a sprite is left out, so that what is behind shows through: `transparent` is true unless given. At the start that is color 0 alone, and it is again with no arguments.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'palSet',
                        ways: [
                            {
                                args: ['index: number', 'rgb: number'],
                                gives: 'void',
                                text: "Set the color of palette slot `index` to `rgb`, written as 0xRRGGBB. Use it to fade or cycle colors. Throws a TypeError unless both arguments are numbers; an index outside the palette is ignored. The palette.hex colors come back when the cart's assets reload.",
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'State',
                entries: [
                    {
                        name: 'camera',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number'],
                                gives: 'void',
                                text: 'Move the view: what is drawn from now on is shifted by -x, -y, so that the place x, y is at the top-left of the screen. With no arguments, back to 0, 0.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'clip',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number', 'w?: number', 'h?: number'],
                                gives: 'void',
                                text: 'Draw only inside a rectangle of the screen from now on, which the camera does not move. With no arguments, on the whole screen again.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'fillp',
                        ways: [
                            {
                                args: ['pattern?: number'],
                                gives: 'void',
                                text: 'Draw through a pattern of 4 by 4 pixels from now on. `pattern` has a bit for each, row by row from the lowest bit, and a pixel whose bit is 0 is not drawn. 0 is no pattern.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'color',
                        ways: [
                            {
                                args: ['col?: number'],
                                gives: 'void',
                                text: 'Set the drawing color: the one used where a color is left out. With no argument, 7.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'cursor',
                        ways: [
                            {
                                args: ['x?: number', 'y?: number'],
                                gives: 'void',
                                text: 'Set where `print` writes when it is given no place.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Draw list',
                entries: [
                    {
                        name: 'dlBegin',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: 'Start a list of sprites to draw by layer. The `dl` functions put sprites in it, and `dlEnd` draws them.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dlEnd',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: 'Draw the list that `dlBegin` started, the lowest layer first. In a layer, what was put in first is drawn first. The list holds 4096 sprites; more are not drawn, and the console says so once.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dlSpr',
                        ways: [
                            {
                                args: [
                                    'layer: number',
                                    'idx: number',
                                    'x: number',
                                    'y: number',
                                    'w?: number',
                                    'h?: number',
                                    'flipX?: boolean',
                                    'flipY?: boolean',
                                ],
                                gives: 'void',
                                text: 'Put a sprite in the list, as `spr` draws it.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dlSspr',
                        ways: [
                            {
                                args: [
                                    'layer: number',
                                    'sx: number',
                                    'sy: number',
                                    'sw: number',
                                    'sh: number',
                                    'dx: number',
                                    'dy: number',
                                    'dw: number',
                                    'dh: number',
                                    'flipX?: boolean',
                                    'flipY?: boolean',
                                ],
                                gives: 'void',
                                text: 'Put a part of the sprite sheet in the list, as `sspr` draws it.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dlNineSlice',
                        ways: [
                            {
                                args: [
                                    'layer: number',
                                    'sx: number',
                                    'sy: number',
                                    'sw: number',
                                    'sh: number',
                                    'dx: number',
                                    'dy: number',
                                    'dw: number',
                                    'dh: number',
                                    'border?: number',
                                ],
                                gives: 'void',
                                text: 'Enqueue a 9-slice draw command on the draw list at the given layer.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dlSprRot',
                        ways: [
                            {
                                args: [
                                    'layer: number',
                                    'idx: number',
                                    'x: number',
                                    'y: number',
                                    'angle?: number',
                                    'cx?: number',
                                    'cy?: number',
                                ],
                                gives: 'void',
                                text: 'Put a turned sprite in the list, as `sprRot` draws it.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dlSprAffine',
                        ways: [
                            {
                                args: [
                                    'layer: number',
                                    'idx: number',
                                    'x: number',
                                    'y: number',
                                    'originX?: number',
                                    'originY?: number',
                                    'rotX?: number',
                                    'rotY?: number',
                                ],
                                gives: 'void',
                                text: 'Put a turned and scaled sprite in the list, as `sprAffine` draws it.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    map: {
        text: 'The maps drawn on the MAP tab: their tiles, their layers and their objects. `slot` is the place of a map in `map.list()`, the one in use unless given.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'get',
                        ways: [
                            {
                                args: [
                                    'cx: number',
                                    'cy: number',
                                    'layer?: number',
                                    'slot?: number',
                                ],
                                gives: 'number | undefined',
                                text: 'The tile in a cell, counted in tiles from the top left. 0 is an empty cell, and 1 is sprite 0. `layer` is 0, the first, unless given. Outside the map, or on a layer of objects, it gives undefined.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'set',
                        ways: [
                            {
                                args: [
                                    'cx: number',
                                    'cy: number',
                                    'tile: number',
                                    'layer?: number',
                                    'slot?: number',
                                ],
                                gives: 'void',
                                text: 'Put a tile in a cell, while the game runs: 0 empties it, and 1 is sprite 0. `layer` is 0, the first, unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'flag',
                        ways: [
                            {
                                args: [
                                    'cx: number',
                                    'cy: number',
                                    'f: number',
                                    'layer?: number',
                                    'slot?: number',
                                ],
                                gives: 'boolean',
                                text: 'Whether the sprite in a cell has flag `f`, 0 to 15. False for an empty cell and outside the map. `layer` is 0, the first, unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'hits',
                        ways: [
                            {
                                args: [
                                    'x: number',
                                    'y: number',
                                    'w: number',
                                    'h: number',
                                    'f: number',
                                    'layer?: number',
                                    'slot?: number',
                                ],
                                gives: 'boolean',
                                text: 'Whether a rectangle is over a tile whose sprite has flag `f`. `x, y, w, h` are pixels: 8 by 8 for a sprite of that size. Ask it where something is about to go, to stop it at a wall. There are no tiles outside the map. `layer` is 0, the first, unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'draw',
                        ways: [
                            {
                                args: [
                                    'sx: number',
                                    'sy: number',
                                    'dx: number',
                                    'dy: number',
                                    'tw?: number',
                                    'th?: number',
                                    'layer?: number',
                                    'slot?: number',
                                ],
                                gives: 'void',
                                text: 'Draw a part of a layer. `sx, sy` is its first cell, in tiles, and `dx, dy` where that goes, in pixels. `tw` and `th` are how many tiles across and down, the size of the map unless given, and `layer` is 0, the first, unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'width',
                        ways: [
                            {
                                args: ['slot?: number'],
                                gives: 'number',
                                text: 'The width of the map in tiles.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'height',
                        ways: [
                            {
                                args: ['slot?: number'],
                                gives: 'number',
                                text: 'The height of the map in tiles.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'layers',
                        ways: [
                            {
                                args: ['slot?: number'],
                                gives: 'string[]',
                                text: "The names of the map's layers, those of objects too. Each is at the index that is its `layer`.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'list',
                        ways: [
                            {
                                args: [],
                                gives: 'string[]',
                                text: "The names of the cart's maps. Each is at the index that is its `slot`.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'current',
                        ways: [
                            {
                                args: [],
                                gives: 'string',
                                text: 'The name of the map in use. It is the one `startMap` gives, or the first, until `load`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'load',
                        ways: [
                            {
                                args: ['name: string'],
                                gives: 'boolean',
                                text: 'Use the map with this name from now on. Returns false if none has it.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'objects',
                        ways: [
                            {
                                args: ['name?: string', 'slot?: number'],
                                gives: 'DithrMapObject[]',
                                text: 'Every object of the map, or only those with a name.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'object',
                        ways: [
                            {
                                args: ['name: string', 'slot?: number'],
                                gives: 'DithrMapObject | undefined',
                                text: 'The first object with a name, or undefined.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'objectsIn',
                        ways: [
                            {
                                args: [
                                    'x: number',
                                    'y: number',
                                    'w: number',
                                    'h: number',
                                    'slot?: number',
                                ],
                                gives: 'DithrMapObject[]',
                                text: 'The objects that touch a rectangle, given in pixels.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'objectsWith',
                        ways: [
                            {
                                args: ['prop: string', 'value?: string', 'slot?: number'],
                                gives: 'DithrMapObject[]',
                                text: 'The objects of a type, or with a property named `prop`. With `value`, only those whose property has that value.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'create',
                        ways: [
                            {
                                args: ['w: number', 'h: number', 'name?: string'],
                                gives: 'boolean',
                                text: 'Make an empty map with one layer of tiles, and use it. A side is at most 1024 tiles. Returns false if it could not.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'resize',
                        ways: [
                            {
                                args: ['w: number', 'h: number', 'slot?: number'],
                                gives: 'boolean',
                                text: 'Change the size of the map, in tiles, at its right and its foot. What still fits is kept. A side is at most 1024. Returns false if it could not.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'addLayer',
                        ways: [
                            {
                                args: ['name?: string', 'slot?: number'],
                                gives: 'number',
                                text: 'Add an empty layer of tiles on top. Returns its index, or -1 if it could not.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'removeLayer',
                        ways: [
                            {
                                args: ['idx: number', 'slot?: number'],
                                gives: 'boolean',
                                text: 'Remove a layer. Returns false for the only one.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'renameLayer',
                        ways: [
                            {
                                args: ['idx: number', 'name: string', 'slot?: number'],
                                gives: 'boolean',
                                text: 'Give a layer another name. Returns false if there is no such layer.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'layerType',
                        ways: [
                            {
                                args: ['idx: number', 'slot?: number'],
                                gives: 'string',
                                text: 'What a layer has: `"tilelayer"` for tiles, `"objectgroup"` for objects, or `""` if there is no such layer.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'addObjectLayer',
                        ways: [
                            {
                                args: ['name?: string', 'slot?: number'],
                                gives: 'number',
                                text: 'Add an empty layer of objects on top. Returns its index, or -1 if it could not.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'layerObjects',
                        ways: [
                            {
                                args: ['idx: number', 'slot?: number'],
                                gives: 'DithrMapObject[]',
                                text: 'Every object of one layer.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'addObject',
                        ways: [
                            {
                                args: [
                                    'layerIdx: number',
                                    'obj: Partial<DithrMapObject>',
                                    'slot?: number',
                                ],
                                gives: 'number',
                                text: 'Add an object to a layer of objects. Returns its index in the layer, or -1 if it could not, as when the layer holds 2048 already (`sys.limit("maxMapObjects")`). It does not check that the layer is one of objects.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'removeObject',
                        ways: [
                            {
                                args: ['layerIdx: number', 'objIdx: number', 'slot?: number'],
                                gives: 'boolean',
                                text: 'Remove an object from a layer. Those after it move up one index.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setObject',
                        ways: [
                            {
                                args: [
                                    'layerIdx: number',
                                    'objIdx: number',
                                    'fields: Partial<DithrMapObject>',
                                    'slot?: number',
                                ],
                                gives: 'boolean',
                                text: 'Change some fields of an object: its name, type, place, size, `gid` or `props`. Those left out stay as they are. New `props` take the place of all the old ones.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'data',
                        ways: [
                            {
                                args: ['slot?: number'],
                                gives: 'DithrMapData | null',
                                text: 'All of the map, its tiles and its objects, to save it. Null if there is no such map.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    scene: {
        text: 'The 3D scenes of the cart, made of blocks and flat tiles with sprites on them. A cell is 1 wide, high and deep. `x` goes right, `y` up, and `z` towards a camera that is not turned.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'load',
                        ways: [
                            {
                                args: ['name: string'],
                                gives: 'boolean',
                                text: 'Use the scene with this name from now on. It works out the light first, which takes some milliseconds in a large scene. Returns false if none has the name.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'list',
                        ways: [
                            {
                                args: [],
                                gives: 'string[]',
                                text: "The names of the cart's scenes, in the order of `scenes` in cart.json.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'current',
                        ways: [
                            {
                                args: [],
                                gives: 'string',
                                text: 'The name of the scene in use: the first, until `load`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'look',
                        ways: [
                            {
                                args: [
                                    'x: number',
                                    'y: number',
                                    'z: number',
                                    'yaw?: number',
                                    'pitch?: number',
                                    'zoom?: number',
                                ],
                                gives: 'void',
                                text: 'Put the camera at a point, and start a new picture: what is drawn from now on is not hidden by what was drawn before. `yaw` turns it to the left and `pitch` up, in radians. At 0 it looks along `-z`. `zoom` is 1 unless given: something 1 high then fills the screen from 1 away, and with 2 from 2 away. Call it before `draw` and `spr`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'draw',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: 'Draw the scene in use, with the pictures of its objects, where the camera is. The light in it shows once `gfx.shades` has set a table. `gfx.clip`, `gfx.pal` and `gfx.palt` apply.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'spr',
                        ways: [
                            {
                                args: [
                                    'idx: number',
                                    'x: number',
                                    'y: number',
                                    'z: number',
                                    'w?: number',
                                    'h?: number',
                                    'flipX?: boolean',
                                    'flipY?: boolean',
                                ],
                                gives: 'void',
                                text: 'Draw a sprite that stands in the scene and turns to the camera. `x, y, z` is the middle of its foot. `w` and `h` are its size in tiles, 1 unless given, and a tile is as large as a cell. It has the light of the place it stands at, and is hidden by what is in front.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'shadow',
                        ways: [
                            {
                                args: ['x: number', 'y: number', 'z: number', 'r?: number'],
                                gives: 'void',
                                text: 'Draw a round shadow on the ground under a point, for something drawn with `spr` or in the air. `r` is its radius in cells, 0.5 unless given. It is weaker the lower it falls, and ends 4 below the point. It darkens what is drawn already, so call it after `draw` and before `spr`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'move',
                        ways: [
                            {
                                args: [
                                    'part: string',
                                    'x: number',
                                    'y: number',
                                    'z: number',
                                    'turn?: number',
                                ],
                                gives: 'boolean',
                                text: 'Move a part away from where the file has it, by so many cells, and turn it to the left about its pivot by `turn`, in radians. It stays like that until the next `move`; `move(part, 0, 0, 0)` puts it back. What it stops and where its shadow falls move along. A part that stands in many places moves in all of them. Returns false if none has the name.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'show',
                        ways: [
                            {
                                args: ['part: string', 'on?: boolean'],
                                gives: 'boolean',
                                text: 'Show a part, or hide it with false: then it is not drawn, throws no shadow and stops nothing. Returns false if none has the name.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'get',
                        ways: [
                            {
                                args: ['x: number', 'y: number', 'z: number', 'part?: string'],
                                gives: 'number',
                                text: 'The block at a point: its number in `blocks` of the file, from 1 on, or 0 for none. Without `part` it is looked for in all parts that show, in the order of the file.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'set',
                        ways: [
                            {
                                args: [
                                    'x: number',
                                    'y: number',
                                    'z: number',
                                    'block: number',
                                    'part?: string',
                                ],
                                gives: 'boolean',
                                text: 'Put a block in the cell at a point, or 0 for none. It changes the part that has a block there, or else the first that reaches there, in all places it stands at. In place of half-size cubes it puts the whole block. Returns false if no part does, or there is no such block. It lasts until the cart is loaded again.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'tile',
                        ways: [
                            {
                                args: [
                                    'x: number',
                                    'y: number',
                                    'z: number',
                                    'side: number',
                                    'part?: string',
                                ],
                                gives: 'number',
                                text: 'The tile on a side of the block at a point, or 0. `side` is one such as `scene.TOP`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setTile',
                        ways: [
                            {
                                args: [
                                    'x: number',
                                    'y: number',
                                    'z: number',
                                    'side: number',
                                    'tile: number',
                                    'part?: string',
                                ],
                                gives: 'boolean',
                                text: 'Change the tile on one side of the block at a point, or take it away with 0. Returns false if there is no block.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'flag',
                        ways: [
                            {
                                args: [
                                    'x: number',
                                    'y: number',
                                    'z: number',
                                    'side: number',
                                    'f: number',
                                    'part?: string',
                                ],
                                gives: 'boolean',
                                text: 'Whether the tile on a side of the block at a point has a flag, 0 to 15.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'hits',
                        ways: [
                            {
                                args: [
                                    'x: number',
                                    'y: number',
                                    'z: number',
                                    'w?: number',
                                    'h?: number',
                                    'd?: number',
                                    'f?: number',
                                ],
                                gives: 'boolean',
                                text: "Whether a box touches a block or a loose face that has a flag on one of its tiles. `x, y, z` is the middle of the box's foot, and `w`, `h` and `d` are its width, height and depth, in cells. What only stands against it does not touch it. `f` is 0 unless given.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'walk',
                        ways: [
                            {
                                args: [
                                    'x: number',
                                    'y: number',
                                    'z: number',
                                    'w: number',
                                    'h: number',
                                    'dx: number',
                                    'dy: number',
                                    'dz: number',
                                    'step?: number',
                                    'f?: number',
                                ],
                                gives: 'DithrSceneWalk',
                                text: "Move a player or a monster through the scene, and return where it comes to. It is a box: `x, y, z` is the middle of its foot, `w` its width and depth, and `h` its height. It goes by `dx, dy, dz` until something with flag `f`, 0 unless given, is in the way: it slides along walls, and while it stands it goes up and down slopes, and steps of up to `step` cells, 0.5 unless given. It falls by `dy`, so give it a little to fall even on the ground. Set the player's place to what is returned. It goes up to 64 cells in one call.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'ray',
                        ways: [
                            {
                                args: [
                                    'x: number',
                                    'y: number',
                                    'z: number',
                                    'dx: number',
                                    'dy: number',
                                    'dz: number',
                                    'far?: number',
                                    'f?: number',
                                ],
                                gives: 'DithrSceneHit | undefined',
                                text: 'The first face that a line from a point in the direction `dx, dy, dz` meets, or undefined. `far` is how long the line is, in cells. With `f`, only tiles that have this flag stop it.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'pick',
                        ways: [
                            {
                                args: ['sx: number', 'sy: number'],
                                gives: 'DithrSceneHit | undefined',
                                text: 'The face that is drawn at a pixel of the screen, as the camera is now, or undefined: for a click or a tap. Pictures of objects and sprites are not looked at.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'project',
                        ways: [
                            {
                                args: ['x: number', 'y: number', 'z: number'],
                                gives: '{ x: number; y: number; scale: number } | undefined',
                                text: 'Where a point of the scene is on the screen, in pixels, and how many pixels a cell is there. Undefined if it is behind the camera. It can be past the edge of the screen, or hidden.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'objects',
                        ways: [
                            {
                                args: ['name?: string'],
                                gives: 'DithrSceneObject[]',
                                text: 'Every object of the scene, or only those with a name.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'object',
                        ways: [
                            {
                                args: ['name: string'],
                                gives: 'DithrSceneObject | undefined',
                                text: 'The first object with a name, or undefined.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'objectsWith',
                        ways: [
                            {
                                args: ['prop: string', 'value?: string'],
                                gives: 'DithrSceneObject[]',
                                text: 'The objects of a type, or with a property named `prop`. With `value`, only those whose property is that.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setObject',
                        ways: [
                            {
                                args: [
                                    'which: string | number',
                                    'fields: Partial<DithrSceneObject>',
                                ],
                                gives: 'boolean',
                                text: 'Change some fields of an object, by its name, the first that has it, or by its `id`. Those left out stay as they are, and new `props` take the place of all the old ones. A lamp that moves lights what it passes. It lasts until the cart is loaded again. Returns false, with nothing changed, if there is no such object or a number is out of range.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'RIGHT',
                        ways: [],
                        text: 'The sides of a block, as they are in the scene: `RIGHT` is `+x`, `TOP` `+y`, `FRONT` `+z`.',
                    },
                    { name: 'LEFT', ways: [], text: '' },
                    { name: 'TOP', ways: [], text: '' },
                    { name: 'BOTTOM', ways: [], text: '' },
                    { name: 'FRONT', ways: [], text: '' },
                    { name: 'BACK', ways: [], text: '' },
                ],
            },
        ],
    },
    key: {
        text: 'The keyboard. Each function takes one of the keys below, such as `key.LEFT`.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'btn',
                        ways: [
                            {
                                args: ['keycode: number'],
                                gives: 'boolean',
                                text: 'Whether a key is held down.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'btnp',
                        ways: [
                            {
                                args: ['keycode: number'],
                                gives: 'boolean',
                                text: 'Whether a key was just pressed: true in one frame for a press.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'btnr',
                        ways: [
                            {
                                args: ['keycode: number'],
                                gives: 'boolean',
                                text: 'Whether a key was just pressed, or repeats while it is held: after 350 ms, then every 40 ms. For menus and typing.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'name',
                        ways: [
                            {
                                args: ['keycode: number'],
                                gives: 'string',
                                text: 'The name of a key, to show to the player.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Key constants',
                entries: [
                    { name: 'UP', ways: [], text: '' },
                    { name: 'DOWN', ways: [], text: '' },
                    { name: 'LEFT', ways: [], text: '' },
                    { name: 'RIGHT', ways: [], text: '' },
                    { name: 'Z', ways: [], text: '' },
                    { name: 'X', ways: [], text: '' },
                    { name: 'C', ways: [], text: '' },
                    { name: 'V', ways: [], text: '' },
                    { name: 'SPACE', ways: [], text: '' },
                    { name: 'ENTER', ways: [], text: '' },
                    { name: 'ESCAPE', ways: [], text: '' },
                    { name: 'LSHIFT', ways: [], text: '' },
                    { name: 'RSHIFT', ways: [], text: '' },
                    { name: 'A', ways: [], text: '' },
                    { name: 'B', ways: [], text: '' },
                    { name: 'D', ways: [], text: '' },
                    { name: 'E', ways: [], text: '' },
                    { name: 'F', ways: [], text: '' },
                    { name: 'G', ways: [], text: '' },
                    { name: 'H', ways: [], text: '' },
                    { name: 'I', ways: [], text: '' },
                    { name: 'J', ways: [], text: '' },
                    { name: 'K', ways: [], text: '' },
                    { name: 'L', ways: [], text: '' },
                    { name: 'M', ways: [], text: '' },
                    { name: 'N', ways: [], text: '' },
                    { name: 'O', ways: [], text: '' },
                    { name: 'P', ways: [], text: '' },
                    { name: 'Q', ways: [], text: '' },
                    { name: 'R', ways: [], text: '' },
                    { name: 'S', ways: [], text: '' },
                    { name: 'T', ways: [], text: '' },
                    { name: 'U', ways: [], text: '' },
                    { name: 'W', ways: [], text: '' },
                    { name: 'Y', ways: [], text: '' },
                    { name: 'NUM0', ways: [], text: '' },
                    { name: 'NUM1', ways: [], text: '' },
                    { name: 'NUM2', ways: [], text: '' },
                    { name: 'NUM3', ways: [], text: '' },
                    { name: 'NUM4', ways: [], text: '' },
                    { name: 'NUM5', ways: [], text: '' },
                    { name: 'NUM6', ways: [], text: '' },
                    { name: 'NUM7', ways: [], text: '' },
                    { name: 'NUM8', ways: [], text: '' },
                    { name: 'NUM9', ways: [], text: '' },
                    { name: 'F1', ways: [], text: '' },
                    { name: 'F2', ways: [], text: '' },
                    { name: 'F3', ways: [], text: '' },
                    { name: 'F4', ways: [], text: '' },
                    { name: 'F5', ways: [], text: '' },
                    { name: 'F6', ways: [], text: '' },
                    { name: 'F7', ways: [], text: '' },
                    { name: 'F8', ways: [], text: '' },
                    { name: 'F9', ways: [], text: '' },
                    { name: 'F10', ways: [], text: '' },
                    { name: 'F11', ways: [], text: '' },
                    { name: 'F12', ways: [], text: '' },
                    { name: 'BACKSPACE', ways: [], text: '' },
                    { name: 'DELETE', ways: [], text: '' },
                    { name: 'TAB', ways: [], text: '' },
                    { name: 'HOME', ways: [], text: '' },
                    { name: 'END', ways: [], text: '' },
                    { name: 'PAGEUP', ways: [], text: '' },
                    { name: 'PAGEDOWN', ways: [], text: '' },
                    { name: 'LCTRL', ways: [], text: '' },
                    { name: 'RCTRL', ways: [], text: '' },
                    { name: 'LALT', ways: [], text: '' },
                    { name: 'RALT', ways: [], text: '' },
                    { name: 'LGUI', ways: [], text: '' },
                    { name: 'RGUI', ways: [], text: '' },
                    { name: 'LBRACKET', ways: [], text: '' },
                    { name: 'RBRACKET', ways: [], text: '' },
                    { name: 'MINUS', ways: [], text: '' },
                    { name: 'EQUALS', ways: [], text: '' },
                    { name: 'GRAVE', ways: [], text: '' },
                    { name: 'SLASH', ways: [], text: '' },
                    { name: 'BACKSLASH', ways: [], text: '' },
                    { name: 'SEMICOLON', ways: [], text: '' },
                    { name: 'APOSTROPHE', ways: [], text: '' },
                    { name: 'COMMA', ways: [], text: '' },
                    { name: 'PERIOD', ways: [], text: '' },
                ],
            },
        ],
    },
    mouse: {
        text: "The mouse. Its place is in pixels of the game's screen.",
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'x',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'Where the pointer is, from the left of the screen.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'y',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'Where the pointer is, from the top of the screen.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dx',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How far the pointer moved to the right since the last frame, in whole pixels. While the mouse is locked, how far the mouse itself moved, with fractions.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dy',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How far the pointer moved down since the last frame, in whole pixels. While the mouse is locked, how far the mouse itself moved, with fractions.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'wheel',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How far the wheel turned in this frame: above 0 away from you, below 0 toward you.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'btn',
                        ways: [
                            {
                                args: ['button?: number'],
                                gives: 'boolean',
                                text: 'Whether a button is held down, `mouse.LEFT` unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'btnp',
                        ways: [
                            {
                                args: ['button?: number'],
                                gives: 'boolean',
                                text: 'Whether a button was just pressed, `mouse.LEFT` unless given: true in one frame for a press.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'show',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: "Show the system's pointer over the game.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'hide',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: "Hide the system's pointer over the game, to draw one of your own.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'locked',
                        ways: [
                            {
                                args: [],
                                gives: 'boolean',
                                text: 'Whether the game has the mouse locked: `mouse.setLocked` asks for it.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setLocked',
                        ways: [
                            {
                                args: ['on: boolean'],
                                gives: 'void',
                                text: 'Ask for the mouse to be locked to the game, to look round with it, or let go of it. While it is locked the pointer is hidden and stays where it is, and `mouse.dx` and `mouse.dy` never stop at an edge. Esc ends the lock, and so does another window: ask again, best on a click.',
                            },
                        ],
                        text: '',
                    },
                    { name: 'LEFT', ways: [], text: 'The left button.' },
                    { name: 'MIDDLE', ways: [], text: 'The middle button, or the wheel pressed.' },
                    { name: 'RIGHT', ways: [], text: 'The right button.' },
                ],
            },
        ],
    },
    touch: {
        text: 'Fingers on a touch screen, up to 10 at once. `index` is which of them, 0 unless given. A finger keeps its index until it lifts.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'count',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How many fingers touch the screen.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'active',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'boolean',
                                text: 'Whether a finger touches the screen.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'pressed',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'boolean',
                                text: 'Whether a finger has just touched the screen: true in one frame.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'released',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'boolean',
                                text: 'Whether a finger has just lifted: true in one frame.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'x',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'number',
                                text: 'Where a finger is, in pixels from the left of the screen.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'y',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'number',
                                text: 'Where a finger is, in pixels from the top of the screen.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dx',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'number',
                                text: 'How far a finger moved to the right since the last frame, in pixels.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dy',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'number',
                                text: 'How far a finger moved down since the last frame, in pixels.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'pressure',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'number',
                                text: 'How hard a finger presses, 0 to 1. Not every screen can tell.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'MAX_FINGERS',
                        ways: [],
                        text: 'How many fingers are followed at once: 10.',
                    },
                ],
            },
        ],
    },
    pad: {
        text: 'Gamepads, up to 4. `index` is which of them, 0 unless given.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'btn',
                        ways: [
                            {
                                args: ['button?: number', 'index?: number'],
                                gives: 'boolean',
                                text: 'Whether a button is held down, such as `pad.A`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'btnp',
                        ways: [
                            {
                                args: ['button?: number', 'index?: number'],
                                gives: 'boolean',
                                text: 'Whether a button was just pressed, such as `pad.A`: true in one frame for a press.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'axis',
                        ways: [
                            {
                                args: ['axis?: number', 'index?: number'],
                                gives: 'number',
                                text: 'How far a stick or a trigger is moved, such as `pad.LX`: -1 to 1, 0 at rest. Below 0 is left or up.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'connected',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'boolean',
                                text: 'Whether there is a gamepad at this index.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'count',
                        ways: [{ args: [], gives: 'number', text: 'How many gamepads there are.' }],
                        text: '',
                    },
                    {
                        name: 'name',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'string',
                                text: 'The name of the gamepad, as the system gives it.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'deadzone',
                        ways: [
                            {
                                args: ['index?: number'],
                                gives: 'number',
                                text: 'How far a stick moves before it counts, 0.15 at the start.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setDeadzone',
                        ways: [
                            {
                                args: ['value: number', 'index?: number'],
                                gives: 'void',
                                text: 'Set how far a stick moves before it counts, 0 to 1.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'rumble',
                        ways: [
                            {
                                args: [
                                    'lo?: number',
                                    'hi?: number',
                                    'seconds?: number',
                                    'index?: number',
                                ],
                                gives: 'void',
                                text: 'Shake the gamepad. `lo` and `hi` are how strong its slow and its fast motor turn, 0 to 1, and 1 unless given. `seconds` is 0.2 unless given. With more than 60 it only warns, as those are likely milliseconds.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Button constants',
                entries: [
                    { name: 'UP', ways: [], text: '' },
                    { name: 'DOWN', ways: [], text: '' },
                    { name: 'LEFT', ways: [], text: '' },
                    { name: 'RIGHT', ways: [], text: '' },
                    { name: 'A', ways: [], text: '' },
                    { name: 'B', ways: [], text: '' },
                    { name: 'X', ways: [], text: '' },
                    { name: 'Y', ways: [], text: '' },
                    { name: 'L1', ways: [], text: '' },
                    { name: 'R1', ways: [], text: '' },
                    { name: 'L2', ways: [], text: '' },
                    { name: 'R2', ways: [], text: '' },
                    { name: 'START', ways: [], text: '' },
                    { name: 'SELECT', ways: [], text: '' },
                ],
            },
            {
                title: 'Axis constants',
                entries: [
                    { name: 'LX', ways: [], text: 'The left stick, from left (-1) to right (1).' },
                    { name: 'LY', ways: [], text: 'The left stick, from up (-1) to down (1).' },
                    { name: 'RX', ways: [], text: 'The right stick, from left (-1) to right (1).' },
                    { name: 'RY', ways: [], text: 'The right stick, from up (-1) to down (1).' },
                    { name: 'TL', ways: [], text: 'The left trigger, 0 to 1.' },
                    { name: 'TR', ways: [], text: 'The right trigger, 0 to 1.' },
                ],
            },
        ],
    },
    input: {
        text: 'Actions with a name, such as `"jump"`, so that one check is for the keyboard, the gamepad and the rest. Set which keys do what in the `input` part of cart.json, or here with `input.map`.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'btn',
                        ways: [
                            {
                                args: ['action: string'],
                                gives: 'boolean',
                                text: 'Whether an action is held: any of the keys and buttons it is set to.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'btnp',
                        ways: [
                            {
                                args: ['action: string'],
                                gives: 'boolean',
                                text: 'Whether an action was just pressed: true in one frame for a press.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'axis',
                        ways: [
                            {
                                args: ['action: string'],
                                gives: 'number',
                                text: 'How far the stick or the trigger that an action is set to is moved, -1 to 1. 0 for an action with keys and buttons alone.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'map',
                        ways: [
                            {
                                args: ['action: string', 'bindings: DithrInputBinding[]'],
                                gives: 'void',
                                text: 'Set the keys and the buttons of an action, in place of those it had. Up to 8.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'get',
                        ways: [
                            {
                                args: ['action: string'],
                                gives: 'DithrInputBinding[]',
                                text: 'The keys and the buttons an action is set to, in cart.json or with `input.map`, as `input.map` takes them. Empty for an action that has none. The list is a copy: to change them, use `input.map`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'name',
                        ways: [
                            {
                                args: ['binding?: DithrInputBinding'],
                                gives: 'string',
                                text: 'The name of a key or a button, to show to the player: `"Z"`, `"PAD A"`, `"LEFT STICK"`. `"NONE"` for no binding, as `input.get("jump")[0]` is for an action that has none, and for a key or a button there is not.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'clear',
                        ways: [
                            {
                                args: ['action?: string'],
                                gives: 'void',
                                text: 'Take the keys and the buttons from an action, or from every action with no argument.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'KEY',
                        ways: [],
                        text: 'The type of a binding to a key: its `code` is one such as `key.Z`.',
                    },
                    {
                        name: 'PAD_BTN',
                        ways: [],
                        text: "The type of a binding to a gamepad's button: its `code` is one such as `pad.A`.",
                    },
                    {
                        name: 'PAD_AXIS',
                        ways: [],
                        text: 'The type of a binding to a stick or a trigger: its `code` is one such as `pad.LX`.',
                    },
                    {
                        name: 'MOUSE_BTN',
                        ways: [],
                        text: 'The type of a binding to a mouse button: its `code` is one such as `mouse.LEFT`.',
                    },
                    {
                        name: 'TOUCH',
                        ways: [],
                        text: "The type of a binding to a finger on the screen: its `code` is the finger's index.",
                    },
                ],
            },
        ],
    },
    evt: {
        text: 'Messages between the parts of your game. The engine sends some too, such as `"sys:resize"`.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'on',
                        ways: [
                            {
                                args: ['name: string', 'callback: (payload?: any) => void'],
                                gives: 'number',
                                text: 'Call a function each time an event with this name is sent. Returns a number for `off`, or -1 when there is no room: there are 128 at once.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'once',
                        ways: [
                            {
                                args: ['name: string', 'callback: (payload?: any) => void'],
                                gives: 'number',
                                text: 'Call a function the next time an event with this name is sent, and not again. Returns what `on` does.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'off',
                        ways: [
                            {
                                args: ['handle: number'],
                                gives: 'void',
                                text: 'Stop the calls that `on` or `once` set up, given the number it returned.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'emit',
                        ways: [
                            {
                                args: ['name: string', 'payload?: any'],
                                gives: 'void',
                                text: 'Send an event, with anything as its `payload`. The functions are called at the start of the next frame, not at once. An event sent from one of those functions comes in the same frame.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    sfx: {
        text: 'The sounds made on the SFX tab.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'play',
                        ways: [
                            {
                                args: ['sound?: number | string', 'channel?: number'],
                                gives: 'number',
                                text: "Play a synth sound effect on `channel` (0-3): the one with the number `sound` (0-255), or the one the editor's SFX tab gives that name. The default channel, -1, picks one the music is not using, a silent one if it can. On a channel the music is using, the next pattern or `mus.stop()` cuts it off. Returns the channel used, or -1 if nothing was played. A name no sound has plays nothing, with a warning in the log.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'stop',
                        ways: [
                            {
                                args: ['channel?: number'],
                                gives: 'void',
                                text: 'Stop `channel`; -1 (default) stops every channel the music is not using.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'playing',
                        ways: [
                            {
                                args: ['channel?: number'],
                                gives: 'boolean',
                                text: 'Whether `channel` is playing; -1 (default) checks the channels the music is not using.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'volume',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How loud the sounds are, 0 to 1: everything but the music, also what `synth` plays.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setVolume',
                        ways: [
                            {
                                args: ['vol: number'],
                                gives: 'void',
                                text: 'Set how loud the sounds are, 0 to 1. `sys.setVolume` is for the music too.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    mus: {
        text: 'The music made on the MUSIC tab: patterns that play one after the other.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'play',
                        ways: [
                            {
                                args: ['pattern?: number | string'],
                                gives: 'boolean',
                                text: "Play the cart's music from a pattern on, following each pattern's loop and stop flags: the one with the number `pattern` (0-255), or the one the editor's Music tab gives that name. Any music already playing stops first. Returns false if the pattern has no sound effects or there is no audio, or, with a warning in the log, if no pattern has the name.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'stop',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: 'Stop the music, and the channels it was using.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'playing',
                        ways: [{ args: [], gives: 'boolean', text: 'Whether music is playing.' }],
                        text: '',
                    },
                    {
                        name: 'current',
                        ways: [{ args: [], gives: 'number', text: 'The pattern playing, or -1.' }],
                        text: '',
                    },
                    {
                        name: 'set',
                        ways: [
                            {
                                args: ['n: number', 'pattern: Partial<DithrMusPattern>'],
                                gives: 'boolean',
                                text: 'Set pattern `n` (0-255). Channels left out are silent, and `flags` defaults to 0. A pattern playing is heard with the change when it next starts. Returns false, changing nothing, for a bad index, an SFX number other than -1 to 255, or a flag other than 0 to 3.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'get',
                        ways: [
                            {
                                args: ['n: number'],
                                gives: 'DithrMusPattern | undefined',
                                text: 'Pattern `n` (0-255), or undefined for a bad index.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'mute',
                        ways: [
                            {
                                args: ['channel: number', 'muted?: boolean'],
                                gives: 'void',
                                text: 'Silence one of the four channels of the music, or with `muted` false, restore it. A muted channel plays on silently, so it is back in time when restored. The setting lasts until changed. Sound effects on a channel the music is not using are not muted.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'volume',
                        ways: [
                            { args: [], gives: 'number', text: 'How loud the music is, 0 to 1.' },
                        ],
                        text: '',
                    },
                    {
                        name: 'setVolume',
                        ways: [
                            {
                                args: ['vol: number'],
                                gives: 'void',
                                text: 'Set how loud the music is, 0 to 1. At 0 it plays on silently. `sys.setVolume` is for the sounds too.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    math: {
        text: 'Maths for games. `Math` is there too.',
        groups: [
            {
                title: 'Random number generation',
                entries: [
                    {
                        name: 'rnd',
                        ways: [
                            {
                                args: ['max?: number'],
                                gives: 'number',
                                text: 'A random number from 0 up to `max`, which it never is. `max` is 1 unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'rndInt',
                        ways: [
                            {
                                args: ['max?: number'],
                                gives: 'number',
                                text: 'A random whole number from 0 to `max` - 1: `rndInt(6)` is 0 to 5.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'rndRange',
                        ways: [
                            {
                                args: ['lo?: number', 'hi?: number'],
                                gives: 'number',
                                text: 'A random number from `lo` up to `hi`, which it never is. 0 and 1 unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'seed',
                        ways: [
                            {
                                args: ['s?: number'],
                                gives: 'void',
                                text: 'Start the random numbers from a place of your choice: the same seed gives the same numbers again.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Basic maths',
                entries: [
                    {
                        name: 'flr',
                        ways: [
                            {
                                args: ['x: number'],
                                gives: 'number',
                                text: 'The whole number at or below `x`: `flr(-1.5)` is -2.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'ceil',
                        ways: [
                            {
                                args: ['x: number'],
                                gives: 'number',
                                text: 'The whole number at or above `x`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'round',
                        ways: [
                            {
                                args: ['x: number'],
                                gives: 'number',
                                text: 'The nearest whole number. Halves go away from 0.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'trunc',
                        ways: [
                            {
                                args: ['x: number'],
                                gives: 'number',
                                text: '`x` without what is after its point: `trunc(-1.5)` is -1.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'abs',
                        ways: [
                            {
                                args: ['x: number'],
                                gives: 'number',
                                text: '`x` without its minus sign.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sign',
                        ways: [
                            {
                                args: ['x: number'],
                                gives: 'number',
                                text: '-1 below 0, 1 above it, and 0 for 0.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sqrt',
                        ways: [{ args: ['x: number'], gives: 'number', text: 'The square root.' }],
                        text: '',
                    },
                    {
                        name: 'pow',
                        ways: [
                            {
                                args: ['base: number', 'exp: number'],
                                gives: 'number',
                                text: '`base` to the power of `exp`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'min',
                        ways: [
                            {
                                args: ['a: number', 'b: number'],
                                gives: 'number',
                                text: 'The smaller of two numbers.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'max',
                        ways: [
                            {
                                args: ['a: number', 'b: number'],
                                gives: 'number',
                                text: 'The larger of two numbers.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'mid',
                        ways: [
                            {
                                args: ['a: number', 'b: number', 'c: number'],
                                gives: 'number',
                                text: 'The middle one of three numbers.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Trigonometry',
                entries: [
                    {
                        name: 'sin',
                        ways: [
                            {
                                args: ['angle: number'],
                                gives: 'number',
                                text: 'The sine of an angle in radians: how far down the screen the angle points, -1 to 1. With y down the screen, `cos` and `sin` go round clockwise as the angle grows.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'cos',
                        ways: [
                            {
                                args: ['angle: number'],
                                gives: 'number',
                                text: 'The cosine of an angle in radians: how far right the angle points, -1 to 1.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'tan',
                        ways: [
                            {
                                args: ['angle: number'],
                                gives: 'number',
                                text: 'The tangent of an angle in radians.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'asin',
                        ways: [
                            {
                                args: ['x: number'],
                                gives: 'number',
                                text: 'The angle that has this sine, in radians.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'acos',
                        ways: [
                            {
                                args: ['x: number'],
                                gives: 'number',
                                text: 'The angle that has this cosine, in radians.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'atan',
                        ways: [
                            {
                                args: ['x: number'],
                                gives: 'number',
                                text: 'The angle that has this tangent, in radians.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'atan2',
                        ways: [
                            {
                                args: ['dy: number', 'dx: number'],
                                gives: 'number',
                                text: 'The direction of `dx, dy` in radians, -`math.PI` to `math.PI`, which `cos`, `sin` and `gfx.sprRot` take. `dy` comes first. `math.angle` gives it from two points.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Interpolation',
                entries: [
                    {
                        name: 'lerp',
                        ways: [
                            {
                                args: ['a: number', 'b: number', 't: number'],
                                gives: 'number',
                                text: 'The number between `a` and `b` at `t`: `a` at 0, `b` at 1, and halfway at 0.5.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'unlerp',
                        ways: [
                            {
                                args: ['a: number', 'b: number', 'v: number'],
                                gives: 'number',
                                text: 'Where `v` is between `a` and `b`: 0 at `a`, and 1 at `b`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'remap',
                        ways: [
                            {
                                args: [
                                    'v: number',
                                    'a: number',
                                    'b: number',
                                    'c: number',
                                    'd: number',
                                ],
                                gives: 'number',
                                text: 'Take `v` from the range `a` to `b` to the same place in the range `c` to `d`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'clamp',
                        ways: [
                            {
                                args: ['val: number', 'lo: number', 'hi: number'],
                                gives: 'number',
                                text: '`val`, or the nearest of `lo` and `hi` when it is not between them.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'smoothstep',
                        ways: [
                            {
                                args: ['a: number', 'b: number', 't: number'],
                                gives: 'number',
                                text: '0 when `t` is below `a`, 1 when it is above `b`, and a smooth curve between them.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'pingpong',
                        ways: [
                            {
                                args: ['t: number', 'len: number'],
                                gives: 'number',
                                text: 'Go from 0 to `len` and back, over and over, as `t` grows.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Distance and angle',
                entries: [
                    {
                        name: 'dist',
                        ways: [
                            {
                                args: ['x1: number', 'y1: number', 'x2: number', 'y2: number'],
                                gives: 'number',
                                text: 'How far one point is from another.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'angle',
                        ways: [
                            {
                                args: ['x1: number', 'y1: number', 'x2: number', 'y2: number'],
                                gives: 'number',
                                text: 'The direction from one point to another, in radians, which `cos`, `sin` and `gfx.sprRot` take.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Perlin noise',
                entries: [
                    {
                        name: 'noise2d',
                        ways: [
                            {
                                args: ['x: number', 'y: number'],
                                gives: 'number',
                                text: 'Smooth random hills: places near each other have values near each other, about -1 to 1. The same place always has the same value. At whole numbers it is 0, so use steps such as 0.1.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'noise3d',
                        ways: [
                            {
                                args: ['x: number', 'y: number', 'z: number'],
                                gives: 'number',
                                text: 'As `noise2d`, with a third number: let it grow with time, and the hills move.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Constants',
                entries: [
                    { name: 'PI', ways: [], text: 'Half a turn in radians, 3.14159.' },
                    { name: 'TAU', ways: [], text: 'A whole turn in radians, 6.28319.' },
                    {
                        name: 'HUGE',
                        ways: [],
                        text: 'A very large number, 1e308, to start a search for the smallest from.',
                    },
                ],
            },
        ],
    },
    cart: {
        text: 'What the game keeps for the next time it is played, and what cart.json says of it.',
        groups: [
            {
                title: 'Key-value persistence',
                entries: [
                    {
                        name: 'save',
                        ways: [
                            {
                                args: ['key: string', 'value: string'],
                                gives: 'boolean',
                                text: 'Keep a text under a name, for the next time the game is played. A text has room for 4095 bytes, and there are 64 names. Gives false, keeping what was there, for a longer text or a 65th name; the console says so once.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'load',
                        ways: [
                            {
                                args: ['key: string'],
                                gives: 'string | undefined',
                                text: 'The text kept under a name, or undefined.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'has',
                        ways: [
                            {
                                args: ['key: string'],
                                gives: 'boolean',
                                text: 'Whether something is kept under a name.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'delete',
                        ways: [
                            {
                                args: ['key: string'],
                                gives: 'void',
                                text: 'Forget the text kept under a name.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Numeric data slots',
                entries: [
                    {
                        name: 'dset',
                        ways: [
                            {
                                args: ['slot: number', 'value: number'],
                                gives: 'void',
                                text: 'Keep a number in one of 64 slots, 0 to 63, for the next time the game is played: a high score.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'dget',
                        ways: [
                            {
                                args: ['slot: number'],
                                gives: 'number',
                                text: 'The number kept in a slot, 0 to 63. 0 for one that was never set.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Metadata',
                entries: [
                    {
                        name: 'title',
                        ways: [
                            {
                                args: [],
                                gives: 'string',
                                text: "The game's title, from cart.json.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'author',
                        ways: [
                            {
                                args: [],
                                gives: 'string',
                                text: "The game's author, from cart.json.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'version',
                        ways: [
                            {
                                args: [],
                                gives: 'string',
                                text: "The game's version, from cart.json.",
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Asset management',
                entries: [
                    {
                        name: 'reloadAssets',
                        ways: [
                            {
                                args: [],
                                gives: 'boolean',
                                text: 'Read the sprites, the maps and the sounds from their files again, which stops the music and the sounds that play. The log says what could not be read; it returns true all the same.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    sys: {
        text: 'The time, the window, the log, files and the rest of the system.',
        groups: [
            {
                title: 'Timing',
                entries: [
                    {
                        name: 'time',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How long the game has run, in seconds.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'delta',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How long the last frame took, in seconds: the `dt` of `_update`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'frame',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How many frames the game has run.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'fps',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How many frames there are in a second now.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'targetFps',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How many frames a second the game is meant to have.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setTargetFps',
                        ways: [
                            {
                                args: ['fps: number'],
                                gives: 'void',
                                text: 'Set how many frames a second the game is meant to have, 1 to 240. cart.json sets it at the start, with `timing.fps`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'fixedDelta',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How long a step of `_fixedUpdate` is, in seconds.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'targetUps',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How many steps of `_fixedUpdate` there are in a second.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setTargetUps',
                        ways: [
                            {
                                args: ['ups: number'],
                                gives: 'void',
                                text: 'Set how many steps of `_fixedUpdate` there are in a second, 15 to 240. cart.json sets it at the start, with `timing.ups`.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Audio',
                entries: [
                    {
                        name: 'volume',
                        ways: [
                            { args: [], gives: 'number', text: 'How loud everything is, 0 to 1.' },
                        ],
                        text: '',
                    },
                    {
                        name: 'setVolume',
                        ways: [
                            {
                                args: ['vol: number'],
                                gives: 'void',
                                text: 'Set how loud everything is, 0 to 1. `sfx.setVolume` and `mus.setVolume` are for the sounds and the music alone.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Display',
                entries: [
                    {
                        name: 'width',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'Framebuffer width; with display.scaleMode "expand" it follows the window (sys:resize).',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'height',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'Framebuffer height; with display.scaleMode "expand" it follows the window (sys:resize).',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'windowSize',
                        ways: [
                            {
                                args: [],
                                gives: '{ width: number; height: number }',
                                text: "The size of the window, which the player may have changed. The size of the game's screen is `width` and `height`.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setWindowSize',
                        ways: [
                            {
                                args: ['width: number', 'height: number'],
                                gives: 'boolean',
                                text: 'Change the size of the window. Returns false if it could not, as on the web.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Identity',
                entries: [
                    {
                        name: 'version',
                        ways: [{ args: [], gives: 'string', text: 'The version of dithr.' }],
                        text: '',
                    },
                    {
                        name: 'platform',
                        ways: [
                            {
                                args: [],
                                gives: 'string',
                                text: 'What the game runs on: `"windows"`, `"macos"`, `"linux"`, `"web"` or `"unknown"`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'locales',
                        ways: [
                            {
                                args: [],
                                gives: 'string[]',
                                text: 'The languages the player\'s system or browser is set to, the preferred one first, as in `["fr-CA", "en-US"]`. Compare the part before the first `-` with the languages the game has. The list is empty when the system does not say. Call it when the game starts, not in every frame: it asks the system each time.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Logging',
                entries: [
                    {
                        name: 'log',
                        ways: [
                            {
                                args: ['msg: string'],
                                gives: 'void',
                                text: 'Write a line in the log, which the editor shows in its CONSOLE.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'warn',
                        ways: [
                            {
                                args: ['msg: string'],
                                gives: 'void',
                                text: 'Write a warning in the log.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'error',
                        ways: [
                            {
                                args: ['msg: string'],
                                gives: 'void',
                                text: 'Write an error in the log. The game goes on.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Lifecycle',
                entries: [
                    {
                        name: 'quit',
                        ways: [{ args: [], gives: 'void', text: 'End the game.' }],
                        text: '',
                    },
                    {
                        name: 'restart',
                        ways: [
                            { args: [], gives: 'void', text: 'Start the game from the beginning.' },
                        ],
                        text: '',
                    },
                    {
                        name: 'fullscreen',
                        ways: [
                            {
                                args: [],
                                gives: 'boolean',
                                text: 'Whether the game has the whole screen.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setFullscreen',
                        ways: [
                            {
                                args: ['enabled: boolean'],
                                gives: 'void',
                                text: 'Give the game the whole screen, or put it back in its window. On the web it does nothing.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'vsync',
                        ways: [
                            {
                                args: [],
                                gives: 'boolean',
                                text: "Whether the window waits for the display's refresh before showing a frame. Starts from `display.vsync` in cart.json. Always true on the web.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setVsync',
                        ways: [
                            {
                                args: ['enabled: boolean'],
                                gives: 'void',
                                text: "Ask for the window to wait for the display's refresh, or not.",
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Text Input',
                entries: [
                    {
                        name: 'textInput',
                        ways: [
                            {
                                args: ['enabled?: boolean'],
                                gives: 'void',
                                text: 'Take typed text, or stop: true unless given. While it is on, each text typed is sent as the event `"text:input"`, and `ui.textField` works.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'clipboardGet',
                        ways: [
                            {
                                args: [],
                                gives: 'string',
                                text: 'The system clipboard in the frame the player presses V with Ctrl or Cmd held. At any other time, and always on the web, the text this cart last set.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'clipboardSet',
                        ways: [
                            {
                                args: ['text: string'],
                                gives: 'void',
                                text: 'Write to the system clipboard. In a browser it works only from a press of a key, a button or a finger, on a page served by HTTPS or from `localhost`. A page that shows the game in a frame from another site has to allow it with `allow="clipboard-write"`.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'File I/O',
                entries: [
                    {
                        name: 'readFile',
                        ways: [
                            {
                                args: ['path: string'],
                                gives: 'string | undefined',
                                text: "The text of a file in the cart's folder, or undefined if there is none. Throws a RangeError for a path outside the cart.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'writeFile',
                        ways: [
                            {
                                args: ['path: string', 'content: string'],
                                gives: 'boolean',
                                text: "Write a text file in the cart's folder. Returns false if it could not, as in a cart that is one file. Throws a RangeError for a path outside the cart, and for a file that a game may not change, such as cart.json and what is in `src`. For what the player should find again, use `cart.save`.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'deleteFile',
                        ways: [
                            {
                                args: ['path: string'],
                                gives: 'boolean',
                                text: "Delete a file in the cart's folder. Returns false if it could not. Throws a RangeError for the paths that `writeFile` does.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'listFiles',
                        ways: [
                            {
                                args: ['dir?: string'],
                                gives: 'string[]',
                                text: 'Everything in a folder of the cart, the top one unless given: its files, its folders and what is in those, as `"src"` and `"src/main.ts"`. Throws a RangeError for a path outside the cart.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'listDirs',
                        ways: [
                            {
                                args: ['dir?: string'],
                                gives: 'string[]',
                                text: 'The names of the folders in a folder of the cart, the top one unless given. Throws a RangeError for a path outside the cart.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Configuration',
                entries: [
                    {
                        name: 'config',
                        ways: [
                            {
                                args: ['path?: string'],
                                gives: 'unknown',
                                text: 'A setting of cart.json, by its path there such as `"display.width"`, or all of them with no argument. It knows `display.width`, `display.height`, `display.windowWidth`, `display.windowHeight`, `timing.fps`, `sprites.tileW`, `sprites.tileH` and `audio.enabled`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'limit',
                        ways: [
                            {
                                args: [
                                    'key: "fbWidth" | "fbHeight" | "paletteSize" | "maxSprites" | "maxMaps" | "maxMapSize" | "maxMapLayers" | "maxMapObjects" | "maxScenes" | "maxFonts" | "maxFontSize" | "maxFontLetters" | "maxChannels" | "maxDrawCmds" | "maxTweens" | "maxParticles" | "maxSaveKeys" | "maxSaveValue" | "jsHeapMB" | "jsStackKB"',
                                ],
                                gives: 'number',
                                text: 'One of dithr\'s limits, such as `"maxSprites"`, `"maxMaps"`, `"maxMapSize"`, `"maxMapLayers"`, `"maxMapObjects"`, `"maxScenes"`, `"maxFonts"`, `"paletteSize"`, or one that `usage` counts: `"maxDrawCmds"`, `"maxTweens"`, `"maxParticles"`, `"maxSaveKeys"` or `"maxSaveValue"`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'usage',
                        ways: [
                            {
                                args: [
                                    'key: "maxDrawCmds" | "maxTweens" | "maxParticles" | "maxSaveKeys" | "maxSaveValue" | "jsHeapMB"',
                                ],
                                gives: 'DithrUsage',
                                text: 'How much of a limit the game uses while it runs, and the most it has: `"maxDrawCmds"` (sprites in one `dlBegin` to `dlEnd` list), `"maxTweens"` (running at once), `"maxParticles"` (alive at once), `"maxSaveKeys"` (names `cart.save` keeps), `"maxSaveValue"` (bytes of the longest value it keeps) or `"jsHeapMB"` (the memory the game\'s code holds, in MiB, of cart.json\'s `runtime.memoryLimitMB`: measured on the call, so not for every frame).',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Profiling',
                entries: [
                    {
                        name: 'perf',
                        ways: [
                            {
                                args: [],
                                gives: 'DithrPerfResult',
                                text: 'How long the last frame took, part by part, and the times of your own from `perfBegin`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'perfBegin',
                        ways: [
                            {
                                args: ['label: string'],
                                gives: 'void',
                                text: 'Start to time a part of your code under a name. There are 16 in a frame.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'perfEnd',
                        ways: [
                            {
                                args: ['label: string'],
                                gives: 'number | undefined',
                                text: 'Stop the time that `perfBegin` started. Returns the milliseconds, or undefined if there was none.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'HUD',
                entries: [
                    {
                        name: 'drawFps',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: "Draw an FPS counter and graph in the top-right corner. It is drawn over the frame in the editor's colors, whatever the cart's palette and camera.",
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    col: {
        text: 'Whether two shapes overlap. Each gives true or false.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'rect',
                        ways: [
                            {
                                args: [
                                    'x1: number',
                                    'y1: number',
                                    'w1: number',
                                    'h1: number',
                                    'x2: number',
                                    'y2: number',
                                    'w2: number',
                                    'h2: number',
                                ],
                                gives: 'boolean',
                                text: 'Whether two rectangles overlap, each with its top-left corner, its width and its height. Two that only touch, side by side, do not, and that goes for circles too.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'circ',
                        ways: [
                            {
                                args: [
                                    'x1: number',
                                    'y1: number',
                                    'r1: number',
                                    'x2: number',
                                    'y2: number',
                                    'r2: number',
                                ],
                                gives: 'boolean',
                                text: 'Whether two circles overlap, each with its center and its radius.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'pointRect',
                        ways: [
                            {
                                args: [
                                    'px: number',
                                    'py: number',
                                    'rx: number',
                                    'ry: number',
                                    'rw: number',
                                    'rh: number',
                                ],
                                gives: 'boolean',
                                text: 'Whether the point px, py is in a rectangle. Its left and top edges are in it, its right and bottom ones are not: they are in the next one.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'pointCirc',
                        ways: [
                            {
                                args: [
                                    'px: number',
                                    'py: number',
                                    'cx: number',
                                    'cy: number',
                                    'r: number',
                                ],
                                gives: 'boolean',
                                text: 'Whether the point px, py is in a circle with its center at cx, cy.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'circRect',
                        ways: [
                            {
                                args: [
                                    'cx: number',
                                    'cy: number',
                                    'cr: number',
                                    'rx: number',
                                    'ry: number',
                                    'rw: number',
                                    'rh: number',
                                ],
                                gives: 'boolean',
                                text: 'Whether a circle and a rectangle overlap. The circle comes first.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    ui: {
        text: 'For menus and what is shown over the game. A rect is `{ x, y, w, h }`, and these make rects, split them, and tell what the mouse does to them.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'rect',
                        ways: [
                            {
                                args: ['x: number', 'y: number', 'w: number', 'h: number'],
                                gives: 'DithrRect',
                                text: 'Make a rect from its place and its size.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'inset',
                        ways: [
                            {
                                args: ['rect: DithrRect', 'n: number'],
                                gives: 'DithrRect',
                                text: 'The rect with `n` pixels taken off each side.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'anchor',
                        ways: [
                            {
                                args: ['ax: number', 'ay: number', 'w: number', 'h: number'],
                                gives: 'DithrRect',
                                text: 'A rect of a size, placed on the screen: 0, 0 is the top left, 0.5, 0.5 the middle, and 1, 1 the bottom right.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'hsplit',
                        ways: [
                            {
                                args: ['rect: DithrRect', 't?: number', 'gap?: number'],
                                gives: '[DithrRect, DithrRect]',
                                text: "Split a rect into a left and a right part. `t` is the left one's share, 0.5 unless given, and `gap` the pixels between them.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'vsplit',
                        ways: [
                            {
                                args: ['rect: DithrRect', 't?: number', 'gap?: number'],
                                gives: '[DithrRect, DithrRect]',
                                text: "Split a rect into a top and a bottom part. `t` is the top one's share, 0.5 unless given, and `gap` the pixels between them.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'hstack',
                        ways: [
                            {
                                args: ['rect: DithrRect', 'n: number', 'gap?: number'],
                                gives: 'DithrRect[]',
                                text: 'Split a rect into `n` columns of the same width, up to 64, with `gap` pixels between them.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'vstack',
                        ways: [
                            {
                                args: ['rect: DithrRect', 'n: number', 'gap?: number'],
                                gives: 'DithrRect[]',
                                text: 'Split a rect into `n` rows of the same height, up to 64, with `gap` pixels between them.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'place',
                        ways: [
                            {
                                args: [
                                    'parent: DithrRect',
                                    'ax: number',
                                    'ay: number',
                                    'w: number',
                                    'h: number',
                                ],
                                gives: 'DithrRect',
                                text: 'A rect of a size, placed in another as `anchor` places one on the screen.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'groupPush',
                        ways: [
                            {
                                args: ['rect: DithrRect', 'clip?: boolean'],
                                gives: 'boolean',
                                text: 'Push a group rect onto the stack. Returns true on success.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'groupPop',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: 'Pop the innermost group (safe to call on empty stack).',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'groupRect',
                        ways: [
                            {
                                args: [],
                                gives: 'DithrRect',
                                text: 'Return the current group rect, or {x:0,y:0,w:0,h:0} if no group is active.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'fit',
                        ways: [
                            {
                                args: ['child: DithrRect'],
                                gives: 'DithrRect',
                                text: 'Clamp child to the intersection with the current group rect.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'panel',
                        ways: [
                            {
                                args: [
                                    'rect: DithrRect',
                                    'sx: number',
                                    'sy: number',
                                    'sw: number',
                                    'sh: number',
                                    'border: number',
                                ],
                                gives: 'void',
                                text: 'Draw a 9-slice panel from the sprite sheet, clamped to the active group bounds.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'withGroup',
                        ways: [
                            {
                                args: [
                                    'rect: DithrRect',
                                    'fn: () => void',
                                    'opts?: { clip?: boolean }',
                                ],
                                gives: 'void',
                                text: 'Push a group, call fn, then pop. opts.clip applies gfx.clip automatically.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'layout',
                        ways: [
                            {
                                args: ['rect: DithrRect', 'spec: DithrUiNode'],
                                gives: 'Record<string, DithrUiRect>',
                                text: 'Lay out a flexbox-style tree inside `rect`; the root node fills it. Returns the rect and content size of every node that has an `id`, keyed by that id. Throws on more than 256 nodes, more than 16 levels, a duplicate id or an unknown option value.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'press',
                        ways: [
                            {
                                args: ['id: string | number', 'rect: DithrRect', 'button?: number'],
                                gives: 'DithrUiPress',
                                text: 'Report what the mouse is doing to `rect` this frame. A press belongs to the rect it started on until the button comes up, so a drag keeps reporting `held` after the pointer leaves the rect. `id` names the rect from one frame to the next; `button` defaults to `mouse.LEFT`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'scroll',
                        ways: [
                            {
                                args: [
                                    'id: string | number',
                                    'view: DithrRect | DithrUiRect',
                                    'pos?: number',
                                    'opts?: DithrUiScrollOpts',
                                ],
                                gives: 'DithrUiScroll',
                                text: 'Move the scroll position `pos` of the area `view` with the mouse wheel and, if `opts.bar` is given, a draggable scrollbar, and keep it within the content. Returns the new position; store it and pass it back next frame. `view` is usually a `ui.layout` result, whose `contentW` or `contentH` gives the content size.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'cell',
                        ways: [
                            {
                                args: [
                                    'rect: DithrRect',
                                    'cellW: number',
                                    'opts?: DithrUiCellOpts',
                                ],
                                gives: 'DithrUiCell | null',
                                text: "Find the cell of a grid laid over `rect` that the pointer is over, or `null` when it is on none. Cells are `cellW` by `cellH` pixels (square when `cellH` is left out) and count from the rect's top-left corner. Keeps no state.",
                            },
                            {
                                args: [
                                    'rect: DithrRect',
                                    'cellW: number',
                                    'cellH: number | undefined',
                                    'opts?: DithrUiCellOpts',
                                ],
                                gives: 'DithrUiCell | null',
                                text: '',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'textField',
                        ways: [
                            {
                                args: ['text: string', 'opts?: DithrUiTextFieldOpts'],
                                gives: 'DithrUiTextField',
                                text: "Apply this frame's typing to a line of text: typed characters go in at the caret, and Left, Right, Home, End, Backspace and Delete work as usual. Keeps no state: store the returned `text` and `caret`, and call it only for the field that has the keyboard. Typing needs `sys.textInput(true)`.",
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    tween: {
        text: 'Numbers that go from one value to another over time. Call `tween.update()` once in each `_update`. There are 256 at once, and 16 sequences and parallels. One past that does not start: its id is -1, and it counts as done at once.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'start',
                        ways: [
                            {
                                args: [
                                    'from: number',
                                    'to: number',
                                    'dur: number',
                                    'ease?: string',
                                    'delay?: number',
                                ],
                                gives: 'DithrTweenHandle',
                                text: 'Go from one number to another in `dur` seconds. `ease` is the name of the curve, `"linear"` unless given, and `delay` the seconds before it starts. Read the number with `val`. `done` of what it returns is a Promise for its end.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'update',
                        ways: [
                            {
                                args: ['dt?: number'],
                                gives: 'void',
                                text: 'Move every tween on by `dt` seconds, `sys.delta()` unless given. Call it in each `_update`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'val',
                        ways: [
                            {
                                args: ['handle: DithrTweenHandle | number', 'defaultVal?: number'],
                                gives: 'number',
                                text: 'The number a tween is at now, or the step that a sequence is at. For a parallel, use `vals`. `defaultVal`, 0 unless given, is for a tween that is no more.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'vals',
                        ways: [
                            {
                                args: ['handle: DithrTweenHandle | number'],
                                gives: 'number[]',
                                text: 'The numbers that all the steps of a parallel or a sequence are at, in the order they were given: `const [x, y] = tween.vals(move)`. An empty list for one that is no more.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'done',
                        ways: [
                            {
                                args: ['handle: DithrTweenHandle | number'],
                                gives: 'boolean',
                                text: 'Whether a tween has reached its end, or was canceled. A sequence and a parallel have when all their steps have.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'cancel',
                        ways: [
                            {
                                args: ['handle: DithrTweenHandle | number'],
                                gives: 'void',
                                text: 'Stop a tween, a sequence or a parallel. Its Promise is rejected.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'cancelAll',
                        ways: [{ args: [], gives: 'void', text: 'Stop every tween.' }],
                        text: '',
                    },
                    {
                        name: 'ease',
                        ways: [
                            {
                                args: ['t: number', 'name: string'],
                                gives: 'number',
                                text: 'Put `t`, 0 to 1, on a curve by its name: `"linear"`, `"easeIn"`, `"easeOut"`, `"easeInOut"`, `"easeOutBack"`, `"easeOutElastic"` or `"easeOutBounce"`. `easeIn`, `easeOut` and `easeInOut` can have `Quad` or `Cubic` after them, as `"easeInCubic"`. Any other name is `"linear"`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'sequence',
                        ways: [
                            {
                                args: ['steps: DithrTweenStepConfig[]'],
                                gives: 'DithrTweenHandle',
                                text: 'Run up to 8 tweens one after the other. Read the number with `val`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'parallel',
                        ways: [
                            {
                                args: ['steps: DithrTweenStepConfig[]'],
                                gives: 'DithrTweenHandle',
                                text: 'Run up to 8 tweens at the same time. Read the numbers with `vals`.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    cam: {
        text: 'The camera: which place of your world is at the top left of the screen.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'set',
                        ways: [
                            {
                                args: ['x: number', 'y: number'],
                                gives: 'void',
                                text: 'Put the place x, y at the top left of the screen, as `gfx.camera` does. `follow` goes on from there.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'get',
                        ways: [
                            {
                                args: [],
                                gives: '{ x: number; y: number }',
                                text: 'Where the camera is.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'reset',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: 'Put the camera back at 0, 0, to draw what does not move with the world, such as a score. `follow` still goes on from where it was: to start it from 0, 0, use `set`. A frame without a `follow` draws the world from 0, 0 then: `follow(0, 0, 0)` puts the camera back where it was.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'follow',
                        ways: [
                            {
                                args: ['tx: number', 'ty: number', 'speed?: number'],
                                gives: 'void',
                                text: 'Move the camera a part of the way to tx, ty, from where the last `follow` or `set` put it. Call it in each `_update`. `speed` is that part, 0.1 unless given: 1 goes there at once.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    synth: {
        text: 'Make and change sounds from code. `idx` is the number of a sound on the SFX tab, 0 to 255, and `channel` one of the four that `sfx` and `mus` use too.',
        groups: [
            {
                title: 'Definitions',
                entries: [
                    {
                        name: 'set',
                        ways: [
                            {
                                args: [
                                    'idx: number',
                                    'notes: DithrSynthNote[]',
                                    'speed?: number',
                                    'loopStart?: number',
                                    'loopEnd?: number',
                                    'envAttack?: number',
                                    'envDecay?: number',
                                    'envSustain?: number',
                                    'envRelease?: number',
                                ],
                                gives: 'boolean',
                                text: 'Set a sound: up to 32 notes, and how long each is. `speed` is 1 to 32, 8 unless given, and a lower one is faster. `loopStart` and `loopEnd` are the first and the last note of its loop, and a `loopEnd` of 0 is none. The envelope is 0 to 255 for each of its four. Returns false if it could not.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'get',
                        ways: [
                            {
                                args: ['idx: number'],
                                gives: 'DithrSynthSfx | undefined',
                                text: 'A sound as it is set, or undefined for a number that is not 0 to 255. One that is not set has a speed of 0 and only silent notes.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'count',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'The number of the last sound that is set, and 1 more: how many places are used.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'setWave',
                        ways: [
                            {
                                args: ['idx: number', 'steps: readonly number[]'],
                                gives: 'boolean',
                                text: "Set one of the cart's own waves, 8 to 15, which notes then use as their `waveform`: one turn of the wave in 64 steps from -127 to 127.",
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'getWave',
                        ways: [
                            {
                                args: ['idx: number'],
                                gives: 'number[] | undefined',
                                text: "The 64 steps of one of the cart's own waves, 8 to 15.",
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Playback',
                entries: [
                    {
                        name: 'play',
                        ways: [
                            {
                                args: ['idx: number', 'channel?: number', 'sampleOffset?: number'],
                                gives: 'void',
                                text: 'Play a sound on a channel, 0 unless given. With a `sampleOffset` above 0, a sound that plays there already goes on instead of starting again. Use `sfx.play` unless you need that.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'playNote',
                        ways: [
                            {
                                args: [
                                    'pitch: number',
                                    'waveform: number',
                                    'volume?: number',
                                    'effect?: number',
                                    'speed?: number',
                                    'channel?: number',
                                    'envAttack?: number',
                                    'envDecay?: number',
                                    'envSustain?: number',
                                    'envRelease?: number',
                                ],
                                gives: 'void',
                                text: 'Play one note on a channel, 0 unless given. It cuts off the note before it on that channel, and no other. `pitch` is 0 to 96, with 49 the C of octave 4 and 0 silence, and `volume` 0 to 7, 5 unless given. `speed` is 8 unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'stop',
                        ways: [
                            {
                                args: ['channel?: number'],
                                gives: 'void',
                                text: 'Stop a channel, with the note that `playNote` plays on it, or all of them with no argument.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'playing',
                        ways: [
                            {
                                args: ['channel?: number'],
                                gives: 'boolean',
                                text: 'Whether a channel is playing, 0 unless given.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'noteIdx',
                        ways: [
                            {
                                args: ['channel?: number'],
                                gives: 'number',
                                text: 'Which note of its sound a channel is at, 0 to 31, or -1 when it is silent.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Rendering',
                entries: [
                    {
                        name: 'render',
                        ways: [
                            {
                                args: ['idx: number'],
                                gives: 'ArrayBuffer',
                                text: 'A sound as 16-bit numbers, 44100 a second: silence for one that is not set. One with a loop goes round for about a minute.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'exportWav',
                        ways: [
                            {
                                args: ['idx: number', 'path: string'],
                                gives: 'boolean',
                                text: "Write a sound as a WAV file in the cart's folder, as `render` gives it. Returns false if it could not, as in a cart that is one file.",
                            },
                        ],
                        text: '',
                    },
                ],
            },
            {
                title: 'Utilities',
                entries: [
                    {
                        name: 'noteName',
                        ways: [
                            {
                                args: ['pitch: number'],
                                gives: 'string',
                                text: 'The name of a pitch, such as `"C-4"`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'pitchFreq',
                        ways: [
                            {
                                args: ['pitch: number'],
                                gives: 'number',
                                text: 'The frequency of a pitch, 0 to 96, in Hz.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'waveNames',
                        ways: [
                            {
                                args: [],
                                gives: 'string[]',
                                text: 'The names of the 8 waves that dithr has.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'fxNames',
                        ways: [
                            {
                                args: [],
                                gives: 'string[]',
                                text: 'The names of the 8 effects a note can have.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    particles: {
        text: 'Many small things that fly and fade: sparks, dust, rain. Call `update` and `draw` once in each frame. There is room for 1024.',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: 'PIXEL',
                        ways: [],
                        text: 'Draw each particle as a pixel, or as a square when its `size` is over 1.',
                    },
                    { name: 'RECT', ways: [], text: 'Draw each particle as a filled square.' },
                    { name: 'CIRCLE', ways: [], text: 'Draw each particle as a filled circle.' },
                    {
                        name: 'emit',
                        ways: [
                            {
                                args: ['cfg: DithrParticleSpawn'],
                                gives: 'number',
                                text: 'Spawn one or more particles; returns the count actually emitted.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'update',
                        ways: [
                            {
                                args: ['dt?: number'],
                                gives: 'void',
                                text: 'Advance simulation; defaults to `sys.delta()` when omitted.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'draw',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: 'Render every active particle via gfx primitives.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: 'clear',
                        ways: [{ args: [], gives: 'void', text: 'Remove every particle.' }],
                        text: '',
                    },
                    {
                        name: 'count',
                        ways: [
                            {
                                args: [],
                                gives: 'number',
                                text: 'How many particles there are now.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
    '': {
        text: '',
        groups: [
            {
                title: '',
                entries: [
                    {
                        name: '_init',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: 'Called when the game starts. Set things up here. While you work on the game it is called again each time new code takes the place of the old, after `_restore`.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: '_update',
                        ways: [
                            {
                                args: ['dt: number'],
                                gives: 'void',
                                text: 'Called in every frame, before `_draw`. Move things here: `dt` is the seconds since the last frame.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: '_draw',
                        ways: [
                            {
                                args: [],
                                gives: 'void',
                                text: 'Called in every frame, after `_update`. Draw here.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: '_fixedUpdate',
                        ways: [
                            {
                                args: ['dt: number'],
                                gives: 'void',
                                text: 'Called a set number of times a second, `timing.ups` in cart.json, however many frames there are. `dt` is always the same. For physics.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: '_save',
                        ways: [
                            {
                                args: [],
                                gives: 'unknown',
                                text: 'Called before new code takes the place of the old, while you work on the game. What it returns is given to `_restore`, as JSON: numbers, texts, lists and plain objects.',
                            },
                        ],
                        text: '',
                    },
                    {
                        name: '_restore',
                        ways: [
                            {
                                args: ['state: unknown'],
                                gives: 'void',
                                text: 'Called once the new code is there, with what `_save` returned, so that the game goes on where it was. `_init` is called after it: do not let that set the same things again.',
                            },
                        ],
                        text: '',
                    },
                ],
            },
        ],
    },
};

/** The objects that functions take and return. */
export const API_TYPES: Record<string, ApiType> = {
    DithrRect: {
        text: '',
        fields: [
            { field: 'x: number', text: '' },
            { field: 'y: number', text: '' },
            { field: 'w: number', text: '' },
            { field: 'h: number', text: '' },
        ],
    },
    DithrLight: {
        text: 'Something that gives light, for `gfx.relight`.',
        fields: [
            { field: 'x: number', text: 'Its middle.' },
            { field: 'y: number', text: '' },
            { field: 'r: number', text: 'How far it reaches, in pixels.' },
            {
                field: 'ry?: number',
                text: 'How far it reaches up and down, if not as far as to the side.',
            },
        ],
    },
    DithrMapObject: {
        text: '',
        fields: [
            { field: 'name: string', text: 'The name it has on the MAP tab.' },
            { field: 'type: string', text: 'What sort of thing it is, as you named it.' },
            { field: 'x: number', text: 'Its left edge in pixels.' },
            { field: 'y: number', text: 'Its top edge in pixels.' },
            { field: 'w: number', text: '' },
            { field: 'h: number', text: '' },
            { field: 'gid: number', text: 'The tile it is drawn with, or 0 for none.' },
            { field: 'props: Record<string, unknown>', text: 'What else is set on it, by name.' },
        ],
    },
    DithrSceneObject: {
        text: 'An object of a 3D scene: a point with a name, and maybe a picture or a light.',
        fields: [
            {
                field: 'id: number',
                text: 'Which one it is, for `scene.setObject`: its place in the file, from 0 on.',
            },
            { field: 'name: string', text: '' },
            { field: 'type: string', text: 'What sort of thing it is, as you named it.' },
            { field: 'x: number', text: 'Where it is, in cells.' },
            { field: 'y: number', text: '' },
            { field: 'z: number', text: '' },
            {
                field: 'tile: number',
                text: "The tile of its picture, or 0 for none. It is one more than the sprite's number.",
            },
            { field: 'w: number', text: 'The size of the picture, in tiles.' },
            { field: 'h: number', text: '' },
            {
                field: 'light: number',
                text: 'The light it gives, 0 for none, and the tint of that.',
            },
            { field: 'tint: number', text: '' },
            { field: 'reach: number', text: 'How far its light shines, in cells.' },
            { field: 'lightY: number', text: 'How far above its point the light is.' },
            { field: 'props: Record<string, unknown>', text: 'What else is set on it, by name.' },
        ],
    },
    DithrSceneWalk: {
        text: 'Where a walk in a 3D scene came to.',
        fields: [
            { field: 'x: number', text: "The middle of the box's foot, in cells." },
            { field: 'y: number', text: '' },
            { field: 'z: number', text: '' },
            { field: 'ground: boolean', text: 'It stands on something.' },
            { field: 'wall: boolean', text: 'Something was in its way to the side.' },
            { field: 'roof: boolean', text: 'Something was in its way up.' },
        ],
    },
    DithrSceneHit: {
        text: 'What a line meets in a 3D scene.',
        fields: [
            { field: 'x: number', text: 'Where, in cells.' },
            { field: 'y: number', text: '' },
            { field: 'z: number', text: '' },
            { field: 'dist: number', text: 'How far from the start of the line that is.' },
            {
                field: 'nx: number',
                text: 'What the face is turned to: 1 long, so `ny` is 1 on a floor.',
            },
            { field: 'ny: number', text: '' },
            { field: 'nz: number', text: '' },
            {
                field: 'cx: number',
                text: 'The middle of the block, to use with `scene.get` and `scene.set`. Of a loose face, the point.',
            },
            { field: 'cy: number', text: '' },
            { field: 'cz: number', text: '' },
            {
                field: 'side: number',
                text: 'The side of the block, such as `scene.TOP`, or -1 for a loose face.',
            },
            { field: 'tile: number', text: 'The tile on it: one more than its sprite.' },
            { field: 'part: string', text: 'The name of the part it belongs to.' },
        ],
    },
    DithrMapLayer: {
        text: '',
        fields: [
            { field: 'name: string', text: '' },
            { field: 'type: string', text: '' },
            { field: 'data?: number[]', text: '' },
            { field: 'width?: number', text: '' },
            { field: 'height?: number', text: '' },
            { field: 'objects?: DithrMapObject[]', text: '' },
        ],
    },
    DithrMapData: {
        text: '',
        fields: [
            { field: 'name: string', text: '' },
            { field: 'width: number', text: '' },
            { field: 'height: number', text: '' },
            {
                field: 'tileW: number',
                text: "The size of a tile in pixels, which is the cart's: `sprites.tileW` and `sprites.tileH`.",
            },
            { field: 'tileH: number', text: '' },
            {
                field: 'roomW?: number',
                text: "The size of a room in tiles, given in the editor's MAP SETTINGS; absent for a map with no rooms.",
            },
            { field: 'roomH?: number', text: '' },
            { field: 'layers: DithrMapLayer[]', text: '' },
        ],
    },
    DithrSynthNote: {
        text: '',
        fields: [
            {
                field: 'pitch: number',
                text: '1 to 96, where 1 is C-0 and 49 is C-4, or 0 for silence.',
            },
            {
                field: 'waveform: number',
                text: "0-7 are the built-in waves, and 8-15 the cart's own.",
            },
            { field: 'volume: number', text: '0 to 7.' },
            { field: 'effect: number', text: '0 to 7, in the order of `synth.fxNames()`.' },
        ],
    },
    DithrSynthSfx: {
        text: '',
        fields: [
            { field: 'notes: DithrSynthNote[]', text: '' },
            {
                field: 'speed: number',
                text: 'Ticks per note, 1-32 (a larger value given to `synth.set` is clamped to 32).',
            },
            {
                field: 'loopStart: number',
                text: "The loop's first note. Those before it play once.",
            },
            {
                field: 'loopEnd: number',
                text: "The loop's last note, after which none is heard; 0 is no loop.",
            },
            {
                field: 'envAttack: number',
                text: 'The envelope: how loud each note is from its start to its end. The times are 0-255 for a part of the note, and the sustain is 0-255 for a part of its volume. With the three times 0 there is none.',
            },
            { field: 'envDecay: number', text: '' },
            { field: 'envSustain: number', text: '' },
            { field: 'envRelease: number', text: '' },
        ],
    },
    DithrTweenHandle: {
        text: '',
        fields: [
            {
                field: 'id: number',
                text: 'Its number, which `tween.val` takes in place of the handle. -1 for one that did not start.',
            },
            {
                field: 'done: Promise<void>',
                text: 'A Promise for its end, rejected when it is canceled.',
            },
        ],
    },
    DithrUsage: {
        text: 'How much of a limit the game uses, from `sys.usage`.',
        fields: [
            {
                field: 'now: number',
                text: 'What it uses now: at the end of the last frame, or the last draw list.',
            },
            {
                field: 'most: number',
                text: 'The most since the game started, or since its code was last reloaded. Past `limit` when something was refused or dropped: what was asked for.',
            },
            { field: 'limit: number', text: 'The most there can be.' },
        ],
    },
    DithrPerfResult: {
        text: '',
        fields: [
            {
                field: 'cpu: number',
                text: 'How long the last frame was beside the time there is for one: 1 when the game keeps up, 2 when it takes twice as long. It counts the wait for the screen: for how busy the game is, add up the milliseconds.',
            },
            { field: 'fixedUpdateMs: number', text: 'The milliseconds in `_fixedUpdate`.' },
            { field: 'updateMs: number', text: 'The milliseconds in `_update`.' },
            { field: 'drawMs: number', text: 'The milliseconds in `_draw`.' },
            { field: 'fps: number', text: 'The frames in a second.' },
            { field: 'frame: number', text: 'How many frames the game has run.' },
            {
                field: 'markers: Record<string, number>',
                text: 'The milliseconds of each part timed with `perfBegin`, by its name.',
            },
        ],
    },
    DithrInputBinding: {
        text: '',
        fields: [
            {
                field: 'type: number',
                text: 'What it is: `input.KEY`, `input.PAD_BTN` and the others.',
            },
            { field: 'code: number', text: 'Which one: `key.Z`, `pad.A` and so on.' },
            {
                field: 'threshold?: number',
                text: 'How far a stick or a trigger moves before the action is pressed, 0 to 1. 0.5 unless given.',
            },
        ],
    },
    DithrMusPattern: {
        text: 'One music pattern: the sound effect each of the four channels plays, and what happens when the pattern ends.',
        fields: [
            {
                field: 'sfx: number[]',
                text: 'The SFX (0-255) for each channel, or -1 for a silent one. Up to four.',
            },
            {
                field: 'flags: number',
                text: 'After the pattern: 0 goes on to the next, 1 does too and marks a loop start, 2 jumps back to the nearest loop start above (or pattern 0), 3 stops.',
            },
        ],
    },
    DithrUiRect: {
        text: "A rect returned by `ui.layout`, with the size the node's content needs. `contentW - w` and `contentH - h` are how far the content overflows the node, which is how far a scroll area can scroll.",
        fields: [
            { field: 'x: number', text: '' },
            { field: 'y: number', text: '' },
            { field: 'w: number', text: '' },
            { field: 'h: number', text: '' },
            {
                field: 'contentW: number',
                text: 'Width of the children or text plus padding; at least `w`.',
            },
            {
                field: 'contentH: number',
                text: 'Height of the children or text plus padding; at least `h`.',
            },
        ],
    },
    DithrUiNode: {
        text: 'One node of a `ui.layout` tree.',
        fields: [
            {
                field: 'id?: string | number',
                text: "Key under which this node's rect is returned. Must be unique in the tree.",
            },
            {
                field: 'dir?: "row" | "col" | "row-reverse" | "col-reverse"',
                text: 'Direction the children are laid out in. Default `"row"`.',
            },
            {
                field: 'w?: number | `${number}%`',
                text: 'Width including padding. Omit to size to the content.',
            },
            {
                field: 'h?: number | `${number}%`',
                text: 'Height including padding. Omit to size to the content.',
            },
            {
                field: 'basis?: number | `${number}%`',
                text: "Size along the parent's `dir` before growing or shrinking, used instead of `w` or `h`. `basis: 0` with `grow: 1` gives equal shares.",
            },
            {
                field: 'grow?: number',
                text: "Share of the parent's free space this node takes. Default 0.",
            },
            {
                field: 'shrink?: number',
                text: "Share of the parent's overflow this node gives up. Default 1.",
            },
            { field: 'minW?: number | `${number}%`', text: '' },
            { field: 'maxW?: number | `${number}%`', text: '' },
            { field: 'minH?: number | `${number}%`', text: '' },
            { field: 'maxH?: number | `${number}%`', text: '' },
            {
                field: 'pad?: number | [number, number, number, number]',
                text: 'Inner padding: one number for all sides, or `[top, right, bottom, left]`.',
            },
            {
                field: 'gap?: number',
                text: 'Space between adjacent children, and between lines when wrapping.',
            },
            { field: 'rowGap?: number', text: 'Space between rows, instead of `gap`.' },
            { field: 'colGap?: number', text: 'Space between columns, instead of `gap`.' },
            {
                field: 'wrap?: boolean',
                text: "Children that do not fit along `dir` continue on a new line. On a `text` node, wraps the text to the node's width instead, as `gfx.printWrapped` does. Default `false`.",
            },
            {
                field: 'alignContent?: "stretch" | "start" | "center" | "end" | "between" | "around" | "evenly"',
                text: 'How the lines of a wrapping node are placed across `dir`. Default `"stretch"`.',
            },
            {
                field: 'scroll?: boolean',
                text: 'Children that do not fit keep their size and run past the end, where `contentW` and `contentH` of the result say how far. Default `false`.',
            },
            {
                field: 'aspect?: number',
                text: "Width divided by height to keep. One of `w` and `h` gives the other. With neither, a node with `basis` or `grow` takes its size across the parent's `dir` from its size along it; a stretched node does the reverse.",
            },
            {
                field: 'snap?: number | [number, number]',
                text: "Rounds the node's size inside its padding down to a whole number of cells: one cell size for both axes, or `[width, height]` with 0 for an axis to leave alone.",
            },
            {
                field: 'justify?: "start" | "center" | "end" | "between" | "around" | "evenly"',
                text: 'How children share free space along `dir`. Default `"start"`.',
            },
            {
                field: 'align?: "start" | "center" | "end" | "stretch"',
                text: 'How children are placed across `dir`. Default `"stretch"`.',
            },
            {
                field: 'alignSelf?: "start" | "center" | "end" | "stretch"',
                text: "Overrides the parent's `align` for this node.",
            },
            {
                field: 'position?: "relative" | "absolute"',
                text: '`"absolute"` takes the node out of the flow and places it against the parent\'s whole rect with the insets below. Default `"relative"`.',
            },
            {
                field: 'left?: number | `${number}%`',
                text: "Insets, which may be negative. On an absolute node they are distances from the parent's edges; on a relative node they shift it from where the layout put it. `left` wins over `right`, and `top` over `bottom`.",
            },
            { field: 'top?: number | `${number}%`', text: '' },
            { field: 'right?: number | `${number}%`', text: '' },
            { field: 'bottom?: number | `${number}%`', text: '' },
            {
                field: 'hidden?: boolean',
                text: 'Removes the node and its children from the layout. They are still returned, as zero-size rects.',
            },
            {
                field: 'text?: string',
                text: "Sizes a childless node to this string in the current font. With `wrap` the height is that of the text wrapped to the node's width.",
            },
            { field: 'children?: DithrUiNode[]', text: '' },
        ],
    },
    DithrUiPress: {
        text: 'What the mouse is doing to one rect this frame; see `ui.press`.',
        fields: [
            {
                field: 'hover: boolean',
                text: 'The pointer is over the rect and no other rect holds a button.',
            },
            { field: 'held: boolean', text: 'The button went down on the rect and is still down.' },
            { field: 'pressed: boolean', text: 'The button went down on the rect this frame.' },
            {
                field: 'released: boolean',
                text: 'The button came up this frame after a press on the rect.',
            },
            {
                field: 'clicked: boolean',
                text: 'Released while the pointer was still over the rect.',
            },
            {
                field: 'x: number',
                text: "Pointer position in whole pixels, counted from the rect's top-left corner. Reported outside the rect too, so it can be negative or past the rect's size.",
            },
            { field: 'y: number', text: '' },
            {
                field: 'dragX: number',
                text: 'How far the pointer has moved, in whole pixels, since the press began on the rect. Set while `held` and on the frame of `released`; 0 otherwise.',
            },
            { field: 'dragY: number', text: '' },
            {
                field: 'clicks: number',
                text: 'Presses in a row on the rect: 1 for a single press, 2 for a double click, 3 for a triple click. Set while `held` and on the frame of `released`; 0 otherwise.',
            },
        ],
    },
    DithrUiScrollOpts: {
        text: 'Options for `ui.scroll`. `size`, `content`, `step` and the position share one unit: pixels by default, or rows or cells if you give all of them.',
        fields: [
            {
                field: 'dir?: "row" | "col"',
                text: "`'col'` (default) scrolls up and down, `'row'` sideways.",
            },
            {
                field: 'size?: number',
                text: "How much shows at once. Default: the height of `view` (width for `'row'`).",
            },
            {
                field: 'content?: number',
                text: "Total amount of content. Default: `view.contentH` (`contentW` for `'row'`).",
            },
            {
                field: 'step?: number',
                text: 'Distance per wheel notch. Default: an eighth of `size`, at least 1.',
            },
            {
                field: 'bar?: DithrRect',
                text: 'Scrollbar track. Gives `thumb` in the result and makes it draggable.',
            },
            { field: 'minThumb?: number', text: 'Shortest the thumb gets, in pixels. Default 4.' },
        ],
    },
    DithrUiScroll: {
        text: 'Result of `ui.scroll`.',
        fields: [
            { field: 'pos: number', text: 'The new position, from 0 to `max`.' },
            { field: 'max: number', text: 'The furthest position; 0 when everything shows.' },
            {
                field: 'thumb: DithrRect | null',
                text: 'Where to draw the scrollbar thumb; `null` without `bar` or when everything shows.',
            },
            { field: 'dragging: boolean', text: 'The thumb is being dragged.' },
        ],
    },
    DithrUiCellOpts: {
        text: 'Options for `ui.cell`.',
        fields: [
            {
                field: 'firstCol?: number',
                text: 'Column showing at the left edge of the rect. Default 0.',
            },
            {
                field: 'firstRow?: number',
                text: 'Row showing at the top edge of the rect. Default 0.',
            },
            {
                field: 'cols?: number',
                text: 'Number of columns in the grid. Default: as many whole cells as fit across the rect.',
            },
            {
                field: 'count?: number',
                text: 'Number of cells; a cell at this index or later is not reported. Default: no limit.',
            },
            {
                field: 'x?: number',
                text: 'Point to test instead of the pointer. Default: the mouse position.',
            },
            { field: 'y?: number', text: '' },
        ],
    },
    DithrUiCell: {
        text: 'A grid cell found by `ui.cell`: its place in the grid and its rect on screen.',
        fields: [
            { field: 'x: number', text: '' },
            { field: 'y: number', text: '' },
            { field: 'w: number', text: '' },
            { field: 'h: number', text: '' },
            { field: 'col: number', text: '' },
            { field: 'row: number', text: '' },
            { field: 'index: number', text: '`row * columns + col`.' },
        ],
    },
    DithrUiTextFieldOpts: {
        text: 'Options for `ui.textField`.',
        fields: [
            {
                field: 'caret?: number',
                text: 'Where the caret is, as an index into the text. Default: the end of the text.',
            },
            {
                field: 'max?: number',
                text: 'Longest the text may get, as `text.length`. Default: no limit.',
            },
            {
                field: 'allow?: string',
                text: "The only characters that may be typed, such as `'0123456789'`. Default: any.",
            },
        ],
    },
    DithrUiTextField: {
        text: 'Result of `ui.textField`.',
        fields: [
            { field: 'text: string', text: "The text after this frame's typing." },
            { field: 'caret: number', text: 'Where the caret is now, as an index into `text`.' },
            { field: 'changed: boolean', text: 'The text itself changed (not only the caret).' },
            { field: 'submitted: boolean', text: 'Enter was pressed this frame.' },
            { field: 'cancelled: boolean', text: 'Escape was pressed this frame.' },
        ],
    },
    DithrTweenStepConfig: {
        text: '',
        fields: [
            { field: 'from: number', text: '' },
            { field: 'to: number', text: '' },
            { field: 'dur: number', text: 'In seconds.' },
            { field: 'ease?: string', text: 'The name of the curve, `"linear"` unless given.' },
        ],
    },
    DithrParticleSpawn: {
        text: '',
        fields: [
            { field: 'x?: number', text: 'Where it starts.' },
            { field: 'y?: number', text: '' },
            { field: 'vx?: number', text: 'How fast it moves, in pixels a second.' },
            { field: 'vy?: number', text: '' },
            {
                field: 'ax?: number',
                text: 'How fast that changes, in pixels a second, each second.',
            },
            { field: 'ay?: number', text: '' },
            {
                field: 'drag?: number',
                text: 'How fast it slows down: 0 not at all, and at 1 it loses about two thirds of its speed in a second.',
            },
            { field: 'life?: number', text: 'Lifetime in seconds (default 1).' },
            {
                field: 'color?: number',
                text: 'Palette index at birth (default: the current drawing color).',
            },
            {
                field: 'color1?: number',
                text: 'Optional palette index at death (interpolates from `color`).',
            },
            {
                field: 'size?: number',
                text: 'How big it is, in pixels (default 1): the side of a square, or the radius of a circle.',
            },
            { field: 'kind?: number', text: 'Render kind: particles.PIXEL | RECT | CIRCLE.' },
            {
                field: 'count?: number',
                text: 'Burst size; > 1 enables `spread`/`speedMin`/`speedMax`.',
            },
            {
                field: 'spread?: number',
                text: 'Cone half-angle (radians) around the (vx,vy) direction.',
            },
            {
                field: 'speedMin?: number',
                text: 'The least and the most speed in a burst, when the most is above the least.',
            },
            { field: 'speedMax?: number', text: '' },
        ],
    },
};
