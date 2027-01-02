// ─── The cards of the help tour ──────────────────────────────────────────────
//
// What the tour (help_tour.ts) says of each part of each tab, in the order it
// goes through them, and where the part is. A card says what the part is and
// how to read it, then the few keys that matter there: the list of them all is
// help.ts. What changes in a tab is to be changed here too.

import {
    TAB_CODE,
    TAB_FONT,
    TAB_MAP,
    TAB_MUSIC,
    TAB_SCENE,
    TAB_SFX,
    TAB_SPRITES,
} from './config.js';
import type { TourStep } from './editui/tour.js';
import { isShut } from './fold.js';
import type { Side } from './fold.js';
import { chosenFont } from './font_data.js';
import { fontShell } from './font_layout.js';
import { gameShell } from './game.js';
import { IS_MAC, MOD_NAME } from './helpers.js';
import { bodyRect, codeShell, panelRect, statusEnd } from './layout.js';
import { isObjectLayer } from './map_history.js';
import { mapShell } from './map_layout.js';
import { musShell } from './music_layout.js';
import { railUsed } from './rail.js';
import { sceneShown } from './scene_files.js';
import { sceneShell } from './scene_layout.js';
import { flatChosen } from './scene_flats.js';
import { objectChosen } from './scene_objects.js';
import { TOOL_FLAT, TOOL_OBJECT, TOOL_PART, TOOL_SELECT, TOOL_TILE } from './scene_blocks.js';
import { sfxBoard, sfxShell } from './sfx_layout.js';
import { spriteShell } from './sprite_layout.js';
import { st } from './state.js';

const MOD = MOD_NAME;

/** The first of two rects that has a size: a pane, or the strip it is when folded away. */
function either(pane: DithrRect, strip: DithrRect): DithrRect {
    return pane.w > 0 && pane.h > 0 ? pane : strip;
}

/** A card's text, which says so when its part is folded away to a strip. */
function foldable(text: string, isShut: boolean, arrow = 'the arrow'): string {
    return isShut ? `${text} It is folded away now: ${arrow} opens it.` : text;
}

/** The card of a pane in a column that folds: it is at the strip, and says so, while that is folded. */
function inColumn(tab: number, side: Side, strip: DithrRect, card: TourStep): TourStep {
    if (!isShut(tab, side)) return card;
    return { ...card, rect: strip, text: foldable(card.text, true) };
}

/** The panel, on the tabs whose work goes on in it. */
function panelCard(text: string, keys: TourStep['keys']): TourStep {
    // Shut, it is the end of the status bar, with its button and the counts
    return {
        title: 'THE PANEL',
        rect: either(panelRect(), statusEnd()),
        badge: st.panelOpen ? undefined : 'before',
        text,
        keys: [[`${MOD}+J`, 'open or close the panel'], ...keys],
    };
}

function codeCards(): TourStep[] {
    const { files, fileTabs, edit, api } = codeShell();
    return [
        {
            title: 'FILES AND SEARCH',
            rect: files,
            text: foldable(
                'FILES has every file of the project. A dot marks one with changes that are not saved. The three dots rename, move and delete. Under it, OUTLINE lists the functions and the types of the file shown: click one to go to it. SEARCH finds a word in every file, and can replace it. The sprites, the maps, the sounds and the music are edited on their own tabs.',
                isShut(TAB_CODE, 'left'),
            ),
            keys: [
                ['Click', 'open the file'],
                [`${MOD}+O`, 'go to FILES with the keys'],
                [`${MOD}+F`, 'search every file'],
                [IS_MAC ? 'Cmd+Alt+F' : `${MOD}+H`, 'search and replace'],
                [`${MOD}+B`, 'hide this column, or show it'],
            ],
        },
        {
            title: 'OPEN FILES',
            rect: fileTabs,
            text: 'The files you have open, with the one below it lit. A dot marks one that is not saved, and SAVE, at the end of the row, saves the one shown.',
            keys: [
                ['Ctrl+Tab', 'the next file'],
                ['Ctrl+Shift+Tab', 'the one before'],
                [`${MOD}+W`, 'close the file'],
                ['Middle click', 'close any of them'],
            ],
        },
        {
            title: 'CODE',
            rect: edit,
            text: "Your game's TypeScript. Saving builds the game, and one that is playing goes on with the new code. A dot after a part of the API, as in gfx., lists what it has, and as you type a call its arguments are shown. The small picture at the right is the whole file, from its start to its end. A wavy line is under what the last build or type check found wrong: rest the pointer on it, or on the mark at the line's number, to read what it is.",
            keys: [
                [`${MOD}+S`, 'save and build'],
                ['F5', 'save everything, and play'],
                ['Ctrl+Space', 'list the names that go on from this'],
                [`${MOD}+G`, 'go to a line by its number'],
                [`${MOD}+/`, 'comment the lines'],
                [`${MOD}+D`, 'copy the line below itself'],
                [`${MOD}+Shift+Up and Down`, 'move the line'],
            ],
        },
        panelCard(
            'One panel, the same on every tab. PROBLEMS lists what is wrong now: the errors of the last build and of the check of your types, what a map or the music has that is not seen or heard, the names in your code that no sound, pattern, map or font has, and a limit used to 90% or more, or that a map has gone past. A press on a row goes to its place. CONSOLE is the log: what the game printed and what the build did, the newest last. The funnel at the right chooses what a page lists. PERFORMANCE has the time each frame of the game takes, once START is pressed on it. LIMITS shows how much of each limit of the engine the project uses: yellow from 80%, red past it, and in PROBLEMS from 90% (a limit of one map only past it). USES lists where a sprite, a sound or a pattern is used: press USES beside it on its tab. Open or not, the bar under it counts the errors and the warnings.',
            [
                ['Drag its top', 'make it taller or shorter'],
                ['Click a place', 'go to it'],
                ['F8', 'the next problem'],
                ['Shift+F8', 'the one before'],
            ],
        ),
        {
            title: 'API HELP',
            rect: api,
            text: foldable(
                "dithr's own functions, explained. Put the caret on one in your code, or between its brackets, and this says what it does and what each argument is, with the one you are at lit. Under it are the functions that go with it, and every part of the API. The field at the top searches all of it.",
                isShut(TAB_CODE, 'right'),
            ),
            keys: [
                ['Click a name', 'read about it'],
                ['Up and Down', 'choose, in a search'],
                ['Enter', 'show the one chosen'],
            ],
        },
    ];
}

function fontCards(): TourStep[] {
    const shell = fontShell(chosenFont() !== null);
    const { fontsPane, fontPane, canvasPane, lettersPane, letterPane, tryPane, gamePane } = shell;
    const none = { x: 0, y: 0, w: 0, h: 0 };
    // With no font there is FONTS alone, and nothing folds
    const column = (side: Side, card: TourStep): TourStep =>
        canvasPane ? inColumn(TAB_FONT, side, shell[`${side}Shut`], card) : card;
    return [
        column('left', {
            title: 'FONTS',
            rect: fontsPane,
            text: "The fonts of the cart, each a file of its own. + NEW makes one, with no letters yet or as a copy of a font of dithr's own. The three dots rename, copy and delete the one chosen. A font has one size: make another for a title.",
            keys: [
                ['F2', 'name the font'],
                [`${MOD}+Up and Down`, 'the font before, and after'],
            ],
        }),
        column('left', {
            title: 'FONT',
            rect: fontPane ?? none,
            text: 'What goes for every letter. With VARIABLE an i is narrower than an m. With MONO they are all as wide, so that columns line up. Gap is the space after a letter. DRAWN gives the font bold letters of their own to draw, and SLANT an italic made from the regular ones.',
            keys: [],
        }),
        {
            title: 'TOOLS',
            rect: canvasPane ? railUsed() : none,
            badge: 'below',
            text: 'The tools are at the top. Under the line are filled shapes and a mirror each way. An orange mark says that one of these is on.',
            keys: [
                ['B E F', 'pen, eraser, fill'],
                ['R L O', 'rectangle, line, circle'],
                ['G', 'filled shapes'],
            ],
        },
        {
            title: 'CANVAS',
            rect: canvasPane ?? none,
            text: 'The letter, between the two beside it in the text of TRY IT. Drag the green edge to set its width. The lines show how tall capitals and small letters are and where they stand: drag one by its name. REGULAR, BOLD and ITALIC choose what is shown, here and in the panes around it.',
            keys: [
                ['Left button', 'draw'],
                ['Right button', 'erase'],
                ['Shift+arrows', 'move the letter'],
                ['[ and ]', 'narrower, and wider'],
                ['Tab', 'the next style'],
            ],
        },
        column('right', {
            title: 'LETTERS',
            rect: lettersPane ?? none,
            text: 'The 95 characters that every font has. + ADD… gives it others, such as é or Ж, in rows of their own under them. The gray ones are not drawn yet: a game shows a box with an X for them, or the capital of a small letter.',
            keys: [
                ['Arrows', 'the next letter, that way'],
                ['N', 'go to a letter by typing it'],
            ],
        }),
        column('right', {
            title: 'LETTER',
            rect: letterPane ?? none,
            text: 'What is done to the whole letter. FIT makes it as wide as what is drawn. COPY FROM starts it from another: an m from an n.',
            keys: [
                ['Shift+H', 'flip left to right'],
                ['Shift+V', 'flip top to bottom'],
                [`${MOD}+C, ${MOD}+V`, 'copy the letter, and paste it'],
                ['Delete', 'clear it'],
            ],
        }),
        {
            title: 'TRY IT',
            rect: tryPane ?? none,
            text: 'Text in the font, as a game draws it. Type your own in the field, and see it larger with 2X and 3X.',
            keys: [],
        },
        {
            title: 'IN YOUR GAME',
            rect: gamePane ?? none,
            text: 'The code that draws with the font. COPY THE CODE puts it on the clipboard, to paste on the CODE tab.',
            keys: [],
        },
    ];
}

function spriteCards(): TourStep[] {
    const { palPane, canvasPane, sheetPane, spritePane, animPane, previewPane } = spriteShell();
    const { leftShut, rightShut } = spriteShell();
    return [
        inColumn(TAB_SPRITES, 'left', leftShut, {
            title: 'PALETTE',
            rect: palPane,
            text: "The cart's colors. A left click puts a color on the left mouse button, L, and a right click puts it on the right one, R. Color 0 is see-through. EDIT changes a color and + NEW adds one. S, M and L are the size of the swatches.",
            keys: [
                ['0 to 9', 'colors 0 to 9, on L'],
                [', and .', 'the color before, and after'],
                ['X', 'swap L and R'],
            ],
        }),
        {
            title: 'TOOLS',
            rect: railUsed(),
            badge: 'below',
            text: 'The tools are at the top, from the pen to select. Under the line is how they draw: filled shapes, a pattern of dots, and a mirror each way. The last two are what the canvas shows: copies of the sprite round it, to see it as a tile, and the frame before it in the animation, seen through it. An orange mark says that one of these is on.',
            keys: [
                ['B E F', 'pen, eraser, fill'],
                ['R L O', 'rectangle, line, circle'],
                ['S', 'select'],
                ['G', 'filled shapes'],
                ['D', 'the next pattern'],
                ['Shift+X or Y', 'mirror'],
                ['T', 'the tiled view'],
                ['Shift+O', 'onion skin'],
            ],
        },
        {
            title: 'CANVAS',
            rect: canvasPane,
            text: 'The sprite, enlarged. The left button draws in L and the right button in R. R starts as color 0, which is see-through, so the right button erases.',
            keys: [
                ['Alt+click', 'pick up a color'],
                ['Wheel', 'zoom'],
                ['Middle drag', 'move the view'],
                ['Shift+arrows', 'nudge the picture'],
                ['Delete', 'clear the sprite'],
                ['Esc', 'give up a shape'],
            ],
        },
        inColumn(TAB_SPRITES, 'right', rightShut, {
            title: 'SHEET',
            rect: sheetPane,
            text: 'Every sprite of the cart. Click one to draw it. The three dots go to a sprite by its number, and export the sheet as a PNG. The Map tab shows the same sheet, to paint with.',
            keys: [
                ['Arrows', 'the next sprite, that way'],
                ['N', 'go to a sprite by its number'],
                [`${MOD}+wheel`, 'zoom'],
                ['Tab', 'the whole sheet'],
            ],
        }),
        inColumn(TAB_SPRITES, 'right', rightShut, {
            title: 'SPRITE',
            rect: spritePane,
            text: 'The sprite you draw: its number, its size in tiles, and its flags. A larger size puts up to 4x4 tiles on the canvas as one picture. A flag is a yes or a no that your game reads by its number, such as solid. A click sets it on every tile of the sprite; a striped one is on some of them. NAMES… names the 16 flags.',
            keys: [
                ['M', 'the next size'],
                ['Shift+H or V', 'flip'],
                ['Shift+R', 'rotate'],
            ],
        }),
        {
            title: 'ANIMATION',
            rect: animPane,
            text: foldable(
                'A run of sprites, played to see how they move. Click a frame to draw it. This is only for looking: the code of your game chooses its own frames. Stop it to set its frames.',
                st.animShut,
                'the arrow in PREVIEW',
            ),
            keys: [
                ['Space', 'play, and stop'],
                ['A', 'the frames start at this sprite'],
                ['Shift+A', 'the frames end at this sprite'],
                ['[ and ]', 'slower, and faster'],
            ],
        },
        {
            title: 'PREVIEW',
            rect: previewPane,
            text: foldable(
                'The animation as it plays. While it is stopped this is the sprite on the canvas, so you see each stroke small as you make it. The arrow folds both away.',
                st.animShut,
            ),
            keys: [['Space', 'play, and stop']],
        },
    ];
}

function mapCards(): TourStep[] {
    if (map.width() === 0) {
        return [
            {
                title: 'MAP',
                rect: bodyRect(),
                text: 'A map is a grid of tiles from your sheet, in layers, and what your levels are made of. This project has none. + NEW asks for its name and its size, and then the tab has the tools to draw it with.',
                keys: [],
            },
        ];
    }
    const shell = mapShell();
    const objects = isObjectLayer(st.mapLayer);
    const { mapsPane, layersPane, view, miniPane, sheetPane, tilePane, leftShut, rightShut } =
        shell;
    return [
        inColumn(TAB_MAP, 'left', leftShut, {
            title: 'MAPS',
            rect: mapsPane,
            text: 'The maps of the cart, each with its size in tiles. The flag marks the one your game starts on, and map.load goes to another by its name. SETTINGS has the name and the size of the map shown, and can start the game on it.',
            keys: [
                ['Click', 'open a map'],
                ['+ NEW', 'add a map'],
                [`${MOD}+Shift+R`, 'name and size'],
            ],
        }),
        inColumn(TAB_MAP, 'left', leftShut, {
            title: 'LAYERS',
            rect: layersPane,
            text: 'The layers of this map, the top one drawn last. A tile layer has tiles. An object layer has rectangles with a name that your game looks for, such as a door. The dot hides a layer here, not in the game.',
            keys: [
                ['[ and ]', 'the layer below, and above'],
                [`${MOD}+Up and Down`, 'the layer above, and below'],
                ['Drag', 'put a layer higher or lower'],
                ['F2', 'rename the layer'],
                [`${MOD}+Shift+O`, 'a new object layer'],
            ],
        }),
        {
            title: 'TOOLS',
            rect: railUsed(),
            badge: 'below',
            text: 'The tools are at the top: pen, eraser, fill, rectangle, select, and the one for objects. Under the line is what the view shows: the grid, the room guides, the other layers, the flags of the tiles, and the minimap, which hides while the whole map is in view. An orange mark says that one of these is on.',
            keys: [
                ['B E F', 'pen, eraser, fill'],
                ['R S', 'rectangle, select'],
                ['O', 'objects'],
                ['G', 'the grid'],
                ['Shift+G', 'the room guides'],
                ['H', 'the other layers'],
                ['Shift+F', 'the flags of the tiles'],
                ['M', 'the minimap'],
            ],
        },
        objects
            ? {
                  title: 'MAP VIEW',
                  rect: view,
                  text: 'The map, with the objects of this layer as rectangles. Drag on an empty place to draw one, and drag one to move it. Tiles are painted on a tile layer: choose one in LAYERS.',
                  keys: [
                      ['Click', 'choose an object'],
                      ['Arrows', 'move the view'],
                      ['Space+drag', 'move it too'],
                      ['- and =', 'zoom out, and in'],
                      ['0', 'fit the whole map'],
                      ['Home', 'the view as it opens'],
                  ],
              }
            : {
                  title: 'MAP VIEW',
                  rect: view,
                  text: 'The map you paint on. The left button paints the tile on L and the right button the one on R. R starts empty, so the right button erases. Green lines are room guides: where one screen of your game ends and the next begins.',
                  keys: [
                      ['Alt+click', 'pick up a tile'],
                      ['Alt+drag', 'pick up a stamp of tiles'],
                      ['Arrows', 'move the view'],
                      ['Space+drag', 'move it too'],
                      ['- and =', 'zoom out, and in'],
                      ['0', 'fit the whole map'],
                      ['Home', 'the view as it opens'],
                  ],
              },
        {
            title: 'MINIMAP',
            rect: miniPane,
            text: 'The whole map, small. The box on it is what the view shows. With room guides on, it has the rooms, and a click shows the one you click.',
            keys: [
                ['Click, or drag', 'go there'],
                ['M', 'hide it, or show it'],
            ],
        },
        inColumn(
            TAB_MAP,
            'right',
            rightShut,
            objects
                ? {
                      title: 'SHEET',
                      rect: sheetPane,
                      text: 'The sprites, the same as on the Sprites tab. They are to paint with on a tile layer: an object has no picture, only its rectangle.',
                      keys: [
                          [`${MOD}+wheel`, 'zoom'],
                          ['Tab', 'the whole sheet'],
                      ],
                  }
                : {
                      title: 'SHEET',
                      rect: sheetPane,
                      text: 'The sprites, the same as on the Sprites tab. The one you click is what the left button paints, and a right click puts one on the right button.',
                      keys: [
                          ['Click', 'choose a tile'],
                          ['Shift+drag', 'choose a stamp of several'],
                          [`${MOD}+wheel`, 'zoom'],
                          ['Tab', 'the whole sheet'],
                      ],
                  },
        ),
        inColumn(
            TAB_MAP,
            'right',
            rightShut,
            objects
                ? {
                      title: 'OBJECT',
                      rect: tilePane,
                      text: 'The object you chose on the map: its name, its type, its place and its size in pixels. Your game finds it by its name, with map.object. Under those are its properties, which are yours to name: a speed, where a door goes. The game reads one as obj.props.speed. A value is a number, true or false when it reads as one, and text otherwise. + NEW offers the names your other objects use. On a tile layer this pane is TILE.',
                      keys: [
                          ['Drag', 'draw an object on an empty place, or move one'],
                          ['Shift+click', 'a copy of the one chosen'],
                          ['Delete', 'delete it'],
                      ],
                  }
                : {
                      title: 'TILE',
                      rect: tilePane,
                      text: 'What each mouse button paints, the size of the stamp, the flags of the tile, and the tiles you used last. On an object layer this pane is OBJECT: the name, the type and the place of the object you chose.',
                      keys: [
                          ['X', 'swap L and R'],
                          ['Click a recent', 'paint with it again'],
                          [`${MOD}+E`, 'edit the tile on the Sprites tab'],
                      ],
                  },
        ),
    ];
}

/** What PART and OBJECT, in the place of BLOCK on the 3D tab, have. */
function thingCard(rect: DithrRect, objects: boolean): TourStep {
    if (!objects) {
        return {
            title: 'PART',
            rect,
            text: 'What the part chosen is called, where it stands and how it is turned. One part can stand in many places, as trees or towers do: + PLACE adds one, and what you build in one is in all. DUPLICATE makes a part of its own. Pivot is what scene.move turns it about: for a door, its hinge.',
            keys: [
                ['R', 'turn it a quarter'],
                ['Delete', 'delete it'],
            ],
        };
    }
    if (!objectChosen()) {
        return {
            title: 'SKY AND SUN',
            rect,
            text: 'The light that is everywhere, and that of the sun, or of a moon. They show here while no object is chosen. From is the side the sun is at, and High how high it stands: low, it throws long shadows. The mark in the view points to it. Tint picks their color from those of gfx.makeShades in your code. DAY, DUSK and NIGHT are good to start from.',
            keys: [
                ['Esc', 'choose no object'],
                ['L', 'light in the view'],
            ],
        };
    }
    return {
        title: 'OBJECT',
        rect,
        text: 'The object chosen: its name, its type and where it stands. Your game finds it with scene.object. Its picture turns to the camera. With Light above 0 it is a lamp, and the scene around it lights up. Properties are yours to name: the game reads one as obj.props.speed.',
        keys: [
            ['Shift+click', 'a copy of it'],
            ['Delete', 'delete it'],
        ],
    };
}

/** What FLAT, in the place of BLOCK on the 3D tab, has. */
function flatCard(rect: DithrRect): TourStep {
    return flatChosen()
        ? {
              title: 'FLAT TILE',
              rect,
              text: 'The flat tile chosen: the middle of its foot, in cells, to a sixteenth. Lower water a little, or move a sign off the wall. Esc chooses none, and the pane then says how the next one is placed.',
              keys: [
                  ['R', 'turn it a quarter'],
                  ['Delete', 'take it away'],
              ],
          }
        : {
              title: 'FLAT',
              rect,
              text: 'How the next flat tile stands: against the side you press, as a banner or water, on the edge of a cell, as a fence, upright in it, as a sign, or as two that cross, as a plant. It is in the part chosen in PARTS, and moves with that.',
              keys: [
                  ['R', 'turn it'],
                  [`${MOD}+E`, 'edit the tile on the Sprites tab'],
              ],
          };
}

function sceneCards(): TourStep[] {
    if (!sceneShown()) {
        return [
            {
                title: '3D',
                rect: bodyRect(),
                text: 'A scene is a place in 3D, made of blocks that have tiles of your sheet on their sides. Your game puts a camera in it with scene.look and draws it with scene.draw. This project has none. + NEW asks for its name and its size, and then the tab has the tools to build it with.',
                keys: [],
            },
        ];
    }
    const { scenesPane, partsPane, view, levelBox, sheetPane, blockPane, leftShut, rightShut } =
        sceneShell();
    if (st.sceneWalker) {
        return [
            {
                title: 'WALKING',
                rect: view,
                text: 'The scene as a player sees it, from in it. You walk as scene.walk moves a player: you slide along walls, and take steps of half a block. Nothing is changed while you walk, and then the view is where you stood.',
                keys: [
                    ['W A S D', 'walk'],
                    ['Drag', 'look round'],
                    ['Left and Right', 'turn'],
                    ['Shift', 'run'],
                    ['Space', 'jump, over one block'],
                    ['Esc', 'done'],
                ],
            },
            {
                title: 'YOUR SIZE',
                rect: sceneShell().walkBox,
                text: 'How tall and wide you are, in cells, and the flag of the tiles that stop you: what your game gives scene.walk. Where no floor has the flag, a game would fall through, and here every block stops you.',
                keys: [],
            },
        ];
    }
    const painting = st.sceneTool === TOOL_TILE;
    const objects = st.sceneTool === TOOL_OBJECT;
    const moving = objects || st.sceneTool === TOOL_PART;
    const selects = st.sceneTool === TOOL_SELECT;
    const flats = st.sceneTool === TOOL_FLAT;
    return [
        inColumn(TAB_SCENE, 'left', leftShut, {
            title: 'SCENES',
            rect: scenesPane,
            text: 'The 3D scenes of the cart. Your game starts in the first one, and scene.load goes to another by its name. The menu at the top right renames, copies and deletes the one that is open.',
            keys: [
                ['Click', 'open a scene'],
                ['Double-click', 'rename it'],
                ['+ NEW', 'add a scene'],
            ],
        }),
        inColumn(
            TAB_SCENE,
            'left',
            leftShut,
            objects
                ? {
                      title: 'OBJECTS',
                      rect: partsPane,
                      text: 'What stands in this scene, by name and type, after its sky and its sun. One that gives light has a lit dot. + NEW puts another in the middle of the view. With the other tools this pane is PARTS: what the scene is built of.',
                      keys: [
                          ['Click', 'choose an object, and see it'],
                          [`${MOD}+Up and Down`, 'the object before, and after'],
                      ],
                  }
                : {
                      title: 'PARTS',
                      rect: partsPane,
                      text: 'What this scene is made of. A part is a box of cells, such as the ground or a house, and your game can move one, as a door. Blocks go only inside a part: SIZE makes it larger, and + NEW makes another. The dot hides a part here, not in the game, to get at what is behind it.',
                      keys: [
                          ['Click', 'choose a part: the grid is of that one'],
                          [`${MOD}+Up and Down`, 'the part before, and after'],
                      ],
                  },
        ),
        {
            title: 'TOOLS',
            rect: railUsed(),
            badge: 'below',
            text: 'Block places blocks, and Flat stands a tile on the ground or hangs it on a wall. Tile paints one side of what is there, and Erase takes it away. Select takes many at once, to move, copy, fill or paint. Part moves and turns what you built, and Object places signs, keys, lamps and whatever else your game finds by its name. Under the line are the grid, Hide above, to see into a house, Flags, to see what is solid, the light of the scene, and Walk, to see it as a player does.',
            keys: [
                ['B T P E', 'block, flat, tile, erase'],
                ['S M O', 'select, part, object'],
                ['G H', 'the grid, hide above'],
                ['Shift+F', 'the flags of the tiles'],
                ['L', 'light'],
                ['W', 'walk through the scene'],
            ],
        },
        {
            title: 'THE SCENE',
            rect: view,
            text: moving
                ? `Drag ${objects ? 'an object' : 'a part'} to move it over its level, and with Alt up and down. With Shift a press puts ${objects ? 'a copy of the object chosen there, or a new one' : 'the part chosen there too'}.`
                : selects
                  ? 'Drag from one block to another to select the box between them, or over the grid. Drag what is selected to move it, and with Alt up and down. What it lies over comes back when you move it on.'
                  : flats
                    ? 'Press the grid or a block to place a flat tile, as the outline shows it, and drag for a row: a fence, or water. Press one that is there to choose it: then a drag moves it, and with Alt up and down. With Shift a press places one all the same.'
                    : 'Press a side of a block to put another next to it, or the grid to put one there. A drag goes on in the same layer: a floor or a wall in one go. The outline shows where the next one goes.',
            keys: [
                ['Right-drag', 'turn the view'],
                ['With Shift', 'move it instead'],
                ['Wheel', 'nearer, and further'],
                ...(selects
                    ? ([
                          ['Shift+click', 'select as far as there'],
                          [`${MOD}+A`, 'all of the part'],
                          ['Delete', 'take the blocks away'],
                      ] as [string, string][])
                    : []),
                ...(moving || selects
                    ? []
                    : ([
                          [
                              'Right-click',
                              painting
                                  ? 'pick up the tile'
                                  : `take a ${flats ? 'flat tile' : 'block'} away`,
                          ],
                          flats
                              ? ['Delete', 'the one chosen']
                              : ['Alt+click', 'pick up what is there'],
                      ] as [string, string][])),
            ],
        },
        {
            title: 'LEVEL',
            rect: levelBox,
            text: 'How high the grid lies. Higher up it is a floor in the air that blocks stand on, for a roof or a bridge. With H nothing above the level shows: go down from the roof to build in the rooms. FIT shows all of the scene.',
            keys: [
                ['PageUp and PageDown', 'the grid higher, and lower'],
                ['H', 'hide what is above, or show it'],
                ['0', 'show all of the scene'],
            ],
        },
        inColumn(TAB_SCENE, 'right', rightShut, {
            title: 'SHEET',
            rect: sheetPane,
            text: objects
                ? 'The sprites, the same as on the Sprites tab. The one you click is the picture of the object chosen. Drag over several for a larger one.'
                : flats
                  ? 'The sprites, the same as on the Sprites tab. The one you click is the next flat tile. Drag over several for a larger one, as a tree.'
                  : 'The sprites, the same as on the Sprites tab. The one you click goes on the block you draw with.',
            keys: [
                ['Click', 'choose a tile'],
                [`${MOD}+wheel`, 'zoom'],
                ['Tab', 'the whole sheet'],
            ],
        }),
        inColumn(
            TAB_SCENE,
            'right',
            rightShut,
            moving
                ? thingCard(blockPane, objects)
                : flats
                  ? flatCard(blockPane)
                  : selects
                    ? {
                          title: 'SELECT',
                          rect: blockPane,
                          text: 'Where the blocks selected are, and how many cells that is each way. FILL puts the block you draw with in every cell, and PAINT gives those that are there its tiles, on the sides that Paint says. PASTE puts a copy in the middle of the view, and with the key where the pointer is, also in another scene.',
                          keys: [
                              ['F', 'fill it'],
                              ['R', 'turn the blocks'],
                              [`${MOD}+C X V`, 'copy, cut, paste'],
                          ],
                      }
                    : {
                          title: painting ? 'TILE' : 'BLOCK',
                          rect: blockPane,
                          text: painting
                              ? 'The tile that a side is painted with, and its flags. With the Block tool this pane is BLOCK: the shape and the tiles of what is placed.'
                              : 'The block you draw with: a cube, a slope, a diagonal wall or a small cube, and its tiles. PAINT says which sides a press on the sheet is for. With the Tile tool this pane is TILE.',
                          keys: [
                              ['R', 'turn the shape'],
                              [`${MOD}+E`, 'edit the tile on the Sprites tab'],
                          ],
                      },
        ),
    ];
}

function sfxCards(): TourStep[] {
    const { soundsPane, keysPane, head, board, brushPane, soundPane, leftShut, rightShut } =
        sfxShell();
    const { rows, pitches, volumes } = sfxBoard(board);
    const across = (part: DithrRect): DithrRect => ({
        x: board.x,
        y: part.y - 2,
        w: board.w,
        h: part.h > 0 ? part.h + 4 : 0,
    });
    return [
        inColumn(TAB_SFX, 'left', leftShut, {
            title: 'SOUNDS',
            rect: soundsPane,
            text: 'The 256 sounds of the cart. Click one to work on it. The dots beside a name are its notes, the high ones higher, and a green note marks a sound that the music uses.',
            keys: [
                ['F2', 'name the sound'],
                [`${MOD}+D`, 'copy it to the next empty one'],
                [`${MOD}+Up and Down`, 'the sound before, and after'],
            ],
        }),
        inColumn(TAB_SFX, 'left', leftShut, {
            title: 'KEYS',
            rect: keysPane,
            text: 'Your keyboard is a piano. A letter plays its note and writes it at the cursor, in the octave shown here.',
            keys: [
                ['Z X C V B N M', 'the white keys'],
                ['S D G H J', 'the black keys'],
                ['[ and ]', 'an octave down, and up'],
            ],
        }),
        {
            title: 'TOOLS',
            rect: railUsed(),
            badge: 'below',
            text: 'Draw, Line and Erase work on the pitches and on the volumes. Under the line are two switches: hear each note as you write it, and play the sound again when it ends. They have no keys, as the letters are the piano.',
            keys: [
                ['Left button', 'draw'],
                ['Right button', 'clear'],
                ['Shift+drag', 'a straight line'],
                ['Alt+click', 'pick up a note'],
            ],
        },
        {
            title: 'NOTES',
            rect: { x: head.x, y: head.y, w: head.w, h: rows.y + rows.h + 3 - head.y },
            text: 'The 32 notes of the sound, one a column: the note, its octave, wave, volume and effect. A dot is a rest. Drag along the row marked Loop to make a part go round and round: what is before it plays once, and what is after it never does. IN PATTERN plays the sound in the music that uses it.',
            keys: [
                ['Arrows', 'move the cursor'],
                ['Shift+Left and Right', 'select notes'],
                ['Enter', 'put a rest in'],
                ['Backspace', 'take the note out'],
                ['Delete', 'clear the note'],
                ['Space', 'play the sound'],
                ['Shift+Space', 'play from the cursor'],
            ],
        },
        {
            title: 'PITCHES',
            rect: across(pitches),
            text: 'The same notes as bars: a taller one is higher, and there is a line at each C. Draw here with the mouse. The cap of a bar has the color of its wave, and the mark over it is its effect.',
            keys: [
                ['Drag', 'draw notes with the brush'],
                ['Right drag', 'clear them'],
                [`${MOD}+Shift+Up and Down`, 'the notes chosen, a step up or down'],
            ],
        },
        {
            title: 'VOLUMES',
            rect: across(volumes),
            text: 'How loud each note is, from 0 to 7. Draw here as you do the pitches.',
            keys: [['0 to 7', 'the volume, with the cursor on Note or Vol']],
        },
        inColumn(TAB_SFX, 'right', rightShut, {
            title: 'BRUSH',
            rect: brushPane,
            text: 'What a click draws: a wave, a volume and an effect. While notes are selected this pane shows those, and a click here changes them. Under Yours are eight waves you draw yourself: click an empty one to draw it, and later its pen to change it.',
            keys: [
                ['W', 'the next wave'],
                ['E', 'the next effect'],
            ],
        }),
        inColumn(TAB_SFX, 'right', rightShut, {
            title: 'SOUND',
            rect: soundPane,
            text: 'What belongs to the whole sound: its name, its speed, its loop and its envelope. Your code plays a sound by its name: sfx.play("jump"). A lower speed plays faster. The envelope is how loud each note is from its start to its end: drag its handles. At the foot are the patterns of the music that use it.',
            keys: [
                ['- and =', 'the speed down, and up'],
                [`${MOD}+L`, 'the loop starts at the cursor'],
                [`${MOD}+Shift+L`, 'the loop ends at the cursor'],
                [`${MOD}+Shift+E`, 'export a WAV file'],
            ],
        }),
    ];
}

function musicCards(): TourStep[] {
    const { songPane, head, board, soundsPane, patternPane, leftShut, rightShut } = musShell();
    return [
        inColumn(TAB_MUSIC, 'left', leftShut, {
            title: 'SONG',
            rect: songPane,
            text: 'The 256 patterns of the cart, one a row, with the sound on each of its four channels. They play from the top down. A green bracket is a loop.',
            keys: [
                ['Click a cell', 'put the chosen sound in'],
                ['Right click', 'clear the cell'],
                ['Alt+click', 'pick up its sound'],
                ['Drag down', 'fill a column'],
                ['Up and Down', 'the pattern before, and after'],
            ],
        }),
        {
            title: 'PLAY',
            rect: head,
            text: 'PLAY starts the music at this pattern. PATTERN plays this one alone, round and round, while you work on it. With Follow on, the pattern shown is the one that plays.',
            keys: [
                ['Space', 'play the music, and stop it'],
                ['Shift+Space', 'play this pattern alone'],
            ],
        },
        {
            title: 'CHANNELS',
            rect: board,
            text: 'The four channels of the pattern, drawn to time. A bar is a note, and a taller one is higher. A sound with a loop goes round to the end of the pattern, its repeats darker; one without is silent once its notes are over. The moving line is where the music is.',
            keys: [
                ['Click a lane', 'put the chosen sound in'],
                ['M', 'silence the channel'],
                ['S', 'hear the channel alone'],
                [`${MOD}+E`, 'its sound, on the SFX tab'],
            ],
        },
        inColumn(TAB_MUSIC, 'right', rightShut, {
            title: 'SOUNDS',
            rect: soundsPane,
            text: 'The sounds of the cart, the same list as on the SFX tab. The lit one is what a click puts in the song. A green note marks one that a pattern uses.',
            keys: [
                ['Its arrow', 'hear the sound'],
                [`${MOD}+Up and Down`, 'the sound before, and after'],
                ['Enter', 'hear the sound in the cell'],
                ['Double-click', 'open it on the SFX tab'],
            ],
        }),
        inColumn(TAB_MUSIC, 'right', rightShut, {
            title: 'PATTERN',
            rect: patternPane,
            text: 'The pattern shown: its name, and what the music does when it ends. Your code plays from it by its name: mus.play("theme"). At its end the music can go on to the next, start a loop, go back to where the loop starts, or stop. A pattern lasts as long as its slowest sound.',
            keys: [
                ['F', 'the next ending'],
                ['F2', 'name the pattern'],
                [`${MOD}+Shift+I`, 'insert a pattern here'],
                [`${MOD}+D`, 'duplicate it'],
            ],
        }),
    ];
}

function gameCards(): TourStep[] {
    const { bar, game } = gameShell();
    return [
        {
            title: 'THE BAR',
            rect: bar,
            text: 'PAUSE keeps the game on one frame, and STEP then runs one frame at a time, to look at a jump or an animation. RESTART plays it again from the start. To start and to end it, RUN is on the top bar, beside the GAME tab on every tab: it saves everything, your code too, and plays the project from the start. It is STOP while the game plays: that ends the game, and what it changed is gone. FIT shows the game as large as it goes. POP OUT gives it a window of its own, where it plays on while you work on other tabs. SET LABEL puts the picture on the cartridge that EXPORT makes, on the CART page of SETTINGS.',
            keys: [
                ['F5', 'save, and play from the start'],
                ['Shift+F5', 'stop'],
                ['F6', 'pause, and go on'],
                ['F7', 'one frame, while paused'],
            ],
        },
        {
            title: 'THE GAME',
            rect: game,
            text: "The game itself. A white frame means that it has the keyboard: all keys but Esc, F4, F5, F6, F11 and those that change tabs are the game's. A dashed frame means that it is paused. It pauses while you are on another tab, and what you change there is in it when you come back.",
            keys: [
                ['Esc', 'give the keyboard back'],
                ['Click the game', 'give it the keyboard'],
            ],
        },
        panelCard(
            'The same panel as on every tab. CONSOLE has what the game printed with sys.log, and the error if its code failed. PROBLEMS has the errors that keep the game from starting. PERFORMANCE measures once START is pressed on it: a bar for each frame, the time its code took, with the numbers beside them. The fps on the bar above opens it.',
            [
                ['Click a place', 'go to it in the code'],
                ['F8', 'the next problem'],
            ],
        ),
    ];
}

/** The cards of a tab, without those of a part that is not on screen. Call it once the tab is drawn. */
export function tourCards(tab: number): TourStep[] {
    const cards =
        tab === TAB_CODE
            ? codeCards()
            : tab === TAB_FONT
              ? fontCards()
              : tab === TAB_SPRITES
                ? spriteCards()
                : tab === TAB_MAP
                  ? mapCards()
                  : tab === TAB_SCENE
                    ? sceneCards()
                    : tab === TAB_SFX
                      ? sfxCards()
                      : tab === TAB_MUSIC
                        ? musicCards()
                        : gameCards();
    return cards.filter(({ rect }) => rect.w > 0 && rect.h > 0);
}
