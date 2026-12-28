#!/usr/bin/env node
"use strict";

// Write what the boot screen is made of where it is drawn: src/boot_data.h for the player,
// and a part of packages/sdk/templates/dithr-web.js for a web page. It is the logo from
// packages/sdk/lib/logo.js and the chime from packages/sdk/lib/boot-chime.js. Run it after
// changing one of those files.
//
// Usage: node tools/build-boot.js

const fs = require("node:fs");
const path = require("node:path");

const {
    FADE_IN,
    FADE_OUT,
    NOTES,
    SPEED,
    chimeNotes,
} = require("../packages/sdk/lib/boot-chime.js");
const { LOGO } = require("../packages/sdk/lib/logo.js");

const FILE = path.join(__dirname, "..", "src", "boot_data.h");

/** The notes of a voice, eight to a line */
function voiceRows(notes) {
    const rows = [];
    for (let at = 0; at < notes.length; at += 8) {
        const some = notes.slice(at, at + 8).map((note) => `{${note.join(", ")}}`);
        rows.push(`        ${some.join(", ")},`);
    }
    return rows.join("\n");
}

const SOURCE = `/**
 * \\file            boot_data.h
 * \\brief           The boot screen's logo and chime, for boot.c alone
 *
 * Written by tools/build-boot.js. Do not edit it: change packages/sdk/lib/logo.js or
 * packages/sdk/lib/boot-chime.js, and run that script.
 */

#ifndef DTR_BOOT_DATA_H
#define DTR_BOOT_DATA_H

#include <stdint.h>

#define PRV_LOGO_W ${LOGO[0].length}
#define PRV_LOGO_H ${LOGO.length}

#define PRV_CHIME_VOICES   ${chimeNotes().length}
#define PRV_CHIME_NOTES    ${NOTES}
#define PRV_CHIME_SPEED    ${SPEED}
#define PRV_CHIME_FADE_IN  ${FADE_IN} // notes
#define PRV_CHIME_FADE_OUT ${FADE_OUT}

// clang-format off

// The logo: a pixel for each '#'
static const char *const prv_logo[PRV_LOGO_H] = {
${LOGO.map((row) => `    "${row}",`).join("\n")}
};

// Pitch, wave and volume of every note, as in dtr_synth_note_t
static const uint8_t prv_chime[PRV_CHIME_VOICES][PRV_CHIME_NOTES][3] = {
${chimeNotes()
    .map((notes) => `    {\n${voiceRows(notes)}\n    },`)
    .join("\n")}
};

// clang-format on

#endif // DTR_BOOT_DATA_H
`;

const WEB_FILE = path.join(__dirname, "..", "packages", "sdk", "templates", "dithr-web.js");
const WEB_PART = /( *\/\* boot data \*\/\n)[^]*?( *\/\* end of boot data \*\/\n)/;

/** The page's helper with its part of it as it should be, all else as it is */
function webSource(text) {
    if (!WEB_PART.test(text)) throw new Error(`${WEB_FILE} has no place for the boot data.`);
    const rows = (name, values) =>
        `    var ${name} = [\n${values.map((row) => `        "${row}",\n`).join("")}    ];\n`;
    const voices = chimeNotes().map((notes) => notes.map((note) => note.join(" ")).join(","));
    // As dtr_synth_samples_per_note has it
    const samples =
        `    var BOOT_NOTE_SAMPLES = ${SPEED * 344};\n` +
        `    var BOOT_FADE_IN = ${FADE_IN};\n    var BOOT_FADE_OUT = ${FADE_OUT};\n`;
    return text.replace(
        WEB_PART,
        (_, start, end) =>
            start + rows("BOOT_LOGO", LOGO) + rows("BOOT_CHIME", voices) + samples + end,
    );
}

module.exports = { FILE, SOURCE, WEB_FILE, webSource };

if (require.main === module) {
    fs.writeFileSync(FILE, SOURCE);
    fs.writeFileSync(WEB_FILE, webSource(fs.readFileSync(WEB_FILE, "utf8")));
}
