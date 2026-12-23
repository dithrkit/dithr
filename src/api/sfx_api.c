/**
 * \file            sfx_api.c
 * \brief           JS sfx namespace — play the cart's synth sound effects
 */

#include "../audio.h"
#include "api_common.h"

#define AUD(ctx)   (dtr_api_get_console(ctx)->audio)
#define SYNTH(ctx) (dtr_api_get_console(ctx)->synth)

// A channel argument: absent or undefined means -1 (any channel)
static int32_t prv_channel_arg(JSContext *ctx, int argc, JSValueConst *argv, int idx)
{
    return dtr_api_opt_int(ctx, argc, argv, idx, -1);
}

// sfx.play(n | name, channel?) → channel used, or -1
static JSValue js_sfx_play(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t idx;

    (void)this_val;
    if (!dtr_synth_api_slot_arg(ctx, argc, argv, false, &idx)) {
        return JS_EXCEPTION;
    }
    return JS_NewInt32(
        ctx, dtr_synth_sfx_play(SYNTH(ctx), AUD(ctx), idx, prv_channel_arg(ctx, argc, argv, 1)));
}

// sfx.stop(channel?)
static JSValue js_sfx_stop(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_synth_sfx_stop(SYNTH(ctx), prv_channel_arg(ctx, argc, argv, 0));
    return JS_UNDEFINED;
}

// sfx.playing(channel?) → bool
static JSValue js_sfx_playing(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return JS_NewBool(ctx, dtr_synth_sfx_playing(SYNTH(ctx), prv_channel_arg(ctx, argc, argv, 0)));
}

// sfx.volume() → how loud the sounds are, 0 to 1
static JSValue js_sfx_volume(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_has_arg(argc, argv, 0)) {
        dtr_api_warn_old(ctx, DTR_OLD_SFX_VOLUME);
    }
    return JS_NewFloat64(ctx, (double)dtr_synth_volume(SYNTH(ctx), false));
}

// sfx.setVolume(vol)
static JSValue
js_sfx_set_volume(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_has_arg(argc, argv, 0)) {
        dtr_synth_set_volume(SYNTH(ctx), false, (float)dtr_api_opt_float(ctx, argc, argv, 0, 1.0));
    }
    return JS_UNDEFINED;
}

static const JSCFunctionListEntry js_sfx_funcs[] = {
    JS_CFUNC_DEF("play", 2, js_sfx_play),
    JS_CFUNC_DEF("stop", 1, js_sfx_stop),
    JS_CFUNC_DEF("playing", 1, js_sfx_playing),
    JS_CFUNC_DEF("volume", 0, js_sfx_volume),
    JS_CFUNC_DEF("setVolume", 1, js_sfx_set_volume),
};

void dtr_sfx_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_sfx_funcs, (int32_t)countof(js_sfx_funcs));
    JS_SetPropertyStr(ctx, global, "sfx", ns);
}
