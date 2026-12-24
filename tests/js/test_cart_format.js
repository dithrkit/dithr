// test_cart_format.js — the format the editor says a project is saved in
// The real packages/editor/src/cart_format.ts, bundled into the global CartFormat

(function () {
    const { CART_FORMAT, OLD_NAMES, strangeKeys, withFormat, withNewNames } = CartFormat;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }

    eq(CART_FORMAT, 3, "the format");

    // A project without one, or with an older one, gets the current one; the rest stays
    const none = '{\n    "title": "Moth",\n    "code": "dist/main.js"\n}\n';
    eq(
        withFormat(none),
        '{\n    "title": "Moth",\n    "code": "dist/main.js",\n    "cartFormat": 3\n}\n',
        "added at the end",
    );
    const older = '{ "cartFormat": 2, "title": "Moth" }';
    eq(withFormat(older), '{ "cartFormat": 3, "title": "Moth" }', "an older one, where it is");
    eq(withFormat('{ "cartFormat": 0 }'), '{ "cartFormat": 3 }', "format 0");

    // Left as it is: the current one, a newer one, one that is no format, and no object
    for (const text of [
        '{ "cartFormat": 3 }',
        '{ "cartFormat": 4 }',
        '{ "cartFormat": -1 }',
        '{ "cartFormat": 1.5 }',
        '{ "cartFormat": "1" }',
        '{ "cartFormat": null }',
        "[1]",
        "null",
        "{ not json",
        "",
    ]) {
        eq(withFormat(text), text, `left: ${text}`);
    }

    // Saying it again changes nothing
    eq(withFormat(withFormat(none)), withFormat(none), "once");

    // The renamed members get their new names where they are, and mean the same
    eq(
        OLD_NAMES.map((one) => `${one.section}.${one.was}>${one.now}`),
        ["input.default_mappings>mappings", "audio.channels>enabled"],
        "what was renamed",
    );
    const old =
        '{\n  "audio": { "channels": 4, "sfx": "sfx.json" },\n' +
        '  "input": {\n    "default_mappings": { "jump": ["KEY_Z"] }\n  }\n}\n';
    eq(
        withNewNames(old),
        '{\n  "audio": { "enabled": true, "sfx": "sfx.json" },\n' +
            '  "input": {\n    "mappings": { "jump": ["KEY_Z"] }\n  }\n}\n',
        "both, in place",
    );
    eq(withNewNames(withNewNames(old)), withNewNames(old), "once");
    // The number of channels as the engine read it: 0 was off, anything else on
    const sound = (channels) => withNewNames(`{"audio":{"channels":${channels}}}`);
    eq(sound("0"), '{"audio":{"enabled":false}}', "0 is off");
    eq(sound("-10"), '{"audio":{"enabled":true}}', "below 0 is on");
    eq(sound("0.5"), '{"audio":{"enabled":false}}', "as a whole number");
    eq(sound('"4"'), '{"audio":{"enabled":true}}', "a text of a number");
    eq(sound('"x"'), '{"audio":{"enabled":false}}', "a text of none is 0");
    eq(sound("null"), '{"audio":{"enabled":true}}', "null is none, so on");
    eq(
        sound('{"valueOf": 1, "toString": 1}'),
        '{"audio":{"enabled":true}}',
        "no number at all is the default, on",
    );

    // Left: a section with the new name already (the engine reads that), and what is no object
    for (const text of [
        '{"input":{"default_mappings":{},"mappings":{"a":[]}}}',
        '{"audio":{"channels":0,"enabled":true}}',
        '{"input":4,"audio":[1]}',
        '{"title":"default_mappings"}',
        "[1]",
        "{ not json",
    ]) {
        eq(withNewNames(text), text, `left: ${text}`);
    }

    // Keys dithr doesn't know, with the one each was likely meant to be; the
    // SDK's cart-keys test checks that dithrkit says the same of many more
    eq(
        strangeKeys('{"fps": 30, "timing": {"fsp": 1}, "display": {"scale": 2, "zzz": 1}}'),
        [
            { path: ["fps"], text: "fps is not a setting dithr knows: is it timing.fps?" },
            {
                path: ["timing", "fsp"],
                text: "timing.fsp is not a setting dithr knows: is it timing.fps?",
            },
            {
                path: ["display", "scale"],
                text: "display.scale does nothing now: dithr no longer reads it",
            },
            {
                path: ["display", "zzz"],
                text: "display.zzz is not a setting dithr knows, and does nothing",
            },
        ],
        "strange keys",
    );
    // Known ones, old names, the buttons' names and the schema's key say nothing
    eq(
        strangeKeys(
            '{"$schema": "x", "title": "Moth", "input": {"default_mappings": {"fsp": []}}, "audio": {"channels": 2}}',
        ),
        [],
        "known keys",
    );
    for (const text of ["[1]", "null", "{ not json", ""])
        eq(strangeKeys(text), [], `none: ${text}`);
})();
