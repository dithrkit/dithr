#!/usr/bin/env node
"use strict";

// Writes packages/editor/src/api_list.ts, the functions and values the code
// tab completes, from types/dithr.d.ts. Run it after a change to the types:
//
//     node packages/sdk/scripts/build-api-list.js
//
// test/api-list.test.js fails while the file is not what this writes.

const fs = require("node:fs");
const path = require("node:path");
const prettier = require("prettier");
const ts = require("typescript");

const TYPES = path.resolve(__dirname, "..", "types", "dithr.d.ts");
const LIST = path.resolve(__dirname, "..", "..", "editor", "src", "api_list.ts");

const HEAD = `// ─── What the API has ────────────────────────────────────────────────────────
//
// Written by packages/sdk/scripts/build-api-list.js from the SDK's
// types/dithr.d.ts. Do not edit it: change the types, and run the script.
//
// A function has its arguments, with a ? after one that may be left out. One
// that can be called in several ways is there once for each, in a row. A
// value has its name alone.
`;

/** A call's arguments as the list shows them: \`(idx?, x?)\`. */
function args(params) {
    const texts = params.map((param) => {
        const rest = param.dotDotDotToken ? "..." : "";
        return `${rest}${param.name.getText()}${param.questionToken ? "?" : ""}`;
    });
    return `(${texts.join(", ")})`;
}

/**
 * Read what the types declare.
 *
 * @param {string} source - The text of a dithr.d.ts.
 * @returns {{ parts: Record<string, string[]>, calls: string[] }} What each
 *     global object of the API has, and the functions a cart may define.
 */
function apiFrom(source) {
    const file = ts.createSourceFile("dithr.d.ts", source, ts.ScriptTarget.Latest, true);
    const types = new Map();
    const parts = {};
    const calls = [];

    for (const node of file.statements) {
        if (ts.isInterfaceDeclaration(node)) types.set(node.name.text, node);
    }
    for (const node of file.statements) {
        if (ts.isFunctionDeclaration(node)) {
            calls.push(`${node.name.text}${args(node.parameters)}`);
        }
        if (!ts.isVariableStatement(node)) continue;
        for (const { name, type } of node.declarationList.declarations) {
            const of = types.get(type.getText());
            if (!of) throw new Error(`${name.text}: no interface ${type.getText()}`);
            parts[name.text] = of.members.map((member) => {
                const call = ts.isMethodSignature(member)
                    ? member
                    : ts.isFunctionTypeNode(member.type) && member.type;
                return `${member.name.text}${call ? args(call.parameters) : ""}`;
            });
        }
    }
    return { parts, calls };
}

/** The text of api_list.ts for the text of a dithr.d.ts. */
async function apiList(source) {
    const { parts, calls } = apiFrom(source);
    const text = `${HEAD}
/** What each part of the API has, in the order of the types: \`gfx.spr\` is in \`gfx\`. */
export const API: Record<string, string[]> = ${JSON.stringify(parts)};

/** The functions of a cart that the engine calls. */
export const CART_CALLS: string[] = ${JSON.stringify(calls)};
`;
    return prettier.format(text, {
        ...(await prettier.resolveConfig(LIST, { editorconfig: true })),
        filepath: LIST,
    });
}

module.exports = { LIST, TYPES, apiFrom, apiList };

if (require.main === module) {
    apiList(fs.readFileSync(TYPES, "utf8")).then((text) => {
        fs.writeFileSync(LIST, text);
        console.log(`Wrote ${path.relative(process.cwd(), LIST)}`);
    });
}
