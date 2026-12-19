/**
 * \file            graphics_sheet.c
 * \brief           Sprite-sheet loading: RGBA quantisation, hex-string load,
 *                  blank sheet allocation.
 */

#include "graphics.h"
#include "graphics_internal.h"

#include <string.h>

static bool prv_sheet_dims_ok(int32_t width, int32_t height, int32_t tile_w, int32_t tile_h)
{
    // The tile's bound keeps tile_w * tile_h in an int32
    return width > 0 && height > 0 && width <= DTR_SHEET_MAX_DIM && height <= DTR_SHEET_MAX_DIM &&
           tile_w > 0 && tile_h > 0 && tile_w <= DTR_SHEET_MAX_DIM && tile_h <= DTR_SHEET_MAX_DIM;
}

/** Slots in the exact-colour table: twice the most palette colours */
#define DTR_EXACT_SLOTS (CONSOLE_PALETTE_SIZE * 2)

/** The palette's colours by RGB, for exact matches: open addressing */
typedef struct prv_exact {
    uint32_t rgb[DTR_EXACT_SLOTS];
    int16_t  index[DTR_EXACT_SLOTS]; /**< -1 for an empty slot */
} prv_exact_t;

static uint32_t prv_exact_slot(uint32_t rgb)
{
    return ((rgb * 2654435761u) >> 16) % DTR_EXACT_SLOTS;
}

/** Fill \p exact with the palette's colours; a colour listed twice keeps its first number */
static void prv_exact_build(const dtr_graphics_t *gfx, prv_exact_t *exact)
{
    for (int32_t slot = 0; slot < DTR_EXACT_SLOTS; ++slot) {
        exact->index[slot] = -1;
    }
    for (int32_t pal = 0; pal < gfx->palette_count; ++pal) {
        uint32_t rgb  = (gfx->colors[pal] >> 8) & 0xFFFFFFu;
        uint32_t slot = prv_exact_slot(rgb);

        while (exact->index[slot] >= 0 && exact->rgb[slot] != rgb) {
            slot = (slot + 1u) % DTR_EXACT_SLOTS;
        }
        if (exact->index[slot] < 0) {
            exact->rgb[slot]   = rgb;
            exact->index[slot] = (int16_t)pal;
        }
    }
}

/** The palette number of colour \p rgb, or -1 if it is not in the palette */
static int32_t prv_exact_find(const prv_exact_t *exact, uint32_t rgb)
{
    uint32_t slot = prv_exact_slot(rgb);

    while (exact->index[slot] >= 0) {
        if (exact->rgb[slot] == rgb) {
            return exact->index[slot];
        }
        slot = (slot + 1u) % DTR_EXACT_SLOTS;
    }
    return -1;
}

bool dtr_gfx_load_sheet(dtr_graphics_t *gfx,
                        const uint8_t  *rgba,
                        int32_t         width,
                        int32_t         height,
                        int32_t         tile_w,
                        int32_t         tile_h)
{
    dtr_sprite_sheet_t *sht;
    int32_t             total;
    size_t              alloc_sz;
    uint8_t            *new_pixels;

    if (rgba == NULL || !prv_sheet_dims_ok(width, height, tile_w, tile_h)) {
        return false;
    }

    sht = &gfx->sheet;

    total      = width * height;
    alloc_sz   = (size_t)width * (size_t)height;
    new_pixels = DTR_MALLOC(alloc_sz);
    if (new_pixels == NULL) {
        return false;
    }

    if (sht->pixels != NULL) {
        DTR_FREE(sht->pixels);
    }
    sht->pixels = new_pixels;

    /*
     * Quantise RGBA to nearest palette colour.
     * Build a 15-bit (5 bits per channel) colour-cube LUT for O(1) lookup.
     * Most sprite sheets use exact palette colours, so the LUT hits ~99%
     * of the time, avoiding the inner 256-entry brute-force loop.
     * The LUT is cached in gfx->pal_lut and reused across sheet loads.
     */
    {
        uint8_t    *lut;
        int32_t     lut_size = 32 * 32 * 32;
        prv_exact_t exact;

        if (gfx->pal_lut == NULL) {
            gfx->pal_lut = DTR_MALLOC((size_t)lut_size);
        }
        lut = gfx->pal_lut;
        if (lut != NULL) {
            // Populate LUT: for each 15-bit colour, find nearest palette entry
            for (int32_t ri = 0; ri < 32; ++ri) {
                for (int32_t gi = 0; gi < 32; ++gi) {
                    for (int32_t bi = 0; bi < 32; ++bi) {
                        int32_t lr    = ri * 255 / 31;
                        int32_t lg    = gi * 255 / 31;
                        int32_t lb    = bi * 255 / 31;
                        int32_t lbest = 0;
                        int32_t ldist = 0x7FFFFFFF;
                        int32_t lidx  = (ri << 10) | (gi << 5) | bi;

                        for (int32_t pal = 0; pal < gfx->palette_count; ++pal) {
                            int32_t pr  = (int32_t)((gfx->colors[pal] >> 24) & 0xFF);
                            int32_t pg  = (int32_t)((gfx->colors[pal] >> 16) & 0xFF);
                            int32_t pb  = (int32_t)((gfx->colors[pal] >> 8) & 0xFF);
                            int32_t ddr = lr - pr;
                            int32_t ddg = lg - pg;
                            int32_t ddb = lb - pb;
                            int32_t dd  = ddr * ddr + ddg * ddg + ddb * ddb;

                            if (dd < ldist) {
                                ldist = dd;
                                lbest = pal;
                                if (dd == 0) {
                                    break;
                                }
                            }
                        }
                        lut[lidx] = (uint8_t)lbest;
                    }
                }
            }

            /*
             * Quantise: a palette colour exactly, else the LUT's nearest. Two
             * palette colours can share a LUT cell, so exact colours are
             * looked up first.
             */
            prv_exact_build(gfx, &exact);
            for (int32_t idx = 0; idx < total; ++idx) {
                uint8_t  src_a;
                int32_t  key;
                int32_t  found;
                uint32_t rgb;

                src_a = rgba[idx * 4 + 3];
                if (src_a < 128) {
                    sht->pixels[idx] = 0;
                    continue;
                }
                rgb   = ((uint32_t)rgba[idx * 4 + 0] << 16) | ((uint32_t)rgba[idx * 4 + 1] << 8) |
                        (uint32_t)rgba[idx * 4 + 2];
                found = prv_exact_find(&exact, rgb);
                if (found >= 0) {
                    sht->pixels[idx] = (uint8_t)found;
                    continue;
                }
                key = ((int32_t)(rgba[idx * 4 + 0] >> 3) << 10) |
                      ((int32_t)(rgba[idx * 4 + 1] >> 3) << 5) | (int32_t)(rgba[idx * 4 + 2] >> 3);
                sht->pixels[idx] = lut[key];
            }
        } else {
            // Fallback: brute-force per-pixel quantisation
            for (int32_t idx = 0; idx < total; ++idx) {
                uint8_t src_r;
                uint8_t src_g;
                uint8_t src_b;
                uint8_t src_a;
                int32_t best;
                int32_t best_dist;

                src_r = rgba[idx * 4 + 0];
                src_g = rgba[idx * 4 + 1];
                src_b = rgba[idx * 4 + 2];
                src_a = rgba[idx * 4 + 3];

                if (src_a < 128) {
                    sht->pixels[idx] = 0;
                    continue;
                }

                best      = 0;
                best_dist = 0x7FFFFFFF;

                for (int32_t pal = 0; pal < gfx->palette_count; ++pal) {
                    int32_t pal_r;
                    int32_t pal_g;
                    int32_t pal_b;
                    int32_t dr_val;
                    int32_t dg_val;
                    int32_t db_val;
                    int32_t dist;

                    pal_r = (int32_t)((gfx->colors[pal] >> 24) & 0xFF);
                    pal_g = (int32_t)((gfx->colors[pal] >> 16) & 0xFF);
                    pal_b = (int32_t)((gfx->colors[pal] >> 8) & 0xFF);

                    dr_val = (int32_t)src_r - pal_r;
                    dg_val = (int32_t)src_g - pal_g;
                    db_val = (int32_t)src_b - pal_b;
                    dist   = dr_val * dr_val + dg_val * dg_val + db_val * db_val;

                    if (dist < best_dist) {
                        best_dist = dist;
                        best      = pal;
                        if (dist == 0) {
                            break;
                        }
                    }
                }

                sht->pixels[idx] = (uint8_t)best;
            }
        }
    }

    sht->width  = width;
    sht->height = height;
    sht->tile_w = tile_w;
    sht->tile_h = tile_h;
    sht->cols   = width / tile_w;
    sht->rows   = height / tile_h;
    sht->count  = sht->cols * sht->rows;

    if (sht->count > CONSOLE_MAX_SPRITES) {
        sht->count = CONSOLE_MAX_SPRITES;
    }

    return true;
}

/** Bytes in a set of every 24-bit colour, one bit each */
#define DTR_RGB_SET_BYTES ((size_t)1 << 21)

int32_t dtr_gfx_missing_colors(const dtr_graphics_t *gfx,
                               const uint8_t        *rgba,
                               int32_t               width,
                               int32_t               height,
                               uint32_t             *out,
                               int32_t               max)
{
    uint8_t *seen;
    size_t   total;
    int32_t  found;

    if (gfx == NULL || rgba == NULL || width <= 0 || height <= 0 || width > DTR_SHEET_MAX_DIM ||
        height > DTR_SHEET_MAX_DIM || (out == NULL && max > 0)) {
        return -1;
    }
    seen = DTR_CALLOC(DTR_RGB_SET_BYTES, 1);
    if (seen == NULL) {
        return -1;
    }

    // The palette's colours count as seen, so only the others are listed
    for (int32_t pal = 0; pal < gfx->palette_count; ++pal) {
        uint32_t rgb = (gfx->colors[pal] >> 8) & 0xFFFFFFu;

        seen[rgb >> 3] |= (uint8_t)(1u << (rgb & 7u));
    }

    total = (size_t)width * (size_t)height;
    found = 0;
    for (size_t idx = 0; idx < total && found < max; ++idx) {
        const uint8_t *pix = &rgba[idx * 4];
        uint32_t       rgb;
        uint8_t        bit;

        // Transparent pixels become colour 0 whatever their RGB
        if (pix[3] < 128) {
            continue;
        }
        rgb = ((uint32_t)pix[0] << 16) | ((uint32_t)pix[1] << 8) | (uint32_t)pix[2];
        bit = (uint8_t)(1u << (rgb & 7u));
        if ((seen[rgb >> 3] & bit) == 0) {
            seen[rgb >> 3] |= bit;
            out[found++] = rgb;
        }
    }
    DTR_FREE(seen);
    return found;
}

bool dtr_gfx_hex_measure(const char *hex, size_t len, dtr_gfx_hex_shape_t *shape)
{
    size_t digits;

    while (len > 0 && (hex[len - 1] == '\n' || hex[len - 1] == '\r' || hex[len - 1] == ' ' ||
                       hex[len - 1] == '\t')) {
        --len;
    }

    shape->count = 0;
    shape->cols  = 0;
    shape->rows  = 0;
    digits       = 0;
    for (size_t pos = 0; pos <= len; ++pos) {
        int nibble;

        if (pos < len && hex[pos] == '\r' && pos + 1 < len && hex[pos + 1] == '\n') {
            continue;
        }
        if (pos < len && hex[pos] != '\n') {
            if (!dtr_gfx_hex_nibble((uint8_t)hex[pos], &nibble)) {
                return false;
            }
            ++digits;
            continue;
        }

        // The end of a line, or of the text
        if (digits == 0 || digits % 2 != 0) {
            return false;
        }
        if (shape->rows == 0) {
            shape->cols = digits / 2;
        } else if (digits / 2 > shape->cols || (digits / 2 < shape->cols && pos < len)) {
            return false;
        }
        shape->count += digits / 2;
        ++shape->rows;
        digits = 0;
    }
    return true;
}

void dtr_gfx_hex_decode(const char *hex, uint8_t *out, size_t count)
{
    for (size_t idx = 0; idx < count; ++idx) {
        int hic = 0;
        int loc = 0;

        while (*hex == '\r' || *hex == '\n') {
            ++hex;
        }
        (void)dtr_gfx_hex_nibble((uint8_t)hex[0], &hic);
        (void)dtr_gfx_hex_nibble((uint8_t)hex[1], &loc);
        out[idx] = (uint8_t)((hic << 4) | loc);
        hex += 2;
    }
}

bool dtr_gfx_load_sheet_hex(dtr_graphics_t *gfx,
                            const char     *hex,
                            size_t          hex_len,
                            int32_t         width,
                            int32_t         height,
                            int32_t         tile_w,
                            int32_t         tile_h)
{
    dtr_sprite_sheet_t *sht;
    dtr_gfx_hex_shape_t shape;
    uint8_t            *new_pixels;

    if (hex == NULL || !dtr_gfx_hex_measure(hex, hex_len, &shape)) {
        return false;
    }

    // A line for each row of pixels gives the size; all on one line, the caller does
    if (shape.rows > 1) {
        if (shape.cols > DTR_SHEET_MAX_DIM || shape.rows > DTR_SHEET_MAX_DIM || tile_h <= 0) {
            return false;
        }
        // A row lost or doubled in a merge would move every sprite below it
        if ((int32_t)shape.rows % tile_h != 0 && (int32_t)shape.rows != height) {
            return false;
        }
        width  = (int32_t)shape.cols;
        height = (int32_t)shape.rows;
    }
    if (!prv_sheet_dims_ok(width, height, tile_w, tile_h) ||
        shape.count != (size_t)width * (size_t)height) {
        return false;
    }

    new_pixels = DTR_MALLOC(shape.count);
    if (new_pixels == NULL) {
        return false;
    }
    dtr_gfx_hex_decode(hex, new_pixels, shape.count);

    sht = &gfx->sheet;

    if (sht->pixels != NULL) {
        DTR_FREE(sht->pixels);
    }

    sht->pixels = new_pixels;
    sht->width  = width;
    sht->height = height;
    sht->tile_w = tile_w;
    sht->tile_h = tile_h;
    sht->cols   = width / tile_w;
    sht->rows   = height / tile_h;
    sht->count  = sht->cols * sht->rows;

    if (sht->count > CONSOLE_MAX_SPRITES) {
        sht->count = CONSOLE_MAX_SPRITES;
    }

    return true;
}

bool dtr_gfx_create_sheet(dtr_graphics_t *gfx,
                          int32_t         width,
                          int32_t         height,
                          int32_t         tile_w,
                          int32_t         tile_h)
{
    dtr_sprite_sheet_t *sht;
    size_t              alloc_sz;
    uint8_t            *new_pixels;

    if (!prv_sheet_dims_ok(width, height, tile_w, tile_h)) {
        return false;
    }

    sht      = &gfx->sheet;
    alloc_sz = (size_t)width * (size_t)height;

    new_pixels = DTR_CALLOC(1, alloc_sz);
    if (new_pixels == NULL) {
        return false;
    }

    if (sht->pixels != NULL) {
        DTR_FREE(sht->pixels);
    }

    sht->pixels = new_pixels;
    sht->width  = width;
    sht->height = height;
    sht->tile_w = tile_w;
    sht->tile_h = tile_h;
    sht->cols   = width / tile_w;
    sht->rows   = height / tile_h;
    sht->count  = sht->cols * sht->rows;

    if (sht->count > CONSOLE_MAX_SPRITES) {
        sht->count = CONSOLE_MAX_SPRITES;
    }

    memset(sht->flags, 0, sizeof(sht->flags));

    return true;
}

bool dtr_gfx_copy_sheet(dtr_graphics_t *dst, const dtr_graphics_t *src)
{
    dtr_sprite_sheet_t *sht;
    uint8_t            *new_pixels;
    size_t              size;

    if (dst == NULL || src == NULL || dst == src) {
        return false;
    }
    sht        = &dst->sheet;
    new_pixels = NULL;
    size       = (size_t)src->sheet.width * (size_t)src->sheet.height;
    if (src->sheet.pixels != NULL && size > 0) {
        new_pixels = DTR_MALLOC(size);
        if (new_pixels == NULL) {
            return false;
        }
        memcpy(new_pixels, src->sheet.pixels, size);
    }
    DTR_FREE(sht->pixels);
    sht->pixels = new_pixels;
    sht->width  = new_pixels != NULL ? src->sheet.width : 0;
    sht->height = new_pixels != NULL ? src->sheet.height : 0;
    sht->tile_w = src->sheet.tile_w;
    sht->tile_h = src->sheet.tile_h;
    sht->cols   = new_pixels != NULL ? src->sheet.cols : 0;
    sht->rows   = new_pixels != NULL ? src->sheet.rows : 0;
    sht->count  = new_pixels != NULL ? src->sheet.count : 0;
    return true;
}

void dtr_gfx_copy_flags(dtr_graphics_t *dst, const dtr_graphics_t *src)
{
    if (dst != NULL && src != NULL && dst != src) {
        memcpy(dst->sheet.flags, src->sheet.flags, sizeof(dst->sheet.flags));
    }
}
