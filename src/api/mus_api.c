/**
 * \file            mus_api.c
 * \brief           JS mus namespace — the cart's synth music patterns: play, edit, mute
 */

#include "../audio.h"
#include "api_common.h"

#define AUD(ctx)   (dtr_api_get_console(ctx)->audio)
#define SYNTH(ctx) (dtr_api_get_console(ctx)->synth)

// mus.play(n | name) → bool
static JSValue js_mus_play(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t idx;

    (void)this_val;
    if (!dtr_synth_api_slot_arg(ctx, argc, argv, true, &idx)) {
        return JS_EXCEPTION;
    }
    return JS_NewBool(ctx, dtr_synth_music_play(SYNTH(ctx), AUD(ctx), idx));
}

// mus.stop()
static JSValue js_mus_stop(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    dtr_synth_music_stop(SYNTH(ctx));
    return JS_UNDEFINED;
}

// mus.playing() → bool
static JSValue js_mus_playing(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewBool(ctx, dtr_synth_music_current(SYNTH(ctx)) >= 0);
}

// mus.current() → pattern index, or -1
static JSValue js_mus_current(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewInt32(ctx, dtr_synth_music_current(SYNTH(ctx)));
}

/** Read a whole number from \p lo to \p hi */
static bool prv_int_prop(JSContext *ctx, JSValueConst val, double lo, double hi, int32_t *out)
{
    double num;

    if (!JS_IsNumber(val) || JS_ToFloat64(ctx, &num, val) != 0 || !(num >= lo && num <= hi) ||
        num != SDL_floor(num)) {
        return false;
    }
    *out = (int32_t)num;
    return true;
}

/**
 * \brief           Read a pattern object: { sfx: [4 SFX numbers or -1], flags }
 * \return          false when it is not one; a JS exception may be pending
 */
static bool prv_js_to_pattern(JSContext *ctx, JSValueConst obj, dtr_synth_pattern_t *pat)
{
    JSValue sfx;
    JSValue flags;
    int64_t len;
    int32_t num;
    bool    valid;

    SDL_memset(pat->sfx, -1, sizeof(pat->sfx));
    pat->flags = DTR_MUS_FLAG_NONE;
    if (!JS_IsObject(obj)) {
        return false;
    }

    valid = true;
    sfx   = JS_GetPropertyStr(ctx, obj, "sfx");
    if (JS_IsException(sfx)) {
        return false;
    }
    if (!JS_IsUndefined(sfx)) {
        valid = JS_IsArray(sfx) && JS_GetLength(ctx, sfx, &len) == 0 && len >= 0 &&
                len <= DTR_SYNTH_CHANNELS;
        for (int64_t ci = 0; valid && ci < len; ++ci) {
            JSValue elem = JS_GetPropertyInt64(ctx, sfx, ci);

            num   = -1;
            valid = prv_int_prop(ctx, elem, -1.0, (double)(DTR_SYNTH_MAX_SFX - 1), &num);
            JS_FreeValue(ctx, elem);
            pat->sfx[ci] = (int16_t)num;
        }
    }
    JS_FreeValue(ctx, sfx);
    if (!valid) {
        return false;
    }

    flags = JS_GetPropertyStr(ctx, obj, "flags");
    if (JS_IsException(flags)) {
        return false;
    }
    if (!JS_IsUndefined(flags)) {
        num        = 0;
        valid      = prv_int_prop(ctx, flags, 0.0, (double)(DTR_MUS_FLAG_COUNT - 1), &num);
        pat->flags = (uint8_t)num;
    }
    JS_FreeValue(ctx, flags);
    return valid;
}

// mus.set(n, pattern) → bool: false, changing nothing, for a bad index or pattern
static JSValue js_mus_set(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_pattern_t pat;
    int32_t             idx;

    (void)this_val;
    idx = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    if (argc < 2 || !prv_js_to_pattern(ctx, argv[1], &pat)) {
        return JS_HasException(ctx) ? JS_EXCEPTION : JS_FALSE;
    }
    return JS_NewBool(ctx, dtr_synth_music_set(SYNTH(ctx), idx, &pat));
}

// mus.get(n) → { sfx: [4], flags }, or undefined for a bad index
static JSValue js_mus_get(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_pattern_t pat;
    JSValue             out;
    JSValue             sfx;

    (void)this_val;
    if (!dtr_synth_music_get(SYNTH(ctx), dtr_api_opt_int(ctx, argc, argv, 0, -1), &pat)) {
        return JS_UNDEFINED;
    }
    sfx = JS_NewArray(ctx);
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        JS_SetPropertyUint32(ctx, sfx, (uint32_t)ci, JS_NewInt32(ctx, pat.sfx[ci]));
    }
    out = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, out, "sfx", sfx);
    JS_SetPropertyStr(ctx, out, "flags", JS_NewInt32(ctx, pat.flags));
    return out;
}

// mus.mute(channel, muted = true)
static JSValue js_mus_mute(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    bool muted;

    (void)this_val;
    muted = (argc < 2 || JS_IsUndefined(argv[1])) ? true : JS_ToBool(ctx, argv[1]) != 0;
    dtr_synth_music_mute(SYNTH(ctx), dtr_api_opt_int(ctx, argc, argv, 0, -1), muted);
    return JS_UNDEFINED;
}

// mus.volume() → how loud the music is, 0 to 1
static JSValue js_mus_volume(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_has_arg(argc, argv, 0)) {
        dtr_api_warn_old(ctx, DTR_OLD_MUS_VOLUME);
    }
    return JS_NewFloat64(ctx, (double)dtr_synth_volume(SYNTH(ctx), true));
}

// mus.setVolume(vol)
static JSValue
js_mus_set_volume(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_has_arg(argc, argv, 0)) {
        dtr_synth_set_volume(SYNTH(ctx), true, (float)dtr_api_opt_float(ctx, argc, argv, 0, 1.0));
    }
    return JS_UNDEFINED;
}

static const JSCFunctionListEntry js_mus_funcs[] = {
    JS_CFUNC_DEF("play", 1, js_mus_play),
    JS_CFUNC_DEF("stop", 0, js_mus_stop),
    JS_CFUNC_DEF("playing", 0, js_mus_playing),
    JS_CFUNC_DEF("current", 0, js_mus_current),
    JS_CFUNC_DEF("set", 2, js_mus_set),
    JS_CFUNC_DEF("get", 1, js_mus_get),
    JS_CFUNC_DEF("mute", 2, js_mus_mute),
    JS_CFUNC_DEF("volume", 0, js_mus_volume),
    JS_CFUNC_DEF("setVolume", 1, js_mus_set_volume),
};

void dtr_mus_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_mus_funcs, (int32_t)countof(js_mus_funcs));
    JS_SetPropertyStr(ctx, global, "mus", ns);
}
