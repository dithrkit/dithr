// test_object_props.js — the properties of a map's object, as the OBJECT pane edits them
// The real packages/editor/src/object_props.ts, bundled into the global ObjectProps

(function () {
    const { parseValue, valueText, isPlain, withValue, without, renamed } = ObjectProps;
    const { nameProblem, freeName, knownTypes, knownNames, startValue, sameProps } = ObjectProps;
    const { shapesOf } = ObjectProps;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }

    // What a text stands for
    eq(
        [
            "12",
            "-3",
            "0.5",
            ".5",
            "7.",
            "1e3",
            "2E-2",
            "1e+21",
            "0x10",
            "",
            " 4",
            "--1",
            "1.2.3",
            "e3",
        ].map(parseValue),
        [12, -3, 0.5, 0.5, 7, 1000, 0.02, 1e21, "0x10", "", " 4", "--1", "1.2.3", "e3"],
        "numbers",
    );
    eq(["true", "false", "True", "yes"].map(parseValue), [true, false, "True", "yes"], "booleans");
    eq(
        ['"5"', '"true"', '"a b"', '""', '"', '"open', 'say "hi"', '"a\\nb"', '"bad\\x"'].map(
            parseValue,
        ),
        ["5", "true", "a b", "", '"', '"open', 'say "hi"', "a\nb", '"bad\\x"'],
        "text in quotes",
    );

    // The text of a value, which reads back as the value
    const values = [
        "door",
        "",
        "5",
        "true",
        "false",
        "-1.5",
        '"q"',
        "a\nb",
        " 4",
        0,
        -2,
        1.25,
        true,
    ];
    eq(
        values.map(valueText),
        [
            "door",
            "",
            '"5"',
            '"true"',
            '"false"',
            '"-1.5"',
            '"\\"q\\""',
            "a\nb",
            " 4",
            "0",
            "-2",
            "1.25",
            "true",
        ],
        "the text of values",
    );
    for (const value of values.concat([false, 1e21, "1e3", '"', 'say "hi"'])) {
        eq(parseValue(valueText(value)), value, `back from the text of ${JSON.stringify(value)}`);
    }
    // What the form does not edit is shown as it is written
    eq(
        [[1, 2], { a: 1 }, null].map(valueText),
        ["[1,2]", '{"a":1}', "null"],
        "values that are not plain",
    );
    eq(
        ["a", 1, false, null, undefined, [1], { a: 1 }, NaN, Infinity].map(isPlain),
        [true, true, true, false, false, false, false, false, false],
        "which values are plain",
    );

    // A value changed or added, and one taken away: the others keep their order
    const props = { to: "lvl2", hp: 3, open: true };
    eq(
        Object.entries(withValue(props, "hp", 4)),
        [
            ["to", "lvl2"],
            ["hp", 4],
            ["open", true],
        ],
        "a value changed",
    );
    eq(Object.keys(withValue(props, "new", "")), ["to", "hp", "open", "new"], "a property added");
    eq(Object.keys(without(props, "hp")), ["to", "open"], "a property taken away");
    eq(Object.keys(without(props, "none")), ["to", "hp", "open"], "one it does not have");
    eq(props, { to: "lvl2", hp: 3, open: true }, "the properties given are not changed");

    // Another name, in its place
    eq(
        Object.entries(renamed(props, "hp", "health")),
        [
            ["to", "lvl2"],
            ["health", 3],
            ["open", true],
        ],
        "renamed",
    );
    eq(nameProblem(props, "hp", "health"), "", "a free name");
    eq(nameProblem(props, "hp", "hp"), "", "its own name");
    eq(nameProblem(props, "hp", ""), "A property needs a name", "no name");
    eq(nameProblem(props, "hp", "to"), "The object has a property named to", "a name taken");
    eq(nameProblem(props, "hp", "toString"), "", "a name that every object has by birth");

    // A number too large to hold is text, not a value that is saved as null
    eq(
        ["1e999", "-1e999", "9".repeat(400), "1e308"].map(parseValue),
        ["1e999", "-1e999", "9".repeat(400), 1e308],
        "numbers too large",
    );
    eq(valueText(parseValue("1e999")), "1e999", "the text of a number too large");
    eq(isPlain(parseValue("1e999")), true, "a number too large is edited as text");

    // __proto__ is a name like any other: the property is the object's own
    {
        const odd = renamed({ a: 1, b: 2 }, "a", "__proto__");
        eq(Object.keys(odd), ["__proto__", "b"], "renamed to __proto__");
        eq(Object.getOwnPropertyDescriptor(odd, "__proto__").value, 1, "the value of __proto__");
        eq(Object.getPrototypeOf(odd) === Object.prototype, true, "not what it is made of");
        eq(Object.keys(renamed(odd, "b", "c")), ["__proto__", "c"], "kept when another is renamed");
        eq(Object.keys(without(odd, "b")), ["__proto__"], "kept when another is taken away");
        eq(Object.keys(without(odd, "__proto__")), ["b"], "taken away");
        eq(Object.keys(withValue(odd, "b", 3)), ["__proto__", "b"], "kept when a value changes");
        eq(Object.keys(renamed(odd, "__proto__", "a")), ["a", "b"], "renamed from __proto__");
        const read = JSON.parse('{"__proto__": [1], "hp": 2}');
        eq(JSON.stringify(without(read, "hp")), '{"__proto__":[1]}', "as a file of a map has it");
        eq(
            nameProblem(odd, "b", "__proto__"),
            "The object has a property named __proto__",
            "taken",
        );
    }

    // A name for a new one
    eq(freeName({}), "prop", "the first free name");
    eq(freeName({ prop: 1 }), "prop_2", "the second");
    eq(freeName({ prop: 1, prop_2: 1, prop_4: 1 }), "prop_3", "the first that is free");

    // What the cart's objects use
    const objects = [
        { type: "door", props: { to: "a", locked: false } },
        { type: "door", props: { to: "b" } },
        { type: "moth", props: { speed: 2, hp: 1 } },
        { type: "moth", props: { speed: 3 } },
        { type: "moth", props: null },
        { type: "", props: { note: "x", speed: "fast" } },
        { props: { hp: 2 } },
        {},
    ];
    eq(knownTypes(objects), ["moth", "door"], "the types, the most used first");
    eq(knownTypes([]), [], "no types");
    eq(
        knownNames(objects, "door", {}),
        ["to", "locked", "speed", "hp", "note"],
        "names for a door",
    );
    eq(
        knownNames(objects, "door", { to: "c" }),
        ["locked", "speed", "hp", "note"],
        "without what it has",
    );
    eq(
        knownNames(objects, "moth", {}),
        ["speed", "hp", "to", "locked", "note"],
        "names for a moth",
    );
    eq(
        knownNames(objects, "", {}),
        ["speed", "hp", "to", "locked", "note"],
        "names for one with no type",
    );
    eq(
        knownNames(objects, "chest", { speed: 1, hp: 1, to: "", locked: true, note: "" }),
        [],
        "none left",
    );

    // What a new property starts with
    eq(
        ["speed", "locked", "to", "note", "hp", "unknown"].map((name) => startValue(objects, name)),
        [0, false, "", "", 0, ""],
        "the value a new property starts with",
    );

    // The objects as shapes with counts say what the objects themselves say
    const many = [];
    for (let i = 0; i < 1000; i++) {
        many.push(...objects.slice(0, 4), { type: "moth", props: { speed: i, hp: i % 7 } });
    }
    many.push(...objects.slice(4), { type: "door", props: { to: [1], locked: true } });
    const shapes = [...shapesOf(many).values()];
    eq(shapes.length, 9, "one for each type and set of property names and kinds");
    eq(shapes[0], { type: "door", props: { to: "", locked: false }, count: 1000 }, "a shape");
    for (const [what, got, want] of [
        ["types", knownTypes(shapes), knownTypes(many)],
        ["door names", knownNames(shapes, "door", {}), knownNames(many, "door", {})],
        ["moth names", knownNames(shapes, "moth", { hp: 1 }), knownNames(many, "moth", { hp: 1 })],
        [
            "start values",
            ["speed", "to", "note"].map((n) => startValue(shapes, n)),
            ["speed", "to", "note"].map((n) => startValue(many, n)),
        ],
    ]) {
        eq(got, want, `shapes give the same ${what}`);
    }
    const twice = [...shapesOf(objects, shapesOf(objects)).values()];
    eq(
        twice.map((shape) => shape.count),
        [2, 2, 2, 2, 2, 2, 2, 2],
        "shapes add up",
    );
    eq(
        shapesOf(shapes).get("moth\u0000speed\u0000number\u0000hp\u0000number").count,
        2000,
        "and keep their counts",
    );

    // The same properties
    eq(
        [
            sameProps({ a: 1, b: "x" }, { a: 1, b: "x" }),
            sameProps({ a: 1, b: "x" }, { b: "x", a: 1 }),
            sameProps({ a: 1 }, { a: "1" }),
            sameProps({}, undefined),
            sameProps(null, {}),
            sameProps({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }),
        ],
        [true, false, false, true, true, true],
        "the same properties",
    );
})();
