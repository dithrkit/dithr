"use strict";

(function (root) {
    if (root.DithrWeb) return;

    var fullscreenTarget = null;
    var controls = [];
    var immersiveFallback = false;
    var fitObserver = null;
    var fittedSize = "";

    function container() {
        if (fullscreenTarget) return fullscreenTarget;
        fullscreenTarget =
            document.getElementById("dithr-container") || document.getElementById("canvas");
        return fullscreenTarget;
    }

    function isFullscreen() {
        return Boolean(
            document.fullscreenElement || document.webkitFullscreenElement || immersiveFallback,
        );
    }

    var SCALE_MODES = ["integer", "letterbox", "stretch", "overscan"];
    var DEFAULT_WINDOW_SCALE = 3;

    function webConfig() {
        var config = root.__dithrWebConfig || {};
        var toolbar = config.toolbar;
        if (toolbar !== true && toolbar !== false) toolbar = "auto";
        return { toolbar: toolbar };
    }

    // Portals such as itch.io and Poki host games in an iframe sized to the space they allot.
    function isEmbedded() {
        try {
            return root.self !== root.top;
        } catch (error) {
            return true;
        }
    }

    function showToolbar(settings) {
        if (settings.toolbar === "auto") return !isEmbedded();
        return settings.toolbar;
    }

    function scaleMode() {
        var mode = root.__dithrScaleMode;
        return SCALE_MODES.indexOf(mode) >= 0 ? mode : "integer";
    }

    /**
     * Size the canvas for a box using the cart's display.scaleMode.
     * Integer scales by whole steps (non-integer below 1x so it still fits), letterbox keeps the
     * aspect ratio at any size, and stretch / overscan fill the box (the runtime distorts or crops).
     */
    function canvasSize(mode, logicalWidth, logicalHeight, boxWidth, boxHeight) {
        if (mode === "stretch" || mode === "overscan") {
            return { width: Math.floor(boxWidth), height: Math.floor(boxHeight) };
        }
        var scale = Math.min(boxWidth / logicalWidth, boxHeight / logicalHeight);
        if (mode === "integer" && scale >= 1) scale = Math.floor(scale);
        // The epsilon keeps e.g. 180 * (470 / 180) from flooring to 469 on the limiting side.
        return {
            width: Math.max(1, Math.floor(logicalWidth * scale + 1e-6)),
            height: Math.max(1, Math.floor(logicalHeight * scale + 1e-6)),
        };
    }

    function fitCanvas() {
        var canvas = document.getElementById("canvas");
        if (!canvas || !canvas.hasAttribute("data-dithr-fit")) return 1;

        var logicalWidth = Number(root.__dithrFramebufferWidth);
        var logicalHeight = Number(root.__dithrFramebufferHeight);
        if (!logicalWidth || !logicalHeight) {
            logicalWidth = canvas.width;
            logicalHeight = canvas.height;
        }
        if (!logicalWidth || !logicalHeight) return 1;

        var toolbar = document.getElementById("dithr-toolbar");
        if (toolbar) {
            if (showToolbar(webConfig())) toolbar.style.removeProperty("display");
            else toolbar.style.setProperty("display", "none", "important");
        }
        var viewport = root.visualViewport || root;
        var boxWidth = viewport.width || root.innerWidth;
        var boxHeight =
            (viewport.height || root.innerHeight) - (toolbar ? toolbar.offsetHeight : 0);

        // A top-level page caps the canvas at the cart's window size; an iframe or fullscreen
        // uses all the space it is given.
        if (!isFullscreen() && !isEmbedded()) {
            var capWidth = Number(root.__dithrWindowWidth) || logicalWidth * DEFAULT_WINDOW_SCALE;
            var capHeight =
                Number(root.__dithrWindowHeight) || logicalHeight * DEFAULT_WINDOW_SCALE;
            boxWidth = Math.min(boxWidth, capWidth);
            boxHeight = Math.min(boxHeight, capHeight);
        }

        var size = canvasSize(
            scaleMode(),
            logicalWidth,
            logicalHeight,
            Math.max(1, boxWidth),
            Math.max(1, boxHeight),
        );

        canvas.style.setProperty("width", size.width + "px", "important");
        canvas.style.setProperty("height", size.height + "px", "important");
        canvas.style.setProperty("max-width", "none", "important");
        canvas.style.setProperty("max-height", "none", "important");
        if (toolbar) toolbar.style.setProperty("width", size.width + "px", "important");
        var sizeKey = size.width + "x" + size.height + (root.__dithrReady ? "r" : "");
        if (sizeKey !== fittedSize) {
            fittedSize = sizeKey;
            // The runtime only re-syncs its canvas buffer on resize events; without this
            // the buffer keeps its pre-fit size until the user resizes the window.
            if (root.__dithrReady) {
                root.requestAnimationFrame(function () {
                    root.dispatchEvent(new Event("resize"));
                });
            }
        }
        var pageWidth = viewport.width || root.innerWidth;
        var pageHeight = viewport.height || root.innerHeight;
        document.documentElement.style.setProperty("--dithr-viewport-width", pageWidth + "px");
        document.documentElement.style.setProperty("--dithr-viewport-height", pageHeight + "px");
        document.documentElement.style.setProperty(
            "--dithr-viewport-left",
            (viewport.offsetLeft || 0) + "px",
        );
        document.documentElement.style.setProperty(
            "--dithr-viewport-top",
            (viewport.offsetTop || 0) + "px",
        );
        return size.width / logicalWidth;
    }

    function fitSoon() {
        root.requestAnimationFrame(fitCanvas);
        root.setTimeout(fitCanvas, 50);
        root.setTimeout(fitCanvas, 250);
    }

    function updateControls() {
        var active = isFullscreen();
        controls.forEach(function (control) {
            control.setAttribute("aria-pressed", active ? "true" : "false");
            var label = control.querySelector("[data-dithr-fullscreen-label]");
            if (label) {
                label.textContent = active
                    ? control.getAttribute("data-exit-label") || "Exit fullscreen"
                    : control.getAttribute("data-enter-label") || "Fullscreen";
            }
        });
    }

    function emitFullscreenChange() {
        var active = isFullscreen();
        updateControls();
        fitSoon();
        root.dispatchEvent(
            new CustomEvent("dithr:fullscreenchange", {
                detail: { fullscreen: active, native: !immersiveFallback },
            }),
        );
    }

    function enterImmersiveFallback() {
        var target = container();
        immersiveFallback = true;
        if (target) target.classList.add("dithr-immersive");
        document.documentElement.classList.add("dithr-immersive");
        emitFullscreenChange();
        fitSoon();
        return true;
    }

    function exitImmersiveFallback() {
        var target = container();
        immersiveFallback = false;
        if (target) target.classList.remove("dithr-immersive");
        document.documentElement.classList.remove("dithr-immersive");
        emitFullscreenChange();
        fitSoon();
        return true;
    }

    function reportError(action, error) {
        console.error("DithrWeb could not " + action + " fullscreen:", error);
        root.dispatchEvent(
            new CustomEvent("dithr:fullscreenerror", {
                detail: { action: action, error: error },
            }),
        );
        return false;
    }

    function enterFullscreen() {
        var target = container();
        var request = target && (target.requestFullscreen || target.webkitRequestFullscreen);
        if (!target || !request) {
            return Promise.resolve(enterImmersiveFallback());
        }
        try {
            return Promise.resolve(request.call(target))
                .then(function () {
                    fitSoon();
                    return true;
                })
                .catch(function (error) {
                    console.warn(
                        "DithrWeb native fullscreen unavailable; using immersive mode:",
                        error,
                    );
                    return enterImmersiveFallback();
                });
        } catch (error) {
            console.warn("DithrWeb native fullscreen unavailable; using immersive mode:", error);
            return Promise.resolve(enterImmersiveFallback());
        }
    }

    function exitFullscreen() {
        if (!isFullscreen()) return Promise.resolve(true);
        if (immersiveFallback) return Promise.resolve(exitImmersiveFallback());
        var exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (!exit) {
            return Promise.resolve(exitImmersiveFallback());
        }
        try {
            return Promise.resolve(exit.call(document))
                .then(function () {
                    fitSoon();
                    return true;
                })
                .catch(function (error) {
                    return reportError("exit", error);
                });
        } catch (error) {
            return Promise.resolve(reportError("exit", error));
        }
    }

    function toggleFullscreen() {
        return isFullscreen() ? exitFullscreen() : enterFullscreen();
    }

    function wireControls() {
        controls = Array.from(document.querySelectorAll("[data-dithr-fullscreen]"));
        controls.forEach(function (control) {
            control.addEventListener("click", function () {
                toggleFullscreen();
            });
        });
        updateControls();
        if (root.ResizeObserver && !fitObserver) {
            var canvas = document.getElementById("canvas");
            var toolbar = document.getElementById("dithr-toolbar");
            fitObserver = new root.ResizeObserver(fitSoon);
            if (canvas) fitObserver.observe(canvas);
            if (toolbar) fitObserver.observe(toolbar);
        }
        fitSoon();
    }

    document.addEventListener("fullscreenchange", emitFullscreenChange);
    document.addEventListener("webkitfullscreenchange", emitFullscreenChange);

    root.DithrWeb = {
        enterFullscreen: enterFullscreen,
        exitFullscreen: exitFullscreen,
        toggleFullscreen: toggleFullscreen,
        isFullscreen: isFullscreen,
        fitCanvas: fitCanvas,
    };

    root.addEventListener("resize", fitCanvas);
    root.addEventListener("orientationchange", fitSoon);
    root.addEventListener("dithr:ready", fitSoon);
    root.addEventListener("load", fitSoon);
    if (root.visualViewport) root.visualViewport.addEventListener("resize", fitSoon);

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", wireControls);
    } else {
        wireControls();
    }
})(window);
