// test_outline_text.js — the outline of a file of code
// The real packages/editor/src/outline_text.ts, bundled into the global OutlineText

(function () {
    const { outlineOf, entryAt } = OutlineText;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }

    /** The outline of a text as `kind name line` rows. */
    function rows(text) {
        return outlineOf(text.split("\n")).map((each) => `${each.kind} ${each.name} ${each.line}`);
    }

    eq(rows(""), [], "an empty file");
    eq(rows("const TILE = 8;\nlet lamps: Lamp[] = [];\nvar old = 1;"), [], "plain variables");

    // Every word that declares, with what may stand before it
    eq(
        rows(
            [
                "function one() {}",
                "export function two(): void {}",
                "async function three() {}",
                "export async function four() {}",
                "export default function five() {}",
                "function* six() {}",
                "class Seven {}",
                "export abstract class Eight {}",
                "interface Nine {}",
                "export interface Ten { a: number }",
                "type Eleven = number;",
                "export type Twelve<T> = T[];",
                "enum Thirteen { A }",
                "const enum Fourteen { A }",
                "export const enum Fifteen { A }",
                "declare function sixteen(): void;",
            ].join("\n"),
        ),
        [
            "function one 0",
            "function two 1",
            "function three 2",
            "function four 3",
            "function five 4",
            "function six 5",
            "class Seven 6",
            "class Eight 7",
            "type Nine 8",
            "type Ten 9",
            "type Eleven 10",
            "type Twelve 11",
            "enum Thirteen 12",
            "enum Fourteen 13",
            "enum Fifteen 14",
            "function sixteen 15",
        ],
        "the words that declare",
    );

    // A variable whose value is a function
    eq(
        rows(
            [
                "const one = () => 1;",
                "const two = (a: number, b = f(1)): number => a + b;",
                "const three = async (a) => a;",
                "const four = function () {};",
                "export const five = x => x;",
                "const six: (a: number) => void = (a) => {};",
                "let seven = <T>(a: T) => a;",
                "const eight = async function named() {};",
                "const nine = (",
                "    a: number,",
                "    b: number,",
                ") => a + b;",
                // Not functions
                "const ten = (1 + 2) * 3;",
                "const eleven = cond ? a : () => 1;",
                "const twelve = { run: () => 1 };",
                "const thirteen = [() => 1];",
                "const fourteen = make(() => 1);",
                "const fifteen: Record<string, () => void> = {};",
                "let sixteen;",
                "const seventeen = a == b;",
                "const { eighteen } = obj;",
            ].join("\n"),
        ),
        [
            "function one 0",
            "function two 1",
            "function three 2",
            "function four 3",
            "function five 4",
            "function six 5",
            "function seven 6",
            "function eight 7",
            "function nine 8",
        ],
        "variables that are functions",
    );

    // A variable with no value does not take the next one's
    eq(
        rows(["let first;", "const second = () => 1;", "let third, fourth = () => 2;"].join("\n")),
        ["function second 1"],
        "a variable with no value",
    );
    // ... in code with no semicolons either: its line ends it
    eq(
        rows(
            [
                "let score",
                "let best: number",
                "function tick() {}",
                "const reset = () => { score = 0 }",
                "const wrapped =",
                "    () => 1",
            ].join("\n"),
        ),
        ["function tick 2", "function reset 3", "function wrapped 4"],
        "variables with no value and no semicolons",
    );

    // The type of what an arrow function gives, with brackets and semicolons in it
    eq(
        rows(
            [
                "const pos = (a: number): { x: number; y: number } => ({ x: a, y: a });",
                "export const make = (n: number): Array<{ id: number; name: string }> => [];",
                "const curried = (a: number): ((b: number) => number) => (b) => a + b;",
                "const not = (a): number;",
                "const nor = (a): number = 5;",
            ].join("\n"),
        ),
        ["function pos 0", "function make 1", "function curried 2"],
        "what an arrow function gives",
    );

    // A class with no name is not one named by the word after it
    eq(
        rows(
            ["export default class extends Base {}", "x = 1;", "class Named extends Base {}"].join(
                "\n",
            ),
        ),
        ["class Named 2"],
        "a class with no name",
    );

    // A function declared once for each way to call it is one entry, at the first
    eq(
        rows(
            [
                "function f(a: string): void;",
                "function f(a: number): void;",
                "function f(a: unknown): void {}",
                "function g() {}",
                "function f() {}",
            ].join("\n"),
        ),
        ["function f 0", "function g 3", "function f 4"],
        "a function declared more than once",
    );

    /*
     * A file that is one long line: its first words still count, and each
     * word is read with what is near it, not with all of the line before it.
     * What the scan takes out of the text and searches back through is
     * counted: a clock says something else on every machine.
     */
    {
        const long = `var first=function(){};${"function a(){const b='x';let c=1}".repeat(3000)}`;
        const { slice, lastIndexOf } = String.prototype;
        let read = 0;
        let got;

        String.prototype.slice = function (...args) {
            const out = slice.apply(this, args);
            read += out.length;
            return out;
        };
        String.prototype.lastIndexOf = function (...args) {
            const at = lastIndexOf.apply(this, args);
            const from = args.length > 1 ? Math.min(args[1], this.length) : this.length;
            read += from - Math.max(at, 0);
            return at;
        };
        try {
            got = rows(long);
        } finally {
            String.prototype.slice = slice;
            String.prototype.lastIndexOf = lastIndexOf;
        }
        eq(got, ["function first 0"], "one long line");
        if (read > 40 * long.length) {
            throw new Error(`one long line: ${read} characters read for ${long.length}`);
        }
    }
    // A long file with a text in quotes on every line: each entry is on its line
    {
        const lines = [];
        for (let i = 0; i < 6000; i++) lines.push(`function f${i}() { return "a" + 'b'; }`);
        const got = outlineOf(lines);
        eq(
            [
                got.length,
                got[0].line,
                got[2999].name,
                got[2999].line,
                got[5999].name,
                got[5999].line,
            ],
            [6000, 0, "f2999", 2999, "f5999", 5999],
            "a long file",
        );
    }

    // Only what is outside every brace
    eq(
        rows(
            [
                "function outer() {",
                "    function inner() {}",
                "    const also = () => 1;",
                "    class Local {}",
                "}",
                "class Thing {",
                "    method() {",
                "        type Inside = number;",
                "    }",
                "}",
                "const after = () => {",
                "    const deep = () => 2;",
                "};",
                "function last() {}",
            ].join("\n"),
        ),
        ["function outer 0", "class Thing 5", "function after 10", "function last 13"],
        "what is in braces",
    );

    // Not what a comment or a text says, and lines are counted through them
    eq(
        rows(
            [
                "// function no() {}",
                "/*",
                " * function neither() {}",
                "class Nor {}",
                " */",
                "const text = `",
                "function inText() {}",
                "${(function inCode() {})()}",
                "`;",
                "const quoted = 'function quoted() {}';",
                "/** What it does. */",
                "function yes() {",
                "    return '}';",
                "}",
                "/* before */ function sameLine() {}",
                "const re = /function inRegex() {/;",
                "function end() {}",
            ].join("\n"),
        ),
        ["function yes 11", "function sameLine 14", "function end 16"],
        "comments and text",
    );

    // The word starts its line: not one that is a value, or a name
    eq(
        rows(
            [
                "run(function callback() {});",
                "const list = [1, 2].map(function each(x) { return x; });",
                "x = class Named {};",
                "type = 5;",
                "let type = 1;",
                "obj.function = 1;",
                "    function indented() {}",
            ].join("\n"),
        ),
        ["function indented 6"],
        "words that are not at the start of a line",
    );

    // A brace that is not shut does not take the rest out: a word at the very
    // start of a line is outside every brace
    eq(
        rows(
            [
                "function open() {",
                "    if (x) {",
                "    function indented() {}",
                "function next() {}",
                "export const arrow = () => 1;",
                "interface Shape {",
                "    function: number;",
                "}",
                "}",
                "}",
                "function after() {}",
            ].join("\n"),
        ),
        [
            "function open 0",
            "function next 3",
            "function arrow 4",
            "type Shape 5",
            "function after 10",
        ],
        "a brace not shut",
    );

    // A value that starts far after the name is not looked for
    eq(rows(`const far: ${"A | ".repeat(200)}B = () => 1;`), [], "a type too long to read");

    // The entry a line is in
    const list = outlineOf(["", "function a() {", "}", "", "function b() {}", "function c() {}"]);
    eq(
        list.map((each) => each.line),
        [1, 4, 5],
        "the lines of three entries",
    );
    eq(
        [0, 1, 2, 3, 4, 5, 99].map((line) => entryAt(list, line)),
        [-1, 0, 0, 0, 1, 2, 2],
        "the entry of each line",
    );
    eq(entryAt([], 3), -1, "the entry of a line in an empty outline");
})();
