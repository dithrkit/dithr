"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { unformattedFiles } = require("./prettier-check.js");

const DITHRKIT = path.resolve(__dirname, "..", "bin", "dithrkit.js");

for (const [label, args] of [
    ["blank", []],
    ["platformer", ["--template", "platformer"]],
]) {
    test(`create scaffolds a Prettier-formatted ${label} project`, async (t) => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-create-"));
        t.after(() => fs.rmSync(root, { recursive: true, force: true }));

        const result = spawnSync(process.execPath, [DITHRKIT, "create", "game", ...args], {
            cwd: root,
            encoding: "utf-8",
        });
        assert.equal(result.status, 0, result.stderr);

        const projectDir = path.join(root, "game");
        assert.deepEqual(await unformattedFiles(projectDir), []);

        const pkg = JSON.parse(fs.readFileSync(path.join(projectDir, "package.json"), "utf-8"));
        assert.equal(pkg.scripts["format:check"], "prettier --check .");
        assert.equal(pkg.scripts.start, "dithrkit dev");
        assert.equal(pkg.scripts.typecheck, "tsc --noEmit");

        // Every project is TypeScript
        const cart = JSON.parse(fs.readFileSync(path.join(projectDir, "cart.json"), "utf-8"));
        assert.equal(cart.code, "dist/main.js");
        // The format it is made in, so an older dithr refuses it rather than lose its files
        assert.equal(cart.cartFormat, 3);
        // First, the schema an editor such as VS Code checks it with, in the SDK it depends on
        assert.equal(Object.keys(cart)[0], "$schema");
        const sdk = path.resolve(__dirname, "..");
        assert.ok(cart.$schema.startsWith("./node_modules/@dithrkit/sdk/"));
        assert.ok(
            fs.existsSync(
                path.join(sdk, cart.$schema.slice("./node_modules/@dithrkit/sdk/".length)),
            ),
        );
        assert.ok(require(path.join(sdk, "package.json")).files.includes("schema/"));
        // Under the names the members have now
        assert.deepEqual(cart.input.mappings.jump, ["KEY_Z", "KEY_SPACE", "PAD_A"]);
        assert.equal(cart.input.default_mappings, undefined);
        // Every button the game reads is one that cart.json has
        const code = fs.readFileSync(path.join(projectDir, "src", "main.ts"), "utf-8");
        const read = [...code.matchAll(/input\.btnp?\((['"])(\w+)\1/g)].map((found) => found[2]);
        const missing = read.filter((name) => !(name in cart.input.mappings));
        assert.deepEqual(missing, []);
        assert.ok(label === "blank" || read.includes("action"));
        assert.deepEqual(cart.audio, { enabled: true });

        // A 16-colour starter palette, starting black, ending peach
        assert.equal(cart.display.palette, "palette.hex");
        // The screen grows to the window's shape, so phones are filled either way up
        assert.equal(cart.display.scaleMode, "expand");
        const palette = fs
            .readFileSync(path.join(projectDir, "palette.hex"), "utf-8")
            .trim()
            .split("\n");
        assert.equal(palette.length, 16);
        assert.equal(palette[0], "000000");
        assert.equal(palette[15], "ffccaa");
        // dithrkit builds the code: a cart never carries a build command
        assert.equal(cart.buildCommand, undefined);
        assert.ok(fs.existsSync(path.join(projectDir, "src", "main.ts")));
        assert.ok(fs.existsSync(path.join(projectDir, "tsconfig.json")));
        // The editor's personal settings are not shared
        const ignored = fs.readFileSync(path.join(projectDir, ".gitignore"), "utf-8").split("\n");
        assert.ok(ignored.includes(".dithr/"));
        assert.equal(fs.readdirSync(path.join(projectDir, "src")).length, 1);
        // No empty folders: the editor saves sprites, maps and sounds beside cart.json
        const folders = fs
            .readdirSync(projectDir, { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name);
        assert.deepEqual(folders, ["src"]);
        // What the editor lays out its own way does not fail format:check
        const kept = fs.readFileSync(path.join(projectDir, ".prettierignore"), "utf-8").split("\n");
        for (const line of ["/*.json", "!/cart.json", "/fonts/"]) assert.ok(kept.includes(line));
        assert.match(
            fs.readFileSync(path.join(projectDir, "eslint.config.js"), "utf-8"),
            /dithrConfig\.ts/,
        );
    });
}

test("create takes one name, and --template needs a value", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-create-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));

    for (const [args, said] of [
        [["game", "two"], /One name is enough: what is two\?/],
        [["game", "--template"], /--template needs the name of a template/],
    ]) {
        const result = spawnSync(process.execPath, [DITHRKIT, "create", ...args], {
            cwd: root,
            encoding: "utf-8",
        });
        assert.equal(result.status, 1);
        assert.match(result.stderr, said);
        assert.deepEqual(fs.readdirSync(root), []);
    }
});

test("create rejects unknown options, including the removed --ts", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-create-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));

    for (const option of ["--ts", "--typescript", "--bogus"]) {
        const result = spawnSync(process.execPath, [DITHRKIT, "create", "game", option], {
            cwd: root,
            encoding: "utf-8",
        });
        assert.equal(result.status, 1);
        assert.match(result.stderr, new RegExp(`Unknown option: ${option}`));
        assert.equal(fs.existsSync(path.join(root, "game")), false);
    }
});

test("create shows help after a project name too", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-create-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));

    for (const args of [["--help"], ["game", "--help"], ["game", "-t", "platformer", "-h"]]) {
        const result = spawnSync(process.execPath, [DITHRKIT, "create", ...args], {
            cwd: root,
            encoding: "utf-8",
        });
        assert.equal(result.status, 0, args.join(" "));
        assert.match(result.stdout, /Usage: dithrkit create/);
        assert.equal(result.stderr, "");
        assert.equal(fs.existsSync(path.join(root, "game")), false);
    }
});

test("new projects declare every package the shared ESLint config loads", (t) => {
    const config = fs.readFileSync(
        path.join(__dirname, "..", "configs", "eslint.config.js"),
        "utf-8",
    );
    const required = [...config.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]);
    assert.ok(required.includes("@eslint/js"));

    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-create-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const result = spawnSync(process.execPath, [DITHRKIT, "create", "game"], {
        cwd: root,
        encoding: "utf-8",
    });
    assert.equal(result.status, 0, result.stderr);

    const deps = JSON.parse(
        fs.readFileSync(path.join(root, "game", "package.json"), "utf-8"),
    ).devDependencies;
    for (const name of required) {
        assert.ok(name in deps, `project must depend on ${name}`);
    }
    assert.ok("typescript" in deps);
    // @eslint/js is released with ESLint: keep the majors together
    assert.equal(deps.eslint.match(/\d+/)[0], deps["@eslint/js"].match(/\d+/)[0]);
});
