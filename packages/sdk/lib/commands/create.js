#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { TEMPLATES, scaffoldProject } = require("../scaffold.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit create <name> [options]");
    console.log("");
    console.log("Options:");
    console.log("  --template, -t <name>  Template to use (blank, platformer)");
    console.log("  --help, -h             Show help");
    process.exit(exitCode);
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) usage(0);
if (args.length === 0) usage();

let name = null;
let template = "blank";

for (let i = 0; i < args.length; i++) {
    if (args[i] === "--template" || args[i] === "-t") {
        template = args[++i];
        if (template === undefined) {
            console.error(`${args[i - 1]} needs the name of a template.`);
            usage();
        }
        if (!TEMPLATES[template]) {
            console.error(`Unknown template: ${template}`);
            usage();
        }
    } else if (args[i].startsWith("-")) {
        console.error(`Unknown option: ${args[i]}`);
        usage();
    } else if (!name) {
        name = args[i];
    } else {
        console.error(`One name is enough: what is ${args[i]}? Put a name with spaces in quotes.`);
        usage();
    }
}

if (!name) usage();

const safeName = name.replace(/[^a-zA-Z0-9_-]/g, "_");
const dir = path.resolve(safeName);

if (fs.existsSync(dir)) {
    console.error(`Directory already exists: ${dir}`);
    process.exit(1);
}

scaffoldProject({ dir, name, safeName, template });

console.log(`Created dithr project "${name}" in ${dir}/`);
console.log("");
console.log("Next steps:");
console.log(`  cd ${safeName}`);
console.log("  npm install");
console.log("  npm start");
