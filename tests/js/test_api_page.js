// ─── The pages of the API HELP column ────────────────────────────────────────
//
// The editor's own source (packages/editor/src/api_page.ts, bundled as
// `ApiPage`) runs before this file.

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

var at = (part, name) => ({ part, name: name || "" });
var page = (part, name, now) => ApiPage.apiPage(at(part, name), now);
var kinds = (blocks) => blocks.map((block) => block.kind).join();
var codes = (blocks) => blocks.filter((block) => block.kind === "code");
// The links of every block of a kind, with > before one that is lit
var links = (blocks, kind) =>
    blocks
        .filter((block) => block.kind === kind)
        .map((block) => block.links.map((link) => (link.on ? ">" : "") + link.text).join())
        .join(" | ");
var found = (text) => ApiPage.findInApi(text).map(ApiPage.placeText);

// ── A function ──
var print = page("gfx", "print", 1);
assertEq(kinds(print), "title,code,text,heading,rows,heading,chips", "the blocks of a page");
assertEq(print[0].text, "gfx.print", "its name");
assertEq(
    print[1].lines.slice(0, 3).join(),
    "print(,  text: string | number,,  x?: number,",
    "args",
);
assertEq(print[1].lines[print[1].lines.length - 1], "): void", "what it returns");
assertEq(print[1].now, 2, "the argument the caret is at is the line after the first");
assertEq(page("gfx", "print")[1].now, -1, "none without a caret in it");
assertEq(page("gfx", "print", 9)[1].now, -1, "nor past the last one");
assertEq(print[2].text.includes("`"), false, "no marks around code");
assertEq(print[3].text, "gfx · Text", "its group");
assertEq(
    links(print, "rows"),
    ">print,textWidth,textHeight,printWrapped,textWrapHeight,font",
    "what goes with it",
);
assertEq(links(print, "chips").startsWith(">gfx,map,scene,key,"), true, "every part, its own lit");
assertEq(links(print, "chips").endsWith(",particles,callbacks"), true, "the cart's own last");

assertEq(page("sys", "fps")[1].lines.join(), "fps(): number", "one that takes nothing");
var font = codes(page("gfx", "font", 1));
assertEq(font.length, 3, "each way to call it");
assertEq(font[0].lines[1], '  size: "xs" | "sm" | "md" | "lg" | "xl",', "a choice is written out");
assertEq(font.map((code) => code.now).join(), "2,2,2", "the argument in each of them");

// ── What a function takes and returns ──
var emit = page("particles", "emit");
assertEq(emit[3].kind + emit[3].text, "headingDithrParticleSpawn", "an object it takes");
assertEq(
    emit.some((block) => block.kind === "field" && block.text === "drag?: number"),
    true,
    "with its fields",
);
assertEq(
    page("synth", "get")
        .filter((block) => block.kind === "heading")
        .map((block) => block.text)
        .slice(0, 2)
        .join(),
    "DithrSynthSfx,DithrSynthNote",
    "and the objects in that",
);
var layout = page("ui", "layout").filter((block) => block.text === "DithrUiNode");
assertEq(layout.length, 1, "one that has itself in it is there once");

// ── A value, and a whole part ──
assertEq(kinds(page("key", "UP")), "title,heading,chips,heading,chips", "a value");
assertEq(links(page("key", "UP"), "chips").startsWith(">UP,DOWN,"), true, "the values in a row");
var math = page("math");
assertEq(math[0].text, "math", "a part");
assertEq(math[2].text, "math · Random number generation", "and its groups");
assertEq(links(math, "rows").includes(">"), false, "with none lit");
assertEq(page("cam")[2].text, "cam", "a part with one group");

// ── The functions of a cart ──
assertEq(page("", "_update")[0].text, "_update", "one that the engine calls");
assertEq(page("", "_update")[1].lines[1], "  dt: number,", "with what it is given");
assertEq(page("")[0].text, "callbacks", "all of them");
assertEq(links(page(""), "chips").endsWith(">callbacks"), true, "lit among the parts");

// ── Before the caret has been at any ──
assertEq(kinds(ApiPage.apiPage(null)), "text,heading,chips", "where to start");
assertEq(links(ApiPage.apiPage(null), "chips").includes(">"), false, "with no part lit");

// ── What the API has ──
assertEq(ApiPage.inApi(at("gfx", "spr")), true, "a function");
assertEq(ApiPage.inApi(at("gfx")), true, "a part");
assertEq(ApiPage.inApi(at("gfx", "sp")), false, "half a name");
assertEq(ApiPage.inApi(at("", "print")), false, "a function with no part");
assertEq(ApiPage.inApi(at("constructor")), false, "what every object has");

// ── Looking for something ──
assertEq(found("").length, 0, "nothing for nothing");
assertEq(found("  ").length, 0, "nor for spaces");
assertEq(
    found("spr").slice(0, 3).join(),
    "gfx.spr,scene.spr,gfx.sprBatch",
    "its name, then those it starts",
);
assertEq(found("SPR")[0], "gfx.spr", "in any case");
assertEq(found("gfx.ci").join(), "gfx.circ,gfx.circfill", "with the part before it");
assertEq(found("map")[0], "map", "a part comes first");
assertEq(found("rotate").length + found("turned").length > 0, true, "by what it does");
assertEq(
    found("tile").indexOf("gfx.tilemap") < found("tile").indexOf("map.get"),
    true,
    "a name before a description",
);
assertEq(found("trigonometry").includes("math.sin"), true, "by the name of its group");
assertEq(found("zzz").length, 0, "nothing has this");

__failures === 0 ? "ok:" + __tests : "FAILED";
