"use strict";

// The keys of cart.json that dithr knows, from schema/cart.schema.json, and the
// ones a cart.json has that it doesn't: a misspelt key does nothing and says
// nothing, so `dithrkit build`, `run` and `export` warn of it. They never refuse
// it: a cart made for a later version may have a key this one doesn't know.
// The editor's PROBLEMS page says the same (packages/editor/src/cart_keys.ts,
// written from the same schema by scripts/build-cart-keys.js).

const SCHEMA = require("../schema/cart.schema.json");

/**
 * The keys of each part of cart.json: "" for the top, then each section that
 * has keys of its own. Old names are among them, and also in `old`; so are
 * keys that do nothing now, which are also in `gone`.
 *
 * @returns {{ keys: Record<string, string[]>, old: string[], gone: string[] }}
 */
function cartKeys() {
    const keys = { "": Object.keys(SCHEMA.properties) };
    const old = [];
    const gone = [];
    const note = (at, name, spec) => {
        if (!spec.deprecated) return;
        const path = at ? `${at}.${name}` : name;
        (String(spec.deprecationMessage).startsWith("Old name") ? old : gone).push(path);
    };

    for (const [name, spec] of Object.entries(SCHEMA.properties)) {
        note("", name, spec);
        if (!spec.properties) continue;
        keys[name] = Object.keys(spec.properties);
        for (const [inner, innerSpec] of Object.entries(spec.properties))
            note(name, inner, innerSpec);
    }
    return { keys, old, gone };
}

/** How many letters must be changed, added, taken out or swapped to make one text the other. */
function distance(a, b) {
    const rows = [Array.from({ length: b.length + 1 }, (_, at) => at)];

    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        for (let j = 1; j <= b.length; j++) {
            const changed = a[i - 1] === b[j - 1] ? 0 : 1;
            row[j] = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + changed);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
            }
        }
        rows.push(row);
    }
    return rows[a.length][b.length];
}

/** A key as it is compared for a likeness: without case, `_` or `-`. */
function folded(key) {
    return key.toLowerCase().replace(/[_-]/g, "");
}

const pathOf = (part, name) => (part ? `${part}.${name}` : name);

/** Keys never offered as the one meant: `sealed` is for exports to write, and stops the editor. */
const NOT_OFFERED = ["sealed"];

/**
 * The key an unknown one was likely meant to be, as a path, or "": one of its
 * part that differs only in case, `_` or `-`; then one of another part that
 * does, unless the key is a section's name; then one of its part a letter or
 * two away. Only keys that dithr reads by their current names are offered.
 */
function likely(key, at, { keys, old, gone }) {
    const offered = (part) =>
        keys[part].filter((name) => {
            const path = pathOf(part, name);
            return !old.includes(path) && !gone.includes(path) && !NOT_OFFERED.includes(path);
        });
    const own = offered(at);
    const same = own.find((name) => folded(name) === folded(key));
    if (same) return pathOf(at, same);
    if (!Object.keys(keys).some((part) => folded(part) === folded(key))) {
        for (const part of Object.keys(keys)) {
            const there =
                part === at
                    ? undefined
                    : offered(part).find((name) => folded(name) === folded(key));
            if (there) return pathOf(part, there);
        }
    }
    const most = key.length > 4 ? 2 : 1;
    let best = "";
    let bestDistance = most + 1;
    for (const name of own) {
        const away = distance(folded(name), folded(key));
        if (away < bestDistance) {
            best = name;
            bestDistance = away;
        }
    }
    return best ? pathOf(at, best) : "";
}

/**
 * A warning for each key of a cart.json that dithr doesn't know, or no longer
 * reads, with the path to it. Keys inside `input.mappings`, the game's own
 * button names, and sections that are not objects are not looked at.
 *
 * @param {Record<string, unknown>} cart  A cart.json
 * @returns {{ path: string[], text: string }[]}
 */
function strangeKeys(cart) {
    const known = cartKeys();
    const { keys, gone } = known;
    const found = [];
    const look = (object, at) => {
        for (const key of Object.keys(object)) {
            const path = at ? [at, key] : [key];
            const name = path.join(".");
            if (keys[at].includes(key)) {
                if (gone.includes(name)) {
                    found.push({
                        path,
                        text: `${name} does nothing now: dithr no longer reads it`,
                    });
                }
                const inside = at === "" && Object.keys(keys).includes(key) ? object[key] : null;
                if (inside !== null && typeof inside === "object" && !Array.isArray(inside)) {
                    look(inside, key);
                }
                continue;
            }
            const meant = likely(key, at, known);
            found.push({
                path,
                text: meant
                    ? `${name} is not a setting dithr knows: is it ${meant}?`
                    : `${name} is not a setting dithr knows, and does nothing`,
            });
        }
    };

    look(cart, "");
    return found;
}

/**
 * Say a warning for each strange key of a cart.json, as `dithrkit` commands do
 * before they build.
 *
 * @param {Record<string, unknown>} cart
 * @param {(line: string) => void} [warn]  Where to say it: stderr by default
 */
function warnStrangeKeys(cart, warn = (line) => console.error(line)) {
    for (const { text } of strangeKeys(cart)) warn(`Warning: cart.json: ${text}`);
}

module.exports = { cartKeys, distance, strangeKeys, warnStrangeKeys };
