"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const esbuild = require("esbuild");

const sdkRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(sdkRoot, "..", "..");
const apiRoot = path.join(repoRoot, "src", "api");
const typesPath = path.join(sdkRoot, "types", "dithr.d.ts");
const referencePath = path.join(repoRoot, "docs", "api-reference.md");

const namespaceTypes = new Map([
    ["cam", "DithrCam"],
    ["cart", "DithrCart"],
    ["col", "DithrCol"],
    ["evt", "DithrEvt"],
    ["gfx", "DithrGfx"],
    ["input", "DithrInput"],
    ["key", "DithrKey"],
    ["map", "DithrMap"],
    ["math", "DithrMath"],
    ["mouse", "DithrMouse"],
    ["mus", "DithrMus"],
    ["pad", "DithrPad"],
    ["particles", "DithrParticles"],
    ["scene", "DithrScene"],
    ["sfx", "DithrSfx"],
    ["synth", "DithrSynth"],
    ["sys", "DithrSys"],
    ["touch", "DithrTouch"],
    ["tween", "DithrTween"],
    ["ui", "DithrUi"],
]);

function registeredFunctions(namespace) {
    const source = fs.readFileSync(path.join(apiRoot, `${namespace}_api.c`), "utf-8");
    return [...source.matchAll(/JS_CFUNC(?:_MAGIC)?_DEF\("([^"]+)"/g)].map((match) => match[1]);
}

function interfaceMethods(source, typeName) {
    const start = source.indexOf(`interface ${typeName} `);
    assert.notEqual(start, -1, `Missing interface ${typeName}`);
    const bodyStart = source.indexOf("{", start);
    let depth = 1;
    let end = bodyStart + 1;
    for (; end < source.length && depth > 0; ++end) {
        if (source[end] === "{") ++depth;
        if (source[end] === "}") --depth;
    }
    const body = source.slice(bodyStart + 1, end - 1);
    const members = [...body.matchAll(/^([ \t]*)(?:readonly\s+)?([A-Za-z_$][\w$]*)\s*(?:\(|:)/gm)];
    // Only top-level members: wrapped parameter lists are indented deeper
    const memberIndent = Math.min(...members.map((match) => match[1].length));
    return members.filter((match) => match[1].length === memberIndent).map((match) => match[2]);
}

test("registered API functions exist in TypeScript definitions", () => {
    const source = fs.readFileSync(typesPath, "utf-8");
    const missing = [];

    for (const [namespace, typeName] of namespaceTypes) {
        const declared = new Set(interfaceMethods(source, typeName));
        for (const functionName of registeredFunctions(namespace)) {
            if (!declared.has(functionName)) {
                missing.push(`${namespace}.${functionName} -> ${typeName}`);
            }
        }
    }

    assert.deepEqual(missing, []);
});

test("TypeScript API methods are registered in the C runtime", () => {
    const source = fs.readFileSync(typesPath, "utf-8");
    const extra = [];

    for (const [namespace, typeName] of namespaceTypes) {
        const registered = new Set(registeredFunctions(namespace));
        for (const method of interfaceMethods(source, typeName)) {
            if (!method.match(/^[A-Z0-9_]+$/) && !registered.has(method)) {
                extra.push(`${typeName}.${method} -> ${namespace}`);
            }
        }
    }

    assert.deepEqual(extra, []);
});

test("registered API functions are documented in the API reference", () => {
    const source = fs.readFileSync(referencePath, "utf-8");
    const missing = [];

    for (const namespace of namespaceTypes.keys()) {
        const heading = `## \`${namespace}\``;
        const start = source.indexOf(heading);
        assert.notEqual(start, -1, `Missing API reference section for ${namespace}`);
        const nextHeading = source.indexOf("\n## `", start + heading.length);
        const section = source.slice(start, nextHeading === -1 ? source.length : nextHeading);
        for (const functionName of registeredFunctions(namespace)) {
            if (!section.includes(`\`${functionName}\``)) {
                missing.push(`${namespace}.${functionName}`);
            }
        }
    }

    assert.deepEqual(missing, []);
});

test("API reference JavaScript examples are syntactically valid", () => {
    const source = fs.readFileSync(referencePath, "utf-8");
    const examples = [...source.matchAll(/```js\n([\s\S]*?)```/g)].map((match) => match[1]);
    const diagnostics = [];

    for (const [index, example] of examples.entries()) {
        try {
            // As a module, which is what a cart's code is
            esbuild.transformSync(example, { format: "esm", logLevel: "silent" });
        } catch (error) {
            diagnostics.push(`example ${index + 1}: ${error.message}`);
        }
        // One that is not exported is never called
        for (const [, name] of example.matchAll(
            /^function (_(?:init|fixedUpdate|update|draw|save|restore))\(/gm,
        )) {
            diagnostics.push(`example ${index + 1}: ${name} is not exported`);
        }
    }

    assert.deepEqual(diagnostics, []);
});
