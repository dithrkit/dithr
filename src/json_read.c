/**
 * \file            json_read.c
 * \brief           Helpers for reading the editor's JSON data files
 */

#include "json_read.h"

#include "runtime.h"

#include <float.h>
#include <math.h>
#include <stdint.h>

// ------------------------------------------------------------------
// Parsing
// ------------------------------------------------------------------

bool dtr_json_parse(JSContext *ctx, const char *json, size_t len, const char *what, JSValue *out)
{
    JSValue root;
    char   *text;

    *out = JS_UNDEFINED;
    if (ctx == NULL || json == NULL || len == SIZE_MAX) {
        return false;
    }

    // QuickJS reads up to a NUL terminator, so parse a terminated copy
    text = DTR_MALLOC(len + 1);
    if (text == NULL) {
        return false;
    }
    SDL_memcpy(text, json, len);
    text[len] = '\0';
    root      = dtr_runtime_read_json(ctx, text, len, what);
    DTR_FREE(text);
    if (JS_IsException(root)) {
        JSValue     err;
        const char *msg;

        // Report the parser's reason: a syntax error, or running out of JS memory
        err = JS_GetException(ctx);
        msg = JS_ToCString(ctx, err);
        if (msg == NULL) {
            JS_FreeValue(ctx, JS_GetException(ctx));
        }
        SDL_Log("%s: not valid JSON (%s)", what, msg != NULL ? msg : "unknown error");
        JS_FreeCString(ctx, msg);
        JS_FreeValue(ctx, err);
        return false;
    }
    *out = root;
    return true;
}

// ------------------------------------------------------------------
// Property helpers
// ------------------------------------------------------------------

JSValue dtr_json_get_own(JSContext *ctx, JSValueConst obj, const char *key)
{
    JSPropertyDescriptor desc;
    JSValue              name;
    JSAtom               atom;
    int                  found;

    // By way of a string: JS_NewAtom takes the bytes of a key past ASCII for characters when there
    // is already a name with those, so that it can find another key
    name = JS_NewString(ctx, key);
    atom = JS_IsException(name) ? JS_ATOM_NULL : JS_ValueToAtom(ctx, name);
    JS_FreeValue(ctx, name);
    if (atom == JS_ATOM_NULL) {
        JS_FreeValue(ctx, JS_GetException(ctx));
        return JS_UNDEFINED;
    }
    found = JS_GetOwnProperty(ctx, &desc, obj, atom);
    JS_FreeAtom(ctx, atom);
    if (found < 0) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }
    if (found <= 0) {
        return JS_UNDEFINED;
    }
    JS_FreeValue(ctx, desc.getter);
    JS_FreeValue(ctx, desc.setter);
    return desc.value;
}

bool dtr_json_opt_int(JSContext *ctx, JSValueConst obj, const char *key, int32_t *out)
{
    JSValue val;
    double  num;
    bool    valid;

    val = dtr_json_get_own(ctx, obj, key);
    if (JS_IsUndefined(val) || JS_IsNull(val)) {
        return true; // null is how JSON.stringify writes NaN
    }
    valid = false;
    if (JS_IsNumber(val) && JS_ToFloat64(ctx, &num, val) == 0 && isfinite(num) &&
        num == floor(num) && num >= (double)INT32_MIN && num <= (double)INT32_MAX) {
        *out  = (int32_t)num;
        valid = true;
    }
    JS_FreeValue(ctx, val);
    return valid;
}

bool dtr_json_opt_float(JSContext *ctx, JSValueConst obj, const char *key, float *out)
{
    JSValue val;
    double  num;
    bool    valid;

    val = dtr_json_get_own(ctx, obj, key);
    if (JS_IsUndefined(val) || JS_IsNull(val)) {
        return true; // null is how JSON.stringify writes NaN
    }
    valid = false;
    if (JS_IsNumber(val) && JS_ToFloat64(ctx, &num, val) == 0 && isfinite(num) &&
        fabs(num) <= (double)FLT_MAX) {
        *out  = (float)num;
        valid = true;
    }
    JS_FreeValue(ctx, val);
    return valid;
}

bool dtr_json_opt_str(JSContext *ctx, JSValueConst obj, const char *key, char *dst, size_t dst_size)
{
    JSValue     val;
    const char *str;
    bool        valid;

    val = dtr_json_get_own(ctx, obj, key);
    if (JS_IsUndefined(val)) {
        return true;
    }
    valid = false;
    if (JS_IsString(val)) {
        str = JS_ToCString(ctx, val);
        if (str != NULL) {
            SDL_strlcpy(dst, str, dst_size);
            JS_FreeCString(ctx, str);
            valid = true;
        }
    }
    JS_FreeValue(ctx, val);
    return valid;
}

bool dtr_json_is_object(JSValueConst val)
{
    return JS_IsObject(val) && !JS_IsArray(val);
}

bool dtr_json_array_length(JSContext *ctx, JSValueConst arr, int64_t *out)
{
    JSValue len_val;
    int64_t len;
    bool    valid;

    if (!JS_IsArray(arr)) {
        return false;
    }
    len_val = JS_GetPropertyStr(ctx, arr, "length");
    valid   = JS_ToInt64(ctx, &len, len_val) == 0 && len >= 0;
    JS_FreeValue(ctx, len_val);
    if (valid) {
        *out = len;
    }
    return valid;
}

bool dtr_json_index_int(JSContext *ctx, JSValueConst arr, uint32_t idx, int32_t *out)
{
    JSValue val;
    double  num;
    bool    valid;

    val   = JS_GetPropertyUint32(ctx, arr, idx);
    valid = JS_IsNumber(val) && JS_ToFloat64(ctx, &num, val) == 0 && isfinite(num) &&
            num == floor(num) && num >= (double)INT32_MIN && num <= (double)INT32_MAX;
    if (valid) {
        *out = (int32_t)num;
    }
    JS_FreeValue(ctx, val);
    return valid;
}
