// The part of the screen the game is on. The game fills whatever it is shown on ("expand" in
// cart.json), and has two layouts:
//
//   wide     480x270, in the middle of the screen. A room fits across it
//   upright  a phone held upright: as tall as the screen, and less wide than a room, whose view
//            follows the apprentice (see room.ts). The status strip has two rows, and what is said
//            and a finger's controls are under the room
//
// Everything is drawn from the stage's corner, which `onStage` moves the camera to.

/** A room of the map in pixels: as wide as the stage is at most, and as tall as what shows of it. */
export const ROOM_W = 480;
export const ROOM_H = 240;

export const stage = {
    /** Where it is on the screen. */
    x: 0,
    y: 0,
    w: 480,
    h: 270,
    /** Whether it is the upright one. */
    upright: false,
    /** How tall the status strip is. The room is drawn under it. */
    hud: 30,
};

let screenW = 480;
let screenH = 270;

/** Read the screen's size. Returns whether it is another one, as when a phone was turned. */
export function updateStage(): boolean {
    const w = sys.width();
    const h = sys.height();
    if (w === screenW && h === screenH) return false;
    screenW = w;
    screenH = h;
    stage.upright = h > w;
    stage.w = Math.min(w, ROOM_W);
    stage.h = stage.upright ? h : 270;
    stage.x = math.flr((w - stage.w) / 2);
    stage.y = math.flr((h - stage.h) / 2);
    stage.hud = stage.upright ? 56 : 30;
    return true;
}

/** Where the room ends, down the stage. */
export function roomFoot(): number {
    return stage.hud + ROOM_H;
}

/** Draw on the stage, and nowhere beside it, with a pixel of the stage at the camera's corner. */
export function onStage(x = 0, y = 0): void {
    gfx.camera(x - stage.x, y - stage.y);
    clipStage(0, 0, stage.w, stage.h);
}

/** Draw only in a part of the stage. */
export function clipStage(x: number, y: number, w: number, h: number): void {
    gfx.clip(stage.x + x, stage.y + y, w, h);
}
