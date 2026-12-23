/**
 * \file            col_api.c
 * \brief           JS collision helpers — rect, circle, point tests
 */

#include "api_common.h"

/*
 * Two shapes overlap when they have some area in common: those that only touch, as two tiles
 * side by side do, don't. All of it is in doubles, fractions and all, and a place that is no
 * number is in nothing.
 */

/** Read \p count numbers from the start of the arguments */
static void prv_read(JSContext *ctx, int argc, JSValueConst *argv, double *out, int count)
{
    for (int idx = 0; idx < count; ++idx) {
        out[idx] = dtr_api_opt_float(ctx, argc, argv, idx, 0.0);
    }
}

/** Whether a point is in a rectangle, whose left and top edges are its own */
static bool prv_point_in_rect(double px, double py, const double *rect)
{
    return px >= rect[0] && px < rect[0] + rect[2] && py >= rect[1] && py < rect[1] + rect[3];
}

/** How far a place is outside a side of a rectangle, 0 for one that is not */
static double prv_outside(double at, double start, double size)
{
    if (at >= start && at <= start + size) {
        return 0.0;
    }
    return at < start ? start - at : at - (start + size);
}

// ------------------------------------------------------------------
// Rect vs rect (AABB)
// ------------------------------------------------------------------

static JSValue js_col_rect(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double        box[8];
    const double *one = box;
    const double *two = box + 4;

    (void)this_val;
    prv_read(ctx, argc, argv, box, 8);
    if (one[2] <= 0.0 || one[3] <= 0.0 || two[2] <= 0.0 || two[3] <= 0.0) {
        return JS_FALSE;
    }
    return JS_NewBool(ctx,
                      one[0] < two[0] + two[2] && one[0] + one[2] > two[0] &&
                          one[1] < two[1] + two[3] && one[1] + one[3] > two[1]);
}

// ------------------------------------------------------------------
// Circle vs circle
// ------------------------------------------------------------------

static JSValue js_col_circ(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double arg[6]; // x1, y1, r1, x2, y2, r2
    double dx;
    double dy;
    double reach;

    (void)this_val;
    prv_read(ctx, argc, argv, arg, 6);
    if (arg[2] < 0.0 || arg[5] < 0.0) {
        return JS_FALSE;
    }
    dx    = arg[3] - arg[0];
    dy    = arg[4] - arg[1];
    reach = arg[2] + arg[5];
    return JS_NewBool(ctx, dx * dx + dy * dy < reach * reach);
}

// ------------------------------------------------------------------
// Point inside rect
// ------------------------------------------------------------------

static JSValue
js_col_point_rect(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double arg[6]; // px, py, rx, ry, rw, rh

    (void)this_val;
    prv_read(ctx, argc, argv, arg, 6);
    return JS_NewBool(ctx, prv_point_in_rect(arg[0], arg[1], arg + 2));
}

// ------------------------------------------------------------------
// Point inside circle
// ------------------------------------------------------------------

static JSValue
js_col_point_circ(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double arg[5]; // px, py, cx, cy, r
    double dx;
    double dy;

    (void)this_val;
    prv_read(ctx, argc, argv, arg, 5);
    if (arg[4] < 0.0) {
        return JS_FALSE;
    }
    dx = arg[0] - arg[2];
    dy = arg[1] - arg[3];
    return JS_NewBool(ctx, dx * dx + dy * dy < arg[4] * arg[4]);
}

// ------------------------------------------------------------------
// Circle vs rect
// ------------------------------------------------------------------

static JSValue js_col_circ_rect(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double        arg[7]; // cx, cy, cr, rx, ry, rw, rh
    const double *rect = arg + 3;
    double        dx;
    double        dy;

    (void)this_val;
    prv_read(ctx, argc, argv, arg, 7);
    // Not "<= 0", which a size that is no number is not either
    if (arg[2] < 0.0 || !(rect[2] > 0.0) || !(rect[3] > 0.0)) {
        return JS_FALSE;
    }
    // A circle with no radius is the point at its center
    if (arg[2] == 0.0) {
        return JS_NewBool(ctx, prv_point_in_rect(arg[0], arg[1], rect));
    }
    // From its center to the nearest point of the rectangle
    dx = prv_outside(arg[0], rect[0], rect[2]);
    dy = prv_outside(arg[1], rect[1], rect[3]);
    return JS_NewBool(ctx, dx * dx + dy * dy < arg[2] * arg[2]);
}

// ---- Function list ----------------------------------------------------

static const JSCFunctionListEntry js_col_funcs[] = {
    JS_CFUNC_DEF("rect", 8, js_col_rect),
    JS_CFUNC_DEF("circ", 6, js_col_circ),
    JS_CFUNC_DEF("pointRect", 6, js_col_point_rect),
    JS_CFUNC_DEF("pointCirc", 5, js_col_point_circ),
    JS_CFUNC_DEF("circRect", 7, js_col_circ_rect),
};

void dtr_col_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_col_funcs, (int32_t)countof(js_col_funcs));
    JS_SetPropertyStr(ctx, global, "col", ns);
}
