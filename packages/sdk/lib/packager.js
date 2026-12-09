"use strict";

const fs = require("node:fs");
const path = require("node:path");

/**
 * Pack files into the Emscripten preload data format.
 *
 * Emscripten's file_packager.py produces two files:
 *   - .data  — concatenated raw file contents
 *   - .js    — metadata (Remote package, file list with offsets/sizes)
 *
 * This module produces a compatible .data file and returns metadata
 * that the export command uses to patch the Emscripten glue JS.
 *
 * The .data file is simply all files concatenated. Metadata records
 * each file's virtual path, byte offset, and byte length.
 *
 * @param {string} dir        Directory the paths are relative to (e.g. the cart directory)
 * @param {string[]} relPaths POSIX-style paths of the files to pack, relative to dir
 * @param {string} mount      Virtual mount point (e.g. "/cart")
 * @param {Record<string, string | Buffer>} [contents]  Text to pack in place of a file's, by path
 * @returns {{ dataBuffer: Buffer, files: Array<{filename: string, start: number, end: number}> }}
 */
function packFiles(dir, relPaths, mount, contents = {}) {
    const files = [];
    const chunks = [];
    let offset = 0;

    // Sort for deterministic output
    for (const relPath of [...relPaths].sort()) {
        const data = Object.hasOwn(contents, relPath)
            ? Buffer.from(contents[relPath])
            : fs.readFileSync(path.join(dir, ...relPath.split("/")));
        files.push({
            filename: `${mount}/${relPath}`,
            start: offset,
            end: offset + data.length,
        });
        chunks.push(data);
        offset += data.length;
    }

    const dataBuffer = Buffer.concat(chunks);
    return { dataBuffer, files };
}

/**
 * Generate the Emscripten-compatible data package loader JS.
 *
 * This produces a self-contained script that:
 * 1. Fetches the .data file
 * 2. Registers each file into the Emscripten VFS at the correct path
 *
 * @param {string} dataFilename  Name of the .data file (e.g. "dithr.data")
 * @param {Array<{filename: string, start: number, end: number}>} files
 * @returns {string}  JavaScript source
 */
function generatePackageLoader(dataFilename, files) {
    // Build the directory creation list
    const dirs = new Set();
    for (const f of files) {
        const parts = f.filename.split("/");
        for (let i = 1; i < parts.length; i++) {
            const dir = parts.slice(0, i).join("/");
            if (dir) {
                dirs.add(dir);
            }
        }
    }

    const dirList = [...dirs].sort();
    const fileEntries = files.map(
        (f) => `{filename:"${f.filename}",start:${f.start},end:${f.end}}`,
    );

    return [
        "var Module = typeof Module != 'undefined' ? Module : {};",
        "",
        "(function() {",
        `  var PACKAGE_PATH = '';`,
        `  var PACKAGE_NAME = '${dataFilename}';`,
        `  var REMOTE_PACKAGE_BASE = '${dataFilename}';`,
        "",
        "  var PACKAGE_INFO = {",
        `    files: [${fileEntries.join(",")}]`,
        "  };",
        "",
        "  function assert(check, msg) {",
        "    if (!check) throw msg + new Error().stack;",
        "  }",
        "",
        "  function processPackageData(arrayBuffer) {",
        "    assert(arrayBuffer, 'Loading data file failed.');",
        "    assert(arrayBuffer.constructor.name === ArrayBuffer.name, 'bad input');",
        "    var byteArray = new Uint8Array(arrayBuffer);",
        "    var curr;",
        "",
        "    // Create directories",
        ...dirList.map(
            (d) =>
                `    Module.FS.createPath('${path.posix.dirname(d)}', '${path.posix.basename(d)}', true, true);`,
        ),
        "",
        "    // Create files",
        "    PACKAGE_INFO.files.forEach(function(fileInfo) {",
        "      var data = byteArray.subarray(fileInfo.start, fileInfo.end);",
        "      var dir = fileInfo.filename.substring(0, fileInfo.filename.lastIndexOf('/'));",
        "      Module.FS.createDataFile(dir, fileInfo.filename.split('/').pop(), data, true, true, true);",
        "    });",
        "  }",
        "",
        "  // Start the download now, but hold the runtime with a run dependency",
        "  // (added in preRun, once the runtime exists) until the files are in",
        "  // the virtual FS, so the cart never starts without them.",
        "  var url = PACKAGE_PATH + REMOTE_PACKAGE_BASE;",
        "  var fetched = null;",
        "  var fetchError = null;",
        "  var fetchedCallback = null;",
        "  function settle() {",
        "    if (fetchedCallback) { var cb = fetchedCallback; fetchedCallback = null; cb(); }",
        "  }",
        "  fetch(url).then(function(response) {",
        "    if (!response.ok) throw new Error('HTTP ' + response.status);",
        "    return response.arrayBuffer();",
        "  }).then(function(data) {",
        "    fetched = data;",
        "    settle();",
        "  }, function(err) {",
        "    fetchError = err;",
        "    settle();",
        "  });",
        "",
        "  function runWithFS() {",
        "    var dep = 'datafile_' + PACKAGE_NAME;",
        "    // Older @dithrkit/wasm builds do not export these: then load without",
        "    // holding startup, as before",
        "    var canWait = typeof Module['addRunDependency'] === 'function' &&",
        "      typeof Module['removeRunDependency'] === 'function';",
        "    if (canWait) Module['addRunDependency'](dep);",
        "    function fail(reason) {",
        "      console.error('Failed to load ' + url + ': ' + reason);",
        "      if (Module['setStatus']) Module['setStatus']('Failed to load game data');",
        "    }",
        "    function finish() {",
        "      if (fetchError) {",
        "        // Keep the dependency: starting without the cart would only fail later",
        "        fail(fetchError && fetchError.message ? fetchError.message : fetchError);",
        "        return;",
        "      }",
        "      try {",
        "        processPackageData(fetched);",
        "      } catch (err) {",
        "        // e.g. a proxy answered with an HTML page instead of the data",
        "        fail(err && err.message ? err.message : err);",
        "        return;",
        "      }",
        "      if (canWait) Module['removeRunDependency'](dep);",
        "    }",
        "    if (fetched || fetchError) finish();",
        "    else fetchedCallback = finish;",
        "  }",
        "",
        "  if (Module['calledRun']) {",
        "    runWithFS();",
        "  } else {",
        "    if (!Module['preRun']) Module['preRun'] = [];",
        "    else if (typeof Module['preRun'] === 'function') Module['preRun'] = [Module['preRun']];",
        "    Module['preRun'].push(runWithFS);",
        "  }",
        "})();",
        "",
    ].join("\n");
}

module.exports = { packFiles, generatePackageLoader };
