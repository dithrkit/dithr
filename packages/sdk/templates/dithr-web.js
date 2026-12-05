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
        var viewport = root.visualViewport || root;
        var availableWidth = viewport.width || root.innerWidth;
        var availableHeight =
            (viewport.height || root.innerHeight) - (toolbar ? toolbar.offsetHeight : 0);
        var scale = Math.min(availableWidth / logicalWidth, availableHeight / logicalHeight);
        if (isFullscreen()) {
            scale = Math.max(scale, 0.1);
        } else {
            var windowScale = Number(root.__dithrWindowScale);
            scale = Math.floor(scale);
            if (windowScale) scale = Math.min(scale, Math.floor(windowScale));
        }
        scale = Math.max(1, scale);

        canvas.style.setProperty("width", logicalWidth * scale + "px", "important");
        canvas.style.setProperty("height", logicalHeight * scale + "px", "important");
        canvas.style.setProperty("max-width", "none", "important");
        canvas.style.setProperty("max-height", "none", "important");
        if (toolbar) toolbar.style.setProperty("width", logicalWidth * scale + "px", "important");
        var size = logicalWidth * scale + "x" + logicalHeight * scale + (root.__dithrReady ? "r" : "");
        if (size !== fittedSize) {
            fittedSize = size;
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
        return scale;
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
