// ─── A font of the cart's own ────────────────────────────────────────────────
//
// The editor's own source (packages/editor/src/fonts.ts, bundled as `Fonts`)
// runs before this file.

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

var F = Fonts;

/** A letter from its picture, `#` for a lit pixel: rows with a `/` between them. */
function letter(picture) {
    const rows = picture.split("/");
    let made = F.emptyLetter(rows[0].length, rows.length);
    rows.forEach((row, y) => {
        [...row].forEach((ch, x) => {
            if (ch === "#") made = F.setPixel(made, x, y, true);
        });
    });
    return made;
}

/** ... and the picture of a letter. */
function picture(made) {
    return made.rows
        .map((_, y) =>
            Array.from({ length: made.width }, (__, x) =>
                F.hasPixel(made, x, y) ? "#" : ".",
            ).join(""),
        )
        .join("/");
}

/** A font of a file that differs from the smallest there is. */
function file(changes) {
    return read(JSON.stringify({ name: "talk", height: 2, letters: {}, ...changes }));
}

/** The font of a text, or null. */
function read(text) {
    return F.readFont(text).font;
}

// ─── A file ──────────────────────────────────────────────────────────────────

const TEXT = `{
    "name": "talk",
    "height": 3,
    "gap": 2,
    "baseline": 2,
    "lines": { "capitals": 0, "small": 1 },
    "italic": { "right": 1, "left": 2 },
    "by": "me",
    "letters": {
        " ": { "width": 2, "rows": "00 00 00" },
        "\\"": { "width": 3, "rows": "a0 00 00" },
        "W": { "width": 9, "rows": "8080 8880 7700" },
        "é": { "width": 1, "rows": "80 80 80" },
        "か": { "width": 2, "rows": "c0 40 80" },
        "ab": {"width":1,"rows":"80 80 80"},
        "Ж": {"width":1,"rows":"80"}
    },
    "bold": {
        "W": { "width": 10, "rows": "c0c0 ccc0 7f80" }
    }
}
`;
{
    const font = read(TEXT);
    assertEq(F.fontText(font), TEXT, "a file is written as it was read, what is unknown too");
    assertEq([...font.letters.keys()].join(""), ' "Wéか', "the characters the engine has");
    assertEq(picture(font.letters.get("W")), "#.......#/#...#...#/.###.###.", "two bytes to a row");
    assertEq(font.mono, 0, "every letter has its own width");
    assertEq(F.fontText(read(F.fontText(F.newFont("x")))), F.fontText(F.newFont("x")), "new");
}
{
    const font = file({});
    assertEq([font.gap, font.baseline].join(), "1,2", "what a file leaves out");
    assertEq(file({ height: 13 }).baseline, 11, "a sixth of the height is below the baseline");
    assertEq(file({ height: 1 }).baseline, 1, "but a row is above it");
    assertEq(font.bold, null, "no bold");
    assertEq(file({ bold: {} }).bold.size, 0, "bold, with no letter yet");
}
// Letters past ASCII change with the font
{
    const font = read(TEXT);
    const tall = F.resized(font, 4);
    assertEq(picture(tall.letters.get("か")), "##/.#/#./..", "more rows");
    const again = read(F.fontText(tall));
    assertEq(again.letters.size, 5, "the engine reads them in the new height");
    assertEq(F.shifted(font, 1), null, "one at the foot has no room to go down");
    assertEq(F.withBold(font).bold.get("é").width, 2, "bold ones are made from them");
    const half = JSON.stringify("\ud83d");
    const text = `{"name":"x","height":1,"letters":{${half}:{"width":1,"rows":"80"}}}`;
    assertEq(read(text).letters.size, 0, "half of a pair is no character");
}
// What the engine does not load is no font
for (const wrong of [
    { name: "" },
    { name: 3 },
    { height: 0 },
    { height: 33 },
    { height: 2.5 },
    { gap: 17 },
    { baseline: 3 },
    { baseline: 0 },
    { width: 0 },
    { width: 33 },
    { italic: { right: 2, left: 1 } },
    { italic: { right: 0, left: 3 } },
    { italic: {} },
    { letters: null },
    { letters: [] },
    { letters: { a: { width: 1, rows: "80" } } },
    { letters: { a: { width: 1, rows: "80 8" } } },
    { letters: { a: { width: 1, rows: "80 xx" } } },
    { letters: { a: { width: 1, rows: "80 40" } } },
    { letters: { a: { width: 0, rows: "00 00" } } },
    { letters: { a: { rows: "00 00" } } },
    { bold: { a: { width: 33, rows: "00 00" } } },
]) {
    assertEq(file(wrong), null, JSON.stringify(wrong));
}
assertEq(read("[]"), null, "not an object");
// One of dithr's own, as the engine gives it: its lines are where its letters are
{
    const rows = (...bits) => bits.map((bit) => bit + "000000").join(" ");
    const own = {
        height: 6,
        gap: 1,
        italic: { right: 2, left: 4 },
        letters: {
            H: { width: 3, rows: rows("00", "a0", "e0", "a0", "a0", "00") },
            x: { width: 3, rows: rows("00", "00", "a0", "40", "a0", "00") },
        },
    };
    const font = F.fontOf("talk", own);
    assertEq(font.name, "talk", "its name");
    assertEq(font.baseline, 5, "under the H");
    assertEq(JSON.stringify(font.lines), '{"capitals":1,"small":2}', "over the H and the x");
    assertEq(F.fontText(font).includes('"rows": "00 a0 e0 a0 a0 00"'), true, "rows");
    assertEq(F.fontOf("talk", { ...own, letters: {} }).baseline, 5, "with no letters");
}
// What the engine takes for left out, and the longest name it takes
assertEq(read('{"name": "a", "height": 2, "gap": null, "letters": {}}').gap, 1, "null is none");
assertEq(read('{"name": "a", "height": 2, "italic": 1, "letters": {}}'), null, "italic");
assertEq(
    read(JSON.stringify({ name: "\u00e9".repeat(16), height: 2, letters: {} })),
    null,
    "32 bytes",
);
assertEq(F.fontNameError("\u00e9".repeat(16), []), "That name is too long", "32 bytes");
// The slant of a font whose capitals are marked at the foot is one the engine takes
{
    const low = { ...F.newFont("a"), lines: { capitals: 10, small: 10 } };
    assertEq(JSON.stringify(F.slantFor(low)), '{"right":10,"left":10}', "slant at the foot");
}
// ... and it is said why
{
    const why = (changes) =>
        F.readFont(JSON.stringify({ name: "talk", height: 2, letters: {}, ...changes })).wrong;
    assertEq(F.readFont("{").wrong.startsWith("It is not JSON: "), true, "not JSON");
    assertEq(why({}), "", "nothing");
    assertEq(why({ letters: 1 }), 'It has no "letters"', "no letters");
    assertEq(why({ height: 40 }), '"height" is not a whole number from 1 to 32', "a number");
    const g = (letter) => why({ letters: { g: letter } });
    assertEq(
        g({ width: 1, rows: "80" }),
        "The letter g has 1 rows, and the font's height is 2",
        "rows",
    );
    assertEq(g({ width: 1, rows: "80 c0" }), "The letter g has pixels past its width, 1", "wide");
    assertEq(
        g({ rows: "80 c0" }),
        "The width of the letter g is not a whole number from 1 to 32",
        "no width",
    );
}
// In a mono font a letter needs no width, and its pixels may lie past the font's
{
    const font = file({
        width: 2,
        letters: { a: { rows: "80 10" }, b: { width: 3, rows: "00 00" } },
    });
    assertEq(font.letters.get("a").width, 4, "as wide as its pixels are");
    assertEq(font.letters.get("b").width, 3, "or as it says");
    assertEq(
        read(F.fontText(font)).letters.get("a").rows.join(),
        [0x80000000, 0x10000000].join(),
        "kept",
    );
    assertEq(
        read(F.fontText({ ...font, mono: 0 })) !== null,
        true,
        "and the file is right without mono",
    );
}

assertEq(F.fontNameError("", []), "Give it a name", "a name");
assertEq(F.fontNameError("md", []) !== "", true, "dithr's own");
assertEq(F.fontNameError("talk", ["talk"]) !== "", true, "another font's");
assertEq(F.fontNameError("talk", ["title"]), "", "free");

// ─── A letter ────────────────────────────────────────────────────────────────

const ELL = letter("#.../#.../##..");
assertEq(picture(F.setPixel(ELL, 3, 0, true)), "#..#/#.../##..", "a pixel");
assertEq(F.setPixel(ELL, 0, 0, true), ELL, "one that is lit");
assertEq(F.setPixel(ELL, 0, 3, true), ELL, "one under the letter");
assertEq(F.setPixel(ELL, 5, 0, true).width, 6, "one past its width makes it wider");
assertEq(
    picture(F.setPixel(letter("#".repeat(32)), 31, 0, false)),
    "#".repeat(31) + ".",
    "the last",
);
assertEq(picture(F.withWidth(ELL, 1)), "#/#/#", "narrower cuts");
assertEq(picture(F.withWidth(ELL, 5)), "#..../#..../##...", "wider adds");
assertEq(picture(F.fillFrom(letter("###/#.#/#.#"), 1, 2, true, 3)), "###/###/###", "fill");
assertEq(
    picture(F.fillFrom(letter("#.#/.#./#.#"), 1, 0, true, 3)),
    "###/.#./#.#",
    "not round a corner",
);
assertEq(picture(F.nudged(ELL, 2, 0, 4)), "..#./..#./..##", "moved");
assertEq(F.nudged(ELL, 3, 0, 4), null, "but not out at the right");
assertEq(F.nudged(ELL, -1, 0, 4), null, "... at the left");
assertEq(F.nudged(ELL, 0, 1, 4), null, "... at the foot");
assertEq(picture(F.nudged(letter("##/../.."), 0, 2, 2)), "../../##", "down");
assertEq(picture(F.flippedX(ELL, 4)), "...#/...#/..##", "left to right");
assertEq(picture(F.flippedY(letter("../#./##/.."))), "../##/#./..", "top to bottom, where it is");
assertEq(picture(F.fitted(letter("..#./.##./...."))), ".#/##/..", "as wide as its pixels");
assertEq(F.fitted(letter("#./.#")).width, 2, "one that fits");
assertEq(picture(F.fitted(letter("../.."))), "../..", "one with none is left");
assertEq(picture(F.thickened(letter("#.#/..."))), "####/....", "bold from regular");
assertEq(F.thickened(letter(".")).width, 1, "a space stays as wide");
assertEq(picture(F.thickened(letter("#".repeat(32)))), "#".repeat(32), "no wider than there is");

// ─── A whole font ────────────────────────────────────────────────────────────

{
    let font = F.withLetter(F.newFont("talk"), F.REGULAR, "A", F.emptyLetter(3, 10));
    font = F.withLetter(font, F.REGULAR, "A", F.setPixel(font.letters.get("A"), 1, 1, true));
    assertEq(F.shifted(font, -1).letters.get("A").rows[0] !== 0, true, "up a row");
    assertEq(F.shifted(font, -1).baseline, 7, "with the baseline");
    assertEq(F.shifted(F.shifted(font, -1), -1), null, "but none is lost at the top");
    assertEq(F.fontText(F.shifted(F.shifted(font, 1), -1)), F.fontText(font), "down, and back");

    const low = F.resized(font, 5);
    assertEq([low.height, low.baseline, low.letters.get("A").rows.length].join(), "5,5,5", "lower");
    assertEq(read(F.fontText(low)) !== null, true, "and it can be read");
    assertEq(F.fontText(F.resized(F.resized(font, 14), 10)), F.fontText(font), "higher, and back");

    assertEq(F.shownWidth(font, F.REGULAR, "A"), 3, "its own width");
    assertEq(F.shownWidth(font, F.BOLD, "A"), 3, "the regular one's, where bold has none");
    assertEq(F.shownWidth({ ...font, mono: 6 }, F.REGULAR, "A"), 6, "the font's");
    assertEq(F.shownWidth(font, F.REGULAR, "n"), 5, "half the height for one not drawn");
    assertEq(F.shownWidth(font, F.REGULAR, " "), 3, "a third for a space");

    const bold = F.withBold(font);
    assertEq(bold.bold.get("A").width, 4, "bold starts as the regular ones, thicker");
    assertEq(F.lettersOf(bold, F.ITALIC), bold.letters, "italic is drawn from the regular ones");
    assertEq(F.withLetter(bold, F.BOLD, "A", null).bold.size, 0, "a letter is taken out of bold");
    assertEq(F.withLetter(bold, F.BOLD, "A", null).letters.size, 1, "... alone");
    assertEq(F.widest(bold), 4, "the widest of both");
    assertEq(F.allFitted(bold).letters.get("A").width, 1, "every letter fitted");

    const slant = F.slantFor(font);
    const leaning = { ...font, italic: slant };
    assertEq([slant.right, slant.left].join(), "3,6", "a slant to start from");
    assertEq([0, 3, 6, 9].map((row) => F.slantOf(leaning, row)).join(), "1,0,-1,-1", "its rows");
    assertEq(F.slantOf(font, 0), 0, "upright");
}

// Letters past ASCII: those added are in the file until they are drawn
{
    const added = F.withMore(file({}), "éЖaеé");
    assertEq(F.pastAscii(added).join(""), "éЖе", "in the order of their codes, each once");
    assertEq(F.fontText(added).includes('"more": "éЖе"'), true, "in the file");
    assertEq(F.pastAscii(read(F.fontText(added))).join(""), "éЖе", "and read again");
    assertEq(
        read(JSON.stringify({ name: "x", height: 2, letters: {}, more: 4 })).more,
        "",
        "no text",
    );

    const drawn = F.withLetter(added, F.REGULAR, "Ж", letter("#/#"));
    assertEq(F.fontText(drawn).includes('"more": "éе"'), true, "one that is drawn needs no more");
    const saved = read(F.fontText(drawn));
    assertEq(F.pastAscii(saved).join(""), "éЖе", "it is a letter of the font");
    const cleared = F.withLetter(saved, F.REGULAR, "Ж", null);
    assertEq(F.pastAscii(cleared).join(""), "éЖе", "cleared, it is there to be drawn again");
    assertEq(F.withLetter(saved, F.REGULAR, "A", null).more, saved.more, "one of ASCII always is");

    const bold = F.withoutChar(F.withBold(saved), "Ж");
    assertEq(
        [bold.letters.size, bold.bold.size].join(),
        "0,0",
        "taken out, it is in neither weight",
    );
    assertEq(F.pastAscii(F.withoutChar(bold, "é")).join(""), "е", "one not drawn too");
    // Bold put off and on again: one it alone had is there to be drawn, and one taken out is gone
    const both = F.withLetter(F.withBold(saved), F.BOLD, "é", letter("#/#"));
    const off = F.withoutBold(both);
    assertEq([off.bold, F.pastAscii(off).join("")].join(), ",éЖе", "put off");
    assertEq([...F.boldAgain(off, both.bold).bold.keys()].join(""), "Жé", "as it was");
    const again = F.boldAgain(F.withoutChar(off, "Ж"), both.bold);
    assertEq([...again.bold.keys()].join(""), "é", "without what was taken out");
    const all = F.withoutChar(F.withoutChar(bold, "é"), "е");
    assertEq(F.fontText(all).includes("more"), false, "with none there is no field");
}
assertEq(
    F.lettersIn("Où\u00a0? L’été… e\u0301 \ud83d\ude00\u200b か").join(""),
    "éù’…か\ud83d\ude00",
    "of a text",
);
assertEq(
    ["é", "É", "ß", "ı", "か", "1", "ŉ", "ϕ", "ς"].map(F.capitalOf).join(),
    "É,,ẞ,I,,,,,Σ",
    "the capital",
);
{
    const shows = (has, char, more) => F.showsCapital(new Set(has), char, more);
    assertEq(
        [shows("É", "é", true), shows("E", "é", true)].join(),
        "true,false",
        "its own capital",
    );
    assertEq([shows("I", "ı", false), shows("I", "ı", true)].join(), "false,true", "an ASCII one");
    assertEq(shows("I", "i", false), true, "of an ASCII letter");
}
// An accent that has no letter to be one with stays apart, in the text of a list of letters too
{
    const some = F.lettersIn("für за\u0301мок");
    assertEq(some.join(), "ü,\u0301,а,з,к,м,о", "an accent apart");
    assertEq(F.lettersIn(F.textOf(some)).join(), some.join(), "and again");
    assertEq(F.lettersIn("\u0301e\u0301").join(), "é,\u0301", "at the start");
    const ends = "x".repeat(4095);
    assertEq(F.lettersIn(`${ends}e\u0301${ends}\ud83d\ude00`).join(), "é,\u{1f600}", "at a seam");
    assertEq(F.lettersIn(`${ends}\ud83d\ude00`).join(), "\u{1f600}", "in the middle of one");
    // A long text does not use up the engine's memory, as one string for each character did
    assertEq(F.lettersIn("é" + "x".repeat(2000000) + "ç").join(), "ç,é", "a long text");
    assertEq(F.lettersIn("\u3042\u4e00".repeat(500000)).join(), "\u3042,\u4e00", "of long pieces");
}
assertEq(
    ["é", "Ộ", "Й", "Ж", "e", "か", "が"].map(F.plainOf).join(),
    "e,O,И,,,,か",
    "the plain letter",
);
{
    const font = file({ height: 12, letters: { e: { width: 5, rows: "00 ".repeat(12).trim() } } });
    const wide = ["é", "è", "Ж", "か", "漢"].map((char) => F.shownWidth(font, F.REGULAR, char));
    assertEq(wide.join(), "5,5,6,12,12", "how wide one is begun");
    assertEq(F.shownWidth({ ...font, mono: 7 }, F.REGULAR, "か"), 7, "in a mono font as any other");
}

// A bold letter with a mistake gives way to one that is drawn: a key is in the file once
{
    const text = JSON.stringify({
        name: "t",
        height: 1,
        letters: { é: { width: 2, rows: "c0" } },
        bold: { é: { width: 2, rows: "ff" } },
    });
    const font = read(text);
    assertEq(F.fontText(font).split('"é"').length - 1, 2, "the broken one is kept");
    const drawn = F.fontText(F.withBold(font));
    assertEq(drawn.split('"é"').length - 1, 2, "but not beside a good one");
    assertEq(read(drawn).bold.get("é").width, 3, "which is there when it is read again");
}

// What a step back takes: the letters that changed, and a list of all of them
{
    const font = file({
        height: 2,
        letters: { a: { width: 1, rows: "80 00" }, b: { width: 1, rows: "80 00" } },
    });
    const one = F.withLetter(font, F.REGULAR, "a", F.emptyLetter(1, 2));
    const list = F.keptBytes(font, font);
    const letterBytes = F.keptBytes(font, one) - list;
    assertEq(list > 0 && letterBytes > 0, true, "both count");
    assertEq(F.keptBytes(font, F.shifted(font, 1)), list + 2 * letterBytes, "every letter");
    assertEq(F.keptBytes(F.withBold(font), font) > 2 * list, true, "bold too");
}
