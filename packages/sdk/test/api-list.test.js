"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const {
    HELP,
    LIST,
    TYPES,
    apiFrom,
    apiHelp,
    apiList,
    helpFrom,
} = require("../scripts/build-api-list.js");

// Line ends may be changed by git on Windows
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");

test("the editor completes what the types have", async () => {
    assert.equal(
        read(LIST),
        await apiList(read(TYPES)),
        "api_list.ts is not up to date: run node packages/sdk/scripts/build-api-list.js",
    );
});

test("the editor's API HELP says what the types say", async () => {
    assert.equal(
        read(HELP),
        await apiHelp(read(TYPES)),
        "api_text.ts is not up to date: run node packages/sdk/scripts/build-api-list.js",
    );
});

test("every function of the API has a description", () => {
    const { parts } = helpFrom(read(TYPES));
    const bare = Object.entries(parts).flatMap(([part, { groups }]) =>
        groups
            .flatMap(({ entries }) => entries)
            .filter(({ ways }) => ways.length > 0 && !ways.some(({ text }) => text))
            .map(({ name }) => `${part}.${name}`),
    );
    assert.deepEqual(bare, [], "write one over it in types/dithr.d.ts");
    for (const [part, { text }] of Object.entries(parts)) assert.ok(text || !part, part);
});

test("descriptions, types and groups are read from the types", () => {
    const { parts, types } = helpFrom(`
        /** How wide – or not. */
        type Width = "thin" | "wide";
        interface Box {
            w: number;
        }
        interface BigBox extends Box {
            /** Its height. */
            h?: Width;
            end(): void;
        }
        /** Drawing. */
        interface Gfx {
            // Shapes: the first group
            /**
             * Draw a box
             * on the screen.
             * @returns The box.
             */
            box(box: BigBox, ...at: number[]): Box | null;
            box(): void;
            // Values (in pixels)
            /** 4×6 pixels. */
            readonly WIDE: number;
        }
        declare const gfx: Gfx;
        /** Each frame. */
        declare function _update(dt: number): void;
    `);

    assert.deepEqual(parts.gfx, {
        text: "Drawing.",
        groups: [
            {
                title: "Shapes",
                entries: [
                    {
                        name: "box",
                        ways: [
                            {
                                args: ["box: BigBox", "...at: number[]"],
                                gives: "Box | null",
                                text: "Draw a box on the screen. Returns the box.",
                            },
                            { args: [], gives: "void", text: "" },
                        ],
                        text: "",
                    },
                ],
            },
            { title: "Values", entries: [{ name: "WIDE", ways: [], text: "4x6 pixels." }] },
        ],
    });
    assert.deepEqual(parts[""].groups[0].entries, [
        {
            name: "_update",
            ways: [{ args: ["dt: number"], gives: "void", text: "Each frame." }],
            text: "",
        },
    ]);
    assert.deepEqual(types, {
        Box: { text: "", fields: [{ field: "w: number", text: "" }] },
        BigBox: {
            text: "",
            fields: [
                { field: "w: number", text: "" },
                { field: 'h?: "thin" | "wide"', text: "Its height." },
                { field: "end(): void", text: "" },
            ],
        },
    });
});

test("a character that the editor's font does not have is an error", () => {
    assert.throws(
        () => helpFrom("/** Draw a ♥. */ interface Gfx {} declare const gfx: Gfx;"),
        /no ♥/,
    );
});

test("calls, values and overloads are read from the types", () => {
    const { parts, calls } = apiFrom(`
        interface Gfx {
            /** A { in a comment; */
            cls(col?: number): void;
            font(size: "xs" | "sm"): void;
            font(
                name: string,
                opts?: { wide: boolean; tall?: boolean },
            ): void;
            readonly WIDE: number;
            each: (...rows: number[]) => void;
        }
        declare const gfx: Gfx;
        declare function _update(dt: number): void;
    `);

    assert.deepEqual(parts, {
        gfx: ["cls(col?)", "font(size)", "font(name, opts?)", "WIDE", "each(...rows)"],
    });
    assert.deepEqual(calls, ["_update(dt)"]);
});

test("a part of the API with no interface is an error", () => {
    assert.throws(() => apiFrom("declare const gfx: Gone;"), /gfx: no interface Gone/);
});
