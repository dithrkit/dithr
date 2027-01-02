// ─── Going to a thing ────────────────────────────────────────────────────────
//
// Show a thing of the project on its tab, with it chosen: what GO TO and the
// way back go there with. Each says whether it went: one that could not has
// said why on the status bar.

import { openFile } from './buffer.js';
import { TAB_CODE, TAB_FONT, TAB_MUSIC, TAB_SCENE, TAB_SFX, TAB_SPRITES } from './config.js';
import { chooseFont } from './font_data.js';
import { choosePattern } from './music_play.js';
import { goTo } from './outline_pane.js';
import { showScene } from './scene_files.js';
import { chooseSfx, settleSfx } from './sfx_data.js';
import { stopSfx } from './sfx_play.js';
import { showTab } from './shell.js';
import { showSprite } from './sprite_editor.js';
import { st } from './state.js';

/** Show a file in the code, at a line, or as it was with -1. */
export function goCode(path: string, line: number): boolean {
    showTab(TAB_CODE);
    if (path !== st.fname) openFile(path);
    // A file that could not be read is said so on the bar
    if (st.fname !== path) return false;
    if (line >= 0) goTo(line);
    return true;
}

/** Show a scene on the 3D tab, by its slot; false when it is not loaded, or the one shown could not be saved. */
export function goScene(slot: number): boolean {
    if (!showScene(slot)) return false;
    showTab(TAB_SCENE);
    return true;
}

/** Choose a sound on the SFX tab. */
export function goSound(slot: number): boolean {
    showTab(TAB_SFX);
    if (slot === st.sfxSel) return true;
    settleSfx();
    stopSfx();
    chooseSfx(slot);
    return true;
}

/** Choose a pattern on the MUSIC tab. */
export function goPattern(at: number): boolean {
    showTab(TAB_MUSIC);
    choosePattern(at);
    return true;
}

/** Choose a sprite on the SPRITES tab. */
export function goSprite(index: number): boolean {
    showTab(TAB_SPRITES);
    // As big a block as the tab has chosen
    showSprite(index, st.sprSizeW, st.sprSizeH);
    return true;
}

/** Show a font on the FONT tab. */
export function goFont(path: string): boolean {
    // A font with changes that could not be saved stays shown, and says why
    if (!chooseFont(path)) return false;
    showTab(TAB_FONT);
    return true;
}
