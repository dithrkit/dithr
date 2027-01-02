/**
 * \file            api_register.c
 * \brief           Master registration — wires all API namespaces
 */

#include "api_common.h"

#if DEV_BUILD
#include "../host.h"
#endif

#include <stdarg.h>

// ------------------------------------------------------------------
// Guarded bindings
// ------------------------------------------------------------------

/*
 * Every binding is called through prv_guarded. The tables below hold, for
 * each list a namespace registers, a copy whose entries call the guard; they
 * are filled the first time a list is registered and last for the process,
 * as the lists themselves do.
 */
#define PRV_GUARD_MAX_FUNCS 1024
#define PRV_GUARD_MAX_LISTS 64

static JSCFunction                *prv_guard_funcs[PRV_GUARD_MAX_FUNCS];
static JSCFunctionListEntry        prv_guard_entries[PRV_GUARD_MAX_FUNCS];
static const JSCFunctionListEntry *prv_guard_lists[PRV_GUARD_MAX_LISTS];
static int32_t                     prv_guard_first[PRV_GUARD_MAX_LISTS];
static int32_t                     prv_guard_func_count;
static int32_t                     prv_guard_list_count;

/**
 * \brief           Call a binding, and see that what the cart's code threw
 *                  inside it is not lost
 *
 * A binding can run code of the cart: the valueOf of an argument, a getter of
 * an options object, a callback. Where it carries on after that code threw,
 * it returns normally with the exception still pending, and the engine goes
 * on to the script's next statement.
 *  - Out of time, the pending exception is the one that stops the script: a
 *    loop of such calls would run for ever. It is thrown again from here,
 *    whatever the binding returned.
 *  - Any other is dropped, so it does not surface from a later call.
 */
static JSValue
prv_guarded(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv, int magic)
{
    dtr_runtime_t *rt;
    JSValue        ret;

    ret = prv_guard_funcs[magic](ctx, this_val, argc, argv);
    /*
     * Before anything else, and also when the binding threw: having dropped
     * the error that stops the script, it may have gone on to another
     * argument and thrown one a catch block can take.
     */
    rt = dtr_runtime_of(ctx);
    if (rt != NULL && rt->timed_out && dtr_runtime_out_of_time(rt)) {
        JS_FreeValue(ctx, ret);
        return JS_EXCEPTION;
    }
    if (JS_IsException(ret)) {
        return ret;
    }
    if (JS_HasException(ctx)) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }
    return ret;
}

void dtr_api_warn(JSContext *ctx, const char *fmt, ...)
{
    char    text[256];
    va_list args;

    va_start(args, fmt);
    (void)SDL_vsnprintf(text, sizeof(text), fmt, args);
    va_end(args);
    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "%s", text);
#if DEV_BUILD
    {
        dtr_console_t *con;

        con = dtr_api_get_console(ctx);
        if (con != NULL) {
            dtr_host_log(con->host, con, DTR_DEV_WARNING, text);
        }
    }
#else
    (void)ctx;
#endif
}

void dtr_api_warn_old(JSContext *ctx, dtr_api_old_call_t call)
{
    static const char *const TEXTS[DTR_OLD_CALL_COUNT] = {
        [DTR_OLD_SYS_VOLUME]  = "sys.volume only reads the volume: set it with sys.setVolume",
        [DTR_OLD_SFX_VOLUME]  = "sfx.volume only reads the volume: set it with sfx.setVolume",
        [DTR_OLD_MUS_VOLUME]  = "mus.volume only reads the volume: set it with mus.setVolume",
        [DTR_OLD_FULLSCREEN]  = "sys.fullscreen only reads: set it with sys.setFullscreen",
        [DTR_OLD_VSYNC]       = "sys.vsync only reads: set it with sys.setVsync",
        [DTR_OLD_WINDOW_SIZE] = "sys.windowSize only reads: set it with sys.setWindowSize",
        [DTR_OLD_DEADZONE] = "pad.deadzone only reads, and takes the gamepad's index: set it with "
                             "pad.setDeadzone",
        [DTR_OLD_RUMBLE]   = "pad.rumble takes the strengths first, 0 to 1, then the seconds, at "
                             "most 60, and the gamepad's index",
    };
    dtr_console_t *con;
    uint32_t       bit;

    con = dtr_api_get_console(ctx);
    bit = 1U << (uint32_t)call;
    if ((con->old_calls & bit) == 0) {
        con->old_calls |= bit;
        dtr_api_warn(ctx, "%s", TEXTS[call]);
    }
}

void dtr_api_set_functions(JSContext                  *ctx,
                           JSValueConst                obj,
                           const JSCFunctionListEntry *list,
                           int32_t                     count)
{
    int32_t first;

    first = -1;
    for (int32_t idx = 0; idx < prv_guard_list_count; ++idx) {
        if (prv_guard_lists[idx] == list) {
            first = prv_guard_first[idx];
            break;
        }
    }
    if (first < 0) {
        if (count < 0 || prv_guard_list_count == PRV_GUARD_MAX_LISTS ||
            prv_guard_func_count + count > PRV_GUARD_MAX_FUNCS) {
            // Raise the limits above: without the guard a binding is as it was written
            SDL_Log("api: no room to guard a list of %d bindings", (int)count);
            (void)JS_SetPropertyFunctionList(ctx, obj, list, count);
            return;
        }
        first = prv_guard_func_count;
        for (int32_t idx = 0; idx < count; ++idx) {
            JSCFunctionListEntry *entry;

            entry  = &prv_guard_entries[first + idx];
            *entry = list[idx];
            if (entry->def_type == JS_DEF_CFUNC && entry->u.func.cproto == JS_CFUNC_generic) {
                prv_guard_funcs[first + idx]      = list[idx].u.func.cfunc.generic;
                entry->magic                      = (int16_t)(first + idx);
                entry->u.func.cproto              = JS_CFUNC_generic_magic;
                entry->u.func.cfunc.generic_magic = prv_guarded;
            }
        }
        prv_guard_lists[prv_guard_list_count] = list;
        prv_guard_first[prv_guard_list_count] = first;
        prv_guard_list_count += 1;
        prv_guard_func_count += count;
    }
    (void)JS_SetPropertyFunctionList(ctx, obj, &prv_guard_entries[first], count);
}

void dtr_api_register_all(dtr_runtime_t *rt)
{
    JSContext *ctx;
    JSValue    global;

    ctx    = rt->ctx;
    global = JS_GetGlobalObject(ctx);

    dtr_gfx_api_register(ctx, global);
    dtr_map_api_register(ctx, global);
    dtr_scene_api_register(ctx, global);
    dtr_sfx_api_register(ctx, global);
    dtr_mus_api_register(ctx, global);
    dtr_key_api_register(ctx, global);
    dtr_mouse_api_register(ctx, global);
    dtr_pad_api_register(ctx, global);
    dtr_input_api_register(ctx, global);
    dtr_evt_api_register(ctx, global);
    dtr_math_api_register(ctx, global);
    dtr_cart_api_register(ctx, global);
    dtr_sys_api_register(ctx, global);
    dtr_col_api_register(ctx, global);
    dtr_cam_api_register(ctx, global);
    dtr_ui_api_register(ctx, global);
    dtr_tween_api_register(ctx, global);
    dtr_synth_api_register(ctx, global);
    dtr_touch_api_register(ctx, global);
    dtr_particles_api_register(ctx, global);
#if DEV_BUILD
    // Only the editor program gets the dev namespace
    if (dtr_api_get_console(ctx)->is_editor) {
        dtr_dev_api_register(ctx, global);
    }
#endif

    JS_FreeValue(ctx, global);
}

void dtr_api_release_runtime(dtr_runtime_t *rt)
{
    if (rt == NULL || rt->ctx == NULL) {
        return;
    }
    dtr_tween_api_shutdown(rt->ctx);
}
