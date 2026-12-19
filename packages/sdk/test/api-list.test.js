"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const { LIST, TYPES, apiFrom, apiList } = require("../scripts/build-api-list.js");

// Line ends may be changed by git on Windows
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");

test("the editor completes what the types have", async () => {
    assert.equal(
        read(LIST),
        await apiList(read(TYPES)),
        "api_list.ts is not up to date: run node packages/sdk/scripts/build-api-list.js",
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
