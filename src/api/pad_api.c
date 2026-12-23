/**
 * \file            pad_api.c
 * \brief           JS pad namespace — gamepad state queries
 */

#include "../gamepad.h"
#include "api_common.h"

#define PADS(ctx) (dtr_api_get_console(ctx)->gamepads)

static JSValue js_pad_btn(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return JS_NewBool(ctx,
                      dtr_gamepad_btn(PADS(ctx),
                                      (dtr_pad_btn_t)dtr_api_opt_int(ctx, argc, argv, 0, 0),
                                      dtr_api_opt_int(ctx, argc, argv, 1, 0)));
}

static JSValue js_pad_btnp(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return JS_NewBool(ctx,
                      dtr_gamepad_btnp(PADS(ctx),
                                       (dtr_pad_btn_t)dtr_api_opt_int(ctx, argc, argv, 0, 0),
                                       dtr_api_opt_int(ctx, argc, argv, 1, 0)));
}

static JSValue js_pad_axis(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return JS_NewFloat64(ctx,
                         dtr_gamepad_axis(PADS(ctx),
                                          (dtr_pad_axis_t)dtr_api_opt_int(ctx, argc, argv, 0, 0),
                                          dtr_api_opt_int(ctx, argc, argv, 1, 0)));
}

static JSValue js_pad_connected(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return JS_NewBool(ctx,
                      dtr_gamepad_connected(PADS(ctx), dtr_api_opt_int(ctx, argc, argv, 0, 0)));
}

static JSValue js_pad_count(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewInt32(ctx, dtr_gamepad_count(PADS(ctx)));
}

static JSValue js_pad_name(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return JS_NewString(ctx, dtr_gamepad_name(PADS(ctx), dtr_api_opt_int(ctx, argc, argv, 0, 0)));
}

// pad.deadzone(index?) → how far a stick moves before it counts
static JSValue js_pad_deadzone(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double index;

    (void)this_val;
    // It took the deadzone and the index: a fraction is no index
    index = dtr_api_opt_float(ctx, argc, argv, 0, 0.0);
    if (dtr_api_has_arg(argc, argv, 1) || SDL_floor(index) != index) {
        dtr_api_warn_old(ctx, DTR_OLD_DEADZONE);
    }
    return JS_NewFloat64(
        ctx, dtr_gamepad_get_deadzone(PADS(ctx), dtr_api_opt_int(ctx, argc, argv, 0, 0)));
}

// pad.setDeadzone(value, index?)
static JSValue
js_pad_set_deadzone(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_has_arg(argc, argv, 0)) {
        dtr_gamepad_set_deadzone(PADS(ctx),
                                 (float)dtr_api_opt_float(ctx, argc, argv, 0, 0.15),
                                 dtr_api_opt_int(ctx, argc, argv, 1, 0));
    }
    return JS_UNDEFINED;
}

/** A number from 0 to \p most, which NaN and what is below 0 are 0 of */
static double prv_from_zero(double val, double most)
{
    return val > 0.0 ? SDL_min(val, most) : 0.0;
}

bool dtr_pad_rumble_args(JSContext *ctx, int argc, JSValueConst *argv, dtr_pad_rumble_t *out)
{
    double low;
    double high;
    double seconds;

    low     = dtr_api_opt_float(ctx, argc, argv, 0, 1.0);
    high    = dtr_api_opt_float(ctx, argc, argv, 1, 1.0);
    seconds = dtr_api_opt_float(ctx, argc, argv, 2, 0.2);
    if (low >= 2.0 || high >= 2.0 || seconds > 60.0) {
        // It took the index, strengths up to 65535 and milliseconds: (0, 0, 65535, 200) was the
        // fast motor alone. A little over 1 is a sum that came out so, and is 1
        dtr_api_warn_old(ctx, DTR_OLD_RUMBLE);
        return false;
    }
    out->index       = dtr_api_opt_int(ctx, argc, argv, 3, 0);
    out->low         = (uint16_t)(prv_from_zero(low, 1.0) * 65535.0);
    out->high        = (uint16_t)(prv_from_zero(high, 1.0) * 65535.0);
    out->duration_ms = (uint32_t)SDL_lround(prv_from_zero(seconds, 60.0) * 1000.0);
    return true;
}

// pad.rumble(lo?, hi?, seconds?, index?), the strengths 0 to 1
static JSValue js_pad_rumble(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_pad_rumble_t rumble;

    (void)this_val;
    if (dtr_pad_rumble_args(ctx, argc, argv, &rumble)) {
        dtr_gamepad_rumble(PADS(ctx), rumble.index, rumble.low, rumble.high, rumble.duration_ms);
    }
    return JS_UNDEFINED;
}

static const JSCFunctionListEntry js_pad_funcs[] = {
    JS_CFUNC_DEF("btn", 2, js_pad_btn),
    JS_CFUNC_DEF("btnp", 2, js_pad_btnp),
    JS_CFUNC_DEF("axis", 2, js_pad_axis),
    JS_CFUNC_DEF("connected", 1, js_pad_connected),
    JS_CFUNC_DEF("count", 0, js_pad_count),
    JS_CFUNC_DEF("name", 1, js_pad_name),
    JS_CFUNC_DEF("deadzone", 1, js_pad_deadzone),
    JS_CFUNC_DEF("setDeadzone", 2, js_pad_set_deadzone),
    JS_CFUNC_DEF("rumble", 4, js_pad_rumble),
};

void dtr_pad_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_pad_funcs, (int32_t)countof(js_pad_funcs));

    // Button constants
    JS_SetPropertyStr(ctx, ns, "UP", JS_NewInt32(ctx, DTR_PAD_UP));
    JS_SetPropertyStr(ctx, ns, "DOWN", JS_NewInt32(ctx, DTR_PAD_DOWN));
    JS_SetPropertyStr(ctx, ns, "LEFT", JS_NewInt32(ctx, DTR_PAD_LEFT));
    JS_SetPropertyStr(ctx, ns, "RIGHT", JS_NewInt32(ctx, DTR_PAD_RIGHT));
    JS_SetPropertyStr(ctx, ns, "A", JS_NewInt32(ctx, DTR_PAD_A));
    JS_SetPropertyStr(ctx, ns, "B", JS_NewInt32(ctx, DTR_PAD_B));
    JS_SetPropertyStr(ctx, ns, "X", JS_NewInt32(ctx, DTR_PAD_X));
    JS_SetPropertyStr(ctx, ns, "Y", JS_NewInt32(ctx, DTR_PAD_Y));
    JS_SetPropertyStr(ctx, ns, "L1", JS_NewInt32(ctx, DTR_PAD_L1));
    JS_SetPropertyStr(ctx, ns, "R1", JS_NewInt32(ctx, DTR_PAD_R1));
    JS_SetPropertyStr(ctx, ns, "L2", JS_NewInt32(ctx, DTR_PAD_L2));
    JS_SetPropertyStr(ctx, ns, "R2", JS_NewInt32(ctx, DTR_PAD_R2));
    JS_SetPropertyStr(ctx, ns, "START", JS_NewInt32(ctx, DTR_PAD_START));
    JS_SetPropertyStr(ctx, ns, "SELECT", JS_NewInt32(ctx, DTR_PAD_SELECT));

    // Axis constants
    JS_SetPropertyStr(ctx, ns, "LX", JS_NewInt32(ctx, DTR_PAD_AXIS_LX));
    JS_SetPropertyStr(ctx, ns, "LY", JS_NewInt32(ctx, DTR_PAD_AXIS_LY));
    JS_SetPropertyStr(ctx, ns, "RX", JS_NewInt32(ctx, DTR_PAD_AXIS_RX));
    JS_SetPropertyStr(ctx, ns, "RY", JS_NewInt32(ctx, DTR_PAD_AXIS_RY));
    JS_SetPropertyStr(ctx, ns, "TL", JS_NewInt32(ctx, DTR_PAD_AXIS_L2));
    JS_SetPropertyStr(ctx, ns, "TR", JS_NewInt32(ctx, DTR_PAD_AXIS_R2));

    JS_SetPropertyStr(ctx, global, "pad", ns);
}
