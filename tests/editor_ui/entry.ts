// Entry of the editor bundle that test_editor_ui loads: the editor (packages/editor)
// itself, with two things added for the test to read.
//
// `st` is the editor's state and `config` its constants, with the text
// measures of the font it draws in. `areas` holds the rect of every area the editor
// asked ui.press about, by id, so that the test can aim the pointer at the
// palette or the map without knowing the layout. `consoleEntries` lists the
// console panel's messages, `conflictOpen` tells whether the editor asks
// about a file changed on disk, and `newColorsOpen` whether it asks about a
// reloaded PNG sheet's new colours. `settings` is the editor's settings module,
// `setEditorNumber` its edit of cart.json, and `openFile` opens a code file.
// `sheetStrip` is the sheet strip of the sprite and map tabs, `toolbar` their tool buttons,
// `hints` the hint line of the status bar.
// `currentLevelFile` and `reserveLevelFile` are the level files of the map editor,
// `engineLevelName` a level's name as the engine keeps it. `UNDO_MAX_SLOTS` is the
// bound of a code file's undo history.

import { UNDO_MAX_SLOTS, openFile } from "../../packages/editor/src/buffer.js";
import * as config from "../../packages/editor/src/config.js";
import { consoleEntries } from "../../packages/editor/src/console_panel.js";
import {
    currentLevelFile,
    engineLevelName,
    reserveLevelFile,
} from "../../packages/editor/src/levels.js";
import { setEditorNumber } from "../../packages/editor/src/json_edit.js";
import { musNames } from "../../packages/editor/src/music_editor.js";
import { files } from "../../packages/editor/src/project.js";
import { loadSfxFromDisk } from "../../packages/editor/src/sfx_editor.js";
import { settleSprites } from "../../packages/editor/src/sprite_editor.js";
import { newColorsOpen } from "../../packages/editor/src/palette.js";
import { conflictOpen } from "../../packages/editor/src/save.js";
import * as hints from "../../packages/editor/src/hint.js";
import * as settings from "../../packages/editor/src/settings.js";
import * as sheetStrip from "../../packages/editor/src/sheet_strip.js";
import { palGrid } from "../../packages/editor/src/sprite_editor.js";
import { st } from "../../packages/editor/src/state.js";
import * as toolbar from "../../packages/editor/src/toolbar.js";

export * from "../../packages/editor/src/main.js";

const areas: Record<string, DithrRect> = {};
const press = ui.press;

ui.press = (...args: Parameters<typeof press>) => {
    areas[args[0]] = args[1];
    return press(...args);
};

Object.assign(globalThis, {
    st,
    areas,
    config,
    settings,
    sheetStrip,
    palGrid,
    toolbar,
    hints,
    consoleEntries,
    conflictOpen,
    newColorsOpen,
    openFile,
    currentLevelFile,
    engineLevelName,
    UNDO_MAX_SLOTS,
    reserveLevelFile,
    setEditorNumber,
    settleSprites,
    musNames,
    files,
    loadSfxFromDisk,
});
