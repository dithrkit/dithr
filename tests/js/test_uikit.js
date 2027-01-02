// ─── uikit — the editor's controls ───────────────────────────────────────────
//
// The kit itself (packages/sdk/uikit, bundled as `Uikit`) runs here on
// a stand-in for the engine: a pointer, a keyboard and a list of what was
// drawn. test_editor_ui presses the same controls in the real editor.

var __failures = 0;
var __tests = 0;

function assert(cond, msg) {
    __tests++;
    if (!cond) {
        __failures++;
        throw new Error("ASSERT: " + (msg || "assertion failed"));
    }
}

function assertEq(a, b, msg) {
    __tests++;
    if (a !== b) {
        __failures++;
        throw new Error(
            "ASSERT_EQ: " +
                JSON.stringify(a) +
                " !== " +
                JSON.stringify(b) +
                (msg ? " — " + msg : ""),
        );
    }
}

// ─── The stand-in engine ─────────────────────────────────────────────────────

var kit = Uikit;
var ptr = { x: -100, y: -100, down: false, was: false, clicks: 1, right: false, rightWas: false };
var holder = null; // the id the left button went down on
var taken = false; // a rect took this frame's press
var asked = {}; // the ids ui.press was asked about this frame
var drawn = []; // this frame's drawing: [what, ...arguments]
var typing = []; // what ui.textField is given, a frame each: { text, clear, enter, esc }
var typed = null; // this frame's, once ui.textField has asked for it
var groups = []; // the rects of ui.groupPush, the innermost last
var clipped = null; // the rect of gfx.clip, or null for the whole screen
var wheel = 0; // this frame's wheel, in notches
var wheelTaken = false;
var board = ""; // the clipboard
var keysDown = {};
var keysHit = {};

var lineH = 9; // how tall a line of the font in use is
var spare = 0; // the space after a letter, which the width of a text leaves out at its end
var narrow = 6; // how wide its i and l are; every other letter is 6 wide

var gfx = {
    textWidth: function (text) {
        // Asked thousands of times: the letters are only counted where it matters
        var thin = narrow === 6 ? 0 : (text.match(/[il]/g) || []).length;
        return text.length * 6 - thin * (6 - narrow) - (text ? spare : 0);
    },
    textHeight: function () {
        return lineH;
    },
    print: function (text, x, y, col) {
        drawn.push(["print", text, x, y, col]);
    },
    rectfill: function (x0, y0, x1, y1, col) {
        drawn.push(["fill", x0, y0, x1, y1, col]);
    },
    rect: function (x0, y0, x1, y1, col) {
        drawn.push(["edge", x0, y0, x1, y1, col]);
    },
    line: function (x0, y0, x1, y1, col) {
        drawn.push(["line", x0, y0, x1, y1, col]);
    },
    pset: function (x, y, col) {
        drawn.push(["pset", x, y, col]);
    },
    clip: function (x, y, w, h) {
        clipped = arguments.length === 0 ? null : { x: x, y: y, w: w, h: h };
    },
    fillp: function (pattern) {
        drawn.push(["fillp", pattern]);
    },
};

var mouse = {
    LEFT: 0,
    RIGHT: 1,
    MIDDLE: 2,
    x: function () {
        return ptr.x;
    },
    y: function () {
        return ptr.y;
    },
    btn: function (button) {
        return (button || 0) === 0 && ptr.down;
    },
    btnp: function (button) {
        if (button === 1) return ptr.right && !ptr.rightWas;
        return (button || 0) === 0 && ptr.down && !ptr.was;
    },
    wheel: function () {
        return wheel;
    },
};

var key = {
    LEFT: 1,
    RIGHT: 2,
    ESCAPE: 3,
    ENTER: 4,
    LSHIFT: 5,
    RSHIFT: 6,
    UP: 7,
    DOWN: 8,
    TAB: 9,
    BACKSPACE: 10,
    DELETE: 11,
    HOME: 12,
    END: 13,
    PAGEUP: 14,
    PAGEDOWN: 15,
    LCTRL: 16,
    RCTRL: 17,
    LGUI: 18,
    RGUI: 19,
    A: 20,
    C: 21,
    V: 22,
    X: 23,
    LALT: 24,
    RALT: 25,
    K: 26,
    L: 27,
    btn: function (code) {
        return !!keysDown[code];
    },
    btnp: function (code) {
        return !!keysHit[code];
    },
    btnr: function (code) {
        return !!keysHit[code];
    },
};

/** How many frames were drawn. */
var frames = 0;

var sys = {
    width: function () {
        return 960;
    },
    height: function () {
        return 500;
    },
    clipboardGet: function () {
        return board;
    },
    clipboardSet: function (text) {
        board = text;
    },
    frame: function () {
        return frames;
    },
};

/** Whether a point is in a rect. */
function within(x, y, rect) {
    return x >= rect.x && y >= rect.y && x < rect.x + rect.w && y < rect.y + rect.h;
}

var ui = {
    rect: function (x, y, w, h) {
        return { x: x, y: y, w: w, h: h };
    },
    // The engine's rule: a press belongs to the first rect asked that the
    // pointer is on, until the button comes up
    press: function (id, rect) {
        // A rect inside a group can only be hit where the group shows it
        var inside =
            within(ptr.x, ptr.y, rect) &&
            (groups.length === 0 || within(ptr.x, ptr.y, groups[groups.length - 1]));
        var res = {
            hover: false,
            held: false,
            pressed: false,
            released: false,
            clicked: false,
            x: ptr.x - rect.x,
            y: ptr.y - rect.y,
            dragX: 0,
            dragY: 0,
            clicks: 0,
        };
        asked[id] = true;
        if (holder === null && ptr.down && !ptr.was && inside && !taken) {
            holder = id;
            taken = true;
            res.pressed = true;
            res.clicks = ptr.clicks;
            ptr.startX = ptr.x;
            ptr.startY = ptr.y;
        }
        if (holder === id) {
            res.dragX = ptr.x - ptr.startX;
            res.dragY = ptr.y - ptr.startY;
            if (ptr.down) {
                res.held = true;
            } else {
                res.released = true;
                res.clicked = inside;
                holder = null;
            }
        }
        res.hover = inside && (holder === null || holder === id);
        return res;
    },
    groupPush: function (rect) {
        groups.push(rect);
        return true;
    },
    groupPop: function () {
        groups.pop();
    },
    // The wheel moves the first area asked that the pointer is in; the bar is drawn only
    scroll: function (id, view, pos, opts) {
        var most = Math.max(0, opts.content - opts.size);
        var tall;
        if (wheel !== 0 && !wheelTaken && most > 0 && within(ptr.x, ptr.y, view)) {
            wheelTaken = true;
            pos += wheel * opts.step;
        }
        pos = Math.max(0, Math.min(most, pos));
        if (most === 0 || !opts.bar) return { pos: pos, max: most, thumb: null, dragging: false };
        tall = Math.max(opts.minThumb, Math.floor((opts.bar.h * opts.size) / opts.content));
        return {
            pos: pos,
            max: most,
            thumb: {
                x: opts.bar.x,
                y: opts.bar.y + Math.round(((opts.bar.h - tall) * pos) / most),
                w: opts.bar.w,
                h: tall,
            },
            dragging: false,
        };
    },
    // What is typed goes in at the caret, and the keys that edit work as the engine's do
    textField: function (text, opts) {
        var input;
        var out = text;
        var caret;
        if (typed === null) typed = typing.shift() || {};
        input = typed;
        opts = opts || {};
        caret = opts.caret === undefined ? text.length : Math.min(opts.caret, text.length);
        if (input.clear) {
            out = "";
            caret = 0;
        }
        (input.text || "").split("").forEach(function (ch) {
            if (opts.allow && opts.allow.indexOf(ch) < 0) return;
            if (opts.max !== undefined && out.length >= opts.max) return;
            out = out.slice(0, caret) + ch + out.slice(caret);
            caret++;
        });
        if (keysHit[key.LEFT]) caret = Math.max(0, caret - 1);
        if (keysHit[key.RIGHT]) caret = Math.min(out.length, caret + 1);
        if (keysHit[key.HOME]) caret = 0;
        if (keysHit[key.END]) caret = out.length;
        if (keysHit[key.BACKSPACE] && caret > 0) {
            out = out.slice(0, caret - 1) + out.slice(caret);
            caret--;
        }
        if (keysHit[key.DELETE]) out = out.slice(0, caret) + out.slice(caret + 1);
        return {
            text: out,
            caret: caret,
            changed: out !== text,
            submitted: !!input.enter || !!keysHit[key.ENTER],
            cancelled: !!input.esc || !!keysHit[key.ESCAPE],
        };
    },
};

/** Run a frame of controls; what `scene` gives back. */
function frame(scene) {
    var out;
    taken = false;
    wheelTaken = false;
    typed = null;
    drawn = [];
    frames++;
    kit.begin();
    asked = {};
    out = scene();
    kit.end();
    // A hold on a rect that is no longer asked about ends when the button is up
    if (holder !== null && !ptr.down && !asked[holder]) holder = null;
    ptr.was = ptr.down;
    ptr.rightWas = ptr.right;
    keysHit = {};
    wheel = 0;
    return out;
}

/** Move the pointer, and say whether the button is down. */
function point(x, y, down) {
    ptr.x = x;
    ptr.y = y;
    ptr.down = !!down;
}

/** Press and let go at a point, over two frames; what the first frame gave back. */
function click(x, y, scene) {
    var out;
    point(x, y, true);
    out = frame(scene);
    point(x, y, false);
    frame(scene);
    return out;
}

/** The colour of the first fill this frame that covers a point. */
function fillAt(x, y) {
    var found = -1;
    drawn.forEach(function (op) {
        if (op[0] === "fill" && x >= op[1] && y >= op[2] && x <= op[3] && y <= op[4]) found = op[5];
    });
    return found;
}

/** The text printed this frame, joined. */
function printed() {
    return drawn
        .filter(function (op) {
            return op[0] === "print";
        })
        .map(function (op) {
            return op[1];
        })
        .join("|");
}

var T = kit.theme;
var R = ui.rect(10, 10, 60, 14);

// ─── Text ────────────────────────────────────────────────────────────────────

(function () {
    assertEq(kit.textW("abcd"), 24);
    assertEq(kit.cutText("lamp", 24), "lamp", "text that fits is not cut");
    assertEq(kit.cutText("2 oil refill station", 96), "2 oil refill st…");
    assertEq(kit.cutText("oil refill", 30), "oil…", "no space is left before the mark");
    assertEq(kit.cutText("lamp", 3), "");
    assertEq(kit.wrapText("one two three", 7).join("/"), "one two/three");
    assertEq(kit.wrapText("a\nb", 9).join("/"), "a/b");
    assertEq(kit.wrapText("abcdefghij", 4).join("/"), "abcd/efgh/ij", "a long word is broken");
    // The capitals, 6 tall from row 1, are centred in a row of 14
    assertEq(kit.textMid(10, 14), 13);

    // The kit's own marks are drawn, not printed: the font does not hold them
    frame(function () {
        kit.print("A · B…", 0, 0, 7);
    });
    assertEq(printed(), "A | B");
    assertEq(
        drawn.filter(function (op) {
            return op[0] === "pset";
        }).length,
        3,
    );
})();

// ─── Button ──────────────────────────────────────────────────────────────────

(function () {
    var scene = function (opts) {
        return function () {
            return kit.button("b", R, "SAVE", opts);
        };
    };
    var res;

    point(200, 200);
    res = frame(scene());
    assert(!res.hover && !res.pressed);
    assertEq(fillAt(12, 12), T.raised);
    assertEq(printed(), "SAVE");
    // Its text is centred: 24 wide in 60
    assertEq(drawn[drawn.length - 1][2], 10 + 18);

    point(12, 12);
    res = frame(scene());
    assert(res.hover && !res.pressed);
    assertEq(fillAt(12, 12), T.over);

    point(12, 12, true);
    res = frame(scene());
    assert(res.pressed && res.held, "it acts when the button goes down");
    assertEq(fillAt(12, 12), T.held);
    res = frame(scene());
    assert(!res.pressed && res.held, "a press is one frame");
    point(12, 12, false);
    res = frame(scene());
    assert(res.clicked && !res.held);

    // On, accent and danger have their own colours
    point(200, 200);
    frame(scene({ on: true }));
    assertEq(fillAt(12, 12), T.on);
    frame(scene({ kind: "accent" }));
    assertEq(fillAt(12, 12), T.ok);
    frame(scene({ kind: "danger" }));
    assertEq(fillAt(12, 12), T.raised);
    point(12, 12);
    frame(scene({ kind: "danger" }));
    assertEq(fillAt(12, 12), T.error);

    // Disabled: dim, with a hover for its tip, and no press
    res = click(12, 12, scene({ disabled: true }));
    assert(res.hover && !res.pressed && !res.held && !res.clicked);
    frame(scene({ disabled: true }));
    assertEq(drawn[drawn.length - 1][4], T.textOff);

    // Its key can follow its label
    point(200, 200);
    frame(scene({ key: "F5", showKey: true }));
    assertEq(printed(), "SAVE | F5");
    assertEq(kit.buttonW("SAVE", { key: "F5", showKey: true }), 10 + 9 * 6);
    assertEq(kit.buttonW("SAVE"), 34);
    assertEq(kit.buttonW("SAVE", { icon: [[0, 0, 1]] }), 34 + 12 + 4);
    assertEq(kit.buttonW("", { icon: [[0, 0, 1]] }), 14);

    // A picture alone lies on its pane until the pointer comes
    frame(function () {
        kit.button("i", R, "", { icon: [[0, 0, 12]], name: "Pen" });
    });
    assertEq(fillAt(12, 12), -1);
    assertEq(drawn[0][5], T.textDim);
    point(12, 12);
    frame(function () {
        kit.button("i", R, "", { icon: [[0, 0, 12]], name: "Pen" });
    });
    assertEq(fillAt(12, 12), T.over);
    point(200, 200);
})();

// ─── Toggle, choice and check ────────────────────────────────────────────────

(function () {
    var on = false;
    var index = 0;
    var state = "mixed";
    var options = ["FIT", "1x", "2x"];
    var res;

    res = click(12, 12, function () {
        return kit.toggle("t", R, "MUTE", on);
    });
    assert(res.changed && res.value === true);
    res = click(12, 12, function () {
        return kit.toggle("t", R, "MUTE", true);
    });
    assert(res.changed && res.value === false);

    // FIT is 28 wide, a pixel, then 1x from 39 to 60
    assertEq(kit.choiceW(options), 28 + 1 + 22 + 1 + 22);
    res = click(45, 12, function () {
        return kit.choice("c", R, options, index);
    });
    assert(res.changed);
    assertEq(res.value, 1);
    index = res.value;
    frame(function () {
        kit.choice("c", R, options, index);
    });
    assertEq(fillAt(45, 12), T.on, "the option chosen is lit");
    assertEq(fillAt(12, 12), T.raised);
    res = click(45, 12, function () {
        return kit.choice("c", R, options, index);
    });
    assert(!res.changed, "the option chosen again changes nothing");
    res = click(45, 12, function () {
        return kit.choice("c", R, options, 0, { disabled: true });
    });
    assert(!res.changed);

    // A mixed box turns on, an on box off
    res = click(12, 12, function () {
        return kit.check("k", R, "ALL", state);
    });
    assert(res.changed && res.value === true);
    res = click(12, 12, function () {
        return kit.check("k", R, "ALL", true);
    });
    assert(res.changed && res.value === false);
    res = frame(function () {
        return kit.check("k", R, "ALL", "mixed");
    });
    assert(!res.changed && res.value === false, "mixed is not on");
    assertEq(kit.checkW("ALL"), 9 + 5 + 18);
})();

// ─── Stepper ─────────────────────────────────────────────────────────────────

(function () {
    var value = 5;
    var other = 3;
    var S = ui.rect(100, 10, kit.stepperW(3), 14); // minus 100..113, number 114..141, plus 142..155
    var S2 = ui.rect(100, 40, kit.stepperW(3), 14);
    var opts = { min: 0, max: 20 };
    var scene = function () {
        var res = kit.stepper("s", S, value, opts);
        value = res.value;
        return res;
    };
    var both = function () {
        scene();
        other = kit.stepper("o", S2, other, { min: 0, max: 99 }).value;
    };
    var idx;

    assertEq(kit.stepperW(3), 14 + 14 + 18 + 10);
    assertEq(kit.stepperW(2, "px"), 14 + 14 + 12 + 10 + 4 + 12);

    assert(click(145, 12, scene).changed);
    assertEq(value, 6);
    click(102, 12, scene);
    click(102, 12, scene);
    assertEq(value, 4);

    // Shift steps ten at a time, and the limits hold
    keysDown[key.LSHIFT] = true;
    click(145, 12, scene);
    assertEq(value, 14);
    click(145, 12, scene);
    assertEq(value, 20);
    keysDown = {};
    assert(!click(145, 12, scene).changed, "plus is off at the highest");
    frame(scene);
    assertEq(
        drawn.filter(function (op) {
            return op[0] === "line" && op[5] === T.textOff;
        }).length,
        5,
        "the plus is dim",
    );

    // Held, a button waits, then steps every few frames
    value = 10;
    point(102, 12, true);
    frame(scene);
    assertEq(value, 9);
    for (idx = 0; idx < kit.REPEAT_WAIT - 1; idx++) frame(scene);
    assertEq(value, 9);
    frame(scene);
    assertEq(value, 8);
    for (idx = 0; idx < kit.REPEAT_EVERY * 2; idx++) frame(scene);
    assertEq(value, 6);
    point(102, 12, false);
    frame(scene);
    frame(scene);
    assertEq(value, 6);

    // A press on the number lets one be typed: Enter keeps it, within the limits
    click(120, 12, scene);
    assertEq(kit.focus(), "s:value");
    assert(kit.hasKeys());
    typing.push({ clear: true, text: "1x7" });
    frame(scene);
    assertEq(value, 6, "nothing changes while it is typed");
    assertEq(printed(), "17");
    typing.push({ enter: true });
    frame(scene);
    assertEq(value, 17);
    assertEq(kit.focus(), null);

    click(120, 12, scene);
    typing.push({ clear: true, text: "99", enter: true });
    frame(scene);
    assertEq(value, 20, "what is typed is brought within the limits");

    // Esc puts the old number back; an empty field changes nothing
    click(120, 12, scene);
    typing.push({ clear: true, text: "3", esc: true });
    frame(scene);
    assertEq(value, 20);
    assertEq(kit.focus(), null);
    click(120, 12, scene);
    typing.push({ clear: true, enter: true });
    frame(scene);
    assertEq(value, 20);

    // A press elsewhere keeps what was typed
    click(120, 12, scene);
    typing.push({ clear: true, text: "8" });
    frame(scene);
    click(400, 300, scene);
    frame(scene);
    assertEq(value, 8);
    assertEq(kit.focus(), null);

    // ... and so does a press on another stepper's number, which takes the keys
    click(120, 12, both);
    typing.push({ clear: true, text: "12" });
    frame(both);
    click(120, 42, both);
    assertEq(kit.focus(), "o:value");
    frame(both);
    assertEq(value, 12);
    typing.push({ clear: true, text: "41", enter: true });
    frame(both);
    assertEq(other, 41);

    // A step that is not 1: the number lands on a step
    value = 8;
    opts = { min: 4, max: 32, step: 4 };
    click(145, 12, scene);
    assertEq(value, 12);
    click(120, 12, scene);
    typing.push({ clear: true, text: "17", enter: true });
    frame(scene);
    assertEq(value, 16);
    keysDown[key.RSHIFT] = true;
    click(145, 12, scene);
    assertEq(value, 32);
    keysDown = {};

    // What is typed can be finer than a step. Without that, a point cannot be typed
    opts = { min: 0, max: 64, step: 0.5, grain: 0.1 };
    click(120, 12, scene);
    typing.push({ clear: true, text: "8.3", enter: true });
    frame(scene);
    assertEq(value.toFixed(3), "8.300");
    click(145, 12, scene);
    assertEq(value.toFixed(3), "8.800");
    // A tenth at a time is a tenth each, with nothing left over
    value = 0.2;
    opts = { min: 0, max: 64, step: 0.1 };
    click(145, 12, scene);
    assertEq(String(value), "0.3");
    opts = { min: 0, max: 64 };
    click(120, 12, scene);
    typing.push({ clear: true, text: ".9", enter: true });
    frame(scene);
    assertEq(value, 9);

    // Steps that are not all as long: the caller says where a press goes, and
    // a number typed is only kept within the limits
    opts = {
        min: 0,
        max: 40,
        big: 3,
        move: function (from, steps) {
            return from + steps * steps * steps;
        },
    };
    value = 5;
    click(102, 12, scene);
    assertEq(value, 4);
    keysDown[key.RSHIFT] = true;
    click(145, 12, scene);
    assertEq(value, 31);
    click(145, 12, scene);
    assertEq(value, 40, "the limits hold");
    keysDown = {};
    click(120, 12, scene);
    typing.push({ clear: true, text: "17", enter: true });
    frame(scene);
    assertEq(value, 17);

    // Something lies over it while a number is typed: the number is kept, and the keys let go
    click(120, 12, scene);
    typing.push({ clear: true, text: "21" });
    frame(scene);
    opts.disabled = true;
    frame(scene);
    assertEq(kit.focus(), null);
    assertEq(value, 21);
    opts.disabled = false;

    // It is off the screen for a while: what was typed into it is dropped
    click(120, 12, scene);
    typing.push({ clear: true, text: "9" });
    frame(scene);
    frame(function () {});
    frame(function () {});
    frame(scene);
    assertEq(value, 21);
    assertEq(kit.focus(), null);
})();

// ─── Slider ──────────────────────────────────────────────────────────────────

(function () {
    var value = 0;
    var L = ui.rect(100, 100, 105, 14); // the thumb runs 100 pixels
    var opts = { min: 0, max: 100 };
    var scene = function () {
        var res = kit.slider("h", L, value, opts);
        value = res.value;
        return res;
    };
    var power = 3;
    var pipOpts = { min: 0, max: 6, look: "pips" };
    var pipScene = function () {
        var res = kit.slider("p", ui.rect(300, 100, 100, 14), power, pipOpts);
        power = res.value;
        return res;
    };

    // A press sets it, and a drag goes on setting it, past its ends too
    point(152, 105, true);
    assert(frame(scene).changed);
    assertEq(value, 50);
    point(177, 300, true);
    frame(scene);
    assertEq(value, 75);
    point(900, 105, true);
    frame(scene);
    assertEq(value, 100);
    point(0, 105, true);
    frame(scene);
    assertEq(value, 0);
    point(0, 105, false);
    frame(scene);

    // It has the keys after a press: Left and Right move it a step
    assertEq(kit.focus(), "h");
    keysHit[key.RIGHT] = true;
    frame(scene);
    assertEq(value, 1);
    keysHit[key.LEFT] = true;
    frame(scene);
    keysHit[key.LEFT] = true;
    frame(scene);
    assertEq(value, 0);
    keysHit[key.ESCAPE] = true;
    frame(scene);
    assertEq(kit.focus(), null);
    keysHit[key.RIGHT] = true;
    frame(scene);
    assertEq(value, 0, "the keys are not its own without the focus");

    // Its steps
    opts = { min: 10, max: 50, step: 10 };
    value = 10;
    point(152, 105, true);
    frame(scene);
    assertEq(value, 30);
    point(160, 105, true);
    frame(scene);
    assertEq(value, 30, "between two steps it stays on the nearer");
    point(160, 105, false);
    frame(scene);
    keysHit[key.ESCAPE] = true;
    frame(scene);

    // Disabled, it does not move
    value = 20;
    opts = { min: 0, max: 100, disabled: true };
    click(152, 105, scene);
    assertEq(value, 20);

    // Pips: six of 12 pixels, two between. A press lights up to the pip
    assertEq(kit.pipsW(pipOpts), 6 * 12 + 5 * 2);
    click(300 + 4 * 14 + 3, 105, pipScene);
    assertEq(power, 5);
    // ... and on the last one lit, puts it out
    click(300 + 4 * 14 + 3, 105, pipScene);
    assertEq(power, 4);
    click(303, 105, pipScene);
    assertEq(power, 1);
    click(303, 105, pipScene);
    assertEq(power, 0);
    frame(pipScene);
    assertEq(
        drawn.filter(function (op) {
            return op[0] === "fill";
        }).length,
        0,
        "no pip is lit at the lowest",
    );
})();

// ─── Label ───────────────────────────────────────────────────────────────────

(function () {
    var box = ui.rect(10, 200, 60, 14);
    var idx;

    point(500, 400);
    frame(function () {
        kit.label(box, "lamps", { align: "right", kind: "dim" });
    });
    assertEq(drawn[0][2], 10 + 60 - 30);
    assertEq(drawn[0][4], T.textDim);
    frame(function () {
        kit.label(box, "lamps", { align: "center", kind: "error" });
    });
    assertEq(drawn[0][2], 10 + 15);
    assertEq(drawn[0][4], T.error);
    frame(function () {
        kit.label(box, "main.ts", { kind: "link" });
    });
    assertEq(drawn[1][0], "line", "a link is underlined");
    // A colour of the caller's takes the place of the kind's
    frame(function () {
        kit.label(box, "main.ts", { kind: "link", col: T.error });
    });
    assertEq(drawn[0][4], T.error);
    assertEq(drawn[1][0], "line");

    // Text that does not fit is cut, and the whole of it is the tip
    point(12, 205);
    for (idx = 0; idx <= kit.TIP_FRAMES; idx++) {
        frame(function () {
            kit.label(box, "2 oil refill station");
        });
    }
    assertEq(drawn[0][1], "2 oil ref");
    assertEq(kit.tipShown().lines.join("/"), "2 oil refill station");
    // ... also in the row of a list, which has no tip of its own, but not under a control that has
    ["", "Pick one"].forEach(function (name) {
        point(0, 0);
        frame(function () {});
        for (idx = 0; idx <= kit.TIP_FRAMES; idx++) {
            frame(function () {
                kit.label(box, "2 oil refill station");
                kit.control("over", box, { name: name });
            });
            point(12, 205);
        }
        frame(function () {
            kit.label(box, "2 oil refill station");
            kit.control("over", box, { name: name });
        });
        assertEq(kit.tipShown().lines.join("/"), name || "2 oil refill station");
    });
    // ... but text that fits has none
    for (idx = 0; idx <= kit.TIP_FRAMES; idx++) {
        frame(function () {
            kit.label(box, "lamps");
        });
    }
    assertEq(kit.tipShown(), null);
    frame(function () {
        kit.label(box, "2 oil refill station", { cut: false });
    });
    assertEq(drawn[0][1], "2 oil refill station");
})();

// ─── Tips, keys and the focus ────────────────────────────────────────────────

(function () {
    var opts = {
        name: "Pen",
        key: "B",
        tip: "Left draws the left colour, right draws the right one",
    };
    var scene = function () {
        kit.button("pen", R, "", Object.assign({ icon: [[0, 0, 1]] }, opts));
        kit.button("save", ui.rect(100, 10, 40, 14), "SAVE", { key: "Ctrl+S" });
        kit.button("plain", ui.rect(200, 10, 40, 14), "PLAIN");
        kit.button("save2", ui.rect(300, 10, 40, 14), "SAVE", { key: "Ctrl+S" });
    };
    var low = function () {
        kit.button("low", ui.rect(900, 480, 40, 14), "LOW", { tip: "At the foot of the screen" });
    };
    var idx;
    var tip;

    // No tip until the pointer has rested half a second
    point(12, 12);
    for (idx = 0; idx < kit.TIP_FRAMES; idx++) frame(scene);
    assertEq(kit.tipShown(), null);
    frame(scene);
    tip = kit.tipShown();
    assertEq(tip.id, "pen");
    assertEq(tip.lines[0], "Pen · B");
    assertEq(tip.lines.slice(1).join("/"), "Left draws the left colour, right/draws the right one");
    assert(
        tip.lines.every(function (line) {
            return line.length <= kit.size.tipChars;
        }),
    );
    // Under its control, on its own colours
    assertEq(tip.box.y, 10 + 14 + 3);
    assertEq(fillAt(tip.box.x + 1, tip.box.y + 1), T.tipBack);
    assertEq(kit.hovered(), "pen");

    // A press hides it, and the wait starts again
    point(12, 12, true);
    frame(scene);
    assertEq(kit.tipShown(), null);
    point(12, 12, false);
    for (idx = 0; idx < kit.TIP_FRAMES - 1; idx++) frame(scene);
    assertEq(kit.tipShown(), null);
    frame(scene);
    assert(kit.tipShown() !== null);

    // Another control: another wait. One with no tip and no key shows only its name... which
    // a button's label already says, so a plain button has a tip of its label alone
    point(102, 12);
    frame(scene);
    assertEq(kit.tipShown(), null);
    for (idx = 0; idx < kit.TIP_FRAMES; idx++) frame(scene);
    assertEq(kit.tipShown().lines.join("/"), "SAVE · Ctrl+S");

    // At the foot of the screen a tip opens above its control, and stays on the screen
    point(902, 482);
    for (idx = 0; idx <= kit.TIP_FRAMES; idx++) frame(low);
    tip = kit.tipShown();
    assert(tip.box.y + tip.box.h <= 480, "above the control");
    assert(tip.box.x + tip.box.w <= 960, "within the screen");

    // A tip keeps clear of a rect it is told of, such as a game drawn over the editor: it
    // goes above its control when it fits there, and beside it when it does not
    (function () {
        var over = function () {
            kit.tipAvoid(ui.rect(0, 42, 960, 300));
            kit.button("one", ui.rect(100, 24, 40, 14), "STOP");
            kit.button("two", ui.rect(200, 24, 40, 14), "PLAY", { tip: "Play from the start" });
            kit.button("top", ui.rect(900, 3, 40, 14), "SAVE", { tip: "Save what this shows" });
        };
        var rest = function (x, y) {
            var count;
            point(x, y);
            for (count = 0; count <= kit.TIP_FRAMES; count++) frame(over);
            return kit.tipShown().box;
        };
        var box = rest(102, 26);
        assertEq([box.x, box.y].join(), "100,6", "one line fits above");
        box = rest(202, 26);
        assertEq([box.x, box.y, box.y + box.h <= 42].join(), "243,12,true", "two go beside");
        box = rest(902, 5);
        assert(box.x + box.w <= 900 - 3 && box.y + box.h <= 42, "to the left at the screen's edge");
        // Told of nothing in the next frame, a tip opens below as ever
        point(12, 12);
        for (idx = 0; idx <= kit.TIP_FRAMES; idx++) frame(scene);
        assertEq(kit.tipShown().box.y, 10 + 14 + 3);
    })();

    // The keys the controls declared, each once
    point(500, 400);
    frame(scene);
    assertEq(
        kit
            .keys()
            .map(function (entry) {
                return entry.name + "=" + entry.key;
            })
            .join(),
        "Pen=B,SAVE=Ctrl+S",
    );

    // The keys leave a control that is no longer there
    kit.setFocus("save");
    frame(scene);
    assertEq(kit.focus(), "save");
    assertEq(
        drawn.filter(function (op) {
            return op[0] === "edge" && op[5] === T.focus;
        }).length,
        1,
        "the control that has the keys has an edge",
    );
    // ... its tip shows after it has had them as long
    for (idx = 0; idx < kit.TIP_FRAMES; idx++) frame(scene);
    assertEq(kit.tipShown().id, "save");
    frame(low);
    assertEq(kit.focus(), null);

    // ... and one that a press passes by
    kit.setFocus("save");
    frame(scene);
    click(202, 12, scene);
    assertEq(kit.focus(), null);
    kit.setFocus("save");
    frame(scene);
    click(102, 12, scene);
    assertEq(kit.focus(), "save", "a press on the control itself leaves them");
    kit.setFocus(null);

    // The colours are read by role
    kit.theme.raised = 5;
    point(500, 400);
    frame(scene);
    assertEq(fillAt(102, 12), 5);
    kit.theme.raised = 3;
})();

// Left and Right that the caller took leave a field's caret where it is, in that frame alone
(function () {
    var text = "bell";
    var F = ui.rect(10, 10, 100, 14);
    var scene = function () {
        text = kit.textField("sides", F, text).text;
    };
    var taking = function () {
        kit.takeSideArrows();
        scene();
    };

    point(300, 300);
    frame(scene);
    // The caret goes after "be": its text starts 4 in, and a character is 6 wide
    click(10 + 4 + 12, 15, scene);
    keysHit[key.LEFT] = true;
    frame(taking);
    assert(kit.sideArrowsGone() === false, "taken for a frame only");
    typing.push({ text: "Z" });
    frame(scene);
    assertEq(text, "beZll", "Left taken: the caret did not move");
    keysHit[key.LEFT] = true;
    frame(scene);
    typing.push({ text: "Y" });
    frame(scene);
    assertEq(text, "beYZll", "Left not taken: it moved");
    kit.setFocus(null);
    keysHit = {};
    frame(function () {});
})();

// ═══ The second set ══════════════════════════════════════════════════════════

/** Run a frame with a key hit in it. */
function hit(code, scene) {
    keysHit[code] = true;
    return frame(scene);
}

/** The colour of the last edge drawn this frame. */
function edgeCol() {
    var found = -1;
    drawn.forEach(function (op) {
        if (op[0] === "edge") found = op[5];
    });
    return found;
}

/** The place in this frame's drawing of the first fill of a colour that covers a point. */
function fillIndex(x, y, col) {
    var at;
    for (at = 0; at < drawn.length; at++) {
        var op = drawn[at];
        if (
            op[0] === "fill" &&
            op[5] === col &&
            x >= op[1] &&
            y >= op[2] &&
            x <= op[3] &&
            y <= op[4]
        )
            return at;
    }
    return -1;
}

// ─── Text field ──────────────────────────────────────────────────────────────

(function () {
    var text = "lamp";
    var opts = {};
    var last;
    var F = ui.rect(10, 10, 100, 14);
    var scene = function () {
        last = kit.textField("f", F, text, opts);
        text = last.text;
        return last;
    };

    point(300, 300);
    frame(scene);
    assertEq(printed(), "lamp");
    assertEq(edgeCol(), T.edgeStrong, "a field keeps a thin edge");
    assert(!last.focused && !kit.typing());

    // A press gives it the keys and puts the caret where the press was:
    // its text starts 4 in, and a character is 6 wide
    click(10 + 4 + 12, 15, scene);
    assert(last.focused && kit.typing(), "every key is the field's while it is typed into");
    assertEq(kit.focus(), "f");
    typing.push({ text: "Z" });
    frame(scene);
    assertEq(text, "laZmp");
    assert(last.changed);
    assertEq(edgeCol(), T.focus);

    // Enter gives the keys back and keeps the text
    hit(key.ENTER, scene);
    assert(last.entered && !last.focused);
    assertEq(kit.focus(), null);
    assertEq(text, "laZmp");
    assert(!kit.typing());

    // Esc puts back the text the field had when it took the keys
    click(14, 15, scene);
    typing.push({ text: "xx" });
    frame(scene);
    assertEq(text, "xxlaZmp");
    hit(key.ESCAPE, scene);
    assert(last.cancelled && last.changed);
    assertEq(text, "laZmp");

    // A double press chooses it all, and what is typed takes its place
    ptr.clicks = 2;
    click(20, 15, scene);
    ptr.clicks = 1;
    assert(fillIndex(16, 15, T.held) >= 0, "what is chosen is lit");
    typing.push({ text: "oil" });
    frame(scene);
    assertEq(text, "oil");

    // Shift with an arrow chooses; Backspace takes away what is chosen
    keysDown[key.LSHIFT] = true;
    hit(key.LEFT, scene);
    hit(key.LEFT, scene);
    keysDown = {};
    hit(key.BACKSPACE, scene);
    assertEq(text, "o");
    // ... and an arrow alone goes to an end of it
    typing.push({ text: "ld" });
    frame(scene);
    keysDown[key.LSHIFT] = true;
    hit(key.LEFT, scene);
    hit(key.LEFT, scene);
    keysDown = {};
    hit(key.LEFT, scene);
    typing.push({ text: "-" });
    frame(scene);
    assertEq(text, "o-ld");

    // Ctrl+A chooses all, Ctrl+C copies, Ctrl+V puts in one line of the clipboard
    keysDown[key.LCTRL] = true;
    hit(key.A, scene);
    hit(key.C, scene);
    assertEq(board, "o-ld");
    keysDown = {};
    hit(key.END, scene);
    board = "!\nnext line";
    keysDown[key.LCTRL] = true;
    hit(key.V, scene);
    assertEq(text, "o-ld!");
    // Ctrl+X cuts
    hit(key.A, scene);
    hit(key.X, scene);
    keysDown = {};
    assertEq(text, "");
    assertEq(board, "o-ld!");

    // The longest it may get and the characters it takes hold for typing and for pasting
    opts = { max: 4, numeric: true };
    text = "12";
    typing.push({ text: "3x45" });
    frame(scene);
    assertEq(text, "3412");
    board = "9a9";
    keysDown[key.LCTRL] = true;
    hit(key.A, scene);
    hit(key.V, scene);
    keysDown = {};
    assertEq(text, "99");
    board = "12345";
    keysDown[key.LCTRL] = true;
    hit(key.V, scene);
    keysDown = {};
    assertEq(text, "9912", "what is pasted stops at the longest");

    // A press elsewhere takes the keys and keeps the text
    opts = {};
    click(300, 300, scene);
    frame(scene);
    assert(!last.focused);
    assertEq(kit.focus(), null);
    assertEq(text, "9912");

    // A drag chooses from where the press was
    text = "lamp_on";
    point(14, 15, true);
    frame(scene);
    point(14 + 24, 15, true);
    frame(scene);
    point(14 + 24, 15, false);
    frame(scene);
    assertEq(
        drawn.filter(function (op) {
            return op[0] === "fill" && op[5] === T.held && op[1] === 14 && op[3] === 37;
        }).length,
        1,
    );
    typing.push({ text: "X" });
    frame(scene);
    assertEq(text, "X_on");
    hit(key.ENTER, scene);

    // Given the keys from outside, as by a shortcut: its whole text is chosen
    kit.setFocus("f", true);
    frame(scene);
    assert(last.focused);
    typing.push({ text: "new" });
    frame(scene);
    assertEq(text, "new");
    hit(key.ENTER, scene);

    // Ctrl with Alt is AltGr, which types
    click(20, 15, scene);
    hit(key.END, scene);
    keysDown[key.LCTRL] = true;
    keysDown[key.RALT] = true;
    typing.push({ text: "@" });
    frame(scene);
    keysDown = {};
    assertEq(text, "new@");
    hit(key.ENTER, scene);

    // A field for what to find keeps the keys when Enter is pressed
    opts = { keepKeys: true };
    click(20, 15, scene);
    hit(key.ENTER, scene);
    assert(last.entered && last.focused);
    assertEq(kit.focus(), "f");
    hit(key.ESCAPE, scene);
    assert(!last.focused);

    // Empty, it shows what belongs in it
    text = "";
    opts = { hint: "name" };
    frame(scene);
    assertEq(printed(), "name");
    assertEq(drawn[drawn.length - 1][4], T.textOff);
    // Text that is not allowed has a red edge
    text = "bad";
    opts = { invalid: true };
    frame(scene);
    assertEq(edgeCol(), T.error);
    // Disabled, it takes no press
    opts = { disabled: true };
    click(20, 15, scene);
    assert(!last.focused);
    assertEq(kit.focus(), null);
    assertEq(fillAt(12, 12), T.raised);

    // Text longer than the field is cut, and follows the caret while it is typed
    opts = {};
    text = "abcdefghijklmnopqrstuvwxyz";
    point(300, 300);
    frame(scene);
    assertEq(printed(), "abcdefghijklmn");
    click(20, 15, scene);
    hit(key.END, scene);
    assertEq(printed(), "lmnopqrstuvwxyz");

    // A press on another field puts its caret where the press was, though the first has scrolled
    (function () {
        var other = "hello";
        var both = function () {
            scene();
            other = kit.textField("f2", ui.rect(10, 40, 100, 14), other).text;
        };
        frame(both);
        click(14, 45, both);
        assertEq(kit.focus(), "f2");
        typing.push({ text: "Z" });
        frame(both);
        assertEq(other, "Zhello");
        hit(key.ENTER, both);
    })();

    // A field that left the screen while it had the keys starts afresh when it is given them again
    (function () {
        var shown = true;
        var value = "first";
        var res;
        var gone = function () {
            res = null;
            if (shown) {
                res = kit.textField("g", F, value);
                value = res.text;
            }
            if (kit.button("hide", ui.rect(10, 40, 40, 14), "HIDE").pressed) shown = false;
        };
        frame(gone);
        click(14 + 6, 15, gone);
        typing.push({ text: "AB" });
        frame(gone);
        assertEq(value, "fABirst");
        click(20, 45, gone);
        frame(gone);
        value = "second";
        shown = true;
        kit.setFocus("g", true);
        frame(gone);
        typing.push({ text: "Q" });
        frame(gone);
        assertEq(value, "Q", "its whole text was chosen");
        hit(key.ESCAPE, gone);
        assertEq(value, "second", "Esc puts back the text it was given the keys with");
    })();
})();

// ─── Scroll area ─────────────────────────────────────────────────────────────

(function () {
    var A = ui.rect(10, 10, 100, 48);
    var pressed = 0;
    var inner = null;
    var seen = null;
    var res;
    var scene = function () {
        res = kit.scrollArea("sa", A, 120, function (rect) {
            inner = rect;
            seen = clipped;
            if (kit.button("sa:go", ui.rect(rect.x, rect.y + 60, 40, 14), "GO").pressed) pressed++;
        });
        return res;
    };

    point(300, 300);
    frame(scene);
    // What it holds is given its whole rect, less the bar, and drawing is cut to the view
    assertEq(JSON.stringify(inner), JSON.stringify({ x: 10, y: 10, w: 96, h: 120 }));
    assertEq(JSON.stringify(seen), JSON.stringify({ x: 10, y: 10, w: 96, h: 48 }));
    assertEq(clipped, null, "the clip ends with the area");
    // Its bar: the thumb at the top of its track
    assertEq(fillAt(107, 12), T.held);
    assertEq(fillAt(107, 50), T.raised);

    // What is scrolled out of view is not pressed
    click(15, 75, scene);
    assertEq(pressed, 0);

    // The wheel moves it, three lines a notch, when the pointer is on it
    wheel = 1;
    frame(scene);
    assertEq(res.pos, 0);
    point(20, 20);
    wheel = 1;
    frame(scene);
    assertEq(res.pos, 36);
    frame(scene);
    assertEq(inner.y, 10 - 36);
    click(15, 38, scene);
    assertEq(pressed, 1, "the button has come into view");
    wheel = 9;
    frame(scene);
    assertEq(res.pos, 72, "it stops at the end of what it holds");

    // It can be put at a place
    kit.scrollTo("sa", 10);
    frame(scene);
    assertEq(res.pos, 10);
    assertEq(kit.scrollPos("sa"), 10);

    // What fits has no bar
    frame(function () {
        kit.scrollArea("sb", A, 40, function (rect) {
            inner = rect;
        });
    });
    assertEq(inner.w, 100);
    assertEq(fillAt(107, 12), -1);

    // A list that the area cuts keeps its bar for show: the engine is given none to press
    (function () {
        var bars = [];
        var scroll = ui.scroll;
        ui.scroll = function (id, view, pos, opts) {
            if (id === "in") bars.push(opts.bar);
            return scroll(id, view, pos, opts);
        };
        frame(function () {
            kit.scrollArea("out", A, 120, function (rect) {
                kit.list("in", ui.rect(rect.x, rect.y + 24, 60, 48), 20, 0, function () {});
            });
        });
        frame(function () {
            kit.list("in", ui.rect(200, 200, 60, 48), 20, 0, function () {});
        });
        ui.scroll = scroll;
        assertEq(bars[0], undefined, "half of it is below the area");
        assertEq(JSON.stringify(bars[1]), JSON.stringify({ x: 256, y: 200, w: 4, h: 48 }));
        assertEq(fillAt(257, 201), T.held);
    })();
})();

// ─── List and fold row ───────────────────────────────────────────────────────

// A chosen row is drawn on `on`: its text is in onText, whatever the row asks
// for, but a button with a fill of its own keeps its colours
(function () {
    var inks = function (text) {
        return drawn
            .filter(function (op) {
                return op[0] === "print" && op[1] === text;
            })
            .map(function (op) {
                return op[4];
            })
            .join();
    };
    var scene = function () {
        kit.list("ink", ui.rect(10, 10, 120, 48), 3, 1, function (row, box) {
            kit.print("row" + row, box.x, box.y, row === 2 ? T.textOff : T.text);
            kit.print("dim" + row, box.x + 40, box.y, T.textDim);
            kit.print("bad" + row, box.x + 70, box.y, T.error);
            if (row === 1) kit.button("ink:go", ui.rect(box.x + 90, box.y, 20, 12), "GO");
        });
        kit.print("after", 0, 0, T.text);
    };

    point(300, 300);
    frame(scene);
    assertEq(inks("row0") + "/" + inks("dim0"), T.text + "/" + T.textDim, "a row not chosen");
    assertEq(inks("row1") + "/" + inks("dim1"), T.onText + "/" + T.onText, "the chosen row");
    assertEq(inks("bad1"), String(T.error), "a colour that is not text's is kept");
    assertEq(inks("GO"), String(T.text), "a button keeps its own");
    assertEq(inks("row2"), String(T.textOff));
    assertEq(inks("after"), String(T.text), "and after the list, text is text again");
    // Outside a list nothing is changed, and the switch says what it was
    assertEq(kit.ink(T.textDim), T.textDim);
    assert(!kit.drawingOnOn(true));
    assertEq(kit.ink(T.textDim), T.onText);
    assertEq(kit.ink(T.mark1), T.mark1);
    assert(kit.drawingOnOn(false));
})();

(function () {
    var L = ui.rect(10, 10, 100, 60); // five rows of 12
    var chosen = 2;
    var opts = {};
    var rows = [];
    var rowPress = 0;
    var res;
    var scene = function () {
        rows = [];
        res = kit.list(
            "l",
            L,
            100,
            chosen,
            function (row, rect) {
                rows.push(row);
                if (
                    row === 1 &&
                    kit.button("l:b", ui.rect(rect.x + 60, rect.y, 30, 12), "X").pressed
                )
                    rowPress++;
            },
            opts,
        );
        chosen = res.chosen;
        return res;
    };
    var open = false;
    var fold = function () {
        var out = kit.foldRow("fr", ui.rect(10, 10, 200, 12), "world", open, {
            kind: "MAP",
            count: 5,
        });
        open = out.value;
        return out;
    };

    // Only the rows in view are drawn, whatever the list holds
    point(300, 300);
    frame(scene);
    assertEq(rows.join(), "0,1,2,3,4");
    assertEq(fillAt(12, 10 + 2 * 12 + 1), T.on, "the chosen row is lit");
    assertEq(fillAt(12, 12), T.back);
    point(12, 47);
    frame(scene);
    assertEq(fillAt(12, 47), T.raised, "the row under the pointer");

    // A press chooses a row and gives the list the keys
    click(12, 47, scene);
    assertEq(chosen, 3);
    assertEq(kit.focus(), "l");
    assert(!kit.typing(), "a list takes no text");
    // The row a press lands on is told, chosen already or not, on that frame alone
    assertEq(click(12, 47, scene).pressed, 3);
    assertEq(chosen, 3);
    frame(scene);
    assertEq(res.pressed, null);
    // A control in a row gets the press before the list
    click(75, 24, scene);
    assertEq(rowPress, 1);
    assertEq(chosen, 3);

    // Down, Up, Home, End and the page keys move the choice, and it is brought into view
    click(12, 47, scene);
    hit(key.DOWN, scene);
    assertEq(chosen, 4);
    hit(key.END, scene);
    assertEq(chosen, 99);
    frame(scene);
    assertEq(rows.join(), "95,96,97,98,99");
    hit(key.HOME, scene);
    hit(key.UP, scene);
    assertEq(chosen, 0);
    frame(scene);
    assertEq(rows[0], 0);
    hit(key.PAGEDOWN, scene);
    assertEq(chosen, 4);
    // Enter opens the chosen row, as a double press does
    assert(hit(key.ENTER, scene).opened);
    click(12, 13, scene);
    ptr.clicks = 2;
    assert(click(12, 13, scene).opened);
    // ... but not two quick presses on two rows
    assert(!click(12, 25, scene).opened);
    ptr.clicks = 1;
    assertEq(chosen, 1);
    click(12, 13, scene);
    // Esc gives the keys back
    hit(key.ESCAPE, scene);
    assertEq(kit.focus(), null);

    // The wheel scrolls it and leaves the choice
    point(12, 13);
    wheel = 1;
    frame(scene);
    frame(scene);
    assertEq(rows[0], 3);
    assertEq(chosen, 0);
    kit.scrollTo("l", 0);

    // A row is not moved unless the list says its rows can be
    point(12, 23, true);
    frame(scene);
    point(12, 57, true);
    frame(scene);
    assertEq(fillIndex(12, 57, T.focus), -1);
    point(12, 57, false);
    assertEq(frame(scene).moved, null);
    // Dragged, a row shows a line where it would go, and is moved there when let go
    opts = { canMove: true };
    point(12, 23, true);
    frame(scene);
    assertEq(chosen, 1);
    point(12, 57, true);
    frame(scene);
    assert(fillIndex(12, 57, T.focus) >= 0);
    point(12, 57, false);
    assertEq(JSON.stringify(frame(scene).moved), JSON.stringify({ from: 1, to: 4 }));
    // ... but not when it is put down where it was
    point(12, 23, true);
    frame(scene);
    point(12, 30, true);
    frame(scene);
    point(12, 30, false);
    assertEq(frame(scene).moved, null);

    // Dragged onto others, a row is told of when it is let go: on the one that dropOn gives,
    // which is outlined until then
    var asked = [];
    opts = {
        dropOn: function (from, over) {
            asked = [from, over];
            return over === 4 ? null : over - 1;
        },
    };
    point(12, 23, true);
    frame(scene);
    assertEq(res.clicked, null);
    point(12, 25, true);
    assertEq(frame(scene).dragged, null, "a little is not a drag");
    point(12, 47, true);
    frame(scene);
    assertEq([res.dragged, asked.join()].join(), "1,1,3");
    point(12, 47, false);
    assertEq(JSON.stringify(frame(scene).dropped), JSON.stringify({ from: 1, to: 2 }));
    assertEq(res.clicked, null);
    assertEq(frame(scene).dropped, null);
    // ... not where it cannot go, nor off the list, nor after Esc
    point(12, 23, true);
    frame(scene);
    point(12, 59, true);
    assertEq(frame(scene).dragged, 1);
    point(12, 59, false);
    assertEq(frame(scene).dropped, null);
    point(12, 23, true);
    frame(scene);
    point(300, 47, true);
    frame(scene);
    point(300, 47, false);
    assertEq(frame(scene).dropped, null);
    point(12, 23, true);
    frame(scene);
    point(12, 47, true);
    frame(scene);
    hit(key.ESCAPE, scene);
    assertEq(res.dragged, null);
    point(12, 47, false);
    frame(scene);
    assertEq(res.dropped, null);
    assertEq(res.clicked, null);
    // One let go where it went down was pressed, not dragged
    click(12, 23, scene);
    assertEq(res.clicked, 1);
    kit.scrollTo("l", 0);

    // Disabled, it takes no press
    opts = { disabled: true };
    click(12, 47, scene);
    assertEq(chosen, 1);
    kit.setFocus(null);

    // A fold row: what it is, its label, how many rows it has; a press turns it over
    point(300, 300);
    frame(fold);
    assertEq(printed(), "MAP|world|5");
    assert(click(20, 15, fold).changed);
    assertEq(open, true);
    click(20, 15, fold);
    assertEq(open, false);
})();

// ─── Tabs ────────────────────────────────────────────────────────────────────

(function () {
    var items = [
        "FILES",
        { label: "main.ts", dot: true, closes: true },
        { label: "P", counts: { errors: 2, warnings: 0 } },
    ];
    var index = 0;
    var opts = {};
    var scene = function () {
        var out = kit.tabs("tb", ui.rect(10, 10, 300, 18), items, index, opts);
        index = out.value;
        return out;
    };
    var res;

    // Each is as wide as it needs: 6 at each side, its label, and what it carries
    assertEq(kit.tabW("FILES"), 42);
    assertEq(kit.tabW(items[1]), 12 + 42 + 7 + 9);
    assertEq(kit.tabW(items[2]), 12 + 6 + 17);
    assertEq(kit.tabsW(items), 42 + 70 + 35);

    point(400, 400);
    frame(scene);
    assertEq(fillAt(12, 12), T.back, "the chosen tab");
    assertEq(fillAt(54, 12), T.raised);
    assertEq(printed(), "FILES|main.ts|P|2", "a count of none is not shown");

    res = click(57, 15, scene);
    assert(res.changed);
    assertEq(index, 1);
    // Its cross closes a tab and does not choose it
    index = 0;
    res = click(115, 15, scene);
    assertEq(res.closed, 1);
    assert(!res.changed);
    assertEq(index, 0);

    opts = { disabled: true };
    res = click(57, 15, scene);
    assert(!res.changed && res.closed === null);

    // On a bar, a tab not chosen has no fill of its own until the pointer is on it
    opts = { bar: true };
    index = 0;
    point(400, 400);
    frame(scene);
    assertEq(fillAt(12, 12), T.back, "the chosen tab on a bar");
    assertEq(fillAt(54, 12), -1, "the bar shows through");
    point(57, 15);
    frame(scene);
    assertEq(fillAt(54, 12), T.over);

    // A tab set apart has a gap before it, with a line in it, and its press is its own
    items = ["CODE", "MAP", { label: "GAME", apart: true }];
    assertEq(kit.tabGap(items[1]), 0);
    assertEq(kit.tabGap(items[2]), 13);
    assertEq(kit.tabsW(items), 36 + 30 + 13 + 36);
    index = 0;
    point(400, 400);
    frame(scene);
    assertEq(fillAt(10 + 66 + 6, 20), T.textOff, "the line in the gap");
    assertEq(fillAt(10 + 66 + 2, 20), -1, "the gap is the bar's");
    res = click(10 + 66 + 6, 15, scene);
    assert(!res.changed, "the gap chooses nothing");
    res = click(10 + 66 + 13 + 4, 15, scene);
    assert(res.changed);
    assertEq(index, 2);

    // With a line, the chosen tab has one along its top, and no other has
    opts = { bar: true, line: true };
    point(400, 400);
    frame(scene);
    assertEq(fillAt(10 + 66 + 13 + 4, 10), T.focus, "the chosen tab's line");
    assertEq(fillAt(10 + 66 + 13 + 4, 14), T.back);
    assertEq(fillAt(14, 10), -1);
})();

// ─── Menu ────────────────────────────────────────────────────────────────────

(function () {
    var items = [
        { label: "Errors", tick: true },
        { label: "Info", tick: false },
        "line",
        { label: "Uses", key: "F12" },
        { label: "Delete", disabled: true },
    ];
    var anchor = ui.rect(100, 100, 40, 14);
    var open = true;
    var under = 0;
    var far = 0;
    var res;
    var scene = function () {
        if (kit.button("under", ui.rect(100, 120, 60, 14), "UNDER").pressed) under++;
        if (kit.button("far", ui.rect(300, 100, 60, 14), "FAR").pressed) far++;
        res = open ? kit.menu("m", anchor, items) : null;
        if (res && res.closed) open = false;
        kit.button("after", ui.rect(100, 140, 60, 14), "AFTER");
        return res;
    };
    /** The box of the menu drawn this frame: [x0, y0, x1, y1]. */
    var box = function () {
        var found = null;
        drawn.forEach(function (op) {
            if (op[0] === "edge" && op[5] === T.edgeStrong) found = op.slice(1, 5);
        });
        return found;
    };
    var reopen = function () {
        open = true;
        point(600, 400);
        frame(scene);
        frame(scene);
    };

    // It opens under its anchor: as wide as its tick, its longest label and its longest key
    point(600, 400);
    frame(scene);
    assertEq(box().join(), "100,115,189,177");
    assert(kit.overlayOpen() && kit.hasKeys());
    // It is drawn over what is drawn after it
    assert(fillIndex(102, 142, T.raised) < fillIndex(102, 117, T.raised));
    assert(printed().indexOf("AFTER|Errors|Info|Uses|F12|Delete") >= 0);

    // A press on a line picks it, and what is under the menu gets nothing
    res = click(110, 125, scene);
    assertEq(res.picked, 0);
    assert(res.closed);
    assertEq(under, 0);
    // ... and has its presses back when the menu has gone
    frame(scene);
    assertEq(kit.overlayOpen(), false);
    click(110, 125, scene);
    assertEq(under, 1);

    // A press elsewhere closes it and does nothing else
    reopen();
    res = click(310, 105, scene);
    assert(res.closed && res.picked === null);
    assertEq(far, 0);
    // Esc closes it
    reopen();
    res = hit(key.ESCAPE, scene);
    assert(res.closed && res.picked === null);

    // Down and Up go along the lines that can be picked, and Enter picks
    reopen();
    hit(key.DOWN, scene);
    hit(key.DOWN, scene);
    hit(key.DOWN, scene);
    assertEq(fillAt(110, 155), T.over, "the keys are on Uses");
    hit(key.DOWN, scene);
    assertEq(fillAt(110, 120), T.over, "past the last line is the first");
    hit(key.UP, scene);
    res = hit(key.ENTER, scene);
    assertEq(res.picked, 3);

    // A line that cannot be picked takes the press and keeps the menu open
    reopen();
    res = click(110, 170, scene);
    assert(!res.closed && res.picked === null);
    assert(open);
    hit(key.ESCAPE, scene);

    // The press that opens a menu does not close it
    frame(scene);
    point(600, 400, true);
    open = true;
    res = frame(scene);
    assert(!res.closed);
    point(600, 400, false);
    frame(scene);
    hit(key.ESCAPE, scene);

    // With no line that can be picked, the keys pick none
    (function () {
        var none = [{ label: "Undo", disabled: true }, "line", { label: "Redo", disabled: true }];
        var out;
        var dead = function () {
            out = kit.menu("dead", anchor, none);
            return out;
        };
        point(600, 400);
        frame(dead);
        hit(key.DOWN, dead);
        hit(key.UP, dead);
        out = hit(key.ENTER, dead);
        assert(out.picked === null && !out.closed);
        frame(function () {});
        frame(function () {});
    })();

    // With no room under its anchor it opens over it; at the right edge it ends with its anchor
    frame(scene);
    anchor = ui.rect(900, 480, 40, 14);
    reopen();
    assertEq(box().join(), "850,416,939,478");
    hit(key.ESCAPE, scene);
    frame(scene);
})();

// A line of a menu may have a square of colour before its label
(function () {
    var anchor = ui.rect(100, 100, 40, 14);
    var plain = [
        { label: "Solid", tick: true },
        { label: "Lamp", tick: false },
    ];
    var marked = [
        { label: "Solid", tick: true, swatch: { ink: 16 } },
        { label: "Lamp", tick: false, swatch: { ink: 12, hollow: true } },
    ];
    var items = plain;
    var scene = function () {
        return kit.menu("sw", anchor, items);
    };
    var widthOf = function () {
        var found = null;
        drawn.forEach(function (op) {
            if (op[0] === "edge" && op[5] === T.edgeStrong) found = op[3] - op[1];
        });
        return found;
    };
    var ops = function (kind, col) {
        return drawn
            .filter(function (op) {
                return op[0] === kind && op[5] === col;
            })
            .map(function (op) {
                return op.slice(1, 5).join();
            })
            .join(" ");
    };
    var wide;

    point(600, 400);
    frame(scene);
    wide = widthOf();
    assertEq(ops("fill", 16), "", "no square without a swatch");
    hit(key.ESCAPE, scene);
    frame(function () {});

    // The menu is wider by the square's room, and the label comes after it
    items = marked;
    frame(scene);
    assertEq(widthOf(), wide + 9);
    // A square of 5 pixels in the middle of its line, after the tick's room
    assertEq(ops("fill", 16), "118,120,122,124", "the first line's square is filled");
    assertEq(ops("edge", 12), "118,134,122,138", "the second line's is an outline");
    assertEq(ops("fill", 12), "");
    hit(key.ESCAPE, scene);
    frame(function () {});
})();

// A button that opens a menu keeps whether it is open
(function () {
    var res;
    var scene = function () {
        res = kit.menuButton("mb", ui.rect(100, 100, 40, 14), "MORE", [
            { label: "One" },
            { label: "Two" },
        ]);
        return res;
    };
    var first;

    point(600, 400);
    frame(scene);
    assert(!res.open);
    click(105, 105, scene);
    assert(res.open);
    assertEq(fillAt(102, 102), T.on, "the button is lit while its menu is open");
    first = click(105, 135, scene);
    assertEq(first.picked, 1);
    assert(!res.open);

    // A press on the button closes its menu
    frame(scene);
    click(105, 105, scene);
    assert(res.open);
    click(105, 105, scene);
    assert(!res.open);
    frame(scene);
})();

// ─── Pane, form row and empty state ──────────────────────────────────────────

(function () {
    var res;
    var rect;
    var scene = function () {
        res = kit.pane("p", ui.rect(10, 10, 200, 100), "SOUND", {
            buttons: [{ id: "dup", label: "DUP" }],
            menu: [{ label: "Delete" }],
        });
        return res;
    };
    var detail =
        "main.ts:214:19 TS2345 Argument of type 'string' is not assignable to parameter of " +
        "type 'number' in the call";
    var empty = function () {
        return kit.emptyState("e", ui.rect(0, 0, 300, 100), "Not started: 2 errors", {
            tone: "error",
            detail: detail,
            button: "SHOW PROBLEMS",
        });
    };

    // A pane: the panel colour, its title, and the rect for what goes inside
    point(600, 400);
    frame(scene);
    assertEq(JSON.stringify(res.body), JSON.stringify({ x: 16, y: 28, w: 188, h: 76 }));
    assertEq(fillAt(12, 100), T.panel);
    assert(printed().indexOf("DUP") >= 0 && printed().indexOf("SOUND") >= 0);
    assert(res.pressed === null && res.picked === null);
    // Its buttons are at the right of its title, the three dots last
    assertEq(click(170, 15, scene).pressed, "dup");
    click(200, 15, scene);
    assertEq(click(200, 33, scene).picked, 0, "a line of its menu");
    frame(scene);

    // A form row draws its label and gives the rect of its control
    frame(function () {
        rect = kit.formRow(ui.rect(10, 10, 200, 14), "Name");
        kit.heading(ui.rect(10, 30, 200, 12), "WEB");
    });
    assertEq(JSON.stringify(rect), JSON.stringify({ x: 94, y: 10, w: 116, h: 14 }));
    assertEq(printed(), "Name|WEB");
    frame(function () {
        rect = kit.formRow(ui.rect(10, 10, 200, 14), "Name", 40);
    });
    assertEq(rect.x, 50);

    // An empty state: what is so in the middle, two lines of detail at most, one button
    frame(empty);
    assertEq(
        JSON.stringify(drawn[0]),
        JSON.stringify(["print", "Not started: 2 errors", 87, 23, T.error]),
    );
    assertEq(
        drawn.filter(function (op) {
            return op[0] === "print" && op[4] === T.textDim;
        }).length,
        2,
    );
    assert(
        drawn.some(function (op) {
            return op[0] === "pset";
        }),
        "detail that is cut ends in the mark",
    );
    assert(click(150, 68, empty).pressed);
    // Nothing left to fix is green, with a tick
    frame(function () {
        kit.emptyState("e", ui.rect(0, 0, 300, 100), "No problems", { tone: "good" });
    });
    assertEq(
        drawn.filter(function (op) {
            return op[0] === "line" && op[5] === T.ok;
        }).length,
        2,
    );
    assertEq(printed(), "No problems");
    // What it said last is told until a frame has none
    assertEq(kit.emptyShown().join(), "No problems");
    frame(function () {});
    frame(function () {});
    assertEq(kit.emptyShown().length, 0);
    // Over something that is drawn it has a box of its own, as wide as its longest line
    var over = function (backed) {
        frame(function () {
            kit.emptyState("e", ui.rect(0, 0, 300, 100), "Empty", {
                detail: "Drag here",
                backed: backed,
            });
        });
        return [fillAt(150, 50), fillAt(10, 50)];
    };
    var bare = over(false);
    var boxed = over(true);
    assert(bare[0] !== T.panel);
    assertEq(boxed[0], T.panel);
    assertEq(boxed[1], bare[1]);
})();

// ─── Pop-up and question ─────────────────────────────────────────────────────

(function () {
    var open = true;
    var second = false;
    var under = 0;
    var ok = 0;
    var name = "solid";
    var res;
    var scene = function () {
        if (kit.button("under", ui.rect(400, 230, 60, 14), "UNDER").pressed) under++;
        res = null;
        if (open) {
            res = kit.popup("pop", "FLAG NAMES", 200, 80, function (body) {
                name = kit.textField("pop:f", ui.rect(body.x, body.y, 100, 14), name).text;
                if (kit.button("pop:ok", ui.rect(body.x, body.y + 20, 30, 14), "OK").pressed) ok++;
            });
            if (res.closed) open = false;
        }
        if (second && kit.popup("top", "OVER", 100, 60, function () {}).closed) second = false;
        return res;
    };
    var reopen = function () {
        open = true;
        point(700, 400);
        frame(scene);
        frame(scene);
    };
    var asking = true;
    var answer = null;
    var ask = function () {
        var out = asking
            ? kit.ask("q", "Clear sound 019?", ["CANCEL", { label: "CLEAR", kind: "danger" }])
            : null;
        if (out !== null) {
            answer = out;
            asking = false;
        }
        return out;
    };

    // It lies in the middle of the screen, over what was drawn before it, which is dimmed
    point(700, 400);
    frame(scene);
    frame(scene);
    assert(kit.overlayOpen() && kit.hasKeys());
    assertEq(fillAt(382, 280), T.panel);
    assert(
        drawn.some(function (op) {
            return op[0] === "fillp" && op[1] === 0xa5a5;
        }),
    );
    assert(printed().indexOf("FLAG NAMES") >= 0);

    // What is under it takes no press and shows no hover; what is in it does
    point(410, 235);
    frame(scene);
    assertEq(kit.hovered(), "pop:f");
    click(410, 235, scene);
    assertEq(under, 0);
    assertEq(kit.focus(), "pop:f");
    click(390, 255, scene);
    assertEq(ok, 1);
    assert(open);

    // Esc takes the keys from a field in it first, then closes it
    click(410, 235, scene);
    hit(key.ESCAPE, scene);
    assert(open, "the field gave the keys back");
    assertEq(kit.focus(), null);
    hit(key.ESCAPE, scene);
    assert(!open);
    // Closed, what was under it is pressed again
    frame(scene);
    click(410, 235, scene);
    assertEq(under, 1);

    // Its cross closes it
    reopen();
    click(570, 218, scene);
    assert(!open);

    // One pop-up over another: the lower one takes nothing until the upper one has gone
    reopen();
    second = true;
    frame(scene);
    frame(scene);
    click(390, 255, scene);
    assertEq(ok, 1);
    hit(key.ESCAPE, scene);
    assert(open && !second, "Esc closes the upper one only");
    frame(scene);
    click(390, 255, scene);
    assertEq(ok, 2);
    hit(key.ESCAPE, scene);
    frame(scene);

    // A list in a pop-up gives the keys back on Esc, and Esc again closes the pop-up
    (function () {
        var shown = true;
        var picker = function () {
            if (!shown) return;
            shown = !kit.popup("pick", "SOUNDS", 200, 120, function (body) {
                kit.list("pick:l", body, 3, 0, function () {});
            }).closed;
        };
        point(700, 400);
        frame(picker);
        frame(picker);
        click(400, 220, picker);
        assertEq(kit.focus(), "pick:l");
        hit(key.ESCAPE, picker);
        assert(shown);
        assertEq(kit.focus(), null);
        hit(key.ESCAPE, picker);
        assert(!shown);
        frame(picker);
        frame(picker);
    })();

    // A question: its safe answer, the first, has the keys
    point(700, 400);
    assertEq(frame(ask), null);
    assertEq(kit.focus(), "q:0");
    assert(printed().indexOf("Clear sound 019?|CANCEL|CLEAR") >= 0);
    frame(ask);
    assertEq(edgeCol(), T.focus);
    // Right and Tab go to the next answer, Enter gives the one that has the keys
    hit(key.RIGHT, ask);
    assertEq(kit.focus(), "q:1");
    hit(key.TAB, ask);
    assertEq(kit.focus(), "q:0");
    hit(key.LEFT, ask);
    hit(key.ENTER, ask);
    assertEq(answer, 1);
    assertEq(kit.focus(), null);

    // A press beside the answers leaves the keys where they were
    asking = true;
    frame(ask);
    frame(ask);
    hit(key.RIGHT, ask);
    click(700, 400, ask);
    frame(ask);
    assertEq(kit.focus(), "q:1");
    // Esc gives the safe answer
    hit(key.ESCAPE, ask);
    assertEq(answer, 0);
    // A press on an answer gives it
    asking = true;
    frame(ask);
    frame(ask);
    click(500, 260, ask);
    assertEq(answer, 1);
    // The key that asked the question does not answer it
    asking = true;
    answer = null;
    hit(key.ENTER, ask);
    assertEq(answer, null);
    hit(key.ESCAPE, ask);
    frame(ask);
    assertEq(kit.overlayOpen(), false);

    // Dropped with its second answer chosen, then asked again from a menu, which
    // holds its first frames back: the safe answer has the keys
    asking = true;
    frame(ask);
    frame(ask);
    hit(key.RIGHT, ask);
    assertEq(kit.focus(), "q:1");
    frame(scene);
    frame(scene);
    var menu = function () {
        kit.leaveLayer(kit.enterLayer(true));
    };
    frame(menu);
    frame(function () {
        menu();
        ask();
    });
    frame(ask);
    frame(ask);
    assertEq(kit.focus(), "q:0");
    hit(key.ESCAPE, ask);
    frame(ask);

    // An answer's own key gives it. A question with no safe answer takes no Enter
    // until one is chosen, and no Esc
    var file = function () {
        var out = kit.ask(
            "file",
            "It changed.",
            [
                { label: "KEEP", code: key.K, key: "K" },
                { label: "LOAD", code: key.L, key: "L" },
            ],
            { unsafe: true },
        );
        if (out !== null) answer = out;
    };
    answer = null;
    frame(file);
    assertEq(kit.focus(), null);
    hit(key.ENTER, file);
    assertEq(answer, null);
    hit(key.ESCAPE, file);
    assertEq(answer, null);
    hit(key.L, file);
    assertEq(answer, 1);
    hit(key.K, file);
    assertEq(answer, 0);
    frame(file);
    hit(key.LEFT, file);
    assertEq(kit.focus(), "file:1");
    hit(key.RIGHT, file);
    assertEq(kit.focus(), "file:0");
    answer = null;
    hit(key.ENTER, file);
    assertEq(answer, 0);
    frame(scene);
    frame(scene);

    // The foot of a pop-up: CANCEL and what it does, with what is wrong at the left
    var foot = { done: false, quit: false };
    var error = "";
    var asked = function () {
        kit.popup("foot", "NAME", 200, 60, function (body) {
            var now = kit.popupFoot("foot", body, "MAKE", { error: error, disabled: error !== "" });
            foot = { done: foot.done || now.done, quit: foot.quit || now.quit };
        });
    };
    frame(asked);
    frame(asked);
    var right = { x: 480 + 100 - 6 - 8, y: 250 + 30 - 6 - 7 };
    click(right.x, right.y, asked);
    assert(foot.done && !foot.quit);
    foot = { done: false, quit: false };
    click(right.x - 60, right.y, asked);
    assert(foot.quit && !foot.done);
    foot = { done: false, quit: false };
    error = "No name";
    frame(asked);
    assert(printed().indexOf("No name") >= 0);
    click(right.x, right.y, asked);
    assert(!foot.done);
    frame(scene);
    frame(scene);
})();

// ─── The list of keys ────────────────────────────────────────────────────────

(function () {
    var box = { x: 10, y: 10, w: 40, h: 14 };
    var other = { x: 10, y: 40, w: 40, h: 14 };
    var listed = function () {
        return kit
            .keys()
            .map(function (entry) {
                return entry.key + "=" + entry.name;
            })
            .join();
    };
    var items = [{ label: "Copy", key: "Ctrl+D", does: "Copy it" }, "line", { label: "Delete" }];
    var picked = null;
    var opts = {};
    var scene = function () {
        kit.button("play", box, "PLAY", { key: "F5", key2: "Ctrl+R", does: "Play the game" });
        kit.button("note", other, "NOTE", { key: "Z", does: "" });
        picked = kit.menuButton("more", { x: 10, y: 70, w: 14, h: 14 }, "", items, opts).picked;
    };

    // A second key, what the key does, a key that is left out, and a menu that is shut
    frame(scene);
    frame(scene);
    assertEq(listed(), "F5 · Ctrl+R=Play the game,Ctrl+D=Copy it");
    // The tip has the control's name, and both keys
    point(12, 12);
    for (var idx = 0; idx <= kit.TIP_FRAMES + 1; idx++) frame(scene);
    assertEq(kit.tipShown().lines.join("/"), "PLAY · F5 · Ctrl+R");

    // Under a cover a control takes no press and has no tip, and its key is listed
    var hit = null;
    var covered = function () {
        kit.cover(true);
        hit = kit.button("play", box, "PLAY", { key: "F5" });
        kit.cover(false);
        assertEq(kit.keysSoFar().length, 1);
        kit.button("note", other, "NOTE", { key: "Z" });
    };
    frame(covered);
    assert(kit.tipShown() === null);
    click(12, 12, covered);
    assert(!hit.pressed && !hit.hover);
    assertEq(listed(), "F5=PLAY,Z=NOTE");
    // ... and one that has the keys keeps them
    kit.setFocus("play");
    frame(covered);
    frame(covered);
    assertEq(kit.focus(), "play");
    kit.setFocus(null);

    // A menu's button that can no longer be pressed shuts the menu
    click(14, 74, scene);
    frame(scene);
    assert(kit.overlayOpen());
    opts = { disabled: true };
    frame(scene);
    frame(scene);
    assert(!kit.overlayOpen() && picked === null);
    opts = {};
    point(300, 300);
    frame(scene);
    frame(scene);
    assert(!kit.overlayOpen());

    // Arrows the caller has taken do not move a list that has the keys, in that frame alone
    var chosen = 0;
    var rows = function () {
        chosen = kit.list("rows", { x: 10, y: 10, w: 80, h: 60 }, 5, chosen, function () {}).chosen;
    };
    frame(rows);
    kit.setFocus("rows");
    frame(rows);
    kit.takeArrows();
    keysHit[key.DOWN] = true;
    frame(rows);
    assertEq(chosen, 0);
    keysHit[key.DOWN] = true;
    frame(rows);
    assertEq(chosen, 1);
    kit.setFocus(null);
    keysHit = {};
    frame(function () {});
    frame(function () {});
})();

// ─── Moving with the keys and a gamepad ──────────────────────────────────────

var padDown = {}; // the buttons held
var padHit = {}; // the buttons pressed this frame
var stick = { x: 0, y: 0 };
var pad = {
    UP: 1,
    DOWN: 2,
    LEFT: 3,
    RIGHT: 4,
    A: 5,
    B: 6,
    START: 7,
    LX: 0,
    LY: 1,
    connected: function (index) {
        return index === 0;
    },
    btn: function (button) {
        return !!padDown[button];
    },
    btnp: function (button) {
        return !!padHit[button];
    },
    axis: function (axis) {
        return axis === 0 ? stick.x : stick.y;
    },
};
var acts = {}; // the actions pressed this frame
var input = {
    btn: function (name) {
        return !!acts[name];
    },
    btnp: function (name) {
        return !!acts[name];
    },
};
key.SPACE = 40;
key.Z = 41;

/** Run a frame that moves the focus with the keys and a gamepad. */
function navFrame(scene) {
    var out;
    var begin = kit.begin;
    taken = false;
    wheelTaken = false;
    typed = null;
    drawn = [];
    frames++;
    begin({ nav: true });
    asked = {};
    out = scene();
    kit.end();
    if (holder !== null && !ptr.down && !asked[holder]) holder = null;
    ptr.was = ptr.down;
    ptr.rightWas = ptr.right;
    keysHit = {};
    padHit = {};
    acts = {};
    return out;
}

/** Press a gamepad's button for a frame, and let go of it for another. */
function padTap(button, scene) {
    var out;
    padHit[button] = true;
    out = navFrame(scene);
    navFrame(scene);
    return out;
}

/** The same with a key. */
function keyTap(code, scene) {
    var out;
    keysHit[code] = true;
    out = navFrame(scene);
    navFrame(scene);
    return out;
}

/** Leave the menu that was on screen: the next scene opens as new. */
function away() {
    frames += 10;
    point(-100, -100, false);
    ptr.was = false;
    kit.navInput({});
}

(function testNavMoves() {
    var presses = [];
    var go = function (id, x, y, w, opts) {
        if (kit.button(id, { x: x, y: y, w: w, h: 14 }, id, opts).pressed) presses.push(id);
    };
    // One wide button over two halves, and one far to the right
    var scene = function () {
        go("top", 10, 10, 100);
        go("off", 10, 28, 100, { disabled: true });
        go("left", 10, 46, 48);
        go("right", 62, 46, 48);
        go("far", 300, 50, 40);
    };
    away();
    navFrame(scene);
    assertEq(kit.focus(), "top", "the first drawn has the focus");
    navFrame(scene);
    assertEq(edgeCol(), kit.theme.focus);
    assertEq(fillAt(12, 12), kit.theme.over, "and is lit");

    padTap(pad.UP, scene);
    assertEq(kit.focus(), "top", "nothing is above it, and it does not wrap");
    padHit[pad.DOWN] = true;
    navFrame(scene);
    assertEq(kit.focus(), "left", "past the disabled one");
    assert(kit.focusMoved());
    navFrame(scene);
    assert(!kit.focusMoved(), "said once");
    padTap(pad.RIGHT, scene);
    assertEq(kit.focus(), "right");
    keyTap(key.RIGHT, scene);
    assertEq(kit.focus(), "far");
    keyTap(key.LEFT, scene);
    assertEq(kit.focus(), "right");
    padTap(pad.UP, scene);
    assertEq(kit.focus(), "top");

    // Confirm presses, once
    padTap(pad.A, scene);
    assertEq(presses.join(), "top");
    keyTap(key.Z, scene);
    keyTap(key.SPACE, scene);
    keyTap(key.ENTER, scene);
    assertEq(presses.length, 4);

    // Back is the game's when nothing is open
    var backs = 0;
    var withBack = function () {
        if (kit.back()) backs++;
        scene();
    };
    padTap(pad.B, withBack);
    keyTap(key.X, withBack);
    assertEq(backs, 2);

    // Without nav none of it does anything
    padHit[pad.A] = true;
    keysHit[key.DOWN] = true;
    presses = [];
    frame(scene);
    assertEq(presses.length, 0);
    assert(!kit.back());
    padHit = {};
})();

(function testNavHeld() {
    var scene = function () {
        for (var at = 0; at < 9; at++) {
            kit.button("b" + at, { x: 10, y: 10 + at * 18, w: 60, h: 14 }, "B");
        }
    };
    var run = function (count) {
        while (count-- > 0) navFrame(scene);
    };
    away();
    navFrame(scene);
    padDown[pad.DOWN] = true;
    run(1);
    assertEq(kit.focus(), "b1");
    run(23);
    assertEq(kit.focus(), "b1", "it waits");
    run(1);
    assertEq(kit.focus(), "b2", "then repeats");
    run(5);
    assertEq(kit.focus(), "b2");
    run(1);
    assertEq(kit.focus(), "b3");
    padDown = {};
    run(1);

    // The stick counts past half way
    stick.y = -0.4;
    run(1);
    assertEq(kit.focus(), "b3");
    stick.y = -0.8;
    run(1);
    assertEq(kit.focus(), "b2");
    stick.y = 0;
    run(1);

    // What is held or pressed as a menu opens does nothing until it is let go
    away();
    padDown[pad.DOWN] = true;
    padHit[pad.A] = true;
    var pressed = false;
    var opening = function () {
        scene();
        if (kit.button("b0", { x: 200, y: 10, w: 60, h: 14 }, "B").pressed) pressed = true;
    };
    for (var at = 0; at < 60; at++) navFrame(opening);
    assertEq(kit.focus(), "b0", "a new menu starts from its first control");
    assert(!pressed);
    padDown = {};
    navFrame(scene);
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "b1");

    // One the game names has the focus instead, and the button that opened it does not press it
    away();
    kit.setFocus("b4");
    padHit[pad.A] = true;
    navFrame(scene);
    navFrame(scene);
    assertEq(kit.focus(), "b4");
})();

(function testNavActions() {
    var pressed = 0;
    var scene = function () {
        if (kit.button("one", { x: 10, y: 10, w: 60, h: 14 }, "ONE").pressed) pressed++;
        kit.button("two", { x: 10, y: 30, w: 60, h: 14 }, "TWO");
    };
    away();
    kit.navInput({ confirm: "swing", down: "walk" });
    navFrame(scene);
    padTap(pad.A, scene);
    keyTap(key.DOWN, scene);
    assertEq(pressed, 0, "the kit's own are replaced");
    assertEq(kit.focus(), "one");
    acts.swing = true;
    navFrame(scene);
    assertEq(pressed, 1);
    acts.walk = true;
    navFrame(scene);
    assertEq(kit.focus(), "two");
    navFrame(scene);
    padTap(pad.UP, scene);
    assertEq(kit.focus(), "one", "one left out is the kit's");
})();

(function testNavPointer() {
    var presses = 0;
    var scene = function () {
        if (kit.button("one", { x: 10, y: 10, w: 60, h: 14 }, "ONE").pressed) presses++;
        if (kit.button("two", { x: 10, y: 30, w: 60, h: 14 }, "TWO").pressed) presses++;
    };
    away();
    navFrame(scene);
    padTap(pad.DOWN, scene);
    // A press works as before and hides the focus, which stays where it was
    point(20, 15, true);
    navFrame(scene);
    assertEq(presses, 1);
    assertEq(edgeCol(), -1);
    point(20, 15, false);
    navFrame(scene);
    assertEq(kit.focus(), "two");
    assertEq(fillAt(12, 12), kit.theme.over, "the one under the pointer is lit");
    // The first button shows it again and does no more
    padTap(pad.A, scene);
    assertEq(presses, 1);
    assertEq(edgeCol(), kit.theme.focus);
    assertEq(fillAt(12, 12), kit.theme.raised, "a pointer that rests lights nothing");
    padTap(pad.A, scene);
    assertEq(presses, 2);
    point(21, 15, false);
    navFrame(scene);
    assertEq(fillAt(12, 12), kit.theme.over, "until it moves");
})();

(function testNavValues() {
    var pick = 0;
    var vol = 2;
    var pips = 2;
    var num = 5;
    var tab = 0;
    var tick = false;
    var scene = function () {
        pick = kit.choice("pick", { x: 10, y: 10, w: 90, h: 14 }, ["A", "B", "C"], pick).value;
        vol = kit.slider("vol", { x: 10, y: 30, w: 60, h: 14 }, vol, { min: 0, max: 4 }).value;
        pips = kit.slider("pips", { x: 10, y: 50, w: 60, h: 14 }, pips, {
            min: 0,
            max: 3,
            look: "pips",
        }).value;
        num = kit.stepper("num", { x: 10, y: 70, w: 70, h: 14 }, num, { min: 0, max: 6 }).value;
        tab = kit.tabs("tab", { x: 10, y: 90, w: 90, h: 14 }, ["P", "Q"], tab).value;
        if (kit.check("tick", { x: 10, y: 110, w: 60, h: 14 }, "T", tick).changed) tick = !tick;
        kit.button("side", { x: 200, y: 10, w: 40, h: 100 }, "S");
    };
    away();
    navFrame(scene);
    assertEq(kit.focus(), "pick", "a control of several parts is one stop");
    padTap(pad.RIGHT, scene);
    assertEq(pick, 1);
    padTap(pad.RIGHT, scene);
    padTap(pad.RIGHT, scene);
    assertEq(pick, 2, "it stops at its last");
    assertEq(kit.focus(), "pick", "and keeps the sideways keys");
    padTap(pad.A, scene);
    assertEq(pick, 0, "confirm goes round");

    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "vol");
    padTap(pad.LEFT, scene);
    assertEq(vol, 1);
    keyTap(key.ENTER, scene);
    assertEq(kit.focus(), "vol", "Enter does not take the focus away");
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "pips");
    padTap(pad.RIGHT, scene);
    padTap(pad.RIGHT, scene);
    assertEq(pips, 3);
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "num");
    padTap(pad.RIGHT, scene);
    padTap(pad.RIGHT, scene);
    assertEq(num, 6);
    padTap(pad.DOWN, scene);
    padTap(pad.RIGHT, scene);
    assertEq(tab, 1);
    padTap(pad.DOWN, scene);
    padTap(pad.A, scene);
    assertEq(tick, true);
    assertEq(num, 6);
})();

(function testNavList() {
    var chosen = -1;
    var opened = 0;
    var inner = 0;
    var scene = function () {
        kit.button("over", { x: 10, y: 10, w: 60, h: 14 }, "O");
        var res = kit.list("rows", { x: 10, y: 30, w: 80, h: 36 }, 5, chosen, function (row, box) {
            if (kit.button("in" + row, { x: box.x + 60, y: box.y, w: 12, h: 12 }, "x").pressed)
                inner++;
        });
        chosen = res.chosen;
        if (res.opened) opened++;
        kit.button("under", { x: 10, y: 80, w: 60, h: 14 }, "U");
    };
    away();
    navFrame(scene);
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "rows");
    assertEq(chosen, -1);
    padTap(pad.A, scene);
    assertEq(opened, 0, "no row is chosen yet");
    for (var at = 0; at < 5; at++) padTap(pad.DOWN, scene);
    assertEq(chosen, 4);
    assertEq(kit.focus(), "rows");
    padTap(pad.A, scene);
    assertEq(opened, 1);
    assertEq(inner, 0);
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "under", "it leaves at the last row");
    assertEq(chosen, 4);
    padTap(pad.UP, scene);
    assertEq(kit.focus(), "rows");
    for (at = 0; at < 4; at++) padTap(pad.UP, scene);
    assertEq(chosen, 0);
    padTap(pad.UP, scene);
    assertEq(kit.focus(), "over");
})();

(function testNavPopup() {
    var open = false;
    var asking = null;
    var answer = null;
    var backs = 0;
    var gone = 0;
    var scene = function () {
        if (kit.back()) backs++;
        kit.button("first", { x: 10, y: 10, w: 60, h: 14 }, "F");
        if (kit.button("open", { x: 10, y: 30, w: 60, h: 14 }, "OPEN").pressed) open = true;
        if (open) {
            var res = kit.popup("pop", "POP", 200, 100, function (body) {
                if (kit.button("a", { x: body.x, y: body.y, w: 60, h: 14 }, "A").pressed) gone++;
                kit.button("b", { x: body.x, y: body.y + 20, w: 60, h: 14 }, "B");
            });
            if (res.closed) open = false;
        }
        if (asking) {
            answer = kit.ask("ask", "Sure?", ["NO", "YES"], asking);
            if (answer !== null) asking = null;
        }
    };
    away();
    navFrame(scene);
    padTap(pad.DOWN, scene);
    padTap(pad.A, scene);
    assert(open);
    assertEq(kit.focus(), "a", "a pop-up takes the focus to its first control, not its cross");
    assertEq(gone, 0, "the press that opened it presses nothing in it");
    padTap(pad.DOWN, scene);
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "b", "and keeps it");
    padTap(pad.B, scene);
    assert(!open);
    assertEq(backs, 0, "Back closed the pop-up and no more");
    assertEq(kit.focus(), "open", "the focus goes back to what opened it");
    padTap(pad.B, scene);
    assertEq(backs, 1);

    // A question over a pop-up
    padTap(pad.A, scene);
    padTap(pad.DOWN, scene);
    asking = {};
    navFrame(scene);
    navFrame(scene);
    assertEq(kit.focus(), "ask:0");
    padTap(pad.RIGHT, scene);
    assertEq(kit.focus(), "ask:1");
    padHit[pad.A] = true;
    navFrame(scene);
    assertEq(answer, 1);
    navFrame(scene);
    navFrame(scene);
    assertEq(kit.focus(), "b", "back in the pop-up, where it was");
    asking = {};
    navFrame(scene);
    navFrame(scene);
    padHit[pad.B] = true;
    navFrame(scene);
    assertEq(answer, 0, "Back gives the safe answer");
    navFrame(scene);
    navFrame(scene);
    assert(open);

    // None of its answers is safe: none has the focus until a direction is pressed
    asking = { unsafe: true };
    navFrame(scene);
    navFrame(scene);
    assertEq(kit.focus(), null);
    padTap(pad.A, scene);
    padTap(pad.B, scene);
    assert(asking !== null);
    padTap(pad.RIGHT, scene);
    assertEq(kit.focus(), "ask:0");
    padHit[pad.A] = true;
    navFrame(scene);
    assertEq(answer, 0);
    navFrame(scene);
    padTap(pad.B, scene);
    assert(!open);
})();

(function testNavMenu() {
    var picked = null;
    var backs = 0;
    var items = ["line", { label: "ONE" }, { label: "TWO", disabled: true }, { label: "THREE" }];
    var scene = function () {
        if (kit.back()) backs++;
        var res = kit.menuButton("more", { x: 10, y: 10, w: 40, h: 14 }, "MORE", items);
        if (res.picked !== null) picked = res.picked;
        kit.button("next", { x: 10, y: 30, w: 40, h: 14 }, "N");
    };
    away();
    navFrame(scene);
    navFrame(scene);
    padTap(pad.A, scene);
    assert(kit.overlayOpen());
    assertEq(picked, null);
    padTap(pad.DOWN, scene);
    padTap(pad.A, scene);
    assertEq(picked, 3, "it starts on its first line, and passes one that is off");
    navFrame(scene);
    assert(!kit.overlayOpen());
    assertEq(kit.focus(), "more", "the focus stayed on its button");
    padTap(pad.A, scene);
    padTap(pad.B, scene);
    navFrame(scene);
    assert(!kit.overlayOpen());
    assertEq(backs, 0);
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "next");
})();

(function testNavTyping() {
    var text = "ab";
    var num = 5;
    var scene = function () {
        text = kit.textField("name", { x: 10, y: 10, w: 80, h: 14 }, text).text;
        num = kit.stepper("num", { x: 10, y: 30, w: 80, h: 14 }, num, { min: 0, max: 99 }).value;
    };
    away();
    navFrame(scene);
    navFrame(scene);
    assertEq(kit.focus(), "name");
    assert(!kit.typing(), "having the focus is not typing");
    typing.push({ text: "z" });
    keysHit[key.Z] = true;
    navFrame(scene);
    assert(kit.typing());
    assertEq(text, "ab", "the key that starts the typing is not text");
    typing = [];
    // Its keys are text now, and do not move or confirm
    typing.push({ text: "x" });
    keysHit[key.X] = true;
    navFrame(scene);
    assert(kit.typing());
    assert(text.indexOf("x") >= 0);
    keysHit[key.DOWN] = true;
    navFrame(scene);
    assertEq(kit.focus(), "name");
    keyTap(key.ENTER, scene);
    assert(!kit.typing());
    assertEq(kit.focus(), "name", "Enter ends it and the focus stays");
    // A gamepad is never stuck in a field
    padTap(pad.A, scene);
    assert(kit.typing());
    padTap(pad.DOWN, scene);
    assert(!kit.typing());
    assertEq(kit.focus(), "name");
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "num");
    padTap(pad.RIGHT, scene);
    assertEq(num, 6);

    // A number pressed with the mouse is typed as before, and the focus is then on its stepper
    point(50, 35, true);
    navFrame(scene);
    point(50, 35, false);
    typing.push({ text: "42" });
    navFrame(scene);
    assert(kit.typing());
    padTap(pad.B, scene);
    assertEq(num, 42);
    assertEq(kit.focus(), "num");
})();

(function testNavScroll() {
    var scene = function () {
        kit.scrollArea("area", { x: 10, y: 10, w: 100, h: 40 }, 200, function (inner) {
            for (var at = 0; at < 10; at++) {
                kit.button("s" + at, { x: inner.x, y: inner.y + at * 20, w: 60, h: 14 }, "S");
            }
        });
        kit.button("below", { x: 10, y: 60, w: 60, h: 14 }, "B");
    };
    away();
    navFrame(scene);
    for (var at = 0; at < 9; at++) padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "s9", "through those that are scrolled away");
    assertEq(kit.scrollPos("area"), 154, "each is brought into view");
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "below");
    padTap(pad.UP, scene);
    assertEq(kit.focus(), "s9", "from outside, to one that shows");
    for (at = 0; at < 9; at++) padTap(pad.UP, scene);
    assertEq(kit.scrollPos("area"), 0);
    kit.setFocus("below");
    navFrame(scene);
    padTap(pad.UP, scene);
    assertEq(kit.focus(), "s1", "never to one that is scrolled out of view");
    away();
    frame(function () {});
    frame(function () {});
})();

(function testNavUnsafeAfterMenu() {
    var asking = false;
    var popped = false;
    var answer = null;
    var scene = function () {
        if (
            kit.menuButton("more", { x: 10, y: 10, w: 40, h: 14 }, "M", [{ label: "DELETE" }])
                .picked === 0
        ) {
            asking = true;
        }
        if (kit.button("pops", { x: 10, y: 30, w: 40, h: 14 }, "P").pressed) popped = true;
        if (popped) {
            kit.popup("pop", "POP", 200, 100, function (body) {
                if (kit.button("del", { x: body.x, y: body.y, w: 60, h: 14 }, "D").pressed) {
                    popped = false;
                    asking = true;
                }
            });
        }
        if (asking) {
            answer = kit.ask("sure", "Sure?", ["YES", "NO"], { unsafe: true });
            if (answer !== null) asking = false;
        }
    };
    var check = function (from) {
        navFrame(scene);
        assert(asking);
        assertEq(kit.focus(), null, "no answer has the focus after " + from);
        padTap(pad.A, scene);
        assertEq(answer, null);
        padTap(pad.RIGHT, scene);
        padHit[pad.A] = true;
        navFrame(scene);
        assertEq(answer, 0);
        answer = null;
        navFrame(scene);
        navFrame(scene);
    };
    away();
    navFrame(scene);
    padTap(pad.A, scene);
    padTap(pad.A, scene);
    check("a menu");
    padTap(pad.DOWN, scene);
    padTap(pad.A, scene);
    assertEq(kit.focus(), "del");
    padTap(pad.A, scene);
    check("a pop-up");
})();

(function testNavMouseAction() {
    var presses = [];
    var scene = function () {
        if (kit.button("one", { x: 10, y: 10, w: 60, h: 14 }, "ONE").pressed) presses.push("one");
        if (kit.button("two", { x: 10, y: 30, w: 60, h: 14 }, "TWO").pressed) presses.push("two");
    };
    away();
    kit.navInput({ confirm: "swing" });
    navFrame(scene);
    navFrame(scene);
    acts.swing = true; // the left button is bound to it
    point(20, 35, true);
    navFrame(scene);
    assertEq(presses.join(), "two", "a click presses what it is on, and no more");
    point(20, 35, false);
    navFrame(scene);
})();

(function testNavFieldGiven() {
    var text = "ab";
    var num = 5;
    var entered = 0;
    var to = "f";
    var scene = function () {
        if (kit.button("rename", { x: 10, y: 10, w: 60, h: 14 }, "R").pressed) {
            kit.setFocus(to, true);
        }
        var res = kit.textField("f", { x: 10, y: 30, w: 80, h: 14 }, text);
        text = res.text;
        if (res.entered) entered++;
        num = kit.stepper("n", { x: 10, y: 50, w: 80, h: 14 }, num, { min: 0, max: 99 }).value;
    };
    away();
    navFrame(scene);
    padTap(pad.UP, scene); // the last test ended with the mouse: this shows the focus
    keysHit[key.ENTER] = true;
    typing.push({ enter: true });
    navFrame(scene);
    typing = [];
    navFrame(scene);
    assert(kit.typing(), "the Enter that gave it the keys does not end the typing");
    assertEq(entered, 0);
    typing.push({ enter: true });
    navFrame(scene);
    assertEq(entered, 1);
    navFrame(scene);
    padTap(pad.UP, scene);
    to = "n:value";
    keysHit[key.ENTER] = true;
    typing.push({ enter: true });
    navFrame(scene);
    typing = [];
    navFrame(scene);
    assert(kit.typing(), "nor in a stepper");
    padTap(pad.START, scene);
    assert(!kit.typing(), "any button of a gamepad ends it");
    assertEq(kit.focus(), "n");
})();

(function testNavStepper() {
    var sizes = [8, 16, 32];
    var val = 16;
    var num = 20;
    var live = 5;
    var scene = function () {
        kit.button("top", { x: 10, y: 10, w: 60, h: 14 }, "T");
        val = kit.stepper("s", { x: 10, y: 30, w: 80, h: 14 }, val, {
            min: 8,
            max: 32,
            move: function (from, steps) {
                return sizes[sizes.indexOf(from) + steps];
            },
        }).value;
        num = kit.stepper("n", { x: 10, y: 50, w: 80, h: 14 }, num, { min: 0, max: 99 }).value;
        live = kit.stepper("l", { x: 10, y: 70, w: 80, h: 14 }, live, {
            min: 0,
            max: 99,
            live: true,
        }).value;
    };
    away();
    navFrame(scene);
    padTap(pad.DOWN, scene);
    padTap(pad.RIGHT, scene);
    padTap(pad.RIGHT, scene);
    assertEq(val, 32, "it does not go past its limit");
    padTap(pad.DOWN, scene);
    keysDown[key.LSHIFT] = true;
    keyTap(key.RIGHT, scene);
    keysDown = {};
    assertEq(num, 30, "ten steps with Shift");

    point(50, 75, true);
    navFrame(scene);
    point(50, 75, false);
    navFrame(scene);
    assert(kit.typing());
    point(400, 300, true);
    navFrame(scene);
    point(400, 300, false);
    navFrame(scene);
    navFrame(scene);
    assert(!kit.typing());
    assertEq(kit.focus(), "l", "a press elsewhere leaves the focus on a live stepper");
})();

(function testNavScrolledAway() {
    var presses = 0;
    var scene = function () {
        kit.scrollArea("outer", { x: 10, y: 10, w: 120, h: 60 }, 300, function (out) {
            var rect = { x: out.x, y: out.y + 100, w: 110, h: 40 };
            kit.scrollArea("inner", rect, 200, function (inner) {
                for (var at = 0; at < 10; at++) {
                    var box = { x: inner.x, y: inner.y + at * 20, w: 60, h: 14 };
                    if (kit.button("i" + at, box, "I").pressed) presses++;
                }
            });
        });
    };
    kit.scrollTo("outer", 0);
    kit.scrollTo("inner", 0);
    away();
    navFrame(scene);
    navFrame(scene);
    assertEq(kit.focus(), "i0");
    assertEq(kit.scrollPos("outer"), 54, "the area around an area scrolls too");
    kit.scrollTo("inner", 160);
    navFrame(scene);
    padTap(pad.A, scene);
    assertEq(presses, 0, "one scrolled out of view is not pressed");
    assertEq(kit.scrollPos("inner"), 0, "but brought back");
    padTap(pad.A, scene);
    assertEq(presses, 1);

    // After the mouse, the first key shows it again
    point(400, 300, true);
    navFrame(scene);
    point(400, 300, false);
    kit.scrollTo("inner", 160);
    navFrame(scene);
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "i0");
    assertEq(kit.scrollPos("inner"), 0);
})();

(function testNavStick() {
    var vol = 2;
    var scene = function () {
        vol = kit.slider("v", { x: 10, y: 10, w: 60, h: 14 }, vol, { min: 0, max: 9 }).value;
        for (var at = 0; at < 5; at++) {
            kit.button("b" + at, { x: 10, y: 30 + at * 20, w: 60, h: 14 }, "B");
        }
    };
    away();
    navFrame(scene);
    stick = { x: 0.85, y: 0.52 };
    navFrame(scene);
    assertEq(vol, 3, "a stick goes the way it is pushed furthest");
    assertEq(kit.focus(), "v");
    stick = { x: 0, y: 0 };
    navFrame(scene);
    for (var at = 0; at < 6; at++) {
        stick.y = at % 2 ? 0.49 : 0.51;
        navFrame(scene);
    }
    assertEq(kit.focus(), "b0", "one that trembles at the edge is pushed once");
    stick = { x: 0, y: 0 };
    navFrame(scene);
})();

(function testNavHeldOver() {
    var text = "ab";
    var open = false;
    var count;
    var scene = function () {
        text = kit.textField("f", { x: 10, y: 10, w: 80, h: 14 }, text).text;
        kit.button("side", { x: 200, y: 10, w: 60, h: 14 }, "S");
        if (kit.button("open", { x: 10, y: 30, w: 60, h: 14 }, "O").pressed) open = true;
        if (open) {
            var res = kit.popup("pop", "POP", 200, 100, function (body) {
                for (var at = 0; at < 4; at++) {
                    kit.button("p" + at, { x: body.x, y: body.y + at * 16, w: 60, h: 14 }, "P");
                }
            });
            if (res.closed) open = false;
        }
    };
    away();
    navFrame(scene);
    padTap(pad.A, scene);
    keysDown[key.RIGHT] = true;
    navFrame(scene);
    typing.push({ enter: true });
    navFrame(scene);
    typing = [];
    assert(!kit.typing());
    for (count = 0; count < 40; count++) navFrame(scene);
    assertEq(kit.focus(), "f", "an arrow held from the typing does not move the focus");
    keysDown = {};
    navFrame(scene);

    padDown[pad.DOWN] = true;
    navFrame(scene);
    assertEq(kit.focus(), "open");
    padHit[pad.A] = true;
    for (count = 0; count < 60; count++) navFrame(scene);
    assert(open);
    assertEq(kit.focus(), "p0", "nor does one held as a pop-up opened");
    padDown = {};
    navFrame(scene);
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "p1");
    padTap(pad.B, scene);
})();

(function testNavAsked() {
    var scene = function () {
        kit.button("one", { x: 10, y: 10, w: 60, h: 14 }, "ONE");
        kit.button("two", { x: 10, y: 30, w: 60, h: 14 }, "TWO");
    };
    away();
    navFrame(scene);
    padHit[pad.DOWN] = true;
    navFrame(scene);
    assert(kit.focusMoved());
    assert(kit.hasKeys());
    // The menu is gone, and the game goes on
    frames++;
    assert(!kit.focusMoved(), "the move is not told of again");
    frames++;
    assert(!kit.hasKeys(), "a menu that is gone has no keys");
    assertEq(kit.focus(), null);
    kit.setFocus("two");
    assertEq(kit.focus(), "two", "one named for the next menu is told");
    away();
    navFrame(scene);
    assertEq(kit.focus(), "two");
})();

(function testNavTypingGone() {
    var open = false;
    var text = "";
    var scene = function () {
        kit.button("first", { x: 10, y: 10, w: 60, h: 14 }, "F");
        if (kit.button("open", { x: 10, y: 30, w: 60, h: 14 }, "O").pressed) {
            open = true;
            kit.setFocus("f", true);
        }
        if (open) {
            kit.popup("pop", "POP", 200, 100, function (body) {
                var rect = { x: body.x, y: body.y, w: 60, h: 14 };
                text = kit.textField("f", rect, text).text;
            });
        }
    };
    away();
    navFrame(scene);
    padTap(pad.DOWN, scene);
    padTap(pad.A, scene);
    assert(kit.typing());
    open = false;
    navFrame(scene);
    navFrame(scene);
    assertEq(kit.focus(), "open", "the focus goes back though the typing had not ended");
})();

(function testNavCover() {
    var over = false;
    var pick = 0;
    var scene = function () {
        if (over) kit.cover(true);
        kit.button("first", { x: 10, y: 10, w: 60, h: 14 }, "F");
        pick = kit.choice("pick", { x: 10, y: 30, w: 90, h: 14 }, ["A", "B"], pick).value;
        kit.cover(false);
    };
    away();
    navFrame(scene);
    padTap(pad.DOWN, scene);
    assertEq(kit.focus(), "pick");
    over = true;
    navFrame(scene);
    navFrame(scene);
    over = false;
    navFrame(scene);
    navFrame(scene);
    assertEq(kit.focus(), "pick", "a control of several parts keeps it under a cover");
})();

(function testNavListHover() {
    var lit = -1;
    var scene = function () {
        kit.list("rows", { x: 10, y: 10, w: 80, h: 36 }, 3, 0, function (row, box, state) {
            if (state.hover) lit = row;
        });
    };
    away();
    point(20, 35, false);
    navFrame(scene);
    assertEq(lit, 2);
    padTap(pad.A, scene);
    lit = -1;
    navFrame(scene);
    assertEq(lit, -1, "a pointer that rests lights no row");
})();

// ─── Fitting a game's screen ─────────────────────────────────────────────────

/** The first print of a text in this frame: its x and its y, or null. */
function printAt(text) {
    for (var at = 0; at < drawn.length; at++) {
        if (drawn[at][0] === "print" && drawn[at][1] === text) {
            return { x: drawn[at][2], y: drawn[at][3], col: drawn[at][4] };
        }
    }
    return null;
}

(function testFitCaps() {
    var draw = function () {
        kit.button("b", { x: 10, y: 100, w: 60, h: 20 }, "GO");
        return printAt("GO").y;
    };
    // The rows above the capitals and their height, by how tall a line is
    [
        [6, 0, 5],
        [9, 1, 6],
        [13, 2, 9],
        [15, 2, 10],
        [20, 3, 13],
    ].forEach(function (font) {
        lineH = font[0];
        assertEq(frame(draw), 100 + Math.floor((20 - font[2]) / 2) - font[1], "line " + font[0]);
    });
    // A font of the game's own
    lineH = 11;
    kit.setCaps({ top: 4, h: 6 });
    assertEq(frame(draw), 100 + 7 - 4);
    kit.setCaps(null);
    lineH = 9;
    assertEq(frame(draw), 100 + 7 - 1, "with nothing, the engine's again");
})();

(function testFitSizes() {
    var was = Object.assign({}, kit.size);
    var items = [{ label: "ONE" }, { label: "TWO" }];
    kit.setSizes({ ctrl: 20, pad: 8 });
    assertEq(kit.buttonW("GO"), 2 * 8 + 12);
    kit.setSizes({ gap: undefined });
    assertEq(kit.size.gap, was.gap, "one left out stays");
    frames += 10;
    frame(function () {
        kit.popup("pop", "POP", 100, 80, function (body) {
            var cross = kit.titleH() + 1;
            assertEq(body.y, 210 + cross);
            assert(cross >= 2 + kit.size.ctrl, "the cross is above the body");
        });
    });
    frame(function () {});
    frames += 10;
    frame(function () {
        kit.menu("m", { x: 10, y: 10, w: 40, h: 14 }, items);
    });
    assertEq(printAt("TWO").y - printAt("ONE").y, 20, "a menu's lines are as tall as a button");
    kit.setSizes(was);
    assertEq(kit.size.ctrl, 14);
    frame(function () {});
})();

(function testFitTheme() {
    var was = Object.assign({}, kit.theme);
    var main = { back: 1, panel: 2, raised: 3, text: 4, textDim: 5, focus: 6 };
    var items = [{ label: "ONE", tick: true }, { label: "TWO" }];
    kit.setTheme(Object.assign({ error: 9 }, main));
    assertEq(kit.theme.error, 9);
    kit.setTheme(main);
    assertEq(kit.theme.error, 6, "one left out is taken from the six again");
    kit.ROLES.forEach(function (role) {
        assert(kit.theme[role] >= 1 && kit.theme[role] <= 6, role);
    });
    assertEq(kit.theme.onText, 1);
    assertEq(kit.theme.on, 4);

    // With no colour for what the pointer is on, it is shown all the same
    away();
    point(20, 15, false);
    frame(function () {
        kit.button("b", { x: 10, y: 10, w: 60, h: 14 }, "GO");
    });
    assertEq(edgeCol(), 5);
    [
        function () {
            kit.stepper("st", { x: 10, y: 10, w: 80, h: 14 }, 5, { min: 0, max: 9 });
        },
        function () {
            kit.foldRow("fo", { x: 10, y: 10, w: 80, h: 14 }, "F", true);
        },
    ].forEach(function (control) {
        frame(control);
        assertEq(edgeCol(), 5);
    });

    // The answer that has the focus is told from the other, whatever their kinds
    var answers = [
        { label: "STAY", kind: "accent" },
        { label: "QUIT", kind: "danger" },
    ];
    var asking = function () {
        kit.ask("q", "Quit?", answers);
    };
    var ringOf = function () {
        return drawn
            .filter(function (op) {
                return op[0] === "edge";
            })
            .slice(1) // the question's own
            .map(function (op) {
                return op[5];
            })
            .join();
    };
    away();
    navFrame(asking);
    padTap(pad.UP, asking);
    navFrame(asking);
    assertEq(kit.focus(), "q:0");
    assert(ringOf() !== "", "the first has an edge");
    padTap(pad.RIGHT, asking);
    navFrame(asking);
    assertEq(kit.focus(), "q:1");
    assertEq(ringOf(), "4", "an edge that shows on a fill of the focus");

    // A name that is not allowed is told while it is typed
    var edges = function (invalid) {
        kit.setFocus("bad", true);
        frame(function () {
            kit.textField("bad", { x: 10, y: 10, w: 60, h: 14 }, "x", { invalid: invalid });
        });
        return drawn.filter(function (op) {
            return op[0] === "edge";
        }).length;
    };
    assert(edges(true) > edges(false));
    kit.setFocus(null);
    away();
    var scene = function () {
        kit.menuButton("more", { x: 10, y: 10, w: 40, h: 14 }, "M", items);
    };
    navFrame(scene);
    navFrame(scene);
    padTap(pad.A, scene);
    if (!kit.overlayOpen()) padTap(pad.A, scene);
    navFrame(scene);
    assertEq(printAt("ONE").col, 1, "the line the keys are on is drawn on a fill of on");
    assertEq(printAt("TWO").col, 4);
    padTap(pad.B, scene);
    navFrame(scene);
    Object.assign(kit.theme, was);
})();

(function testFitShade() {
    var shaded = function (shade) {
        frames += 10;
        frame(function () {
            kit.popup("pop", "POP", 100, 60, function () {}, { shade: shade });
        });
        var popup = drawn.some(isDither);
        frame(function () {});
        frame(function () {
            kit.ask("ask", "Sure?", ["NO"], { shade: shade });
        });
        assertEq(drawn.some(isDither), popup);
        frame(function () {});
        frame(function () {});
        return popup;
    };
    var isDither = function (op) {
        return op[0] === "fillp";
    };
    assert(shaded(undefined));
    assert(shaded(true));
    assert(!shaded(false), "the game dims what it likes");
})();

(function testFitLetterGap() {
    // As in xs: 5 pixels of a letter and one of space
    spare = 1;
    assertEq(kit.charW(), 6);
    assertEq(kit.textW("GO"), 12);
    spare = 0;
})();

(function testFitLetterWidths() {
    // As in mavee, where an i is not as wide as a W
    narrow = 2;
    assertEq(kit.textW("Will"), 6 + 2 + 2 + 2);
    assertEq(kit.textW("il·"), 2 + 2 + 6);
    assertEq(kit.cutText("illilli", 14), "illilli", "all of it fits");
    assertEq(kit.cutText("WillWill", 20), "Will…");
    frame(function () {
        kit.button("b", { x: 10, y: 10, w: 60, h: 14 }, "ill");
        kit.print("il·Z", 100, 40, 7);
    });
    assertEq(printAt("ill").x, 10 + 27, "in the middle by its own width");
    assertEq(printAt("Z").x, 100 + 4 + 6);

    // With a space after each letter, as mavee has: the next piece starts after it
    spare = 1;
    assertEq(kit.textW("il"), 4);
    frame(function () {
        kit.print("il·Z", 100, 40, 7);
    });
    assertEq(printAt("Z").x, 100 + 4 + 6);
    spare = 0;

    // The caret goes where the letters are, and so does a press
    var text = "iiiiWW";
    var scene = function () {
        text = kit.textField("f", { x: 10, y: 10, w: 100, h: 14 }, text).text;
    };
    frames += 10;
    point(10 + 4 + 8, 15, true);
    frame(scene);
    point(10 + 4 + 8, 15, false);
    typing.push({ text: "Z" });
    frame(scene);
    typing = [];
    assertEq(text, "iiiiZWW");
    frame(scene);
    var caretX = drawn.filter(function (op) {
        return op[0] === "line" && op[1] === op[3];
    })[0][1];
    assertEq(caretX, 10 + 4 + 8 + 6);
    // More text than fits: the end is in view, and no more than fits is drawn
    text = "iiiiWWWWiiiiWWWWiiiiWWWW";
    keysHit[key.END] = true;
    frame(scene);
    frame(scene);
    var shown = drawn.filter(function (op) {
        return op[0] === "print";
    })[0][1];
    assert(kit.textW(shown) <= 92 && kit.textW(shown) > 92 - 6, shown);
    assertEq(shown.slice(-4), "WWWW");
    kit.setFocus(null);
    narrow = 6;
    frame(function () {});
})();

(function testWrapNothing() {
    assertEq(kit.wrapText("ab", 0).join(), "a,b", "a line has a character at least");
})();

(function testNavTips() {
    // The focus rests on every control: a tip that only repeats the label is not shown
    var rest = function (scene) {
        away();
        for (var at = 0; at < 60; at++) navFrame(scene);
        return kit.tipShown() && kit.tipShown().lines.join("/");
    };
    var box = { x: 10, y: 10, w: 60, h: 14 };
    var tipFor = function (label, opts) {
        return rest(function () {
            kit.button("tipped", box, label, opts);
        });
    };
    assertEq(tipFor("PLAY"), null);
    assertEq(tipFor("PLAY", { tip: "From the start" }), "PLAY/From the start");
    assertEq(tipFor("PLAY", { key: "F5" }), "PLAY · F5");
    assertEq(tipFor("", { name: "Play" }), "Play");

    // Nor under a mouse, in such a menu
    var scene = function () {
        kit.choice("pick", box, ["ON", "OFF"], 0);
    };
    away();
    navFrame(scene);
    point(14, 14, false);
    for (var at = 0; at < 60; at++) navFrame(scene);
    assertEq(kit.tipShown(), null);
    away();
    kit.setFocus(null);
})();

(function testNavOpenedByMouse() {
    // The press that opened a menu presses nothing in it, however long it is held
    var presses = 0;
    var scene = function () {
        if (kit.button("only", { x: 10, y: 10, w: 60, h: 14 }, "ONLY").pressed) presses++;
    };
    var tapAt = function () {
        point(20, 15, true);
        navFrame(scene);
        navFrame(scene);
        point(20, 15, false);
        navFrame(scene);
    };
    away();
    tapAt();
    assertEq(presses, 0);
    tapAt();
    assertEq(presses, 1, "the next one does");

    // The focus is hidden after it, and shows again in the next menu, where confirm presses at once
    assert(!kit.focusShown());
    away();
    navFrame(scene);
    assert(kit.focusShown());
    padTap(pad.A, scene);
    assertEq(presses, 2);
    away();
})();
