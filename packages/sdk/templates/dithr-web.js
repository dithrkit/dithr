"use strict";

(function (root) {
    if (root.DithrWeb) return;

    var fullscreenTarget = null;
    var controls = [];

    function container() {
        if (fullscreenTarget) return fullscreenTarget;
        fullscreenTarget =
            document.getElementById("dithr-container") || document.getElementById("canvas");
        return fullscreenTarget;
    }

    function isFullscreen() {
        return document.fullscreenElement !== null;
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
        var availableWidth = root.innerWidth;
        var availableHeight = root.innerHeight - (toolbar ? toolbar.offsetHeight : 0);
        var scale = Math.floor(
            Math.min(availableWidth / logicalWidth, availableHeight / logicalHeight),
        );
        if (!isFullscreen()) {
            var windowScale = Number(root.__dithrWindowScale);
            if (windowScale) scale = Math.min(scale, Math.floor(windowScale));
        }
        scale = Math.max(1, scale);

        canvas.style.width = logicalWidth * scale + "px";
        canvas.style.height = logicalHeight * scale + "px";
        canvas.style.maxWidth = "none";
        canvas.style.maxHeight = "none";
        if (toolbar) toolbar.style.width = logicalWidth * scale + "px";
        return scale;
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
        if (!target || !target.requestFullscreen) {
            return Promise.resolve(reportError("enter", new Error("Fullscreen is unavailable.")));
        }
        try {
            return Promise.resolve(target.requestFullscreen())
                .then(function () {
                    return true;
                })
                .catch(function (error) {
                    return reportError("enter", error);
                });
        } catch (error) {
            return Promise.resolve(reportError("enter", error));
        }
    }

    function exitFullscreen() {
        if (!isFullscreen()) return Promise.resolve(true);
        if (!document.exitFullscreen) {
            return Promise.resolve(
                reportError("exit", new Error("Fullscreen exit is unavailable.")),
            );
        }
        try {
            return Promise.resolve(document.exitFullscreen())
                .then(function () {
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
    }

    document.addEventListener("fullscreenchange", function () {
        var active = isFullscreen();
        updateControls();
        fitCanvas();
        root.dispatchEvent(
            new CustomEvent("dithr:fullscreenchange", {
                detail: { fullscreen: active },
            }),
        );
    });

    root.DithrWeb = {
        enterFullscreen: enterFullscreen,
        exitFullscreen: exitFullscreen,
        toggleFullscreen: toggleFullscreen,
        isFullscreen: isFullscreen,
        fitCanvas: fitCanvas,
    };

    root.addEventListener("resize", fitCanvas);
    root.addEventListener("orientationchange", fitCanvas);
    root.addEventListener("dithr:ready", fitCanvas);

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", wireControls);
    } else {
        wireControls();
    }
})(window);
