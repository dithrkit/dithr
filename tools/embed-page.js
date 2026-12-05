/**
 * @file  embed-page.js
 * @brief Serves /__embed, a preview page that hosts the running game in an iframe so the
 *        embedded behaviour used by portals (itch.io, Poki) can be checked locally: the
 *        canvas fills the frame and the toolbar is hidden.
 *
 * Shared by serve-wasm.js and watch-wasm.js. The game is loaded from the other loopback
 * hostname (localhost <-> 127.0.0.1) so the frame is cross-origin, like a portal embed.
 */

"use strict";

const EMBED_PATH = "/__embed";

const EMBED_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>dithr embed preview</title>
<style>
    html, body { margin: 0; height: 100%; background: #2b1b3d; color: #ddd; font: 13px monospace; }
    body { display: flex; flex-direction: column; }
    #bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; padding: 6px 10px;
           background: #1b1228; border-bottom: 1px solid #3d2a55; }
    #bar input[type=number] { width: 64px; }
    #bar a { color: #b58cff; }
    #info { margin-left: auto; color: #9d8cb8; }
    #stage { flex: 1; min-height: 0; overflow: auto; box-sizing: border-box; padding: 12px;
             display: flex; justify-content: center; align-items: flex-start; }
    #stage.fill { padding: 0; }
    #frame { border: 0; background: #111; outline: 1px dashed #b58cff; flex: none; }
    #stage.fill #frame { width: 100%; height: 100%; }
</style>
</head>
<body>
<div id="bar">
    <label>Frame size
        <select id="preset"></select>
    </label>
    <label>W <input id="w" type="number" min="1"></label>
    <label>H <input id="h" type="number" min="1"></label>
    <a href="/" target="_blank" rel="noopener">Open top-level page</a>
    <span id="info"></span>
</div>
<div id="stage"><iframe id="frame" allow="autoplay; fullscreen" allowfullscreen></iframe></div>
<script>
(function () {
    var PRESETS = [
        ["fill", "Fill window (itch.io fullscreen launch)"],
        ["640x360", "Poki 640 x 360"],
        ["836x470", "Poki 836 x 470"],
        ["1031x580", "Poki 1031 x 580"],
        ["960x540", "960 x 540"],
        ["800x600", "4:3 - 800 x 600"],
        ["400x700", "Portrait phone - 400 x 700"],
        ["custom", "Custom"]
    ];
    var stage = document.getElementById("stage");
    var frame = document.getElementById("frame");
    var preset = document.getElementById("preset");
    var wInput = document.getElementById("w");
    var hInput = document.getElementById("h");
    var info = document.getElementById("info");

    PRESETS.forEach(function (entry) {
        var option = document.createElement("option");
        option.value = entry[0];
        option.textContent = entry[1];
        preset.appendChild(option);
    });

    // Load the game from the other loopback hostname so the frame is cross-origin
    var host = location.hostname;
    var other = host === "localhost" ? "127.0.0.1" : host === "127.0.0.1" ? "localhost" : host;
    frame.src = location.protocol + "//" + other + (location.port ? ":" + location.port : "") + "/";

    function apply(size) {
        var match = /^(\\d+)x(\\d+)$/.exec(size);
        var known = PRESETS.some(function (entry) { return entry[0] === size; });
        stage.className = match ? "" : "fill";
        preset.value = match && !known ? "custom" : match ? size : "fill";
        if (match) {
            frame.style.width = match[1] + "px";
            frame.style.height = match[2] + "px";
            wInput.value = match[1];
            hInput.value = match[2];
        } else {
            frame.style.width = frame.style.height = "";
            wInput.value = hInput.value = "";
        }
        history.replaceState(null, "", "?size=" + (match ? size : "fill"));
    }

    preset.addEventListener("change", function () {
        if (preset.value === "custom") return apply((wInput.value || 800) + "x" + (hInput.value || 450));
        apply(preset.value);
    });
    [wInput, hInput].forEach(function (input) {
        input.addEventListener("change", function () {
            if (wInput.value > 0 && hInput.value > 0) apply(wInput.value + "x" + hInput.value);
        });
    });

    new ResizeObserver(function () {
        info.textContent = "iframe " + frame.clientWidth + " x " + frame.clientHeight +
            " - cross-origin: " + (other !== host ? "yes" : "no");
    }).observe(frame);

    apply(new URLSearchParams(location.search).get("size") || "fill");
})();
</script>
</body>
</html>
`;

/**
 * Respond to /__embed requests.
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 * @param {string} pathname  Decoded request path
 * @returns {boolean} true if the request was handled
 */
function handleEmbed(req, res, pathname) {
    if (pathname !== EMBED_PATH) return false;

    const body = Buffer.from(EMBED_HTML, "utf8");
    res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": body.length,
        "Cache-Control": "no-store",
    });
    res.end(req.method === "HEAD" ? undefined : body);
    return true;
}

module.exports = { EMBED_PATH, EMBED_HTML, handleEmbed };
