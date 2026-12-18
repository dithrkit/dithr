// ─── uikit — the editor's controls ───────────────────────────────────────────
//
// The kit itself (packages/editor/src/uikit, bundled as `Uikit`) runs here on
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
var ptr = { x: -100, y: -100, down: false, was: false };
var holder = null; // the id the left button went down on
var taken = false; // a rect took this frame's press
var drawn = []; // this frame's drawing: [what, ...arguments]
var typing = []; // what ui.textField is given, a frame each: { text, enter, esc }
var keysDown = {};
var keysHit = {};

var gfx = {
    textWidth: function (text) {
        return text.length * 6;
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
        return (button || 0) === 0 && ptr.down && !ptr.was;
    },
};

var key = {
    LEFT: 1,
    RIGHT: 2,
    ESCAPE: 3,
    ENTER: 4,
    LSHIFT: 5,
    RSHIFT: 6,
    btn: function (code) {
        return !!keysDown[code];
    },
    btnp: function (code) {
        return !!keysHit[code];
    },
};

var sys = {
    width: function () {
        return 960;
    },
    height: function () {
        return 500;
    },
};

var ui = {
    rect: function (x, y, w, h) {
        return { x: x, y: y, w: w, h: h };
    },
    // The engine's rule: a press belongs to the first rect asked that the
    // pointer is on, until the button comes up
    press: function (id, rect) {
        var inside =
            ptr.x >= rect.x &&
            ptr.y >= rect.y &&
            ptr.x < rect.x + rect.w &&
            ptr.y < rect.y + rect.h;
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
        if (holder === null && ptr.down && !ptr.was && inside && !taken) {
            holder = id;
            taken = true;
            res.pressed = true;
            res.clicks = 1;
        }
        if (holder === id) {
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
    textField: function (text, opts) {
        var input = typing.shift() || {};
        var add = (input.text || "").split("").filter(function (ch) {
            return !opts.allow || opts.allow.indexOf(ch) >= 0;
        });
        var out = input.clear ? "" : text;
        out = (out + add.join("")).slice(0, opts.max || 99);
        return {
            text: out,
            caret: out.length,
            changed: out !== text,
            submitted: !!input.enter,
            cancelled: !!input.esc,
        };
    },
};

/** Run a frame of controls; what `scene` gives back. */
function frame(scene) {
    var out;
    taken = false;
    drawn = [];
    kit.begin();
    out = scene();
    kit.end();
    ptr.was = ptr.down;
    keysHit = {};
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
    assertEq(fillAt(12, 12), T.hover);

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
    assertEq(fillAt(12, 12), T.accent);
    frame(scene({ kind: "danger" }));
    assertEq(fillAt(12, 12), T.raised);
    point(12, 12);
    frame(scene({ kind: "danger" }));
    assertEq(fillAt(12, 12), T.danger);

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
    assertEq(fillAt(12, 12), T.hover);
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

    // Text that does not fit is cut, and the whole of it is the tip
    point(12, 205);
    for (idx = 0; idx <= kit.TIP_FRAMES; idx++) {
        frame(function () {
            kit.label(box, "2 oil refill station");
        });
    }
    assertEq(drawn[0][1], "2 oil ref");
    assertEq(kit.tipShown().lines.join("/"), "2 oil refill station");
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

    // The colours can be changed by role
    kit.setTheme({ raised: 5 });
    point(500, 400);
    frame(scene);
    assertEq(fillAt(102, 12), 5);
    kit.setTheme({ raised: 3 });
})();
