"use strict";

const path = require("node:path");

/**
 * The notices of the software in the player: dithr's own license and those of
 * what it is built with. They ask to go with every copy, so every export that
 * holds a player, for the web or for a desktop, has this file beside it. A
 * cart file alone holds no player, and has none.
 *
 * test/notices.test.js fails when the file falls behind dithr's LICENSE or the
 * versions of SDL and QuickJS-NG that CMakeLists.txt names.
 */
const noticesPath = path.join(__dirname, "..", "templates", "NOTICES.txt");

/** The file's name in an export. */
const NOTICES_NAME = "NOTICES.txt";

module.exports = { NOTICES_NAME, noticesPath };
