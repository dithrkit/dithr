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
    if (idx >= argc || JS_IsUndefined(argv[idx])) {
        return -1;
    }
    return dtr_api_opt_int(ctx, argc, argv, idx, -1);
}

// sfx.play(n, channel?) → channel used, or -1
static JSValue js_sfx_play(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return JS_NewInt32(ctx,
                       dtr_synth_sfx_play(SYNTH(ctx),
                                          AUD(ctx),
                                          dtr_api_opt_int(ctx, argc, argv, 0, 0),
                                          prv_channel_arg(ctx, argc, argv, 1)));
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

static const JSCFunctionListEntry js_sfx_funcs[] = {
    JS_CFUNC_DEF("play", 2, js_sfx_play),
    JS_CFUNC_DEF("stop", 1, js_sfx_stop),
    JS_CFUNC_DEF("playing", 1, js_sfx_playing),
};

void dtr_sfx_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_sfx_funcs, (int32_t)countof(js_sfx_funcs));
    JS_SetPropertyStr(ctx, global, "sfx", ns);
}
