/**
 * \file            main.c
 * \brief           DTR Console entry point — SDL_MAIN_USE_CALLBACKS model
 */

#define SDL_MAIN_USE_CALLBACKS 1

#include "audio.h"
#include "cart.h"
#include "cart_fs.h"
#include "console.h"
#include "host.h"
#include "runtime.h"

#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <signal.h>
#ifdef _WIN32
#include <io.h>
#else
#include <unistd.h>
#endif

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#include <emscripten/console.h>
#endif

// ------------------------------------------------------------------
// App state
// ------------------------------------------------------------------

typedef struct app_state {
    dtr_host_t           *host;
    const char           *cart_path;
    char                 *owned_cart_path; // set when cart_path was built here
    int32_t               max_frames;      // 0 = unlimited
    dtr_console_options_t console_options;
#ifdef __EMSCRIPTEN__
    bool    idbfs_ready; // true once IDBFS initial sync completes
    int32_t page_fb_w;   // the screen size the page was last told
    int32_t page_fb_h;
    bool    go; // the page's boot screen gives way: let the cart go on (dtr_web_go)
#endif
} app_state_t;

#ifdef __EMSCRIPTEN__
// Global pointer so the IDBFS callback can set the ready flag
static app_state_t *s_wasm_app;

// The cart the page chose with dtr_web_open, kept until the host is created
static char s_web_cart[1024];

/**
 * \brief           Open the cart the page wrote into the file system
 *
 * The web player's page fetches a cart file it lists, writes it into the
 * file system, and calls this. It may be called before the runtime has
 * started the player; the cart opens once the saved-files store is ready.
 * Only the first call counts: one page runs one cart.
 *
 * \return          1 if the cart will open, 0 if one was already chosen or
 *                  the path is empty or too long
 */
EMSCRIPTEN_KEEPALIVE int dtr_web_open(const char *path)
{
    if (s_web_cart[0] != '\0') {
        SDL_Log("A cart is already open: reload the page to open another");
        return 0;
    }
    if (path == NULL || path[0] == '\0' || SDL_strlen(path) >= sizeof(s_web_cart)) {
        SDL_Log("Cannot open a cart: its path is empty or too long");
        return 0;
    }
    SDL_strlcpy(s_web_cart, path, sizeof(s_web_cart));
    return 1;
}

// Called from JS when FS.syncfs(true) finishes
EMSCRIPTEN_KEEPALIVE void dtr_idbfs_ready(void)
{
    if (s_wasm_app != NULL) {
        s_wasm_app->idbfs_ready = true;
    }
}

/**
 * \brief           Let the cart go on that the page has had wait
 *
 * A page that sets window.__dithrHold before the cart opens shows something of its own over
 * it: dithr's boot screen, in the default shell. The cart then goes on from the next frame,
 * after what was pressed until now, which it does not see.
 */
EMSCRIPTEN_KEEPALIVE void dtr_web_go(void)
{
    if (s_wasm_app != NULL) {
        s_wasm_app->go = true;
    }
}

// Called from JS live-reload client to trigger a JS-only hot reload
EMSCRIPTEN_KEEPALIVE void dtr_wasm_reload(void)
{
    if (s_wasm_app != NULL && s_wasm_app->host != NULL) {
        dtr_host_main(s_wasm_app->host)->reload = true;
    }
}

// Called from JS live-reload client to reload cart assets without rebuild
EMSCRIPTEN_KEEPALIVE void dtr_wasm_reload_assets(void)
{
    if (s_wasm_app != NULL && s_wasm_app->host != NULL) {
        dtr_host_main(s_wasm_app->host)->reload_assets = true;
    }
}
#endif

// ------------------------------------------------------------------
// CLI options
// ------------------------------------------------------------------

#ifndef DTR_WASM_CART_PATH

typedef struct cli_opts {
    const char *cart_path;
    bool        cart_given;    // a cart path was passed on the command line
    int32_t     window_width;  // 0 = use cart default
    int32_t     window_height; // 0 = use cart default
    int32_t     frames;        // 0 = unlimited, >0 = exit after N frames
    bool        fullscreen;
    bool        mute;
    bool        headless;
    const char *editor_dir; // dev runtime: run the editor bundle here on the cart
} cli_opts_t;

static void prv_print_usage(void)
{
    SDL_Log("Usage: dithr [options] [cart.json | game.dithr]\n"
            "\n"
            "Options:\n"
            "  --help        Show this help and exit\n"
            "  --version     Show version and exit\n"
            "  --fullscreen  Start in fullscreen mode\n"
            "  --window WxH  Initial window size, e.g. 1280x720\n"
            "  --mute        Start with audio muted\n"
            "  --headless    Use dummy video/audio drivers (no window)\n"
            "  --frames N    Exit after N frames (requires --headless)\n"
#if DEV_BUILD
            "  --editor DIR  Run the editor bundle in DIR on the cart, reading\n"
            "                console messages from dithrkit on standard input\n"
#endif
    );
}

/**
 * \brief           Parse a "WxH" window size such as "1280x720".
 * \return          true if both dimensions are within 1..CONSOLE_MAX_WINDOW_SIZE.
 */
static bool prv_parse_window_size(const char *text, int32_t *width, int32_t *height)
{
    const char *sep;
    int         wid;
    int         hgt;

    sep = SDL_strchr(text, 'x');
    if (sep == NULL) {
        sep = SDL_strchr(text, 'X');
    }
    if (sep == NULL || sep == text || sep[1] == '\0') {
        return false;
    }

    wid = SDL_atoi(text);
    hgt = SDL_atoi(sep + 1);
    if (wid < 1 || hgt < 1 || wid > CONSOLE_MAX_WINDOW_SIZE || hgt > CONSOLE_MAX_WINDOW_SIZE) {
        return false;
    }

    *width  = (int32_t)wid;
    *height = (int32_t)hgt;
    return true;
}

/**
 * \brief           Parse CLI arguments into opts.
 * \return          true to continue, false to exit (--help / --version).
 */
static bool prv_parse_cli(int argc, char **argv, cli_opts_t *opts)
{
    opts->cart_path     = "cart.json";
    opts->cart_given    = false;
    opts->window_width  = 0;
    opts->window_height = 0;
    opts->frames        = 0;
    opts->fullscreen    = false;
    opts->mute          = false;
    opts->headless      = false;
    opts->editor_dir    = NULL;

    for (int i = 1; i < argc; ++i) {
        if (SDL_strcmp(argv[i], "--help") == 0 || SDL_strcmp(argv[i], "-h") == 0) {
            prv_print_usage();
            return false;
        }
        if (SDL_strcmp(argv[i], "--version") == 0 || SDL_strcmp(argv[i], "-v") == 0) {
            SDL_Log("dithr %s", CONSOLE_VERSION);
            return false;
        }
        if (SDL_strcmp(argv[i], "--fullscreen") == 0 || SDL_strcmp(argv[i], "-f") == 0) {
            opts->fullscreen = true;
            continue;
        }
        if (SDL_strcmp(argv[i], "--mute") == 0 || SDL_strcmp(argv[i], "-m") == 0) {
            opts->mute = true;
            continue;
        }
        if (SDL_strcmp(argv[i], "--headless") == 0) {
            opts->headless = true;
            continue;
        }
        if (SDL_strcmp(argv[i], "--frames") == 0 && i + 1 < argc) {
            int val = SDL_atoi(argv[++i]);
            if (val >= 1) {
                opts->frames = val;
            } else {
                SDL_Log("Warning: --frames value must be >= 1, ignoring");
            }
            continue;
        }
#if DEV_BUILD
        if (SDL_strcmp(argv[i], "--editor") == 0 && i + 1 < argc) {
            opts->editor_dir = argv[++i];
            continue;
        }
#endif
        if (SDL_strcmp(argv[i], "--window") == 0 && i + 1 < argc) {
            const char *size_arg = argv[++i];

            if (!prv_parse_window_size(size_arg, &opts->window_width, &opts->window_height)) {
                SDL_Log("Warning: --window expects WxH with each side 1-%d, ignoring '%s'",
                        CONSOLE_MAX_WINDOW_SIZE,
                        size_arg);
            }
            continue;
        }
        // Positional: cart path (first non-flag argument)
        if (argv[i][0] != '-') {
            opts->cart_path  = argv[i];
            opts->cart_given = true;
            continue;
        }
        SDL_Log("Warning: unknown option '%s'", argv[i]);
    }
    return true;
}

/**
 * \brief           Find the cart of a desktop export when none was given.
 *
 * `dithrkit export --desktop` puts the cart file next to the executable. Use
 * it when no cart was passed, ahead of `./cart.json`, so the exported game
 * starts when double-clicked and always runs its own cart.
 * \return          Path to free with SDL_free, or NULL to keep the default.
 */
static char *prv_find_bundled_cart(void)
{
    return dtr_cart_fs_find_cart_file(SDL_GetBasePath());
}
#endif // DTR_WASM_CART_PATH

#if DEV_BUILD
/**
 * \brief           Whether standard input is a terminal rather than a pipe or file
 */
static bool prv_stdin_is_terminal(void)
{
#ifdef _WIN32
    return _isatty(0) != 0;
#else
    return isatty(STDIN_FILENO) != 0;
#endif
}
#endif

// ------------------------------------------------------------------
// SDL_AppInit
// ------------------------------------------------------------------

#ifdef __EMSCRIPTEN__
/**
 * \brief           Route SDL log messages to the correct browser console level.
 *
 * Without this, Emscripten sends all SDL_Log output through stderr which the
 * browser renders as console.warn/error.  This callback maps SDL log
 * priorities to console.log, console.warn, and console.error instead.
 */
// LCOV_EXCL_START
static void prv_emscripten_log_output(void           *userdata,
                                      int             category,
                                      SDL_LogPriority priority,
                                      const char     *message)
{
    (void)userdata;
    (void)category;

    switch (priority) {
        case SDL_LOG_PRIORITY_VERBOSE:
        case SDL_LOG_PRIORITY_DEBUG:
        case SDL_LOG_PRIORITY_INFO:
            emscripten_console_log(message);
            break;
        case SDL_LOG_PRIORITY_WARN:
            emscripten_console_warn(message);
            break;
        default: // ERROR, CRITICAL
            emscripten_console_error(message);
            break;
    }
}
// LCOV_EXCL_STOP
#endif

// LCOV_EXCL_START
SDL_AppResult SDL_AppInit(void **appstate, int argc, char **argv)
{
    app_state_t *app;
#ifndef DTR_WASM_CART_PATH
    cli_opts_t opts;
#endif

    SDL_SetLogPriorities(SDL_LOG_PRIORITY_INFO);
    SDL_SetAppMetadata("dithr", CONSOLE_VERSION, "com.dithrkit.dithr");

#ifdef __EMSCRIPTEN__
    SDL_SetLogOutputFunction(prv_emscripten_log_output, NULL);
#endif

    app = SDL_calloc(1, sizeof(app_state_t));
    if (app == NULL) {
        return SDL_APP_FAILURE;
    }

#ifdef DTR_WASM_CART_PATH
    (void)argc;
    (void)argv;
    // A build with a cart preloaded runs it; otherwise the page opens one
    app->cart_path = NULL;
    if (SDL_GetPathInfo(DTR_WASM_CART_PATH, NULL)) {
        app->cart_path = DTR_WASM_CART_PATH;
    }
#else
    if (!prv_parse_cli(argc, argv, &opts)) {
        SDL_free(app);
        return SDL_APP_SUCCESS;
    }
    app->cart_path = opts.cart_path;
    if (!opts.cart_given) {
        app->owned_cart_path = prv_find_bundled_cart();
        if (app->owned_cart_path != NULL) {
            app->cart_path = app->owned_cart_path;
        }
    }
    app->max_frames                          = opts.frames;
    app->console_options.mute                = opts.mute;
    app->console_options.editor_dir          = opts.editor_dir;
    app->console_options.window_width        = opts.window_width;
    app->console_options.window_height       = opts.window_height;
    app->console_options.fullscreen          = opts.fullscreen;
    app->console_options.fullscreen_override = opts.fullscreen;
    // Nobody sees it without a window, and it would keep --frames from its first frame
    app->console_options.boot_screen = !opts.headless && opts.frames == 0;

    // Headless mode: use dummy drivers so no window or audio device is opened
    if (opts.headless) {
        SDL_SetHint(SDL_HINT_VIDEO_DRIVER, "dummy");
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
    }
#endif
    if (app->cart_path != NULL) {
        SDL_Log("dithr %s — loading %s", CONSOLE_VERSION, app->cart_path);
    } else {
        SDL_Log("dithr %s — waiting for the page to open a cart", CONSOLE_VERSION);
    }

#ifdef __EMSCRIPTEN__
    /*
     * Mount IDBFS so SDL_GetPrefPath writes persist to IndexedDB.
     * syncfs(true) is async — console creation is deferred to SDL_AppIterate
     * so the virtual FS is populated before persist_load runs.
     */
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wvariadic-macro-arguments-omitted"
    EM_ASM(FS.mkdir('/libsdl'); FS.mount(IDBFS, {}, '/libsdl'); var complete = false;
           function                                                 finish(err) {
               if (complete)
                   return;
               complete = true;
               if (err) {
                   // Run without persistence: a later syncfs(false) would reconcile this
                   // session's empty files over the stored saves
                   Module.dtrNoPersist = true;
                   console.warn('IDBFS initial sync failed, saves will not persist:', err);
               }
               Module._dtr_idbfs_ready();
           } FS.syncfs(true, finish);
           setTimeout(
               function() {
                   if (!complete) {
                       console.error('IDBFS initial sync timed out');
                       finish(new Error('IDBFS initial sync timed out'));
                   }
               },
               15000););
#pragma clang diagnostic pop

    app->idbfs_ready = false;
    s_wasm_app       = app;
    *appstate        = app;
    return SDL_APP_CONTINUE;
#endif

    app->host = dtr_host_create(app->cart_path, &app->console_options);
    if (app->host == NULL) {
        SDL_Log("Failed to create console");
        SDL_free(app->owned_cart_path);
        SDL_free(app);
        return SDL_APP_FAILURE;
    }
#if DEV_BUILD
    /*
     * dithrkit dev sends build and type-check results for the console panel
     * through a pipe. A terminal is left alone: reading it from the
     * background would stop the process (SIGTTIN).
     */
    if (app->console_options.editor_dir != NULL && !prv_stdin_is_terminal()) {
        if (dtr_host_listen(app->host, stdin)) {
            // What is at the other end reads the editor's requests on standard output
            dtr_host_ask_on(app->host, stdout);
#ifdef SIGPIPE
            /*
             * When it is gone, a request is written to a pipe nobody reads. That
             * must fail, which the editor says, and not end the editor.
             */
            (void)signal(SIGPIPE, SIG_IGN);
#endif
        } else {
            SDL_Log("Warning: cannot read messages on standard input");
        }
    }
#endif

    *appstate = app;
    return SDL_APP_CONTINUE;
}
// LCOV_EXCL_STOP

// ------------------------------------------------------------------
// SDL_AppEvent
// ------------------------------------------------------------------

// LCOV_EXCL_START
SDL_AppResult SDL_AppEvent(void *appstate, SDL_Event *event)
{
    app_state_t *app = (app_state_t *)appstate;

    // No state yet: see SDL_AppIterate
    if (app == NULL || app->host == NULL) {
        return SDL_APP_CONTINUE;
    }

    dtr_host_event(app->host, event);

    if (dtr_host_main(app->host) == NULL || !dtr_host_main(app->host)->running) {
        return SDL_APP_SUCCESS;
    }

    return SDL_APP_CONTINUE;
}
// LCOV_EXCL_STOP

// ------------------------------------------------------------------
// SDL_AppIterate
// ------------------------------------------------------------------

#ifdef __EMSCRIPTEN__
/**
 * \brief           Tell the page the size of the game's screen, if it is a new one
 *
 * With display.scaleMode "expand" the screen grows and shrinks with the canvas.
 */
// LCOV_EXCL_START
static void prv_tell_page_size(app_state_t *app)
{
    const dtr_console_t *con;

    con = dtr_host_main(app->host);
    if (con == NULL || (con->fb_width == app->page_fb_w && con->fb_height == app->page_fb_h)) {
        return;
    }
    app->page_fb_w = con->fb_width;
    app->page_fb_h = con->fb_height;
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wvariadic-macro-arguments-omitted"
#pragma clang diagnostic ignored "-Wdollar-in-identifier-extension"
    EM_ASM(
        {
            window.__dithrFramebufferWidth  = $0;
            window.__dithrFramebufferHeight = $1;
        },
        con->fb_width,
        con->fb_height);
#pragma clang diagnostic pop
}

/** Tell the page that the cart is one this player can't run. The log has the reason */
static void prv_tell_page_refused(void)
{
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wvariadic-macro-arguments-omitted"
#pragma clang diagnostic ignored "-Wdollar-in-identifier-extension"
    EM_ASM({
        var message = "This game can't be played here: the browser's console says why";
        if (Module["setStatus"]) {
            Module["setStatus"](message);
        }
        var detail = ({message : message});
        window.dispatchEvent(new CustomEvent("dithr:error", ({detail : detail})));
    });
#pragma clang diagnostic pop
}
// LCOV_EXCL_STOP
#endif

// LCOV_EXCL_START
SDL_AppResult SDL_AppIterate(void *appstate)
{
    app_state_t *app = (app_state_t *)appstate;

    /*
     * While macOS animates a window's size, SDL runs the event and frame callbacks from
     * inside the call that changed it. The editor's window is shown maximized when it was
     * left so, which is in SDL_AppInit: there is no state to run a frame with yet.
     */
    if (app == NULL) {
        return SDL_APP_CONTINUE;
    }

#ifdef __EMSCRIPTEN__
    // Deferred console creation: wait for IDBFS sync to finish
    if (app->host == NULL) {
        if (!app->idbfs_ready) {
            return SDL_APP_CONTINUE; // still waiting
        }
        if (app->cart_path == NULL) {
            if (s_web_cart[0] == '\0') {
                return SDL_APP_CONTINUE; // waiting for dtr_web_open
            }
            app->cart_path = s_web_cart;
            SDL_Log("dithr %s — loading %s", CONSOLE_VERSION, app->cart_path);
        }
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wvariadic-macro-arguments-omitted"
        app->console_options.hold = EM_ASM_INT({ return window.__dithrHold ? 1 : 0; }) != 0;
#pragma clang diagnostic pop
        app->host = dtr_host_create(app->cart_path, &app->console_options);
        if (app->host == NULL) {
            SDL_Log("Failed to create console");
            prv_tell_page_refused();
            return SDL_APP_FAILURE;
        }
        prv_tell_page_size(app);
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wvariadic-macro-arguments-omitted"
#pragma clang diagnostic ignored "-Wdollar-in-identifier-extension"
        EM_ASM(
            {
                window.__dithrReady        = true;
                window.__dithrAudioReady   = $0 == 1;
                window.__dithrWindowWidth  = $1;
                window.__dithrWindowHeight = $2;
                window.__dithrScaleMode =
                    "integer letterbox stretch overscan expand".split(" ")[$3] || "integer";
                // Not when the cart has stopped on an error, which is to be seen
                window.__dithrHold = $4 == 1;
                window.dispatchEvent(new CustomEvent("dithr:ready"));
            },
            dtr_host_main(app->host)->audio != NULL,
            dtr_host_main(app->host)->cart->display.window_width,
            dtr_host_main(app->host)->cart->display.window_height,
            dtr_host_main(app->host)->cart->display.scale_mode,
            app->host->boot_hold);
#pragma clang diagnostic pop
    }
    if (app->go) {
        app->go = false;
        dtr_host_go(app->host);
    }
#endif

    // Runs a frame, presents it, and handles reload and restart requests
    if (!dtr_host_iterate(app->host)) {
        // No main program left means sys.restart() could not recreate it
        return dtr_host_main(app->host) != NULL ? SDL_APP_SUCCESS : SDL_APP_FAILURE;
    }

#ifdef __EMSCRIPTEN__
    prv_tell_page_size(app);
#endif

    // --frames N: a cart that has stopped on an error fails the run now, since an error
    // screen draws no frames to count
    if (app->max_frames > 0 && dtr_host_main(app->host)->runtime != NULL &&
        dtr_host_main(app->host)->runtime->error_active) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "The cart stopped on an error: %s",
                     dtr_host_main(app->host)->runtime->error_msg);
        return SDL_APP_FAILURE;
    }

    // --frames N: exit after N frames (headless smoke testing)
    if (app->max_frames > 0 && dtr_host_main(app->host)->frame_count >= (uint64_t)app->max_frames) {
        SDL_Log("Reached frame limit (%d), exiting", app->max_frames);
        return SDL_APP_SUCCESS;
    }

    return SDL_APP_CONTINUE;
}
// LCOV_EXCL_STOP

// ------------------------------------------------------------------
// SDL_AppQuit
// ------------------------------------------------------------------

// LCOV_EXCL_START
void SDL_AppQuit(void *appstate, SDL_AppResult result)
{
    app_state_t *app = (app_state_t *)appstate;

    (void)result;

    if (app != NULL) {
        dtr_host_destroy(app->host);
        SDL_free(app->owned_cart_path);
        SDL_free(app);
    }
}
// LCOV_EXCL_STOP
