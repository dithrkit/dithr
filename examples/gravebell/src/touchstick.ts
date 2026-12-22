// Touch stick: an on-screen thumbstick for phones and tablets, built on the
// engine's `touch` API. It floats: a finger that goes down inside the stick's
// area becomes its centre, and dragging away from there steers. Dragging
// past the rim pulls the centre along, so a thumb that drifts keeps working.
//
// Nothing here is special to Gravebell: it is Lamplighter's stick, copied. To use it in another game, copy
// this file, call updateStick() once a frame and drawStick() last in _draw().

export interface TouchStick {
    // The area a finger must go down in to take the stick, in screen pixels.
    // Fingers in the black bars around a letterboxed game report positions
    // past the screen's edges, so use -Infinity or Infinity for a side that
    // should reach into the bars.
    left: number;
    top: number;
    right: number;
    bottom: number;
    radius: number;
    deadZone: number; // share of the radius that counts as no input

    // The finger's slot in `touch`, or -1 when no finger holds the stick
    slot: number;
    centreX: number;
    centreY: number;
    knobX: number;
    knobY: number;

    // The direction, each axis from -1 to 1, and its length at most 1
    x: number;
    y: number;
}

export function createStick(
    left: number,
    top: number,
    right: number,
    bottom: number,
    radius = 16,
    deadZone = 0.2,
): TouchStick {
    return {
        left,
        top,
        right,
        bottom,
        radius,
        deadZone,
        slot: -1,
        centreX: 0,
        centreY: 0,
        knobX: 0,
        knobY: 0,
        x: 0,
        y: 0,
    };
}

/** Follow the finger holding the stick, or take a new one that goes down in its area. */
export function updateStick(stick: TouchStick): void {
    if (stick.slot >= 0 && !touch.active(stick.slot)) releaseStick(stick);

    if (stick.slot < 0) {
        for (let i = 0; i < touch.MAX_FINGERS; i++) {
            if (!touch.pressed(i) || !inArea(stick, touch.x(i), touch.y(i))) continue;
            stick.slot = i;
            stick.centreX = touch.x(i);
            stick.centreY = touch.y(i);
            break;
        }
        if (stick.slot < 0) return;
    }

    let dx = touch.x(stick.slot) - stick.centreX;
    let dy = touch.y(stick.slot) - stick.centreY;
    let len = Math.sqrt(dx * dx + dy * dy);
    if (len > stick.radius) {
        // Pull the centre after the finger
        stick.centreX += (dx / len) * (len - stick.radius);
        stick.centreY += (dy / len) * (len - stick.radius);
        dx = (dx / len) * stick.radius;
        dy = (dy / len) * stick.radius;
        len = stick.radius;
    }
    stick.knobX = stick.centreX + dx;
    stick.knobY = stick.centreY + dy;

    const strength = len / stick.radius;
    if (strength < stick.deadZone || len === 0) {
        stick.x = 0;
        stick.y = 0;
        return;
    }
    // Rescale so the push starts from 0 at the edge of the dead zone
    const scaled = (strength - stick.deadZone) / (1 - stick.deadZone);
    stick.x = (dx / len) * scaled;
    stick.y = (dy / len) * scaled;
}

/** Let go of the finger, as when the game changes mode. */
export function releaseStick(stick: TouchStick): void {
    stick.slot = -1;
    stick.x = 0;
    stick.y = 0;
}

/** Whether a finger holds the stick. */
export function stickHeld(stick: TouchStick): boolean {
    return stick.slot >= 0;
}

/**
 * Draw the stick in screen pixels while a finger holds it. Call it with the
 * camera at (0, 0). A centre in the black bars beside the game is drawn
 * just inside the screen, so the stick stays visible.
 */
export function drawStick(
    stick: TouchStick,
    screenW: number,
    screenH: number,
    rimColour: number,
    knobColour: number,
): void {
    if (stick.slot < 0) return;
    const r = stick.radius;
    const cx = math.flr(math.clamp(stick.centreX, r + 1, screenW - r - 2));
    const cy = math.flr(math.clamp(stick.centreY, r + 1, screenH - r - 2));
    const kx = math.flr(cx + stick.knobX - stick.centreX);
    const ky = math.flr(cy + stick.knobY - stick.centreY);
    gfx.circ(cx, cy, r, rimColour);
    gfx.circfill(kx, ky, math.flr(r * 0.4), knobColour);
    gfx.circ(kx, ky, math.flr(r * 0.4), rimColour);
}

function inArea(stick: TouchStick, x: number, y: number): boolean {
    return x >= stick.left && x < stick.right && y >= stick.top && y < stick.bottom;
}
