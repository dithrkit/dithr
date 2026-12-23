/**
 * \file            input_api.c
 * \brief           JS input namespace — virtual input actions
 */

#include "../input.h"
#include "api_common.h"

#include <float.h>
#include <math.h>

#define INP(ctx) (dtr_api_get_console(ctx)->input)

static JSValue js_input_btn(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *action;
    bool        result;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }

    action = JS_ToCString(ctx, argv[0]);
    if (action == NULL) {
        return JS_FALSE;
    }

    result = dtr_input_btn(INP(ctx), action);
    JS_FreeCString(ctx, action);
    return JS_NewBool(ctx, result);
}

static JSValue js_input_btnp(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *action;
    bool        result;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }

    action = JS_ToCString(ctx, argv[0]);
    if (action == NULL) {
        return JS_FALSE;
    }

    result = dtr_input_btnp(INP(ctx), action);
    JS_FreeCString(ctx, action);
    return JS_NewBool(ctx, result);
}

static JSValue js_input_axis(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *action;
    float       result;

    (void)this_val;
    if (argc < 1) {
        return JS_NewFloat64(ctx, 0.0);
    }

    action = JS_ToCString(ctx, argv[0]);
    if (action == NULL) {
        return JS_NewFloat64(ctx, 0.0);
    }

    result = dtr_input_axis(INP(ctx), action);
    JS_FreeCString(ctx, action);
    return JS_NewFloat64(ctx, (double)result);
}

// How far an axis moves before its action is pressed, when the binding does not say
#define PRV_THRESHOLD_DEFAULT 0.5

/** Read a whole number of a binding object: 0 for one that is left out or is no number */
static int32_t prv_int_prop(JSContext *ctx, JSValueConst obj, const char *name)
{
    JSValue val;
    int32_t num;

    val = JS_GetPropertyStr(ctx, obj, name);
    if (JS_ToInt32(ctx, &num, val) != 0) {
        dtr_api_drop_exception(ctx);
        num = 0;
    }
    JS_FreeValue(ctx, val);
    return num;
}

/** Read a binding object, { type, code, threshold? }. False for what is not an object */
static bool prv_js_to_binding(JSContext *ctx, JSValueConst obj, dtr_binding_t *out)
{
    JSValue val;
    double  threshold;

    if (!JS_IsObject(obj)) {
        return false;
    }
    out->type = (dtr_binding_type_t)prv_int_prop(ctx, obj, "type");
    out->code = prv_int_prop(ctx, obj, "code");

    // Left out it is undefined, which converts without an error, to NaN. One too large for a float
    // would be kept as Infinity, which a game that saves its bindings as JSON could not get back
    val = JS_GetPropertyStr(ctx, obj, "threshold");
    if (JS_ToFloat64(ctx, &threshold, val) != 0) {
        dtr_api_drop_exception(ctx);
        threshold = PRV_THRESHOLD_DEFAULT;
    } else if (!(fabs(threshold) <= (double)FLT_MAX)) {
        threshold = PRV_THRESHOLD_DEFAULT;
    }
    JS_FreeValue(ctx, val);
    out->threshold = (float)threshold;
    return true;
}

static JSValue js_input_map(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char   *action;
    dtr_binding_t bindings[DTR_INPUT_MAX_BINDINGS];
    int32_t       bind_count;

    (void)this_val;
    if (argc < 2) {
        return JS_UNDEFINED;
    }

    action = JS_ToCString(ctx, argv[0]);
    if (action == NULL) {
        return JS_UNDEFINED;
    }

    // argv[1] should be an array of binding objects
    bind_count = 0;
    if (JS_IsArray(argv[1])) {
        JSValue len_val;
        int32_t arr_len;

        len_val = JS_GetPropertyStr(ctx, argv[1], "length");
        JS_ToInt32(ctx, &arr_len, len_val);
        JS_FreeValue(ctx, len_val);

        if (arr_len > DTR_INPUT_MAX_BINDINGS) {
            arr_len = DTR_INPUT_MAX_BINDINGS;
        }

        for (int32_t idx = 0; idx < arr_len; ++idx) {
            JSValue bobj;

            bobj = JS_GetPropertyUint32(ctx, argv[1], (uint32_t)idx);
            if (prv_js_to_binding(ctx, bobj, &bindings[bind_count])) {
                ++bind_count;
            }
            JS_FreeValue(ctx, bobj);
        }
    }

    dtr_input_map(INP(ctx), action, bindings, bind_count);
    JS_FreeCString(ctx, action);
    return JS_UNDEFINED;
}

// input.get(action) → its bindings as input.map takes them, [] for none
static JSValue js_input_get(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_binding_t *bindings;
    const char          *action;
    JSValue              arr;
    int32_t              count;

    (void)this_val;
    if (argc < 1) {
        return JS_NewArray(ctx);
    }
    action = JS_ToCString(ctx, argv[0]);
    if (action == NULL) {
        return JS_EXCEPTION;
    }
    bindings = dtr_input_bindings(INP(ctx), action, &count);
    JS_FreeCString(ctx, action);

    arr = JS_NewArray(ctx);
    for (int32_t idx = 0; idx < count; ++idx) {
        JSValue obj;

        obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "type", JS_NewInt32(ctx, (int32_t)bindings[idx].type));
        JS_SetPropertyStr(ctx, obj, "code", JS_NewInt32(ctx, bindings[idx].code));
        // Only a stick or a trigger has a way to go
        if (bindings[idx].type == DTR_BIND_PAD_AXIS) {
            JS_SetPropertyStr(
                ctx, obj, "threshold", JS_NewFloat64(ctx, (double)bindings[idx].threshold));
        }
        JS_SetPropertyUint32(ctx, arr, (uint32_t)idx, obj);
    }
    return arr;
}

// input.name(binding) → what the player knows it by, "NONE" for no binding
static JSValue js_input_name(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_binding_t bind;
    char          name[DTR_INPUT_NAME_LEN];

    (void)this_val;
    if (argc < 1 || !prv_js_to_binding(ctx, argv[0], &bind)) {
        return JS_NewString(ctx, "NONE");
    }
    dtr_input_binding_name(&bind, name, sizeof(name));
    return JS_NewString(ctx, name);
}

static JSValue js_input_clear(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;

    if (argc >= 1 && JS_IsString(argv[0])) {
        const char *action;

        action = JS_ToCString(ctx, argv[0]);
        if (action != NULL) {
            dtr_input_clear_action(INP(ctx), action);
            JS_FreeCString(ctx, action);
        }
    } else {
        dtr_input_clear_all(INP(ctx));
    }
    return JS_UNDEFINED;
}

static const JSCFunctionListEntry js_input_funcs[] = {
    JS_CFUNC_DEF("btn", 1, js_input_btn),
    JS_CFUNC_DEF("btnp", 1, js_input_btnp),
    JS_CFUNC_DEF("axis", 1, js_input_axis),
    JS_CFUNC_DEF("map", 2, js_input_map),
    JS_CFUNC_DEF("get", 1, js_input_get),
    JS_CFUNC_DEF("name", 1, js_input_name),
    JS_CFUNC_DEF("clear", 1, js_input_clear),
};

// Binding type constants
void dtr_input_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_input_funcs, (int32_t)countof(js_input_funcs));

    JS_SetPropertyStr(ctx, ns, "KEY", JS_NewInt32(ctx, DTR_BIND_KEY));
    JS_SetPropertyStr(ctx, ns, "PAD_BTN", JS_NewInt32(ctx, DTR_BIND_PAD_BTN));
    JS_SetPropertyStr(ctx, ns, "PAD_AXIS", JS_NewInt32(ctx, DTR_BIND_PAD_AXIS));
    JS_SetPropertyStr(ctx, ns, "MOUSE_BTN", JS_NewInt32(ctx, DTR_BIND_MOUSE_BTN));
    JS_SetPropertyStr(ctx, ns, "TOUCH", JS_NewInt32(ctx, DTR_BIND_TOUCH));

    JS_SetPropertyStr(ctx, global, "input", ns);
}
