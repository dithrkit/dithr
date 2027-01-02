/**
 * \file            sys_api.c
 * \brief           JS sys namespace — system info, timing, debug
 */

#include "../audio.h"
#include "../cart.h"
#include "../cart_fs.h"
#include "../cart_zip.h"
#include "../graphics.h"
#include "../host.h"
#include "../input.h"
#include "api_common.h"

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#endif

// ------------------------------------------------------------------
// Timing
// ------------------------------------------------------------------

static JSValue js_sys_time(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewFloat64(ctx, (double)dtr_api_get_console(ctx)->time);
}

static JSValue js_sys_delta(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewFloat64(ctx, (double)dtr_api_get_console(ctx)->delta);
}

static JSValue js_sys_frame(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewFloat64(ctx, (double)dtr_api_get_console(ctx)->frame_count);
}

static JSValue js_sys_fps(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    (void)argc;
    (void)argv;
    con = dtr_api_get_console(ctx);
    return JS_NewFloat64(ctx, 1.0 / (con->delta > 0.0f ? con->delta : 0.016f));
}

static JSValue
js_sys_target_fps(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewInt32(ctx, dtr_api_get_console(ctx)->target_fps);
}

static JSValue
js_sys_set_target_fps(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t fps;

    (void)this_val;
    fps = dtr_api_opt_int(ctx, argc, argv, 0, CONSOLE_TARGET_FPS);
    if (fps < 1) {
        fps = 1;
    }
    if (fps > 240) {
        fps = 240;
    }
    dtr_api_get_console(ctx)->target_fps = fps;
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// Fixed-update timing
// ------------------------------------------------------------------

static JSValue
js_sys_fixed_delta(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewFloat64(ctx, (double)dtr_api_get_console(ctx)->fixed_dt);
}

static JSValue
js_sys_target_ups(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    (void)argc;
    (void)argv;
    con = dtr_api_get_console(ctx);
    return JS_NewInt32(ctx, (int32_t)(1.0f / con->fixed_dt + 0.5f));
}

static JSValue
js_sys_set_target_ups(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t ups;

    (void)this_val;
    ups = dtr_api_opt_int(ctx, argc, argv, 0, CONSOLE_TARGET_FPS);
    if (ups < 15) {
        ups = 15;
    }
    if (ups > 240) {
        ups = 240;
    }
    dtr_api_get_console(ctx)->fixed_dt = 1.0f / (float)ups;
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// Display info
// ------------------------------------------------------------------

static JSValue js_sys_width(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewInt32(ctx, dtr_api_get_console(ctx)->fb_width);
}

static JSValue js_sys_height(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewInt32(ctx, dtr_api_get_console(ctx)->fb_height);
}

// ------------------------------------------------------------------
// Identity
// ------------------------------------------------------------------

static JSValue js_sys_version(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewString(ctx, CONSOLE_VERSION);
}

static JSValue js_sys_platform(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
#if defined(__EMSCRIPTEN__)
    return JS_NewString(ctx, "web");
#elif defined(_WIN32)
    return JS_NewString(ctx, "windows");
#elif defined(__APPLE__)
    return JS_NewString(ctx, "macos");
#elif defined(__linux__)
    return JS_NewString(ctx, "linux");
#else
    return JS_NewString(ctx, "unknown");
#endif
}

/** The languages the player's system is set to, the preferred one first: `["fr-CA", "en"]` */
static JSValue js_sys_locales(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    SDL_Locale **locales;
    JSValue      arr;
    uint32_t     count;

    (void)this_val;
    (void)argc;
    (void)argv;

    arr     = JS_NewArray(ctx);
    locales = SDL_GetPreferredLocales(NULL);
    count   = 0;
    for (int32_t idx = 0; locales != NULL && locales[idx] != NULL; ++idx) {
        const char *language = locales[idx]->language;
        const char *country  = locales[idx]->country;
        char        tag[128];

        // SDL gives one without a language for a comma at the end
        if (language == NULL || language[0] == '\0') {
            continue;
        }
        if (country != NULL && country[0] != '\0') {
            SDL_snprintf(tag, sizeof(tag), "%s-%s", language, country);
        } else {
            SDL_strlcpy(tag, language, sizeof(tag));
        }
        JS_SetPropertyUint32(ctx, arr, count, JS_NewString(ctx, tag));
        ++count;
    }
    SDL_free((void *)locales);
    return arr;
}

// ------------------------------------------------------------------
// Logging
// ------------------------------------------------------------------

static JSValue js_sys_log(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *msg;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }

    msg = JS_ToCString(ctx, argv[0]);
    if (msg != NULL) {
        SDL_Log("[cart] %s", msg);
#if DEV_BUILD
        dtr_host_log(dtr_api_get_console(ctx)->host, dtr_api_get_console(ctx), DTR_DEV_INFO, msg);
#endif
        JS_FreeCString(ctx, msg);
    }
    return JS_UNDEFINED;
}

static JSValue js_sys_warn(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *msg;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }

    msg = JS_ToCString(ctx, argv[0]);
    if (msg != NULL) {
        SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "[cart] %s", msg);
#if DEV_BUILD
        dtr_host_log(
            dtr_api_get_console(ctx)->host, dtr_api_get_console(ctx), DTR_DEV_WARNING, msg);
#endif
        JS_FreeCString(ctx, msg);
    }
    return JS_UNDEFINED;
}

static JSValue js_sys_error(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *msg;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }

    msg = JS_ToCString(ctx, argv[0]);
    if (msg != NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "[cart] %s", msg);
#if DEV_BUILD
        dtr_host_log(dtr_api_get_console(ctx)->host, dtr_api_get_console(ctx), DTR_DEV_ERROR, msg);
#endif
        JS_FreeCString(ctx, msg);
    }
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// Lifecycle
// ------------------------------------------------------------------

static JSValue js_sys_quit(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    dtr_api_get_console(ctx)->running = false;
    return JS_UNDEFINED;
}

static JSValue js_sys_restart(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    (void)argc;
    (void)argv;
    con          = dtr_api_get_console(ctx);
    con->restart = true;
    con->running = false;
    return JS_UNDEFINED;
}

#ifndef __EMSCRIPTEN__
/**
 * \brief           Whether a program controls the window it is shown in: the
 *                  main program, or one in a window of its own
 *
 * Other programs (the game in the editor's panel) may not change the window,
 * so their refused requests are not errors.
 */
static bool prv_owns_window(const dtr_console_t *con)
{
    int32_t index;

    if (con->host == NULL) {
        return false;
    }
    index = dtr_host_program_index(con->host, con);
    return index == DTR_HOST_MAIN ||
           (index > DTR_HOST_MAIN && con->host->programs[index].window != NULL);
}
#endif

static JSValue
js_sys_fullscreen(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    if (dtr_api_has_arg(argc, argv, 0)) {
        dtr_api_warn_old(ctx, DTR_OLD_FULLSCREEN);
    }
    con = dtr_api_get_console(ctx);
    return JS_NewBool(ctx, dtr_host_fullscreen(con->host, con));
}

static JSValue
js_sys_set_fullscreen(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
#ifndef __EMSCRIPTEN__
    dtr_console_t *con;
    bool           fs;

    (void)this_val;
    (void)argc;
    con = dtr_api_get_console(ctx);
    fs  = JS_ToBool(ctx, argv[0]);
    if (!dtr_host_set_fullscreen(con->host, con, fs) && prv_owns_window(con)) {
        SDL_Log("Failed to change fullscreen mode: %s", SDL_GetError());
    }
#else
    (void)this_val;
    (void)ctx;
    (void)argc;
    (void)argv;
#endif
    return JS_UNDEFINED;
}

static JSValue js_sys_vsync(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    if (dtr_api_has_arg(argc, argv, 0)) {
        dtr_api_warn_old(ctx, DTR_OLD_VSYNC);
    }
    con = dtr_api_get_console(ctx);
    return JS_NewBool(ctx, dtr_host_vsync(con->host, con));
}

static JSValue js_sys_set_vsync(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    con = dtr_api_get_console(ctx);
    dtr_host_set_vsync(con->host, con, argc >= 1 && JS_ToBool(ctx, argv[0]) != 0);
    return JS_UNDEFINED;
}

static JSValue
js_sys_window_size(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;
    JSValue        size;
    int32_t        width;
    int32_t        height;

    (void)this_val;
    if (dtr_api_arg_count(argc, argv) > 0) {
        dtr_api_warn_old(ctx, DTR_OLD_WINDOW_SIZE);
    }

    // Without a window, the size cart.json asks for
    con    = dtr_api_get_console(ctx);
    width  = con->cart->display.window_width;
    height = con->cart->display.window_height;
    if (con->host != NULL) {
        dtr_host_window_size(con->host, con, &width, &height);
    }
    size = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, size, "width", JS_NewInt32(ctx, width));
    JS_SetPropertyStr(ctx, size, "height", JS_NewInt32(ctx, height));
    return size;
}

static JSValue
js_sys_set_window_size(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    con = dtr_api_get_console(ctx);
    return JS_NewBool(ctx,
                      dtr_host_set_window_size(con->host,
                                               con,
                                               dtr_api_opt_int(ctx, argc, argv, 0, 0),
                                               dtr_api_opt_int(ctx, argc, argv, 1, 0)));
}

// ------------------------------------------------------------------
// Config / limits
// ------------------------------------------------------------------

static JSValue js_sys_config(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    con = dtr_api_get_console(ctx);

    if (argc >= 1 && JS_IsString(argv[0])) {
        const char *path;
        JSValue     result;

        path   = JS_ToCString(ctx, argv[0]);
        result = JS_UNDEFINED;

        if (path != NULL) {
            if (SDL_strcmp(path, "display.width") == 0) {
                result = JS_NewInt32(ctx, con->cart->display.width);
            } else if (SDL_strcmp(path, "display.height") == 0) {
                result = JS_NewInt32(ctx, con->cart->display.height);
            } else if (SDL_strcmp(path, "display.windowWidth") == 0) {
                result = JS_NewInt32(ctx, con->cart->display.window_width);
            } else if (SDL_strcmp(path, "display.windowHeight") == 0) {
                result = JS_NewInt32(ctx, con->cart->display.window_height);
            } else if (SDL_strcmp(path, "timing.fps") == 0) {
                result = JS_NewInt32(ctx, con->cart->timing.fps);
            } else if (SDL_strcmp(path, "sprites.tileW") == 0) {
                result = JS_NewInt32(ctx, con->cart->sprites.tile_w);
            } else if (SDL_strcmp(path, "sprites.tileH") == 0) {
                result = JS_NewInt32(ctx, con->cart->sprites.tile_h);
            } else if (SDL_strcmp(path, "audio.enabled") == 0) {
                result = JS_NewBool(ctx, con->cart->audio.enabled);
            }
            JS_FreeCString(ctx, path);
        }
        return result;
    }

    // No path: return full config object
    {
        JSValue obj;
        JSValue disp;
        JSValue tim;
        JSValue spr;
        JSValue aud;

        obj  = JS_NewObject(ctx);
        disp = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, disp, "width", JS_NewInt32(ctx, con->cart->display.width));
        JS_SetPropertyStr(ctx, disp, "height", JS_NewInt32(ctx, con->cart->display.height));
        JS_SetPropertyStr(
            ctx, disp, "windowWidth", JS_NewInt32(ctx, con->cart->display.window_width));
        JS_SetPropertyStr(
            ctx, disp, "windowHeight", JS_NewInt32(ctx, con->cart->display.window_height));
        JS_SetPropertyStr(ctx, obj, "display", disp);

        tim = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, tim, "fps", JS_NewInt32(ctx, con->cart->timing.fps));
        JS_SetPropertyStr(ctx, obj, "timing", tim);

        spr = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, spr, "tileW", JS_NewInt32(ctx, con->cart->sprites.tile_w));
        JS_SetPropertyStr(ctx, spr, "tileH", JS_NewInt32(ctx, con->cart->sprites.tile_h));
        JS_SetPropertyStr(ctx, obj, "sprites", spr);

        aud = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, aud, "enabled", JS_NewBool(ctx, con->cart->audio.enabled));
        JS_SetPropertyStr(ctx, obj, "audio", aud);

        return obj;
    }
}

static JSValue js_sys_limit(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *key;
    JSValue     result;
    int32_t     usage;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }

    key    = JS_ToCString(ctx, argv[0]);
    result = JS_UNDEFINED;
    usage  = dtr_usage_find(key);

    if (key != NULL) {
        if (SDL_strcmp(key, "fbWidth") == 0) {
            result = JS_NewInt32(ctx, dtr_api_get_console(ctx)->fb_width);
        } else if (SDL_strcmp(key, "fbHeight") == 0) {
            result = JS_NewInt32(ctx, dtr_api_get_console(ctx)->fb_height);
        } else if (SDL_strcmp(key, "paletteSize") == 0) {
            result = JS_NewInt32(ctx, CONSOLE_PALETTE_SIZE);
        } else if (SDL_strcmp(key, "maxSprites") == 0) { // NOLINT(bugprone-branch-clone)
            result = JS_NewInt32(ctx, CONSOLE_MAX_SPRITES);
        } else if (SDL_strcmp(key, "maxMaps") == 0) { // NOLINT(bugprone-branch-clone)
            result = JS_NewInt32(ctx, CONSOLE_MAX_MAPS);
        } else if (SDL_strcmp(key, "maxMapSize") == 0) {
            result = JS_NewInt32(ctx, CONSOLE_MAX_MAP_SIZE);
        } else if (SDL_strcmp(key, "maxMapLayers") == 0) {
            result = JS_NewInt32(ctx, CONSOLE_MAX_MAP_LAYERS);
        } else if (SDL_strcmp(key, "maxMapObjects") == 0) { // NOLINT(bugprone-branch-clone)
            result = JS_NewInt32(ctx, CONSOLE_MAX_MAP_OBJECTS);
        } else if (SDL_strcmp(key, "maxScenes") == 0) { // NOLINT(bugprone-branch-clone)
            result = JS_NewInt32(ctx, CONSOLE_MAX_SCENES);
        } else if (SDL_strcmp(key, "maxFonts") == 0) {
            result = JS_NewInt32(ctx, CONSOLE_MAX_FONTS);
        } else if (SDL_strcmp(key, "maxFontSize") == 0) {
            result = JS_NewInt32(ctx, CONSOLE_MAX_FONT_SIZE);
        } else if (SDL_strcmp(key, "maxFontLetters") == 0) { // NOLINT(bugprone-branch-clone)
            result = JS_NewInt32(ctx, CONSOLE_MAX_FONT_LETTERS);
        } else if (SDL_strcmp(key, "maxChannels") == 0) {
            result = JS_NewInt32(ctx, DTR_SYNTH_CHANNELS);
        } else if (usage >= 0 && usage != DTR_USAGE_HEAP) {
            // The pools sys.usage counts: draw commands, tweens, particles, saved names, bytes
            result = JS_NewInt32(
                ctx,
                (int32_t)dtr_console_usage_limit(dtr_api_get_console(ctx), (dtr_usage_key_t)usage));
        } else if (SDL_strcmp(key, "jsHeapMB") == 0) {
            result = JS_NewInt32(ctx, CONSOLE_JS_HEAP_MB);
        } else if (SDL_strcmp(key, "jsStackKB") == 0) {
            result = JS_NewInt32(ctx, CONSOLE_JS_STACK_KB);
        }
        JS_FreeCString(ctx, key);
    }
    return result;
}

/*
 * sys.usage(key): { now, most, limit } for a limit the game uses while it runs,
 * by the name sys.limit takes for it, or undefined. The limit of "jsHeapMB" is
 * the cart's own, where sys.limit gives the engine's default. `most` is the most since the
 * game started, or since its code was last reloaded; past `limit` when
 * something was refused or dropped. Memory ("jsHeapMB", in MiB, of the
 * cart's runtime.memoryLimitMB) is measured on the call, which walks all the
 * game holds: not a call for every frame.
 */
static JSValue js_sys_usage(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t           *con;
    const dtr_usage_count_t *count;
    const char              *name;
    int32_t                  key;
    JSValue                  out;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    name = JS_ToCString(ctx, argv[0]);
    if (name == NULL) {
        return JS_EXCEPTION;
    }
    key = dtr_usage_find(name);
    JS_FreeCString(ctx, name);
    if (key < 0) {
        return JS_UNDEFINED;
    }
    con = dtr_api_get_console(ctx);
    if (key == DTR_USAGE_HEAP) {
        dtr_console_measure_heap(con);
    }
    count = &con->usage.counts[key];
    out   = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, out, "now", JS_NewFloat64(ctx, count->now));
    JS_SetPropertyStr(ctx, out, "most", JS_NewFloat64(ctx, count->most));
    JS_SetPropertyStr(
        ctx, out, "limit", JS_NewFloat64(ctx, dtr_console_usage_limit(con, (dtr_usage_key_t)key)));
    return out;
}

// ------------------------------------------------------------------
// Master volume
// ------------------------------------------------------------------

static JSValue js_sys_volume(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_has_arg(argc, argv, 0)) {
        dtr_api_warn_old(ctx, DTR_OLD_SYS_VOLUME);
    }
    return JS_NewFloat64(ctx, (double)dtr_audio_get_master_volume(dtr_api_get_console(ctx)->audio));
}

static JSValue
js_sys_set_volume(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_has_arg(argc, argv, 0)) {
        dtr_audio_set_master_volume(dtr_api_get_console(ctx)->audio,
                                    (float)dtr_api_opt_float(ctx, argc, argv, 0, 1.0));
    }
    return JS_UNDEFINED;
}

// ---- Function list ----------------------------------------------------

static JSValue js_sys_perf(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;
    JSValue        obj;
    JSValue        markers;

    (void)this_val;
    (void)argc;
    (void)argv;
    con = dtr_api_get_console(ctx);

    obj = JS_NewObject(ctx);
    JS_SetPropertyStr(
        ctx, obj, "cpu", JS_NewFloat64(ctx, (double)(con->delta * (float)con->target_fps)));
    JS_SetPropertyStr(ctx, obj, "fixedUpdateMs", JS_NewFloat64(ctx, (double)con->fixed_update_ms));
    JS_SetPropertyStr(ctx, obj, "updateMs", JS_NewFloat64(ctx, (double)con->update_ms));
    JS_SetPropertyStr(ctx, obj, "drawMs", JS_NewFloat64(ctx, (double)con->draw_ms));
    JS_SetPropertyStr(
        ctx, obj, "fps", JS_NewFloat64(ctx, 1.0 / (con->delta > 0.0f ? con->delta : 0.016f)));
    JS_SetPropertyStr(ctx, obj, "frame", JS_NewFloat64(ctx, (double)con->frame_count));

    markers = JS_NewObject(ctx);
    for (int32_t i = 0; i < con->perf_marker_count; ++i) {
        if (!con->perf_markers[i].active) {
            JS_SetPropertyStr(ctx,
                              markers,
                              con->perf_markers[i].label,
                              JS_NewFloat64(ctx, (double)con->perf_markers[i].elapsed_ms));
        }
    }
    JS_SetPropertyStr(ctx, obj, "markers", markers);
    return obj;
}

// ------------------------------------------------------------------
// Perf markers
// ------------------------------------------------------------------

static JSValue
js_sys_perf_begin(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;
    const char    *label;
    int32_t        idx;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }

    con   = dtr_api_get_console(ctx);
    label = JS_ToCString(ctx, argv[0]);
    if (label == NULL) {
        return JS_UNDEFINED;
    }

    // Reuse existing slot with the same label, or allocate a new one
    idx = -1;
    for (int32_t i = 0; i < con->perf_marker_count; ++i) {
        if (SDL_strcmp(con->perf_markers[i].label, label) == 0) {
            idx = i;
            break;
        }
    }
    if (idx < 0) {
        if (con->perf_marker_count >= CONSOLE_MAX_PERF_MARKERS) {
            JS_FreeCString(ctx, label);
            return JS_UNDEFINED;
        }
        idx = con->perf_marker_count++;
        SDL_strlcpy(con->perf_markers[idx].label, label, CONSOLE_PERF_LABEL_LEN);
    }
    JS_FreeCString(ctx, label);

    con->perf_markers[idx].start      = SDL_GetPerformanceCounter();
    con->perf_markers[idx].elapsed_ms = 0.0f;
    con->perf_markers[idx].active     = true;
    return JS_UNDEFINED;
}

static JSValue js_sys_perf_end(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;
    const char    *label;
    uint64_t       now;
    double         freq;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }

    con   = dtr_api_get_console(ctx);
    label = JS_ToCString(ctx, argv[0]);
    if (label == NULL) {
        return JS_UNDEFINED;
    }

    now  = SDL_GetPerformanceCounter();
    freq = (double)SDL_GetPerformanceFrequency();

    for (int32_t i = 0; i < con->perf_marker_count; ++i) {
        if (SDL_strcmp(con->perf_markers[i].label, label) == 0 && con->perf_markers[i].active) {
            con->perf_markers[i].elapsed_ms =
                (float)((double)(now - con->perf_markers[i].start) / freq * 1000.0);
            con->perf_markers[i].active = false;
            JS_FreeCString(ctx, label);
            return JS_NewFloat64(ctx, (double)con->perf_markers[i].elapsed_ms);
        }
    }

    JS_FreeCString(ctx, label);
    return JS_UNDEFINED;
}

static JSValue
js_sys_text_input(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;
    bool           enabled;

    (void)this_val;
    con     = dtr_api_get_console(ctx);
    enabled = dtr_api_has_arg(argc, argv, 0) ? JS_ToBool(ctx, argv[0]) : true;

    dtr_host_text_input(con->host, con, enabled);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// Clipboard
// ------------------------------------------------------------------

#if !defined(__EMSCRIPTEN__)
/*
 * True in the frame the player presses V with Ctrl or Cmd held: the paste
 * shortcut. A cart can't set key state, so this is the player asking for a
 * paste. Holding the keys down is one paste, not one per frame.
 */
static bool prv_paste_pressed(dtr_console_t *con)
{
    if (con->keys == NULL || !dtr_key_btnp(con->keys, DTR_KEY_V)) {
        return false;
    }
    return dtr_key_btn(con->keys, DTR_KEY_LCTRL) || dtr_key_btn(con->keys, DTR_KEY_RCTRL) ||
           dtr_key_btn(con->keys, DTR_KEY_LGUI) || dtr_key_btn(con->keys, DTR_KEY_RGUI);
}
#endif

/*
 * A cart reads the system clipboard only in the frame the player presses the
 * paste shortcut; at any other time it gets back the text it last set itself. The
 * editor always reads the system clipboard. On the web the browser's
 * clipboard is never read.
 */
static JSValue
js_sys_clipboard_get(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    (void)argc;
    (void)argv;
    con = dtr_api_get_console(ctx);
#if !defined(__EMSCRIPTEN__)
    if (con->is_editor || prv_paste_pressed(con)) {
        char   *text;
        JSValue result;

        text = SDL_GetClipboardText();
        if (text == NULL) {
            return JS_NewString(ctx, "");
        }
        result = JS_NewString(ctx, text);
        SDL_free(text);
        return result;
    }
#endif
    return JS_NewString(ctx, con->clipboard != NULL ? con->clipboard : "");
}

#ifdef __EMSCRIPTEN__
/*
 * SDL has no clipboard in a browser, so the text goes to the page's own. A browser
 * takes it only after a press, and a finger that is still down is not one yet, nor does
 * every browser take it outside the event of a press, while a cart runs in a frame.
 * What is not taken waits up to 2 seconds for the next release of a key, a button or a
 * finger, the end of the press that the cart answers. Nothing here reads the clipboard.
 */
// clang-format off
EM_JS(void, prv_web_clipboard_set, (const char *text), {
    if (!navigator.clipboard) return;
    var flush = function () {
        var waiting = Module.dtrClipboard;
        if (!waiting) return;
        if (performance.now() > waiting.until) {
            Module.dtrClipboard = null;
            return;
        }
        if (navigator.userActivation && !navigator.userActivation.isActive) return;
        navigator.clipboard.writeText(waiting.text).then(
            function () { if (Module.dtrClipboard === waiting) Module.dtrClipboard = null; },
            function () {});
    };
    if (Module.dtrClipboard === undefined) {
        ['pointerup', 'touchend', 'keyup'].forEach(function (type) {
            window.addEventListener(type, flush, true);
        });
    }
    Module.dtrClipboard = { text: UTF8ToString(text), until: performance.now() + 2000 };
    flush();
})
// clang-format on
#endif

static JSValue
js_sys_clipboard_set(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;
    const char    *text;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    con  = dtr_api_get_console(ctx);
    text = JS_ToCString(ctx, argv[0]);
    if (text != NULL) {
#ifdef __EMSCRIPTEN__
        prv_web_clipboard_set(text);
#else
        SDL_SetClipboardText(text);
#endif
        SDL_free(con->clipboard);
        con->clipboard = SDL_strdup(text);
        JS_FreeCString(ctx, text);
    }
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// File I/O (sandboxed to cart directory)
// ------------------------------------------------------------------

/**
 * \brief           Resolve a relative path against the cart base, if it stays
 *                  within the sandbox (dtr_cart_fs_resolve_for): no links, and
 *                  for a game's write or delete, not a protected name
 * \return          true if the resolved path is safe; full is populated.
 */
static bool prv_resolve_sandboxed(JSContext           *ctx,
                                  const char          *rel,
                                  dtr_cart_fs_access_t access,
                                  char                *full,
                                  size_t               full_size)
{
    dtr_console_t *con = dtr_api_get_console(ctx);

    return dtr_cart_fs_resolve_for(con->cart, rel, access, con->is_editor, full, full_size);
}

/**
 * \brief           The exception for a path prv_resolve_sandboxed refused: a protected
 *                  name when the path itself is fine, else one outside the cart
 */
static JSValue prv_throw_refused(JSContext *ctx, const char *what, const char *rel)
{
    dtr_console_t *con = dtr_api_get_console(ctx);

    if (dtr_cart_fs_path_ok(rel) && dtr_cart_fs_no_links(con->cart->base_path, rel) &&
        !con->is_editor && !dtr_cart_fs_write_ok(con->cart, rel)) {
        return JS_ThrowRangeError(ctx, "%s: a game may not change that file", what);
    }
    return JS_ThrowRangeError(ctx, "%s: path outside cart directory", what);
}

static JSValue js_sys_read_file(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *rel;
    void       *data;
    size_t      len;
    JSValue     result;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    rel = JS_ToCString(ctx, argv[0]);
    if (rel == NULL) {
        return JS_UNDEFINED;
    }

    if (!dtr_cart_fs_path_ok(rel)) {
        JS_FreeCString(ctx, rel);
        return JS_ThrowRangeError(ctx, "readFile: path outside cart directory");
    }
    data = dtr_cart_fs_load(dtr_api_get_console(ctx)->cart, DTR_CART_FS_CART, rel, &len);
    JS_FreeCString(ctx, rel);
    if (data == NULL) {
        return JS_UNDEFINED;
    }

    result = JS_NewStringLen(ctx, (const char *)data, len);
    SDL_free(data);
    return result;
}

JSValue
dtr_api_save_file(JSContext *ctx, const char *what, const char *rel, const char *text, size_t len)
{
    dtr_console_t *con = dtr_api_get_console(ctx);
    char           full[1024];

    if (!prv_resolve_sandboxed(ctx, rel, DTR_CART_FS_WRITE, full, sizeof(full))) {
        return prv_throw_refused(ctx, what, rel);
    }
    // A cart file is read-only
    if (dtr_cart_fs_is_archive(con->cart)) {
        return JS_FALSE;
    }
    if (text == NULL) {
        return JS_TRUE;
    }
    if (!dtr_cart_fs_save_atomic(full, text, len)) {
        return JS_FALSE;
    }
#if DEV_BUILD
    // The editor's own save is not a change on disk to tell it about, nor a game's to reload for
    dtr_host_wrote(con->host, con, rel);
    dtr_console_wrote(con, full);
#endif
    return JS_TRUE;
}

static JSValue
js_sys_write_file(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *rel;
    const char *content;
    size_t      content_len;
    JSValue     res;

    (void)this_val;
    if (argc < 2) {
        return JS_FALSE;
    }
    rel = JS_ToCString(ctx, argv[0]);
    if (rel == NULL) {
        return JS_FALSE;
    }
    // Refused before the text is converted, which can run the cart's code
    res = dtr_api_save_file(ctx, "writeFile", rel, NULL, 0);
    if (JS_IsBool(res) && JS_ToBool(ctx, res) == 1) {
        content = JS_ToCStringLen(ctx, &content_len, argv[1]);
        res     = JS_FALSE;
        if (content != NULL) {
            res = dtr_api_save_file(ctx, "writeFile", rel, content, content_len);
            JS_FreeCString(ctx, content);
        }
    }
    JS_FreeCString(ctx, rel);
    return res;
}

static JSValue
js_sys_delete_file(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *rel;
    char        full[1024];
    bool        removed;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }
    rel = JS_ToCString(ctx, argv[0]);
    if (rel == NULL) {
        return JS_FALSE;
    }

    if (!prv_resolve_sandboxed(ctx, rel, DTR_CART_FS_WRITE, full, sizeof(full))) {
        JSValue err = prv_throw_refused(ctx, "deleteFile", rel);

        JS_FreeCString(ctx, rel);
        return err;
    }
    if (dtr_cart_fs_is_archive(dtr_api_get_console(ctx)->cart)) {
        JS_FreeCString(ctx, rel);
        return JS_FALSE;
    }
    removed = SDL_RemovePath(full);
#if DEV_BUILD
    if (removed) {
        dtr_host_wrote(dtr_api_get_console(ctx)->host, dtr_api_get_console(ctx), rel);
        dtr_console_wrote(dtr_api_get_console(ctx), full);
    }
#endif
    JS_FreeCString(ctx, rel);

    return removed ? JS_TRUE : JS_FALSE;
}

/**
 * \brief           List a folder of a cart file, as listFiles and listDirs list one on disk
 * \return          The array, or an exception for an unsafe path
 */
static JSValue prv_list_cart_file(JSContext *ctx, const char *rel, bool dirs_only, const char *what)
{
    char    name[1024];
    char  **items;
    int32_t count;
    JSValue arr;

    name[0] = '\0';
    if (rel[0] != '\0' && !dtr_cart_fs_entry_name(rel, name, sizeof(name))) {
        return JS_ThrowRangeError(ctx, "%s: path outside cart directory", what);
    }
    items = dtr_cart_zip_list(dtr_api_get_console(ctx)->cart->archive, name, dirs_only, &count);
    arr   = JS_NewArray(ctx);
    if (items != NULL) {
        for (int32_t idx = 0; idx < count; ++idx) {
            JS_SetPropertyUint32(ctx, arr, (uint32_t)idx, JS_NewString(ctx, items[idx]));
        }
        SDL_free((void *)items);
    }
    return arr;
}

#define PRV_LIST_MAX_DEPTH 32

typedef struct {
    JSContext *ctx;
    JSValue    arr;
    uint32_t   idx;
    size_t     skip;
    int32_t    depth;
} prv_list_tree_t;

/**
 * \brief           Every entry below a folder, as SDL_GlobDirectory lists them (an entry,
 *                  then what is in it), but never through a link: a linked file or
 *                  folder is left out, so it can't lead out of the cart or loop
 */
static SDL_EnumerationResult
prv_list_tree_cb(void *userdata, const char *dirname, const char *fname)
{
    prv_list_tree_t *ld = (prv_list_tree_t *)userdata;
    char             full[1024];
    SDL_PathInfo     info;

    if (SDL_snprintf(full, sizeof(full), "%s%s", dirname, fname) >= (int)sizeof(full) ||
        dtr_cart_fs_is_link(full)) {
        return SDL_ENUM_CONTINUE;
    }
#ifdef SDL_PLATFORM_WINDOWS
    // SDL gives the folder with \ here; the names a cart gets have / on every system
    for (char *pos = full + ld->skip; *pos != '\0'; ++pos) {
        if (*pos == '\\') {
            *pos = '/';
        }
    }
#endif
    JS_SetPropertyUint32(ld->ctx, ld->arr, ld->idx, JS_NewString(ld->ctx, full + ld->skip));
    ++ld->idx;
    if (ld->depth < PRV_LIST_MAX_DEPTH && SDL_GetPathInfo(full, &info) &&
        info.type == SDL_PATHTYPE_DIRECTORY) {
        ++ld->depth;
        SDL_EnumerateDirectory(full, prv_list_tree_cb, ld);
        --ld->depth;
    }
    return SDL_ENUM_CONTINUE;
}

static JSValue
js_sys_list_files(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char     *rel;
    char            full[1024];
    prv_list_tree_t ld;

    (void)this_val;

    if (!dtr_api_has_arg(argc, argv, 0)) {
        argc = 0;
    }
    rel = "";
    if (argc >= 1) {
        rel = JS_ToCString(ctx, argv[0]);
        if (rel == NULL) {
            return JS_NewArray(ctx);
        }
    }

    if (dtr_cart_fs_is_archive(dtr_api_get_console(ctx)->cart)) {
        JSValue listed = prv_list_cart_file(ctx, rel, false, "listFiles");

        if (argc >= 1) {
            JS_FreeCString(ctx, rel);
        }
        return listed;
    }

    if (rel[0] != '\0') {
        if (!prv_resolve_sandboxed(ctx, rel, DTR_CART_FS_READ, full, sizeof(full))) {
            if (argc >= 1) {
                JS_FreeCString(ctx, rel);
            }
            return JS_ThrowRangeError(ctx, "listFiles: path outside cart directory");
        }
    } else {
        SDL_snprintf(full, sizeof(full), "%s/", dtr_api_get_console(ctx)->cart->base_path);
    }
    if (argc >= 1) {
        JS_FreeCString(ctx, rel);
    }

    ld.ctx   = ctx;
    ld.arr   = JS_NewArray(ctx);
    ld.idx   = 0;
    ld.depth = 0;
    ld.skip  = SDL_strlen(full);
    while (ld.skip > 1 && (full[ld.skip - 1] == '/' || full[ld.skip - 1] == '\\')) {
        --ld.skip;
    }
    // Names are relative to the folder, after the separator
    ++ld.skip;
    SDL_EnumerateDirectory(full, prv_list_tree_cb, &ld);
    return ld.arr;
}

// ------------------------------------------------------------------
// Directory listing
// ------------------------------------------------------------------

typedef struct {
    JSContext *ctx;
    JSValue    arr;
    uint32_t   idx;
} prv_list_dirs_ctx_t;

static SDL_EnumerationResult
prv_list_dirs_cb(void *userdata, const char *dirname, const char *fname)
{
    prv_list_dirs_ctx_t *ld;
    char                 full[1024];
    SDL_PathInfo         info;

    ld = (prv_list_dirs_ctx_t *)userdata;

    SDL_snprintf(full, sizeof(full), "%s%s", dirname, fname);
    if (!dtr_cart_fs_is_link(full) && SDL_GetPathInfo(full, &info) &&
        info.type == SDL_PATHTYPE_DIRECTORY) {
        JS_SetPropertyUint32(ld->ctx, ld->arr, ld->idx, JS_NewString(ld->ctx, fname));
        ++ld->idx;
    }
    return SDL_ENUM_CONTINUE;
}

static JSValue js_sys_list_dirs(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char         *rel;
    char                full[1024];
    prv_list_dirs_ctx_t ld;

    (void)this_val;

    if (!dtr_api_has_arg(argc, argv, 0)) {
        argc = 0;
    }
    rel = "";
    if (argc >= 1) {
        rel = JS_ToCString(ctx, argv[0]);
        if (rel == NULL) {
            return JS_NewArray(ctx);
        }
    }

    if (dtr_cart_fs_is_archive(dtr_api_get_console(ctx)->cart)) {
        JSValue listed = prv_list_cart_file(ctx, rel, true, "listDirs");

        if (argc >= 1) {
            JS_FreeCString(ctx, rel);
        }
        return listed;
    }

    if (rel[0] != '\0') {
        if (!prv_resolve_sandboxed(ctx, rel, DTR_CART_FS_READ, full, sizeof(full))) {
            if (argc >= 1) {
                JS_FreeCString(ctx, rel);
            }
            return JS_ThrowRangeError(ctx, "listDirs: path outside cart directory");
        }
    } else {
        SDL_snprintf(full, sizeof(full), "%s/", dtr_api_get_console(ctx)->cart->base_path);
    }
    if (argc >= 1) {
        JS_FreeCString(ctx, rel);
    }

    ld.ctx = ctx;
    ld.arr = JS_NewArray(ctx);
    ld.idx = 0;

    SDL_EnumerateDirectory(full, prv_list_dirs_cb, &ld);
    return ld.arr;
}

// ------------------------------------------------------------------
// Built-in FPS widget
// ------------------------------------------------------------------

#define FPS_HIST_LEN 50

// The label counts frames over windows this long, and changes only between them
#define FPS_LABEL_WINDOW 1.0f

static JSValue js_sys_draw_fps(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t    *con;
    dtr_graphics_t   *g;
    float             cur_dt;
    float             target;
    int32_t           wx;
    int32_t           wy;
    int32_t           ww;
    int32_t           gh;
    dtr_font_family_t font_family;
    dtr_font_size_t   font_size;
    uint8_t           font_style;
    char              buf[16];

    const dtr_cart_font_t *cart_font;

    (void)this_val;
    (void)argc;
    (void)argv;
    con = dtr_api_get_console(ctx);

    /*
     * Frames per second over the recent past: the inverse of the average frame
     * time. Averaging 1 / delta instead reads high whenever frames differ in
     * length, as 60 fps does on a 144 Hz display (2 and 3 refreshes a frame).
     */
    cur_dt = con->delta > 0.0f ? con->delta : 1.0f / 60.0f;
    con->frame_time_smooth += (cur_dt - con->frame_time_smooth) * 0.03f;
    con->fps_smooth                     = 1.0f / con->frame_time_smooth;
    con->fps_history[con->fps_hist_idx] = con->fps_smooth;
    con->fps_hist_idx                   = (con->fps_hist_idx + 1) % FPS_HIST_LEN;

    // The label: frames counted over the last second, so it holds still between
    con->fps_window_time += cur_dt;
    ++con->fps_window_frames;
    if (con->fps_window_time >= FPS_LABEL_WINDOW) {
        con->fps_label         = (float)con->fps_window_frames / con->fps_window_time;
        con->fps_window_time   = 0.0f;
        con->fps_window_frames = 0;
    }

    // Drawn on the engine's overlay, in screen space and its own colours
    g = dtr_gfx_overlay(con->graphics);
    if (g == NULL) {
        return JS_UNDEFINED;
    }

    target = (float)con->target_fps;
    wx     = con->fb_width - FPS_HIST_LEN - 4;
    wy     = 0;
    ww     = FPS_HIST_LEN + 4;
    gh     = 16;

    // Background
    dtr_gfx_rectfill(g, wx, wy, wx + ww - 1, wy + 8 + gh + 1, DTR_OVERLAY_BLACK);

    // FPS label, in the plain xs font whatever the editor draws its interface in
    SDL_snprintf(buf, sizeof(buf), "%d FPS", (int32_t)(con->fps_label + 0.5f));
    font_family = g->font_family;
    font_size   = g->font_size;
    font_style  = g->font_style;
    cart_font   = g->cart_font;
    dtr_gfx_font_size(g, DTR_FONT_SIZE_XS);
    dtr_gfx_print(g, buf, wx + 2, wy + 1, DTR_OVERLAY_WHITE);
    g->font_family = font_family;
    g->font_size   = font_size;
    g->font_style  = font_style;
    g->cart_font   = cart_font;

    // Graph border
    dtr_gfx_rect(g, wx + 1, wy + 8, wx + ww - 2, wy + 8 + gh, DTR_OVERLAY_DARK_GREY);

    // Graph lines
    for (int32_t idx = 1; idx < FPS_HIST_LEN; ++idx) {
        int32_t i0;
        int32_t i1;
        float   v0;
        float   v1;
        int32_t y0;
        int32_t y1;
        uint8_t clr;

        i0 = (con->fps_hist_idx + idx - 1) % FPS_HIST_LEN;
        i1 = (con->fps_hist_idx + idx) % FPS_HIST_LEN;

        v0 = con->fps_history[i0] / target;
        v1 = con->fps_history[i1] / target;
        if (v0 < 0.0f) {
            v0 = 0.0f;
        }
        if (v0 > 1.0f) {
            v0 = 1.0f;
        }
        if (v1 < 0.0f) {
            v1 = 0.0f;
        }
        if (v1 > 1.0f) {
            v1 = 1.0f;
        }

        y0  = wy + 8 + gh - 1 - (int32_t)(v0 * (float)(gh - 2));
        y1  = wy + 8 + gh - 1 - (int32_t)(v1 * (float)(gh - 2));
        clr = v1 > 0.9f ? DTR_OVERLAY_GREEN : v1 > 0.5f ? DTR_OVERLAY_ORANGE : DTR_OVERLAY_RED;
        dtr_gfx_line(g, wx + 2 + idx - 1, y0, wx + 2 + idx, y1, clr);
    }

    return JS_UNDEFINED;
}

static const JSCFunctionListEntry js_sys_funcs[] = {
    JS_CFUNC_DEF("time", 0, js_sys_time),
    JS_CFUNC_DEF("delta", 0, js_sys_delta),
    JS_CFUNC_DEF("frame", 0, js_sys_frame),
    JS_CFUNC_DEF("fps", 0, js_sys_fps),
    JS_CFUNC_DEF("targetFps", 0, js_sys_target_fps),
    JS_CFUNC_DEF("setTargetFps", 1, js_sys_set_target_fps),
    JS_CFUNC_DEF("fixedDelta", 0, js_sys_fixed_delta),
    JS_CFUNC_DEF("targetUps", 0, js_sys_target_ups),
    JS_CFUNC_DEF("setTargetUps", 1, js_sys_set_target_ups),
    JS_CFUNC_DEF("width", 0, js_sys_width),
    JS_CFUNC_DEF("height", 0, js_sys_height),
    JS_CFUNC_DEF("version", 0, js_sys_version),
    JS_CFUNC_DEF("platform", 0, js_sys_platform),
    JS_CFUNC_DEF("locales", 0, js_sys_locales),
    JS_CFUNC_DEF("log", 1, js_sys_log),
    JS_CFUNC_DEF("warn", 1, js_sys_warn),
    JS_CFUNC_DEF("error", 1, js_sys_error),
    JS_CFUNC_DEF("quit", 0, js_sys_quit),
    JS_CFUNC_DEF("restart", 0, js_sys_restart),
    JS_CFUNC_DEF("fullscreen", 0, js_sys_fullscreen),
    JS_CFUNC_DEF("setFullscreen", 1, js_sys_set_fullscreen),
    JS_CFUNC_DEF("vsync", 0, js_sys_vsync),
    JS_CFUNC_DEF("setVsync", 1, js_sys_set_vsync),
    JS_CFUNC_DEF("windowSize", 0, js_sys_window_size),
    JS_CFUNC_DEF("setWindowSize", 2, js_sys_set_window_size),
    JS_CFUNC_DEF("config", 1, js_sys_config),
    JS_CFUNC_DEF("limit", 1, js_sys_limit),
    JS_CFUNC_DEF("usage", 1, js_sys_usage),
    JS_CFUNC_DEF("perf", 0, js_sys_perf),
    JS_CFUNC_DEF("perfBegin", 1, js_sys_perf_begin),
    JS_CFUNC_DEF("perfEnd", 1, js_sys_perf_end),
    JS_CFUNC_DEF("textInput", 1, js_sys_text_input),
    JS_CFUNC_DEF("volume", 0, js_sys_volume),
    JS_CFUNC_DEF("setVolume", 1, js_sys_set_volume),
    JS_CFUNC_DEF("clipboardGet", 0, js_sys_clipboard_get),
    JS_CFUNC_DEF("clipboardSet", 1, js_sys_clipboard_set),
    JS_CFUNC_DEF("readFile", 1, js_sys_read_file),
    JS_CFUNC_DEF("writeFile", 2, js_sys_write_file),
    JS_CFUNC_DEF("deleteFile", 1, js_sys_delete_file),
    JS_CFUNC_DEF("listFiles", 1, js_sys_list_files),
    JS_CFUNC_DEF("listDirs", 1, js_sys_list_dirs),
    JS_CFUNC_DEF("drawFps", 0, js_sys_draw_fps),
};

void dtr_sys_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_sys_funcs, (int32_t)countof(js_sys_funcs));
    JS_SetPropertyStr(ctx, global, "sys", ns);
}
