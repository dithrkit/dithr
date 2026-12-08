/**
 * \file            mus_api.c
 * \brief           JS mus namespace — play the cart's synth music patterns
 */

#include "../audio.h"
#include "api_common.h"

#define AUD(ctx) (dtr_api_get_console(ctx)->audio)

// mus.play(n) → bool
static JSValue js_mus_play(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return JS_NewBool(ctx, dtr_synth_music_play(AUD(ctx), dtr_api_opt_int(ctx, argc, argv, 0, 0)));
}

// mus.stop()
static JSValue js_mus_stop(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)ctx;
    (void)this_val;
    (void)argc;
    (void)argv;
    dtr_synth_music_stop();
    return JS_UNDEFINED;
}

// mus.playing() → bool
static JSValue js_mus_playing(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewBool(ctx, dtr_synth_music_current() >= 0);
}

// mus.current() → pattern index, or -1
static JSValue js_mus_current(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewInt32(ctx, dtr_synth_music_current());
}

static const JSCFunctionListEntry js_mus_funcs[] = {
    JS_CFUNC_DEF("play", 1, js_mus_play),
    JS_CFUNC_DEF("stop", 0, js_mus_stop),
    JS_CFUNC_DEF("playing", 0, js_mus_playing),
    JS_CFUNC_DEF("current", 0, js_mus_current),
};

void dtr_mus_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    JS_SetPropertyFunctionList(ctx, ns, js_mus_funcs, countof(js_mus_funcs));
    JS_SetPropertyStr(ctx, global, "mus", ns);
}
