/**
 * \file            postfx.c
 * \brief           Software post-processing pipeline (CPU-based)
 */

#include "postfx.h"

#include "quickjs_compat.h"
#include "runtime.h"
#include "simd.h"

#include <math.h>
#if !defined(_WIN32)
#include <strings.h>
#endif

/*
 * RGBA8888 pixel helpers — matches SDL_PIXELFORMAT_RGBA8888 uint32 layout:
 *   bits 24-31 = R, 16-23 = G, 8-15 = B, 0-7 = A
 */
#define PX_R(px)            (((px) >> 24) & 0xFFu)
#define PX_G(px)            (((px) >> 16) & 0xFFu)
#define PX_B(px)            (((px) >> 8) & 0xFFu)
#define PX_A(px)            ((px) & 0xFFu)
#define PX_PACK(r, g, b, a) (((r) << 24) | ((g) << 16) | ((b) << 8) | (a))

/* ------------------------------------------------------------------ */
/*  Lifecycle                                                          */
/* ------------------------------------------------------------------ */

dtr_postfx_t *dtr_postfx_create(int32_t width, int32_t height)
{
    dtr_postfx_t *pfx;

    pfx = DTR_CALLOC(1, sizeof(dtr_postfx_t));
    if (pfx != NULL) {
        pfx->width  = width;
        pfx->height = height;
    }
    return pfx;
}

void dtr_postfx_destroy(dtr_postfx_t *pfx)
{
    if (pfx != NULL) {
        DTR_FREE(pfx->scratch);
    }
    DTR_FREE(pfx);
}

/* ------------------------------------------------------------------ */
/*  Stack management                                                   */
/* ------------------------------------------------------------------ */

void dtr_postfx_push(dtr_postfx_t *pfx, dtr_postfx_id_t id, float strength)
{
    if (pfx == NULL || pfx->count >= DTR_POSTFX_MAX_STACK || id >= DTR_POSTFX_BUILTIN_COUNT) {
        return;
    }

    pfx->stack[pfx->count].id           = id;
    pfx->stack[pfx->count].custom_index = -1;
    pfx->stack[pfx->count].strength     = strength;
    ++pfx->count;
}

void dtr_postfx_pop(dtr_postfx_t *pfx)
{
    if (pfx->count > 0) {
        --pfx->count;
    }
}

void dtr_postfx_clear(dtr_postfx_t *pfx)
{
    pfx->count = 0;
}

void dtr_postfx_set_param(dtr_postfx_t *pfx, int32_t index, int32_t param_idx, float value)
{
    if (index < 0 || index >= pfx->count) {
        return;
    }

    if (param_idx < 0 || param_idx >= DTR_POSTFX_MAX_PARAMS) {
        return;
    }
    pfx->stack[index].params[param_idx] = value;
}

void dtr_postfx_set_runtime(dtr_postfx_t *pfx, dtr_runtime_t *runtime)
{
    if (pfx != NULL) {
        pfx->runtime = runtime;
    }
}

/* ------------------------------------------------------------------ */
/*  Effect helpers (all work in-place on RGBA buffer)                   */
/* ------------------------------------------------------------------ */

/**
 * \brief           Apply scanline darkening (darken every other row)
 */
static void prv_apply_scanlines(uint32_t *pixels, int32_t w, int32_t h, float strength)
{
    float factor;

    factor = 1.0f - strength * 0.4f;

#if DTR_HAS_SIMD
    {
        dtr_v4i mask = dtr_v4i_splat(0xFF);
        dtr_v4f fv   = dtr_v4f_splat(factor);

        for (int32_t y = 0; y < h; y += 2) {
            int32_t row_off = y * w;
            int32_t x       = 0;

            /* 4 pixels at a time */
            for (; x + 3 < w; x += 4) {
                dtr_v4i px4 = dtr_v4i_load_u32(&pixels[row_off + x]);
                dtr_v4i r4  = dtr_v4i_and(dtr_v4i_srl(px4, 24), mask);
                dtr_v4i g4  = dtr_v4i_and(dtr_v4i_srl(px4, 16), mask);
                dtr_v4i b4  = dtr_v4i_and(dtr_v4i_srl(px4, 8), mask);
                dtr_v4i a4  = dtr_v4i_and(px4, mask);

                r4 = dtr_v4f_to_v4i(dtr_v4f_mul(dtr_v4i_to_v4f(r4), fv));
                g4 = dtr_v4f_to_v4i(dtr_v4f_mul(dtr_v4i_to_v4f(g4), fv));
                b4 = dtr_v4f_to_v4i(dtr_v4f_mul(dtr_v4i_to_v4f(b4), fv));

                dtr_v4i_store_u32(&pixels[row_off + x],
                                  dtr_v4i_or(dtr_v4i_or(dtr_v4i_sll(r4, 24), dtr_v4i_sll(g4, 16)),
                                             dtr_v4i_or(dtr_v4i_sll(b4, 8), a4)));
            }

            /* Scalar tail */
            for (; x < w; ++x) {
                uint32_t px = pixels[row_off + x];

                pixels[row_off + x] = PX_PACK((uint32_t)((float)PX_R(px) * factor),
                                              (uint32_t)((float)PX_G(px) * factor),
                                              (uint32_t)((float)PX_B(px) * factor),
                                              PX_A(px));
            }
        }
    }
#else
    for (int32_t y = 0; y < h; y += 2) {
        for (int32_t x = 0; x < w; ++x) {
            uint32_t px;
            uint32_t r;
            uint32_t g;
            uint32_t b;
            uint32_t a;

            px = pixels[y * w + x];
            r  = PX_R(px);
            g  = PX_G(px);
            b  = PX_B(px);
            a  = PX_A(px);

            r = (uint32_t)((float)r * factor);
            g = (uint32_t)((float)g * factor);
            b = (uint32_t)((float)b * factor);

            pixels[y * w + x] = PX_PACK(r, g, b, a);
        }
    }
#endif
}

/**
 * \brief           Apply CRT curvature + slight color bleeding
 */
static void prv_apply_crt(uint32_t *pixels, int32_t w, int32_t h, float strength)
{
    /*
     * Simple CRT effect:
     * 1. Barrel distortion (simulated by darkening edges)
     * 2. Color bleeding (shift R channel slightly right)
     *
     * The vignette uses dist² from center.  Since the formula is
     * vignette = 1 - dist² * strength * 0.5, we never need sqrt —
     * dist² = (dx²+dy²) / max_dist² is computed directly.
     */

    float cx;
    float cy;
    float inv_max_dist_sq;
    float half_strength;

    cx = (float)w * 0.5f;
    cy = (float)h * 0.5f;
    /* Defensive: skip the effect entirely if dimensions are degenerate.
     * cx*cx + cy*cy is always >= 0; only zero when both w and h are zero,
     * which would otherwise produce a division by zero below. */
    if (cx * cx + cy * cy < 1e-6f) {
        return;
    }
    inv_max_dist_sq = 1.0f / (cx * cx + cy * cy);
    half_strength   = strength * 0.5f;

#if DTR_HAS_SIMD
    {
        dtr_v4i i_mask = dtr_v4i_splat(0xFF);
        dtr_v4f v_inv  = dtr_v4f_splat(inv_max_dist_sq);
        dtr_v4f v_hs   = dtr_v4f_splat(half_strength);
        dtr_v4f v_one  = dtr_v4f_splat(1.0f);
        dtr_v4f v_zero = dtr_v4f_splat(0.0f);
        dtr_v4f v_step = dtr_v4f_set(0.0f, 1.0f, 2.0f, 3.0f);

        for (int32_t y = 0; y < h; ++y) {
            float   dy      = (float)y - cy;
            dtr_v4f dy_sq_v = dtr_v4f_splat(dy * dy);
            int32_t row_off = y * w;
            int32_t x       = 0;

            for (; x + 3 < w; x += 4) {
                /* 4 vignette factors for consecutive x */
                dtr_v4f dx  = dtr_v4f_add(dtr_v4f_splat((float)x - cx), v_step);
                dtr_v4f dsq = dtr_v4f_mul(dtr_v4f_add(dtr_v4f_mul(dx, dx), dy_sq_v), v_inv);
                dtr_v4f vig = dtr_v4f_max(dtr_v4f_sub(v_one, dtr_v4f_mul(dsq, v_hs)), v_zero);

                /* Unpack 4 pixels, multiply RGB by per-pixel vignette, repack */
                dtr_v4i px4 = dtr_v4i_load_u32(&pixels[row_off + x]);
                dtr_v4i r4  = dtr_v4i_and(dtr_v4i_srl(px4, 24), i_mask);
                dtr_v4i g4  = dtr_v4i_and(dtr_v4i_srl(px4, 16), i_mask);
                dtr_v4i b4  = dtr_v4i_and(dtr_v4i_srl(px4, 8), i_mask);
                dtr_v4i a4  = dtr_v4i_and(px4, i_mask);

                r4 = dtr_v4f_to_v4i(dtr_v4f_mul(dtr_v4i_to_v4f(r4), vig));
                g4 = dtr_v4f_to_v4i(dtr_v4f_mul(dtr_v4i_to_v4f(g4), vig));
                b4 = dtr_v4f_to_v4i(dtr_v4f_mul(dtr_v4i_to_v4f(b4), vig));

                dtr_v4i_store_u32(&pixels[row_off + x],
                                  dtr_v4i_or(dtr_v4i_or(dtr_v4i_sll(r4, 24), dtr_v4i_sll(g4, 16)),
                                             dtr_v4i_or(dtr_v4i_sll(b4, 8), a4)));
            }

            /* Scalar tail */
            for (; x < w; ++x) {
                float    dx_s     = (float)x - cx;
                float    dist_sq  = (dx_s * dx_s + dy * dy) * inv_max_dist_sq;
                float    vignette = 1.0f - dist_sq * half_strength;
                uint32_t px;

                if (vignette < 0.0f) {
                    vignette = 0.0f;
                }

                px                  = pixels[row_off + x];
                pixels[row_off + x] = PX_PACK((uint32_t)((float)PX_R(px) * vignette),
                                              (uint32_t)((float)PX_G(px) * vignette),
                                              (uint32_t)((float)PX_B(px) * vignette),
                                              PX_A(px));
            }
        }
    }
#else
    for (int32_t y = 0; y < h; ++y) {
        float   dy;
        float   dy_sq;
        int32_t row_off;

        dy      = (float)y - cy;
        dy_sq   = dy * dy;
        row_off = y * w;

        for (int32_t x = 0; x < w; ++x) {
            float    dx;
            float    dist_sq;
            float    vignette;
            uint32_t px;
            uint32_t r;
            uint32_t g;
            uint32_t b;
            uint32_t a;

            px = pixels[row_off + x];
            r  = PX_R(px);
            g  = PX_G(px);
            b  = PX_B(px);
            a  = PX_A(px);

            dx       = (float)x - cx;
            dist_sq  = (dx * dx + dy_sq) * inv_max_dist_sq;
            vignette = 1.0f - dist_sq * half_strength;

            if (vignette < 0.0f) {
                vignette = 0.0f;
            }

            r = (uint32_t)((float)r * vignette);
            g = (uint32_t)((float)g * vignette);
            b = (uint32_t)((float)b * vignette);

            pixels[row_off + x] = PX_PACK(r, g, b, a);
        }
    }
#endif

    /* Color bleeding: shift R channel one pixel right */
    if (strength > 0.3f) {
        for (int32_t y = 0; y < h; ++y) {
            int32_t row_off;

            row_off = y * w;
            for (int32_t x = w - 1; x > 0; --x) {
                uint32_t cur;
                uint32_t prev;
                uint32_t bleed_r;

                cur     = pixels[row_off + x];
                prev    = pixels[row_off + x - 1];
                bleed_r = PX_R(prev);

                cur                 = (cur & 0x00FFFFFFu) | (bleed_r << 24);
                pixels[row_off + x] = cur;
            }
        }
    }
}

/**
 * \brief           Simple bloom — brighten already bright pixels
 */
static void prv_apply_bloom(uint32_t *pixels, int32_t w, int32_t h, float strength)
{
    int32_t threshold;

    threshold = (int32_t)(200.0f - strength * 100.0f);
    if (threshold < 100) {
        threshold = 100;
    }

    for (int32_t y = 0; y < h; ++y) {
        for (int32_t x = 0; x < w; ++x) {
            uint32_t px;
            int32_t  r;
            int32_t  g;
            int32_t  b;
            uint32_t a;
            int32_t  lum;

            px = pixels[y * w + x];
            r  = (int32_t)PX_R(px);
            g  = (int32_t)PX_G(px);
            b  = (int32_t)PX_B(px);
            a  = PX_A(px);

            lum = (r + g + b) / 3;
            if (lum > threshold) {
                float boost;

                boost = 1.0f + strength * 0.3f;
                r     = (int32_t)((float)r * boost);
                g     = (int32_t)((float)g * boost);
                b     = (int32_t)((float)b * boost);

                if (r > 255) {
                    r = 255;
                }
                if (g > 255) {
                    g = 255;
                }
                if (b > 255) {
                    b = 255;
                }
            }

            pixels[y * w + x] = PX_PACK((uint32_t)r, (uint32_t)g, (uint32_t)b, a);
        }
    }
}

/**
 * \brief           Chromatic aberration — offset R and B channels
 *
 * Reuses pfx->scratch instead of allocating every frame.
 */
static void
prv_apply_aberration(dtr_postfx_t *pfx, uint32_t *pixels, int32_t w, int32_t h, float strength)
{
    int32_t   offset;
    uint32_t *temp;
    size_t    buf_sz;

    offset = (int32_t)(strength * 2.0f + 0.5f);
    if (offset < 1) {
        offset = 1;
    }

    /* Ensure scratch buffer is large enough */
    buf_sz = (size_t)w * (size_t)h * sizeof(uint32_t);
    if (pfx->scratch == NULL || pfx->width != w || pfx->height != h) {
        DTR_FREE(pfx->scratch);
        pfx->scratch = DTR_MALLOC(buf_sz);
        pfx->width   = w;
        pfx->height  = h;
        if (pfx->scratch == NULL) {
            return;
        }
    }

    temp = pfx->scratch;
    SDL_memcpy(temp, pixels, buf_sz);

    for (int32_t y = 0; y < h; ++y) {
        for (int32_t x = 0; x < w; ++x) {
            uint32_t center;
            uint32_t r_src;
            uint32_t b_src;
            uint32_t r;
            uint32_t g;
            uint32_t b;
            uint32_t a;
            int32_t  rx;
            int32_t  bx;

            center = temp[y * w + x];
            g      = PX_G(center);
            a      = PX_A(center);

            /* Shift R channel left */
            rx = x - offset;
            if (rx < 0) {
                rx = 0;
            }
            r_src = temp[y * w + rx];
            r     = PX_R(r_src);

            /* Shift B channel right */
            bx = x + offset;
            if (bx >= w) {
                bx = w - 1;
            }
            b_src = temp[y * w + bx];
            b     = PX_B(b_src);

            pixels[y * w + x] = PX_PACK(r, g, b, a);
        }
    }
}

static uint8_t prv_custom_channel(JSContext *ctx, JSValue tuple, uint32_t index, bool *valid)
{
    JSValue value;
    int32_t channel;

    value = JS_GetPropertyUint32(ctx, tuple, index);
    if (JS_ToInt32(ctx, &channel, value) != 0) {
        *valid = false;
        JS_FreeValue(ctx, value);
        return 0;
    }
    JS_FreeValue(ctx, value);
    if (channel < 0) {
        channel = 0;
    } else if (channel > 255) {
        channel = 255;
    }
    return (uint8_t)channel;
}

static bool prv_apply_custom(dtr_postfx_t             *pfx,
                             const dtr_postfx_entry_t *entry,
                             uint32_t                 *pixels,
                             int32_t                   w,
                             int32_t                   h)
{
    JSContext  *ctx;
    JSValue     global;
    JSValue     callbacks;
    JSValue     callback;
    JSValue     params;
    const char *name;

    if (pfx->runtime == NULL || pfx->runtime->ctx == NULL || pfx->runtime->error_active ||
        entry->custom_index < 0 || entry->custom_index >= pfx->custom_count) {
        return false;
    }

    ctx       = pfx->runtime->ctx;
    global    = JS_GetGlobalObject(ctx);
    callbacks = JS_GetPropertyStr(ctx, global, "__dithrPostfxCallbacks");
    name      = pfx->custom_names[entry->custom_index];
    params    = JS_NewArray(ctx);

    for (int32_t idx = 0; idx < DTR_POSTFX_MAX_PARAMS; ++idx) {
        JS_SetPropertyUint32(ctx, params, (uint32_t)idx, JS_NewFloat64(ctx, entry->params[idx]));
    }
    if (JS_FreezeObject(ctx, params) < 0) {
        JS_FreeValue(ctx, params);
        JS_FreeValue(ctx, callbacks);
        JS_FreeValue(ctx, global);
        dtr_runtime_capture_exception(pfx->runtime);
        return false;
    }

    if (!JS_IsObject(callbacks)) {
        JS_FreeValue(ctx, params);
        JS_FreeValue(ctx, callbacks);
        JS_FreeValue(ctx, global);
        JS_ThrowTypeError(ctx, "custom postfx '%s' is unavailable in this runtime", name);
        dtr_runtime_capture_exception(pfx->runtime);
        return false;
    }

    callback = JS_GetPropertyStr(ctx, callbacks, name);
    if (!JS_IsFunction(ctx, callback)) {
        JS_FreeValue(ctx, params);
        JS_FreeValue(ctx, callback);
        JS_FreeValue(ctx, callbacks);
        JS_FreeValue(ctx, global);
        JS_ThrowTypeError(ctx, "custom postfx '%s' is unavailable in this runtime", name);
        dtr_runtime_capture_exception(pfx->runtime);
        return false;
    }

    for (int32_t y = 0; y < h; ++y) {
        for (int32_t x = 0; x < w; ++x) {
            uint32_t px;
            JSValue  args[10];
            JSValue  result;

            px      = pixels[(y * w) + x];
            args[0] = JS_NewInt32(ctx, (int32_t)PX_R(px));
            args[1] = JS_NewInt32(ctx, (int32_t)PX_G(px));
            args[2] = JS_NewInt32(ctx, (int32_t)PX_B(px));
            args[3] = JS_NewInt32(ctx, (int32_t)PX_A(px));
            args[4] = JS_NewInt32(ctx, x);
            args[5] = JS_NewInt32(ctx, y);
            args[6] = JS_NewInt32(ctx, w);
            args[7] = JS_NewInt32(ctx, h);
            args[8] = JS_NewFloat64(ctx, entry->strength);
            args[9] = params;
            result  = JS_Call(ctx, callback, JS_UNDEFINED, countof(args), args);

            for (size_t arg_idx = 0; arg_idx < countof(args) - 1; ++arg_idx) {
                JS_FreeValue(ctx, args[arg_idx]);
            }

            if (JS_IsException(result)) {
                JS_FreeValue(ctx, params);
                JS_FreeValue(ctx, callback);
                JS_FreeValue(ctx, callbacks);
                JS_FreeValue(ctx, global);
                dtr_runtime_capture_exception(pfx->runtime);
                return false;
            }

            if (!JS_IsUndefined(result) && !JS_IsNull(result)) {
                int64_t length;
                bool    valid = true;
                JSValue len_val;
                uint8_t r;
                uint8_t g;
                uint8_t b;
                uint8_t a;

                if (!JS_IsArray(result)) {
                    valid = false;
                }
                len_val = valid ? JS_GetPropertyStr(ctx, result, "length") : JS_UNDEFINED;
                if (valid && JS_ToInt64(ctx, &length, len_val) != 0) {
                    valid = false;
                }
                JS_FreeValue(ctx, len_val);
                if (valid && length != 4) {
                    valid = false;
                }

                if (valid) {
                    r = prv_custom_channel(ctx, result, 0, &valid);
                    g = prv_custom_channel(ctx, result, 1, &valid);
                    b = prv_custom_channel(ctx, result, 2, &valid);
                    a = prv_custom_channel(ctx, result, 3, &valid);
                    if (valid) {
                        pixels[(y * w) + x] = PX_PACK((uint32_t)r, (uint32_t)g, (uint32_t)b, a);
                    }
                }

                if (!valid) {
                    JS_FreeValue(ctx, result);
                    JS_FreeValue(ctx, params);
                    JS_FreeValue(ctx, callback);
                    JS_FreeValue(ctx, callbacks);
                    JS_FreeValue(ctx, global);
                    JS_ThrowTypeError(
                        ctx, "custom postfx callback must return a 4-channel array or null");
                    dtr_runtime_capture_exception(pfx->runtime);
                    return false;
                }
            }
            JS_FreeValue(ctx, result);
        }
    }

    JS_FreeValue(ctx, params);
    JS_FreeValue(ctx, callback);
    JS_FreeValue(ctx, callbacks);
    JS_FreeValue(ctx, global);
    return true;
}

/* ------------------------------------------------------------------ */
/*  Apply full pipeline                                                */
/* ------------------------------------------------------------------ */

void dtr_postfx_apply(dtr_postfx_t *pfx, uint32_t *pixels, int32_t w, int32_t h)
{
    if (pfx == NULL || pfx->count == 0) {
        return;
    }

    for (int32_t idx = 0; idx < pfx->count; ++idx) {
        dtr_postfx_entry_t *entry;
        float               strength;

        entry    = &pfx->stack[idx];
        strength = entry->strength;

        switch (entry->id) {
            case DTR_POSTFX_SCANLINES:
                prv_apply_scanlines(pixels, w, h, strength);
                break;

            case DTR_POSTFX_CRT:
                prv_apply_crt(pixels, w, h, strength);
                break;

            case DTR_POSTFX_BLOOM:
                prv_apply_bloom(pixels, w, h, strength);
                break;

            case DTR_POSTFX_ABERRATION:
                prv_apply_aberration(pfx, pixels, w, h, strength);
                break;

            case DTR_POSTFX_CUSTOM:
                prv_apply_custom(pfx, entry, pixels, w, h);
                break;

            case DTR_POSTFX_NONE:
            default:
                break;
        }
    }
}

/* ------------------------------------------------------------------ */
/*  Name-based helpers                                                 */
/* ------------------------------------------------------------------ */

static const char *prv_effect_names[] = {"none", "crt", "scanlines", "bloom", "aberration"};

dtr_postfx_id_t dtr_postfx_id_from_name(const char *name)
{
    if (name == NULL) {
        return DTR_POSTFX_NONE;
    }
    for (int32_t idx = 0; idx < DTR_POSTFX_BUILTIN_COUNT; ++idx) {
        if (SDL_strcasecmp(name, prv_effect_names[idx]) == 0) {
            return (dtr_postfx_id_t)idx;
        }
    }
    return DTR_POSTFX_NONE;
}

const char **dtr_postfx_available(int32_t *out_count)
{
    if (out_count != NULL) {
        *out_count = DTR_POSTFX_BUILTIN_COUNT;
    }
    return prv_effect_names;
}

int32_t dtr_postfx_use(dtr_postfx_t *pfx, const char *name)
{
    dtr_postfx_id_t id;

    if (pfx == NULL || name == NULL) {
        return -1;
    }
    id = dtr_postfx_id_from_name(name);
    if (id != DTR_POSTFX_NONE || SDL_strcasecmp(name, "none") == 0) {
        pfx->stack[0].custom_index = -1;
    } else {
        bool found = false;
        for (int32_t idx = 0; idx < pfx->custom_count; ++idx) {
            if (SDL_strcasecmp(name, pfx->custom_names[idx]) == 0) {
                id                         = DTR_POSTFX_CUSTOM;
                pfx->stack[0].custom_index = idx;
                found                      = true;
                break;
            }
        }
        if (!found) {
            return -1;
        }
    }
    pfx->count             = 1;
    pfx->stack[0].id       = id;
    pfx->stack[0].strength = 1.0f;
    SDL_strlcpy(pfx->stack[0].name, name, DTR_POSTFX_NAME_LEN);
    return 0;
}

bool dtr_postfx_define(dtr_postfx_t *pfx, const char *name)
{
    if (pfx == NULL || name == NULL || name[0] == '\0' || strlen(name) >= DTR_POSTFX_NAME_LEN) {
        return false;
    }
    for (const char *ch = name; *ch != '\0'; ++ch) {
        if (!(SDL_isalnum((unsigned char)*ch) || *ch == '_' || *ch == '-')) {
            return false;
        }
    }
    if (SDL_strcasecmp(name, "__proto__") == 0 || SDL_strcasecmp(name, "prototype") == 0 ||
        SDL_strcasecmp(name, "constructor") == 0) {
        return false;
    }
    for (int32_t idx = 0; idx < DTR_POSTFX_BUILTIN_COUNT; ++idx) {
        if (SDL_strcasecmp(name, prv_effect_names[idx]) == 0) {
            return false;
        }
    }
    for (int32_t idx = 0; idx < pfx->custom_count; ++idx) {
        if (SDL_strcmp(name, pfx->custom_names[idx]) == 0) {
            return true;
        }
        if (SDL_strcasecmp(name, pfx->custom_names[idx]) == 0) {
            return false;
        }
    }
    if (pfx->custom_count >= DTR_POSTFX_MAX_CUSTOM) {
        return false;
    }
    SDL_strlcpy(pfx->custom_names[pfx->custom_count], name, DTR_POSTFX_NAME_LEN);
    ++pfx->custom_count;
    return true;
}

bool dtr_postfx_push_name(dtr_postfx_t *pfx, const char *name, float strength)
{
    dtr_postfx_id_t id;
    int32_t         custom_index = -1;

    if (pfx == NULL || name == NULL) {
        return false;
    }
    if (pfx->count >= DTR_POSTFX_MAX_STACK) {
        return false;
    }
    id = dtr_postfx_id_from_name(name);
    if (id == DTR_POSTFX_NONE && SDL_strcasecmp(name, "none") != 0) {
        for (int32_t idx = 0; idx < pfx->custom_count; ++idx) {
            if (SDL_strcasecmp(name, pfx->custom_names[idx]) == 0) {
                id           = DTR_POSTFX_CUSTOM;
                custom_index = idx;
                break;
            }
        }
        if (id != DTR_POSTFX_CUSTOM) {
            return false;
        }
    }
    pfx->stack[pfx->count].id           = id;
    pfx->stack[pfx->count].custom_index = custom_index;
    pfx->stack[pfx->count].strength     = strength;
    SDL_strlcpy(pfx->stack[pfx->count].name, name, DTR_POSTFX_NAME_LEN);
    ++pfx->count;
    return true;
}

int32_t dtr_postfx_custom_count(const dtr_postfx_t *pfx)
{
    return pfx != NULL ? pfx->custom_count : 0;
}

const char *dtr_postfx_custom_name(const dtr_postfx_t *pfx, int32_t index)
{
    if (pfx == NULL || index < 0 || index >= pfx->custom_count) {
        return NULL;
    }
    return pfx->custom_names[index];
}
