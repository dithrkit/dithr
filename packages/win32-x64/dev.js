"use strict";

const path = require("node:path");

// The dev runtime, used by `dithrkit dev`: the player plus hot reload
module.exports = path.join(__dirname, "bin", "dithr-dev.exe");
