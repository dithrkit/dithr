/**
 * \file            ui_api.c
 * \brief           JS bindings for UI layout helpers
 */

#include "../graphics.h"
#include "../mouse.h"
#include "../ui.h"
#include "../ui_flex.h"
#include "../ui_pointer.h"
#include "../ui_text.h"
#include "api_common.h"

// ---- Helper: build {x, y, w, h} JS object from rect -------------------

static JSValue prv_rect_to_js(JSContext *ctx, dtr_ui_rect_t rect)
{
    JSValue obj;

    obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "x", JS_NewInt32(ctx, rect.pos_x));
    JS_SetPropertyStr(ctx, obj, "y", JS_NewInt32(ctx, rect.pos_y));
    JS_SetPropertyStr(ctx, obj, "w", JS_NewInt32(ctx, rect.width));
    JS_SetPropertyStr(ctx, obj, "h", JS_NewInt32(ctx, rect.height));
    return obj;
}

// ---- Helper: read {x, y, w, h} JS object into rect --------------------

static dtr_ui_rect_t prv_js_to_rect(JSContext *ctx, JSValueConst val)
{
    dtr_ui_rect_t rect;
    JSValue       prop;

    // Its place is rounded down, as where gfx draws it is
    prop       = JS_GetPropertyStr(ctx, val, "x");
    rect.pos_x = dtr_api_opt_pixel(ctx, 1, &prop, 0, 0);
    JS_FreeValue(ctx, prop);

    prop       = JS_GetPropertyStr(ctx, val, "y");
    rect.pos_y = dtr_api_opt_pixel(ctx, 1, &prop, 0, 0);
    JS_FreeValue(ctx, prop);

    prop = JS_GetPropertyStr(ctx, val, "w");
    JS_ToInt32(ctx, &rect.width, prop);
    JS_FreeValue(ctx, prop);

    prop = JS_GetPropertyStr(ctx, val, "h");
    JS_ToInt32(ctx, &rect.height, prop);
    JS_FreeValue(ctx, prop);

    return rect;
}

// ------------------------------------------------------------------
// ui.rect(x, y, w, h) → {x, y, w, h}
// ------------------------------------------------------------------

static JSValue js_ui_rect(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return prv_rect_to_js(ctx,
                          dtr_ui_rect(dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                                      dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                                      dtr_api_opt_int(ctx, argc, argv, 2, 0),
                                      dtr_api_opt_int(ctx, argc, argv, 3, 0)));
}

// ------------------------------------------------------------------
// ui.inset(rect, n) → {x, y, w, h}
// ------------------------------------------------------------------

static JSValue js_ui_inset(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_ui_rect_t rect;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    rect = prv_js_to_rect(ctx, argv[0]);
    return prv_rect_to_js(ctx, dtr_ui_inset(rect, dtr_api_opt_int(ctx, argc, argv, 1, 0)));
}

// ------------------------------------------------------------------
// ui.anchor(ax, ay, w, h) → {x, y, w, h}
// ------------------------------------------------------------------

static JSValue js_ui_anchor(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    con = dtr_api_get_console(ctx);
    return prv_rect_to_js(ctx,
                          dtr_ui_anchor(dtr_api_opt_float(ctx, argc, argv, 0, 0.0),
                                        dtr_api_opt_float(ctx, argc, argv, 1, 0.0),
                                        dtr_api_opt_int(ctx, argc, argv, 2, 0),
                                        dtr_api_opt_int(ctx, argc, argv, 3, 0),
                                        con->fb_width,
                                        con->fb_height));
}

// ------------------------------------------------------------------
// ui.hsplit(rect, t, gap?) → [left, right]
// ------------------------------------------------------------------

static JSValue js_ui_hsplit(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_ui_rect_t rect;
    dtr_ui_rect_t left;
    dtr_ui_rect_t right;
    JSValue       arr;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    rect = prv_js_to_rect(ctx, argv[0]);
    dtr_ui_hsplit(rect,
                  dtr_api_opt_float(ctx, argc, argv, 1, 0.5),
                  dtr_api_opt_int(ctx, argc, argv, 2, 0),
                  &left,
                  &right);

    arr = JS_NewArray(ctx);
    JS_SetPropertyUint32(ctx, arr, 0, prv_rect_to_js(ctx, left));
    JS_SetPropertyUint32(ctx, arr, 1, prv_rect_to_js(ctx, right));
    return arr;
}

// ------------------------------------------------------------------
// ui.vsplit(rect, t, gap?) → [top, bottom]
// ------------------------------------------------------------------

static JSValue js_ui_vsplit(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_ui_rect_t rect;
    dtr_ui_rect_t top;
    dtr_ui_rect_t bottom;
    JSValue       arr;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    rect = prv_js_to_rect(ctx, argv[0]);
    dtr_ui_vsplit(rect,
                  dtr_api_opt_float(ctx, argc, argv, 1, 0.5),
                  dtr_api_opt_int(ctx, argc, argv, 2, 0),
                  &top,
                  &bottom);

    arr = JS_NewArray(ctx);
    JS_SetPropertyUint32(ctx, arr, 0, prv_rect_to_js(ctx, top));
    JS_SetPropertyUint32(ctx, arr, 1, prv_rect_to_js(ctx, bottom));
    return arr;
}

// ------------------------------------------------------------------
// ui.hstack(rect, n, gap?) → [{x,y,w,h}, ...]
// ------------------------------------------------------------------

#define UI_MAX_STACK 64

static JSValue js_ui_hstack(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_ui_rect_t rect;
    dtr_ui_rect_t out[UI_MAX_STACK];
    int32_t       count;
    int32_t       idx;
    JSValue       arr;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    rect  = prv_js_to_rect(ctx, argv[0]);
    count = dtr_api_opt_int(ctx, argc, argv, 1, 1);
    if (count < 1) {
        count = 1;
    }
    if (count > UI_MAX_STACK) {
        count = UI_MAX_STACK;
    }
    dtr_ui_hstack(rect, count, dtr_api_opt_int(ctx, argc, argv, 2, 0), out);

    arr = JS_NewArray(ctx);
    for (idx = 0; idx < count; ++idx) {
        JS_SetPropertyUint32(ctx, arr, (uint32_t)idx, prv_rect_to_js(ctx, out[idx]));
    }
    return arr;
}

// ------------------------------------------------------------------
// ui.vstack(rect, n, gap?) → [{x,y,w,h}, ...]
// ------------------------------------------------------------------

static JSValue js_ui_vstack(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_ui_rect_t rect;
    dtr_ui_rect_t out[UI_MAX_STACK];
    int32_t       count;
    int32_t       idx;
    JSValue       arr;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    rect  = prv_js_to_rect(ctx, argv[0]);
    count = dtr_api_opt_int(ctx, argc, argv, 1, 1);
    if (count < 1) {
        count = 1;
    }
    if (count > UI_MAX_STACK) {
        count = UI_MAX_STACK;
    }
    dtr_ui_vstack(rect, count, dtr_api_opt_int(ctx, argc, argv, 2, 0), out);

    arr = JS_NewArray(ctx);
    for (idx = 0; idx < count; ++idx) {
        JS_SetPropertyUint32(ctx, arr, (uint32_t)idx, prv_rect_to_js(ctx, out[idx]));
    }
    return arr;
}

// ------------------------------------------------------------------
// ui.place(parent, ax, ay, w, h) → {x, y, w, h}
// ------------------------------------------------------------------

static JSValue js_ui_place(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_ui_rect_t parent;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    parent = prv_js_to_rect(ctx, argv[0]);
    return prv_rect_to_js(ctx,
                          dtr_ui_place(parent,
                                       dtr_api_opt_float(ctx, argc, argv, 1, 0.5),
                                       dtr_api_opt_float(ctx, argc, argv, 2, 0.5),
                                       dtr_api_opt_int(ctx, argc, argv, 3, 0),
                                       dtr_api_opt_int(ctx, argc, argv, 4, 0)));
}

// ---- Function list ----------------------------------------------------

// ------------------------------------------------------------------
// ui.groupPush(rect, clip?) → bool
// ------------------------------------------------------------------

static JSValue js_ui_group_push(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_ui_rect_t  rect;
    bool           clip;
    dtr_console_t *con;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }
    con  = dtr_api_get_console(ctx);
    rect = prv_js_to_rect(ctx, argv[0]);
    clip = argc >= 2 ? (bool)JS_ToBool(ctx, argv[1]) : false;
    return JS_NewBool(ctx, dtr_ui_group_push(con->ui, rect, clip));
}

// ------------------------------------------------------------------
// ui.groupPop() → undefined
// ------------------------------------------------------------------

static JSValue js_ui_group_pop(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    (void)argc;
    (void)argv;
    con = dtr_api_get_console(ctx);
    dtr_ui_group_pop(con->ui);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// ui.groupRect() → {x, y, w, h}
// ------------------------------------------------------------------

static JSValue js_ui_group_rect(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    (void)argc;
    (void)argv;
    con = dtr_api_get_console(ctx);
    return prv_rect_to_js(ctx, dtr_ui_group_current(con->ui));
}

// ------------------------------------------------------------------
// ui.fit(rect) → {x, y, w, h}
// ------------------------------------------------------------------

static JSValue js_ui_fit(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    con = dtr_api_get_console(ctx);
    return prv_rect_to_js(ctx, dtr_ui_fit(con->ui, prv_js_to_rect(ctx, argv[0])));
}

// ------------------------------------------------------------------
// ui.panel(rect, sx, sy, sw, sh, border) → undefined
// ------------------------------------------------------------------

static JSValue js_ui_panel(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    if (argc < 6) {
        return JS_UNDEFINED;
    }
    con = dtr_api_get_console(ctx);
    dtr_ui_panel(con->ui,
                 prv_js_to_rect(ctx, argv[0]),
                 dtr_api_opt_int(ctx, argc, argv, 1, 0),
                 dtr_api_opt_int(ctx, argc, argv, 2, 0),
                 dtr_api_opt_int(ctx, argc, argv, 3, 8),
                 dtr_api_opt_int(ctx, argc, argv, 4, 8),
                 dtr_api_opt_int(ctx, argc, argv, 5, 2));
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// ui.withGroup(rect, fn, opts?) → undefined
// opts: { clip?: boolean }
// ------------------------------------------------------------------

static JSValue js_ui_with_group(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;
    dtr_ui_rect_t  rect;
    bool           clip;
    int32_t        depth_before;
    JSValue        opts_clip;
    JSValue        result;

    (void)this_val;
    if (argc < 2) {
        return JS_UNDEFINED;
    }

    con  = dtr_api_get_console(ctx);
    rect = prv_js_to_rect(ctx, argv[0]);
    clip = false;

    // opts (arg 2) may be an object with { clip: bool }
    if (argc >= 3 && JS_IsObject(argv[2])) {
        opts_clip = JS_GetPropertyStr(ctx, argv[2], "clip");
        if (!JS_IsUndefined(opts_clip)) {
            clip = (bool)JS_ToBool(ctx, opts_clip);
        }
        JS_FreeValue(ctx, opts_clip);
    }

    /*
     * Pop back to the depth before the push: at the depth limit the push fails and nothing of
     * the caller's is popped, and a callback that already popped its own group (or pushed and
     * left more) does not make this take another of the caller's
     */
    depth_before = con->ui->depth;
    (void)dtr_ui_group_push(con->ui, rect, clip);
    result = JS_Call(ctx, argv[1], JS_UNDEFINED, 0, NULL);
    while (con->ui->depth > depth_before) {
        dtr_ui_group_pop(con->ui);
    }

    if (JS_IsException(result)) {
        // Propagate the callback's exception to the caller.
        return result;
    }
    JS_FreeValue(ctx, result);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// ui.layout(rect, spec) → { [id]: {x, y, w, h} }
// ------------------------------------------------------------------

// One container whose children are still being read
typedef struct prv_layout_frame {
    JSValue  children; // Owned reference to the children array
    uint32_t length;
    uint32_t next;
    int32_t  parent;
} prv_layout_frame_t;

typedef struct prv_layout_state {
    JSContext          *ctx;
    dtr_graphics_t     *gfx;
    dtr_ui_flex_node_t *nodes;
    JSAtom             *ids;   // JS_ATOM_NULL for nodes without an id
    const char        **texts; // Text of each wrapping text node, NULL for the rest
    int32_t             count;
    int32_t             depth;
    prv_layout_frame_t  frames[DTR_UI_FLEX_MAX_DEPTH];
    JSValue             result;
} prv_layout_state_t;

// In the order of the DTR_UI_FLEX_ROW... and DTR_UI_FLEX_POSITION_... values
static const char *const PRV_DIR_NAMES[]      = {"row", "col", "row-reverse", "col-reverse"};
static const char *const PRV_POSITION_NAMES[] = {"relative", "absolute"};
static const char *const PRV_JUSTIFY_NAMES[]  = {
    "start",
    "center",
    "end",
    "between",
    "around",
    "evenly",
};
// Offset by one: index 0 is DTR_UI_FLEX_ALIGN_START
static const char *const PRV_ALIGN_NAMES[] = {"start", "center", "end", "stretch"};
// In the order of the DTR_UI_FLEX_CONTENT_... values
static const char *const PRV_CONTENT_NAMES[] = {
    "stretch",
    "start",
    "center",
    "end",
    "between",
    "around",
    "evenly",
};

static int32_t prv_to_px(double num)
{
    if (!(num > 0.0)) {
        return 0;
    }
    if (num > (double)DTR_UI_FLEX_MAX_SIZE) {
        return DTR_UI_FLEX_MAX_SIZE;
    }
    return (int32_t)num;
}

/*
 * Property readers. Each leaves *out untouched when the property is
 * undefined or null, and returns false when a JS exception is pending.
 */

static bool prv_prop_px(JSContext *ctx, JSValueConst obj, const char *name, int32_t *out)
{
    JSValue prop;
    double  num;
    int     err;

    prop = JS_GetPropertyStr(ctx, obj, name);
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }
    err = JS_ToFloat64(ctx, &num, prop);
    JS_FreeValue(ctx, prop);
    if (err != 0) {
        return false;
    }
    *out = prv_to_px(num);
    return true;
}

// Parse "<number>%" into a percentage. Returns false if the text is anything else.
static bool prv_parse_percent(const char *str, double *out)
{
    char  *end;
    double num;

    num = SDL_strtod(str, &end);
    if (end == str || SDL_isnan(num) || SDL_isinf(num)) {
        return false;
    }
    while (SDL_isspace((unsigned char)*end)) {
        ++end;
    }
    if (*end != '%') {
        return false;
    }
    ++end;
    while (SDL_isspace((unsigned char)*end)) {
        ++end;
    }
    if (*end != '\0') {
        return false;
    }
    *out = num;
    return true;
}

// A length: a number of pixels, or a string such as "50%". Insets may be negative.
static bool prv_prop_len(JSContext         *ctx,
                         JSValueConst       obj,
                         const char        *name,
                         bool               allow_negative,
                         dtr_ui_flex_len_t *out)
{
    JSValue     prop;
    const char *str;
    double      num;
    bool        parsed;
    int         err;

    prop = JS_GetPropertyStr(ctx, obj, name);
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }

    if (JS_IsString(prop)) {
        str = JS_ToCString(ctx, prop);
        JS_FreeValue(ctx, prop);
        if (str == NULL) {
            return false;
        }
        num    = 0.0;
        parsed = prv_parse_percent(str, &num);
        if (!parsed) {
            JS_ThrowTypeError(
                ctx,
                "ui.layout: %s must be a number or a percentage like '50%%', got '%s'",
                name,
                str);
        }
        JS_FreeCString(ctx, str);
        if (!parsed) {
            return false;
        }
        if (num > (double)DTR_UI_FLEX_MAX_PERCENT) {
            num = (double)DTR_UI_FLEX_MAX_PERCENT;
        } else if (num < -(double)DTR_UI_FLEX_MAX_PERCENT) {
            num = -(double)DTR_UI_FLEX_MAX_PERCENT;
        }
        if (num < 0.0 && !allow_negative) {
            num = 0.0;
        }
        *out = dtr_ui_flex_percent((float)num);
        return true;
    }

    err = JS_ToFloat64(ctx, &num, prop);
    JS_FreeValue(ctx, prop);
    if (err != 0) {
        return false;
    }
    if (allow_negative && num < 0.0) {
        *out = dtr_ui_flex_px(-prv_to_px(-num));
    } else {
        *out = dtr_ui_flex_px(prv_to_px(num));
    }
    return true;
}

static bool prv_prop_bool(JSContext *ctx, JSValueConst obj, const char *name, bool *out)
{
    JSValue prop;
    int     truthy;

    prop = JS_GetPropertyStr(ctx, obj, name);
    if (JS_IsException(prop)) {
        return false;
    }
    truthy = JS_ToBool(ctx, prop);
    JS_FreeValue(ctx, prop);
    if (truthy < 0) {
        return false;
    }
    *out = truthy != 0;
    return true;
}

static bool prv_prop_factor(JSContext *ctx, JSValueConst obj, const char *name, float *out)
{
    JSValue prop;
    double  num;
    int     err;

    prop = JS_GetPropertyStr(ctx, obj, name);
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }
    err = JS_ToFloat64(ctx, &num, prop);
    JS_FreeValue(ctx, prop);
    if (err != 0) {
        return false;
    }
    if (!(num > 0.0)) {
        num = 0.0;
    }
    if (num > (double)DTR_UI_FLEX_MAX_FACTOR) {
        num = (double)DTR_UI_FLEX_MAX_FACTOR;
    }
    *out = (float)num;
    return true;
}

static bool prv_prop_enum(JSContext         *ctx,
                          JSValueConst       obj,
                          const char        *name,
                          const char *const *names,
                          int32_t            count,
                          int32_t            first,
                          uint8_t           *out)
{
    JSValue     prop;
    const char *str;
    int32_t     idx;

    prop = JS_GetPropertyStr(ctx, obj, name);
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }
    str = JS_ToCString(ctx, prop);
    JS_FreeValue(ctx, prop);
    if (str == NULL) {
        return false;
    }
    for (idx = 0; idx < count; ++idx) {
        if (SDL_strcmp(str, names[idx]) == 0) {
            *out = (uint8_t)(first + idx);
            JS_FreeCString(ctx, str);
            return true;
        }
    }
    JS_ThrowTypeError(ctx, "ui.layout: unknown %s '%s'", name, str);
    JS_FreeCString(ctx, str);
    return false;
}

// pad: a number for all four sides, or [top, right, bottom, left]
static bool prv_prop_pad(JSContext *ctx, JSValueConst obj, dtr_ui_flex_node_t *node)
{
    JSValue  prop;
    JSValue  item;
    double   num;
    int32_t  sides[4];
    uint32_t idx;
    int      err;

    prop = JS_GetPropertyStr(ctx, obj, "pad");
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }

    if (JS_IsArray(prop)) {
        for (idx = 0; idx < 4; ++idx) {
            item = JS_GetPropertyUint32(ctx, prop, idx);
            num  = 0.0;
            err  = JS_IsUndefined(item) ? 0 : JS_ToFloat64(ctx, &num, item);
            JS_FreeValue(ctx, item);
            if (err != 0) {
                JS_FreeValue(ctx, prop);
                return false;
            }
            sides[idx] = prv_to_px(num);
        }
    } else {
        err = JS_ToFloat64(ctx, &num, prop);
        if (err != 0) {
            JS_FreeValue(ctx, prop);
            return false;
        }
        for (idx = 0; idx < 4; ++idx) {
            sides[idx] = prv_to_px(num);
        }
    }
    JS_FreeValue(ctx, prop);

    node->pad_top    = sides[0];
    node->pad_right  = sides[1];
    node->pad_bottom = sides[2];
    node->pad_left   = sides[3];
    return true;
}

// snap: a cell size for both axes, or [width, height] where 0 leaves an axis alone
static bool prv_prop_snap(JSContext *ctx, JSValueConst obj, dtr_ui_flex_node_t *node)
{
    JSValue  prop;
    JSValue  item;
    double   num;
    int32_t  cells[2];
    uint32_t idx;
    int      err;

    prop = JS_GetPropertyStr(ctx, obj, "snap");
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }

    if (JS_IsArray(prop)) {
        for (idx = 0; idx < 2; ++idx) {
            item = JS_GetPropertyUint32(ctx, prop, idx);
            num  = 0.0;
            err  = JS_IsUndefined(item) ? 0 : JS_ToFloat64(ctx, &num, item);
            JS_FreeValue(ctx, item);
            if (err != 0) {
                JS_FreeValue(ctx, prop);
                return false;
            }
            cells[idx] = prv_to_px(num);
        }
    } else {
        err = JS_ToFloat64(ctx, &num, prop);
        if (err != 0) {
            JS_FreeValue(ctx, prop);
            return false;
        }
        cells[0] = prv_to_px(num);
        cells[1] = cells[0];
    }
    JS_FreeValue(ctx, prop);

    node->snap_w = cells[0];
    node->snap_h = cells[1];
    return true;
}

/*
 * text: the node's content size is the string measured in the current font.
 * With wrap set the string is kept, so its height can be measured again at
 * the width the node is given.
 */
static bool prv_prop_text(prv_layout_state_t *lay, JSValueConst obj, int32_t idx)
{
    dtr_ui_flex_node_t *node;
    JSValue             prop;
    const char         *str;

    node = &lay->nodes[idx];

    prop = JS_GetPropertyStr(lay->ctx, obj, "text");
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }
    str = JS_ToCString(lay->ctx, prop);
    JS_FreeValue(lay->ctx, prop);
    if (str == NULL) {
        return false;
    }
    if (lay->gfx != NULL) {
        node->content_w = dtr_gfx_text_width(lay->gfx, str);
        node->content_h = dtr_gfx_text_height(lay->gfx, str);
    }
    if (node->wrap) {
        node->measure   = true;
        lay->texts[idx] = str;
        return true;
    }
    JS_FreeCString(lay->ctx, str);
    return true;
}

// Height of a wrapping text node's string when wrapped to `width` pixels
static int32_t prv_layout_measure(void *user, int32_t index, int32_t width)
{
    const prv_layout_state_t *lay;

    lay = user;
    if (lay->gfx == NULL || lay->texts[index] == NULL) {
        return lay->nodes[index].content_h;
    }
    return dtr_gfx_text_wrap_height(lay->gfx, lay->texts[index], width);
}

/*
 * gap, rowGap, colGap: gap sets both axes and the other two override one.
 * rowGap separates rows and colGap separates columns, whichever of the two
 * the node's direction makes its lines.
 */
static bool prv_layout_gaps(JSContext *ctx, JSValueConst obj, dtr_ui_flex_node_t *node)
{
    int32_t gap;
    int32_t row_gap;
    int32_t col_gap;
    bool    horizontal;

    gap = 0;
    if (!prv_prop_px(ctx, obj, "gap", &gap)) {
        return false;
    }
    row_gap = gap;
    col_gap = gap;
    if (!prv_prop_px(ctx, obj, "rowGap", &row_gap) || !prv_prop_px(ctx, obj, "colGap", &col_gap)) {
        return false;
    }

    horizontal     = node->dir == DTR_UI_FLEX_ROW || node->dir == DTR_UI_FLEX_ROW_REVERSE;
    node->gap      = horizontal ? col_gap : row_gap;
    node->line_gap = horizontal ? row_gap : col_gap;
    return true;
}

// id: reserve a key in the result object, rejecting duplicates
static bool prv_prop_id(prv_layout_state_t *lay, JSValueConst obj, int32_t idx)
{
    JSValue prop;
    JSAtom  atom;
    int     has;

    prop = JS_GetPropertyStr(lay->ctx, obj, "id");
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }
    atom = JS_ValueToAtom(lay->ctx, prop);
    JS_FreeValue(lay->ctx, prop);
    if (atom == JS_ATOM_NULL) {
        return false;
    }
    lay->ids[idx] = atom;

    has = JS_HasProperty(lay->ctx, lay->result, atom);
    if (has < 0) {
        return false;
    }
    if (has > 0) {
        JS_ThrowTypeError(lay->ctx, "ui.layout: duplicate id");
        return false;
    }
    return JS_SetProperty(lay->ctx, lay->result, atom, JS_NULL) >= 0;
}

// children: queue a non-empty array so its items are read next
static bool prv_prop_children(prv_layout_state_t *lay, JSValueConst obj, int32_t idx)
{
    JSValue             prop;
    int64_t             length;
    prv_layout_frame_t *frame;

    prop = JS_GetPropertyStr(lay->ctx, obj, "children");
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }
    if (!JS_IsArray(prop)) {
        JS_FreeValue(lay->ctx, prop);
        JS_ThrowTypeError(lay->ctx, "ui.layout: children must be an array");
        return false;
    }
    length = 0;
    if (JS_GetLength(lay->ctx, prop, &length) != 0) {
        JS_FreeValue(lay->ctx, prop);
        return false;
    }
    if (length <= 0) {
        JS_FreeValue(lay->ctx, prop);
        return true;
    }
    // Frame N holds the children of a node at depth N + 1
    if (lay->depth + 1 >= DTR_UI_FLEX_MAX_DEPTH) {
        JS_FreeValue(lay->ctx, prop);
        JS_ThrowRangeError(
            lay->ctx, "ui.layout: nested deeper than %d levels", DTR_UI_FLEX_MAX_DEPTH);
        return false;
    }
    if (length > DTR_UI_FLEX_MAX_NODES) {
        length = DTR_UI_FLEX_MAX_NODES + 1;
    }

    frame           = &lay->frames[lay->depth];
    frame->children = prop;
    frame->length   = (uint32_t)length;
    frame->next     = 0;
    frame->parent   = idx;
    lay->depth++;
    return true;
}

static bool prv_layout_enums(JSContext *ctx, JSValueConst obj, dtr_ui_flex_node_t *node)
{
    return prv_prop_enum(ctx,
                         obj,
                         "dir",
                         PRV_DIR_NAMES,
                         DTR_UI_FLEX_DIR_COUNT,
                         DTR_UI_FLEX_ROW,
                         &node->dir) &&
           prv_prop_enum(ctx,
                         obj,
                         "justify",
                         PRV_JUSTIFY_NAMES,
                         DTR_UI_FLEX_JUSTIFY_COUNT,
                         DTR_UI_FLEX_JUSTIFY_START,
                         &node->justify) &&
           prv_prop_enum(
               ctx, obj, "align", PRV_ALIGN_NAMES, 4, DTR_UI_FLEX_ALIGN_START, &node->align) &&
           prv_prop_enum(ctx,
                         obj,
                         "alignSelf",
                         PRV_ALIGN_NAMES,
                         4,
                         DTR_UI_FLEX_ALIGN_START,
                         &node->align_self) &&
           prv_prop_enum(ctx,
                         obj,
                         "alignContent",
                         PRV_CONTENT_NAMES,
                         DTR_UI_FLEX_CONTENT_COUNT,
                         DTR_UI_FLEX_CONTENT_STRETCH,
                         &node->align_content) &&
           prv_prop_enum(ctx,
                         obj,
                         "position",
                         PRV_POSITION_NAMES,
                         2,
                         DTR_UI_FLEX_POSITION_RELATIVE,
                         &node->position);
}

static bool prv_layout_lengths(JSContext *ctx, JSValueConst obj, dtr_ui_flex_node_t *node)
{
    return prv_prop_len(ctx, obj, "w", false, &node->width) &&
           prv_prop_len(ctx, obj, "h", false, &node->height) &&
           prv_prop_len(ctx, obj, "basis", false, &node->basis) &&
           prv_prop_len(ctx, obj, "minW", false, &node->min_w) &&
           prv_prop_len(ctx, obj, "maxW", false, &node->max_w) &&
           prv_prop_len(ctx, obj, "minH", false, &node->min_h) &&
           prv_prop_len(ctx, obj, "maxH", false, &node->max_h) &&
           prv_prop_len(ctx, obj, "left", true, &node->left) &&
           prv_prop_len(ctx, obj, "top", true, &node->top) &&
           prv_prop_len(ctx, obj, "right", true, &node->right) &&
           prv_prop_len(ctx, obj, "bottom", true, &node->bottom);
}

// Append one spec object as a node. Returns false with a JS exception pending.
static bool prv_layout_node(prv_layout_state_t *lay, JSValueConst obj, int32_t parent)
{
    JSContext          *ctx;
    dtr_ui_flex_node_t *node;
    int32_t             idx;

    ctx = lay->ctx;
    if (!JS_IsObject(obj) || JS_IsArray(obj)) {
        JS_ThrowTypeError(ctx, "ui.layout: every node must be an object");
        return false;
    }
    if (lay->count >= DTR_UI_FLEX_MAX_NODES) {
        JS_ThrowRangeError(ctx, "ui.layout: more than %d nodes", DTR_UI_FLEX_MAX_NODES);
        return false;
    }

    idx  = lay->count++;
    node = &lay->nodes[idx];
    dtr_ui_flex_node_init(node, parent);

    return prv_layout_enums(ctx, obj, node) && prv_layout_lengths(ctx, obj, node) &&
           prv_prop_bool(ctx, obj, "hidden", &node->hidden) &&
           prv_prop_bool(ctx, obj, "wrap", &node->wrap) &&
           prv_prop_bool(ctx, obj, "scroll", &node->scroll) && prv_prop_text(lay, obj, idx) &&
           prv_layout_gaps(ctx, obj, node) && prv_prop_pad(ctx, obj, node) &&
           prv_prop_snap(ctx, obj, node) && prv_prop_factor(ctx, obj, "aspect", &node->aspect) &&
           prv_prop_factor(ctx, obj, "grow", &node->grow) &&
           prv_prop_factor(ctx, obj, "shrink", &node->shrink) && prv_prop_id(lay, obj, idx) &&
           prv_prop_children(lay, obj, idx);
}

// A node's rect, plus the size its content needs as contentW and contentH
static JSValue prv_node_to_js(JSContext *ctx, const dtr_ui_flex_node_t *node)
{
    JSValue obj;

    obj = prv_rect_to_js(ctx, node->rect);
    JS_SetPropertyStr(ctx, obj, "contentW", JS_NewInt32(ctx, node->extent_w));
    JS_SetPropertyStr(ctx, obj, "contentH", JS_NewInt32(ctx, node->extent_h));
    return obj;
}

// Read the whole spec tree without recursion, depth-first in document order
static bool prv_layout_read(prv_layout_state_t *lay, JSValueConst spec)
{
    prv_layout_frame_t *frame;
    JSValue             item;
    bool                read_ok;

    if (!prv_layout_node(lay, spec, DTR_UI_FLEX_NONE)) {
        return false;
    }
    while (lay->depth > 0) {
        frame = &lay->frames[lay->depth - 1];
        if (frame->next >= frame->length) {
            JS_FreeValue(lay->ctx, frame->children);
            lay->depth--;
            continue;
        }
        item = JS_GetPropertyUint32(lay->ctx, frame->children, frame->next);
        frame->next++;
        if (JS_IsException(item)) {
            return false;
        }
        read_ok = prv_layout_node(lay, item, frame->parent);
        JS_FreeValue(lay->ctx, item);
        if (!read_ok) {
            return false;
        }
    }
    return true;
}

static JSValue js_ui_layout(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    prv_layout_state_t lay;
    JSValue            out;
    int32_t            idx;
    bool               solved;

    (void)this_val;
    if (argc < 2) {
        return JS_ThrowTypeError(ctx, "ui.layout: expected (rect, spec)");
    }
    if (!JS_IsObject(argv[0])) {
        return JS_ThrowTypeError(ctx, "ui.layout: rect must be an object");
    }

    lay.ctx   = ctx;
    lay.gfx   = dtr_api_draw_target(ctx); // Text is measured in the layer it is drawn in
    lay.count = 0;
    lay.depth = 0;
    lay.nodes = DTR_CALLOC(DTR_UI_FLEX_MAX_NODES, sizeof(dtr_ui_flex_node_t));
    lay.ids   = DTR_CALLOC(DTR_UI_FLEX_MAX_NODES, sizeof(JSAtom));
    lay.texts = DTR_CALLOC(DTR_UI_FLEX_MAX_NODES, sizeof(const char *));
    if (lay.nodes == NULL || lay.ids == NULL || lay.texts == NULL) {
        DTR_FREE(lay.nodes);
        DTR_FREE(lay.ids);
        DTR_FREE((void *)lay.texts);
        return JS_ThrowOutOfMemory(ctx);
    }
    // No prototype, so ids such as "constructor" are ordinary keys
    lay.result = JS_NewObjectProto(ctx, JS_NULL);

    solved = !JS_IsException(lay.result) && prv_layout_read(&lay, argv[1]);
    if (solved &&
        !dtr_ui_flex_solve_measured(
            lay.nodes, lay.count, prv_js_to_rect(ctx, argv[0]), prv_layout_measure, &lay)) {
        JS_ThrowRangeError(ctx, "ui.layout: invalid layout tree");
        solved = false;
    }
    for (idx = 0; solved && idx < lay.count; ++idx) {
        if (lay.ids[idx] != JS_ATOM_NULL) {
            solved = JS_SetProperty(
                         ctx, lay.result, lay.ids[idx], prv_node_to_js(ctx, &lay.nodes[idx])) >= 0;
        }
    }

    // Release everything still held, whether or not the layout succeeded
    while (lay.depth > 0) {
        lay.depth--;
        JS_FreeValue(ctx, lay.frames[lay.depth].children);
    }
    for (idx = 0; idx < lay.count; ++idx) {
        JS_FreeAtom(ctx, lay.ids[idx]);
        JS_FreeCString(ctx, lay.texts[idx]);
    }
    DTR_FREE(lay.nodes);
    DTR_FREE(lay.ids);
    DTR_FREE((void *)lay.texts);

    out = lay.result;
    if (!solved) {
        JS_FreeValue(ctx, out);
        return JS_EXCEPTION;
    }
    return out;
}

// ------------------------------------------------------------------
// ui.press(id, rect [, button])
//   → {hover, held, pressed, released, clicked, x, y, dragX, dragY, clicks}
// ------------------------------------------------------------------

static void prv_pointer_input(const dtr_console_t *con, dtr_ui_pointer_input_t *inp)
{
    int32_t idx;

    SDL_memset(inp, 0, sizeof(*inp));
    inp->frame = con->frame_count;
    if (con->mouse == NULL) {
        return;
    }
    inp->pos_x = dtr_gfx_pixel((double)con->mouse->x);
    inp->pos_y = dtr_gfx_pixel((double)con->mouse->y);
    for (idx = 0; idx < DTR_UI_POINTER_BUTTONS && idx < (int32_t)DTR_MOUSE_BTN_COUNT; ++idx) {
        inp->down[idx]    = con->mouse->btn_current[idx];
        inp->pressed[idx] = con->mouse->btn_pressed[idx];
        inp->clicks[idx]  = (int32_t)con->mouse->btn_clicks[idx];
    }
    inp->wheel_x = con->mouse->wheel_x;
    inp->wheel_y = con->mouse->wheel;
}

static JSValue js_ui_press(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t         *con;
    dtr_ui_pointer_input_t inp;
    dtr_ui_press_t         res;
    dtr_ui_rect_t          rect;
    dtr_ui_rect_t          hit;
    const char            *str;
    size_t                 len;
    uint64_t               ident;
    int32_t                button;
    JSValue                obj;

    (void)this_val;
    if (argc < 2 || !JS_IsObject(argv[1])) {
        return JS_ThrowTypeError(ctx, "ui.press: expected an id and a rect");
    }
    button = dtr_api_opt_int(ctx, argc, argv, 2, 0);
    if (button < 0 || button >= DTR_UI_POINTER_BUTTONS) {
        return JS_ThrowRangeError(ctx, "ui.press: button must be 0, 1 or 2");
    }
    str = JS_ToCStringLen(ctx, &len, argv[0]);
    if (str == NULL) {
        return JS_EXCEPTION;
    }
    ident = dtr_ui_pointer_id(str, len);
    JS_FreeCString(ctx, str);

    con = dtr_api_get_console(ctx);
    prv_pointer_input(con, &inp);
    // A rect inside a group can only be hit where the group shows it
    rect = prv_js_to_rect(ctx, argv[1]);
    hit  = dtr_ui_fit(con->ui, rect);
    res  = dtr_ui_press(&con->ui_pointer, &inp, ident, hit, button);

    obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "hover", JS_NewBool(ctx, res.hover));
    JS_SetPropertyStr(ctx, obj, "held", JS_NewBool(ctx, res.held));
    JS_SetPropertyStr(ctx, obj, "pressed", JS_NewBool(ctx, res.pressed));
    JS_SetPropertyStr(ctx, obj, "released", JS_NewBool(ctx, res.released));
    JS_SetPropertyStr(ctx, obj, "clicked", JS_NewBool(ctx, res.clicked));
    // Counted from the rect as the cart gave it, not from the part a group shows
    JS_SetPropertyStr(ctx, obj, "x", JS_NewInt64(ctx, (int64_t)inp.pos_x - (int64_t)rect.pos_x));
    JS_SetPropertyStr(ctx, obj, "y", JS_NewInt64(ctx, (int64_t)inp.pos_y - (int64_t)rect.pos_y));
    JS_SetPropertyStr(ctx, obj, "dragX", JS_NewInt32(ctx, res.drag_x));
    JS_SetPropertyStr(ctx, obj, "dragY", JS_NewInt32(ctx, res.drag_y));
    JS_SetPropertyStr(ctx, obj, "clicks", JS_NewInt32(ctx, res.clicks));
    return obj;
}

// ------------------------------------------------------------------
// ui.scroll(id, view, pos [, opts]) → {pos, max, thumb, dragging}
// ------------------------------------------------------------------

// Mixed into scroll ids so that ui.scroll("a") and ui.press("a") are different rects
#define PRV_SCROLL_ID_SALT UINT64_C(0x9e3779b97f4a7c15)

// A scroll amount: whole, 0 or more, and as large as an int32 allows
static int32_t prv_to_amount(double num)
{
    if (!(num > 0.0)) {
        return 0;
    }
    if (num > (double)INT32_MAX) {
        return INT32_MAX;
    }
    return (int32_t)num;
}

// Like prv_prop_px, without the layout's size limit
static bool prv_prop_amount(JSContext *ctx, JSValueConst obj, const char *name, int32_t *out)
{
    JSValue prop;
    double  num;
    int     err;

    prop = JS_GetPropertyStr(ctx, obj, name);
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }
    err = JS_ToFloat64(ctx, &num, prop);
    JS_FreeValue(ctx, prop);
    if (err != 0) {
        return false;
    }
    *out = prv_to_amount(num);
    return true;
}

static bool prv_scroll_dir(JSContext *ctx, JSValueConst opts, bool *horizontal)
{
    JSValue     prop;
    const char *str;
    bool        known;

    prop = JS_GetPropertyStr(ctx, opts, "dir");
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }
    str = JS_ToCString(ctx, prop);
    JS_FreeValue(ctx, prop);
    if (str == NULL) {
        return false;
    }
    *horizontal = SDL_strcmp(str, "row") == 0;
    known       = *horizontal || SDL_strcmp(str, "col") == 0;
    if (!known) {
        JS_ThrowTypeError(ctx, "ui.scroll: unknown dir '%s'", str);
    }
    JS_FreeCString(ctx, str);
    return known;
}

// Read opts into spec. Returns false when a JS exception is pending.
static bool prv_scroll_opts(JSContext *ctx, JSValueConst opts, dtr_ui_scroll_spec_t *spec)
{
    JSValue bar;
    int32_t size;
    int32_t content;
    int32_t step;

    size    = -1;
    content = -1;
    step    = -1;
    if (!prv_scroll_dir(ctx, opts, &spec->horizontal) ||
        !prv_prop_amount(ctx, opts, "size", &size) ||
        !prv_prop_amount(ctx, opts, "content", &content) ||
        !prv_prop_amount(ctx, opts, "step", &step) ||
        !prv_prop_amount(ctx, opts, "minThumb", &spec->min_thumb)) {
        return false;
    }
    bar = JS_GetPropertyStr(ctx, opts, "bar");
    if (JS_IsException(bar)) {
        return false;
    }
    if (JS_IsObject(bar)) {
        spec->bar = prv_js_to_rect(ctx, bar);
    }
    JS_FreeValue(ctx, bar);

    // Negative means "not given"; the caller fills in the default
    spec->size    = size;
    spec->content = content;
    spec->step    = step;
    return true;
}

static JSValue js_ui_scroll(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t         *con;
    dtr_ui_pointer_input_t inp;
    dtr_ui_scroll_spec_t   spec;
    dtr_ui_scroll_t        res;
    const char            *str;
    size_t                 len;
    uint64_t               ident;
    double                 pos;
    int32_t                extent;
    JSValue                obj;

    (void)this_val;
    if (argc < 2 || !JS_IsObject(argv[1])) {
        return JS_ThrowTypeError(ctx, "ui.scroll: expected an id and a rect");
    }
    SDL_memset(&spec, 0, sizeof(spec));
    spec.size      = -1;
    spec.content   = -1;
    spec.step      = -1;
    spec.min_thumb = 4;
    if (argc >= 4 && JS_IsObject(argv[3]) && !prv_scroll_opts(ctx, argv[3], &spec)) {
        return JS_EXCEPTION;
    }
    pos = 0.0;
    if (argc >= 3 && !JS_IsUndefined(argv[2]) && JS_ToFloat64(ctx, &pos, argv[2]) != 0) {
        return JS_EXCEPTION;
    }
    spec.pos  = prv_to_amount(pos);
    spec.view = prv_js_to_rect(ctx, argv[1]);

    // Defaults: the view's own size and, for a ui.layout result, its content size
    if (spec.size < 0) {
        spec.size = spec.horizontal ? spec.view.width : spec.view.height;
    }
    if (spec.content < 0) {
        extent = spec.size;
        if (!prv_prop_amount(ctx, argv[1], spec.horizontal ? "contentW" : "contentH", &extent)) {
            return JS_EXCEPTION;
        }
        spec.content = extent;
    }
    if (spec.step < 0) {
        spec.step = spec.size / 8;
    }

    str = JS_ToCStringLen(ctx, &len, argv[0]);
    if (str == NULL) {
        return JS_EXCEPTION;
    }
    ident = dtr_ui_pointer_id(str, len) ^ PRV_SCROLL_ID_SALT;
    JS_FreeCString(ctx, str);
    if (ident == 0) {
        ident = 1;
    }

    con = dtr_api_get_console(ctx);
    prv_pointer_input(con, &inp);
    // Inside a group the wheel only works where the group shows the view
    spec.view = dtr_ui_fit(con->ui, spec.view);
    res       = dtr_ui_scroll(&con->ui_pointer, &inp, ident, &spec);

    obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "pos", JS_NewInt32(ctx, res.pos));
    JS_SetPropertyStr(ctx, obj, "max", JS_NewInt32(ctx, res.max));
    JS_SetPropertyStr(ctx, obj, "thumb", res.has_thumb ? prv_rect_to_js(ctx, res.thumb) : JS_NULL);
    JS_SetPropertyStr(ctx, obj, "dragging", JS_NewBool(ctx, res.dragging));
    return obj;
}

// ------------------------------------------------------------------
// ui.cell(rect, cellW [, cellH] [, opts]) → {col, row, index, x, y, w, h} | null
// ------------------------------------------------------------------

// A whole number that may be negative; fractions round down
static bool
prv_prop_whole(JSContext *ctx, JSValueConst obj, const char *name, int32_t *out, bool *present)
{
    JSValue prop;
    double  num;
    int     err;

    *present = false;
    prop     = JS_GetPropertyStr(ctx, obj, name);
    if (JS_IsException(prop)) {
        return false;
    }
    if (JS_IsUndefined(prop) || JS_IsNull(prop)) {
        return true;
    }
    err = JS_ToFloat64(ctx, &num, prop);
    JS_FreeValue(ctx, prop);
    if (err != 0) {
        return false;
    }
    if (SDL_isnan(num)) {
        num = 0.0;
    }
    num = SDL_floor(num);
    if (num > (double)INT32_MAX) {
        num = (double)INT32_MAX;
    }
    if (num < (double)INT32_MIN) {
        num = (double)INT32_MIN;
    }
    *out     = (int32_t)num;
    *present = true;
    return true;
}

// Reads the options of ui.cell; point is the place to test, has_point which of x and y it has
static bool prv_cell_opts(JSContext          *ctx,
                          JSValueConst        opts,
                          dtr_ui_cell_spec_t *spec,
                          int32_t            *point,
                          bool               *has_point)
{
    int32_t val;
    bool    present;

    if (!prv_prop_whole(ctx, opts, "firstCol", &spec->first_col, &present) ||
        !prv_prop_whole(ctx, opts, "firstRow", &spec->first_row, &present) ||
        !prv_prop_whole(ctx, opts, "cols", &spec->cols, &present)) {
        return false;
    }
    val = 0;
    if (!prv_prop_whole(ctx, opts, "count", &val, &present)) {
        return false;
    }
    if (present) {
        spec->count = val > 0 ? val : 0;
    }
    if (!prv_prop_whole(ctx, opts, "x", &val, &present)) {
        return false;
    }
    if (present) {
        point[0]     = val;
        has_point[0] = true;
    }
    if (!prv_prop_whole(ctx, opts, "y", &val, &present)) {
        return false;
    }
    if (present) {
        point[1]     = val;
        has_point[1] = true;
    }
    return true;
}

static JSValue js_ui_cell(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t     *con;
    dtr_ui_cell_spec_t spec;
    dtr_ui_cell_t      res;
    JSValueConst       opts;
    JSValue            obj;
    double             num;
    int32_t            point[2];
    bool               has_point[2];

    (void)this_val;
    if (argc < 2 || !JS_IsObject(argv[0])) {
        return JS_ThrowTypeError(ctx, "ui.cell: expected a rect and a cell size");
    }
    con = dtr_api_get_console(ctx);
    SDL_memset(&spec, 0, sizeof(spec));
    spec.rect  = prv_js_to_rect(ctx, argv[0]);
    spec.hit   = dtr_ui_fit(con->ui, spec.rect);
    spec.count = -1;
    if (JS_ToFloat64(ctx, &num, argv[1]) != 0) {
        return JS_EXCEPTION;
    }
    spec.cell_w = prv_to_amount(num);
    spec.cell_h = spec.cell_w;

    // The cell height may be left out, also when options follow
    opts = JS_UNDEFINED;
    if (argc > 2 && JS_IsObject(argv[2])) {
        opts = argv[2];
    } else if (argc > 2 && !JS_IsUndefined(argv[2]) && !JS_IsNull(argv[2])) {
        if (JS_ToFloat64(ctx, &num, argv[2]) != 0) {
            return JS_EXCEPTION;
        }
        spec.cell_h = prv_to_amount(num);
    }
    if (argc > 3 && JS_IsObject(argv[3])) {
        opts = argv[3];
    }

    point[0]     = 0;
    point[1]     = 0;
    has_point[0] = con->mouse != NULL;
    has_point[1] = con->mouse != NULL;
    if (con->mouse != NULL) {
        point[0] = dtr_gfx_pixel((double)con->mouse->x);
        point[1] = dtr_gfx_pixel((double)con->mouse->y);
    }
    if (JS_IsObject(opts) && !prv_cell_opts(ctx, opts, &spec, point, has_point)) {
        return JS_EXCEPTION;
    }
    if (!has_point[0] || !has_point[1]) {
        return JS_NULL;
    }

    res = dtr_ui_cell(&spec, point[0], point[1]);
    if (!res.hit) {
        return JS_NULL;
    }
    obj = prv_rect_to_js(ctx, res.rect);
    JS_SetPropertyStr(ctx, obj, "col", JS_NewInt32(ctx, res.col));
    JS_SetPropertyStr(ctx, obj, "row", JS_NewInt32(ctx, res.row));
    JS_SetPropertyStr(ctx, obj, "index", JS_NewInt32(ctx, res.index));
    return obj;
}

// ------------------------------------------------------------------
// ui.textField(text [, opts]) → {text, caret, changed, submitted, cancelled}
// ------------------------------------------------------------------

// This frame's keyboard, as the text field sees it
static void prv_text_keys(dtr_console_t *con, dtr_ui_text_keys_t *keys)
{
    dtr_key_state_t *state;
    bool             ctrl;
    bool             alt;
    bool             gui;

    SDL_memset(keys, 0, sizeof(*keys));
    state = con->keys;
    if (state == NULL) {
        return;
    }
    keys->left      = dtr_key_btnr(state, DTR_KEY_LEFT);
    keys->right     = dtr_key_btnr(state, DTR_KEY_RIGHT);
    keys->home      = dtr_key_btnp(state, DTR_KEY_HOME);
    keys->end       = dtr_key_btnp(state, DTR_KEY_END);
    keys->backspace = dtr_key_btnr(state, DTR_KEY_BACKSPACE);
    keys->del       = dtr_key_btnr(state, DTR_KEY_DELETE);
    keys->enter     = dtr_key_btnp(state, DTR_KEY_ENTER);
    keys->escape    = dtr_key_btnp(state, DTR_KEY_ESCAPE);

    // A shortcut such as Ctrl+S types nothing. Ctrl+Alt is AltGr, which does type.
    ctrl = dtr_key_btn(state, DTR_KEY_LCTRL) || dtr_key_btn(state, DTR_KEY_RCTRL);
    alt  = dtr_key_btn(state, DTR_KEY_LALT) || dtr_key_btn(state, DTR_KEY_RALT);
    gui  = dtr_key_btn(state, DTR_KEY_LGUI) || dtr_key_btn(state, DTR_KEY_RGUI);
    if (gui || (ctrl && !alt)) {
        return;
    }
    keys->typed     = con->text_typed;
    keys->typed_len = con->text_typed_len;
}

static JSValue js_ui_text_field(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t       *con;
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_opts_t   limits;
    dtr_ui_text_result_t res;
    JSValue              prop;
    JSValue              obj;
    const char          *text;
    const char          *allow;
    char                *buf;
    size_t               len;
    size_t               cap;
    int32_t              caret;
    int32_t              val;
    bool                 present;

    (void)this_val;
    if (argc < 1 || !JS_IsString(argv[0])) {
        return JS_ThrowTypeError(ctx, "ui.textField: expected the text as a string");
    }
    con = dtr_api_get_console(ctx);
    prv_text_keys(con, &keys);

    caret            = -1;
    allow            = NULL;
    limits.allow     = NULL;
    limits.allow_len = 0;
    limits.max_len   = -1;
    if (argc > 1 && JS_IsObject(argv[1])) {
        if (!prv_prop_whole(ctx, argv[1], "caret", &val, &present)) {
            return JS_EXCEPTION;
        }
        if (present) {
            caret = val > 0 ? val : 0;
        }
        if (!prv_prop_whole(ctx, argv[1], "max", &val, &present)) {
            return JS_EXCEPTION;
        }
        if (present) {
            limits.max_len = val > 0 ? val : 0;
        }
        prop = JS_GetPropertyStr(ctx, argv[1], "allow");
        if (JS_IsException(prop)) {
            return JS_EXCEPTION;
        }
        if (!JS_IsUndefined(prop) && !JS_IsNull(prop)) {
            allow = JS_ToCStringLen(ctx, &limits.allow_len, prop);
            JS_FreeValue(ctx, prop);
            if (allow == NULL) {
                return JS_EXCEPTION;
            }
            limits.allow = allow;
        }
    }

    text = JS_ToCStringLen(ctx, &len, argv[0]);
    if (text == NULL) {
        JS_FreeCString(ctx, allow);
        return JS_EXCEPTION;
    }
    cap = len + keys.typed_len;
    buf = DTR_MALLOC(cap + 1);
    if (buf == NULL) {
        JS_FreeCString(ctx, text);
        JS_FreeCString(ctx, allow);
        return JS_ThrowOutOfMemory(ctx);
    }
    SDL_memcpy(buf, text, len);
    JS_FreeCString(ctx, text);

    res = dtr_ui_text_edit(buf, len, cap, caret, &keys, &limits);
    JS_FreeCString(ctx, allow);

    obj = JS_NewObject(ctx);
    // An unchanged text goes back as the same string, so `===` holds
    JS_SetPropertyStr(ctx,
                      obj,
                      "text",
                      res.changed ? JS_NewStringLen(ctx, buf, res.len) : JS_DupValue(ctx, argv[0]));
    JS_SetPropertyStr(ctx, obj, "caret", JS_NewInt32(ctx, res.caret));
    JS_SetPropertyStr(ctx, obj, "changed", JS_NewBool(ctx, res.changed));
    JS_SetPropertyStr(ctx, obj, "submitted", JS_NewBool(ctx, res.submitted));
    JS_SetPropertyStr(ctx, obj, "cancelled", JS_NewBool(ctx, res.cancelled));
    DTR_FREE(buf);
    return obj;
}

static const JSCFunctionListEntry js_ui_funcs[] = {
    JS_CFUNC_DEF("rect", 4, js_ui_rect),
    JS_CFUNC_DEF("inset", 2, js_ui_inset),
    JS_CFUNC_DEF("anchor", 4, js_ui_anchor),
    JS_CFUNC_DEF("hsplit", 3, js_ui_hsplit),
    JS_CFUNC_DEF("vsplit", 3, js_ui_vsplit),
    JS_CFUNC_DEF("hstack", 3, js_ui_hstack),
    JS_CFUNC_DEF("vstack", 3, js_ui_vstack),
    JS_CFUNC_DEF("place", 5, js_ui_place),
    JS_CFUNC_DEF("groupPush", 2, js_ui_group_push),
    JS_CFUNC_DEF("groupPop", 0, js_ui_group_pop),
    JS_CFUNC_DEF("groupRect", 0, js_ui_group_rect),
    JS_CFUNC_DEF("fit", 1, js_ui_fit),
    JS_CFUNC_DEF("panel", 6, js_ui_panel),
    JS_CFUNC_DEF("withGroup", 3, js_ui_with_group),
    JS_CFUNC_DEF("layout", 2, js_ui_layout),
    JS_CFUNC_DEF("press", 3, js_ui_press),
    JS_CFUNC_DEF("scroll", 4, js_ui_scroll),
    JS_CFUNC_DEF("cell", 4, js_ui_cell),
    JS_CFUNC_DEF("textField", 2, js_ui_text_field),
};

void dtr_ui_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_ui_funcs, (int32_t)countof(js_ui_funcs));
    JS_SetPropertyStr(ctx, global, "ui", ns);
}
