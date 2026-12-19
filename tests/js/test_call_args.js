// ─── The call that the caret is in ───────────────────────────────────────────
//
// The editor's own source (packages/editor/src/call_args.ts, bundled as
// `CallArgs`) runs before this file.

var __failures = 0;
var __tests = 0;

function assertEq(a, b, msg) {
    __tests++;
    if (a !== b) {
        __failures++;
        throw new Error(
            "ASSERT_EQ: " + JSON.stringify(a) + " !== " + JSON.stringify(b) + " — " + msg,
        );
    }
}

// The calls at the end of some code, the innermost first: part.name:argument
var calls = (code) =>
    CallArgs.callsAt(code)
        .map((call) => call.part + "." + call.name + ":" + call.arg)
        .join(" ");
// What is shown of the innermost: each way to make it, with > before the argument
var ways = (code) =>
    CallArgs.waysOf(CallArgs.callsAt(code)[0])
        .map((way) => way.args.map((arg, at) => (at === way.now ? ">" : "") + arg).join())
        .join(" | ");

assertEq(calls("gfx.spr("), "gfx.spr:0", "right after the bracket");
assertEq(calls("gfx.spr(1, x"), "gfx.spr:1", "at the second");
assertEq(calls("gfx.spr(1, x)"), "", "past it");
assertEq(calls("x = gfx?.pget ("), "gfx.pget:0", "with a question mark, and a space");
assertEq(calls("gfx.spr(\n    1,\n    x,\n"), "gfx.spr:2", "over several lines");
assertEq(calls("gfx.spr(math.flr(x"), "math.flr:0 gfx.spr:0", "one in another");
assertEq(calls("gfx.spr(f(a, b), g(1, 2)[3], "), "gfx.spr:2", "commas of others do not count");
assertEq(calls("gfx.spr((a + b"), "gfx.spr:0", "brackets round a value");
assertEq(calls("gfx.poly([1, 2, 3"), "gfx.poly:0", "a list is one argument");
assertEq(calls("particles.emit({ x: 1, y: 2"), "particles.emit:0", "and so is an object");
assertEq(calls("gfx.cls(0); f"), "", "another statement");
assertEq(calls("gfx.cls(0;\nf"), "", "a bracket left open does not reach past its statement");
assertEq(calls("evt.on(a, () => { x = [1, 2"), "", "a function in a call is not in it");
assertEq(calls("evt.on(a, (b, c) => b, "), "evt.on:2", "unless it is a value alone");
assertEq(calls("if (gfx.pget(1, "), "gfx.pget:1", "what an if has is no call");
assertEq(calls("gfx.spr(own<A, B>(1), "), "gfx.spr:1", "types have commas of their own");
assertEq(calls("evt.emit(a, new Map<string, Array<number>>(), "), "evt.emit:2", "types in types");
assertEq(calls("gfx.spr(own<A, B>(1, "), ".own:1 gfx.spr:0", "a call with types");
assertEq(calls("gfx.spr(a < b, c > d, "), "gfx.spr:2", "comparisons are no types");
assertEq(calls("gfx?.spr?.(1, "), "gfx.spr:1", "called if it is there");
assertEq(calls("gfx.spr!(1, "), "gfx.spr:1", "said to be there");
assertEq(calls("evt.on(a, function (b, "), "evt.on:1", "a function is no call");
assertEq(calls("evt.on(a, function (): void { const b = 1, "), "", "nor is it in the call");
assertEq(calls("this.map.set(1, "), ".set:1", "a map of the cart's own");
assertEq(calls("own(1, "), ".own:1", "a function of the cart's own");
assertEq(CallArgs.callsAt("ab;\ngfx.spr(1")[0].at, 11, "where its bracket is");
assertEq(calls("gfx.spr(" + " ".repeat(6000)), "", "only so far back");

assertEq(ways("gfx.pset(1, "), "x?,>y?,col?", "the argument it is at");
assertEq(ways("gfx.pset(1, 2, 3, "), "x?,y?,col?", "more than there are");
assertEq(
    ways("gfx.font(a, b, c, "),
    "size,family?,style? | name,style? | sx?,sy?,char_w?,>char_h?,first?,count?",
    "only a way that has as many",
);
assertEq(ways("gfx.sheetW("), "", "nothing to tell");
assertEq(ways("gfx.gone("), "", "not in the API");
assertEq(ways("own("), "", "nor of it");

__tests;
