"use strict";

// The small game in the guide docs/light.md is there to be copied: it type-checks, passes
// lint, builds, and lights its room between what lies in the dark and what always shines.

const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const { guideFiles, bundle, check } = require("./guide-games.js");

/** The one file of the game */
function game() {
    const files = guideFiles("light.md");
    assert.deepEqual(
        files.map(([name]) => name),
        ["src/main.ts"],
    );
    return files;
}

test("the guide's dark room type-checks and passes lint", (t) => check(t, game()));

test("the guide's dark room is lit by the player's lamp and its torches", (t) => {
    let calls = [];
    let shades;
    const pressed = new Set();
    const note =
        (name) =>
        (...args) =>
            calls.push([name, ...args]);
    const world = vm.createContext({
        gfx: {
            shades: (...args) => (shades = args),
            ...Object.fromEntries(
                ["cls", "line", "rectfill", "circfill", "print", "relight"].map((name) => [
                    name,
                    note(name),
                ]),
            ),
        },
        sys: { time: () => 1.5 },
        key: { LEFT: 1, RIGHT: 2, UP: 3, DOWN: 4, btn: (code) => pressed.has(code) },
    });
    vm.runInContext(bundle(t, game()), world);
    vm.runInContext("_init()", world);
    // Black in the dark, and itself in the light
    const [table, levels] = shades;
    assert.equal(table.length, levels * 256);
    assert.ok(table.slice(0, 256).every((color) => color === 0));
    assert.ok(table.slice(256).every((color, i) => color === i));

    const draw = () => {
        calls = [];
        vm.runInContext("_update(1 / 60); _draw()", world);
        const at = calls.findIndex(([name]) => name === "relight");
        const [, lights, rings, step] = calls[at];
        assert.ok(lights.flatMap(({ x, y, r }) => [x, y, r]).every(Number.isFinite));
        assert.ok([...rings].every((ring, i) => ring > 0 && ring < (i > 0 ? rings[i - 1] : 1)));
        assert.equal(step, 2);
        // The player is in the light, and the flames and the text are over it
        const names = (part) => part.map(([name]) => name);
        assert.ok(names(calls.slice(0, at)).includes("circfill"));
        assert.deepEqual(names(calls.slice(at + 1)), [
            ...Array(lights.length - 1).fill("circfill"),
            "print",
        ]);
        return lights[0];
    };
    const before = draw();
    pressed.add(1);
    assert.ok(draw().x < before.x);
});
