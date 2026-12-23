#!/usr/bin/env node
"use strict";

// Writes two files of packages/editor/src from types/dithr.d.ts: api_list.ts,
// the functions and values the code tab completes, and api_text.ts, what its
// API HELP column says of them. Run it after a change to the types:
//
//     node packages/sdk/scripts/build-api-list.js
//
// test/api-list.test.js fails while a file is not what this writes.

const fs = require("node:fs");
const path = require("node:path");
const prettier = require("prettier");
const ts = require("typescript");

const TYPES = path.resolve(__dirname, "..", "types", "dithr.d.ts");
const LIST = path.resolve(__dirname, "..", "..", "editor", "src", "api_list.ts");
const HELP = path.resolve(LIST, "..", "api_text.ts");

const HEAD = `// ─── What the API has ────────────────────────────────────────────────────────
//
// Written by packages/sdk/scripts/build-api-list.js from the SDK's
// types/dithr.d.ts. Do not edit it: change the types, and run the script.
//
// A function has its arguments, with a ? after one that may be left out. One
// that can be called in several ways is there once for each, in a row. A
// value has its name alone.
`;

const HELP_HEAD = `// ─── What the API HELP column says ───────────────────────────────────────────
//
// Written by packages/sdk/scripts/build-api-list.js from the SDK's
// types/dithr.d.ts. Do not edit it: change the types, and run the script.

/** One way to make a call. */
export interface ApiWay {
    /** Its arguments with their types: \`x?: number\`. */
    args: string[];
    /** The type of what it returns. */
    gives: string;
    text: string;
}

/** A function, with the ways to call it, or a value, which has none. */
export interface ApiEntry {
    name: string;
    ways: ApiWay[];
    /** What a value is. */
    text: string;
}

/** The functions and the values that belong together, as a heading in the types has them. */
export interface ApiGroup {
    title: string;
    entries: ApiEntry[];
}

/** A part of the API, such as \`gfx\`. */
export interface ApiPart {
    text: string;
    groups: ApiGroup[];
}

/** An object that a function takes or returns, with its fields as \`x?: number\`. */
export interface ApiType {
    text: string;
    fields: { field: string; text: string }[];
}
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

/** Characters of the types' text that the editor's font does not have, and what is shown for them. */
const PLAIN = { "×": "x", "–": "-", "—": "-", "−": "-", "’": "'", "…": "..." };

/** Text for the editor: on one line, and in characters its font has. */
function plain(text) {
    const shown = text.replace(/[×–—−’…]/g, (ch) => PLAIN[ch]).replace(/\s+/g, " ");
    const odd = shown.match(/[^ -~]/);
    if (odd) throw new Error(`the editor's font has no ${odd[0]}: ${shown}`);
    return shown.trim();
}

/** The description of something declared, with what its @returns says at its end. */
function descriptionOf(node) {
    const doc = (node.jsDoc ?? []).at(-1);
    if (!doc) return "";
    const gives = (doc.tags ?? []).find(ts.isJSDocReturnTag);
    const texts = [ts.getTextOfJSDocComment(doc.comment) ?? ""];
    if (gives) {
        const text = ts.getTextOfJSDocComment(gives.comment);
        // "The channel used" goes on from "Returns"; "SFX" would stay as it is
        texts.push(
            `Returns ${/^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() : text[0]}${text.slice(1)}`,
        );
    }
    return plain(texts.join(" "));
}

/** The heading that a comment over a member gives its group, or null for none. */
function headingOf(source, node) {
    const notes = (ts.getLeadingCommentRanges(source, node.pos) ?? [])
        .filter(({ kind }) => kind === ts.SyntaxKind.SingleLineCommentTrivia)
        .map(({ pos, end }) => source.slice(pos + 2, end));
    // What comes after a bracket or a colon explains the heading
    return notes.length ? plain(notes[0].split(/ \(|:/)[0]) : null;
}

/**
 * Read what the types say of the API.
 *
 * @param {string} source - The text of a dithr.d.ts.
 * @returns {{ parts: Record<string, object>, types: Record<string, object> }}
 *     Each part of the API as an ApiPart, with the functions of a cart as the
 *     part `''`, and each type that is an object as an ApiType.
 */
function helpFrom(source) {
    const file = ts.createSourceFile("dithr.d.ts", source, ts.ScriptTarget.Latest, true);
    const objects = new Map();
    const aliases = new Map();
    const parts = {};
    const types = {};
    const calls = [];

    for (const node of file.statements) {
        if (ts.isInterfaceDeclaration(node)) objects.set(node.name.text, node);
        // On one line, and without the bar that starts a choice written on several
        if (ts.isTypeAliasDeclaration(node))
            aliases.set(node.name.text, plain(node.type.getText()).replace(/^\| /, ""));
    }
    // A name for a choice of values says less than the choice does
    const typeText = (type) =>
        plain(type ? type.getText() : "any").replace(/\w+/g, (name) => aliases.get(name) ?? name);
    const typed = (node) => {
        const rest = node.dotDotDotToken ? "..." : "";
        return `${rest}${node.name.getText()}${node.questionToken ? "?" : ""}: ${typeText(node.type)}`;
    };
    const wayOf = (call, node) => ({
        args: call.parameters.map(typed),
        gives: typeText(call.type),
        text: descriptionOf(node),
    });
    const groupsOf = (members) => {
        const groups = [];
        for (const member of members) {
            const title = headingOf(source, member);
            if (title !== null || groups.length === 0)
                groups.push({ title: title ?? "", entries: [] });
            const { entries } = groups.at(-1);
            const name = member.name.text;
            const call = ts.isMethodSignature(member)
                ? member
                : ts.isFunctionTypeNode(member.type) && member.type;
            let entry = entries.find((one) => one.name === name);
            if (!entry) entries.push((entry = { name, ways: [], text: "" }));
            if (call) entry.ways.push(wayOf(call, member));
            else entry.text = descriptionOf(member);
        }
        return groups;
    };
    const fieldsOf = (node) => [
        ...(node.heritageClauses ?? []).flatMap(({ types: from }) =>
            from.flatMap((one) => fieldsOf(objects.get(one.getText()))),
        ),
        ...node.members.map((member) => ({
            field: ts.isMethodSignature(member)
                ? `${member.name.text}(): ${typeText(member.type)}`
                : typed(member),
            text: descriptionOf(member),
        })),
    ];

    for (const node of file.statements) {
        if (ts.isFunctionDeclaration(node)) {
            calls.push({ name: node.name.text, ways: [wayOf(node, node)], text: "" });
        }
        if (!ts.isVariableStatement(node)) continue;
        for (const { name, type } of node.declarationList.declarations) {
            const of = objects.get(type.getText());
            parts[name.text] = { text: descriptionOf(of), groups: groupsOf(of.members) };
            objects.delete(type.getText());
        }
    }
    parts[""] = { text: "", groups: [{ title: "", entries: calls }] };
    for (const [name, node] of objects) {
        types[name] = { text: descriptionOf(node), fields: fieldsOf(node) };
    }
    return { parts, types };
}

/** The text of a file of the editor, as Prettier has it. */
async function pretty(text, file) {
    return prettier.format(text, {
        ...(await prettier.resolveConfig(file, { editorconfig: true })),
        filepath: file,
    });
}

/** The text of api_text.ts for the text of a dithr.d.ts. */
async function apiHelp(source) {
    const { parts, types } = helpFrom(source);
    const text = `${HELP_HEAD}
/** Each part of the API, in the order of the types. The functions of a cart that the engine calls are the part \`''\`. */
export const API_TEXT: Record<string, ApiPart> = ${JSON.stringify(parts)};

/** The objects that functions take and return. */
export const API_TYPES: Record<string, ApiType> = ${JSON.stringify(types)};
`;
    return pretty(text, HELP);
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
    return pretty(text, LIST);
}

module.exports = { HELP, LIST, TYPES, apiFrom, apiHelp, apiList, helpFrom };

if (require.main === module) {
    const source = fs.readFileSync(TYPES, "utf8");
    Promise.all([apiList(source), apiHelp(source)]).then((texts) => {
        [LIST, HELP].forEach((file, at) => {
            fs.writeFileSync(file, texts[at]);
            console.log(`Wrote ${path.relative(process.cwd(), file)}`);
        });
    });
}
