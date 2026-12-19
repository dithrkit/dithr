// ─── The names that go on from the one being typed ───────────────────────────
//
// The editor's own source (packages/editor/src/complete.ts, bundled as
// `Complete`) runs before this file.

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

var C = Complete;
var typed = (line) => {
    const at = C.typedAt(line, line.length);
    return [at.start, at.prefix, at.dotted, at.part].join("|");
};
var names = (line, project = []) =>
    C.suggest(C.typedAt(line, line.length), project)
        .map((item) => item.name)
        .join();

// ─── What the caret stands after ─────────────────────────────────────────────

assertEq(typed("gfx."), "4||true|gfx", "right after the dot");
assertEq(typed("    gfx.sp"), "8|sp|true|gfx", "a name after a part of the API");
assertEq(typed("x = key?.LE"), "9|LE|true|key", "with a question mark");
assertEq(typed("this.map.li"), "9|li|true|", "a map of the cart's own");
assertEq(typed("lamp.x"), "5|x|true|", "a thing of the cart's own");
assertEq(typed("[...ma"), "4|ma|false|", "a spread name belongs to nothing");
assertEq(typed("[...map.ob"), "8|ob|true|map", "but what it has can be spread");
assertEq(typed("this.#map.x"), "10|x|true|", "a private map");
assertEq(typed("mygfx.s"), "6|s|true|", "a longer name is another");
assertEq(typed("toString.s"), "9|s|true|", "what every object has is no part");
assertEq(typed(""), "0||false|", "nothing");
assertEq(C.typedAt("gfx.spr(1)", 6).prefix, "sp", "up to the caret, not past it");

// ─── The names in code ───────────────────────────────────────────────────────

assertEq(C.namesIn("const lamp = 2; // a moth").join(), "const,lamp", "not a comment");
assertEq(C.namesIn("/* one\ntwo */ three").join(), "three", "nor a long one");
assertEq(C.namesIn("f2('it\\'s', \"two\", ab)").join(), "ab,f2", "nor text in quotes");
assertEq(C.namesIn("`lamps: ${left.over} of ${all}` + end").join(), "all,end,left,over", "${}");
assertEq(C.namesIn("0xff + 1.5e3 + a + bb + bb").join(), "bb", "no numbers, no single letters");
assertEq(C.namesIn("it's\nlamp").join(), "it,lamp", "a quote left open ends with its line");

for (const own of [
    "for (const key of keys) {",
    "for (const [key, value] of keys) {",
    "const { x, key } = thing;",
    "import * as key from",
    "import key from",
    "import {\n    lamp,\n    key,\n} from",
    "function f(key) {",
    "function f(a: number, key: string) {",
    "press(\n    a: number,\n    key?: string,\n) {",
    "keys.map((key) => key.x)",
    "keys.map(key => key.x)",
]) {
    assertEq(C.declares(own, "key"), true, own);
}
for (const other of [
    "const keys = 2; key.btn(1);",
    "for (const [a, b] of keys) key.btn(a);",
    "const a = key.btn(1);",
    "f(key.A, 2);",
    "this.key = 1;",
    "const a = { key: 1 };",
]) {
    assertEq(C.declares(other, "key"), false, other);
}

// ─── After a part of the API ─────────────────────────────────────────────────

assertEq(names("gfx.spr"), "spr,sprBatch,sprRot,sprAffine", "in the API's order");
assertEq(names("gfx.nines"), "nineSlice", "in any case");
assertEq(names("key.s").includes("SPACE"), true, "a value too");
assertEq(names("gfx.").split(",").slice(0, 3).join(), "cls,pset,pget", "all it has");
assertEq(names("gfx.zz"), "", "nothing");

var font = C.suggest(C.typedAt("gfx.font", 8), [])[0];
assertEq(font.note, "(size, family?, style?) +2", "the first way to call it, and how many more");
assertEq(font.calls.length, 3, "all of them for the foot");
assertEq(font.calls[1], "gfx.font(name, style?)", "each whole");

var left = C.suggest(C.typedAt("key.LEFT", 8), [])[0];
assertEq([left.name, left.note, left.calls.length].join(), "LEFT,,0", "a value is not called");

// ─── The project's names ─────────────────────────────────────────────────────

var project = [
    { file: "", names: ["_update", "lamp", "lamps", "map", "mapped"] },
    { file: "darkness.ts", names: ["LAMP_GLOW", "lamps", "lampsLeft", "let"] },
];
assertEq(names("la", project), "lamp,lamps,lampsLeft,LAMP_GLOW", "the same case first");
assertEq(names("lamp", project), "lamp,lamps,lampsLeft,LAMP_GLOW", "the name that is there too");
assertEq(names("le", project), "", "no keyword of another file");
assertEq(names("player.lampsL", project), "lampsLeft", "after a thing of the cart's own");
assertEq(names("player.", project), "", "not every name there is");
assertEq(names("map.mapp", project), "mapped", "the cart may have a map of its own");
assertEq(names("g"), "gfx", "a part of the API");
assertEq(names("player.g", project), "", "which belongs to nothing");

var notes = (line) =>
    C.suggest(C.typedAt(line, line.length), project)
        .map((item) => item.name + ":" + item.note)
        .join();
assertEq(notes("lampsL"), "lampsLeft:darkness.ts", "the file it is in");
assertEq(
    names("lampsLeft", [{ file: "", names: ["lampsLeft"] }]),
    "",
    "no list of the name itself",
);
assertEq(notes("ma"), "mapped:,map:API,math:API", "once, as a part of the API");
assertEq(notes("_up"), "_update:(dt)", "what the engine calls has its arguments");

__tests;
