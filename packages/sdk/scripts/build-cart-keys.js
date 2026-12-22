#!/usr/bin/env node
"use strict";

// Writes packages/editor/src/cart_keys.ts, the keys of cart.json that dithr
// knows, from schema/cart.schema.json: the editor's PROBLEMS page warns of the
// others, as lib/cart-keys.js does for dithrkit. Run it after a change to the
// schema:
//
//     node packages/sdk/scripts/build-cart-keys.js
//
// test/cart-keys.test.js fails while the file is not what this writes.

const fs = require("node:fs");
const path = require("node:path");
const prettier = require("prettier");

const { cartKeys } = require("../lib/cart-keys.js");

const KEYS = path.resolve(__dirname, "..", "..", "editor", "src", "cart_keys.ts");

const HEAD = `// ─── The keys of cart.json that dithr knows ──────────────────────────────────
//
// Written by packages/sdk/scripts/build-cart-keys.js from the SDK's
// schema/cart.schema.json. Do not edit it: change the schema, and run the script.
`;

/** The text of cart_keys.ts. */
async function cartKeysText() {
    const { keys, old, gone } = cartKeys();
    const text = `${HEAD}
/** The keys of each part of cart.json: \`''\` for the top, then each section. Old names and keys that do nothing now are among them. */
export const CART_KEYS: Record<string, string[]> = ${JSON.stringify(keys)};

/** The keys that were renamed, by their old names: dithr still reads them. */
export const OLD_KEYS: string[] = ${JSON.stringify(old)};

/** The keys that dithr no longer reads. */
export const GONE_KEYS: string[] = ${JSON.stringify(gone)};
`;
    return prettier.format(text, {
        ...(await prettier.resolveConfig(KEYS, { editorconfig: true })),
        filepath: KEYS,
    });
}

module.exports = { KEYS, cartKeysText };

if (require.main === module) {
    cartKeysText().then((text) => {
        fs.writeFileSync(KEYS, text);
        console.log(`Wrote ${path.relative(process.cwd(), KEYS)}`);
    });
}
