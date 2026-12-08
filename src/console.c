/**
 * \file            console.c
 * \brief           Console lifecycle — create, run, destroy
 */

#include "console.h"

#include "api/api_common.h"
#include "audio.h"
#include "cart.h"
#include "cart_import.h"
#include "event.h"
#include "gamepad.h"
#include "graphics.h"
#include "input.h"
#include "map_json.h"
#include "mouse.h"
#include "runtime.h"
#include "synth_json.h"
#include "touch.h"

#include <stdio.h>

// ------------------------------------------------------------------
// Forward declarations for internal helpers
// ------------------------------------------------------------------

static void prv_console_cleanup(dtr_console_t *con);
static bool prv_load_cart_assets(dtr_console_t *con);
static void prv_load_map_json(dtr_console_t *con, const char *path, int32_t idx);
static void prv_render_pause_overlay(dtr_console_t *con);
static void prv_render_error_overlay(dtr_console_t *con);
static void prv_present_frame(dtr_console_t *con);
#if DEV_BUILD
static SDL_EnumerationResult
    SDLCALL prv_scan_src_cb(void *userdata, const char *dirname, const char *fname);
#endif

/**
 * \brief           Validate that a relative asset path stays within the cart
 *                  base directory.  Rejects absolute paths, ".." traversal,
 *                  and any resolved result that escapes \p base.
 * \param[in]       rel: Relative path from cart.json
 * \param[in]       base: Cart base directory (must end with '/' or '\\')
 * \param[out]      full: Buffer to receive the resolved path
 * \param[in]       full_size: Size of \p full buffer
 * \return          true if the path is safe; \p full is populated
 */
static bool prv_validate_asset_path(const char *rel, const char *base, char *full, size_t full_size)
{
    char   norm_base[1024];
    size_t base_len;
    char  *pos;

    // Reject absolute paths and explicit traversal
    if (rel[0] == '/' || rel[0] == '\\') {
        return false;
    }
    if (SDL_strstr(rel, "..") != NULL) {
        return false;
    }

    SDL_snprintf(full, full_size, "%s%s", base, rel);

    // Normalise backslashes to forward slashes
    for (pos = full; *pos != '\0'; ++pos) {
        if (*pos == '\\') {
            *pos = '/';
        }
    }

    // Normalise base_path the same way for comparison
    SDL_strlcpy(norm_base, base, sizeof(norm_base));
    for (pos = norm_base; *pos != '\0'; ++pos) {
        if (*pos == '\\') {
            *pos = '/';
        }
    }

    // Final check: resolved path must start with base_path
    base_len = SDL_strlen(norm_base);
    if (SDL_strncmp(full, norm_base, base_len) != 0) {
        return false;
    }

    return true;
}

/**
 * \brief           Free all subsystem resources without event emission or
 *                  persistence save.  Safe to call when any subset of fields
 *                  is still NULL (e.g. during a partially-constructed console).
 */
static void prv_console_cleanup(dtr_console_t *con)
{
    if (con == NULL) {
        return;
    }

#if DEV_BUILD
    SDL_free(con->prev_code);
    con->prev_code     = NULL;
    con->prev_code_len = 0;
#endif
    dtr_particles_destroy(con->particles);
    dtr_ui_destroy(con->ui);
    con->ui = NULL;
    dtr_event_destroy(con->events);
    dtr_input_destroy(con->input);
    dtr_touch_destroy(con->touch);
    dtr_gamepad_destroy(con->gamepads);
    dtr_mouse_destroy(con->mouse);
    dtr_key_destroy(con->keys);
    dtr_api_release_audio();
    dtr_audio_destroy(con->audio);
    dtr_gfx_destroy(con->graphics);
    dtr_cart_destroy(con->cart);
    dtr_api_release_runtime(con->runtime);
    dtr_runtime_destroy(con->runtime);
    dtr_runtime_bc_cache_clear();

    if (con->screen_tex != NULL) {
        SDL_DestroyTexture(con->screen_tex);
    }
    if (con->renderer != NULL) {
        SDL_DestroyRenderer(con->renderer);
    }
    if (con->window != NULL) {
        SDL_DestroyWindow(con->window);
    }

    DTR_FREE(con);
}

// ------------------------------------------------------------------
// Hot-reload: directory mtime scanning
// ------------------------------------------------------------------

#if DEV_BUILD

typedef struct {
    const char *dir;
    int64_t     max_code_mtime;
    int64_t     max_asset_mtime;
} prv_dir_scan_t;

static bool prv_is_code_ext(const char *ext)
{
    return ext != NULL && (SDL_strcasecmp(ext, ".js") == 0 || SDL_strcasecmp(ext, ".ts") == 0);
}

static bool prv_is_asset_ext(const char *ext)
{
    return ext != NULL && (SDL_strcasecmp(ext, ".hex") == 0 || SDL_strcasecmp(ext, ".png") == 0 ||
                           SDL_strcasecmp(ext, ".json") == 0 || SDL_strcasecmp(ext, ".wav") == 0 ||
                           SDL_strcasecmp(ext, ".ogg") == 0 || SDL_strcasecmp(ext, ".mp3") == 0);
}

static void prv_refresh_watch_mtimes(dtr_console_t *con)
{
    if (con->watch_dir[0] != '\0') {
        prv_dir_scan_t scan;

        scan.dir             = con->watch_dir;
        scan.max_code_mtime  = 0;
        scan.max_asset_mtime = 0;
        SDL_EnumerateDirectory(con->watch_dir, prv_scan_src_cb, &scan);
        con->watch_mtime       = scan.max_code_mtime;
        con->watch_asset_mtime = scan.max_asset_mtime;
    } else {
        SDL_PathInfo info;

        if (SDL_GetPathInfo(con->watch_path, &info)) {
            con->watch_mtime = info.modify_time;
        }
        con->watch_asset_mtime = 0;
    }
}

static SDL_EnumerationResult SDLCALL prv_scan_src_cb(void       *userdata,
                                                     const char *dirname,
                                                     const char *fname)
{
    prv_dir_scan_t *scan;
    const char     *ext;
    char            full[1024];
    SDL_PathInfo    info;

    scan = (prv_dir_scan_t *)userdata;

    // Skip editor temp / backup files
    if (fname[0] == '.') {
        return SDL_ENUM_CONTINUE;
    }
    ext = SDL_strrchr(fname, '.');
    if (ext != NULL) {
        if (SDL_strcasecmp(ext, ".tmp") == 0 || SDL_strcasecmp(ext, ".swp") == 0 ||
            SDL_strcasecmp(ext, ".bak") == 0 || SDL_strcasecmp(ext, ".crswap") == 0) {
            return SDL_ENUM_CONTINUE;
        }
    }
    {
        size_t name_len;

        name_len = SDL_strlen(fname);
        if (name_len > 0 && fname[name_len - 1] == '~') {
            return SDL_ENUM_CONTINUE;
        }
    }

    SDL_snprintf(full, sizeof(full), "%s/%s", dirname, fname);

    // Recurse into subdirectories (skip node_modules and dist)
    if (SDL_GetPathInfo(full, &info) && info.type == SDL_PATHTYPE_DIRECTORY) {
        char subdir[1024];

        if (SDL_strcmp(fname, "node_modules") == 0 || SDL_strcmp(fname, "dist") == 0) {
            return SDL_ENUM_CONTINUE;
        }
        SDL_snprintf(subdir, sizeof(subdir), "%s/", full);
        SDL_EnumerateDirectory(subdir, prv_scan_src_cb, userdata);
        return SDL_ENUM_CONTINUE;
    }

    if (!prv_is_code_ext(ext) && !prv_is_asset_ext(ext)) {
        return SDL_ENUM_CONTINUE;
    }

    if (SDL_strcasecmp(fname, "cart.json") == 0) {
        return SDL_ENUM_CONTINUE;
    }

    if (SDL_GetPathInfo(full, &info)) {
        if (prv_is_code_ext(ext) && info.modify_time > scan->max_code_mtime) {
            scan->max_code_mtime = info.modify_time;
        }
        if (prv_is_asset_ext(ext) && info.modify_time > scan->max_asset_mtime) {
            scan->max_asset_mtime = info.modify_time;
        }
    }

    return SDL_ENUM_CONTINUE;
}

/**
 * \brief           Poll for .js file changes and manage debounce timer.
 *
 * Called from iterate() both in normal and error states.  When a file
 * change is detected and the debounce window has elapsed, sets
 * con->reload = true.
 */
static void prv_poll_file_changes(dtr_console_t *con)
{
    uint64_t ticks;
    double   elapsed_ms;

    if (con->watch_path[0] == '\0') {
        return;
    }

    ticks = SDL_GetPerformanceCounter();
    elapsed_ms =
        (double)(ticks - con->watch_last_poll) / (double)SDL_GetPerformanceFrequency() * 1000.0;

    if (elapsed_ms >= 200.0) {
        bool code_changed;
        bool asset_changed;

        code_changed         = false;
        asset_changed        = false;
        con->watch_last_poll = ticks;

        if (con->watch_dir[0] != '\0') {
            prv_dir_scan_t scan;

            scan.dir             = con->watch_dir;
            scan.max_code_mtime  = 0;
            scan.max_asset_mtime = 0;
            SDL_EnumerateDirectory(con->watch_dir, prv_scan_src_cb, &scan);
            code_changed  = (scan.max_code_mtime != con->watch_mtime);
            asset_changed = (scan.max_asset_mtime != con->watch_asset_mtime);
        } else {
            SDL_PathInfo info;

            if (SDL_GetPathInfo(con->watch_path, &info)) {
                code_changed = (info.modify_time != con->watch_mtime);
            }
        }

        if (code_changed) {
            if (!con->reload_pending || con->reload_pending_kind != DTR_RELOAD_PENDING_CODE) {
                con->reload_pending      = true;
                con->reload_pending_kind = DTR_RELOAD_PENDING_CODE;
                con->reload_detect_time  = ticks;
            }
        } else if (asset_changed) {
            if (!con->reload_pending) {
                con->reload_pending      = true;
                con->reload_pending_kind = DTR_RELOAD_PENDING_ASSET;
                con->reload_detect_time  = ticks;
            }
        }
    }

    // Debounce: fire reload after 300 ms of detected change
    if (con->reload_pending) {
        double debounce_ms;

        debounce_ms = (double)(SDL_GetPerformanceCounter() - con->reload_detect_time) /
                      (double)SDL_GetPerformanceFrequency() * 1000.0;
        if (debounce_ms >= 300.0) {
            if (con->reload_pending_kind == DTR_RELOAD_PENDING_ASSET) {
                SDL_Log("hot-reload: asset change detected, reloading assets");
                con->reload_assets = true;
            } else {
                SDL_Log("hot-reload: code change detected, reloading code");
                con->reload = true;
            }
            con->reload_pending      = false;
            con->reload_pending_kind = DTR_RELOAD_PENDING_NONE;
        }
    }
}

#endif // DEV_BUILD

// ------------------------------------------------------------------
// Presentation
// ------------------------------------------------------------------

/**
 * \brief           Apply the cart scale mode to the renderer's logical presentation.
 *
 * Integer scaling cannot fit an output smaller than the framebuffer (SDL clamps it to 1x and
 * crops), so integer mode falls back to letterbox below 1x. On the web the page already sizes
 * the canvas to the chosen scale, so integer mode letterboxes to fill the canvas exactly even
 * when the device pixel ratio makes the backing buffer a non-integer multiple.
 */
static void prv_apply_presentation(dtr_console_t *con)
{
    SDL_RendererLogicalPresentation lp;

    if (con->renderer == NULL) {
        return;
    }

    switch (con->cart->display.scale_mode) {
        case 1:
            lp = SDL_LOGICAL_PRESENTATION_LETTERBOX;
            break;
        case 2:
            lp = SDL_LOGICAL_PRESENTATION_STRETCH;
            break;
        case 3:
            lp = SDL_LOGICAL_PRESENTATION_OVERSCAN;
            break;
        default:
#ifdef __EMSCRIPTEN__
            lp = SDL_LOGICAL_PRESENTATION_LETTERBOX;
#else
        {
            int out_w;
            int out_h;

            lp = SDL_LOGICAL_PRESENTATION_INTEGER_SCALE;
            if (con->window != NULL && SDL_GetWindowSizeInPixels(con->window, &out_w, &out_h) &&
                (out_w < con->fb_width || out_h < con->fb_height)) {
                lp = SDL_LOGICAL_PRESENTATION_LETTERBOX;
            }
        }
#endif
            break;
    }
    SDL_SetRenderLogicalPresentation(con->renderer, con->fb_width, con->fb_height, lp);
}

// ------------------------------------------------------------------
// Create
// ------------------------------------------------------------------

size_t dtr_console_sizeof(void)
{
    return sizeof(dtr_console_t);
}

dtr_console_t *dtr_console_create(const char *cart_path)
{
    return dtr_console_create_ex(cart_path, NULL);
}

dtr_console_t *dtr_console_create_ex(const char *cart_path, const dtr_console_options_t *options)
{
    dtr_console_t *con;
    char          *json_data;
    size_t         json_len;

    con = DTR_CALLOC(1, sizeof(dtr_console_t));
    if (con == NULL) {
        return NULL;
    }

    // Default PRNG seed (xorshift64 needs non-zero)
    con->rng_state = 1;

    // Store cart path for restart support
    SDL_strlcpy(con->cart_path, cart_path, sizeof(con->cart_path));

    // --- Cart (create + defaults) ---
    con->cart = dtr_cart_create();
    if (con->cart == NULL) {
        prv_console_cleanup(con);
        return NULL;
    }
    dtr_cart_defaults(con->cart);

    // --- JS runtime (temporary for JSON parsing) ---
    con->runtime = dtr_runtime_create(con,
                                      (int32_t)(con->cart->runtime.mem_limit / (1024u * 1024u)),
                                      (int32_t)(con->cart->runtime.stack_limit / 1024u));
    if (con->runtime == NULL) {
        prv_console_cleanup(con);
        return NULL;
    }

    // --- Load and parse cart.json ---
    json_data = (char *)SDL_LoadFile(cart_path, &json_len);
    if (json_data != NULL) {
        if (!dtr_cart_parse(con->cart, con->runtime->ctx, json_data, json_len)) {
            SDL_Log("Warning: cart parse failed, using defaults");
        }
        SDL_free(json_data);

        // Store base path for relative asset resolution
        {
            const char *sep;
            size_t      base_len;

            sep = SDL_strrchr(cart_path, '/');
            if (sep == NULL) {
                sep = SDL_strrchr(cart_path, '\\');
            }
            if (sep != NULL) {
                base_len = (size_t)(sep - cart_path + 1);
                if (base_len >= sizeof(con->cart->base_path)) {
                    base_len = sizeof(con->cart->base_path) - 1;
                }
                SDL_memcpy(con->cart->base_path, cart_path, base_len);
                con->cart->base_path[base_len] = '\0';
            } else {
                con->cart->base_path[0] = '\0';
            }
        }
    } else {
        SDL_Log("No cart file at '%s', using defaults", cart_path);
    }

    if (options != NULL) {
        if (options->window_width > 0 && options->window_height > 0) {
            con->cart->display.window_width  = options->window_width;
            con->cart->display.window_height = options->window_height;
        }
        if (options->fullscreen_override) {
            con->cart->display.fullscreen = options->fullscreen;
        }
    }
    if (!dtr_cart_validate(con->cart)) {
        SDL_Log("Warning: cart values clamped to compiled ceilings");
    }

    // The runtime was created before cart.json was read: apply its limits now
    dtr_runtime_set_limits(
        con->runtime, con->cart->runtime.mem_limit, con->cart->runtime.stack_limit);

    // --- Update SDL app metadata from cart ---
    SDL_SetAppMetadata(con->cart->meta.title[0] != '\0' ? con->cart->meta.title : "dithr",
                       con->cart->meta.version[0] != '\0' ? con->cart->meta.version :
                                                            CONSOLE_VERSION,
                       con->cart->meta.id[0] != '\0' ? con->cart->meta.id : "com.dithrkit.dithr");

    // --- Apply framebuffer dimensions ---
    con->fb_width   = con->cart->display.width;
    con->fb_height  = con->cart->display.height;
    con->win_width  = con->cart->display.window_width;
    con->win_height = con->cart->display.window_height;
    con->target_fps = con->cart->timing.fps;
    con->fixed_dt   = 1.0f / (float)con->cart->timing.ups;
    con->fixed_acc  = 0.0f;

    // --- Window + renderer ---
    con->window = SDL_CreateWindow(con->cart->display.window_title[0] != '\0' ?
                                       con->cart->display.window_title :
                                       con->cart->meta.title,
                                   con->win_width,
                                   con->win_height,
                                   SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY);
    if (con->window == NULL) {
        SDL_Log("SDL_CreateWindow failed: %s", SDL_GetError());
        prv_console_cleanup(con);
        return NULL;
    }

    con->renderer = SDL_CreateRenderer(con->window, NULL);
    if (con->renderer == NULL) {
        SDL_Log("SDL_CreateRenderer failed: %s", SDL_GetError());
        prv_console_cleanup(con);
        return NULL;
    }

#ifndef __EMSCRIPTEN__
    if (con->cart->display.fullscreen) {
        if (SDL_SetWindowFullscreen(con->window, true)) {
            con->fullscreen = true;
        } else {
            SDL_Log("Failed to enter fullscreen: %s", SDL_GetError());
        }
    }
#endif

#ifdef __EMSCRIPTEN__
    /*
     * Pace frames with requestAnimationFrame. Vsync off would switch the
     * Emscripten main loop to setTimeout and render frames never shown.
     */
    SDL_SetRenderVSync(con->renderer, 1);
#else
    SDL_SetRenderVSync(con->renderer, 0);
#endif

    prv_apply_presentation(con);

    // Screen texture: streaming, nearest-neighbor for pixel-perfect
    con->screen_tex = SDL_CreateTexture(con->renderer,
                                        SDL_PIXELFORMAT_ARGB8888,
                                        SDL_TEXTUREACCESS_STREAMING,
                                        con->fb_width,
                                        con->fb_height);
    if (con->screen_tex == NULL) {
        SDL_Log("SDL_CreateTexture failed: %s", SDL_GetError());
        prv_console_cleanup(con);
        return NULL;
    }
    SDL_SetTextureScaleMode(con->screen_tex, SDL_SCALEMODE_NEAREST);
    // The framebuffer is always opaque; skip per-pixel alpha blending
    SDL_SetTextureBlendMode(con->screen_tex, SDL_BLENDMODE_NONE);

    // --- Graphics subsystem ---
    con->graphics = dtr_gfx_create(con->fb_width, con->fb_height);
    if (con->graphics == NULL) {
        prv_console_cleanup(con);
        return NULL;
    }

    // --- Audio subsystem ---
    if (con->cart->audio.channels > 0) {
        con->audio = dtr_audio_create(
            con->cart->audio.channels, con->cart->audio.frequency, con->cart->audio.buffer_size);
        if (con->audio == NULL) {
            SDL_Log("Warning: audio subsystem failed to initialise — audio disabled");
        }
    }

    // --- Input subsystems ---
    con->keys  = dtr_key_create();
    con->mouse = dtr_mouse_create();

    // Ensure gamepad subsystem is initialised (SDL callbacks only auto-init EVENTS)
    if (!SDL_WasInit(SDL_INIT_GAMEPAD)) {
        if (!SDL_InitSubSystem(SDL_INIT_GAMEPAD)) {
            SDL_Log("Warning: SDL_InitSubSystem(GAMEPAD) failed: %s", SDL_GetError());
        }
    }
    con->gamepads = dtr_gamepad_create();
    con->touch    = dtr_touch_create(con->fb_width, con->fb_height);
    con->input    = dtr_input_create();

    // --- Mouse coordinate mapping (handled by SDL_ConvertEventToRenderCoordinates) ---

    // --- Event bus ---
    con->events = dtr_event_create(con->runtime->ctx);

    // --- Tween pool ---
    dtr_tween_init(&con->tween);

    // --- Particle pool ---
    con->particles = dtr_particles_create();

    // --- UI context ---
    con->ui = dtr_ui_create(con->graphics);

    // --- Cart ref to JS context ---
    con->cart->ctx = con->runtime->ctx;

    // --- Load assets (sprites, maps, sfx, music) ---
    prv_load_cart_assets(con);

    // --- Load persisted save data (dslots + kv) ---
    dtr_cart_persist_load(con->cart);

    // --- Register all JS APIs ---
    dtr_api_register_all(con->runtime);

    // --- Apply default input mappings from cart.json ---
    for (int32_t mi = 0; mi < con->cart->input.mapping_count; ++mi) {
        dtr_cart_input_mapping_t *mapping;
        dtr_binding_t             bindings[DTR_INPUT_MAX_BINDINGS];
        int32_t                   valid;

        mapping = &con->cart->input.mappings[mi];
        valid   = 0;

        for (int32_t bi = 0; bi < mapping->bind_count && valid < DTR_INPUT_MAX_BINDINGS; ++bi) {
            if (dtr_input_parse_binding(mapping->bindings[bi], &bindings[valid])) {
                ++valid;
            } else {
                SDL_Log("Unknown input binding: %s", mapping->bindings[bi]);
            }
        }

        if (valid > 0) {
            dtr_input_map(con->input, mapping->action, bindings, valid);
        }
    }

    // --- Evaluate cart JS source ---
    if (con->cart->code != NULL && con->cart->code_len > 0) {
        dtr_runtime_eval(con->runtime, con->cart->code, con->cart->code_len, con->cart->code_path);
    }

    // --- Fire sys:cart_load ---
    dtr_event_emit(con->events, "sys:cart_load", JS_UNDEFINED);
    dtr_event_flush(con->events);

    // --- Call _init() ---
    dtr_runtime_call(con->runtime, con->runtime->atom_init);

    // --- Ready ---
    con->running     = true;
    con->paused      = false;
    con->frame_count = 0;
    con->time        = 0.0f;
    con->delta       = 0.0f;
    con->time_prev   = SDL_GetPerformanceCounter();

    // Initialise built-in FPS widget state
    con->fps_smooth   = 60.0f;
    con->fps_hist_idx = 0;
    for (int32_t fi = 0; fi < 50; ++fi) {
        con->fps_history[fi] = 60.0f;
    }

#if DEV_BUILD
    // Set up file watcher for the source directory
    con->watch_dir[0]        = '\0';
    con->watch_path[0]       = '\0';
    con->watch_mtime         = 0;
    con->watch_asset_mtime   = 0;
    con->watch_last_poll     = SDL_GetPerformanceCounter();
    con->reload_toast        = 0.0f;
    con->reload_toast_failed = false;
    con->reload_pending      = false;
    con->reload_pending_kind = DTR_RELOAD_PENDING_NONE;
    con->reload_detect_time  = 0;
    con->reload_count        = 0;
    con->prev_code           = NULL;
    con->prev_code_len       = 0;
    if (con->cart->code_path[0] != '\0') {
        SDL_PathInfo info;

        SDL_snprintf(con->watch_path,
                     sizeof(con->watch_path),
                     "%s/%s",
                     con->cart->base_path,
                     con->cart->code_path);
        if (SDL_GetPathInfo(con->watch_path, &info)) {
            con->watch_mtime = info.modify_time;

            if (con->cart->build_command[0] != '\0') {
                /*
                 * When a build command is set, watch the entire cart root
                 * so that .ts source changes are detected alongside .js.
                 */
                SDL_strlcpy(con->watch_dir, con->cart->base_path, sizeof(con->watch_dir));
            } else {
                // Extract directory from the full code path
                SDL_strlcpy(con->watch_dir, con->watch_path, sizeof(con->watch_dir));
                {
                    char *last_sep;

                    last_sep = SDL_strrchr(con->watch_dir, '/');
                    if (last_sep == NULL) {
                        last_sep = SDL_strrchr(con->watch_dir, '\\');
                    }
                    if (last_sep != NULL) {
                        *(last_sep + 1) = '\0';
                    } else {
                        con->watch_dir[0] = '\0';
                    }
                }
            }

            /*
             * Scan all source files so watch_mtime covers the whole directory,
             * preventing a spurious reload on the first poll cycle.
             */
            if (con->watch_dir[0] != '\0') {
                prv_refresh_watch_mtimes(con);
                SDL_Log("hot-reload: watching directory %s", con->watch_dir);
            } else {
                SDL_Log("hot-reload: watching %s", con->watch_path);
            }
        } else {
            SDL_Log("hot-reload: WARNING: cannot access %s — file watching disabled",
                    con->watch_path);
            con->watch_path[0] = '\0';
        }
    }
#endif

    return con;
}

bool dtr_console_set_window_size(dtr_console_t *con, int32_t width, int32_t height)
{
#ifdef __EMSCRIPTEN__
    (void)con;
    (void)width;
    (void)height;
    return false;
#else
    if (con == NULL || con->window == NULL || con->cart == NULL || width < 1 || height < 1 ||
        width > CONSOLE_MAX_WINDOW_SIZE || height > CONSOLE_MAX_WINDOW_SIZE) {
        return false;
    }

    if (!SDL_SetWindowSize(con->window, width, height)) {
        return false;
    }
    // Window resizes are asynchronous on some platforms; wait so the presentation sees it
    SDL_SyncWindow(con->window);

    con->cart->display.window_width  = width;
    con->cart->display.window_height = height;
    con->win_width                   = width;
    con->win_height                  = height;
    prv_apply_presentation(con);
    return true;
#endif
}

// ------------------------------------------------------------------
// Per-event handler (called by SDL_AppEvent)
// ------------------------------------------------------------------

void dtr_console_event(dtr_console_t *con, SDL_Event *event)
{
    // Let SDL handle logical-presentation coordinate conversion (letterbox, etc.)
    SDL_ConvertEventToRenderCoordinates(con->renderer, event);

    switch (event->type) {
        case SDL_EVENT_QUIT:
#ifdef __APPLE__
            /*
             * Suppress the QUIT only when it was generated by the
             * macOS Cmd+W menu shortcut (WINDOW_CLOSE_REQUESTED
             * already set the flag).  Cmd+Q and the close-button
             * path leave the flag at 0, so they still quit.
             */
            if (con->mac_cmd_close_frames > 0) {
                break;
            }
#endif
            con->running = false;
            break;

        case SDL_EVENT_WINDOW_CLOSE_REQUESTED:
#ifdef __APPLE__
            /*
             * On macOS, Cmd+W fires the menu-bar Close action which
             * sends WINDOW_CLOSE_REQUESTED.  The W key-down was
             * already delivered by SDL but a key-up arriving in the
             * same frame clears it before JS sees the press.  Set a
             * flag so we can re-inject the press before JS _update.
             */
            if (SDL_GetModState() & SDL_KMOD_GUI) {
                con->mac_cmd_close_frames = 2;
                break;
            }
#endif
            break;

        case SDL_EVENT_KEY_DOWN: {
            dtr_key_t key;

            // Copy error to clipboard: Ctrl+C while error overlay is shown
            if (con->runtime->error_active && event->key.scancode == SDL_SCANCODE_C &&
                (event->key.mod & SDL_KMOD_CTRL)) {
                char clip_buf[2048];
                if (con->runtime->error_line > 0) {
                    SDL_snprintf(clip_buf,
                                 sizeof(clip_buf),
                                 "line %d: %s",
                                 con->runtime->error_line,
                                 con->runtime->error_msg);
                } else {
                    SDL_strlcpy(clip_buf, con->runtime->error_msg, sizeof(clip_buf));
                }
                SDL_SetClipboardText(clip_buf);
                break;
            }

            // Hardcoded pause toggle: Escape
            if (event->key.scancode == SDL_SCANCODE_ESCAPE && con->cart->display.pause_key) {
                con->paused = !con->paused;
                if (con->paused) {
                    dtr_event_emit(con->events, "sys:pause", JS_UNDEFINED);
                } else {
                    dtr_event_emit(con->events, "sys:resume", JS_UNDEFINED);
                }
                break;
            }
#if DEV_BUILD
            // Manual hot-reload: F5
            if (event->key.scancode == SDL_SCANCODE_F5) {
                con->reload = true;
                break;
            }
            // Manual asset-reload: F6
            if (event->key.scancode == SDL_SCANCODE_F6) {
                SDL_Log("asset-reload: F6 pressed");
                dtr_console_reload_assets(con);
                break;
            }
            // Undo last reload: F4
            if (event->key.scancode == SDL_SCANCODE_F4) {
                if (con->prev_code != NULL) {
                    // Swap current and previous code, then force a reload
                    char  *tmp_code;
                    size_t tmp_len;

                    tmp_code = con->cart->code;
                    tmp_len  = con->cart->code_len;

                    con->cart->code     = con->prev_code;
                    con->cart->code_len = con->prev_code_len;

                    con->prev_code     = tmp_code;
                    con->prev_code_len = tmp_len;

                    // Write the reverted code to disk so file watch doesn't re-trigger
                    {
                        char full[1024];

                        SDL_snprintf(full,
                                     sizeof(full),
                                     "%s/%s",
                                     con->cart->base_path,
                                     con->cart->code_path);
                        if (!SDL_SaveFile(full, con->cart->code, con->cart->code_len)) {
                            SDL_Log(
                                "hot-reload: undo — failed to write %s: %s", full, SDL_GetError());
                        }
                    }

                    con->reload = true;
                    SDL_Log("hot-reload: undo — reverting to previous code");
                } else {
                    SDL_Log("hot-reload: undo — no previous code available");
                }
                break;
            }
#endif
#ifndef __EMSCRIPTEN__
            // Fullscreen toggle: F11
            if (event->key.scancode == SDL_SCANCODE_F11) {
                bool fullscreen = !con->fullscreen;

                if (SDL_SetWindowFullscreen(con->window, fullscreen)) {
                    con->fullscreen = fullscreen;
                    dtr_event_emit(con->events, "sys:fullscreen", JS_UNDEFINED);
                } else {
                    SDL_Log("Failed to change fullscreen mode: %s", SDL_GetError());
                }
                break;
            }
#endif

            key = dtr_key_from_scancode(event->key.scancode);
            if (key != DTR_KEY_NONE) {
                dtr_key_set(con->keys, key, true);
            }
            break;
        }

        case SDL_EVENT_KEY_UP: {
            dtr_key_t key;

            key = dtr_key_from_scancode(event->key.scancode);
            if (key != DTR_KEY_NONE) {
                dtr_key_set(con->keys, key, false);
            }
            break;
        }

        case SDL_EVENT_MOUSE_MOTION:
            con->mouse->x = event->motion.x;
            con->mouse->y = event->motion.y;
            con->mouse->dx += event->motion.xrel;
            con->mouse->dy += event->motion.yrel;
            break;

        case SDL_EVENT_MOUSE_BUTTON_DOWN:
            if (event->button.button >= 1 && event->button.button <= DTR_MOUSE_BTN_COUNT) {
                int idx                      = event->button.button - 1;
                con->mouse->btn_current[idx] = true;
                con->mouse->btn_pressed[idx] = true;
                con->mouse->btn_clicks[idx]  = event->button.clicks;
            }
            break;

        case SDL_EVENT_MOUSE_BUTTON_UP:
            if (event->button.button >= 1 && event->button.button <= DTR_MOUSE_BTN_COUNT) {
                con->mouse->btn_current[event->button.button - 1] = false;
            }
            break;

        case SDL_EVENT_MOUSE_WHEEL:
            con->mouse->wheel_x += event->wheel.x;
            con->mouse->wheel += event->wheel.y;
            break;

        case SDL_EVENT_GAMEPAD_ADDED:
            dtr_gamepad_on_added(con->gamepads, event->gdevice.which);
            break;

        case SDL_EVENT_GAMEPAD_REMOVED:
            dtr_gamepad_on_removed(con->gamepads, event->gdevice.which);
            break;

        case SDL_EVENT_GAMEPAD_BUTTON_DOWN:
            dtr_gamepad_on_button(con->gamepads, event->gbutton.which, event->gbutton.button, true);
            break;

        case SDL_EVENT_GAMEPAD_BUTTON_UP:
            dtr_gamepad_on_button(
                con->gamepads, event->gbutton.which, event->gbutton.button, false);
            break;

        case SDL_EVENT_GAMEPAD_AXIS_MOTION:
            dtr_gamepad_on_axis(
                con->gamepads, event->gaxis.which, event->gaxis.axis, event->gaxis.value);
            break;

        case SDL_EVENT_FINGER_DOWN:
            dtr_touch_on_down(con->touch,
                              (int64_t)event->tfinger.fingerID,
                              event->tfinger.x / (float)con->fb_width,
                              event->tfinger.y / (float)con->fb_height,
                              event->tfinger.pressure);
            break;

        case SDL_EVENT_FINGER_MOTION:
            dtr_touch_on_motion(con->touch,
                                (int64_t)event->tfinger.fingerID,
                                event->tfinger.x / (float)con->fb_width,
                                event->tfinger.y / (float)con->fb_height,
                                event->tfinger.dx / (float)con->fb_width,
                                event->tfinger.dy / (float)con->fb_height,
                                event->tfinger.pressure);
            break;

        case SDL_EVENT_FINGER_UP:
        case SDL_EVENT_FINGER_CANCELED:
            dtr_touch_on_up(con->touch, (int64_t)event->tfinger.fingerID);
            break;

        case SDL_EVENT_WINDOW_FOCUS_LOST:
            dtr_event_emit(con->events, "sys:focus_lost", JS_UNDEFINED);
            break;

        case SDL_EVENT_WINDOW_FOCUS_GAINED:
            dtr_event_emit(con->events, "sys:focus_gained", JS_UNDEFINED);
            break;

        case SDL_EVENT_WINDOW_RESIZED:
            dtr_event_emit(con->events, "sys:resize", JS_UNDEFINED);
            // Update cached window size
            {
                int32_t win_w;
                int32_t win_h;

                SDL_GetWindowSize(con->window, &win_w, &win_h);
                con->win_width  = win_w;
                con->win_height = win_h;
            }
            prv_apply_presentation(con);
            break;

        case SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED:
            prv_apply_presentation(con);
            break;

        case SDL_EVENT_TEXT_INPUT:
            if (event->text.text != NULL) {
                JSContext *ctx;
                JSValue    payload;

                // Kept for the frame so that ui.textField can read it
                con->text_typed_len = dtr_ui_text_append(con->text_typed,
                                                         con->text_typed_len,
                                                         sizeof(con->text_typed),
                                                         event->text.text);

                ctx     = con->runtime->ctx;
                payload = JS_NewString(ctx, event->text.text);
                // dtr_event_emit takes ownership of payload — do NOT free here
                dtr_event_emit(con->events, "text:input", payload);
            }
            break;

        default:
            break;
    }
}

// ------------------------------------------------------------------
// Per-frame iteration (called by SDL_AppIterate)
// ------------------------------------------------------------------

void dtr_console_iterate(dtr_console_t *con)
{
    uint64_t now;
    float    freq;

    // Timing
    freq           = (float)SDL_GetPerformanceFrequency();
    now            = SDL_GetPerformanceCounter();
    con->delta     = (float)(now - con->time_prev) / freq;
    con->time_prev = now;
    con->time += con->delta;

    // Music timing follows the voices, which play on while paused or on an error
    dtr_synth_music_update(con->audio, (double)con->delta);

    // Mark start of a new frame
    con->new_frame         = true;
    con->perf_marker_count = 0;

    if (con->paused) {
        prv_render_pause_overlay(con);
        return;
    }

    if (con->runtime->error_active) {
        prv_render_error_overlay(con);

#if DEV_BUILD
        // Keep polling for file changes so auto-reload works during errors
        prv_poll_file_changes(con);
#endif
        return;
    }

#ifdef __APPLE__
    // Re-inject the W key that the macOS menu-close key-up cleared.
    if (con->mac_cmd_close_frames == 2) {
        dtr_key_set(con->keys, DTR_KEY_W, true);
        con->mac_cmd_close_frames = 1;
    }
#endif

    // Event bus flush
    dtr_event_flush(con->events);

    /*
     * Virtual input update — runs BEFORE JS callbacks so that
     * input.btnp() is frame-stable across _fixedUpdate / _update / _draw.
     * Raw key/mouse/gamepad state is already current (set by SDL events).
     */
    dtr_input_update(con->input, con->keys, con->gamepads, con->mouse, con->touch);

    // JS _fixedUpdate(fixed_dt) — fixed-timestep accumulator loop
    {
        uint64_t t0 = SDL_GetPerformanceCounter();

        con->fixed_acc += con->delta;

        // Cap accumulator to prevent spiral of death (max 8 ticks)
        if (con->fixed_acc > con->fixed_dt * 8.0f) {
            con->fixed_acc = con->fixed_dt * 8.0f;
        }

        con->keys->in_fixed_update  = true;
        con->input->in_fixed_update = true;

        while (con->fixed_acc >= con->fixed_dt) {
            JSValue fdt_arg;

            con->fixed_acc -= con->fixed_dt;
            fdt_arg = JS_NewFloat64(con->runtime->ctx, (double)con->fixed_dt);
            dtr_runtime_call_argv(con->runtime, con->runtime->atom_fixed_update, 1, &fdt_arg);
            JS_FreeValue(con->runtime->ctx, fdt_arg);

            // Consume pending presses so the next tick won't see them again
            dtr_key_consume_presses(con->keys);
            dtr_input_consume_presses(con->input);
        }

        con->keys->in_fixed_update  = false;
        con->input->in_fixed_update = false;

        con->fixed_update_ms =
            (float)((double)(SDL_GetPerformanceCounter() - t0) / (double)freq * 1000.0);
    }

    // JS _update(dt)
    {
        uint64_t t0     = SDL_GetPerformanceCounter();
        JSValue  dt_arg = JS_NewFloat64(con->runtime->ctx, (double)con->delta);
        dtr_runtime_call_argv(con->runtime, con->runtime->atom_update, 1, &dt_arg);
        JS_FreeValue(con->runtime->ctx, dt_arg);
        con->update_ms =
            (float)((double)(SDL_GetPerformanceCounter() - t0) / (double)freq * 1000.0);
    }

    // JS _draw
    {
        uint64_t t0 = SDL_GetPerformanceCounter();
        dtr_runtime_call(con->runtime, con->runtime->atom_draw);
        con->draw_ms = (float)((double)(SDL_GetPerformanceCounter() - t0) / (double)freq * 1000.0);
    }

#if DEV_BUILD
    // Reload toast overlay
    if (con->reload_toast > 0.0f) {
        con->reload_toast -= con->delta;
        {
            dtr_graphics_t *gfx;
            int32_t         save_cx;
            int32_t         save_cy;

            gfx           = con->graphics;
            save_cx       = gfx->camera_x;
            save_cy       = gfx->camera_y;
            gfx->camera_x = 0;
            gfx->camera_y = 0;
            dtr_gfx_clip_reset(gfx);

            {
                char    toast_buf[32];
                int32_t toast_w;
                uint8_t toast_bg;

                if (con->reload_toast_failed) {
                    SDL_snprintf(toast_buf, sizeof(toast_buf), "RELOAD FAILED");
                    toast_bg = 8; // red
                } else {
                    SDL_snprintf(
                        toast_buf, sizeof(toast_buf), "RELOADED (%d)", (int)con->reload_count);
                    toast_bg = 11; // green
                }
                toast_w = (int32_t)SDL_strlen(toast_buf) * 5 + 3;
                dtr_gfx_rectfill(gfx, 0, 0, toast_w, 8, toast_bg);
                dtr_gfx_print(gfx, toast_buf, 2, 1, 0);
            }

            gfx->camera_x = save_cx;
            gfx->camera_y = save_cy;
        }
    }
#endif

    prv_present_frame(con);

    // Drain microtasks
    dtr_runtime_drain_jobs(con->runtime);

#ifdef __APPLE__
    // Clear the re-injected W press so it doesn't stick.
    if (con->mac_cmd_close_frames == 1) {
        con->keys->current[DTR_KEY_W] = false;
        con->mac_cmd_close_frames     = 0;
    }
#endif

    /*
     * Input update — must happen AFTER JS _update/_draw so that btnp()
     * edge detection (current && !previous) is visible during the frame.
     */
    dtr_key_update(con->keys, con->delta);
    dtr_mouse_update(con->mouse);
    con->text_typed_len = 0;

    // Reset per-frame mouse deltas after JS has consumed them
    con->mouse->dx      = 0.0f;
    con->mouse->dy      = 0.0f;
    con->mouse->wheel_x = 0.0f;
    con->mouse->wheel   = 0.0f;
    dtr_touch_update(con->touch);
    dtr_gamepad_update(con->gamepads);

    ++con->frame_count;

#if DEV_BUILD
    // Hot-reload: poll JS source directory for changes (every 200 ms)
    prv_poll_file_changes(con);
#endif
}

// ------------------------------------------------------------------
// Hot reload (JS only)
// ------------------------------------------------------------------

bool dtr_console_reload(dtr_console_t *con)
{
    char          *saved_json = NULL;
    char          *new_code   = NULL;
    size_t         new_len    = 0;
    char           code_full[1024];
    dtr_runtime_t *new_rt = NULL;
    uint64_t       t_start;

    // Camera / draw state snapshot
    int32_t  saved_cam_x    = 0;
    int32_t  saved_cam_y    = 0;
    uint8_t  saved_color    = 0;
    int32_t  saved_clip_x   = 0;
    int32_t  saved_clip_y   = 0;
    int32_t  saved_clip_w   = 0;
    int32_t  saved_clip_h   = 0;
    int32_t  saved_cursor_x = 0;
    int32_t  saved_cursor_y = 0;
    uint16_t saved_fill_pat = 0;

    // Fixed-update accumulator snapshot
    float saved_fixed_acc = 0.0f;

    // Tween pool snapshot (in-flight tweens survive hot-reload)
    dtr_tween_t saved_tween;

    // Palette state snapshot
    uint8_t saved_draw_pal[CONSOLE_PALETTE_SIZE];
    uint8_t saved_screen_pal[CONSOLE_PALETTE_SIZE];
    bool    saved_transparent[CONSOLE_PALETTE_SIZE];

    // Custom font snapshot
    dtr_custom_font_t saved_custom_font = {0};

    if (con == NULL) {
        return false;
    }

    t_start = SDL_GetPerformanceCounter();

#if DEV_BUILD
    // ---- 0. Run build command if configured (e.g. esbuild for TS) ----
    if (con->cart->build_command[0] != '\0') {
        SDL_PropertiesID props;
        SDL_Process     *proc;
        const char      *args[4];
        int              exit_code;

#ifdef _WIN32
        args[0] = "cmd.exe";
        args[1] = "/C";
        args[2] = con->cart->build_command;
        args[3] = NULL;
#else
        args[0] = "/bin/sh";
        args[1] = "-c";
        args[2] = con->cart->build_command;
        args[3] = NULL;
#endif

        props = SDL_CreateProperties();
        SDL_SetPointerProperty(props, SDL_PROP_PROCESS_CREATE_ARGS_POINTER, (void *)args);
        SDL_SetStringProperty(
            props, SDL_PROP_PROCESS_CREATE_WORKING_DIRECTORY_STRING, con->cart->base_path);

        proc = SDL_CreateProcessWithProperties(props);
        SDL_DestroyProperties(props);

        if (proc != NULL) {
            exit_code = -1;
            SDL_WaitProcess(proc, true, &exit_code);
            if (exit_code != 0) {
                SDL_Log("hot-reload: build command failed (exit %d): %s",
                        exit_code,
                        con->cart->build_command);
                con->reload_toast        = 1.5f;
                con->reload_toast_failed = true;
            } else {
                SDL_Log("hot-reload: build command succeeded");
            }
            SDL_DestroyProcess(proc);

            if (exit_code != 0) {
                return false;
            }
        } else {
            SDL_Log("hot-reload: failed to start build command: %s", SDL_GetError());
            con->reload_toast        = 1.5f;
            con->reload_toast_failed = true;
            return false;
        }
    }
#endif

    // ---- 1. Read new JS source from disk (before destroying anything) ----
    SDL_snprintf(code_full, sizeof(code_full), "%s/%s", con->cart->base_path, con->cart->code_path);
    new_code = (char *)SDL_LoadFile(code_full, &new_len);
    if (new_code == NULL) {
        SDL_Log("hot-reload: failed to read %s", code_full);
#if DEV_BUILD
        con->reload_toast        = 1.5f;
        con->reload_toast_failed = true;
#endif
        return false;
    }

    // ---- 2. Call _save() to capture game state (optional) ----
    if (con->runtime != NULL && con->runtime->ctx != NULL && !con->runtime->error_active) {
        JSValue global;
        JSValue func;

        global = JS_GetGlobalObject(con->runtime->ctx);
        func   = JS_GetProperty(con->runtime->ctx, global, con->runtime->atom_save);

        if (JS_IsFunction(con->runtime->ctx, func)) {
            JSValue result;

            result = JS_Call(con->runtime->ctx, func, global, 0, NULL);
            if (JS_IsException(result)) {
                SDL_Log("hot-reload: _save() threw an exception, state not preserved");
            } else if (!JS_IsUndefined(result)) {
                JSValue json_val;
                JSValue stringify;
                JSValue json_obj;

                json_obj  = JS_GetPropertyStr(con->runtime->ctx, global, "JSON");
                stringify = JS_GetPropertyStr(con->runtime->ctx, json_obj, "stringify");
                json_val  = JS_Call(con->runtime->ctx, stringify, json_obj, 1, &result);

                if (JS_IsString(json_val)) {
                    const char *str;
                    str = JS_ToCString(con->runtime->ctx, json_val);
                    if (str != NULL) {
                        saved_json = SDL_strdup(str);
                        JS_FreeCString(con->runtime->ctx, str);
                    }
                }

                JS_FreeValue(con->runtime->ctx, json_val);
                JS_FreeValue(con->runtime->ctx, stringify);
                JS_FreeValue(con->runtime->ctx, json_obj);
            }
            JS_FreeValue(con->runtime->ctx, result);
        }

        JS_FreeValue(con->runtime->ctx, func);
        JS_FreeValue(con->runtime->ctx, global);
    }

    // ---- 2b. Snapshot camera / draw state ----
    if (con->graphics != NULL) {
        saved_cam_x    = con->graphics->camera_x;
        saved_cam_y    = con->graphics->camera_y;
        saved_color    = con->graphics->color;
        saved_clip_x   = con->graphics->clip_x;
        saved_clip_y   = con->graphics->clip_y;
        saved_clip_w   = con->graphics->clip_w;
        saved_clip_h   = con->graphics->clip_h;
        saved_cursor_x = con->graphics->cursor_x;
        saved_cursor_y = con->graphics->cursor_y;
        saved_fill_pat = con->graphics->fill_pattern;
        SDL_memcpy(saved_draw_pal, con->graphics->draw_pal, sizeof(saved_draw_pal));
        SDL_memcpy(saved_screen_pal, con->graphics->screen_pal, sizeof(saved_screen_pal));
        SDL_memcpy(saved_transparent, con->graphics->transparent, sizeof(saved_transparent));
        saved_custom_font = con->graphics->custom_font;
    }

    // ---- 2c. Snapshot fixed-update accumulator ----
    saved_fixed_acc = con->fixed_acc;

    // ---- 2d. Snapshot tween pool ----
    saved_tween = con->tween;

    // ---- 3. Create new runtime in temporary ----
    new_rt = dtr_runtime_create(con,
                                (int32_t)(con->cart->runtime.mem_limit / (1024u * 1024u)),
                                (int32_t)(con->cart->runtime.stack_limit / 1024u));
    if (new_rt == NULL) {
        SDL_Log("hot-reload: failed to create runtime");
        SDL_free(new_code);
        SDL_free(saved_json);
#if DEV_BUILD
        con->reload_toast        = 1.5f;
        con->reload_toast_failed = true;
#endif
        return false;
    }

    // ---- 4. Register APIs and evaluate new code on temp runtime ----
    dtr_api_register_all(new_rt);

    if (!dtr_runtime_eval(new_rt, new_code, new_len, con->cart->code_path)) {
        SDL_Log("hot-reload: eval failed — keeping old code");
        dtr_api_release_runtime(new_rt);
        dtr_runtime_destroy(new_rt);
        SDL_free(new_code);
        SDL_free(saved_json);
#if DEV_BUILD
        con->reload_toast        = 1.5f;
        con->reload_toast_failed = true;
#endif
        // Old runtime + events stay intact; engine keeps running
        return false;
    }

    // ---- 5. Eval succeeded — commit: tear down old runtime, keep event bus ----
    if (con->events != NULL && con->runtime != NULL && con->runtime->ctx != NULL) {
        dtr_event_emit(con->events, "sys:cart_unload", JS_UNDEFINED);
        dtr_event_flush(con->events);
    }

    dtr_event_clear(con->events, new_rt->ctx);
    dtr_cart_rebind_ctx(con->cart, new_rt->ctx);
    dtr_api_release_runtime(con->runtime);
    dtr_runtime_destroy(con->runtime);

    // Stash previous code for undo
#if DEV_BUILD
    SDL_free(con->prev_code);
    con->prev_code     = con->cart->code; // transfer ownership
    con->prev_code_len = con->cart->code_len;
#else
    SDL_free(con->cart->code);
#endif

    // Replace cart code buffer
    con->cart->code     = new_code;
    con->cart->code_len = new_len;

    // Install new runtime
    con->runtime   = new_rt;
    con->cart->ctx = con->runtime->ctx;

    // ---- 6. Call _restore(state) if we have saved state ----
    if (saved_json != NULL) {
        JSValue global;
        JSValue func;

        global = JS_GetGlobalObject(con->runtime->ctx);
        func   = JS_GetProperty(con->runtime->ctx, global, con->runtime->atom_restore);

        if (JS_IsFunction(con->runtime->ctx, func)) {
            JSValue parsed;
            JSValue json_obj;
            JSValue parse_fn;

            json_obj = JS_GetPropertyStr(con->runtime->ctx, global, "JSON");
            parse_fn = JS_GetPropertyStr(con->runtime->ctx, json_obj, "parse");
            {
                JSValue json_str;

                json_str = JS_NewString(con->runtime->ctx, saved_json);
                parsed   = JS_Call(con->runtime->ctx, parse_fn, json_obj, 1, &json_str);
                JS_FreeValue(con->runtime->ctx, json_str);
            }

            if (!JS_IsException(parsed)) {
                JSValue res;

                res = JS_Call(con->runtime->ctx, func, global, 1, &parsed);
                if (JS_IsException(res)) {
                    SDL_Log("hot-reload: _restore() threw an exception");
                }
                JS_FreeValue(con->runtime->ctx, res);
            }

            JS_FreeValue(con->runtime->ctx, parsed);
            JS_FreeValue(con->runtime->ctx, parse_fn);
            JS_FreeValue(con->runtime->ctx, json_obj);
        }

        JS_FreeValue(con->runtime->ctx, func);
        JS_FreeValue(con->runtime->ctx, global);
        SDL_free(saved_json);
    }

    // ---- 6b. Restore camera / draw state ----
    if (con->graphics != NULL) {
        con->graphics->camera_x     = saved_cam_x;
        con->graphics->camera_y     = saved_cam_y;
        con->graphics->color        = saved_color;
        con->graphics->clip_x       = saved_clip_x;
        con->graphics->clip_y       = saved_clip_y;
        con->graphics->clip_w       = saved_clip_w;
        con->graphics->clip_h       = saved_clip_h;
        con->graphics->cursor_x     = saved_cursor_x;
        con->graphics->cursor_y     = saved_cursor_y;
        con->graphics->fill_pattern = saved_fill_pat;
        SDL_memcpy(con->graphics->draw_pal, saved_draw_pal, sizeof(saved_draw_pal));
        SDL_memcpy(con->graphics->screen_pal, saved_screen_pal, sizeof(saved_screen_pal));
        SDL_memcpy(con->graphics->transparent, saved_transparent, sizeof(saved_transparent));
        con->graphics->custom_font = saved_custom_font;

        // Reset draw list in case reload hit mid-batch
        con->graphics->draw_list.active = false;
        con->graphics->draw_list.count  = 0;
    }

    // ---- 6c. Restore fixed-update accumulator ----
    con->fixed_acc = saved_fixed_acc;

    // ---- 6d. Restore tween pool (in-flight tweens survive hot-reload) ----
    con->tween = saved_tween;

    /*
     * ---- 6e. Particle pool already survives — it's heap-allocated and the
     * runtime swap doesn't touch it.  Nothing to do. ----
     */

    // ---- 7. Call _init() ----
    dtr_runtime_call(con->runtime, con->runtime->atom_init);

    // ---- 8. Fire sys:cart_load ----
    dtr_event_emit(con->events, "sys:cart_load", JS_UNDEFINED);
    dtr_event_flush(con->events);

    // ---- 9. Update watch mtime ----

#if DEV_BUILD
    {
        prv_refresh_watch_mtimes(con);
    }
#endif

    // ---- 10. Log result with timing ----
    {
        uint64_t t_end;
        double   elapsed_ms;

        t_end      = SDL_GetPerformanceCounter();
        elapsed_ms = (double)(t_end - t_start) / (double)SDL_GetPerformanceFrequency() * 1000.0;
        SDL_Log("hot-reload: success (%.1f ms)", elapsed_ms);
    }

#if DEV_BUILD
    ++con->reload_count;
    con->reload_toast        = 1.0f; // show "RELOADED" for 1 second
    con->reload_toast_failed = false;
#endif

    return true;
}

// ------------------------------------------------------------------
// Destroy
// ------------------------------------------------------------------

void dtr_console_destroy(dtr_console_t *con)
{
    if (con == NULL) {
        return;
    }

    // Fire sys:quit before any cleanup
    if (con->events != NULL && con->runtime != NULL && con->runtime->ctx != NULL) {
        dtr_event_emit(con->events, "sys:quit", JS_UNDEFINED);
        dtr_event_flush(con->events);
    }

    // Fire sys:cart_unload
    if (con->events != NULL && con->runtime != NULL && con->runtime->ctx != NULL) {
        dtr_event_emit(con->events, "sys:cart_unload", JS_UNDEFINED);
        dtr_event_flush(con->events);
    }

    // Persist before teardown
    dtr_cart_persist_save(con->cart);

    prv_console_cleanup(con);
}

// ------------------------------------------------------------------
// Internal: load cart assets
// ------------------------------------------------------------------

/**
 * \brief           Load a map saved by the editor (map.json) into map slot \p idx
 */
static void prv_load_map_json(dtr_console_t *con, const char *path, int32_t idx)
{
    char            *json;
    size_t           len;
    dtr_map_level_t *level;

    json = (char *)SDL_LoadFile(path, &len);
    if (json == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot read map: %s", path);
        return;
    }
    level = NULL;
    if (!dtr_map_json_parse(con->runtime->ctx,
                            json,
                            len,
                            con->cart->sprites.tile_w,
                            con->cart->sprites.tile_h,
                            &level)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected map: %s", path);
    } else {
        if (level->name[0] == '\0') {
            SDL_snprintf(level->name, sizeof(level->name), "map_%d", (int)idx);
        }
        con->cart->maps[idx] = level;
    }
    SDL_free(json);
}

/**
 * \brief           Load the cart's synth SFX bank or music patterns
 *
 * A file that cannot be read or parsed is skipped with a log message, and
 * whatever the synth already holds stays.
 */
static void prv_load_synth_file(dtr_console_t *con, const char *src, bool music)
{
    char   path[1024];
    char  *json;
    size_t len;
    void  *out;
    bool   loaded;

    if (src[0] == '\0') {
        return;
    }
    if (!prv_validate_asset_path(src, con->cart->base_path, path, sizeof(path))) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected audio path: %s", src);
        return;
    }
    json = (char *)SDL_LoadFile(path, &len);
    if (json == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot read %s", path);
        return;
    }

    loaded = false;
    if (music) {
        out = DTR_MALLOC(sizeof(dtr_synth_pattern_t) * DTR_SYNTH_MAX_PATTERNS);
        if (out != NULL &&
            dtr_synth_json_parse_music(con->runtime->ctx, json, len, (dtr_synth_pattern_t *)out)) {
            dtr_synth_api_load_music((const dtr_synth_pattern_t *)out);
            loaded = true;
        }
    } else {
        out = DTR_MALLOC(sizeof(dtr_synth_sfx_t) * DTR_SYNTH_MAX_SFX);
        if (out != NULL &&
            dtr_synth_json_parse_sfx(con->runtime->ctx, json, len, (dtr_synth_sfx_t *)out)) {
            dtr_synth_api_load_sfx((const dtr_synth_sfx_t *)out);
            loaded = true;
        }
    }
    if (!loaded) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected %s", path);
    }
    DTR_FREE(out);
    SDL_free(json);
}

static bool prv_load_cart_assets(dtr_console_t *con)
{
    dtr_cart_t *cart;
    char        path_buf[1024];

    cart = con->cart;

    // Sprites: load sheet from PNG or hex file
    if (cart->sprite_sheet_path[0] != '\0') {
        size_t path_len;

        if (!prv_validate_asset_path(
                cart->sprite_sheet_path, cart->base_path, path_buf, sizeof(path_buf))) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                         "Rejected sprite sheet path: %s",
                         cart->sprite_sheet_path);
            goto skip_sprites;
        }
        path_len = SDL_strlen(cart->sprite_sheet_path);

        if (path_len > 4 && SDL_strcmp(cart->sprite_sheet_path + path_len - 4, ".hex") == 0) {
            // Hex-encoded palette-indexed sheet
            size_t hex_len = 0;
            char  *hex     = (char *)SDL_LoadFile(path_buf, &hex_len);

            if (hex != NULL) {
                dtr_gfx_load_sheet_hex(con->graphics,
                                       hex,
                                       hex_len,
                                       cart->sprites.sheet_w,
                                       cart->sprites.sheet_h,
                                       cart->sprites.tile_w,
                                       cart->sprites.tile_h);
                SDL_free(hex);
            }
        } else {
            // PNG → RGBA → quantise to palette sheet
            int32_t w = 0;
            int32_t h = 0;

            DTR_FREE(cart->sprite_rgba);
            cart->sprite_rgba = NULL;

            cart->sprite_rgba   = dtr_import_png(path_buf, &w, &h);
            cart->sprite_rgba_w = w;
            cart->sprite_rgba_h = h;

            if (cart->sprite_rgba != NULL) {
                dtr_gfx_load_sheet(con->graphics,
                                   cart->sprite_rgba,
                                   cart->sprite_rgba_w,
                                   cart->sprite_rgba_h,
                                   cart->sprites.tile_w,
                                   cart->sprites.tile_h);
            }
        }
    }

skip_sprites:

    // Sprite flags: load from hex if configured
    if (cart->sprite_flags_path[0] != '\0') {
        size_t flags_len = 0;
        char  *flags_hex;

        if (!prv_validate_asset_path(
                cart->sprite_flags_path, cart->base_path, path_buf, sizeof(path_buf))) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                         "Rejected sprite flags path: %s",
                         cart->sprite_flags_path);
            goto skip_flags;
        }
        flags_hex = (char *)SDL_LoadFile(path_buf, &flags_len);
        if (flags_hex != NULL) {
            dtr_gfx_load_flags_hex(con->graphics, flags_hex, flags_len);
            SDL_free(flags_hex);
        }
    }

skip_flags:

    // Maps: the editor's map.json format
    for (int32_t idx = 0; idx < cart->map_count; ++idx) {
        const char *src;
        size_t      src_len;

        src     = cart->map_paths[idx];
        src_len = SDL_strlen(src);

        // Validate and build full path
        if (!prv_validate_asset_path(src, cart->base_path, path_buf, sizeof(path_buf))) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected map path: %s", src);
            continue;
        }

        if (src_len > 5 && SDL_strcmp(src + src_len - 5, ".json") == 0) {
            prv_load_map_json(con, path_buf, idx);
        } else {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Unsupported map format: %s", src);
        }
    }

    // Synth SFX bank and music: the editor's sfx.json and music.json
    prv_load_synth_file(con, cart->synth_sfx_path, false);
    prv_load_synth_file(con, cart->synth_music_path, true);

    // SFX files
    for (int32_t idx = 0; idx < cart->sfx_count; ++idx) {
        if (cart->sfx_paths[idx][0] != '\0') {
            size_t   len;
            uint8_t *data;

            if (!prv_validate_asset_path(
                    cart->sfx_paths[idx], cart->base_path, path_buf, sizeof(path_buf))) {
                SDL_LogError(
                    SDL_LOG_CATEGORY_APPLICATION, "Rejected sfx path: %s", cart->sfx_paths[idx]);
                continue;
            }
            data = (uint8_t *)SDL_LoadFile(path_buf, &len);
            if (data != NULL) {
                dtr_audio_load_sfx(con->audio, data, len);
                SDL_free(data);
            } else {
                SDL_Log("Failed to load sfx: %s", path_buf);
            }
        }
    }

    // Music files
    for (int32_t idx = 0; idx < cart->music_count; ++idx) {
        if (cart->music_paths[idx][0] != '\0') {
            size_t   len;
            uint8_t *data;

            if (!prv_validate_asset_path(
                    cart->music_paths[idx], cart->base_path, path_buf, sizeof(path_buf))) {
                SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                             "Rejected music path: %s",
                             cart->music_paths[idx]);
                continue;
            }
            data = (uint8_t *)SDL_LoadFile(path_buf, &len);
            if (data != NULL) {
                dtr_audio_load_music(con->audio, data, len);
                SDL_free(data);
            } else {
                SDL_Log("Failed to load music: %s", path_buf);
            }
        }
    }

    // JS source code
    if (cart->code == NULL && cart->code_path[0] != '\0') {
        size_t len;

        if (!prv_validate_asset_path(
                cart->code_path, cart->base_path, path_buf, sizeof(path_buf))) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected code path: %s", cart->code_path);
            return true;
        }
        cart->code = (char *)SDL_LoadFile(path_buf, &len);
        if (cart->code != NULL) {
            cart->code_len = len;
        } else {
            SDL_Log("Failed to load code: %s", path_buf);
        }
    }

    return true;
}

// ------------------------------------------------------------------
// Asset hot reload
// ------------------------------------------------------------------

bool dtr_console_reload_assets(dtr_console_t *con)
{
    uint64_t t_start;
    uint64_t t_end;
    double   elapsed_ms;

    if (con == NULL || con->cart == NULL) {
        return false;
    }

    t_start = SDL_GetPerformanceCounter();

    // Stop all playback before clearing audio assets (prevents use-after-free)
    if (con->audio != NULL) {
        dtr_sfx_stop(con->audio, -1);
        dtr_synth_music_stop();
        dtr_mus_stop(con->audio, 0);
        dtr_audio_clear_music(con->audio);
        dtr_audio_clear_sfx(con->audio);
    }

    // Free existing map data to avoid leaks
    for (int32_t idx = 0; idx < con->cart->map_count; ++idx) {
        dtr_cart_free_map(con->cart, idx);
    }

    prv_load_cart_assets(con);

#if DEV_BUILD
    prv_refresh_watch_mtimes(con);
#endif

    t_end      = SDL_GetPerformanceCounter();
    elapsed_ms = (double)(t_end - t_start) / (double)SDL_GetPerformanceFrequency() * 1000.0;
    SDL_Log("asset-reload: success (%.1f ms)", elapsed_ms);

    if (con->events != NULL) {
        dtr_event_emit(con->events, "sys:assets_reloaded", JS_UNDEFINED);
        dtr_event_flush(con->events);
    }

    return true;
}

/**
 * \brief           Convert the framebuffer to the screen texture and present.
 */
static void prv_present_frame(dtr_console_t *con)
{
    void     *locked;
    int       pitch;
    int32_t   row_bytes;
    size_t    count;
    uint32_t *dst;

    row_bytes = con->fb_width * (int32_t)sizeof(uint32_t);
    count     = (size_t)con->fb_width * (size_t)con->fb_height;
    if (SDL_LockTexture(con->screen_tex, NULL, &locked, &pitch)) {
        // Render straight into the texture when its rows are contiguous
        dst = (pitch == row_bytes) ? (uint32_t *)locked : con->graphics->pixels;

        dtr_gfx_flip_to(con->graphics, dst);
        dtr_gfx_rgba_to_argb(dst, count);

        if (dst != (uint32_t *)locked) {
            for (int32_t y = 0; y < con->fb_height; ++y) {
                SDL_memcpy((uint8_t *)locked + (ptrdiff_t)y * pitch,
                           dst + (ptrdiff_t)y * con->fb_width,
                           (size_t)row_bytes);
            }
        }
        SDL_UnlockTexture(con->screen_tex);
    }

    SDL_RenderClear(con->renderer);
    SDL_RenderTexture(con->renderer, con->screen_tex, NULL, NULL);
    SDL_RenderPresent(con->renderer);
}

// ------------------------------------------------------------------
// Internal: pause overlay
// ------------------------------------------------------------------

static void prv_render_pause_overlay(dtr_console_t *con)
{
    dtr_graphics_t *gfx;
    int32_t         center_x;
    int32_t         center_y;

    gfx = con->graphics;

    // Dim the existing framebuffer
    for (int32_t idx = 0; idx < con->fb_width * con->fb_height; ++idx) {
        gfx->framebuffer[idx] = 0; // Black fill
    }

    center_x = con->fb_width / 2 - 16;
    center_y = con->fb_height / 2 - 3;
    dtr_gfx_print(gfx, "PAUSED", center_x, center_y, 7);

    prv_present_frame(con);
}

// ------------------------------------------------------------------
// Internal: error overlay
// ------------------------------------------------------------------

static void prv_render_error_overlay(dtr_console_t *con)
{
    dtr_graphics_t *gfx;
    char            line_buf[64];
    const char     *msg;
    int32_t         y_pos;
    int32_t         max_chars;

    gfx = con->graphics;

    // Black background
    SDL_memset(gfx->framebuffer, 0, (size_t)con->fb_width * (size_t)con->fb_height);

    // Red header bar
    dtr_gfx_rectfill(gfx, 0, 0, con->fb_width - 1, 10, 8);
    dtr_gfx_print(gfx, "RUNTIME ERROR", 2, 2, 7);

    // Line number (right-aligned in header)
    if (con->runtime->error_line > 0) {
        int32_t tw;

        SDL_snprintf(line_buf, sizeof(line_buf), "line %d", con->runtime->error_line);
        tw = dtr_gfx_text_width(gfx, line_buf);
        dtr_gfx_print(gfx, line_buf, con->fb_width - tw - 2, 2, 7);
    }

    // Word-wrapped error message
    max_chars = (con->fb_width - 4) / 4; // 4px per char in default font
    if (max_chars < 1) {
        max_chars = 1;
    }

    msg   = con->runtime->error_msg;
    y_pos = 14;

    while (*msg != '\0' && y_pos < con->fb_height - 8) {
        char    wrap_buf[256];
        int32_t len;
        int32_t chunk;

        len = (int32_t)SDL_strlen(msg);

        // Find newline within range
        chunk = (len < max_chars) ? len : max_chars;
        {
            int32_t ci;

            for (ci = 0; ci < chunk; ++ci) {
                if (msg[ci] == '\n') {
                    chunk = ci;
                    break;
                }
            }
        }

        if (chunk > (int32_t)(sizeof(wrap_buf) - 1)) {
            chunk = (int32_t)(sizeof(wrap_buf) - 1);
        }
        SDL_memcpy(wrap_buf, msg, (size_t)chunk);
        wrap_buf[chunk] = '\0';

        dtr_gfx_print(gfx, wrap_buf, 2, y_pos, 7);
        y_pos += 7;

        msg += chunk;
        if (*msg == '\n') {
            ++msg;
        }
    }

    // Hint at bottom
#ifdef __EMSCRIPTEN__
    dtr_gfx_print(gfx, "Ctrl+C copy", 2, con->fb_height - 8, 6);
#elif DEV_BUILD
    dtr_gfx_print(gfx, "Ctrl+C copy  F5 retry", 2, con->fb_height - 8, 6);
#else
    dtr_gfx_print(gfx, "Ctrl+C copy", 2, con->fb_height - 8, 6);
#endif

    prv_present_frame(con);
}
