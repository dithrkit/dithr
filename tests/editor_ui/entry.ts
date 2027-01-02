// Entry of the editor bundle that test_editor_ui loads: the editor (packages/editor)
// itself, with two things added for the test to read.
//
// `st` is the editor's state and `config` its constants, with the text
// measures of the font it draws in. `areas` holds the rect of every area the editor
// asked ui.press about, by id, so that the test can aim the pointer at the
// palette or the map without knowing the layout. `consoleEntries` lists the
// console's messages, `consoleFollows` tells whether its list stays at the
// newest, `consoleRows` gives the rows it drew, `dropEditorLines` takes the editor's lines away, and `gameErrors` counts the game's errors,
// `panelFilter` is what the panel's pages list (panel_filter.ts), `perfPage` the PERFORMANCE page (perf_page.ts), `limitsPage` the LIMITS page (limits_page.ts), `limits` what it counts (limits.ts) and `limitRules` how it says it (limit_rules.ts), `usesPage` the USES page (uses_page.ts), `themes` the theme in use (themes.ts), `themeFiles` your own themes (theme_files.ts), `problems` is the list of what builds and checks found wrong
// (problems.ts), `game` the GAME tab (game.ts), `filesPane` the code tab's tree of files (files_pane.ts), `outlinePane` the outline under it (outline_pane.ts), `gotoPop` the GO TO pop-up (goto_pop.ts), `wayBack` BACK and FORWARD (way_back.ts), `conflictOpen` tells whether the editor asks
// about a file changed on disk, and `newColorsOpen` whether it asks about a
// reloaded PNG sheet's new colours. `settings` is the editor's settings module,
// `setEditorNumber` its edit of cart.json (`jsonEdit` the module), `cartForm` what the settings' CART page holds (cart_form.ts), `cartPage` the page (cart_page.ts), `cartExport` what its EXPORT pane asks for (cart_export.ts), `cartButtons` the game's buttons on it (cart_buttons.ts), `cartWeb` its web page (cart_web.ts), `openFile` opens a code file and `closeFile` closes one.
// `live` is what tells that an asset was edited (live.ts), for a test that changes one from outside,
// `sheetStrip` is the sheet of the sprite and map tabs,
// `hints` the status bar: the hint, and what it showed; `status` and `statusError` say news and errors on it. `musLayout` is where things are on the Music tab, `musSong` how its patterns go on, `sfxData` is the sounds (sfx_data.ts), `sfxLayout` and `sfxView` where the notes are, `fontData`, `fonts`, `fontLayout` and `fontView` are the FONT tab's, `shownNewFont` its pop-up for a new one, `shownAdd` the one that adds letters, `fontUsed` those that the code uses, `fold` which side columns are folded away (fold.ts), `paneWidth` how wide they are (pane_width.ts), `tabAsk` what a tab asks (tab_ask.ts), `shownColour` and `shownRemoval` what the colour pop-ups have, `shownFlagNames` the pop-up of the flags' names, `shownWave` the pop-up that draws a wave, `flags` the flags as text (flags.ts), `flagText` those of the tiles painted with, and
// `mapFiles` what is done to the project's maps (map_files.ts). `mapHist` is the map's undo history, and
// `mapTiles` what the two buttons paint (map_tiles.ts), `mapObjects` the object tool (map_objects.ts).
// `sceneEditor`, `sceneView`, `sceneFiles`, `sceneFlats`, `sceneBlocks`, `sceneParts`, `sceneSelect`, `sceneWalk` and `sceneObjects` are the 3D tab's
// modules, `sceneShell` its layout,
// `sceneHist` its undo history and `clearSceneHistory` forgets that, `gameShades` the light the view has from the game, and `shownSizes` the pop-up that asks for a size in three directions.
// `completion` is the list of names under the caret, `completionAt` where it was drawn (complete_list.ts),
// and `callHint` the arguments of the call the caret is in (call_hint.ts). `apiShown` is what the API HELP column shows (api_pane.ts).
// `currentLevelFile` and `reserveLevelFile` are the level files of the map editor,
// `startOfShown` and `startRow` the map the game starts on, `engineLevelName` a level's name as the engine keeps it. `UNDO_MAX_SLOTS` is the
// bound of a code file's undo history. `tourShown` is the help's tour as it was last drawn, `failedText` what the status bar says of a save that failed, `somethingToSave` whether SAVE ALL has anything to save. `uikit` is the editor's control kit and
// `kitScene` a screen of its controls (kit_scene.ts), shown in place of the
// editor while `kitScene.on` is set.

import { apiShown } from "../../packages/editor/src/api_pane.js";
import { callHint } from "../../packages/editor/src/call_hint.js";
import { completion, completionAt } from "../../packages/editor/src/complete_list.js";
import { codeMarks } from "../../packages/editor/src/code_marks.js";
import { UNDO_MAX_SLOTS, closeFile, openFile, textHash } from "../../packages/editor/src/buffer.js";
import * as config from "../../packages/editor/src/config.js";
import {
    clearConsole,
    consoleEntries,
    consoleFollows,
    consoleRows,
    dropEditorLines,
    gameErrors,
} from "../../packages/editor/src/console_panel.js";
import {
    currentLevelFile,
    engineLevelName,
    reserveLevelFile,
    resetLevelFiles,
    startOfShown,
    startRow,
} from "../../packages/editor/src/levels.js";
import * as cartButtons from "../../packages/editor/src/cart_buttons.js";
import * as cartWeb from "../../packages/editor/src/cart_web.js";
import * as cartForm from "../../packages/editor/src/cart_form.js";
import * as cartExport from "../../packages/editor/src/cart_export.js";
import * as cartPage from "../../packages/editor/src/cart_page.js";
import { setEditorNumber } from "../../packages/editor/src/json_edit.js";
import * as jsonEdit from "../../packages/editor/src/json_edit.js";
import { musNames, saveMusToDisk } from "../../packages/editor/src/music_data.js";
import * as musLayout from "../../packages/editor/src/music_layout.js";
import * as musSong from "../../packages/editor/src/music_song.js";
import { files, loadProjectFiles } from "../../packages/editor/src/project.js";
import * as sfxData from "../../packages/editor/src/sfx_data.js";
import * as soundNames from "../../packages/editor/src/sound_names.js";
import * as sfxLayout from "../../packages/editor/src/sfx_layout.js";
import * as sfxView from "../../packages/editor/src/sfx_view.js";
import {
    onionUnder,
    settleSprites,
    saveSheetToDisk,
} from "../../packages/editor/src/sprite_editor.js";
import { newColorsOpen } from "../../packages/editor/src/palette.js";
import * as problems from "../../packages/editor/src/problems.js";
import * as panelFilter from "../../packages/editor/src/panel_filter.js";
import * as perfPage from "../../packages/editor/src/perf_page.js";
import * as limitsPage from "../../packages/editor/src/limits_page.js";
import * as limits from "../../packages/editor/src/limits.js";
import * as limitRules from "../../packages/editor/src/limit_rules.js";
import * as usesPage from "../../packages/editor/src/uses_page.js";
import * as themes from "../../packages/editor/src/themes.js";
import * as themeFiles from "../../packages/editor/src/theme_files.js";
import { codeSaved, conflictOpen, somethingToSave } from "../../packages/editor/src/save.js";
import { failedText } from "../../packages/editor/src/save_fail.js";
import * as filesPane from "../../packages/editor/src/files_pane.js";
import * as outlinePane from "../../packages/editor/src/outline_pane.js";
import * as gotoPop from "../../packages/editor/src/goto_pop.js";
import * as wayBack from "../../packages/editor/src/way_back.js";
import { codeShell } from "../../packages/editor/src/layout.js";
import { mapShell } from "../../packages/editor/src/map_layout.js";
import * as searchPane from "../../packages/editor/src/search_pane.js";
import * as game from "../../packages/editor/src/game.js";
import * as fontData from "../../packages/editor/src/font_data.js";
import * as fontLayout from "../../packages/editor/src/font_layout.js";
import * as fontPanes from "../../packages/editor/src/font_panes.js";
import * as fontUsed from "../../packages/editor/src/font_used.js";
import * as fontView from "../../packages/editor/src/font_view.js";
import { shownAdd } from "../../packages/editor/src/font_add.js";
import { shownNewFont } from "../../packages/editor/src/font_new.js";
import * as fold from "../../packages/editor/src/fold.js";
import * as paneWidth from "../../packages/editor/src/pane_width.js";
import * as fonts from "../../packages/editor/src/fonts.js";
import * as fileio from "../../packages/editor/src/fileio.js";
import * as fileOps from "../../packages/editor/src/file_ops.js";
import * as labelArt from "../../packages/editor/src/label_art.js";
import * as tabAsk from "../../packages/editor/src/tab_ask.js";
import { shownWave } from "../../packages/editor/src/wave_editor.js";
import { shownFlagNames } from "../../packages/editor/src/flag_names.js";
import * as flags from "../../packages/editor/src/flags.js";
import { shownColour } from "../../packages/editor/src/color_picker.js";
import { shownRemoval } from "../../packages/editor/src/color_remove.js";
import { mapHist } from "../../packages/editor/src/map_history.js";
import { whereText } from "../../packages/editor/src/map_rooms.js";
import * as mapFlags from "../../packages/editor/src/map_flags.js";
import * as mapObjects from "../../packages/editor/src/map_objects.js";
import { flagText } from "../../packages/editor/src/map_panes.js";
import * as mapTiles from "../../packages/editor/src/map_tiles.js";
import * as mapView from "../../packages/editor/src/map_view.js";
import { gameShades } from "../../packages/editor/src/game_shades.js";
import * as sceneBlocks from "../../packages/editor/src/scene_blocks.js";
import * as sceneEditor from "../../packages/editor/src/scene_editor.js";
import * as sceneFiles from "../../packages/editor/src/scene_files.js";
import * as sceneFlats from "../../packages/editor/src/scene_flats.js";
import { clearSceneHistory, sceneHist } from "../../packages/editor/src/scene_history.js";
import * as sceneObjects from "../../packages/editor/src/scene_objects.js";
import * as sceneParts from "../../packages/editor/src/scene_parts.js";
import * as sceneSelect from "../../packages/editor/src/scene_select.js";
import { sceneShell } from "../../packages/editor/src/scene_layout.js";
import { shownSizes } from "../../packages/editor/src/scene_new.js";
import * as sceneView from "../../packages/editor/src/scene_view.js";
import * as sceneWalk from "../../packages/editor/src/scene_walk.js";
import * as live from "../../packages/editor/src/live.js";
import { saveMapToDisk } from "../../packages/editor/src/map_editor.js";
import * as mapFiles from "../../packages/editor/src/map_files.js";
import * as help from "../../packages/editor/src/help.js";
import { tourShown } from "../../packages/editor/src/editui/tour.js";
import * as hints from "../../packages/editor/src/hint.js";
import { status, statusError } from "../../packages/editor/src/helpers.js";
import * as settings from "../../packages/editor/src/settings.js";
import * as sheetStrip from "../../packages/editor/src/sheet_strip.js";
import { palGrid } from "../../packages/editor/src/sprite_layout.js";
import { st } from "../../packages/editor/src/state.js";
import * as uikit from "../../packages/sdk/uikit/index.js";
import { _draw as editorDraw, _update as editorUpdate } from "../../packages/editor/src/main.js";
import { drawKitScene, kitScene } from "./kit_scene.js";

export * from "../../packages/editor/src/main.js";

// The kit's screen takes the editor's place: the editor asks about its areas
// in its update, and would take the presses meant for the controls
export function _update(dt: number): void {
    if (!kitScene.on) editorUpdate(dt);
}

export function _draw(): void {
    if (!kitScene.on) {
        editorDraw();
        return;
    }
    dev.layer("ui");
    gfx.clip();
    drawKitScene();
}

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
    help,
    tourShown,
    hints,
    status,
    statusError,
    problems,
    game,
    filesPane,
    outlinePane,
    gotoPop,
    wayBack,
    searchPane,
    codeMarks,
    apiShown,
    callHint,
    completion,
    completionAt,
    codeShell,
    mapShell,
    clearConsole,
    consoleEntries,
    consoleFollows,
    consoleRows,
    dropEditorLines,
    gameErrors,
    panelFilter,
    perfPage,
    limitsPage,
    limits,
    limitRules,
    usesPage,
    themes,
    themeFiles,
    codeSaved,
    conflictOpen,
    failedText,
    somethingToSave,
    newColorsOpen,
    openFile,
    closeFile,
    textHash,
    currentLevelFile,
    startOfShown,
    startRow,
    engineLevelName,
    UNDO_MAX_SLOTS,
    reserveLevelFile,
    setEditorNumber,
    jsonEdit,
    cartButtons,
    cartWeb,
    cartForm,
    cartExport,
    cartPage,
    settleSprites,
    onionUnder,
    musNames,
    saveMusToDisk,
    files,
    loadProjectFiles,
    resetLevelFiles,
    saveMapToDisk,
    saveSheetToDisk,
    loadSfxFromDisk: sfxData.loadSfxFromDisk,
    musLayout,
    musSong,
    sfxData,
    soundNames,
    sfxLayout,
    sfxView,
    uikit,
    fontData,
    fontLayout,
    fontPanes,
    fontUsed,
    fontView,
    fonts,
    fold,
    paneWidth,
    shownAdd,
    shownNewFont,
    fileio,
    fileOps,
    tabAsk,
    labelArt,
    shownColour,
    shownRemoval,
    shownFlagNames,
    shownWave,
    flags,
    flagText,
    mapFiles,
    mapHist,
    mapObjects,
    mapTiles,
    mapView,
    gameShades,
    sceneBlocks,
    sceneEditor,
    sceneFiles,
    sceneFlats,
    clearSceneHistory,
    sceneHist,
    sceneObjects,
    sceneParts,
    sceneSelect,
    sceneShell,
    sceneView,
    sceneWalk,
    shownSizes,
    live,
    whereText,
    mapFlags,
    kitScene,
});
