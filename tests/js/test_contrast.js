// test_contrast.js — how readable a theme's text is
// The real packages/editor/src/contrast.ts, bundled into the global Contrast

(function () {
    const { contrast, luminance, faintestText, faintText, TEXT_PAIRS, TEXT_CONTRAST } = Contrast;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }
    const near = (got, want, msg) => eq(Math.round(got * 1000) / 1000, want, msg);

    // WCAG's numbers: black on white is 21 to 1, the same colour 1, either way round
    eq(luminance(0), 0, "black");
    eq(luminance(0xffffff), 1, "white");
    eq(contrast(0, 0xffffff), 21, "black and white");
    eq(contrast(0xffffff, 0), 21, "either way round");
    eq(contrast(0x123456, 0x123456), 1, "the same");
    near(contrast(0x777777, 0xffffff), 4.478, "#777 on white is just under");
    near(contrast(0x767676, 0xffffff), 4.542, "#767676 on white is just over");
    eq(TEXT_CONTRAST, 4.5, "asked for");

    // Text, dim text, the chosen, tips and code are checked; marks and states are not
    const pairs = TEXT_PAIRS.map((pair) => pair.join(" on "));
    eq(pairs.includes("text on bar"), true, "text on the bar");
    eq(pairs.includes("textDim on panel"), true, "dim text on a pane");
    eq(pairs.includes("onText on on"), true, "text on the chosen");
    eq(pairs.includes("tipText on tipBack"), true, "a tip");
    eq(pairs.includes("codeComment on back"), true, "code");
    eq(
        pairs.some((pair) => pair.startsWith("textOff") || pair.startsWith("mark")),
        false,
        "faint by design",
    );

    // The faintest of the text that is too faint, and what the warning says of it
    const grey = {};
    for (const [text, under] of TEXT_PAIRS) {
        grey[text] = 0xffffff;
        grey[under] = 0;
    }
    eq(faintestText(grey), null, "all readable");
    const faint = faintestText({ ...grey, textDim: 0x444444, tipText: 0x333333 });
    eq([faint.text, faint.under], ["tipText", "tipBack"], "the faintest of two");
    eq(faintText(faint), "tipText on tipBack is 1.6 to 1. 4.5 is asked for.", "its words");
    // Rounded down: a ratio just under 4.5 never reads as 4.5
    eq(
        faintText({ text: "text", under: "bar", ratio: 4.4999 }),
        "text on bar is 4.4 to 1. 4.5 is asked for.",
        "down",
    );
})();
