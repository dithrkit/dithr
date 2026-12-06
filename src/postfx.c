/**
 * \file            postfx.c
 * \brief           Software post-processing pipeline (CPU-based)
 */

#include "postfx.h"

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

// ------------------------------------------------------------------
// Lifecycle
// ------------------------------------------------------------------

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

// ------------------------------------------------------------------
// Stack management
// ------------------------------------------------------------------

/**
 * \brief           Clamp an effect strength to the documented 0..1 range
 *
 * Outside it the colour maths leaves 0..255, and converting a negative or
 * NaN float to an unsigned channel is undefined (and differs between the
 * SIMD and scalar paths).
 */
static float prv_clamp_strength(float strength)
{
    if (!(strength > 0.0f)) { // also catches NaN
        return 0.0f;
    }
    return strength > 1.0f ? 1.0f : strength;
}

void dtr_postfx_push(dtr_postfx_t *pfx, dtr_postfx_id_t id, float strength)
{
    if (pfx == NULL || pfx->count >= DTR_POSTFX_MAX_STACK || id >= DTR_POSTFX_BUILTIN_COUNT) {
        return;
    }

    pfx->stack[pfx->count].id       = id;
    pfx->stack[pfx->count].strength = prv_clamp_strength(strength);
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
    pfx->stack[index].params[param_idx] = isfinite(value) ? value : 0.0f;
}

// ------------------------------------------------------------------
// Effect helpers (all work in-place on RGBA buffer)
// ------------------------------------------------------------------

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

            // 4 pixels at a time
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

            // Scalar tail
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
    /*
     * Defensive: skip the effect entirely if dimensions are degenerate.
     * cx*cx + cy*cy is always >= 0; only zero when both w and h are zero,
     * which would otherwise produce a division by zero below.
     */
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
                // 4 vignette factors for consecutive x
                dtr_v4f dx  = dtr_v4f_add(dtr_v4f_splat((float)x - cx), v_step);
                dtr_v4f dsq = dtr_v4f_mul(dtr_v4f_add(dtr_v4f_mul(dx, dx), dy_sq_v), v_inv);
                dtr_v4f vig = dtr_v4f_max(dtr_v4f_sub(v_one, dtr_v4f_mul(dsq, v_hs)), v_zero);

                // Unpack 4 pixels, multiply RGB by per-pixel vignette, repack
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

            // Scalar tail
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

    // Color bleeding: shift R channel one pixel right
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

static void prv_apply_tint(const dtr_postfx_entry_t *entry, uint32_t *pixels, int32_t w, int32_t h)
{
    float target_r = entry->params[0];
    float target_g = entry->params[1];
    float target_b = entry->params[2];
    float strength = entry->strength;

    if (strength <= 0.0f) {
        return;
    }
    target_r = SDL_clamp(target_r, 0.0f, 255.0f);
    target_g = SDL_clamp(target_g, 0.0f, 255.0f);
    target_b = SDL_clamp(target_b, 0.0f, 255.0f);

    for (int32_t idx = 0; idx < w * h; ++idx) {
        uint32_t pixel = pixels[idx];
        float    red   = (float)PX_R(pixel);
        float    green = (float)PX_G(pixel);
        float    blue  = (float)PX_B(pixel);

        red += (target_r - red) * strength;
        green += (target_g - green) * strength;
        blue += (target_b - blue) * strength;
        pixels[idx] = PX_PACK((uint32_t)red, (uint32_t)green, (uint32_t)blue, PX_A(pixel));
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

    // Ensure scratch buffer is large enough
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

            // Shift R channel left
            rx = x - offset;
            if (rx < 0) {
                rx = 0;
            }
            r_src = temp[y * w + rx];
            r     = PX_R(r_src);

            // Shift B channel right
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

static void prv_apply_invert(uint32_t *pixels, int32_t w, int32_t h, float strength)
{
    for (int32_t idx = 0; idx < w * h; ++idx) {
        uint32_t pixel = pixels[idx];
        float    r     = (float)PX_R(pixel);
        float    g     = (float)PX_G(pixel);
        float    b     = (float)PX_B(pixel);

        r += (255.0f - 2.0f * r) * strength;
        g += (255.0f - 2.0f * g) * strength;
        b += (255.0f - 2.0f * b) * strength;
        pixels[idx] = PX_PACK((uint32_t)r, (uint32_t)g, (uint32_t)b, PX_A(pixel));
    }
}

// ------------------------------------------------------------------
// Apply full pipeline
// ------------------------------------------------------------------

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

            case DTR_POSTFX_TINT:
                prv_apply_tint(entry, pixels, w, h);
                break;

            case DTR_POSTFX_INVERT:
                prv_apply_invert(pixels, w, h, strength);
                break;

            case DTR_POSTFX_NONE:
            default:
                break;
        }
    }
}

// ------------------------------------------------------------------
// Name-based helpers
// ------------------------------------------------------------------

static const char *prv_effect_names[] =
    {"none", "crt", "scanlines", "bloom", "aberration", "tint", "invert"};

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
    if (id == DTR_POSTFX_NONE && SDL_strcasecmp(name, "none") != 0) {
        return -1;
    }
    pfx->count             = 1;
    pfx->stack[0].id       = id;
    pfx->stack[0].strength = 1.0f;
    SDL_strlcpy(pfx->stack[0].name, name, DTR_POSTFX_NAME_LEN);
    return 0;
}

bool dtr_postfx_push_name(dtr_postfx_t *pfx, const char *name, float strength)
{
    dtr_postfx_id_t id;

    if (pfx == NULL || name == NULL) {
        return false;
    }
    if (pfx->count >= DTR_POSTFX_MAX_STACK) {
        return false;
    }
    id = dtr_postfx_id_from_name(name);
    if (id == DTR_POSTFX_NONE && SDL_strcasecmp(name, "none") != 0) {
        return false;
    }
    pfx->stack[pfx->count].id       = id;
    pfx->stack[pfx->count].strength = prv_clamp_strength(strength);
    SDL_strlcpy(pfx->stack[pfx->count].name, name, DTR_POSTFX_NAME_LEN);
    ++pfx->count;
    return true;
}
