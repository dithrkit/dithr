// test_cart_format.js — the format the editor says a project is saved in
// The real packages/editor/src/cart_format.ts, bundled into the global CartFormat

(function () {
    const { CART_FORMAT, withFormat } = CartFormat;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }

    eq(CART_FORMAT, 2, "the format");

    // A project without one, or with an older one, gets the current one; the rest stays
    const none = '{\n    "title": "Moth",\n    "code": "dist/main.js"\n}\n';
    eq(
        withFormat(none),
        '{\n    "title": "Moth",\n    "code": "dist/main.js",\n    "cartFormat": 2\n}\n',
        "added at the end",
    );
    const older = '{ "cartFormat": 1, "title": "Moth" }';
    eq(withFormat(older), '{ "cartFormat": 2, "title": "Moth" }', "an older one, where it is");
    eq(withFormat('{ "cartFormat": 0 }'), '{ "cartFormat": 2 }', "format 0");

    // Left as it is: the current one, a newer one, one that is no format, and no object
    for (const text of [
        '{ "cartFormat": 2 }',
        '{ "cartFormat": 3 }',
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
})();
