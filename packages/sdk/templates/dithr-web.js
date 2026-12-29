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

    var SCALE_MODES = ["integer", "letterbox", "stretch", "overscan", "expand"];
    var DEFAULT_WINDOW_SCALE = 3;
    /** How wide the toolbar is with everything it can hold in one row, in CSS pixels */
    var TOOLBAR_ROW = 430;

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

    // A phone or tablet, whose screen is small and dense enough that filling it matters more
    // than every game pixel being the same number of screen pixels
    function isTouchScreen() {
        return mediaMatches("(pointer: coarse)");
    }

    function mediaMatches(query) {
        return Boolean(root.matchMedia && root.matchMedia(query).matches);
    }

    /**
     * Whether the page is in a window of its own, from a home screen or as a program, where
     * the browser shows none of its controls. Asked as the page loads: a page that goes
     * fullscreen later also matches "display-mode: fullscreen".
     */
    var appWindow =
        !isEmbedded() &&
        (Boolean(root.navigator && root.navigator.standalone) ||
            mediaMatches("(display-mode: standalone)") ||
            (isTouchScreen() && mediaMatches("(display-mode: fullscreen)")));

    /**
     * Whether that window is the game's. One reached by a link from another page of the site,
     * such as its list of carts, keeps the toolbar, as nothing else there leads back.
     */
    var installed = (function () {
        var origin = root.location && root.location.origin;
        var linked = origin && (document.referrer || "").indexOf(origin + "/") === 0;
        return appWindow && !linked;
    })();

    function isInstalled() {
        return installed;
    }

    /** Whether the game has the whole screen, or all of its window: no toolbar, and no cap. */
    function fillsScreen() {
        return installed || isFullscreen();
    }

    /**
     * Size the canvas for a box using the cart's display.scaleMode.
     * Integer scales by whole steps of device pixels, so a game pixel is the same number of
     * screen pixels whatever the device pixel ratio, unless whole CSS pixels give a larger image,
     * as they can at a fractional ratio (non-integer below 1x so it still fits).
     * On a touch screen it fills the box like letterbox instead. Letterbox keeps the aspect ratio
     * at any size, and stretch / overscan fill the box (the runtime distorts or crops). Expand
     * fills the box too: the runtime grows the game's screen to its shape.
     * Sizes are in CSS pixels and may be fractional, so that whole device pixels stay whole.
     */
    function canvasSize(mode, logicalWidth, logicalHeight, boxWidth, boxHeight, pixelRatio, fill) {
        if (mode === "stretch" || mode === "overscan" || mode === "expand") {
            return { width: Math.floor(boxWidth), height: Math.floor(boxHeight) };
        }
        var ratio = pixelRatio > 0 ? pixelRatio : 1;
        var scale = Math.min(boxWidth / logicalWidth, boxHeight / logicalHeight);
        if (mode === "integer" && !fill) {
            // The epsilon keeps e.g. 180 * (540 / 180) from flooring to 2 on the limiting side.
            var steps = Math.floor(scale * ratio + 1e-6);
            var cssSteps = Math.floor(scale + 1e-6);
            if (cssSteps >= 1 && cssSteps * ratio > steps) {
                return { width: logicalWidth * cssSteps, height: logicalHeight * cssSteps };
            }
            if (steps >= 1) {
                return {
                    width: (logicalWidth * steps) / ratio,
                    height: (logicalHeight * steps) / ratio,
                };
            }
        }
        // The epsilon keeps e.g. 180 * (470 / 180) from flooring to 469 on the limiting side.
        return {
            width: Math.max(1, Math.floor(logicalWidth * scale + 1e-6)),
            height: Math.max(1, Math.floor(logicalHeight * scale + 1e-6)),
        };
    }

    /**
     * Size the canvas from a style sheet rather than its inline style. SDL writes the canvas's
     * inline size when it closes a window on a high-density screen, and then decides from the
     * canvas's size whether the page sizes it. Overruled, it sizes the canvas buffer from the
     * cart's window size instead, so the game is drawn at the wrong scale and shrunk to fit.
     */
    function useCanvasSizeRule() {
        if (document.getElementById("dithr-fit-style")) return;
        var style = document.createElement("style");
        style.id = "dithr-fit-style";
        style.textContent =
            "#canvas[data-dithr-fit] {" +
            " width: var(--dithr-canvas-width) !important;" +
            " height: var(--dithr-canvas-height) !important;" +
            " max-width: none !important;" +
            " max-height: none !important; }";
        (document.head || document.documentElement).appendChild(style);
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
            // Fullscreen gives the game the whole screen; the exit button replaces the toolbar
            if (!fillsScreen() && showToolbar(webConfig())) toolbar.style.removeProperty("display");
            else toolbar.style.setProperty("display", "none", "important");
        }
        var viewport = root.visualViewport || root;
        var pageWidth = viewport.width || root.innerWidth;
        var boxWidth = pageWidth;
        var boxHeight =
            (viewport.height || root.innerHeight) - (toolbar ? toolbar.offsetHeight : 0);

        // A top-level page caps the canvas at the cart's window size; an iframe, fullscreen or
        // an installed game uses all the space it is given.
        if (!fillsScreen() && !isEmbedded()) {
            var capWidth = Number(root.__dithrWindowWidth) || logicalWidth * DEFAULT_WINDOW_SCALE;
            var capHeight =
                Number(root.__dithrWindowHeight) || logicalHeight * DEFAULT_WINDOW_SCALE;
            // An expanding game turns to the page's shape, and its window size with it
            if (scaleMode() === "expand" && boxWidth < boxHeight !== capWidth < capHeight) {
                var turned = capWidth;
                capWidth = capHeight;
                capHeight = turned;
            }
            boxWidth = Math.min(boxWidth, capWidth);
            boxHeight = Math.min(boxHeight, capHeight);
        }

        var size = canvasSize(
            scaleMode(),
            logicalWidth,
            logicalHeight,
            Math.max(1, boxWidth),
            Math.max(1, boxHeight),
            root.devicePixelRatio || 1,
            isTouchScreen(),
        );

        useCanvasSizeRule();
        ["width", "height", "max-width", "max-height"].forEach(function (property) {
            canvas.style.removeProperty(property);
        });
        document.documentElement.style.setProperty("--dithr-canvas-width", size.width + "px");
        document.documentElement.style.setProperty("--dithr-canvas-height", size.height + "px");
        if (toolbar) {
            // As wide as the game, or as its buttons need where the page has the room: in a
            // second row they would take height from the game, and make it narrower still
            var barWidth = Math.max(size.width, Math.min(pageWidth, TOOLBAR_ROW));
            toolbar.style.setProperty("width", barWidth + "px", "important");
        }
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
        placeSound();
        return size.width / logicalWidth;
    }

    function fitSoon() {
        root.requestAnimationFrame(fitCanvas);
        root.setTimeout(fitCanvas, 50);
        root.setTimeout(fitCanvas, 250);
    }

    var EXIT_FADE_MS = 3000;
    var exitFadeTimer = 0;

    /**
     * The button that leaves fullscreen, which hides the toolbar. It sits faintly in the top
     * right corner, clear of a notch, inside the element that goes fullscreen so that it shows.
     * It fades out while the game is played, so it doesn't cover the game's own corner, and
     * comes back on a tap or a mouse move. Faded, it can't be pressed by accident.
     */
    function exitButton() {
        var existing = document.getElementById("dithr-exit-fullscreen");
        if (existing) return existing;
        var target = container();
        if (!target || !target.appendChild || !document.createElement) return null;
        var button = document.createElement("button");
        button.type = "button";
        button.id = "dithr-exit-fullscreen";
        button.hidden = true;
        button.title = "Exit fullscreen";
        button.setAttribute("aria-label", "Exit fullscreen");
        button.textContent = "\u2715";
        button.style.cssText =
            "position: fixed;" +
            " top: calc(env(safe-area-inset-top, 0px) + 8px);" +
            " right: calc(env(safe-area-inset-right, 0px) + 8px);" +
            " z-index: 2147483647;" +
            " width: 36px; height: 36px; padding: 0;" +
            " border: 1px solid rgba(255, 255, 255, 0.3); border-radius: 50%;" +
            " background: rgba(0, 0, 0, 0.45); color: #fff;" +
            " font: 16px/1 sans-serif; opacity: 0.45; cursor: pointer;" +
            " touch-action: manipulation; transition: opacity 0.3s;";
        button.addEventListener("click", function () {
            exitFullscreen();
        });
        target.appendChild(button);
        return button;
    }

    function setExitFaded(button, faded) {
        button.style.opacity = faded ? "0" : "0.45";
        button.style.pointerEvents = faded ? "none" : "auto";
        if (faded) button.setAttribute("data-faded", "");
        else button.removeAttribute("data-faded");
    }

    /** Show the exit button, then fade it after a while without input. */
    function revealExit() {
        var exit = document.getElementById("dithr-exit-fullscreen");
        if (!exit) return;
        if (exitFadeTimer) root.clearTimeout(exitFadeTimer);
        exitFadeTimer = 0;
        setExitFaded(exit, false);
        if (exit.hidden) return;
        exitFadeTimer = root.setTimeout(function () {
            exitFadeTimer = 0;
            setExitFaded(exit, true);
        }, EXIT_FADE_MS);
    }

    function updateControls() {
        var active = isFullscreen();
        var exit = exitButton();
        if (exit) {
            exit.hidden = !active;
            revealExit();
        }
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
        placeSound();
        fitSoon();
        root.dispatchEvent(
            new CustomEvent("dithr:fullscreenchange", {
                detail: { fullscreen: active, native: !immersiveFallback },
            }),
        );
    }

    /** Lay the page out as nothing but the game, or as it was. */
    function setImmersiveLayout(on) {
        var target = container();
        var change = on ? "add" : "remove";
        if (target) target.classList[change]("dithr-immersive");
        document.documentElement.classList[change]("dithr-immersive");
    }

    function enterImmersiveFallback() {
        immersiveFallback = true;
        setImmersiveLayout(true);
        emitFullscreenChange();
        fitSoon();
        return true;
    }

    function exitImmersiveFallback() {
        immersiveFallback = false;
        setImmersiveLayout(installed);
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

    // A computer's browser moves the page it installs to a window of its own, as it is
    function followWindow(event) {
        if (isFullscreen() || isEmbedded() || event.matches === appWindow) return;
        appWindow = event.matches;
        installed = appWindow;
        if (root.__dithrReady) setImmersiveLayout(installed);
        updateInstall();
    }

    // --- Sound: browsers play it only once the player has tapped or pressed a key ---

    /** How long a browser that needs no tap gets to begin, before the page says it is off */
    var SOUND_WAIT_MS = 400;
    var SPEAKER_OFF =
        '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"' +
        ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M11 6 7 9.5H4v5h3l4 3.5z" fill="currentColor"/>' +
        '<path d="M14.5 9.5a3.5 3.5 0 0 1 0 5M17 7a7 7 0 0 1 0 10"/><path d="M4 4l16 16"/></svg>';
    var soundWatched = null;

    /** What the player plays through, or null: before it starts, or for a game without sound */
    function audioContext() {
        var sdl = (root.Module || {}).SDL3;
        return (sdl && sdl.audioContext) || null;
    }

    /** Only from a tap or a key press, which is when a browser allows it */
    function resumeSound() {
        var context = audioContext();
        if (!context || context.state === "running" || context.state === "closed") return;
        // Refused for a key such as Escape, which doesn't count. The next one may
        Promise.resolve(context.resume()).catch(function () {});
    }

    /**
     * The sign that the sound is off, in the game's top right corner. A tap anywhere turns the
     * sound on and is the game's as well; one on the sign is not.
     */
    function soundButton() {
        var button = document.createElement("button");
        button.type = "button";
        button.id = "dithr-sound-off";
        button.hidden = true;
        button.title = "Sound is off: turn it on";
        button.setAttribute("aria-label", button.title);
        button.innerHTML = SPEAKER_OFF;
        button.style.cssText =
            "position: fixed; display: none; z-index: 2147483646; box-sizing: border-box;" +
            " width: 44px; height: 44px; padding: 9px; line-height: 0;" +
            " border: 1px solid rgba(255, 255, 255, 0.4); border-radius: 50%;" +
            " background: rgba(0, 0, 0, 0.6); color: #fff;" +
            " cursor: pointer; touch-action: manipulation;";
        return button;
    }

    /** Put the sign in the corner of the game, or of what the window shows of it. */
    function placeSound() {
        var button = document.getElementById("dithr-sound-off");
        var canvas = document.getElementById("canvas");
        if (!button || button.hidden || !canvas) return;
        // In fullscreen only what is in that element shows
        var full = document.fullscreenElement || document.webkitFullscreenElement;
        var home = full && full !== canvas ? full : document.body;
        if (button.parentNode !== home) home.appendChild(button);
        var game = canvas.getBoundingClientRect();
        var right = Math.min(game.right, document.documentElement.clientWidth);
        // Beside the button that leaves fullscreen, which has the corner there
        button.style.left = right - (isFullscreen() ? 2 : 1) * (44 + 8) + "px";
        button.style.top = Math.max(game.top, 0) + 8 + "px";
    }

    function updateSound() {
        var context = audioContext();
        var off = Boolean(context) && context.state !== "running" && context.state !== "closed";
        var button = document.getElementById("dithr-sound-off");
        if (!button) {
            if (!off) return;
            button = soundButton();
            document.body.appendChild(button);
        }
        button.hidden = !off;
        // A page's own style for its buttons may show a hidden one
        button.style.display = off ? "block" : "none";
        placeSound();
    }

    /** Say while the sound is off, also when a phone stopped it, such as for a call. */
    function watchSound() {
        var context = audioContext();
        if (!context || context === soundWatched) return;
        soundWatched = context;
        root.setTimeout(function () {
            context.addEventListener("statechange", updateSound);
            // Also on a page that sizes its canvas itself
            root.addEventListener("resize", placeSound);
            root.addEventListener("scroll", placeSound, true);
            updateSound();
        }, SOUND_WAIT_MS);
    }

    // --- Installing: a button for it, where the browser lets a page offer that ---

    var installPrompt = null;

    /** An iPhone or iPad, whose browsers install a page only from their own menu */
    function isAppleTouch() {
        var nav = root.navigator || {};
        // An iPad says it is a Mac, and no Mac has a touch screen
        return (
            /iPhone|iPad|iPod/.test(nav.userAgent || "") ||
            (nav.platform === "MacIntel" && nav.maxTouchPoints > 1)
        );
    }

    function canInstall() {
        if (appWindow || isEmbedded()) return false;
        if (installPrompt) return true;
        return isAppleTouch() && Boolean(document.querySelector('link[rel="manifest"]'));
    }

    function updateInstall() {
        var offered = canInstall();
        Array.prototype.forEach.call(
            document.querySelectorAll("[data-dithr-install]"),
            function (control) {
                control.hidden = !offered;
            },
        );
        fitSoon();
    }

    function installHintOpen() {
        var hint = document.getElementById("dithr-install-hint");
        return Boolean(hint) && hint.style.display !== "none";
    }

    function closeInstallHint() {
        document.getElementById("dithr-install-hint").style.display = "none";
    }

    /** How to install the game on an iPhone, where the player has to do it. */
    function showInstallHint() {
        var hint = document.getElementById("dithr-install-hint");
        if (!hint) {
            hint = document.createElement("div");
            hint.id = "dithr-install-hint";
            hint.setAttribute("role", "dialog");
            hint.setAttribute("aria-label", "Add to home screen");
            hint.style.cssText =
                "position: fixed; inset: 0; z-index: 2147483647;" +
                " display: flex; align-items: center; justify-content: center;" +
                " padding: 16px; background: rgba(0, 0, 0, 0.7);" +
                " color: #eee; font: 16px/1.5 sans-serif;";
            var box = document.createElement("div");
            box.style.cssText =
                "box-sizing: border-box; max-width: 340px; max-height: 100%; overflow: auto;" +
                " padding: 20px; border: 1px solid #444; border-radius: 10px;" +
                " background: #1c1c1c;";
            [
                "To play without the browser\u2019s bars, open the browser\u2019s Share menu " +
                    "(it may be under \u2022\u2022\u2022) and choose \u201cAdd to Home Screen\u201d.",
                "The game on the home screen has saves of its own. Those you make here stay here.",
            ].forEach(function (text) {
                var line = document.createElement("p");
                line.style.margin = "0 0 14px";
                line.textContent = text;
                box.appendChild(line);
            });
            var close = document.createElement("button");
            close.type = "button";
            close.textContent = "OK";
            close.style.cssText =
                "display: block; width: 100%; padding: 10px; border: 1px solid #555;" +
                " border-radius: 6px; background: #2c2c2c; color: #eee; font: inherit;";
            close.addEventListener("click", closeInstallHint);
            document.addEventListener("keydown", function (event) {
                if (event.key === "Escape" && installHintOpen()) closeInstallHint();
            });
            box.appendChild(close);
            hint.appendChild(box);
            document.body.appendChild(hint);
        }
        hint.style.display = "flex";
        hint.querySelector("button").focus();
    }

    function install() {
        if (!canInstall()) return;
        if (!installPrompt) {
            showInstallHint();
            return;
        }
        // The browser takes each of these events once, and sends another if it is turned down
        var prompt = installPrompt;
        installPrompt = null;
        updateInstall();
        prompt.prompt();
    }

    root.addEventListener("beforeinstallprompt", function (event) {
        // Offered by the page's own button rather than by a bar over the game, if it has one
        if (!document.querySelector("[data-dithr-install]")) return;
        event.preventDefault();
        installPrompt = event;
        updateInstall();
    });
    root.addEventListener("appinstalled", function () {
        installPrompt = null;
        updateInstall();
    });

    function wireControls() {
        Array.prototype.forEach.call(
            document.querySelectorAll("[data-dithr-install]"),
            function (control) {
                control.addEventListener("click", install);
            },
        );
        updateInstall();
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

    // --- Playing without a connection ---

    /** The addresses of the files the page is made of: what it needs to open again */
    function pageFiles() {
        var files = [];
        function add(selector, attribute) {
            Array.prototype.forEach.call(document.querySelectorAll(selector), function (element) {
                if (element[attribute]) files.push(element[attribute]);
            });
        }
        add("script[src]", "src");
        add("img[src]", "src");
        add('link[rel="stylesheet"], link[rel="manifest"], link[rel~="icon"]', "href");
        // The player's other file is beside its script
        files.slice().forEach(function (file) {
            var script = /\/dithr\.js(\?|$)/;
            if (script.test(file)) files.push(file.replace(script, "/dithr.wasm$1"));
        });
        carts().forEach(function (cart) {
            files.push(new URL(cart.url, document.baseURI).href);
        });
        // What the style sheets brought in, such as fonts
        if (root.performance && root.performance.getEntriesByType) {
            root.performance.getEntriesByType("resource").forEach(function (entry) {
                if (entry.initiatorType === "css") files.push(entry.name);
            });
        }
        return files;
    }

    /** Whether a service worker, in any state, is one that didn't come with dithr */
    function hasOtherWorker(registration) {
        return [registration.active, registration.waiting, registration.installing].some(
            function (worker) {
                return Boolean(worker) && !/\/dithr-sw\.js$/.test(worker.scriptURL);
            },
        );
    }

    function whenActive(registration) {
        if (registration.active) return Promise.resolve(registration.active);
        return new Promise(function (resolve) {
            var worker = registration.waiting || registration.installing;
            worker.addEventListener("statechange", function () {
                if (worker.state === "activated") resolve(worker);
            });
        });
    }

    /**
     * Have the page's service worker keep the game's files, so that it starts without a
     * connection the next time. Not in a frame, whose site is a portal's, nor on this
     * machine, where one address serves one project after another. A page with a service
     * worker of its own keeps that.
     */
    function keepForOffline() {
        var worker = (root.__dithrWebConfig || {}).offline;
        // A frame first: in some, asking for the workers is an error
        if (typeof worker !== "string" || worker === "" || isEmbedded()) return;
        if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(root.location.hostname)) return;
        var workers = root.navigator.serviceWorker;
        // Set by the worker in a page that it gave from what it keeps
        if (!workers || root.__dithrKept) return;
        workers
            .getRegistration()
            .then(function (found) {
                if (found && hasOtherWorker(found)) return null;
                return workers.register(new URL(worker, document.baseURI).href).then(whenActive);
            })
            .then(function (active) {
                if (active) active.postMessage({ dithrKeep: pageFiles() });
            })
            .catch(function (error) {
                console.warn("The game can't be kept for playing offline:", error);
            });
    }

    // --- Boot screen: dithr's logo and chime, which a game opens with while it loads ---
    //
    // On a page whose canvas has data-dithr-boot. It is the picture of src/boot.c, drawn
    // here because the player is itself part of what loads. It takes the time it takes: a
    // game that is ready sooner waits for it, and for one that is not, dots go on.

    // Written by tools/build-boot.js: the logo, and the chime's voices, each note as its
    // pitch, wave and volume
    /* boot data */
    var BOOT_LOGO = [
        "........####..####....####....####....................",
        "........####..####....####....####....................",
        "........####..........####....####....................",
        "........####..........####....####....................",
        "..##########..####..########..##########....####..####",
        "..##########..####..########..##########....####..####",
        "############..####..########..############..##########",
        "############..####..########..############..##########",
        "####....####..####....####....####....####..######....",
        "##.#....##.#...###.....###.....###.....###..##.###....",
        "####....####..####....####....####....####..####......",
        ".#.#.....#.#...#.#.....#.#.....#.#.....#.#...#.#......",
        "####....####..####....####....####....####..####......",
        ".#.#.....#.#...#.#.....#.#.....#.#.....#.#...#.#......",
        "#.#.#.#.#.#...#.#.....#.#.#...#.#.....#.#...#.#.......",
        ".#.#.#.#.#.#...#.#.....#.#.#...#.#.....#.#...#.#......",
        "..#.#.#.#.#...#.#.......#.#...#.#.....#.#...#.#.......",
        ".....#...#.......#.......#.......#.......#...#........",
    ];
    var BOOT_CHIME = [
        "77 0 4,77 0 2,77 0 1,0 0 0,84 0 4,84 0 2,84 0 1,0 0 0,81 0 4,81 0 2,81 0 1,0 0 0,88 0 4,88 0 2,88 0 1,0 0 0,65 0 4,69 0 4,72 0 5,77 0 5,81 0 5,84 0 5,84 0 5,84 0 4,84 0 4,84 0 4,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3,84 0 3",
        "0 0 0,0 0 0,72 0 3,72 0 2,72 0 1,0 0 0,79 0 3,79 0 2,79 0 1,0 0 0,77 0 3,77 0 2,77 0 1,0 0 0,84 0 3,84 0 2,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,69 0 4,69 0 4,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3,69 0 3",
        "41 7 2,41 7 2,41 7 2,41 7 2,41 7 3,41 7 3,41 7 3,41 7 3,38 7 3,38 7 3,38 7 3,38 7 3,36 7 4,36 7 4,36 7 4,36 7 4,41 7 5,41 7 5,41 7 5,41 7 5,41 7 5,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4,41 7 4",
        "0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,49 6 1,49 6 1,49 6 1,49 6 1,49 6 1,0 0 0,89 0 2,0 0 0,84 0 2,0 0 0,89 0 2,0 0 0,84 0 2,0 0 0,89 0 2,0 0 0,84 0 2,0 0 0,89 0 2,0 0 0,84 0 2,0 0 0,89 0 2,0 0 0,84 0 2,0 0 0,89 0 2,0 0 0,84 0 2,0 0 0,89 0 2,0 0 0,84 0 2,0 0 0,89 0 2,0 0 0,84 0 2,0 0 0,89 0 2,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0,0 0 0",
    ];
    var BOOT_NOTE_SAMPLES = 2752;
    var BOOT_FADE_IN = 2;
    var BOOT_FADE_OUT = 28;
    /* end of boot data */

    /** When the shooting star starts to write the logo, and when the screen gives way */
    var BOOT_LOGO_S = 0.998;
    var BOOT_SHOW_S = 3.2;
    /** How long it takes to: it is gone as the chime ends. Skipped, it is quick */
    var BOOT_LEAVE_S = 0.8;
    var BOOT_SKIP_S = 0.32;
    /** When the dots come, as the chime ends: most games are there long before */
    var BOOT_DOTS_S = 4;
    var BOOT_GAIN = 0.7;
    /** The latest the chime may join in, where a browser takes its time to let it */
    var BOOT_CHIME_LATE_S = 0.6;

    // As pixels in memory: alpha, blue, green, red
    var BACK = 0xff1d1514;
    var NIGHT = 0xff532b1d;
    var FAINT = 0xff784a3a;
    var STAR = 0xffe0b49f;
    var CREAM = 0xffe3eff4;
    var PEACH = 0xffa5d6ff;
    var WHITE = 0xffffffff;
    /** The colors of dithr's cartridges */
    var DOTS = [0xff735dff, 0xff47b3ff, 0xff8dd35f, 0xffffa84a];

    var DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

    function dither(x, y) {
        return DITHER[(y & 3) * 4 + (x & 3)] / 16;
    }

    /** A number from 0 to 1 that is always the same for the same two */
    function scatter(one, two) {
        var hash = (Math.imul(one, 374761393) + Math.imul(two, 668265263)) >>> 0;
        hash = Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 0;
        hash = (hash ^ (hash >>> 16)) >>> 0;
        return (hash >>> 8) / 16777216;
    }

    /**
     * The size of the picture for a window in physical pixels: 120 of its pixels tall, or
     * 137 wide in an upright one, by a whole number
     */
    function bootFit(outWidth, outHeight) {
        var width = Math.max(outWidth, 1);
        var height = Math.max(outHeight, 1);
        var scale = Math.max(Math.min(Math.round(height / 120), Math.round(width / 137)), 1);
        scale = Math.max(scale, Math.ceil(Math.max(width, height) / 1024));
        return {
            scale: scale,
            width: Math.ceil(width / scale),
            height: Math.ceil(height / scale),
        };
    }

    /**
     * Draw the boot screen at a time.
     *
     * @param {Uint32Array} pixels
     * @param {number} time  Seconds since it began
     * @param {number} dots  Seconds since the dots came, or less than 0 for none
     * @param {number} gone  The share of its pixels that has given way
     */
    function drawBoot(pixels, width, height, time, dots, gone) {
        var logoWidth = BOOT_LOGO[0].length;
        var logoHeight = BOOT_LOGO.length;
        var left = Math.trunc((width - logoWidth) / 2);
        var top = Math.trunc((height - logoHeight) / 2);
        var x;
        var y;
        var i;

        function plot(px, py, color) {
            if (px >= 0 && py >= 0 && px < width && py < height) pixels[py * width + px] = color;
        }

        // The sky, which rises as the first stars come out, and the stars that are out
        var risen = Math.min(time / 0.6, 1);
        for (y = 0; y < height; y++) {
            var blue = (y / height - 0.55) * 1.5 * risen;
            for (x = 0; x < width; x++) {
                pixels[y * width + x] = blue > dither(x, y) ? NIGHT : BACK;
            }
        }
        var count = Math.floor((width * height) / 260);
        for (i = 0; i < count; i++) {
            var age = time - (i / count) * BOOT_LOGO_S;
            var glow = Math.sin(time * 3 + i * 2.4);
            x = Math.floor(scatter(i, 3) * width);
            y = Math.floor(scatter(i, 11) * height);
            // The sky is clear where the logo and the dots go
            var kept =
                x > left - 4 &&
                x < left + logoWidth + 4 &&
                y > top - 4 &&
                y < top + logoHeight + 14;
            if (age < 0 || kept) continue;
            var color = STAR;
            if (age < 0.12) color = WHITE;
            else if (glow > 0.3) color = CREAM;
            else if (glow <= -0.6) color = FAINT;
            plot(x, y, color);
            if (i % 6 === 0 && (age < 0.16 || glow > 0.75)) {
                plot(x - 1, y, STAR);
                plot(x + 1, y, STAR);
                plot(x, y - 1, STAR);
                plot(x, y + 1, STAR);
            }
        }
        if (time >= BOOT_LOGO_S) drawStar(time - BOOT_LOGO_S);

        // Four dots come on from left to right, and go the same way
        for (i = 0; i < DOTS.length && dots >= 0; i++) {
            var on = (dots % 1.6) - i * 0.15;
            if (on < 0 || on >= 0.8) continue;
            for (y = 0; y < 3; y++) {
                for (x = 0; x < 3; x++) {
                    plot(
                        left + Math.floor(logoWidth / 2) - 13 + i * 8 + x,
                        top + logoHeight + 6 + y,
                        on < 0.08 ? WHITE : DOTS[i],
                    );
                }
            }
        }

        if (gone <= 0) return;
        for (y = 0; y < height; y++) {
            for (x = 0; x < width; x++) if (dither(x, y) < gone) pixels[y * width + x] = 0;
        }

        /** The shooting star, its dust, and as much of the logo as it has written */
        function drawStar(since) {
            var from = left - 14;
            var way = logoWidth + 30;
            var front = from + (since / 0.42) * way;

            function flight(at) {
                var along = at - left;
                return top + 12 - along * 0.18 - Math.sin((along / logoWidth) * Math.PI) * 5;
            }

            for (y = 0; y < logoHeight; y++) {
                for (x = 0; x < logoWidth; x++) {
                    var behind = front - (left + x) - dither(x, y) * 5;
                    if (BOOT_LOGO[y][x] !== "#" || behind <= 0) continue;
                    var ink = behind < 24 + dither(x, y) * 9 ? PEACH : CREAM;
                    plot(left + x, top + y, behind < 7 ? WHITE : ink);
                }
            }
            for (i = 0; i < 26; i++) {
                x = Math.round(front - i);
                y = Math.round(flight(x));
                if (x < -1 || x > width || dither(x, y) <= i / 26 - 0.1) continue;
                plot(x, y, i < 5 ? WHITE : PEACH);
                if (i < 5) plot(x, y + 1, WHITE);
            }
            for (i = 0; i < 34; i++) {
                var start = left - 6 + scatter(i, 5) * (logoWidth + 14);
                var fallen = since - ((start - from) / way) * 0.42;
                if (fallen < 0 || fallen > 0.55 || (fallen >= 0.3 && dither(i, 3) <= 0.5)) {
                    continue;
                }
                plot(
                    Math.round(start - fallen * 6),
                    Math.round(flight(start) + fallen * fallen * 50 + scatter(i, 9) * 3),
                    i % 2 ? PEACH : STAR,
                );
            }
        }
    }

    /** The chime as the player plays it (dtr_boot_chime), at 44100 samples a second. */
    function bootChime() {
        var perNote = BOOT_NOTE_SAMPLES;
        var voices = BOOT_CHIME.map(function (voice) {
            return voice.split(",").map(function (note) {
                return note.split(" ").map(Number);
            });
        });
        var mix = new Float32Array(perNote * voices[0].length);
        voices.forEach(function (notes) {
            var volume = 0;
            var noise = 0x12345678;
            var phase = 0;
            notes.forEach(function (note, at) {
                var step = (440 * Math.pow(2, (note[0] - 58) / 12)) / 44100;
                if (note[2] === 0) {
                    phase = 0;
                    return;
                }
                for (var i = 0; i < perNote; i++) {
                    volume += (note[2] / 7 - volume) * 0.005;
                    phase = (phase + step) % 1;
                    // The triangle; the phaser adds a second one at twice the pitch; or noise
                    var wave = (1 - Math.abs(4 * phase - 2)) / 2;
                    if (note[1] === 7) wave = (2 - Math.abs(8 * phase - 4) + 2 * wave) / 6;
                    if (note[1] === 6) {
                        noise ^= noise << 13;
                        noise ^= noise >>> 17;
                        noise ^= noise << 5;
                        wave = noise / 4294967294;
                    }
                    mix[at * perNote + i] += wave * volume;
                }
            });
        });
        for (var i = 0; i < mix.length; i++) {
            var level =
                Math.min(i / (BOOT_FADE_IN * perNote), 1) *
                Math.min((mix.length - 1 - i) / (BOOT_FADE_OUT * perNote), 1);
            // Squared, a fade sounds even
            mix[i] = Math.max(-1, Math.min(1, mix[i] * level * level));
        }
        return mix;
    }

    /**
     * The chime, where the browser lets a page play before it is touched. Made in the click that
     * chose the cart, if one did, which is when some browsers allow it.
     *
     * @returns {{ begin: (now: number) => void, hush: () => void }}  Play it with a picture that
     *   begins now, and fade it out
     */
    function makeChime() {
        var Context = root.AudioContext || root.webkitAudioContext;
        var context = null;
        try {
            if (Context) context = new Context();
        } catch (error) {
            // A device with no sound
        }
        if (!context) return { begin: function () {}, hush: function () {} };
        var gain = context.createGain();
        var began = -1;
        var started = false;
        var done = false;

        function close() {
            if (done) return;
            done = true;
            Promise.resolve(context.close()).catch(function () {});
        }
        function start() {
            if (done || started || began < 0 || context.state !== "running") return;
            started = true;
            var samples = bootChime();
            var buffer = context.createBuffer(1, samples.length, 44100);
            buffer.getChannelData(0).set(samples);
            var source = context.createBufferSource();
            source.buffer = buffer;
            gain.gain.value = BOOT_GAIN;
            source.connect(gain);
            gain.connect(context.destination);
            source.onended = close;
            // In time with the picture, also when it joins in late
            source.start(0, Math.max(root.performance.now() - began, 0) / 1000);
        }
        context.addEventListener("statechange", start);
        if (context.state !== "running") {
            Promise.resolve(context.resume()).catch(function () {});
        }
        return {
            begin: function (now) {
                began = now;
                start();
                root.setTimeout(function () {
                    if (!started) close();
                }, BOOT_CHIME_LATE_S * 1000);
            },
            hush: function () {
                if (!started) return close();
                if (done) return;
                gain.gain.setValueAtTime(BOOT_GAIN, context.currentTime);
                gain.gain.linearRampToValueAtTime(0, context.currentTime + 0.3);
                root.setTimeout(close, 350);
            },
        };
    }

    /** Whether a key is a press for the boot screen: one that types, or moves in a game */
    function skipsBoot(event) {
        return (
            !event.repeat &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey &&
            /^(.|Enter|Escape|Backspace|Arrow\w+)$/u.test(event.key || "")
        );
    }

    function padPressed() {
        var nav = root.navigator;
        var pads = [];
        try {
            pads = (nav.getGamepads && nav.getGamepads()) || [];
        } catch (error) {
            // A page inside another that may not have them
        }
        return Array.prototype.some.call(pads, function (pad) {
            return (
                pad &&
                pad.buttons.some(function (button) {
                    return button.pressed;
                })
            );
        });
    }

    /**
     * Show the boot screen over the page, for a cart of its list or the one built into the
     * player. The game waits for it (window.__dithrHold), and is let go as it starts to give
     * way. Either can go without: `bootScreen: false` in the cart's entry or in the page's
     * config. `"silent"` in the entry leaves out the chime.
     */
    function showBoot(cart) {
        var game = document.getElementById("canvas");
        var choice = (cart || {}).bootScreen;
        if (!game || !game.hasAttribute("data-dithr-boot") || choice === false) return;
        // The player can fail before the page has asked for a cart
        if (failed) return;
        if ((root.__dithrWebConfig || {}).bootScreen === false) return;

        var screen = document.createElement("canvas");
        var context = screen.getContext("2d");
        if (!context) return;
        screen.id = "dithr-boot";
        screen.setAttribute("aria-hidden", "true");
        screen.style.cssText =
            "position: fixed; z-index: 2147483647; touch-action: none;" +
            " image-rendering: crisp-edges; image-rendering: pixelated;";
        var image = null;
        var began = -1;
        var skippedAt = -1;
        var dotsAt = -1;
        var leftAt = -1;
        var ready = false;
        var over = false;
        var chime = choice === "silent" ? null : makeChime();
        /** The fingers and mouse buttons that went down on it and are held */
        var held = [];
        var padHeld = true;
        var heldKey = null;

        function layOut() {
            var ratio = root.devicePixelRatio || 1;
            var fit = bootFit(
                Math.ceil(root.innerWidth * ratio),
                Math.ceil(root.innerHeight * ratio),
            );
            if (!image || screen.width !== fit.width || screen.height !== fit.height) {
                screen.width = fit.width;
                screen.height = fit.height;
                image = context.createImageData(fit.width, fit.height);
            }
            var width = (fit.width * fit.scale) / ratio;
            var height = (fit.height * fit.scale) / ratio;
            screen.style.width = width + "px";
            screen.style.height = height + "px";
            screen.style.left = (root.innerWidth - width) / 2 + "px";
            screen.style.top = (root.innerHeight - height) / 2 + "px";
        }

        function skip() {
            if (skippedAt >= 0 || leftAt >= 0) return;
            skippedAt = root.performance.now();
            if (chime) chime.hush();
        }

        function onPress(event) {
            // The game gets neither the press nor the mouse events a browser makes of a tap
            event.preventDefault();
            if (event.type !== "pointerdown") return;
            // Which would have given a page in a frame the keyboard
            root.focus();
            held.push(event.pointerId);
            try {
                screen.setPointerCapture(event.pointerId);
            } catch (error) {
                // It is up again already
            }
            skip();
        }

        function onLift(event) {
            held = held.filter(function (id) {
                return id !== event.pointerId;
            });
            if (over && held.length === 0) screen.remove();
        }

        function onKey(event) {
            if (over && heldKey === null) return;
            if (event.type === "keyup") {
                if (event.code === heldKey) heldKey = null;
                return;
            }
            if (event.repeat ? event.code === heldKey : !over && leftAt < 0 && skipsBoot(event)) {
                heldKey = event.code;
                event.preventDefault();
                event.stopImmediatePropagation();
                skip();
            }
        }

        function end() {
            over = true;
            root.removeEventListener("dithr:ready", onReady);
            root.removeEventListener("dithr:error", stop);
            screen.style.pointerEvents = "none";
            context.clearRect(0, 0, screen.width, screen.height);
            // To the game a finger that is still down would be a new one once this is gone
            if (held.length === 0) screen.remove();
        }

        /** An error, which the page or the game says, shows at once */
        function stop() {
            root.__dithrHold = false;
            if (chime) chime.hush();
            end();
        }

        function letGo() {
            var mod = root.Module || {};
            root.__dithrHold = false;
            if (typeof mod._dtr_web_go === "function") mod._dtr_web_go();
        }

        function onReady() {
            ready = true;
            // The player did not wait: the game stopped on an error
            if (!root.__dithrHold) stop();
        }

        function frame(now) {
            if (over) return;
            if (began < 0) {
                began = now;
                if (chime && skippedAt < 0) chime.begin(now);
            }
            var pressed = padPressed();
            if (pressed && !padHeld) skip();
            padHeld = pressed;

            var time = (now - began) / 1000;
            // A skip goes straight to the finished logo
            if (skippedAt >= 0) time = BOOT_SHOW_S + Math.max(now - skippedAt, 0) / 1000;
            if (leftAt < 0 && ready && time >= BOOT_SHOW_S) {
                leftAt = now;
                // What is pressed from now on is the game's
                screen.style.pointerEvents = "none";
                letGo();
            }
            var taking = skippedAt < 0 ? BOOT_LEAVE_S : BOOT_SKIP_S;
            var gone = leftAt < 0 ? 0 : (now - leftAt) / 1000 / taking;
            if (gone >= 1) return end();
            if (dotsAt < 0 && !ready && (skippedAt >= 0 || time >= BOOT_DOTS_S)) dotsAt = now;
            layOut();
            drawBoot(
                new Uint32Array(image.data.buffer),
                screen.width,
                screen.height,
                time,
                dotsAt < 0 ? -1 : (now - dotsAt) / 1000,
                gone,
            );
            context.putImageData(image, 0, 0);
            root.requestAnimationFrame(frame);
        }

        root.__dithrHold = true;
        root.addEventListener("dithr:ready", onReady);
        root.addEventListener("dithr:error", stop);
        ["pointerdown", "mousedown", "touchstart", "contextmenu"].forEach(function (type) {
            screen.addEventListener(type, onPress, { passive: false });
        });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (type) {
            screen.addEventListener(type, onLift);
        });
        root.addEventListener("keydown", onKey, true);
        root.addEventListener("keyup", onKey, true);
        layOut();
        // In fullscreen only what is in that element shows
        var full = document.fullscreenElement || document.webkitFullscreenElement;
        (full && full !== game ? full : document.body).appendChild(screen);
        root.requestAnimationFrame(frame);
    }

    // --- Carts: the page lists the carts it plays, and never takes another ---

    // Resolves with the Emscripten module once its runtime has started. This
    // script runs before dithr.js, so the hook is in place in time.
    var runtimeReady = new Promise(function (resolve) {
        var mod = (root.Module = root.Module || {});
        var previous = mod.onRuntimeInitialized;
        mod.onRuntimeInitialized = function () {
            if (typeof previous === "function") previous.apply(this, arguments);
            resolve(mod);
        };

        // The player's own file has its version in its address, as the page's scripts have
        var locate = mod.locateFile;
        mod.locateFile = function (name, folder) {
            // A page of its own may say where the file is, but not which version it has
            var address =
                typeof locate === "function" ? locate.apply(this, arguments) : folder + name;
            var version = (root.__dithrWebConfig || {}).version;
            return version && /(^|\/)dithr\.wasm$/.test(address)
                ? address + "?v=" + version
                : address;
        };

        // It can't be fetched, or doesn't work in this browser
        var aborted = mod.onAbort;
        mod.onAbort = function (what) {
            if (typeof aborted === "function") aborted.apply(this, arguments);
            if (!root.__dithrReady) fail("The player can't start: " + what);
        };
    });
    root.addEventListener(
        "error",
        function (event) {
            if (event.target && /\/dithr\.js(\?|$)/.test(event.target.src || "")) {
                fail("The player can't start: dithr.js can't be loaded");
            }
        },
        true,
    );
    var opened = false;

    /** The carts the page lists, from the config the exporter wrote into it */
    function carts() {
        var list = (root.__dithrWebConfig || {}).carts;
        if (!Array.isArray(list)) return [];
        return list.filter(function (cart) {
            return cart && typeof cart.url === "string" && cart.url !== "";
        });
    }

    function emit(name, detail) {
        root.dispatchEvent(new CustomEvent(name, { detail: detail }));
    }

    /** Whether the page has said that its game won't start */
    var failed = false;

    /** Say on the page that the game won't start, and why */
    function fail(message) {
        console.error(message);
        // The first reason is the one to see
        if (failed) return;
        failed = true;
        if (root.Module && typeof root.Module.setStatus === "function") {
            root.Module.setStatus(message);
        }
        emit("dithr:error", { message: message });
    }

    /**
     * Where a cart is written in the player's file system. The path is made
     * from the cart's address, and the player keys the cart's saves by it,
     * so two carts on one page never share saves.
     */
    function cartPath(url) {
        var name = encodeURIComponent(url);
        if (!/\.dithr$/i.test(name)) name += ".dithr";
        return "/carts/" + name;
    }

    function fetchCart(url) {
        return fetch(url).then(function (response) {
            if (!response.ok) throw new Error("the server answered " + response.status);
            var total = Number(response.headers.get("Content-Length")) || 0;
            if (!response.body || !response.body.getReader || total <= 0) {
                return response.arrayBuffer();
            }
            var reader = response.body.getReader();
            var chunks = [];
            var loaded = 0;
            function pump() {
                return reader.read().then(function (part) {
                    if (part.done) {
                        var bytes = new Uint8Array(loaded);
                        var offset = 0;
                        chunks.forEach(function (chunk) {
                            bytes.set(chunk, offset);
                            offset += chunk.length;
                        });
                        return bytes.buffer;
                    }
                    chunks.push(part.value);
                    loaded += part.value.length;
                    emit("dithr:progress", { loaded: Math.min(loaded, total), total: total });
                    return pump();
                });
            }
            return pump();
        });
    }

    /**
     * Resolve on the first click or key press, for a page of an author's that starts its
     * game on one. One that is for installing the game doesn't start it.
     */
    function whenStarted() {
        return new Promise(function (resolve) {
            function start(event) {
                var target = event.target;
                if (installHintOpen()) return;
                if (target && target.closest && target.closest("[data-dithr-install]")) return;
                document.removeEventListener("click", start, true);
                document.removeEventListener("keydown", start, true);
                root.__dithrWaitingForStart = false;
                resolve();
            }
            document.addEventListener("click", start, true);
            document.addEventListener("keydown", start, true);
            root.__dithrWaitingForStart = true;
            emit("dithr:waiting", {});
        });
    }

    /**
     * Fetch one of the carts the page lists and start it. A page runs one
     * cart: to run another, reload the page.
     *
     * @param {{ url: string }} cart  An entry of the page's cart list
     * @param {{ waitForStart?: boolean }} [options]  Once fetched, wait for
     *   a click or key press before starting (a click that chose the cart
     *   already counts)
     * @returns {Promise<void>}
     */
    function openCart(cart, options) {
        var waitForStart = Boolean(options && options.waitForStart);
        if (carts().indexOf(cart) < 0) {
            return Promise.reject(new Error("The page only plays the carts it lists."));
        }
        if (opened) return Promise.reject(new Error("A cart is already open."));
        opened = true;
        if (!waitForStart) showBoot(cart);
        var url = new URL(cart.url, document.baseURI).href;
        var path = cartPath(url);
        return Promise.all([fetchCart(url), runtimeReady])
            .then(function (results) {
                var mod = results[1];
                if (!mod.FS.analyzePath("/carts").exists) mod.FS.mkdir("/carts");
                mod.FS.writeFile(path, new Uint8Array(results[0]));
                if (!waitForStart) return mod;
                return whenStarted().then(function () {
                    showBoot(cart);
                    return mod;
                });
            })
            .then(function (mod) {
                if (mod.ccall("dtr_web_open", "number", ["string"], [path]) !== 1) {
                    throw new Error("the player refused it");
                }
            })
            .catch(function (error) {
                fail("Cannot load " + cart.url + ": " + error.message);
                throw error;
            });
    }

    /** Show the page's buttons that lead back to the list of carts, and wire them. */
    function wireBack(goBack) {
        Array.prototype.forEach.call(
            document.querySelectorAll("[data-dithr-back]"),
            function (back) {
                back.hidden = false;
                back.addEventListener("click", goBack);
            },
        );
    }

    /**
     * The cartridge selector: each listed cart's cover and title, to choose from. A cart
     * with a page of its own is a link to it. For any other, the click that chooses it
     * starts it here, and going back reloads the page, so nothing of one cart is left in
     * memory for the next.
     */
    function showSelector(list) {
        var box = document.getElementById("dithr-selector");
        if (!box) {
            box = document.createElement("div");
            box.id = "dithr-selector";
            document.body.appendChild(box);
        }
        var grid = box.querySelector("[data-dithr-carts]") || box;
        grid.textContent = "";
        list.forEach(function (cart) {
            var hasPage = typeof cart.page === "string" && cart.page !== "";
            var button = document.createElement(hasPage ? "a" : "button");
            if (hasPage) button.href = cart.page;
            else button.type = "button";
            button.className = "dithr-cart";
            if (typeof cart.cover === "string" && cart.cover) {
                var cover = document.createElement("img");
                cover.className = "dithr-cart-cover";
                cover.src = cart.cover;
                // The title is right below it
                cover.alt = "";
                button.appendChild(cover);
            }
            var title = document.createElement("span");
            title.className = "dithr-cart-title";
            title.textContent =
                typeof cart.title === "string" && cart.title ? cart.title : cart.url;
            button.appendChild(title);
            if (typeof cart.description === "string" && cart.description) {
                var description = document.createElement("span");
                description.className = "dithr-cart-description";
                description.textContent = cart.description;
                button.appendChild(description);
            }
            if (!hasPage) {
                button.addEventListener("click", function () {
                    box.hidden = true;
                    emit("dithr:chosen", { cart: cart });
                    openCart(cart).catch(function () {});
                });
            }
            grid.appendChild(button);
        });
        box.hidden = false;
        wireBack(function () {
            root.location.reload();
        });
        emit("dithr:selector", { carts: list });
        var first = grid.querySelector(".dithr-cart");
        if (first) first.focus();
    }

    function startListedCart() {
        var list = carts();
        // A cart's own page on a site of several says where their list is
        var back = (root.__dithrWebConfig || {}).back;
        if (typeof back === "string" && back !== "") {
            wireBack(function () {
                root.location.assign(back);
            });
        }
        if (list.length === 1 && !list[0].page) {
            openCart(list[0]).catch(function () {});
        } else if (list.length > 0) {
            showSelector(list);
        } else {
            // A cart built into the player starts without the page
            showBoot(null);
        }
    }

    document.addEventListener("fullscreenchange", emitFullscreenChange);
    document.addEventListener("webkitfullscreenchange", emitFullscreenChange);

    root.DithrWeb = {
        enterFullscreen: enterFullscreen,
        exitFullscreen: exitFullscreen,
        toggleFullscreen: toggleFullscreen,
        isFullscreen: isFullscreen,
        isInstalled: isInstalled,
        fitCanvas: fitCanvas,
        carts: carts,
        openCart: openCart,
    };

    // Which of these a browser counts differs: for a finger, it is the end of a tap
    ["pointerdown", "pointerup", "touchend", "click", "keydown"].forEach(function (type) {
        root.addEventListener(type, resumeSound, true);
    });
    document.addEventListener("pointerdown", revealExit, true);
    document.addEventListener(
        "pointermove",
        function (event) {
            // While a game has the mouse locked there is no pointer to press the button with
            if (event.pointerType === "mouse" && !document.pointerLockElement) revealExit();
        },
        true,
    );
    var ownWindow = root.matchMedia && root.matchMedia("(display-mode: standalone)");
    if (ownWindow && ownWindow.addEventListener) {
        ownWindow.addEventListener("change", followWindow);
    }
    root.addEventListener("resize", fitCanvas);
    root.addEventListener("orientationchange", fitSoon);
    root.addEventListener("dithr:ready", function () {
        // Not before: the layout is over the page's splash, which says how loading goes
        if (installed) setImmersiveLayout(true);
        fitSoon();
        watchSound();
        keepForOffline();
    });
    root.addEventListener("load", fitSoon);
    if (root.visualViewport) root.visualViewport.addEventListener("resize", fitSoon);

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", wireControls);
        document.addEventListener("DOMContentLoaded", startListedCart);
    } else {
        wireControls();
        startListedCart();
    }
})(window);
