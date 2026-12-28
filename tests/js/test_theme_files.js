// test_theme_files.js — your own themes, read from the themes folder
// The real packages/editor/src/theme_files.ts, bundled into the global ThemeFiles

(function () {
    const T = ThemeFiles;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }
    const hex = (n) => n.toString(16).padStart(6, "0");
    const dark = T.parseThemeFile("d.json", "{}").colours;

    // ─── One file ────────────────────────────────────────────────────────────

    // The built-in themes have no text too faint to read
    for (const from of ["dark", "light", "high-contrast"]) {
        eq(T.parseThemeFile("a.json", `{"from":"${from}"}`).problem, "", from);
    }
    // Its name, or its file's without .json; its id is its file
    let theme = T.parseThemeFile("dusk.JSON", "{}");
    eq([theme.id, theme.name, theme.problem], ["dusk.JSON", "dusk", ""], "named by its file");
    theme = T.parseThemeFile("a.json", `{"name": "  ${"x".repeat(40)}  "}`);
    eq(theme.name.length, 32, "a long name is cut");
    // It changes the roles it names, from the theme it starts from
    theme = T.parseThemeFile(
        "a.json",
        '{"from":"light","colors":{"back":"#102030","text":"#E8E8E8"}}',
    );
    eq(
        [hex(theme.colours.back), hex(theme.colours.text), hex(theme.colours.panel)],
        ["102030", "e8e8e8", "f1f3f6"],
        "light, changed",
    );
    eq(hex(T.parseThemeFile("a.json", "{}").colours.panel), "12151c", "dark by default");

    // A mistake does not stop the rest: the first is its problem
    theme = T.parseThemeFile("x.json", '{"from":"dusk","colors":{"back":"#102030"}}');
    eq(
        [theme.problem, hex(theme.colours.back), hex(theme.colours.panel)],
        ['x.json: "from" is not dark, light or high-contrast', "102030", "12151c"],
        "from",
    );
    theme = T.parseThemeFile("x.json", '{"colors":{"bak":"#102030","text":"#ffffff"}}');
    eq(
        [theme.problem, hex(theme.colours.text)],
        ['x.json: "bak" is not a role', "ffffff"],
        "a role",
    );
    theme = T.parseThemeFile("x.json", '{"colors":{"back":"#fff","text":7}}');
    eq(theme.problem, 'x.json: back is "#fff", not a color like "#aab3c5"', "a color");
    eq(hex(theme.colours.back), "0b0d12", "...is not used");
    eq(
        T.parseThemeFile("x.json", '{"colors":[]}').problem,
        'x.json: "colors" is not a list of roles and colors',
        "colors",
    );
    eq(T.parseThemeFile("x.json", "[1]").problem, "x.json: not a theme", "not an object");
    // Not JSON: the colours it gave last, or Dark
    theme = T.parseThemeFile("x.json", "{oops", { ...dark, back: 0x102030 });
    eq(
        [theme.problem.startsWith("x.json: "), theme.problem.length > 8, hex(theme.colours.back)],
        [true, true, "102030"],
        "not JSON",
    );
    eq(hex(T.parseThemeFile("x.json", "{oops").colours.back), "0b0d12", "not JSON, never read");
    // With no mistake, text too faint to read is its problem
    theme = T.parseThemeFile("dusk.json", '{"name":"Dusk","colors":{"textDim":"#555555"}}');
    eq(theme.problem, "Dusk: textDim on bar is 1.8 to 1. 4.5 is asked for.", "faint");

    // ─── The folder ──────────────────────────────────────────────────────────

    const texts = {
        "b.json": '{"name":"Zest","colors":{"back":"#000001"}}',
        "a.json": '{"name":"Amber"}',
        "big.json": "{}",
        "gone.json": "{}",
    };
    let files = [
        { file: "b.json", modified: 1, size: 40 },
        { file: "a.json", modified: 1, size: 16 },
        { file: "big.json", modified: 1, size: 70000 },
        { file: "lost.json", modified: 1, size: 2 },
    ];
    const read = [];
    let system = null;
    globalThis.dev = {
        systemTheme: () => system,
        themeFiles: () => ({ path: "/s/dithr/themes", files: files.slice() }),
        themeFile: (file) => {
            read.push(file);
            return texts[file];
        },
    };
    const names = () =>
        T.ownThemes().map((one) => `${one.id}=${one.name}${one.problem ? "!" : ""}`);

    eq(T.readThemeFiles(), true, "read");
    eq(names(), ["a.json=Amber", "big.json=big!", "lost.json=lost!", "b.json=Zest"], "by name");
    eq(read.sort(), ["a.json", "b.json", "lost.json"], "the large one is not read");
    eq(T.themeProblem("big.json"), "big.json is larger than 64 KiB", "large");
    eq(T.themeProblem("lost.json"), "lost.json could not be read", "unreadable");
    eq(T.themesFolder(), "/s/dithr/themes", "the folder");
    eq(
        T.allThemes()
            .map((one) => one.id)
            .slice(0, 5),
        ["system", "dark", "light", "high-contrast", "a.json"],
        "the system's, then the built-in ones",
    );
    // The system's is Light or Dark as it says, and Dark when it does not
    const light = T.parseThemeFile("l.json", '{"from":"light"}').colours;
    for (const [says, want] of [
        ["light", light],
        ["dark", dark],
        [null, dark],
    ]) {
        system = says;
        eq(T.themeFor("system").colours, want, `the system says ${says}`);
    }
    eq(T.themeProblem("system"), "", "nothing is wrong with it");
    eq(hex(T.themeFor("b.json").colours.back), "000001", "by id");
    eq(T.themeFor("nope").id, "dark", "Dark when there is none");
    eq(T.themeProblem("dark"), "", "a built-in one");
    eq(T.themeProblem("gone.json"), "gone.json is not in the themes folder. Dark is used", "gone");

    // Nothing changed: nothing is read again
    read.length = 0;
    eq(T.readThemeFiles(), false, "the same");
    eq(read, [], "nothing read");

    // A file saved with a mistake keeps the colours it last gave
    texts["b.json"] = '{"name":"Zest", oops';
    files = files.map((one) => (one.file === "b.json" ? { ...one, modified: 2 } : one));
    eq(T.readThemeFiles(), true, "changed");
    eq(
        [hex(T.themeFor("b.json").colours.back), T.themeFor("b.json").name],
        ["000001", "b"],
        "kept",
    );
    eq(T.themeProblem("b.json").startsWith("b.json: "), true, "says why");
    // ... and the colours of the fixed file once it is saved again
    texts["b.json"] = '{"name":"Zest","colors":{"back":"#000002"}}';
    files = files.map((one) => (one.file === "b.json" ? { ...one, modified: 3 } : one));
    T.readThemeFiles();
    eq([hex(T.themeFor("b.json").colours.back), T.themeProblem("b.json")], ["000002", ""], "fixed");

    // The folder is looked at once a second, not each frame
    files = [];
    let looks = 0;
    for (let frame = 0; frame < 120; frame++) if (T.watchThemeFiles()) looks++;
    eq([looks, T.ownThemes().length], [1, 0], "once in 60 frames, when it changed");

    // No settings folder: no themes and no folder
    globalThis.dev = { themeFiles: () => undefined, themeFile: () => undefined };
    T.readThemeFiles();
    eq([T.ownThemes().length, T.themesFolder() === undefined], [0, true], "nowhere");
})();
