// ─── The list of keys ────────────────────────────────────────────────────────
//
// Every key of the tab shown, over the tab: ALL KEYS of the help (F1, or HELP
// on the top bar), whose other page is the tour (help_tour.ts). A key
// that a control or a line of a menu stands for is listed by what that control
// declares (`kit.keysSoFar()`), so that the list and the tips say the same and
// a new button is in the list without a line here. What has no control, the
// code's editing keys and what the mouse does, is in the tables below. A line
// of a table gives way to a control on screen that declares the same key.

import { isNarrow } from './fold.js';
import { st } from './state.js';
import {
    TAB_CODE,
    TAB_FONT,
    TAB_MAP,
    TAB_MUSIC,
    TAB_NAMES,
    TAB_SCENE,
    TAB_SFX,
    TAB_SPRITES,
} from './config.js';
import { IS_MAC, MOD_NAME } from './helpers.js';
import { bodyRect } from './layout.js';
import * as kit from '../../sdk/uikit/index.js';

/** A key, or what the mouse does, and what it is for. */
type KeyLine = [keys: string, what: string];

/** A box of the list: its title and its lines. */
export interface HelpBox {
    title: string;
    lines: KeyLine[];
}

const MOD = MOD_NAME;

/** The keys of the tabs at the top, which have one line for all of them. */
const TAB_KEYS = TAB_NAMES.map((_, at) => `${MOD}+${at + 1}`);

/** What works on every tab. */
const EVERY_TAB: KeyLine[] = [
    [`${MOD}+1 to ${TAB_NAMES.length}`, 'Go to a tab'],
    [`${MOD}+P`, 'Go to anything by its name or number'],
    ['Alt+Left · Alt+Right', 'Back to where you were, and forward again'],
    [`F5 · ${MOD}+R`, 'Save, and play from the start'],
    [`Shift+F5 · ${MOD}+.`, 'Stop the game'],
    ['F6', 'Pause the game, or go on with it'],
    ['F7', 'One frame of the game, while it is paused'],
    ['F8 · Alt+Down', 'The next problem'],
    ['Shift+F8 · Alt+Up', 'The problem before'],
    [`${MOD}+S`, 'Save what this tab shows'],
    ['Esc', 'Shut the help or a pop-up, give up a drag'],
];

/** What works on every tab, under what the top bar and the status bar have. */
const EVERY_TAB_SIZES: KeyLine[] = [
    [`${MOD}+= · ${MOD}+-`, 'Code text larger · smaller'],
    [`${MOD}+0`, 'Code text at its usual size'],
    [`${MOD}+Shift+= · ${MOD}+Shift+-`, 'The whole editor larger · smaller'],
    [`${MOD}+Shift+0`, 'The size that fits the window'],
    ['F11', 'Fill the screen'],
];

/**
 * The keys of each tab's controls again, for when the control is not on
 * screen: its pane is folded away, or the tab has no room for it. They work
 * then too.
 */
function unseen(tab: number): KeyLine[] {
    if (tab === TAB_FONT) {
        return [
            ['Tab', 'Regular, bold, italic'],
            ['[ and ]', 'The letter narrower · wider'],
            ['Shift+H · Shift+V', 'Flip left to right · top to bottom'],
            ['Delete', 'Clear the letter'],
            ['N', 'Go to a letter'],
            ['F2', 'Name the font'],
            [`${MOD}+D`, 'Duplicate the font'],
        ];
    }
    if (tab === TAB_SPRITES) {
        return [
            ['Arrows', 'The next sprite, that way'],
            ['Shift+H · Shift+V', 'Flip left to right · top to bottom'],
            ['Shift+R', 'Rotate'],
            ['M', 'The next block size'],
            ['Space', 'Play the animation, or stop it'],
            ['[ and ]', 'Frames slower · faster'],
        ];
    }
    if (tab === TAB_MAP) {
        return [
            ['- and =', 'Zoom the map out · in'],
            ['0', 'Fit the whole map in the view'],
            [`${MOD}+Shift+R`, 'Name and size of the map'],
            ['F2', 'Rename the layer'],
            [`${MOD}+D`, 'Duplicate the layer'],
            [`${MOD}+Shift+O`, 'A new object layer'],
            [`${MOD}+E`, 'The tile on the Sprites tab'],
        ];
    }
    if (tab === TAB_SCENE) {
        return [
            ['PageDown and PageUp', 'The grid lower · higher'],
            ['H', 'Hide what is above the level, or show it'],
            ['Shift+F', 'Mark what has a flag'],
            ['0', 'Show all of the scene'],
            ['R', 'Turn the shape, the flat tile or the part'],
            ['Delete', 'Delete the flat tile, the part or the object'],
            [`${MOD}+E`, 'The tile on the Sprites tab'],
        ];
    }
    if (tab === TAB_SFX) {
        return [
            ['[ and ]', 'An octave down · up'],
            ['0 to 7', 'The volume, or the value in the row'],
            [`${MOD}+D`, 'Duplicate the sound'],
            [`${MOD}+Shift+E`, 'Export WAV'],
            ['F2', 'Name the sound'],
            ['- and =', 'The speed down · up: lower is faster'],
            [`${MOD}+L`, 'The loop starts at the cursor'],
            [`${MOD}+Shift+L`, 'The loop ends at the cursor'],
        ];
    }
    if (tab === TAB_MUSIC) {
        return [
            [`${MOD}+E`, "The cell's sound on the SFX tab"],
            ['Enter', "Hear the cell's sound"],
            ['Delete', 'No sound in the cell'],
            ['M', 'Silence the channel, or hear it again'],
            ['S', 'Hear the channel alone, or with the others'],
            [`${MOD}+Shift+I`, 'Insert a pattern here'],
            [`${MOD}+D`, 'Duplicate the pattern'],
            [`${MOD}+Shift+Del`, 'Clear the pattern'],
            ['F2', 'Name the pattern'],
            ['F', 'The next ending'],
        ];
    }
    return [];
}

/** The boxes of each tab that its controls do not give. */
function tables(tab: number): HelpBox[] {
    if (tab === TAB_CODE) {
        return [
            {
                title: 'FILES AND SEARCH',
                lines: [
                    [`${MOD}+F`, 'Search every file'],
                    // Cmd+H hides the window on a Mac
                    [IS_MAC ? 'Cmd+Alt+F' : `${MOD}+H`, 'Search and replace'],
                    ['F3 · Shift+F3', 'The next match · the one before'],
                    [`${MOD}+O · ${MOD}+Shift+E`, 'Choose a file with the arrows'],
                    ['F2', 'Rename the file, or what is lit in FILES'],
                    ['Double-click in FILES', 'Rename it'],
                    [`${MOD}+B`, 'Hide FILES and SEARCH, or show them'],
                    // A Mac has Cmd+Tab and Cmd+Space for itself
                    ['Ctrl+Tab · Ctrl+Shift+Tab', 'The next file · the one before'],
                    [`${MOD}+W · Middle click`, 'Close the file'],
                ],
            },
            {
                title: 'WRITING',
                lines: [
                    ['Ctrl+Space', 'Complete a name'],
                    ['Tab · Shift+Tab', 'Indent · less'],
                    [`${MOD}+/`, 'Comment the lines, or not'],
                    [`${MOD}+D`, 'Copy the line below itself. In FILES: duplicate the file'],
                    [`${MOD}+Shift+D`, 'Put what is selected in twice'],
                    [`${MOD}+Shift+K`, 'Delete the line'],
                    [`${MOD}+Shift+Up and Down`, 'Move the line'],
                    [`${MOD}+Shift+Enter`, 'A new line above'],
                    [`${MOD}+Backspace · ${MOD}+Del`, 'Delete the word before · after'],
                    [`${MOD}+X · ${MOD}+C · ${MOD}+V`, 'Cut · copy · paste'],
                ],
            },
            {
                title: 'MOVING ABOUT',
                lines: [
                    [`${MOD}+G`, 'Go to a line by its number'],
                    [`${MOD}+Left and Right`, 'A word along'],
                    ['Home', 'The first letter of the line, then its start'],
                    [`${MOD}+Home · End`, 'The start of the file · its end'],
                    ['Shift+arrows', 'Select'],
                    [`${MOD}+A`, 'Select everything'],
                    ['Double-click', 'Select a word; a third click, the line'],
                ],
            },
        ];
    }
    if (tab === TAB_SPRITES) {
        return [
            {
                title: 'THE CANVAS',
                lines: [
                    ['Left · Right button', 'Draw in L · in R'],
                    ['Alt+click', 'Pick up a color, for that button'],
                    ['0 to 9', 'That color, on L'],
                    [', and .', 'The color before · after'],
                    ['Shift+arrows', 'Nudge the picture'],
                    ['Delete', 'Clear the sprite'],
                    [`${MOD}+C · ${MOD}+V`, 'Copy · paste'],
                    ['- and = · Wheel', 'Zoom out and in'],
                    ['Middle drag', 'Move the view'],
                    ['Home', 'The view as it opens'],
                ],
            },
            {
                title: 'THE SHEET AND THE FRAMES',
                lines: [
                    ['N', 'Go to a sprite by its number'],
                    ['Tab', 'The whole sheet'],
                    [`${MOD}+wheel`, 'Zoom the canvas, or the sheet'],
                    [`${MOD}+Shift+E`, 'Export the sheet as a PNG'],
                    ['A · Shift+A', 'The frames start · end at this sprite'],
                ],
            },
        ];
    }
    if (tab === TAB_MAP) {
        return [
            {
                title: 'THE MAP',
                lines: [
                    ['Left · Right button', 'Paint the tile of L · of R'],
                    ['Alt+click · Alt+drag', 'Pick up a tile · a stamp of them'],
                    [`${MOD}+C · ${MOD}+V`, 'Copy · paste what is selected'],
                    ['Delete', 'Clear what is selected, or delete the object'],
                    ['Arrows · Space+drag', 'Move the view. Shift is faster'],
                    ['Middle drag · Wheel', 'Move it too. Shift+wheel goes sideways'],
                    ['Esc', 'Select nothing, or put the stamp away'],
                    [`${MOD}+wheel`, 'Zoom the map, or the sheet'],
                    ['Home', 'The view as it opens'],
                ],
            },
            {
                title: 'THE SHEET',
                lines: [
                    ['Shift+drag', 'Choose a stamp of tiles'],
                    ['Tab', 'The whole sheet'],
                ],
            },
            {
                title: 'LAYERS AND MAPS',
                lines: [
                    ['[ and ]', 'The layer below · above'],
                    [`${MOD}+Up and Down`, 'The layer above · below'],
                    ['Double-click one', 'Rename it'],
                    ['Drag a layer', 'Put it higher or lower'],
                ],
            },
            {
                title: 'OBJECTS',
                lines: [
                    ['Drag', 'Move one, or draw one on an empty place'],
                    ['Shift+click', 'A copy of the one chosen'],
                ],
            },
        ];
    }
    if (tab === TAB_SCENE) {
        return [
            {
                title: 'THE SCENE',
                lines: [
                    ['Click · Drag', 'What the tool does, on one block or on a row'],
                    [
                        'Right-click',
                        'Take a block or a flat tile away. With Tile, pick up the tile',
                    ],
                    ['Alt+click', 'Pick up the block, or with Tile the tile'],
                    ['Esc', 'Give up the drag'],
                ],
            },
            {
                title: 'THE VIEW',
                lines: [
                    ['Right-drag · Middle drag', 'Turn it. Space+drag too'],
                    ['Shift+right-drag', 'Move it'],
                    ['Arrows · Shift+arrows', 'Move over the ground · turn'],
                    ['Wheel · - and =', 'Nearer and further'],
                    ['Home', 'The view as it opens'],
                ],
            },
            {
                title: 'THE SHEET AND THE PARTS',
                lines: [
                    ['Click a tile', 'Put it on the sides that PAINT names'],
                    ['Tab', 'The whole sheet'],
                    [`${MOD}+Up and Down`, 'The part before · after'],
                ],
            },
        ];
    }
    if (tab === TAB_FONT) {
        return [
            {
                title: 'THE LETTERS',
                lines: [
                    ['Arrows', 'The next letter, that way'],
                    ['Shift+arrows', 'Move the letter a pixel'],
                    [`${MOD}+C · ${MOD}+V`, 'Copy · paste a letter'],
                    [`${MOD}+Up and Down`, 'The font before · after'],
                ],
            },
            {
                title: 'THE MOUSE',
                lines: [
                    ['Left · Right button', 'Draw · erase'],
                    ['Drag the green edge', 'The width of the letter'],
                    ["Drag a line's label", 'Where that line is'],
                    ['Double-click a font', 'Name it'],
                ],
            },
        ];
    }
    if (tab === TAB_SFX) {
        return [
            {
                title: 'WRITING NOTES',
                lines: [
                    ['Z X C V B N M', 'The white keys of the piano'],
                    ['S D G H J', 'Its black keys'],
                    ['Enter', 'Put a rest in'],
                    ['Backspace · Delete', 'Take the note out · clear it'],
                    ['W · E', 'The next wave · the next effect'],
                    ['Shift+Up and Down', 'Change the value in the row'],
                    [`${MOD}+Shift+Up and Down`, 'The notes up or down a step'],
                    [`${MOD}+C · ${MOD}+V`, 'Copy · paste the notes, or the sound'],
                ],
            },
            {
                title: 'MOVING ABOUT',
                lines: [
                    ['Left and Right', 'The note before · after'],
                    ['Up and Down', 'The row above · below'],
                    ['Shift+Left and Right', 'Select notes'],
                    [`${MOD}+A · Esc`, 'Select them all · none'],
                    ['Home · End', 'The first note · the last'],
                    ['Tab', 'The next row'],
                    ['Shift+Space', 'Play from the cursor'],
                ],
            },
            {
                title: 'THE MOUSE',
                lines: [
                    ['Left · Right button', 'Draw · clear'],
                    ['Shift+drag', 'Draw a line'],
                    ['Alt+click', 'Pick up a note'],
                    ['Drag above the notes', 'Select, or set the loop'],
                    ['Double-click a sound', 'Name it'],
                ],
            },
        ];
    }
    if (tab === TAB_MUSIC) {
        return [
            {
                title: 'THE SONG',
                lines: [
                    ['PgUp · PgDn', 'Eight patterns up · down'],
                    ['Home · End', 'The first pattern · the last'],
                    ['Shift+F', 'It just goes on to the next'],
                    ['Double-click one', 'Name it'],
                    [`${MOD}+C · ${MOD}+V`, 'Copy · paste the pattern'],
                ],
            },
            {
                title: 'THE CHANNEL',
                lines: [
                    ['Left and Right', 'The channel before · after'],
                    ['0 to 9', 'Its sound, by number'],
                    ['- and =', 'The sound before · after'],
                    [`${MOD}+Up and Down`, 'The sound that a click puts in: before · after'],
                ],
            },
            {
                title: 'THE MOUSE',
                lines: [
                    ['Left · Right button', 'Put the sound in · clear the cell'],
                    ['Drag down', 'Fill the cells'],
                    ['Alt+click', 'Pick up the sound of a cell'],
                    ['Double-click a sound', 'Show it on the SFX tab'],
                ],
            },
        ];
    }
    return [
        {
            title: 'WHILE THE GAME HAS THE KEYS',
            lines: [
                ['Esc', 'Give them back; the game goes on'],
                ['Click the editor', 'The same'],
                ['Click the game', 'The game has them again'],
                ['F4', 'Go back to the code before the last save'],
            ],
        },
    ];
}

/** A control's name as a line of the list says it: `SAVE ALL` is shouted on its button alone. */
function plainName(name: string): string {
    return name === name.toUpperCase() ? name[0] + name.slice(1).toLowerCase() : name;
}

/** The keys in a line's first half: `F5 · Ctrl+R` is two. */
function keysIn(text: string): string[] {
    return text.split(' · ');
}

/** The lines of a table whose keys no control declares. */
function undeclared(lines: KeyLine[], declared: kit.KeyEntry[]): KeyLine[] {
    const taken = new Set(declared.flatMap((entry) => keysIn(entry.key)));
    return lines.filter(([keys]) => !keysIn(keys).some((one) => taken.has(one)));
}

/**
 * The boxes of the list for a tab: what works on every tab first, then the
 * tab's own. `own` is what the tab's controls declare, and `shell` what the
 * top bar and the status bar do.
 */
export function helpBoxes(tab: number, own: kit.KeyEntry[], shell: kit.KeyEntry[]): HelpBox[] {
    const line = (entry: kit.KeyEntry): KeyLine => [entry.key, plainName(entry.name)];
    const bars = shell.filter((entry) => !TAB_KEYS.includes(entry.key));
    // What works on every tab is listed there alone, as SAVE over the code
    const mine = own.filter((entry) => !EVERY_TAB.some(([keys]) => keys === entry.key));
    const every = {
        title: 'EVERY TAB',
        lines: [...undeclared(EVERY_TAB, bars), ...bars.map(line), ...EVERY_TAB_SIZES],
    };
    return [
        every,
        {
            title: TAB_NAMES[tab],
            lines: [...mine.map(line), ...undeclared(unseen(tab), mine)],
        },
        ...tables(tab).map((box) => ({ ...box, lines: undeclared(box.lines, mine) })),
    ].filter((box) => box.lines.length > 0);
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

/** The scroll area the list is in. */
const HELP_ID = 'helpKeys';
/** A column is as wide as this or more, and there are this many or more: one less on a narrow screen. */
const COLUMN_W = 310;
const COLUMNS_MIN = 3;
/** The most characters of a line the keys take, before they wrap. */
const KEY_CHARS = 22;
const ROW_H = 12;

/** A line of a box, wrapped: what is drawn in each of its two columns. */
interface HelpRow {
    keys: string[];
    what: string[];
}

/** The lines of a box as they are drawn in `chars` characters, and how many its keys take. */
function wrapBox(box: HelpBox, chars: number): { rows: HelpRow[]; keyChars: number } {
    const longest = Math.max(...box.lines.map(([keys]) => keys.length));
    const keyChars = Math.min(KEY_CHARS, longest) + 2;
    return {
        keyChars,
        rows: box.lines.map(([keys, what]) => ({
            keys: kit.wrapText(keys, keyChars - 2),
            what: kit.wrapText(what, chars - keyChars),
        })),
    };
}

/** How far the list can be scrolled, as it was last drawn. */
let mostScroll = 0;
/** The tab the list was last drawn for: another's starts at its top. */
let drawnFor = -1;
/** The boxes as they were last drawn. */
let drawn: HelpBox[] = [];

/** The boxes of the list, as it was last drawn. */
export function helpShown(): HelpBox[] {
    return drawn;
}

/** Scroll the list with the keys, where it is taller than its room. */
export function updateHelp(): void {
    const page = bodyRect().h - kit.size.title - 2 * ROW_H;
    let pos = kit.scrollPos(HELP_ID);

    if (key.btnr(key.UP)) pos -= ROW_H;
    if (key.btnr(key.DOWN)) pos += ROW_H;
    if (key.btnr(key.PAGEUP)) pos -= page;
    if (key.btnr(key.PAGEDOWN)) pos += page;
    if (key.btnp(key.HOME)) pos = 0;
    if (key.btnp(key.END)) pos = mostScroll;
    kit.scrollTo(HELP_ID, Math.min(pos, mostScroll));
}

/** Draw the list over the tab, with what the controls of this frame declared. */
export function drawHelp(own: kit.KeyEntry[], shell: kit.KeyEntry[]): void {
    const whole = bodyRect();
    const { gap, inner, title } = kit.size;
    // The bar over the list: which tab's keys, the way back to the tour, and the cross's
    const bar = { ...whole, h: title };
    const body = { ...whole, y: whole.y + title, h: Math.max(whole.h - title, 0) };
    const boxes = helpBoxes(st.activeTab, own, shell);
    const room = body.w - 2 * gap - kit.size.bar;
    const least = isNarrow() ? COLUMNS_MIN - 1 : COLUMNS_MIN;
    const count = Math.max(least, Math.min(boxes.length, Math.floor(room / COLUMN_W)));
    const wide = Math.floor((room - (count - 1) * gap) / count);
    const chars = Math.floor((wide - 2 * inner) / kit.charW());
    const ends: number[] = new Array(count).fill(0);

    if (drawnFor !== st.activeTab) kit.scrollTo(HELP_ID, 0);
    drawnFor = st.activeTab;
    drawn = boxes;
    // Each box goes under the shortest column, the first one leftmost
    const placed = boxes.map((box) => {
        const { rows, keyChars } = wrapBox(box, chars);
        const tall = rows.reduce((sum, row) => sum + Math.max(row.keys.length, row.what.length), 0);
        const at = ends.indexOf(Math.min(...ends));
        const top = ends[at];
        const high = title + tall * ROW_H + inner;
        ends[at] += high + gap;
        return { box, rows, keyChars, at, top, high };
    });
    const content = Math.max(...ends) + gap;

    mostScroll = Math.max(0, content - body.h);
    kit.fill(body, kit.theme.back);
    kit.scrollArea(HELP_ID, body, content, (area) => {
        for (const { box, rows, keyChars, at, top, high } of placed) {
            const rect = {
                x: area.x + gap + at * (wide + gap),
                y: area.y + gap + top,
                w: wide,
                h: high,
            };
            const pane = kit.pane(`help:${box.title}`, rect, box.title);
            let y = pane.body.y;
            for (const row of rows) {
                row.keys.forEach((text, line) =>
                    kit.print(text, pane.body.x, y + line * ROW_H, kit.theme.text),
                );
                row.what.forEach((text, line) =>
                    kit.print(
                        text,
                        pane.body.x + keyChars * kit.charW(),
                        y + line * ROW_H,
                        kit.theme.textDim,
                    ),
                );
                y += Math.max(row.keys.length, row.what.length) * ROW_H;
            }
        }
    });
    const { pressed } = kit.pane('helpHead', bar, `ALL KEYS · ${TAB_NAMES[st.activeTab]}`, {
        after: [
            { id: 'tour', label: 'BACK TO THE TOUR', key: 'K' },
            { id: 'close', label: 'CLOSE', key: 'Esc' },
        ],
    });
    if (pressed === 'tour') st.helpKeys = false;
    if (pressed === 'close') st.helpOverlay = false;
}
