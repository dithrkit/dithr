/**
 * \file            graphics.c
 * \brief           Framebuffer, palette, primitives, sprites, text
 */

#include "graphics.h"

#include "font.h"
#include "graphics_internal.h"
#include "simd.h"

#include <math.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// ------------------------------------------------------------------
// The editor's colours, which the engine's own screens are drawn in
// ------------------------------------------------------------------

// RGBA packed as 0xRRGGBBAA. A cart's own palette comes from its palette.hex.
static const uint32_t OVERLAY_COLORS[DTR_OVERLAY_COLOR_COUNT] = {
    0x00000000, // none
    0x000000FF, // black
    0x111111FF, // panel
    0x222222FF, // shade
    0x333333FF, // raised
    0x1D2B53FF, // dark blue
    0x7E2553FF, // dark purple
    0x008751FF, // dark green
    0x5F574FFF, // dark grey
    0xC2C3C7FF, // light grey
    0xFFF1E8FF, // white
    0xFF004DFF, // red
    0xFFA300FF, // orange
    0xFFEC27FF, // yellow
    0x00E436FF, // green
    0x29ADFFFF, // blue
    0xFF77A8FF, // pink
};

// ------------------------------------------------------------------
// Lifecycle
// ------------------------------------------------------------------

static void prv_tile_cache_free(dtr_tile_cache_t *cache);

dtr_graphics_t *dtr_gfx_create(int32_t width, int32_t height)
{
    dtr_graphics_t *gfx;
    size_t          pixel_count;

    gfx = DTR_CALLOC(1, sizeof(dtr_graphics_t));
    if (gfx == NULL) {
        return NULL;
    }

    gfx->width  = width;
    gfx->height = height;

    pixel_count = (size_t)width * (size_t)height;

    gfx->framebuffer = DTR_CALLOC(pixel_count, sizeof(uint8_t));
    gfx->pixels      = DTR_CALLOC(pixel_count, sizeof(uint32_t));
    if (gfx->framebuffer == NULL || gfx->pixels == NULL) {
        DTR_FREE(gfx->framebuffer);
        DTR_FREE(gfx->pixels);
        DTR_FREE(gfx);
        return NULL;
    }

    dtr_gfx_init_default_palette(gfx);
    dtr_gfx_reset(gfx);

    return gfx;
}

void dtr_gfx_destroy(dtr_graphics_t *gfx)
{
    if (gfx == NULL) {
        return;
    }
    if (gfx->sheet.pixels != NULL) {
        DTR_FREE(gfx->sheet.pixels);
    }
    if (gfx->pal_lut != NULL) {
        DTR_FREE(gfx->pal_lut);
    }
    prv_tile_cache_free(&gfx->tile_cache);
    dtr_gfx_shades_reset(gfx);
    dtr_gfx_light_map_reset(gfx);
    dtr_gfx_free_fonts(gfx);
    // The overlay only ever owns its framebuffer: nothing loads sheets into it
    if (gfx->overlay != NULL) {
        DTR_FREE(gfx->overlay->framebuffer);
        DTR_FREE(gfx->overlay);
    }
    DTR_FREE(gfx->framebuffer);
    DTR_FREE(gfx->pixels);
    DTR_FREE(gfx);
}

bool dtr_gfx_resize(dtr_graphics_t *gfx, int32_t width, int32_t height)
{
    size_t    count;
    uint8_t  *framebuffer;
    uint32_t *pixels;
    uint8_t  *overlay_fb;

    if (gfx == NULL || width < 1 || height < 1) {
        return false;
    }
    if (width == gfx->width && height == gfx->height) {
        return true;
    }
    count       = (size_t)width * (size_t)height;
    framebuffer = DTR_CALLOC(count, sizeof(uint8_t));
    pixels      = DTR_CALLOC(count, sizeof(uint32_t));
    overlay_fb  = gfx->overlay != NULL ? DTR_CALLOC(count, sizeof(uint8_t)) : NULL;
    if (framebuffer == NULL || pixels == NULL || (gfx->overlay != NULL && overlay_fb == NULL)) {
        DTR_FREE(framebuffer);
        DTR_FREE(pixels);
        DTR_FREE(overlay_fb);
        return false;
    }

    DTR_FREE(gfx->framebuffer);
    DTR_FREE(gfx->pixels);
    gfx->framebuffer = framebuffer;
    gfx->pixels      = pixels;
    gfx->width       = width;
    gfx->height      = height;
    gfx->clip_x      = 0;
    gfx->clip_y      = 0;
    gfx->clip_w      = width;
    gfx->clip_h      = height;
    if (gfx->overlay != NULL) {
        dtr_graphics_t *overlay = gfx->overlay;

        DTR_FREE(overlay->framebuffer);
        overlay->framebuffer = overlay_fb;
        overlay->width       = width;
        overlay->height      = height;
        overlay->clip_x      = 0;
        overlay->clip_y      = 0;
        overlay->clip_w      = width;
        overlay->clip_h      = height;
    }
    return true;
}

void dtr_gfx_reset(dtr_graphics_t *gfx)
{
    gfx->color        = 1; // white in the default palette
    gfx->cursor_x     = 0;
    gfx->cursor_y     = 0;
    gfx->fill_pattern = 0;
    gfx->camera_x     = 0;
    gfx->camera_y     = 0;
    gfx->follow_x     = 0.0;
    gfx->follow_y     = 0.0;
    gfx->clip_x       = 0;
    gfx->clip_y       = 0;
    gfx->clip_w       = gfx->width;
    gfx->clip_h       = gfx->height;
    gfx->font_family  = DTR_FONT_FAMILY_MAVEE_MONO;
    gfx->font_size    = DTR_FONT_SIZE_XS;
    gfx->font_style   = 0;
    gfx->cart_font    = NULL;
    gfx->tex.whole    = true;
    dtr_gfx_light(gfx, 255.0, 0.0);

    // Identity palettes
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        gfx->draw_pal[idx]    = (uint8_t)idx;
        gfx->screen_pal[idx]  = (uint8_t)idx;
        gfx->transparent[idx] = false;
    }
    // Colour 0 is transparent by default for sprites
    gfx->transparent[0] = true;
    gfx->pal_remapped   = 0;
    gfx->transp_count   = 1;
}

void dtr_gfx_init_default_palette(dtr_graphics_t *gfx)
{
    // A cart without a palette.hex gets black and white
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        gfx->colors[idx] = 0x000000FFu;
    }
    gfx->colors[1]     = 0xFFFFFFFFu;
    gfx->palette_count = 2;
}

/** The value of a hex digit, or -1 if \p chr is not one. */
static int32_t prv_hex_digit(char chr)
{
    if (chr >= '0' && chr <= '9') {
        return chr - '0';
    }
    if (chr >= 'a' && chr <= 'f') {
        return chr - 'a' + 10;
    }
    if (chr >= 'A' && chr <= 'F') {
        return chr - 'A' + 10;
    }
    return -1;
}

static bool prv_is_space(char chr)
{
    return chr == ' ' || chr == '\t';
}

void dtr_gfx_copy_palette(dtr_graphics_t *dst, const dtr_graphics_t *src)
{
    if (dst == NULL || src == NULL || dst == src) {
        return;
    }
    memcpy(dst->colors, src->colors, sizeof(dst->colors));
    dst->palette_count = src->palette_count;
}

bool dtr_gfx_load_palette_hex(dtr_graphics_t *gfx, const char *text, size_t len)
{
    uint32_t parsed[CONSOLE_PALETTE_SIZE];
    int32_t  count;
    size_t   pos;
    int32_t  lightest;
    uint32_t best;

    if (gfx == NULL || text == NULL) {
        return false;
    }

    count = 0;
    pos   = 0;
    // Skip a UTF-8 byte order mark, which some editors write
    if (len >= 3 && (uint8_t)text[0] == 0xEFu && (uint8_t)text[1] == 0xBBu &&
        (uint8_t)text[2] == 0xBFu) {
        pos = 3;
    }
    while (pos < len) {
        size_t   start;
        size_t   end;
        uint32_t rgb;

        start = pos;
        while (pos < len && text[pos] != '\n' && text[pos] != '\r') {
            ++pos;
        }
        end = pos;
        ++pos; // past the line ending; a CR LF pair leaves a blank line

        while (start < end && prv_is_space(text[start])) {
            ++start;
        }
        while (end > start && prv_is_space(text[end - 1])) {
            --end;
        }
        if (start == end) {
            continue;
        }
        if (text[start] == '#') {
            ++start;
        }
        if (end - start != 6 || count >= CONSOLE_PALETTE_SIZE) {
            return false;
        }

        rgb = 0;
        for (size_t cur = start; cur < end; ++cur) {
            int32_t digit = prv_hex_digit(text[cur]);

            if (digit < 0) {
                return false;
            }
            rgb = (rgb << 4) | (uint32_t)digit;
        }
        parsed[count] = rgb;
        ++count;
    }
    if (count == 0) {
        return false;
    }

    lightest = 0;
    best     = 0;
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        gfx->colors[idx] = (idx < count) ? ((parsed[idx] << 8) | 0xFFu) : 0x000000FFu;
        if (idx < count) {
            // Perceived brightness, weighted as in Rec. 601
            uint32_t luma = (((parsed[idx] >> 16) & 0xFFu) * 299u) +
                            (((parsed[idx] >> 8) & 0xFFu) * 587u) + ((parsed[idx] & 0xFFu) * 114u);

            if (idx == 0 || luma > best) {
                best     = luma;
                lightest = idx;
            }
        }
    }
    gfx->palette_count = count;
    gfx->color         = (uint8_t)lightest;
    return true;
}

void dtr_gfx_pal_set(dtr_graphics_t *gfx, int32_t idx, uint32_t rgb)
{
    if (gfx == NULL || idx < 0 || idx >= CONSOLE_PALETTE_SIZE) {
        return;
    }
    gfx->colors[idx] = ((rgb & 0xFFFFFFu) << 8) | 0xFFu;
}

bool dtr_gfx_set_palette(dtr_graphics_t *gfx, const uint32_t *rgb, int32_t count)
{
    if (gfx == NULL || rgb == NULL || count < 1 || count > CONSOLE_PALETTE_SIZE) {
        return false;
    }
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        gfx->colors[idx] = (idx < count) ? (((rgb[idx] & 0xFFFFFFu) << 8) | 0xFFu) : 0x000000FFu;
    }
    gfx->palette_count = count;
    if (gfx->color >= count) {
        gfx->color = (uint8_t)(count - 1);
    }
    return true;
}

/** Colour \p col's number once colour \p idx is removed and replaced by \p repl */
static uint8_t prv_renumber(uint8_t col, int32_t idx, uint8_t repl)
{
    if (col == idx) {
        return repl;
    }
    return col > idx ? (uint8_t)(col - 1) : col;
}

bool dtr_gfx_remove_color(dtr_graphics_t *gfx, int32_t idx, int32_t replacement)
{
    dtr_sprite_sheet_t *sht;
    uint8_t             repl;

    if (gfx == NULL || idx < 1 || idx >= gfx->palette_count || replacement < 0 ||
        replacement >= gfx->palette_count || replacement == idx) {
        return false;
    }
    // The replacement's number once the colours above idx move down
    repl = (uint8_t)(replacement > idx ? replacement - 1 : replacement);

    sht = &gfx->sheet;
    if (sht->pixels != NULL) {
        size_t total = (size_t)sht->width * (size_t)sht->height;

        for (size_t pos = 0; pos < total; ++pos) {
            sht->pixels[pos] = prv_renumber(sht->pixels[pos], idx, repl);
        }
    }

    memmove(&gfx->colors[idx],
            &gfx->colors[idx + 1],
            (size_t)(CONSOLE_PALETTE_SIZE - idx - 1) * sizeof(gfx->colors[0]));
    gfx->colors[CONSOLE_PALETTE_SIZE - 1] = 0x000000FFu;
    --gfx->palette_count;
    gfx->color = prv_renumber(gfx->color, idx, repl);
    return true;
}

// ------------------------------------------------------------------
// Internal: world-to-screen transform
// ------------------------------------------------------------------

/** Screen coordinates are kept within +-2^30 (see prv_sat_screen). */
#define DTR_SCREEN_LIMIT ((int64_t)1 << 30)

/**
 * \brief           Saturate a screen coordinate to +-DTR_SCREEN_LIMIT
 *
 * Every visible pixel lies far inside that range, so saturating never moves
 * one; it keeps far off-screen values (huge coordinates or camera offsets)
 * from overflowing the int32 "+ size" arithmetic that follows.
 */
static int32_t prv_sat_screen(int64_t val)
{
    if (val < -DTR_SCREEN_LIMIT) {
        return (int32_t)-DTR_SCREEN_LIMIT;
    }
    if (val > DTR_SCREEN_LIMIT) {
        return (int32_t)DTR_SCREEN_LIMIT;
    }
    return (int32_t)val;
}

/** World x (camera applied) to a saturated screen x. */
static int32_t prv_screen_x(const dtr_graphics_t *gfx, int64_t world_x)
{
    return prv_sat_screen(world_x - (int64_t)gfx->camera_x);
}

/** World y (camera applied) to a saturated screen y. */
static int32_t prv_screen_y(const dtr_graphics_t *gfx, int64_t world_y)
{
    return prv_sat_screen(world_y - (int64_t)gfx->camera_y);
}

/** a + b, saturated to the int32 range (text cursor advance). */
static int32_t prv_add_sat(int32_t a, int32_t b)
{
    int64_t sum = (int64_t)a + b;

    if (sum > INT32_MAX) {
        return INT32_MAX;
    }
    if (sum < INT32_MIN) {
        return INT32_MIN;
    }
    return (int32_t)sum;
}

/** Clamp val to [lo, hi] (hi >= lo). */
static int64_t prv_clamp64(int64_t val, int64_t lo, int64_t hi)
{
    if (val < lo) {
        return lo;
    }
    return (val > hi) ? hi : val;
}

/** Clamp a float to +-DTR_SCREEN_LIMIT so converting it to int32 is defined. */
static float prv_clamp_screen_f(float val)
{
    if (!(val > (float)-DTR_SCREEN_LIMIT)) {
        return (float)-DTR_SCREEN_LIMIT;
    }
    if (val > (float)DTR_SCREEN_LIMIT) {
        return (float)DTR_SCREEN_LIMIT;
    }
    return val;
}

// ------------------------------------------------------------------
// Internal: safe pixel write respecting clip, camera, fill pattern
// ------------------------------------------------------------------

static void prv_put_pixel(dtr_graphics_t *gfx, int64_t raw_x, int64_t raw_y, uint8_t col)
{
    int32_t scr_x;
    int32_t scr_y;

    scr_x = prv_screen_x(gfx, raw_x);
    scr_y = prv_screen_y(gfx, raw_y);

    // Clip
    if (scr_x < gfx->clip_x || scr_x >= gfx->clip_x + gfx->clip_w) {
        return;
    }
    if (scr_y < gfx->clip_y || scr_y >= gfx->clip_y + gfx->clip_h) {
        return;
    }

    // Fill pattern check
    if (gfx->fill_pattern != 0) {
        int32_t pat_x;
        int32_t pat_y;
        int32_t bit;

        pat_x = scr_x & 3;
        pat_y = scr_y & 3;
        bit   = pat_y * 4 + pat_x;
        if (!(gfx->fill_pattern & (1 << bit))) {
            return;
        }
    }

    // Draw palette remap
    col = gfx->draw_pal[col];

    gfx->framebuffer[scr_y * gfx->width + scr_x] = col;
}

/**
 * \brief           Compute the four clip-rect edges from a graphics context.
 */
static void prv_get_clip_bounds(const dtr_graphics_t *gfx,
                                int32_t              *out_l,
                                int32_t              *out_t,
                                int32_t              *out_r,
                                int32_t              *out_b)
{
    *out_l = gfx->clip_x;
    *out_t = gfx->clip_y;
    *out_r = gfx->clip_x + gfx->clip_w - 1;
    *out_b = gfx->clip_y + gfx->clip_h - 1;
}

/**
 * \brief           Extract the 4-bit row mask for a given scanline from
 *                  the 16-bit fill pattern.
 * \return          0 when \p fill_pattern is zero (solid), else the 4-bit
 *                  mask for row \p scr_y.
 */
static uint16_t prv_row_pattern(uint16_t fill_pattern, int32_t scr_y)
{
    if (fill_pattern == 0) {
        return 0;
    }
    return (uint16_t)((fill_pattern >> ((scr_y & 3) * 4)) & 0xF);
}

/**
 * \brief           Blit a source span with transparency check and palette
 *                  remap using an 8-wide unrolled loop for better pipelining.
 *
 * Only compiled when DTR_HAS_SIMD is true (fast-path guard).
 */
#if DTR_HAS_SIMD
/**
 * \brief           Shared 8-wide unrolled blit-span implementation.
 *
 * \param[in]       src_step  +1 for forward (normal) blit, -1 for flipped
 *                            blit.  Must be a compile-time constant at the
 *                            call site so the optimizer can specialize the
 *                            two variants identically to the previous
 *                            hand-written pair.
 *
 * Forward callers pass \c src_base pointing at the first source pixel.
 * Flipped callers pass \c src_base pointing at the LAST source pixel
 * (i.e. \c src_ptr + span - 1) so that \c src_base[done * src_step]
 * walks the source in reverse while the destination is written
 * left-to-right.
 */
static inline void prv_blit_span_impl(uint8_t       *dst_row,
                                      const uint8_t *src_base,
                                      int32_t        scr_x,
                                      int32_t        span,
                                      const bool    *transp,
                                      const uint8_t *dpal,
                                      int8_t         src_step)
{
    int32_t  done;
    uint8_t *dst;

    done = 0;
    dst  = dst_row + scr_x;

    // 8-wide: load 8 indices, remap, write non-transparent
    for (; done + 7 < span; done += 8) {
        uint8_t i_0;
        uint8_t i_1;
        uint8_t i_2;
        uint8_t i_3;
        uint8_t i_4;
        uint8_t i_5;
        uint8_t i_6;
        uint8_t i_7;

        i_0 = src_base[(ptrdiff_t)(done + 0) * src_step];
        i_1 = src_base[(ptrdiff_t)(done + 1) * src_step];
        i_2 = src_base[(ptrdiff_t)(done + 2) * src_step];
        i_3 = src_base[(ptrdiff_t)(done + 3) * src_step];
        i_4 = src_base[(ptrdiff_t)(done + 4) * src_step];
        i_5 = src_base[(ptrdiff_t)(done + 5) * src_step];
        i_6 = src_base[(ptrdiff_t)(done + 6) * src_step];
        i_7 = src_base[(ptrdiff_t)(done + 7) * src_step];

        if (!transp[i_0]) {
            dst[done] = dpal[i_0];
        }
        if (!transp[i_1]) {
            dst[done + 1] = dpal[i_1];
        }
        if (!transp[i_2]) {
            dst[done + 2] = dpal[i_2];
        }
        if (!transp[i_3]) {
            dst[done + 3] = dpal[i_3];
        }
        if (!transp[i_4]) {
            dst[done + 4] = dpal[i_4];
        }
        if (!transp[i_5]) {
            dst[done + 5] = dpal[i_5];
        }
        if (!transp[i_6]) {
            dst[done + 6] = dpal[i_6];
        }
        if (!transp[i_7]) {
            dst[done + 7] = dpal[i_7];
        }
    }

    // Scalar tail
    for (; done < span; ++done) {
        uint8_t col;

        col = src_base[(ptrdiff_t)done * src_step];
        if (!transp[col]) {
            dst[done] = dpal[col];
        }
    }
}

/**
 * \brief           Forward blit: read source left-to-right, write left-to-right.
 */
static void prv_blit_span(uint8_t       *dst_row,
                          const uint8_t *src_ptr,
                          int32_t        scr_x,
                          int32_t        span,
                          const bool    *transp,
                          const uint8_t *dpal)
{
    prv_blit_span_impl(dst_row, src_ptr, scr_x, span, transp, dpal, (int8_t)1);
}

/**
 * \brief           Flipped blit: read source right-to-left, write left-to-right.
 *
 * \param[in]       src_end  Pointer to the LAST source pixel (i.e. the
 *                           rightmost pixel that should appear leftmost
 *                           in the destination).
 */
static void prv_blit_span_flip(uint8_t       *dst_row,
                               const uint8_t *src_end,
                               int32_t        scr_x,
                               int32_t        span,
                               const bool    *transp,
                               const uint8_t *dpal)
{
    prv_blit_span_impl(dst_row, src_end, scr_x, span, transp, dpal, (int8_t)-1);
}
#endif // DTR_HAS_SIMD

// ------------------------------------------------------------------
// Sprite-batch tile cache
// ------------------------------------------------------------------

/** The most pixels a tile may have for sprite batches to keep remapped copies of it */
#define DTR_TILE_CACHE_MAX_AREA (128 * 128)

static void prv_tile_cache_free(dtr_tile_cache_t *cache)
{
    DTR_FREE(cache->pixels);
    DTR_FREE(cache->masks);
    DTR_FREE(cache->stamp);
    DTR_FREE(cache->slot);
    memset(cache, 0, sizeof(*cache));
}

/**
 * \brief           Start a new cache generation for the current sheet.
 * \return          false if the entry tables could not be allocated.
 */
static bool prv_tile_cache_begin(dtr_tile_cache_t *cache, const dtr_sprite_sheet_t *sht)
{
    int32_t entries;
    int32_t area;

    entries = sht->count * 2;
    area    = sht->tile_w * sht->tile_h;
    // A tile the size of a sheet is drawn from the sheet: 16 slots of it could be 512 MiB
    if (entries <= 0 || area <= 0 || area > DTR_TILE_CACHE_MAX_AREA) {
        return false;
    }

    if (cache->entries != entries || cache->area != area) {
        prv_tile_cache_free(cache);
        cache->stamp = DTR_CALLOC((size_t)entries, sizeof(uint32_t));
        cache->slot  = DTR_CALLOC((size_t)entries, sizeof(int32_t));
        if (cache->stamp == NULL || cache->slot == NULL) {
            prv_tile_cache_free(cache);
            return false;
        }
        cache->entries = entries;
        cache->area    = area;
    }

    ++cache->gen;
    if (cache->gen == 0) {
        // Wrapped: stale stamps could match again, so clear them
        memset(cache->stamp, 0, (size_t)entries * sizeof(uint32_t));
        cache->gen = 1;
    }
    cache->used = 0;
    return true;
}

/**
 * \brief           Return the slot holding tile \p idx remapped through the
 *                  current draw palette, filling it on first use.
 * \return          Slot index, or -1 if slot storage could not be grown.
 */
static int32_t prv_tile_cache_get(dtr_tile_cache_t         *cache,
                                  const dtr_sprite_sheet_t *sht,
                                  const uint8_t            *dpal,
                                  const bool               *transp,
                                  int32_t                   idx,
                                  bool                      flip_x)
{
    int32_t        entry;
    int32_t        slot;
    int32_t        tile_w;
    int32_t        tile_h;
    uint8_t       *out_px;
    uint8_t       *out_mask;
    const uint8_t *src;

    entry = idx * 2 + (flip_x ? 1 : 0);
    if (cache->stamp[entry] == cache->gen) {
        return cache->slot[entry];
    }

    if (cache->used == cache->cap) {
        int32_t  new_cap;
        size_t   bytes;
        uint8_t *grown;

        new_cap = cache->cap > 0 ? cache->cap * 2 : 16;
        bytes   = (size_t)new_cap * (size_t)cache->area;
        grown   = DTR_REALLOC(cache->pixels, bytes);
        if (grown == NULL) {
            return -1;
        }
        cache->pixels = grown;
        grown         = DTR_REALLOC(cache->masks, bytes);
        if (grown == NULL) {
            return -1;
        }
        cache->masks = grown;
        cache->cap   = new_cap;
    }

    slot     = cache->used++;
    tile_w   = sht->tile_w;
    tile_h   = sht->tile_h;
    out_px   = cache->pixels + (ptrdiff_t)slot * cache->area;
    out_mask = cache->masks + (ptrdiff_t)slot * cache->area;
    src      = sht->pixels + (ptrdiff_t)(idx / sht->cols) * tile_h * sht->width +
               (ptrdiff_t)(idx % sht->cols) * tile_w;

    for (int32_t row = 0; row < tile_h; ++row) {
        for (int32_t col = 0; col < tile_w; ++col) {
            uint8_t pix;

            pix           = src[flip_x ? tile_w - 1 - col : col];
            out_px[col]   = dpal[pix];
            out_mask[col] = transp[pix] ? 0xFF : 0x00;
        }
        src += sht->width;
        out_px += tile_w;
        out_mask += tile_w;
    }

    cache->stamp[entry] = cache->gen;
    cache->slot[entry]  = slot;
    return slot;
}

/**
 * \brief           prv_tile_cache_get for a caller that may draw most tiles once
 *
 * A tile's first use in a generation is only noted, and the caller draws it
 * from the sheet: filling a slot costs as much as that. Its second use fills
 * the slot. Never mirrored.
 *
 * \return          Slot index, or -1 to draw the tile from the sheet.
 */
static int32_t prv_tile_cache_get_seen(dtr_tile_cache_t         *cache,
                                       const dtr_sprite_sheet_t *sht,
                                       const uint8_t            *dpal,
                                       const bool               *transp,
                                       int32_t                   idx)
{
    int32_t entry;

    entry = idx * 2;
    if (cache->stamp[entry] != cache->gen) {
        cache->stamp[entry] = cache->gen;
        cache->slot[entry]  = -1;
        return -1;
    }
    if (cache->slot[entry] >= 0) {
        return cache->slot[entry];
    }
    // Seen once before: unstamp it (no generation is 0), so the slot is filled now
    cache->stamp[entry] = 0;
    return prv_tile_cache_get(cache, sht, dpal, transp, idx, false);
}

/**
 * \brief           Copy \p span pre-remapped pixels to \p dst, keeping the
 *                  destination wherever \p mask is 0xFF.
 */
static inline void
prv_blit_masked(uint8_t *dst, const uint8_t *src, const uint8_t *mask, int32_t span)
{
    int32_t done;

    done = 0;
#if DTR_HAS_SIMD
    for (; done + 15 < span; done += 16) {
        dtr_v16u8 keep;

        keep = dtr_v16u8_load(mask + done);
        dtr_v16u8_store(
            dst + done,
            dtr_v16u8_select(keep, dtr_v16u8_load(dst + done), dtr_v16u8_load(src + done)));
    }
#endif
    for (; done + 7 < span; done += 8) {
        uint64_t keep;
        uint64_t old_px;
        uint64_t new_px;

        memcpy(&keep, mask + done, sizeof(keep));
        memcpy(&old_px, dst + done, sizeof(old_px));
        memcpy(&new_px, src + done, sizeof(new_px));
        new_px = (old_px & keep) | (new_px & ~keep);
        memcpy(dst + done, &new_px, sizeof(new_px));
    }
    for (; done < span; ++done) {
        if (mask[done] == 0) {
            dst[done] = src[done];
        }
    }
}

// ------------------------------------------------------------------
// Row copies for the default palette state
// ------------------------------------------------------------------

/** How a sprite row can be copied, by what the draw palette and transparency hold */
typedef enum {
    PRV_BLIT_GENERAL, /**< Each pixel through transparent[] and draw_pal[] */
    PRV_BLIT_KEY0,    /**< No colour remapped, only colour 0 transparent: the default */
    PRV_BLIT_OPAQUE,  /**< No colour remapped, none transparent: a plain copy */
} prv_blit_kind_t;

static inline prv_blit_kind_t prv_blit_kind(const dtr_graphics_t *gfx)
{
    if (gfx->pal_remapped != 0) {
        return PRV_BLIT_GENERAL;
    }
    if (gfx->transp_count == 0) {
        return PRV_BLIT_OPAQUE;
    }
    if (gfx->transp_count == 1 && gfx->transparent[0]) {
        return PRV_BLIT_KEY0;
    }
    return PRV_BLIT_GENERAL;
}

/** 0xFF in every byte of the result where that byte of \p val is zero, else 0x00 */
static inline uint64_t prv_zero_bytes(uint64_t val)
{
    const uint64_t low7 = 0x7F7F7F7F7F7F7F7FULL;
    uint64_t       hit;

    // The top bit of each byte: set where the byte is zero, with no carry between bytes
    hit = ~(((val & low7) + low7) | val | low7);
    return (hit >> 7) * 0xFFULL;
}

/** The eight bytes of \p val in the opposite order */
static inline uint64_t prv_reverse_bytes(uint64_t val)
{
    val = ((val & 0x00FF00FF00FF00FFULL) << 8) | ((val >> 8) & 0x00FF00FF00FF00FFULL);
    val = ((val & 0x0000FFFF0000FFFFULL) << 16) | ((val >> 16) & 0x0000FFFF0000FFFFULL);
    return (val << 32) | (val >> 32);
}

/**
 * \brief           Copy \p span sheet pixels to \p dst, leaving the destination
 *                  wherever the source is colour 0.
 */
static inline void prv_blit_key0(uint8_t *dst, const uint8_t *src, int32_t span)
{
    int32_t done;

    done = 0;
#if DTR_HAS_SIMD
    for (; done + 15 < span; done += 16) {
        dtr_v16u8 new_px;
        dtr_v16u8 keep;

        new_px = dtr_v16u8_load(src + done);
        keep   = dtr_v16u8_eq(new_px, dtr_v16u8_zero());
        dtr_v16u8_store(dst + done, dtr_v16u8_select(keep, dtr_v16u8_load(dst + done), new_px));
    }
#endif
    for (; done + 7 < span; done += 8) {
        uint64_t old_px;
        uint64_t new_px;

        memcpy(&old_px, dst + done, sizeof(old_px));
        memcpy(&new_px, src + done, sizeof(new_px));
        // The bytes kept are zero in new_px, so OR puts each pixel in place
        new_px |= old_px & prv_zero_bytes(new_px);
        memcpy(dst + done, &new_px, sizeof(new_px));
    }
    for (; done < span; ++done) {
        if (src[done] != 0) {
            dst[done] = src[done];
        }
    }
}

/**
 * \brief           prv_blit_key0 for a mirrored sprite: the source is read
 *                  backwards from \p src_end, its last pixel.
 */
static inline void prv_blit_key0_rev(uint8_t *dst, const uint8_t *src_end, int32_t span)
{
    int32_t done;

    done = 0;
#if DTR_HAS_SIMD
    for (; done + 15 < span; done += 16) {
        dtr_v16u8 new_px;
        dtr_v16u8 keep;

        new_px = dtr_v16u8_reverse(dtr_v16u8_load(src_end - done - 15));
        keep   = dtr_v16u8_eq(new_px, dtr_v16u8_zero());
        dtr_v16u8_store(dst + done, dtr_v16u8_select(keep, dtr_v16u8_load(dst + done), new_px));
    }
#endif
    for (; done + 7 < span; done += 8) {
        uint64_t old_px;
        uint64_t new_px;

        memcpy(&old_px, dst + done, sizeof(old_px));
        memcpy(&new_px, src_end - done - 7, sizeof(new_px));
        new_px = prv_reverse_bytes(new_px);
        new_px |= old_px & prv_zero_bytes(new_px);
        memcpy(dst + done, &new_px, sizeof(new_px));
    }
    for (; done < span; ++done) {
        uint8_t col;

        col = src_end[-(ptrdiff_t)done];
        if (col != 0) {
            dst[done] = col;
        }
    }
}

/**
 * \brief           Copy \p span pixels to \p dst. A row is short and its length
 *                  varies, so fixed-size copies in a loop beat a call to memcpy.
 */
static inline void prv_copy_fwd(uint8_t *dst, const uint8_t *src, int32_t span)
{
    int32_t done;

    done = 0;
    for (; done + 15 < span; done += 16) {
        memcpy(dst + done, src + done, 16);
    }
    for (; done + 7 < span; done += 8) {
        memcpy(dst + done, src + done, 8);
    }
    for (; done < span; ++done) {
        dst[done] = src[done];
    }
}

/** Copy \p span pixels to \p dst, reading the source backwards from \p src_end */
static inline void prv_copy_rev(uint8_t *dst, const uint8_t *src_end, int32_t span)
{
    int32_t done;

    done = 0;
#if DTR_HAS_SIMD
    for (; done + 15 < span; done += 16) {
        dtr_v16u8_store(dst + done, dtr_v16u8_reverse(dtr_v16u8_load(src_end - done - 15)));
    }
#endif
    for (; done + 7 < span; done += 8) {
        uint64_t word;

        memcpy(&word, src_end - done - 7, sizeof(word));
        word = prv_reverse_bytes(word);
        memcpy(dst + done, &word, sizeof(word));
    }
    for (; done < span; ++done) {
        dst[done] = src_end[-(ptrdiff_t)done];
    }
}

// ------------------------------------------------------------------
// Internal: fast horizontal span (pre-clipped scanline)
// ------------------------------------------------------------------

/**
 * \brief           Draw a horizontal span from (raw_x0..raw_x1) at raw_y.
 *
 * Camera transform, Y-clipping, and X-clipping are done once per span
 * rather than per pixel.  When the fill pattern is zero (solid fill)
 * the span is written with memset for maximum throughput.
 */
static void
prv_hline(dtr_graphics_t *gfx, int64_t raw_x0, int64_t raw_x1, int64_t raw_y, uint8_t col)
{
    int32_t scr_y;
    int32_t left;
    int32_t right;
    int32_t clip_l;
    int32_t clip_r;

    // Camera transform Y and clip
    scr_y = prv_screen_y(gfx, raw_y);
    if (scr_y < gfx->clip_y || scr_y >= gfx->clip_y + gfx->clip_h) {
        return;
    }

    // Camera transform X
    left  = prv_screen_x(gfx, raw_x0);
    right = prv_screen_x(gfx, raw_x1);

    // Clip X
    clip_l = gfx->clip_x;
    clip_r = gfx->clip_x + gfx->clip_w - 1;
    if (left < clip_l) {
        left = clip_l;
    }
    if (right > clip_r) {
        right = clip_r;
    }
    if (left > right) {
        return;
    }

    // Safety check: left must be non-negative after clipping
    if (left < 0) {
        return;
    }

    // Remap colour once
    col = gfx->draw_pal[col];

    if (gfx->fill_pattern == 0) {
        // Solid fill — memset the span
        memset(&gfx->framebuffer[scr_y * gfx->width + left], col, (size_t)right - (size_t)left + 1);
    } else {
        // Patterned fill
        int32_t pat_y_bits;

        pat_y_bits = (scr_y & 3) * 4;
        for (int32_t sx = left; sx <= right; ++sx) {
            int32_t bit;

            bit = pat_y_bits + (sx & 3);
            if (gfx->fill_pattern & (1 << bit)) {
                gfx->framebuffer[scr_y * gfx->width + sx] = col;
            }
        }
    }
}

// ------------------------------------------------------------------
// Internal: fast vertical span (pre-clipped column)
// ------------------------------------------------------------------

static void
prv_vline(dtr_graphics_t *gfx, int64_t raw_x, int64_t raw_y0, int64_t raw_y1, uint8_t col)
{
    int32_t scr_x;
    int32_t top;
    int32_t bot;
    int32_t clip_t;
    int32_t clip_b;

    // Camera transform X and clip
    scr_x = prv_screen_x(gfx, raw_x);
    if (scr_x < gfx->clip_x || scr_x >= gfx->clip_x + gfx->clip_w) {
        return;
    }

    // Camera transform Y
    top = prv_screen_y(gfx, raw_y0);
    bot = prv_screen_y(gfx, raw_y1);

    // Clip Y
    clip_t = gfx->clip_y;
    clip_b = gfx->clip_y + gfx->clip_h - 1;
    if (top < clip_t) {
        top = clip_t;
    }
    if (bot > clip_b) {
        bot = clip_b;
    }
    if (top > bot) {
        return;
    }

    // Remap colour once
    col = gfx->draw_pal[col];

    if (gfx->fill_pattern == 0) {
        // Solid fill
        int32_t stride;

        stride = gfx->width;
        for (int32_t sy = top; sy <= bot; ++sy) {
            gfx->framebuffer[sy * stride + scr_x] = col;
        }
    } else {
        // Patterned fill
        int32_t pat_x_bit;

        pat_x_bit = scr_x & 3;
        for (int32_t sy = top; sy <= bot; ++sy) {
            int32_t bit;

            bit = (sy & 3) * 4 + pat_x_bit;
            if (gfx->fill_pattern & (1 << bit)) {
                gfx->framebuffer[sy * gfx->width + scr_x] = col;
            }
        }
    }
}

// ------------------------------------------------------------------
// Core drawing
// ------------------------------------------------------------------

void dtr_gfx_cls(dtr_graphics_t *gfx, uint8_t col)
{
    memset(gfx->framebuffer, col, (size_t)gfx->width * (size_t)gfx->height);
}

void dtr_gfx_pset(dtr_graphics_t *gfx, int32_t x, int32_t y, uint8_t col)
{
    prv_put_pixel(gfx, x, y, col);
}

uint8_t dtr_gfx_pget(dtr_graphics_t *gfx, int32_t x, int32_t y)
{
    int32_t scr_x;
    int32_t scr_y;

    scr_x = prv_screen_x(gfx, x);
    scr_y = prv_screen_y(gfx, y);

    if (scr_x < 0 || scr_x >= gfx->width || scr_y < 0 || scr_y >= gfx->height) {
        return 0;
    }
    return gfx->framebuffer[scr_y * gfx->width + scr_x];
}

// ------------------------------------------------------------------
// Primitives
// ------------------------------------------------------------------

/**
 * \brief           Minor-axis steps after idx major-axis steps of a line
 *
 * Closed form of Bresenham's line: floor(idx * minor / major + 1/2). All
 * three values are below 2^32, so the product fits in 64 bits.
 */
static uint64_t prv_line_minor_steps(uint64_t idx, uint64_t minor, uint64_t major)
{
    uint64_t prod = idx * minor;
    uint64_t rem  = prod % major;

    return (prod / major) + ((2u * rem >= major) ? 1u : 0u);
}

/** First idx in [lo, hi] whose minor steps are >= target, or hi + 1. */
static uint64_t
prv_line_first_at_least(uint64_t lo, uint64_t hi, uint64_t target, uint64_t minor, uint64_t major)
{
    uint64_t end = hi + 1u;

    while (lo < end) {
        uint64_t mid = lo + ((end - lo) / 2u);

        if (prv_line_minor_steps(mid, minor, major) >= target) {
            end = mid;
        } else {
            lo = mid + 1u;
        }
    }
    return lo;
}

/**
 * \brief           Visible range [lo, hi] of offsets from start along one axis
 *
 * Offsets step away from start in direction dir (+1 / -1); the visible world
 * span is [vis_lo, vis_hi].
 */
static void prv_axis_offsets(int64_t  start,
                             int32_t  dir,
                             int64_t  vis_lo,
                             int64_t  vis_hi,
                             int64_t *lo,
                             int64_t *hi)
{
    if (dir > 0) {
        *lo = vis_lo - start;
        *hi = vis_hi - start;
    } else {
        *lo = start - vis_hi;
        *hi = start - vis_lo;
    }
}

/** The pixels of a line that are inside the clip rect, as prv_line_run finds them */
typedef struct prv_line_run {
    bool     x_major; /**< The line is at least as wide as it is tall */
    uint64_t major;   /**< Steps along the longer axis, at least 1 */
    uint64_t minor;   /**< Steps along the other */
    int32_t  step_major;
    int32_t  step_minor;
    int64_t  first; /**< The first pixel to draw, counted from 0 at x0, y0 */
    int64_t  last;  /**< The last one */
} prv_line_run_t;

/**
 * \brief           Find which pixels of a line are inside the clip rect
 *
 * Bresenham's line visits pixel idx = 0..major at major-axis offset idx
 * and minor-axis offset prv_line_minor_steps(idx). Only the run of idx
 * whose pixels fall inside the clip rect is walked, so a line from one
 * end of the int32 range to the other costs no more than a short one.
 *
 * \return          false if there are none
 */
static bool prv_line_run(const dtr_graphics_t *gfx,
                         int32_t               x0,
                         int32_t               y0,
                         int32_t               x1,
                         int32_t               y1,
                         prv_line_run_t       *run)
{
    int64_t  dx_abs;
    int64_t  dy_abs;
    int64_t  length;
    uint64_t major;
    uint64_t minor;
    int64_t  start_major;
    int64_t  start_minor;
    int64_t  vis_x0;
    int64_t  vis_y0;
    int64_t  first;
    int64_t  last;
    int64_t  k_lo;
    int64_t  k_hi;

    if (gfx->clip_w <= 0 || gfx->clip_h <= 0) {
        return false;
    }

    dx_abs          = llabs((int64_t)x1 - (int64_t)x0);
    dy_abs          = llabs((int64_t)y1 - (int64_t)y0);
    run->x_major    = dx_abs >= dy_abs;
    length          = run->x_major ? dx_abs : dy_abs;
    major           = (length > 0) ? (uint64_t)length : 1u; // A single pixel has no steps
    minor           = (uint64_t)(run->x_major ? dy_abs : dx_abs);
    run->step_major = run->x_major ? ((x0 < x1) ? 1 : -1) : ((y0 < y1) ? 1 : -1);
    run->step_minor = run->x_major ? ((y0 < y1) ? 1 : -1) : ((x0 < x1) ? 1 : -1);
    start_major     = run->x_major ? x0 : y0;
    start_minor     = run->x_major ? y0 : x0;
    vis_x0          = (int64_t)gfx->clip_x + gfx->camera_x;
    vis_y0          = (int64_t)gfx->clip_y + gfx->camera_y;

    if (run->x_major) {
        prv_axis_offsets(
            start_major, run->step_major, vis_x0, vis_x0 + gfx->clip_w - 1, &first, &last);
        prv_axis_offsets(
            start_minor, run->step_minor, vis_y0, vis_y0 + gfx->clip_h - 1, &k_lo, &k_hi);
    } else {
        prv_axis_offsets(
            start_major, run->step_major, vis_y0, vis_y0 + gfx->clip_h - 1, &first, &last);
        prv_axis_offsets(
            start_minor, run->step_minor, vis_x0, vis_x0 + gfx->clip_w - 1, &k_lo, &k_hi);
    }
    if (first < 0) {
        first = 0;
    }
    if (last > length) {
        last = length;
    }
    if (first > last || k_hi < 0 || k_lo > (int64_t)minor) {
        return false;
    }

    // Minor steps never decrease along the line: narrow the run to [k_lo, k_hi]
    if (k_lo > 0) {
        first = (int64_t)prv_line_first_at_least(
            (uint64_t)first, (uint64_t)last, (uint64_t)k_lo, minor, major);
    }
    if (k_hi < (int64_t)minor) {
        last = (int64_t)prv_line_first_at_least(
                   (uint64_t)first, (uint64_t)last, (uint64_t)k_hi + 1u, minor, major) -
               1;
    }
    run->major = major;
    run->minor = minor;
    run->first = first;
    run->last  = last;
    return first <= last;
}

void dtr_gfx_line(dtr_graphics_t *gfx, int32_t x0, int32_t y0, int32_t x1, int32_t y1, uint8_t col)
{
    prv_line_run_t run;
    int64_t        start_major;
    int64_t        start_minor;
    uint64_t       idx;
    uint64_t       rem;
    uint64_t       quot;

    // Fast path for axis-aligned lines
    if (y0 == y1) {
        int32_t lo = (x0 < x1) ? x0 : x1;
        int32_t hi = (x0 > x1) ? x0 : x1;
        prv_hline(gfx, lo, hi, y0, col);
        return;
    }
    if (x0 == x1) {
        int32_t lo = (y0 < y1) ? y0 : y1;
        int32_t hi = (y0 > y1) ? y0 : y1;
        prv_vline(gfx, x0, lo, hi, col);
        return;
    }
    if (!prv_line_run(gfx, x0, y0, x1, y1, &run)) {
        return;
    }

    // Walk the visible run, keeping idx * minor = quot * major + rem
    start_major = run.x_major ? x0 : y0;
    start_minor = run.x_major ? y0 : x0;
    idx         = (uint64_t)run.first;
    quot        = (idx * run.minor) / run.major;
    rem         = (idx * run.minor) % run.major;
    for (;;) {
        int64_t steps  = (int64_t)(quot + ((2u * rem >= run.major) ? 1u : 0u));
        int64_t off_mj = start_major + (run.step_major * (int64_t)idx);
        int64_t off_mn = start_minor + (run.step_minor * steps);

        if (run.x_major) {
            prv_put_pixel(gfx, off_mj, off_mn, col);
        } else {
            prv_put_pixel(gfx, off_mn, off_mj, col);
        }
        if (idx == (uint64_t)run.last) {
            break;
        }
        ++idx;
        rem += run.minor;
        if (rem >= run.major) {
            rem -= run.major;
            ++quot;
        }
    }
}

void dtr_gfx_rect(dtr_graphics_t *gfx, int32_t x0, int32_t y0, int32_t x1, int32_t y1, uint8_t col)
{
    int32_t min_x;
    int32_t max_x;
    int32_t min_y;
    int32_t max_y;

    min_x = (x0 < x1) ? x0 : x1;
    max_x = (x0 > x1) ? x0 : x1;
    min_y = (y0 < y1) ? y0 : y1;
    max_y = (y0 > y1) ? y0 : y1;

    // Top and bottom edges
    prv_hline(gfx, min_x, max_x, min_y, col);
    if (max_y != min_y) {
        prv_hline(gfx, min_x, max_x, max_y, col);
    }

    // Left and right edges (skip corners already drawn)
    if ((int64_t)max_y - min_y > 1) {
        prv_vline(gfx, min_x, (int64_t)min_y + 1, (int64_t)max_y - 1, col);
        if (max_x != min_x) {
            prv_vline(gfx, max_x, (int64_t)min_y + 1, (int64_t)max_y - 1, col);
        }
    }
}

/**
 * \brief           Narrow a row range (world space) to the rows that are visible
 *
 * Fill loops walk one row at a time; clamping first keeps a huge shape
 * (e.g. rectfill(0, 0, 0, 2147483647)) from looping billions of times.
 * \return          false if no row of the range is visible
 */
static bool prv_visible_rows(const dtr_graphics_t *gfx, int32_t *min_y, int32_t *max_y)
{
    int64_t top;
    int64_t bottom;

    top    = (int64_t)gfx->clip_y + gfx->camera_y;
    bottom = top + gfx->clip_h - 1;
    if ((int64_t)*max_y < top || (int64_t)*min_y > bottom) {
        return false;
    }
    if ((int64_t)*min_y < top) {
        *min_y = (int32_t)top;
    }
    if ((int64_t)*max_y > bottom) {
        *max_y = (int32_t)bottom;
    }
    return true;
}

/** Clamp a span x coordinate to half the int32 range (see prv_hline). */
static double prv_clamp_span_x(double val)
{
    if (val < (double)(INT32_MIN / 2)) {
        return (double)(INT32_MIN / 2);
    }
    if (val > (double)(INT32_MAX / 2)) {
        return (double)(INT32_MAX / 2);
    }
    return val;
}

void dtr_gfx_rectfill(dtr_graphics_t *gfx,
                      int32_t         x0,
                      int32_t         y0,
                      int32_t         x1,
                      int32_t         y1,
                      uint8_t         col)
{
    int32_t min_x;
    int32_t max_x;
    int32_t min_y;
    int32_t max_y;

    min_x = (x0 < x1) ? x0 : x1;
    max_x = (x0 > x1) ? x0 : x1;
    min_y = (y0 < y1) ? y0 : y1;
    max_y = (y0 > y1) ? y0 : y1;
    if (!prv_visible_rows(gfx, &min_y, &max_y)) {
        return;
    }

    // int64: max_y may be INT32_MAX
    for (int64_t row = min_y; row <= max_y; ++row) {
        prv_hline(gfx, min_x, max_x, row, col);
    }
}

void dtr_gfx_tilemap(dtr_graphics_t *gfx,
                     const uint8_t  *tiles,
                     int32_t         map_w,
                     int32_t         map_h,
                     int32_t         tile_w,
                     int32_t         tile_h,
                     const uint8_t  *colors,
                     int32_t         num_colors)
{
    int64_t view_x0;
    int64_t view_y0;
    int64_t view_x1;
    int64_t view_y1;
    int32_t start_tx;
    int32_t start_ty;
    int32_t end_tx;
    int32_t end_ty;

    // Visible region in world coords (a camera near the int32 limit must not wrap)
    view_x0 = (int64_t)gfx->camera_x + gfx->clip_x;
    view_y0 = (int64_t)gfx->camera_y + gfx->clip_y;
    view_x1 = view_x0 + gfx->clip_w - 1;
    view_y1 = view_y0 + gfx->clip_h - 1;

    // Tile range to draw
    start_tx = (int32_t)prv_clamp64(view_x0 / tile_w, 0, map_w);
    start_ty = (int32_t)prv_clamp64(view_y0 / tile_h, 0, map_h);
    end_tx   = (int32_t)prv_clamp64(view_x1 / tile_w + 1, 0, map_w);
    end_ty   = (int32_t)prv_clamp64(view_y1 / tile_h + 1, 0, map_h);

    for (int32_t ty = start_ty; ty < end_ty; ++ty) {
        int32_t py;

        py = ty * tile_h;
        for (int32_t tx = start_tx; tx < end_tx; ++tx) {
            uint8_t tile;
            uint8_t col;
            int32_t px;

            tile = tiles[ty * map_w + tx];
            col  = (tile < num_colors) ? colors[tile] : 0;
            px   = tx * tile_w;

            for (int32_t row = py; row < py + tile_h; ++row) {
                prv_hline(gfx, px, px + tile_w - 1, row, col);
            }
        }
    }
}

void dtr_gfx_circ(dtr_graphics_t *gfx, int32_t x, int32_t y, int32_t r, uint8_t col)
{
    int32_t dx_val;
    int32_t dy_val;
    int32_t err;

    if (r <= 0) {
        prv_put_pixel(gfx, x, y, col);
        return;
    }

    /*
     * The midpoint loop below runs about 0.7 * r times. For radii far
     * larger than any screen, draw the visible rows only: on each row the
     * outline covers the x offsets whose distance from the centre rounds
     * to r.
     */
    if (r > CONSOLE_MAX_WINDOW_SIZE) {
        int64_t top;
        int64_t bottom;
        int32_t min_y;
        int32_t max_y;
        double  outer;
        double  inner;

        top    = (int64_t)y - r;
        bottom = (int64_t)y + r;
        min_y  = (int32_t)(top < INT32_MIN ? INT32_MIN : top);
        max_y  = (int32_t)(bottom > INT32_MAX ? INT32_MAX : bottom);
        if (!prv_visible_rows(gfx, &min_y, &max_y)) {
            return;
        }
        outer = (double)r + 0.5;
        inner = (double)r - 0.5;
        // int64: max_y may be INT32_MAX
        for (int64_t row = min_y; row <= max_y; ++row) {
            double  dy_f;
            int64_t half_out;
            int64_t half_in;

            dy_f = fabs((double)row - (double)y);
            if (dy_f > outer) {
                continue;
            }
            half_out = (int64_t)floor(sqrt((outer * outer) - (dy_f * dy_f)));
            half_in  = (dy_f < inner) ? (int64_t)ceil(sqrt((inner * inner) - (dy_f * dy_f))) : 0;
            if (half_in > half_out) {
                half_in = half_out;
            }
            prv_hline(gfx, (int64_t)x + half_in, (int64_t)x + half_out, row, col);
            prv_hline(gfx, (int64_t)x - half_out, (int64_t)x - half_in, row, col);
        }
        return;
    }

    dx_val = -r;
    dy_val = 0;
    err    = 2 - 2 * r;

    do {
        prv_put_pixel(gfx, (int64_t)x - dx_val, (int64_t)y + dy_val, col);
        prv_put_pixel(gfx, (int64_t)x - dy_val, (int64_t)y - dx_val, col);
        prv_put_pixel(gfx, (int64_t)x + dx_val, (int64_t)y - dy_val, col);
        prv_put_pixel(gfx, (int64_t)x + dy_val, (int64_t)y + dx_val, col);

        {
            int32_t rad;

            rad = err;
            if (rad <= dy_val) {
                ++dy_val;
                err += dy_val * 2 + 1;
            }
            if (rad > dx_val || err > dy_val) {
                ++dx_val;
                err += dx_val * 2 + 1;
            }
        }
    } while (dx_val < 0);
}

void dtr_gfx_circfill(dtr_graphics_t *gfx, int32_t x, int32_t y, int32_t r, uint8_t col)
{
    int32_t dx_val;
    int32_t dy_val;
    int32_t err;

    if (r <= 0) {
        prv_put_pixel(gfx, x, y, col);
        return;
    }

    /*
     * The midpoint loop below runs about 0.7 * r times. For radii far
     * larger than any screen, scan only the visible rows instead.
     */
    if (r > CONSOLE_MAX_WINDOW_SIZE) {
        int64_t top;
        int64_t bottom;
        int32_t min_y;
        int32_t max_y;

        top    = (int64_t)y - r;
        bottom = (int64_t)y + r;
        min_y  = (int32_t)(top < INT32_MIN ? INT32_MIN : top);
        max_y  = (int32_t)(bottom > INT32_MAX ? INT32_MAX : bottom);
        if (!prv_visible_rows(gfx, &min_y, &max_y)) {
            return;
        }
        // int64: max_y may be INT32_MAX
        for (int64_t row = min_y; row <= max_y; ++row) {
            double  dy_f;
            int64_t half;
            int64_t left;
            int64_t right;

            dy_f = (double)row - (double)y;
            // Not r * r - dy * dy: rounding can take that below 0 on the first and last row
            half  = (int64_t)sqrt(((double)r - dy_f) * ((double)r + dy_f));
            left  = (int64_t)x - half;
            right = (int64_t)x + half;
            prv_hline(gfx, left, right, row, col);
        }
        return;
    }

    // Midpoint circle algorithm — draw horizontal spans
    dx_val = r;
    dy_val = 0;
    err    = 1 - r;

    while (dx_val >= dy_val) {
        // Four symmetric horizontal spans
        prv_hline(gfx, (int64_t)x - dx_val, (int64_t)x + dx_val, (int64_t)y + dy_val, col);
        prv_hline(gfx, (int64_t)x - dx_val, (int64_t)x + dx_val, (int64_t)y - dy_val, col);
        prv_hline(gfx, (int64_t)x - dy_val, (int64_t)x + dy_val, (int64_t)y + dx_val, col);
        prv_hline(gfx, (int64_t)x - dy_val, (int64_t)x + dy_val, (int64_t)y - dx_val, col);

        ++dy_val;
        if (err < 0) {
            err += 2 * dy_val + 1;
        } else {
            --dx_val;
            err += 2 * (dy_val - dx_val) + 1;
        }
    }
}

void dtr_gfx_tri(dtr_graphics_t *gfx,
                 int32_t         x0,
                 int32_t         y0,
                 int32_t         x1,
                 int32_t         y1,
                 int32_t         x2,
                 int32_t         y2,
                 uint8_t         col)
{
    dtr_gfx_line(gfx, x0, y0, x1, y1, col);
    dtr_gfx_line(gfx, x1, y1, x2, y2, col);
    dtr_gfx_line(gfx, x2, y2, x0, y0, col);
}

void dtr_gfx_trifill(dtr_graphics_t *gfx,
                     int32_t         x0,
                     int32_t         y0,
                     int32_t         x1,
                     int32_t         y1,
                     int32_t         x2,
                     int32_t         y2,
                     uint8_t         col)
{
    int32_t min_y;
    int32_t max_y;
    int32_t tmp;

    // Sort vertices by Y
    if (y0 > y1) {
        tmp = x0;
        x0  = x1;
        x1  = tmp;
        tmp = y0;
        y0  = y1;
        y1  = tmp;
    }
    if (y0 > y2) {
        tmp = x0;
        x0  = x2;
        x2  = tmp;
        tmp = y0;
        y0  = y2;
        y2  = tmp;
    }
    if (y1 > y2) {
        tmp = x1;
        x1  = x2;
        x2  = tmp;
        tmp = y1;
        y1  = y2;
        y2  = tmp;
    }

    min_y = y0;
    max_y = y2;
    if (!prv_visible_rows(gfx, &min_y, &max_y)) {
        return;
    }

    // int64: max_y may be INT32_MAX
    for (int64_t row = min_y; row <= max_y; ++row) {
        double  xa;
        double  xb;
        double  lo;
        double  hi;
        int32_t left;
        int32_t right;

        // Edge interpolation in double: coordinate differences can overflow int32
        if (y2 != y0) {
            xa = (double)x0 + (((double)x2 - x0) * ((double)row - y0) / ((double)y2 - y0));
        } else {
            xa = (double)x0;
        }

        if (row < y1) {
            if (y1 != y0) {
                xb = (double)x0 + (((double)x1 - x0) * ((double)row - y0) / ((double)y1 - y0));
            } else {
                xb = (double)x0;
            }
        } else {
            if (y2 != y1) {
                xb = (double)x1 + (((double)x2 - x1) * ((double)row - y1) / ((double)y2 - y1));
            } else {
                xb = (double)x1;
            }
        }

        // Keep x within half the int32 range so the camera offset can't overflow
        lo    = prv_clamp_span_x(floor(xa < xb ? xa : xb));
        hi    = prv_clamp_span_x(ceil(xa > xb ? xa : xb));
        left  = (int32_t)lo;
        right = (int32_t)hi;

        prv_hline(gfx, left, right, row, col);
    }
}

void dtr_gfx_poly(dtr_graphics_t *gfx, const int32_t *pts, int32_t count, uint8_t col)
{
    if (count < 2) {
        return;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        int32_t next;

        next = (idx + 1) % count;
        dtr_gfx_line(gfx,
                     pts[(ptrdiff_t)idx * 2],
                     pts[(ptrdiff_t)idx * 2 + 1],
                     pts[(ptrdiff_t)next * 2],
                     pts[(ptrdiff_t)next * 2 + 1],
                     col);
    }
}

void dtr_gfx_polyfill(dtr_graphics_t *gfx, const int32_t *pts, int32_t count, uint8_t col)
{
    if (count < 3) {
        if (count == 2) {
            dtr_gfx_line(gfx, pts[0], pts[1], pts[2], pts[3], col);
        }
        return;
    }

    // Fan-of-triangles from vertex 0
    for (int32_t idx = 1; idx < count - 1; ++idx) {
        dtr_gfx_trifill(gfx,
                        pts[0],
                        pts[1],
                        pts[(ptrdiff_t)idx * 2],
                        pts[(ptrdiff_t)idx * 2 + 1],
                        pts[(ptrdiff_t)(idx + 1) * 2],
                        pts[(ptrdiff_t)(idx + 1) * 2 + 1],
                        col);
    }
}

// ------------------------------------------------------------------
// Text
// ------------------------------------------------------------------

/**
 * \brief           Print a single character using the custom sprite-sheet font,
 *                  each font pixel drawn as \p scale by \p scale pixels
 */
static void prv_print_custom_char(dtr_graphics_t *gfx,
                                  uint32_t        code,
                                  int32_t         x,
                                  int32_t         y,
                                  uint8_t         col,
                                  int32_t         scale)
{
    dtr_custom_font_t  *font;
    dtr_sprite_sheet_t *sht;
    int64_t             glyph_idx;
    int64_t             gx;
    int64_t             gy;
    int32_t             clip_l;
    int32_t             clip_t;
    int32_t             clip_r;
    int32_t             clip_b;
    int32_t             scr_x0;
    int32_t             scr_y0;
    int64_t             span_w;
    int64_t             span_h;
    int64_t             first_y;
    int64_t             end_y;
    int64_t             first_px;
    int64_t             end_px;

    font = &gfx->custom_font;
    sht  = &gfx->sheet;

    if (sht->pixels == NULL) {
        return;
    }

    // DTR_UTF8_BAD is past the end of every grid
    glyph_idx = (int64_t)code - font->first;
    if (glyph_idx < 0 || glyph_idx >= font->count) {
        return;
    }

    // In 64 bits: a huge cell must not bring a glyph past the sheet back onto it
    gx = font->sx + ((glyph_idx % font->cols) * font->char_w);
    gy = font->sy + ((glyph_idx / font->cols) * font->char_h);

    prv_get_clip_bounds(gfx, &clip_l, &clip_t, &clip_r, &clip_b);

    // The glyph's size on screen: a cart sets the cell size, so it may be huge
    scr_x0 = prv_screen_x(gfx, x);
    scr_y0 = prv_screen_y(gfx, y);
    span_w = (int64_t)font->char_w * scale;
    span_h = (int64_t)font->char_h * scale;

    // Early reject entire glyph
    if ((int64_t)scr_x0 + span_w - 1 < clip_l || scr_x0 > clip_r ||
        (int64_t)scr_y0 + span_h - 1 < clip_t || scr_y0 > clip_b) {
        return;
    }

    // Only the rows and font columns inside the clip
    first_y  = prv_clamp64((int64_t)clip_t - scr_y0, 0, span_h);
    end_y    = prv_clamp64((int64_t)clip_b - scr_y0 + 1, 0, span_h);
    first_px = prv_clamp64(((int64_t)clip_l - scr_x0) / scale, 0, font->char_w);
    end_px   = prv_clamp64((((int64_t)clip_r - scr_x0) / scale) + 1, 0, font->char_w);

    {
        int32_t  fb_w;
        uint16_t pat;
        uint8_t  mapped_col;

        fb_w       = gfx->width;
        pat        = gfx->fill_pattern;
        mapped_col = gfx->draw_pal[col];

        // Each font pixel is a scale-by-scale block
        for (int64_t out_y = first_y; out_y < end_y; ++out_y) {
            int32_t scr_y = prv_screen_y(gfx, (int64_t)y + out_y);
            int64_t src_y = gy + (out_y / scale);

            if (scr_y < clip_t || scr_y > clip_b || src_y < 0 || src_y >= sht->height) {
                continue;
            }

            {
                uint8_t *dst_row = &gfx->framebuffer[(ptrdiff_t)scr_y * fb_w];
                uint16_t row_pat = prv_row_pattern(pat, scr_y);

                for (int64_t px = first_px; px < end_px; ++px) {
                    int64_t src_x = gx + px;

                    if (src_x < 0 || src_x >= sht->width ||
                        gfx->transparent[sht->pixels[(src_y * sht->width) + src_x]]) {
                        continue;
                    }
                    for (int32_t sub_x = 0; sub_x < scale; ++sub_x) {
                        int32_t scr_x = prv_screen_x(gfx, (int64_t)x + (px * scale) + sub_x);

                        if (scr_x < clip_l || scr_x > clip_r) {
                            continue;
                        }
                        if (pat == 0 || (row_pat & (1 << (scr_x & 3)))) {
                            dst_row[scr_x] = mapped_col;
                        }
                    }
                }
            }
        }
    }
}

/** A size of the built-in font */
typedef struct prv_face {
    const uint16_t *rows;         /**< h rows for each glyph; bit (w - 1) is the leftmost pixel */
    const uint16_t *bold;         /**< The same in bold, or NULL if there is none */
    const uint8_t  *advance;      /**< How far each glyph moves the text, or NULL if all the same */
    const uint8_t  *bold_advance; /**< The same in bold */
    int32_t         w;            /**< Cell width; in mavee, that of the widest glyph */
    int32_t         h;            /**< Cell height, and the line height */
    int32_t         gap;          /**< Pixels after each cell; advance has them in it */
    int32_t         upright;      /**< In italic, rows above this are a pixel to the right */
    int32_t         back;         /**< In italic, rows from this on are a pixel to the left */
} prv_face_t;

/** The face of mavee mono with styles whose constants in font.h start with a prefix */
#define PRV_FACE(prefix)                                                                           \
    {&prefix##_DATA[0][0],                                                                         \
     &prefix##_BOLD[0][0],                                                                         \
     NULL,                                                                                         \
     NULL,                                                                                         \
     prefix##_W,                                                                                   \
     prefix##_H,                                                                                   \
     prefix##_GAP,                                                                                 \
     prefix##_UPRIGHT,                                                                             \
     prefix##_BACK}

/** The same for mavee */
#define PRV_VAR_FACE(prefix)                                                                       \
    {&prefix##_DATA[0][0],                                                                         \
     &prefix##_BOLD[0][0],                                                                         \
     prefix##_ADVANCE,                                                                             \
     prefix##_BOLD_ADVANCE,                                                                        \
     prefix##_W,                                                                                   \
     prefix##_H,                                                                                   \
     prefix##_GAP,                                                                                 \
     prefix##_UPRIGHT,                                                                             \
     prefix##_BACK}

/** The built-in font of a family at a size; its rows are NULL if the family does not have it */
static prv_face_t prv_family_face(dtr_font_family_t family, dtr_font_size_t size)
{
    static const prv_face_t mono[DTR_FONT_SIZE_COUNT] = {
        // xs has no styles
        [DTR_FONT_SIZE_XS] = {&DTR_FONT_DATA[0][0],
                              NULL,
                              NULL,
                              NULL,
                              DTR_FONT_W,
                              DTR_FONT_H,
                              DTR_FONT_GAP,
                              0,
                              DTR_FONT_H},
        [DTR_FONT_SIZE_SM] = PRV_FACE(DTR_FONT_SM),
        [DTR_FONT_SIZE_MD] = PRV_FACE(DTR_FONT_MD),
        [DTR_FONT_SIZE_LG] = PRV_FACE(DTR_FONT_LG),
        [DTR_FONT_SIZE_XL] = PRV_FACE(DTR_FONT_XL),
    };
    static const prv_face_t variable[DTR_FONT_SIZE_COUNT] = {
        // No xs: letters of 3 pixels have no width to give up
        [DTR_FONT_SIZE_SM] = PRV_VAR_FACE(DTR_FONT_VAR_SM),
        [DTR_FONT_SIZE_MD] = PRV_VAR_FACE(DTR_FONT_VAR_MD),
        [DTR_FONT_SIZE_LG] = PRV_VAR_FACE(DTR_FONT_VAR_LG),
        [DTR_FONT_SIZE_XL] = PRV_VAR_FACE(DTR_FONT_VAR_XL),
    };

    return family == DTR_FONT_FAMILY_MAVEE ? variable[size] : mono[size];
}

/** The built-in font that is set: in bold, the bold rows and advances are the ones to use */
static prv_face_t prv_builtin_face(const dtr_graphics_t *gfx)
{
    prv_face_t face = prv_family_face(gfx->font_family, gfx->font_size);

    if (face.bold != NULL && (gfx->font_style & DTR_FONT_STYLE_BOLD) != 0) {
        face.rows    = face.bold;
        face.advance = face.bold_advance;
    }
    return face;
}

/**
 * \brief           Make a glyph italic
 *
 * tools/build-font.js checks that no glyph loses a pixel at the side of its cell.
 * \param[in]       pad: Columns to add at each side of the cell first
 * \param[out]      out: The rows of the slanted glyph, face->h of them
 */
static void
prv_slant_glyph(const prv_face_t *face, const uint16_t *glyph, int32_t pad, uint16_t *out)
{
    for (int32_t row = 0; row < face->h; ++row) {
        uint32_t bits = (uint32_t)glyph[row] << pad;

        if (row < face->upright) {
            bits >>= 1;
        } else if (row >= face->back) {
            bits <<= 1;
        }
        out[row] = (uint16_t)bits;
    }
}

/** What measuring text needs of the current font */
typedef struct prv_metrics {
    const uint8_t            *advance; /**< How far each letter moves the text, or NULL */
    int32_t                   count;   /**< How many letters it is for; the box is after them */
    int32_t                   step;    /**< How far every character does, when advance is NULL */
    int32_t                   line_h;  /**< The line height */
    int32_t                   gap;     /**< The pixels of a step that come after the character */
    int32_t                   weight;  /**< 1 in bold, for wide */
    const dtr_wide_letters_t *wide;    /**< The font's letters past ASCII, or NULL */
} prv_metrics_t;

static prv_metrics_t prv_font_metrics(const dtr_graphics_t *gfx)
{
    prv_metrics_t met;

    met.wide   = NULL;
    met.weight = 0;
    if (gfx->custom_font.active) {
        met.advance = NULL;
        met.count   = 0;
        met.gap     = 1;
        // A cart sets the cell size, so it may be huge
        met.step   = prv_add_sat(gfx->custom_font.char_w, met.gap);
        met.line_h = gfx->custom_font.char_h;
    } else if (gfx->cart_font != NULL) {
        const dtr_cart_font_t *font = gfx->cart_font;

        met.wide    = font->wide;
        met.weight  = (gfx->font_style & DTR_FONT_STYLE_BOLD) != 0 ? 1 : 0;
        met.advance = font->advance[met.weight];
        met.count   = DTR_CART_FONT_COUNT;
        met.gap     = font->gap;
        met.step    = 0; // Never used: there is an advance
        met.line_h  = font->height;
    } else {
        prv_face_t face = prv_builtin_face(gfx);

        met.advance = face.advance;
        met.count   = DTR_FONT_COUNT;
        met.gap     = face.gap;
        met.step    = face.w + face.gap;
        met.line_h  = face.h;
    }
    return met;
}

/** How far a character moves the text */
static inline int32_t prv_char_step(const prv_metrics_t *met, uint32_t code)
{
    if (met->advance == NULL) {
        return met->step;
    }
    if (code >= 0x80 && met->wide != NULL) {
        int32_t idx = dtr_gfx_wide_letter(met->wide, code);

        if (idx >= 0) {
            return met->wide->advance[(idx * met->wide->weights) + met->weight];
        }
    }
    return met->advance[dtr_gfx_letter(code, met->count)];
}

/** What drawing one string's glyphs needs: the clip in screen pixels (inclusive) and more */
typedef struct prv_text_ctx {
    int32_t  left;
    int32_t  top;
    int32_t  right;
    int32_t  bottom;
    int32_t  fb_w;
    uint16_t pat;
    uint8_t  col; /**< Already through the draw palette */
} prv_text_ctx_t;

/**
 * \brief           Draw a glyph of cell_w by cell_h pixels at a screen position, one pixel per
 *                  font pixel; inlined with constant sizes, so each size's loops unroll
 */
static inline void prv_draw_glyph_cells(const dtr_graphics_t *gfx,
                                        const prv_text_ctx_t *txt,
                                        const uint16_t       *glyph,
                                        int32_t               scr_x0,
                                        int32_t               scr_y0,
                                        int32_t               cell_w,
                                        int32_t               cell_h)
{
    // Copies: a store through a uint8_t pointer could change *txt, so its
    // fields would be read again for every pixel
    const int32_t  left   = txt->left;
    const int32_t  top    = txt->top;
    const int32_t  right  = txt->right;
    const int32_t  bottom = txt->bottom;
    const uint16_t pat    = txt->pat;
    const uint8_t  col    = txt->col;
    uint8_t *const fbuf   = gfx->framebuffer;
    const int32_t  fb_w   = txt->fb_w;
    const uint32_t left_b = 1U << (cell_w - 1);

    for (int32_t row = 0; row < cell_h; ++row) {
        int32_t  scr_y;
        uint8_t *dst_row;
        uint16_t row_pat;
        uint32_t bits;

        bits  = glyph[row];
        scr_y = scr_y0 + row;
        if (bits == 0 || scr_y < top || scr_y > bottom) {
            continue;
        }

        dst_row = &fbuf[(ptrdiff_t)scr_y * fb_w];
        row_pat = prv_row_pattern(pat, scr_y);

        for (int32_t bit = 0; bit < cell_w; ++bit) {
            int32_t scr_x;

            if (!(bits & (left_b >> bit))) {
                continue;
            }
            scr_x = scr_x0 + bit;
            if (scr_x < left || scr_x > right) {
                continue;
            }
            if (pat == 0 || (row_pat & (1 << (scr_x & 3)))) {
                dst_row[scr_x] = col;
            }
        }
    }
}

/** Draw a glyph of mavee at sm. A function of its own, or compilers leave out its constants */
static void prv_draw_glyph_var_sm(const dtr_graphics_t *gfx,
                                  const prv_text_ctx_t *txt,
                                  const uint16_t       *glyph,
                                  int32_t               scr_x0,
                                  int32_t               scr_y0)
{
    prv_draw_glyph_cells(gfx, txt, glyph, scr_x0, scr_y0, DTR_FONT_VAR_SM_W, DTR_FONT_VAR_SM_H);
}

/** Draw a glyph of mavee at md */
static void prv_draw_glyph_var_md(const dtr_graphics_t *gfx,
                                  const prv_text_ctx_t *txt,
                                  const uint16_t       *glyph,
                                  int32_t               scr_x0,
                                  int32_t               scr_y0)
{
    prv_draw_glyph_cells(gfx, txt, glyph, scr_x0, scr_y0, DTR_FONT_VAR_MD_W, DTR_FONT_VAR_MD_H);
}

/** Draw a glyph of mavee at lg */
static void prv_draw_glyph_var_lg(const dtr_graphics_t *gfx,
                                  const prv_text_ctx_t *txt,
                                  const uint16_t       *glyph,
                                  int32_t               scr_x0,
                                  int32_t               scr_y0)
{
    prv_draw_glyph_cells(gfx, txt, glyph, scr_x0, scr_y0, DTR_FONT_VAR_LG_W, DTR_FONT_VAR_LG_H);
}

/** Draw a glyph of mavee at xl */
static void prv_draw_glyph_var_xl(const dtr_graphics_t *gfx,
                                  const prv_text_ctx_t *txt,
                                  const uint16_t       *glyph,
                                  int32_t               scr_x0,
                                  int32_t               scr_y0)
{
    prv_draw_glyph_cells(gfx, txt, glyph, scr_x0, scr_y0, DTR_FONT_VAR_XL_W, DTR_FONT_VAR_XL_H);
}

/**
 * \brief           Draw a built-in font glyph at a screen position, one pixel per font pixel
 */
static void prv_draw_glyph(const dtr_graphics_t *gfx,
                           const prv_text_ctx_t *txt,
                           const uint16_t       *glyph,
                           int32_t               scr_x0,
                           int32_t               scr_y0,
                           int32_t               cell_w,
                           int32_t               cell_h)
{
    // Each size with its own constants
    if (cell_w == DTR_FONT_W && cell_h == DTR_FONT_H) {
        prv_draw_glyph_cells(gfx, txt, glyph, scr_x0, scr_y0, DTR_FONT_W, DTR_FONT_H);
    } else if (cell_w == DTR_FONT_SM_W && cell_h == DTR_FONT_SM_H) {
        prv_draw_glyph_cells(gfx, txt, glyph, scr_x0, scr_y0, DTR_FONT_SM_W, DTR_FONT_SM_H);
    } else if (cell_w == DTR_FONT_MD_W && cell_h == DTR_FONT_MD_H) {
        prv_draw_glyph_cells(gfx, txt, glyph, scr_x0, scr_y0, DTR_FONT_MD_W, DTR_FONT_MD_H);
    } else if (cell_w == DTR_FONT_LG_W && cell_h == DTR_FONT_LG_H) {
        prv_draw_glyph_cells(gfx, txt, glyph, scr_x0, scr_y0, DTR_FONT_LG_W, DTR_FONT_LG_H);
    } else if (cell_w == DTR_FONT_VAR_SM_W && cell_h == DTR_FONT_VAR_SM_H) {
        prv_draw_glyph_var_sm(gfx, txt, glyph, scr_x0, scr_y0);
    } else if (cell_w == DTR_FONT_VAR_MD_W && cell_h == DTR_FONT_VAR_MD_H) {
        prv_draw_glyph_var_md(gfx, txt, glyph, scr_x0, scr_y0);
    } else if (cell_w == DTR_FONT_VAR_LG_W && cell_h == DTR_FONT_VAR_LG_H) {
        prv_draw_glyph_var_lg(gfx, txt, glyph, scr_x0, scr_y0);
    } else if (cell_w == DTR_FONT_VAR_XL_W && cell_h == DTR_FONT_VAR_XL_H) {
        prv_draw_glyph_var_xl(gfx, txt, glyph, scr_x0, scr_y0);
    } else {
        prv_draw_glyph_cells(gfx, txt, glyph, scr_x0, scr_y0, cell_w, cell_h);
    }
}

/**
 * \brief           Draw a built-in font glyph with each font pixel a scale-by-scale block
 */
static void prv_draw_glyph_scaled(const dtr_graphics_t *gfx,
                                  const prv_text_ctx_t *txt,
                                  const uint16_t       *glyph,
                                  int32_t               scr_x0,
                                  int32_t               scr_y0,
                                  int32_t               cell_w,
                                  int32_t               cell_h,
                                  int32_t               scale)
{
    // Copies: a store through a uint8_t pointer could change *txt, so its
    // fields would be read again for every pixel
    const int32_t  left   = txt->left;
    const int32_t  top    = txt->top;
    const int32_t  right  = txt->right;
    const int32_t  bottom = txt->bottom;
    const uint16_t pat    = txt->pat;
    const uint8_t  col    = txt->col;
    uint8_t *const fbuf   = gfx->framebuffer;
    const int32_t  fb_w   = txt->fb_w;
    const uint16_t left_b = (uint16_t)(1U << (cell_w - 1));

    for (int32_t row = 0; row < cell_h; ++row) {
        if (glyph[row] == 0) {
            continue;
        }
        for (int32_t sub_y = 0; sub_y < scale; ++sub_y) {
            int32_t  scr_y;
            uint8_t *dst_row;
            uint16_t row_pat;

            scr_y = scr_y0 + (row * scale) + sub_y;
            if (scr_y < top || scr_y > bottom) {
                continue;
            }

            dst_row = &fbuf[(ptrdiff_t)scr_y * fb_w];
            row_pat = prv_row_pattern(pat, scr_y);

            for (int32_t bit = 0; bit < cell_w; ++bit) {
                if (!(glyph[row] & (left_b >> bit))) {
                    continue;
                }
                for (int32_t sub_x = 0; sub_x < scale; ++sub_x) {
                    int32_t scr_x;

                    scr_x = scr_x0 + (bit * scale) + sub_x;
                    if (scr_x < left || scr_x > right) {
                        continue;
                    }
                    if (pat == 0 || (row_pat & (1 << (scr_x & 3)))) {
                        dst_row[scr_x] = col;
                    }
                }
            }
        }
    }
}

#if DEV_BUILD
/**
 * \brief           Find the shape the editor draws in place of a font's box, and its place
 * \param[in]       face: A built-in font. One with an advance for each letter keeps its box
 * \param[in]       code: The character, which the font does not have
 * \param[out]      shape: Set when there is one that fits the font's cell
 * \param[out]      left: Columns of the cell before it, set as shape is
 * \param[out]      top: Rows of the cell above it, on the font's baseline
 * \return          `true` when there is one
 */
static bool prv_stand_in(const prv_face_t *face,
                         uint32_t          code,
                         dtr_stand_in_t   *shape,
                         int32_t          *left,
                         int32_t          *top)
{
    const uint16_t *flat = &face->rows[(ptrdiff_t)('H' - DTR_FONT_FIRST) * face->h];
    int32_t         base = face->h;

    if (face->advance != NULL || !dtr_gfx_stand_in(code, shape)) {
        return false;
    }
    while (base > 0 && flat[base - 1] == 0) {
        --base;
    }
    *left = (face->w - shape->width) / 2;
    *top  = base - shape->ascent;
    return shape->width <= face->w && *top >= 0 && *top + shape->height <= face->h;
}
#endif

int32_t dtr_gfx_print(dtr_graphics_t *gfx, const char *str, int32_t x, int32_t y, uint8_t col)
{
    return dtr_gfx_print_scaled(gfx, str, x, y, col, 1);
}

int32_t dtr_gfx_print_scaled(dtr_graphics_t *gfx,
                             const char     *str,
                             int32_t         x,
                             int32_t         y,
                             uint8_t         col,
                             int32_t         scale)
{
    int32_t        ox;
    const char    *ptr;
    int32_t        cw;
    int32_t        ch;
    int32_t        pad;
    prv_metrics_t  met;
    prv_face_t     face;
    prv_text_ctx_t txt;
    uint16_t       slanted[DTR_FONT_MAX_H];
    bool           italic;

    if (scale < 1) {
        scale = 1;
    } else if (scale > DTR_GFX_MAX_TEXT_SCALE) {
        scale = DTR_GFX_MAX_TEXT_SCALE;
    }
    if (gfx->cart_font != NULL && !gfx->custom_font.active) {
        return dtr_gfx_print_cart_font(gfx, str, x, y, col, scale);
    }
    ox   = x;
    face = prv_builtin_face(gfx);
    // Only a size with styles has one set
    italic = (gfx->font_style & DTR_FONT_STYLE_ITALIC) != 0;
    // A glyph with a width of its own has no room to slant in: it gets a column at each side.
    // The rows of the next one move as its own do, so the two keep their distance
    pad = (italic && face.advance != NULL) ? 1 : 0;
    met = prv_font_metrics(gfx);
    // The step and the line height, at the scale; a custom font's cell may be huge
    cw = (int32_t)prv_clamp64((int64_t)met.step * scale, 0, INT32_MAX);
    ch = (int32_t)prv_clamp64((int64_t)met.line_h * scale, 0, INT32_MAX);
    prv_get_clip_bounds(gfx, &txt.left, &txt.top, &txt.right, &txt.bottom);
    txt.fb_w = gfx->width;
    txt.pat  = gfx->fill_pattern;
    txt.col  = gfx->draw_pal[col];

    ptr = str;
    while (*ptr != '\0') {
        uint32_t code = dtr_gfx_next_char(&ptr);

        if (code == '\n') {
            x = ox;
            y = prv_add_sat(y, ch);
            continue;
        }
        if (met.advance != NULL) {
            cw = prv_char_step(&met, code) * scale;
        }

        if (gfx->custom_font.active) {
            prv_print_custom_char(gfx, code, x, y, col, scale);
        } else {
            int32_t         letter = dtr_gfx_letter(code, DTR_FONT_COUNT);
            int32_t         cell_w = face.w;
            int32_t         cell_h = face.h;
            const uint16_t *glyph  = &face.rows[(ptrdiff_t)letter * face.h];
            int32_t         scr_x0 = prv_screen_x(gfx, x);
            int32_t         scr_y0 = prv_screen_y(gfx, y);

            // Early reject entire glyph
            if (scr_x0 + ((face.w + pad) * scale) - 1 < txt.left ||
                scr_x0 - (pad * scale) > txt.right || scr_y0 + (face.h * scale) - 1 < txt.top ||
                scr_y0 > txt.bottom) {
                x = prv_add_sat(x, cw);
                continue;
            }

#if DEV_BUILD
            if (letter == DTR_FONT_COUNT && gfx->stand_in) {
                dtr_stand_in_t shape;
                int32_t        left;
                int32_t        top;

                if (prv_stand_in(&face, code, &shape, &left, &top)) {
                    glyph  = shape.rows;
                    cell_w = shape.width;
                    cell_h = shape.height;
                    scr_x0 += left * scale;
                    scr_y0 += top * scale;
                }
            }
#endif

            // Not the corgi, nor the box
            if (italic && letter < DTR_FONT_CORGI - DTR_FONT_FIRST) {
                prv_slant_glyph(&face, glyph, pad, slanted);
                glyph = slanted;
                cell_w += 2 * pad;
                scr_x0 -= pad * scale;
            }
            if (scale == 1) {
                prv_draw_glyph(gfx, &txt, glyph, scr_x0, scr_y0, cell_w, cell_h);
            } else {
                prv_draw_glyph_scaled(gfx, &txt, glyph, scr_x0, scr_y0, cell_w, cell_h, scale);
            }
        }

        x = prv_add_sat(x, cw);
    }

    // Update cursor
    gfx->cursor_x = x;
    gfx->cursor_y = y;

    {
        int64_t width = (int64_t)x - ox;

        return (width > INT32_MAX) ? INT32_MAX : (int32_t)width;
    }
}

int32_t dtr_gfx_text_width(dtr_graphics_t *gfx, const char *str)
{
    const char   *ptr;
    int32_t       line_w;
    int32_t       max_w;
    prv_metrics_t met;

    met    = prv_font_metrics(gfx);
    line_w = 0;
    max_w  = 0;

    ptr = str;
    while (*ptr != '\0') {
        uint32_t code = dtr_gfx_next_char(&ptr);

        if (code == '\n') {
            if (line_w > 0) {
                line_w -= met.gap;
            }
            if (line_w > max_w) {
                max_w = line_w;
            }
            line_w = 0;
            continue;
        }
        line_w = prv_add_sat(line_w, prv_char_step(&met, code));
    }
    if (line_w > 0) {
        line_w -= met.gap;
    }
    if (line_w > max_w) {
        max_w = line_w;
    }
    return max_w;
}

int32_t dtr_gfx_text_height(dtr_graphics_t *gfx, const char *str)
{
    const char *ptr;
    int32_t     lines;

    lines = 1;

    for (ptr = str; *ptr != '\0'; ++ptr) {
        if ((uint8_t)*ptr == '\n') {
            ++lines;
        }
    }
    return (int32_t)prv_clamp64(
        (int64_t)lines * prv_font_metrics(gfx).line_h, INT32_MIN, INT32_MAX);
}

// ---- Wrap helpers ------------------------------------------------------

/**
 * Measure the pixel width of the next word in *src (up to first whitespace or
 * end-of-string).  Does not advance *src.
 */
static int32_t prv_word_width(const prv_metrics_t *met, const char *src)
{
    int32_t     w   = 0;
    const char *ptr = src;

    while (*ptr != '\0' && *ptr != ' ' && *ptr != '\t' && *ptr != '\n') {
        w = prv_add_sat(w, prv_char_step(met, dtr_gfx_next_char(&ptr)));
    }
    if (w > 0) {
        w -= met->gap; // no trailing inter-char gap
    }
    return w;
}

/**
 * Core wrapped-layout engine.  When draw==true it renders each character via
 * dtr_gfx_print; when draw==false it only measures.  Returns total height.
 */
static int32_t prv_print_wrapped_impl(dtr_graphics_t *gfx,
                                      const char     *str,
                                      int32_t         ox,
                                      int32_t         oy,
                                      int32_t         max_w,
                                      uint8_t         col,
                                      bool            draw)
{
    prv_metrics_t met;
    int32_t       x;
    int32_t       y;
    const char   *ptr;
    char          glyph_buf[DTR_UTF8_MAX_LEN + 1];

    if (max_w < 1) {
        max_w = 1;
    }

    met = prv_font_metrics(gfx);
    x   = ox;
    y   = oy;

    for (ptr = str; *ptr != '\0';) {
        const char *next = ptr;
        uint32_t    c    = dtr_gfx_next_char(&next);
        int32_t     step = prv_char_step(&met, c);

        // Hard newline
        if (c == '\n') {
            x = ox;
            y = prv_add_sat(y, met.line_h);
            ++ptr;
            continue;
        }

        // Skip spaces that land at line start (after a soft-wrap)
        if (c == ' ' || c == '\t') {
            if (x == ox) {
                ++ptr;
                continue;
            }
        }

        // Space: check if next word still fits on this line
        if (c == ' ' || c == '\t') {
            int32_t next_word = prv_word_width(&met, ptr + 1);

            if (next_word > 0 && (int64_t)x + step + next_word - 1 > (int64_t)ox + max_w - 1) {
                // Soft wrap — skip the space
                x = ox;
                y = prv_add_sat(y, met.line_h);
                ++ptr;
                continue;
            }
            // Space fits — draw it (advance only)
            x = prv_add_sat(x, step);
            ++ptr;
            continue;
        }

        // Regular character: does it fit on this line?
        if ((int64_t)x + step - met.gap - 1 > (int64_t)ox + max_w - 1) {
            // Hard character-break
            x = ox;
            y = prv_add_sat(y, met.line_h);
        }

        if (draw) {
            size_t len = (size_t)(next - ptr);

            memcpy(glyph_buf, ptr, len);
            glyph_buf[len] = '\0';
            dtr_gfx_print(gfx, glyph_buf, x, y, col);
        }
        x   = prv_add_sat(x, step);
        ptr = next;
    }

    return (int32_t)prv_clamp64((int64_t)y - oy + met.line_h, INT32_MIN, INT32_MAX);
}

int32_t dtr_gfx_print_wrapped(dtr_graphics_t *gfx,
                              const char     *str,
                              int32_t         x,
                              int32_t         y,
                              int32_t         max_w,
                              uint8_t         col)
{
    return prv_print_wrapped_impl(gfx, str, x, y, max_w, col, true);
}

int32_t dtr_gfx_text_wrap_height(dtr_graphics_t *gfx, const char *str, int32_t max_w)
{
    return prv_print_wrapped_impl(gfx, str, 0, 0, max_w, 0, false);
}

void dtr_gfx_font(dtr_graphics_t *gfx,
                  int32_t         sx,
                  int32_t         sy,
                  int32_t         char_w,
                  int32_t         char_h,
                  int32_t         first,
                  int32_t         count)
{
    dtr_custom_font_t *font;

    font = &gfx->custom_font;

    if (char_w <= 0 || char_h <= 0 || count <= 0) {
        font->active = false;
        return;
    }

    font->sx     = sx;
    font->sy     = sy;
    font->char_w = char_w;
    font->char_h = char_h;
    font->first  = first;
    font->count  = count;

    // Compute columns from sheet width
    if (gfx->sheet.pixels != NULL && gfx->sheet.width > 0) {
        font->cols = (int32_t)prv_clamp64(((int64_t)gfx->sheet.width - sx) / char_w, 1, INT32_MAX);
    } else {
        font->cols = count; // single row fallback
    }

    font->active = true;
}

void dtr_gfx_font_reset(dtr_graphics_t *gfx)
{
    dtr_gfx_font_size(gfx, DTR_FONT_SIZE_XS);
}

void dtr_gfx_font_size(dtr_graphics_t *gfx, dtr_font_size_t size)
{
    gfx->custom_font.active = false;
    gfx->font_family        = DTR_FONT_FAMILY_MAVEE_MONO;
    gfx->font_style         = 0;
    gfx->cart_font          = NULL;
    gfx->font_size =
        (size >= DTR_FONT_SIZE_XS && size < DTR_FONT_SIZE_COUNT) ? size : DTR_FONT_SIZE_XS;
}

bool dtr_gfx_font_family_has(dtr_font_family_t family, dtr_font_size_t size)
{
    return family >= DTR_FONT_FAMILY_MAVEE_MONO && family < DTR_FONT_FAMILY_COUNT &&
           size >= DTR_FONT_SIZE_XS && size < DTR_FONT_SIZE_COUNT &&
           prv_family_face(family, size).rows != NULL;
}

bool dtr_gfx_font_copy(dtr_font_family_t family, dtr_font_size_t size, dtr_cart_font_t *font)
{
    prv_face_t face;

    if (!dtr_gfx_font_family_has(family, size)) {
        return false;
    }
    face = prv_family_face(family, size);
    memset(font, 0, sizeof(*font));
    font->has_bold   = face.bold != NULL;
    font->has_italic = dtr_gfx_font_has_styles(size);
    font->height     = face.h;
    font->gap        = face.gap;
    font->upright    = face.upright;
    font->back       = face.back;
    for (int32_t weight = 0; weight < (font->has_bold ? 2 : 1); ++weight) {
        const uint16_t *rows    = weight == 0 ? face.rows : face.bold;
        const uint8_t  *advance = weight == 0 ? face.advance : face.bold_advance;

        for (int32_t idx = 0; idx <= DTR_CART_FONT_COUNT; ++idx) {
            // The box is after the last letter, and here after the corgi
            int32_t src = idx < DTR_CART_FONT_COUNT ? idx : DTR_FONT_COUNT;

            font->advance[weight][idx] =
                advance != NULL ? advance[src] : (uint8_t)(face.w + face.gap);
            for (int32_t row = 0; row < face.h; ++row) {
                font->rows[weight][idx][row] = (uint32_t)rows[(src * face.h) + row]
                                               << (32 - face.w);
            }
        }
    }
    return true;
}

bool dtr_gfx_font_family(dtr_graphics_t *gfx, dtr_font_family_t family)
{
    if (!dtr_gfx_font_family_has(family, gfx->font_size)) {
        return false;
    }
    gfx->font_family = family;
    return true;
}

bool dtr_gfx_font_family_from_name(const char *name, dtr_font_family_t *family)
{
    static const char *const names[DTR_FONT_FAMILY_COUNT] = {"mavee mono", "mavee"};

    if (name == NULL) {
        return false;
    }
    for (int32_t i = 0; i < DTR_FONT_FAMILY_COUNT; ++i) {
        if (strcmp(name, names[i]) == 0) {
            *family = (dtr_font_family_t)i;
            return true;
        }
    }
    return false;
}

bool dtr_gfx_font_size_from_name(const char *name, dtr_font_size_t *size)
{
    static const char *const names[DTR_FONT_SIZE_COUNT] = {"xs", "sm", "md", "lg", "xl"};

    if (name == NULL) {
        return false;
    }
    for (int32_t i = 0; i < DTR_FONT_SIZE_COUNT; ++i) {
        if (strcmp(name, names[i]) == 0) {
            *size = (dtr_font_size_t)i;
            return true;
        }
    }
    return false;
}

bool dtr_gfx_font_has_styles(dtr_font_size_t size)
{
    return size > DTR_FONT_SIZE_XS && size < DTR_FONT_SIZE_COUNT;
}

void dtr_gfx_font_style(dtr_graphics_t *gfx, uint8_t style)
{
    if (!dtr_gfx_font_has_styles(gfx->font_size)) {
        style = 0;
    }
    gfx->font_style = style & (DTR_FONT_STYLE_BOLD | DTR_FONT_STYLE_ITALIC);
}

bool dtr_gfx_font_style_from_name(const char *name, uint8_t *style)
{
    // Each at the number of its flags
    static const char *const names[] = {"regular", "bold", "italic", "bold italic"};

    if (name == NULL) {
        return false;
    }
    for (size_t i = 0; i < sizeof(names) / sizeof(names[0]); ++i) {
        if (strcmp(name, names[i]) == 0) {
            *style = (uint8_t)i;
            return true;
        }
    }
    return false;
}

// A cart's font has the characters of the built-in ones, but for the corgi after them
_Static_assert(DTR_CART_FONT_FIRST == DTR_FONT_FIRST && DTR_CART_FONT_COUNT + 1 == DTR_FONT_COUNT,
               "dtr_gfx_letter and dtr_gfx_font_copy find the letters of both by the same index");

// ------------------------------------------------------------------
// Sprites
// ------------------------------------------------------------------

void dtr_gfx_spr(dtr_graphics_t *gfx,
                 int32_t         idx,
                 int32_t         x,
                 int32_t         y,
                 int32_t         w_tiles,
                 int32_t         h_tiles,
                 bool            flip_x,
                 bool            flip_y)
{
    dtr_sprite_sheet_t *sht;
    int32_t             sx0;
    int32_t             sy0;
    int32_t             tile_w;
    int32_t             tile_h;
    int32_t             px_w;
    int32_t             px_h;
    int32_t             clip_l;
    int32_t             clip_t;
    int32_t             clip_r;
    int32_t             clip_b;
    int32_t             dst_x0;
    int32_t             dst_y0;
    int32_t             dst_x1;
    int32_t             dst_y1;
    int32_t             sht_w;

    sht = &gfx->sheet;
    if (sht->pixels == NULL || idx < 0 || idx >= sht->count) {
        return;
    }
    if (w_tiles <= 0) {
        w_tiles = 1;
    }
    if (h_tiles <= 0) {
        h_tiles = 1;
    }
    // No sheet is wider or taller than this many tiles; keeps px_w/px_h small
    if (w_tiles > DTR_SHEET_MAX_DIM) {
        w_tiles = DTR_SHEET_MAX_DIM;
    }
    if (h_tiles > DTR_SHEET_MAX_DIM) {
        h_tiles = DTR_SHEET_MAX_DIM;
    }

    tile_w = sht->tile_w;
    tile_h = sht->tile_h;
    sx0    = (idx % sht->cols) * tile_w;
    sy0    = (idx / sht->cols) * tile_h;
    px_w   = w_tiles * tile_w;
    px_h   = h_tiles * tile_h;
    sht_w  = sht->width;

    // Precompute camera-adjusted destination rect
    dst_x0 = prv_screen_x(gfx, x);
    dst_y0 = prv_screen_y(gfx, y);
    dst_x1 = dst_x0 + px_w - 1;
    dst_y1 = dst_y0 + px_h - 1;

    // Clip rect bounds
    prv_get_clip_bounds(gfx, &clip_l, &clip_t, &clip_r, &clip_b);

    // Early reject: sprite entirely outside clip rect
    if (dst_x1 < clip_l || dst_x0 > clip_r || dst_y1 < clip_t || dst_y0 > clip_b) {
        return;
    }

    // Clamp visible region to clip rect
    {
        int32_t  vis_x0;
        int32_t  vis_y0;
        int32_t  vis_x1;
        int32_t  vis_y1;
        int32_t  fb_w;
        uint16_t pat;

        vis_x0 = (dst_x0 > clip_l) ? dst_x0 : clip_l;
        vis_y0 = (dst_y0 > clip_t) ? dst_y0 : clip_t;
        vis_x1 = (dst_x1 < clip_r) ? dst_x1 : clip_r;
        vis_y1 = (dst_y1 < clip_b) ? dst_y1 : clip_b;
        fb_w   = gfx->width;
        pat    = gfx->fill_pattern;

        /*
         * Fast path: single-tile sprite, no fill pattern.
         * Source coords are guaranteed in-range because the
         * visible region is clipped to the destination rect
         * which maps 1:1 onto a single tile.
         */
        if (w_tiles == 1 && h_tiles == 1 && pat == 0) {
            const bool     *transp = gfx->transparent;
            const uint8_t  *dpal   = gfx->draw_pal;
            const uint8_t  *sheet  = sht->pixels;
            prv_blit_kind_t kind   = prv_blit_kind(gfx);

            /*
             * The default palette state, and the same with nothing
             * transparent: rows are copied from the sheet 16 or 8 pixels at
             * a time, with no table lookup per pixel.
             */
            if (kind != PRV_BLIT_GENERAL) {
                int32_t start_col = vis_x0 - dst_x0;
                int32_t span      = vis_x1 - vis_x0 + 1;

                for (int32_t scr_y = vis_y0; scr_y <= vis_y1; ++scr_y) {
                    int32_t        row;
                    const uint8_t *src_row;
                    uint8_t       *dst_px;

                    row     = scr_y - dst_y0;
                    row     = flip_y ? (tile_h - 1 - row) : row;
                    src_row = &sheet[(ptrdiff_t)(row + sy0) * sht_w + sx0];
                    dst_px  = &gfx->framebuffer[(ptrdiff_t)scr_y * fb_w + vis_x0];
                    if (!flip_x) {
                        if (kind == PRV_BLIT_OPAQUE) {
                            prv_copy_fwd(dst_px, src_row + start_col, span);
                        } else {
                            prv_blit_key0(dst_px, src_row + start_col, span);
                        }
                    } else if (kind == PRV_BLIT_OPAQUE) {
                        prv_copy_rev(dst_px, src_row + (tile_w - 1 - start_col), span);
                    } else {
                        prv_blit_key0_rev(dst_px, src_row + (tile_w - 1 - start_col), span);
                    }
                }
                return;
            }

            for (int32_t scr_y = vis_y0; scr_y <= vis_y1; ++scr_y) {
                int32_t  row;
                int32_t  src_y;
                int32_t  row_off;
                uint8_t *dst_row;
#if DTR_HAS_SIMD
                const uint8_t *src_ptr;
                int32_t        span;
#endif

                row     = scr_y - dst_y0;
                src_y   = flip_y ? (tile_h - 1 - row) : row;
                row_off = (src_y + sy0) * sht_w + sx0;
                dst_row = &gfx->framebuffer[(ptrdiff_t)scr_y * fb_w];

                /*
                 * Non-flipped fast path: source pixels are contiguous so
                 * we can process 4 at a time, checking transparency via
                 * a SIMD comparison mask.
                 */
#if DTR_HAS_SIMD
                if (!flip_x) {
                    int32_t start_col;
                    int32_t scr_x;

                    start_col = vis_x0 - dst_x0;
                    src_ptr   = &sheet[row_off + start_col];
                    scr_x     = vis_x0;
                    span      = vis_x1 - vis_x0 + 1;

                    prv_blit_span(dst_row, src_ptr, scr_x, span, transp, dpal);
                } else {
                    int32_t        end_col;
                    const uint8_t *src_end;
                    int32_t        scr_x;

                    /*
                     * src_end points to the last source pixel that maps
                     * to vis_x0 (the leftmost visible destination pixel).
                     * For a flip, destination pixel vis_x0 reads from
                     * source column (tile_w - 1 - (vis_x0 - dst_x0)).
                     */
                    end_col = tile_w - 1 - (vis_x0 - dst_x0);
                    src_end = &sheet[row_off + end_col];
                    scr_x   = vis_x0;
                    span    = vis_x1 - vis_x0 + 1;

                    prv_blit_span_flip(dst_row, src_end, scr_x, span, transp, dpal);
                }
#else
                {
                    for (int32_t scr_x = vis_x0; scr_x <= vis_x1; ++scr_x) {
                        int32_t col_idx;
                        int32_t src_x;
                        uint8_t col;

                        col_idx = scr_x - dst_x0;
                        src_x   = flip_x ? (tile_w - 1 - col_idx) : col_idx;
                        col     = sheet[row_off + src_x];
                        if (transp[col]) {
                            continue;
                        }
                        dst_row[scr_x] = dpal[col];
                    }
                }
#endif // DTR_HAS_SIMD
            }
            return;
        }

        // General path: multi-tile and/or fill-pattern
        for (int32_t scr_y = vis_y0; scr_y <= vis_y1; ++scr_y) {
            int32_t  row;
            int32_t  src_y;
            int32_t  row_off;
            uint8_t *dst_row;
            uint16_t row_pat;

            row   = scr_y - dst_y0;
            src_y = flip_y ? (px_h - 1 - row) : row;
            src_y += sy0;
            if (src_y < 0 || src_y >= sht->height) {
                continue;
            }
            row_off = src_y * sht_w;
            dst_row = &gfx->framebuffer[(ptrdiff_t)scr_y * fb_w];

            // Pre-shift pattern row once per scanline
            row_pat = prv_row_pattern(pat, scr_y);

            for (int32_t scr_x = vis_x0; scr_x <= vis_x1; ++scr_x) {
                int32_t col_idx;
                int32_t src_x;
                uint8_t col;

                col_idx = scr_x - dst_x0;
                src_x   = flip_x ? (px_w - 1 - col_idx) : col_idx;
                src_x += sx0;
                if (src_x < 0 || src_x >= sht_w) {
                    continue;
                }

                col = sht->pixels[row_off + src_x];
                if (gfx->transparent[col]) {
                    continue;
                }
                col = gfx->draw_pal[col];

                if (pat != 0 && !(row_pat & (1 << (scr_x & 3)))) {
                    continue;
                }

                dst_row[scr_x] = col;
            }
        }
    }
}

// ------------------------------------------------------------------
// Batch sprite draw — single-tile sprites
// ------------------------------------------------------------------

void dtr_gfx_spr_batch(dtr_graphics_t *gfx, const int32_t *data, int32_t count)
{
    dtr_sprite_sheet_t *sht;
    const bool         *transp;
    const uint8_t      *dpal;
    const uint8_t      *sheet;
    int32_t             tile_w;
    int32_t             tile_h;
    int32_t             sht_w;
    int32_t             clip_l;
    int32_t             clip_t;
    int32_t             clip_r;
    int32_t             clip_b;
    int32_t             fb_w;
    int32_t             i;
    dtr_tile_cache_t   *cache;
    bool                use_cache;

    if (data == NULL || count <= 0) {
        return;
    }

    sht = &gfx->sheet;
    if (sht->pixels == NULL) {
        return;
    }

    /*
     * A fill pattern masks single pixels, which the masked row copies below
     * cannot do: each sprite is drawn as dtr_gfx_spr draws it, so a batch
     * looks as its sprites drawn one by one would.
     */
    if (gfx->fill_pattern != 0) {
        for (i = 0; i < count; ++i) {
            ptrdiff_t base = (ptrdiff_t)i * 5;

            dtr_gfx_spr(gfx,
                        data[base + 0],
                        data[base + 1],
                        data[base + 2],
                        1,
                        1,
                        data[base + 3] != 0,
                        data[base + 4] != 0);
        }
        return;
    }

    // Hoist invariants out of per-sprite loop
    transp = gfx->transparent;
    dpal   = gfx->draw_pal;
    sheet  = sht->pixels;
    tile_w = sht->tile_w;
    tile_h = sht->tile_h;
    sht_w  = sht->width;
    fb_w   = gfx->width;

    prv_get_clip_bounds(gfx, &clip_l, &clip_t, &clip_r, &clip_b);

    /*
     * Remap each tile used by this batch once (per flip_x), so drawing a
     * sprite row becomes a masked copy instead of a per-pixel palette
     * lookup and transparency branch.
     */
    cache     = &gfx->tile_cache;
    use_cache = prv_tile_cache_begin(cache, sht);

    for (i = 0; i < count; ++i) {
        int32_t   idx;
        int32_t   x;
        int32_t   y;
        bool      flip_x;
        bool      flip_y;
        int32_t   sx0;
        int32_t   sy0;
        int32_t   dst_x0;
        int32_t   dst_y0;
        int32_t   dst_x1;
        int32_t   dst_y1;
        int32_t   vis_x0;
        int32_t   vis_y0;
        int32_t   vis_x1;
        int32_t   vis_y1;
        ptrdiff_t base;

        base   = (ptrdiff_t)i * 5;
        idx    = data[base + 0];
        x      = data[base + 1];
        y      = data[base + 2];
        flip_x = data[base + 3] != 0;
        flip_y = data[base + 4] != 0;

        if (idx < 0 || idx >= sht->count) {
            continue;
        }

        sx0 = (idx % sht->cols) * tile_w;
        sy0 = (idx / sht->cols) * tile_h;

        dst_x0 = prv_screen_x(gfx, x);
        dst_y0 = prv_screen_y(gfx, y);
        dst_x1 = dst_x0 + tile_w - 1;
        dst_y1 = dst_y0 + tile_h - 1;

        // Early reject
        if (dst_x1 < clip_l || dst_x0 > clip_r || dst_y1 < clip_t || dst_y0 > clip_b) {
            continue;
        }

        // Clamp visible region
        vis_x0 = (dst_x0 > clip_l) ? dst_x0 : clip_l;
        vis_y0 = (dst_y0 > clip_t) ? dst_y0 : clip_t;
        vis_x1 = (dst_x1 < clip_r) ? dst_x1 : clip_r;
        vis_y1 = (dst_y1 < clip_b) ? dst_y1 : clip_b;

        if (use_cache) {
            int32_t slot;

            slot = prv_tile_cache_get(cache, sht, dpal, transp, idx, flip_x);
            if (slot >= 0) {
                const uint8_t *tile_px;
                const uint8_t *tile_mask;
                int32_t        start_col;
                int32_t        span;

                tile_px   = cache->pixels + (ptrdiff_t)slot * cache->area;
                tile_mask = cache->masks + (ptrdiff_t)slot * cache->area;
                start_col = vis_x0 - dst_x0;
                span      = vis_x1 - vis_x0 + 1;

                for (int32_t scr_y = vis_y0; scr_y <= vis_y1; ++scr_y) {
                    int32_t   row;
                    ptrdiff_t src_off;

                    row     = scr_y - dst_y0;
                    row     = flip_y ? (tile_h - 1 - row) : row;
                    src_off = (ptrdiff_t)row * tile_w + start_col;
                    prv_blit_masked(&gfx->framebuffer[(ptrdiff_t)scr_y * fb_w + vis_x0],
                                    tile_px + src_off,
                                    tile_mask + src_off,
                                    span);
                }
                continue;
            }
        }

        for (int32_t scr_y = vis_y0; scr_y <= vis_y1; ++scr_y) {
            int32_t  row;
            int32_t  src_y;
            int32_t  row_off;
            uint8_t *dst_row;

            row     = scr_y - dst_y0;
            src_y   = flip_y ? (tile_h - 1 - row) : row;
            row_off = (src_y + sy0) * sht_w + sx0;
            dst_row = &gfx->framebuffer[(ptrdiff_t)scr_y * fb_w];

#if DTR_HAS_SIMD
            if (!flip_x) {
                int32_t        start_col;
                const uint8_t *src_ptr;
                int32_t        span;

                start_col = vis_x0 - dst_x0;
                src_ptr   = &sheet[row_off + start_col];
                span      = vis_x1 - vis_x0 + 1;

                prv_blit_span(dst_row, src_ptr, vis_x0, span, transp, dpal);
            } else {
                int32_t        end_col;
                const uint8_t *src_end;
                int32_t        span;

                end_col = tile_w - 1 - (vis_x0 - dst_x0);
                src_end = &sheet[row_off + end_col];
                span    = vis_x1 - vis_x0 + 1;

                prv_blit_span_flip(dst_row, src_end, vis_x0, span, transp, dpal);
            }
#else
            {
                for (int32_t scr_x = vis_x0; scr_x <= vis_x1; ++scr_x) {
                    int32_t col_idx;
                    int32_t src_x;
                    uint8_t col;

                    col_idx = scr_x - dst_x0;
                    src_x   = flip_x ? (tile_w - 1 - col_idx) : col_idx;
                    col     = sheet[row_off + src_x];
                    if (transp[col]) {
                        continue;
                    }
                    dst_row[scr_x] = dpal[col];
                }
            }
#endif // DTR_HAS_SIMD
        }
    }
}

/** Clamp a 64-bit value into the int32 range. */
static int32_t prv_clamp_i32(int64_t val)
{
    if (val < INT32_MIN) {
        return INT32_MIN;
    }
    return (val > INT32_MAX) ? INT32_MAX : (int32_t)val;
}

void dtr_gfx_sspr(dtr_graphics_t *gfx,
                  int32_t         sx,
                  int32_t         sy,
                  int32_t         sw,
                  int32_t         sh,
                  int32_t         dx,
                  int32_t         dy,
                  int32_t         dw,
                  int32_t         dh,
                  bool            flip_x,
                  bool            flip_y)
{
    dtr_sprite_sheet_t *sht;

    sht = &gfx->sheet;
    if (sht->pixels == NULL || sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) {
        return;
    }

    // Sanity-limit destination size to prevent overflow in fixed-point math
    if (dw > 16384 || dh > 16384) {
        return;
    }

    {
        int32_t        dst_x0;
        int32_t        dst_y0;
        int64_t        dst_x1;
        int64_t        dst_y1;
        int32_t        clip_l;
        int32_t        clip_t;
        int32_t        clip_r;
        int32_t        clip_b;
        int32_t        vis_x0;
        int32_t        vis_y0;
        int32_t        vis_x1;
        int32_t        vis_y1;
        int64_t        step_x;
        int64_t        step_y;
        int64_t        add_x;
        int32_t        fb_w;
        uint16_t       pat;
        const bool    *transp;
        const uint8_t *dpal;

        dst_x0 = prv_screen_x(gfx, dx);
        dst_y0 = prv_screen_y(gfx, dy);
        dst_x1 = (int64_t)dst_x0 + dw - 1;
        dst_y1 = (int64_t)dst_y0 + dh - 1;

        prv_get_clip_bounds(gfx, &clip_l, &clip_t, &clip_r, &clip_b);

        if (dst_x1 < clip_l || dst_x0 > clip_r || dst_y1 < clip_t || dst_y0 > clip_b) {
            return;
        }

        vis_x0 = (dst_x0 > clip_l) ? dst_x0 : clip_l;
        vis_y0 = (dst_y0 > clip_t) ? dst_y0 : clip_t;
        vis_x1 = (dst_x1 < clip_r) ? (int32_t)dst_x1 : clip_r;
        vis_y1 = (dst_y1 < clip_b) ? (int32_t)dst_y1 : clip_b;

        // Fixed-point 16.16 stepping, in 64 bits so a large source rectangle cannot overflow
        step_x = ((int64_t)sw << 16) / dw;
        step_y = ((int64_t)sh << 16) / dh;
        // Flipped, a pixel takes what the one at the other end of its row or column would
        add_x  = flip_x ? -step_x : step_x;
        fb_w   = gfx->width;
        pat    = gfx->fill_pattern;
        transp = gfx->transparent;
        dpal   = gfx->draw_pal;

        for (int32_t scr_y = vis_y0; scr_y <= vis_y1; ++scr_y) {
            int32_t  row;
            int32_t  src_y;
            uint8_t *src_row_ptr;
            uint8_t *dst_row;
            uint16_t row_pat;
            int64_t  x_acc;

            row   = flip_y ? (int32_t)(dst_y1 - scr_y) : scr_y - dst_y0;
            src_y = (int32_t)prv_clamp_i32((int64_t)sy + ((row * step_y) >> 16));
            if (src_y < 0 || src_y >= sht->height) {
                continue;
            }

            src_row_ptr = sht->pixels + (ptrdiff_t)src_y * sht->width;
            dst_row     = &gfx->framebuffer[(ptrdiff_t)scr_y * fb_w];
            row_pat     = prv_row_pattern(pat, scr_y);
            x_acc       = (flip_x ? dst_x1 - vis_x0 : (int64_t)vis_x0 - dst_x0) * step_x;

            for (int32_t scr_x = vis_x0; scr_x <= vis_x1; ++scr_x) {
                int64_t src_x;
                uint8_t col;

                src_x = sx + (x_acc >> 16);
                if (src_x >= 0 && src_x < sht->width) {
                    col = src_row_ptr[src_x];
                    if (!transp[col]) {
                        if (pat == 0 || (row_pat & (1 << (scr_x & 3)))) {
                            dst_row[scr_x] = dpal[col];
                        }
                    }
                }
                x_acc += add_x;
            }
        }
    }
}

/** Fraction bits of a place in a texture: with a size below 2^31, two add up to less than 2^63 */
#define PRV_TEX_SHIFT 31

/**
 * Added to where a line starts in its texture. A step of 1/3 is kept a little short, so without
 * this the third pixel would not reach the next one of the texture. A step is short by 2^-32 at
 * most, so this is enough for the 4096 pixels of a line that can show
 */
#define PRV_TEX_NUDGE (1.0 / 1048576.0)

/**
 * A place in a texture, or a step through it, that repeats every \p size pixels: 0 up to that,
 * with PRV_TEX_SHIFT bits of fraction. \p val is finite.
 */
static int64_t prv_tex_wrap(double val, int32_t size)
{
    int64_t span = (int64_t)size << PRV_TEX_SHIFT;
    int64_t res  = llround(fmod(val, (double)size) * (double)((int64_t)1 << PRV_TEX_SHIFT));

    if (res < 0) {
        res += span;
    }
    return (res >= span) ? res - span : res;
}

/** Fraction bits of a place in a light map */
#define PRV_LIGHT_SHIFT 16

/** Fraction bits of prv_light_scale: the most that keep a light times a scale in 32 bits */
#define PRV_SCALE_SHIFT 22

/** The order in which the pixels of a 4x4 block turn to the next level as the light grows */
static const uint8_t PRV_LIGHT_PATTERN[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};

/** The light along a line of texture, as prv_light_start sets it up */
typedef struct prv_light {
    const uint8_t *table;
    int32_t        levels;      /**< Levels in a tint of the table */
    uint32_t       level_scale; /**< From a light to sixteenths of a level: prv_light_scale */
    uint32_t       tint_scale;
    bool           dither;

    const uint8_t *level_map; /**< NULL: the light is the same all along the line */
    const uint8_t *tint_map;  /**< NULL: so is the tint */
    int32_t        stride;
    int64_t        max_x;
    int64_t        max_y;
    int64_t        pos_x;
    int64_t        pos_y;
    int64_t        step_x;
    int64_t        step_y;

    uint32_t level; /**< The light of the line, in sixteenths of a level */
    uint32_t tint;
} prv_light_t;

/**
 * What takes a light of 0 to DTR_LIGHT_FULL to sixteenths of a level, so that the most is just
 * the last of \p count levels
 */
static uint32_t prv_light_scale(int32_t count)
{
    uint32_t most = (uint32_t)(count - 1) * 16u;

    return (uint32_t)((((uint64_t)most << PRV_SCALE_SHIFT) + DTR_LIGHT_FULL - 1u) / DTR_LIGHT_FULL);
}

/**
 * A place in a light map or a step through it. Past \p most, which is far outside any map, it
 * stays there, so that the steps along the widest screen cannot overflow
 */
static int64_t prv_light_place(double val, double most)
{
    if (val > most) {
        val = most;
    } else if (val < -most) {
        val = -most;
    }
    return llround(val * (double)(1 << PRV_LIGHT_SHIFT));
}

/**
 * \brief           Set up the light of a line whose first pixel is at \p u, \p v of the texture
 * \return          false if where it comes from is not finite
 */
static bool prv_light_start(const dtr_graphics_t *gfx,
                            double                u,
                            double                v,
                            double                du,
                            double                dv,
                            prv_light_t          *light)
{
    const dtr_light_map_t *map  = &gfx->light_map;
    const dtr_light_t     *from = &gfx->light;
    uint32_t               level;
    uint32_t               tint;

    light->table       = gfx->shades.table;
    light->levels      = gfx->shades.levels;
    light->level_scale = prv_light_scale(gfx->shades.levels);
    light->tint_scale  = prv_light_scale(gfx->shades.tints);
    light->dither      = gfx->shades.dither;
    light->level_map   = NULL;
    light->tint_map    = NULL;

    level = from->level;
    tint  = from->tint;
    if (from->from_map) {
        if (!isfinite(from->x) || !isfinite(from->y) || !isfinite(from->step)) {
            return false;
        }
        level = DTR_LIGHT_FULL;
        tint  = 0;
        if (map->levels != NULL) {
            light->level_map = map->levels;
            light->tint_map  = (gfx->shades.tints > 1) ? map->tints : NULL;
            light->stride    = map->width + 1;
            light->max_x     = (int64_t)(map->width - 1) << PRV_LIGHT_SHIFT;
            light->max_y     = (int64_t)(map->height - 1) << PRV_LIGHT_SHIFT;
            light->pos_x     = prv_light_place((u * from->step) + from->x, 0x1p45);
            light->pos_y     = prv_light_place((v * from->step) + from->y, 0x1p45);
            light->step_x    = prv_light_place(du * from->step, 0x1p30);
            light->step_y    = prv_light_place(dv * from->step, 0x1p30);
        }
    }
    light->level = (level * light->level_scale) >> PRV_SCALE_SHIFT;
    light->tint  = (tint * light->tint_scale) >> PRV_SCALE_SHIFT;
    return true;
}

/** Read a plane of a light map between its points: 0 to DTR_LIGHT_FULL */
static inline uint32_t
prv_light_blend(const uint8_t *point, int32_t stride, uint32_t part_x, uint32_t part_y)
{
    uint32_t above = (point[0] * (256u - part_x)) + (point[1] * part_x);
    uint32_t below = (point[stride] * (256u - part_x)) + (point[stride + 1] * part_x);

    return ((above * (256u - part_y)) + (below * part_y)) >> 8;
}

/** The colour \p col has at a place on the screen, in the light of this pixel of the line */
static inline uint8_t
prv_light_color(const prv_light_t *light, uint8_t col, int32_t scr_x, int32_t scr_y)
{
    uint32_t level = light->level;
    uint32_t tint  = light->tint;
    uint32_t order = 8;

    if (light->level_map != NULL) {
        int64_t  pos_x  = light->pos_x < 0 ? 0 : light->pos_x;
        int64_t  pos_y  = light->pos_y < 0 ? 0 : light->pos_y;
        int64_t  offset = 0;
        uint32_t part_x = 0;
        uint32_t part_y = 0;

        pos_x  = (pos_x > light->max_x) ? light->max_x : pos_x;
        pos_y  = (pos_y > light->max_y) ? light->max_y : pos_y;
        offset = ((pos_y >> PRV_LIGHT_SHIFT) * light->stride) + (pos_x >> PRV_LIGHT_SHIFT);
        part_x = (uint32_t)(pos_x >> (PRV_LIGHT_SHIFT - 8)) & 255u;
        part_y = (uint32_t)(pos_y >> (PRV_LIGHT_SHIFT - 8)) & 255u;
        level  = prv_light_blend(light->level_map + offset, light->stride, part_x, part_y);
        level  = (level * light->level_scale) >> PRV_SCALE_SHIFT;
        if (light->tint_map != NULL) {
            tint = prv_light_blend(light->tint_map + offset, light->stride, part_x, part_y);
            tint = (tint * light->tint_scale) >> PRV_SCALE_SHIFT;
        }
    }
    if (light->dither) {
        order = PRV_LIGHT_PATTERN[((scr_y & 3) << 2) | (scr_x & 3)];
    }
    // The tint takes the pattern the other way round, so that the two do not change together
    level = (level + order) >> 4;
    tint  = (tint + 15u - order) >> 4;
    return light->table[(((tint * (uint32_t)light->levels) + level) * CONSOLE_PALETTE_SIZE) + col];
}

/** Inlined whatever its size, where a constant argument takes a test out of an inner loop */
#if defined(_MSC_VER)
#define PRV_ALWAYS_INLINE __forceinline
#elif defined(__GNUC__)
#define PRV_ALWAYS_INLINE inline __attribute__((always_inline))
#else
#define PRV_ALWAYS_INLINE inline
#endif

/** The furthest from a map's corner, in pixels, that a line goes. A place that far fits the bits */
#define PRV_MAP_REACH 0x1p30

/** Where a line is in a map, as prv_cells_start sets it up. The cell it was last in is kept */
typedef struct prv_cells {
    const dtr_sprite_sheet_t *sheet;
    const int32_t            *tiles; /**< NULL: the line is not one through a map */
    int32_t                   map_w; /**< In cells */
    int32_t                   cell_w;
    int32_t                   cell_h;
    int64_t                   width; /**< Of the map, in pixels */
    int64_t                   height;
    int64_t                   tile_w; /**< The part of a cell that has a sprite's pixels */
    int64_t                   tile_h;
    int64_t                   left; /**< The cell, in pixels from the map's corner */
    int64_t                   top;
    const uint8_t            *pixels; /**< The first pixel of its sprite, or NULL */
} prv_cells_t;

/** Go to the cell that has a pixel of the map */
static void prv_cells_go(prv_cells_t *cells, int64_t x, int64_t y)
{
    const dtr_sprite_sheet_t *sht = cells->sheet;
    int32_t                   cx  = (int32_t)x / cells->cell_w;
    int32_t                   cy  = (int32_t)y / cells->cell_h;
    int32_t                   idx = cells->tiles[((ptrdiff_t)cy * cells->map_w) + cx];

    cells->left   = (int64_t)cx * cells->cell_w;
    cells->top    = (int64_t)cy * cells->cell_h;
    cells->pixels = NULL;
    if (idx > 0 && idx <= sht->count) {
        --idx;
        cells->pixels =
            &sht->pixels[((ptrdiff_t)(idx / sht->cols) * sht->tile_h * (ptrdiff_t)sht->width) +
                         ((ptrdiff_t)(idx % sht->cols) * sht->tile_w)];
    }
}

/** The pixel of a sprite that is at a place in the map, or NULL if there is none */
static inline const uint8_t *prv_cells_at(prv_cells_t *cells, int64_t x, int64_t y)
{
    if (x < cells->left || x >= cells->left + cells->cell_w || y < cells->top ||
        y >= cells->top + cells->cell_h) {
        if (x < 0 || x >= cells->width || y < 0 || y >= cells->height) {
            return NULL;
        }
        prv_cells_go(cells, x, y);
    }
    x -= cells->left;
    y -= cells->top;
    if (cells->pixels == NULL || x >= cells->tile_w || y >= cells->tile_h) {
        return NULL;
    }
    return &cells->pixels[(y * cells->sheet->width) + x];
}

/**
 * \brief           Set up the way of a line through a map
 * \param[in]       u: Place in the map of its first pixel
 * \param[in]       v: The same from the top
 * \param[in]       end_u: Place of its last pixel
 * \param[in]       end_v: The same from the top
 * \return          false if it does not meet the map, or goes too far from it
 */
static bool prv_cells_start(const dtr_graphics_t  *gfx,
                            const dtr_map_cells_t *map,
                            double                 u,
                            double                 v,
                            double                 end_u,
                            double                 end_v,
                            prv_cells_t           *cells)
{
    const dtr_sprite_sheet_t *sht = &gfx->sheet;

    if (map->tiles == NULL || map->map_w <= 0 || map->map_h <= 0 || map->cell_w <= 0 ||
        map->cell_h <= 0) {
        return false;
    }
    cells->sheet  = sht;
    cells->tiles  = map->tiles;
    cells->map_w  = map->map_w;
    cells->cell_w = map->cell_w;
    cells->cell_h = map->cell_h;
    cells->width  = (int64_t)map->map_w * map->cell_w;
    cells->height = (int64_t)map->map_h * map->cell_h;
    cells->tile_w = (map->cell_w < sht->tile_w) ? map->cell_w : sht->tile_w;
    cells->tile_h = (map->cell_h < sht->tile_h) ? map->cell_h : sht->tile_h;
    // A pixel more on each side: the places are rounded
    if (fmax(fabs(u), fabs(end_u)) > PRV_MAP_REACH || fmax(fabs(v), fabs(end_v)) > PRV_MAP_REACH ||
        cells->width > INT32_MAX || cells->height > INT32_MAX || fmax(u, end_u) < -1.0 ||
        fmax(v, end_v) < -1.0 || fmin(u, end_u) > (double)cells->width + 1.0 ||
        fmin(v, end_v) > (double)cells->height + 1.0) {
        return false;
    }
    prv_cells_go(cells, 0, 0);
    return true;
}

/** A place in a map, or a step through it: \p val is at most twice PRV_MAP_REACH from 0 */
static int64_t prv_map_place(double val)
{
    return llround(val * (double)((int64_t)1 << PRV_TEX_SHIFT));
}

/**
 * Draw a line of the sheet's texture, or, if \p map is not NULL, one through that map. Inlined in
 * a function for each, so that the pixels of one don't pay for the test of the other
 */
static PRV_ALWAYS_INLINE void prv_tline(dtr_graphics_t        *gfx,
                                        const dtr_map_cells_t *map,
                                        int32_t                x0,
                                        int32_t                y0,
                                        int32_t                x1,
                                        int32_t                y1,
                                        double                 u,
                                        double                 v,
                                        double                 du,
                                        double                 dv)
{
    const dtr_sprite_sheet_t *sht;
    const uint8_t            *sheet;
    const uint8_t            *dpal;
    const bool               *transp;
    prv_line_run_t            run;
    int32_t                   tex_x;
    int32_t                   tex_y;
    int32_t                   tex_w;
    int32_t                   tex_h;
    int64_t                   span_u;
    int64_t                   span_v;
    int64_t                   pos_u;
    int64_t                   pos_v;
    int64_t                   step_u;
    int64_t                   step_v;
    int32_t                   scr_x;
    int32_t                   scr_y;
    int32_t                   major_x;
    int32_t                   major_y;
    int32_t                   minor_x;
    int32_t                   minor_y;
    uint64_t                  rem;
    int64_t                   quot;
    int64_t                   steps;
    uint16_t                  pat;
    bool                      all;
    bool                      whole;
    bool                      lit;
    prv_light_t               light = {0};
    prv_cells_t               cells = {0};

    sht = &gfx->sheet;
    if (sht->pixels == NULL) {
        return;
    }
    all   = gfx->tex.whole || map != NULL;
    tex_x = all ? 0 : gfx->tex.x;
    tex_y = all ? 0 : gfx->tex.y;
    tex_w = all ? sht->width : gfx->tex.w;
    tex_h = all ? sht->height : gfx->tex.h;
    if (tex_w <= 0 || tex_h <= 0 || !prv_line_run(gfx, x0, y0, x1, y1, &run)) {
        return;
    }

    // The texture at the first pixel that shows. The product of two finite numbers may not be one
    u += du * (double)run.first;
    v += dv * (double)run.first;
    if (!isfinite(u) || !isfinite(v) || !isfinite(du) || !isfinite(dv)) {
        return;
    }
    if (map != NULL) {
        double count = (double)(run.last - run.first);

        if (!prv_cells_start(gfx, map, u, v, u + (du * count), v + (dv * count), &cells)) {
            return;
        }
    }
    lit = gfx->shades.table != NULL;
    if (lit && !prv_light_start(gfx, u, v, du, dv, &light)) {
        return;
    }
    if (map != NULL) {
        // It never reaches the end of these spans, so it does not repeat
        span_u = INT64_MAX;
        span_v = INT64_MAX;
        pos_u  = prv_map_place(u + PRV_TEX_NUDGE);
        pos_v  = prv_map_place(v + PRV_TEX_NUDGE);
        // A line of one pixel has no step, and its du and dv may be anything
        step_u = (run.last > run.first) ? prv_map_place(du) : 0;
        step_v = (run.last > run.first) ? prv_map_place(dv) : 0;
    } else {
        span_u = (int64_t)tex_w << PRV_TEX_SHIFT;
        span_v = (int64_t)tex_h << PRV_TEX_SHIFT;
        pos_u  = prv_tex_wrap(u + PRV_TEX_NUDGE, tex_w);
        pos_v  = prv_tex_wrap(v + PRV_TEX_NUDGE, tex_h);
        step_u = prv_tex_wrap(du, tex_w);
        step_v = prv_tex_wrap(dv, tex_h);
    }

    // Its place on the screen. The steps across are as in dtr_gfx_line
    quot    = (int64_t)(((uint64_t)run.first * run.minor) / run.major);
    rem     = ((uint64_t)run.first * run.minor) % run.major;
    steps   = quot + ((2u * rem >= run.major) ? 1 : 0);
    major_x = run.x_major ? run.step_major : 0;
    major_y = run.x_major ? 0 : run.step_major;
    minor_x = run.x_major ? 0 : run.step_minor;
    minor_y = run.x_major ? run.step_minor : 0;
    scr_x   = prv_screen_x(gfx, x0 + (major_x * run.first) + (minor_x * steps));
    scr_y   = prv_screen_y(gfx, y0 + (major_y * run.first) + (minor_y * steps));

    sheet  = sht->pixels;
    dpal   = gfx->draw_pal;
    transp = gfx->transparent;
    pat    = gfx->fill_pattern;
    whole = tex_x >= 0 && tex_y >= 0 && tex_x <= sht->width - tex_w && tex_y <= sht->height - tex_h;

    for (int64_t left = run.last - run.first;; --left) {
        int64_t        src_x = tex_x + (pos_u >> PRV_TEX_SHIFT);
        int64_t        src_y = tex_y + (pos_v >> PRV_TEX_SHIFT);
        const uint8_t *texel = NULL;

        if (map != NULL) {
            texel = prv_cells_at(&cells, src_x, src_y);
        } else if (whole ||
                   (src_x >= 0 && src_x < sht->width && src_y >= 0 && src_y < sht->height)) {
            texel = &sheet[(src_y * sht->width) + src_x];
        }
        if (texel != NULL && (pat == 0 || (prv_row_pattern(pat, scr_y) & (1 << (scr_x & 3))))) {
            uint8_t col = *texel;

            if (!transp[col]) {
                col = dpal[col];
                if (lit) {
                    col = prv_light_color(&light, col, scr_x, scr_y);
                }
                gfx->framebuffer[((ptrdiff_t)scr_y * gfx->width) + scr_x] = col;
            }
        }
        if (left == 0) {
            break;
        }

        pos_u += step_u;
        if (pos_u >= span_u) {
            pos_u -= span_u;
        }
        pos_v += step_v;
        if (pos_v >= span_v) {
            pos_v -= span_v;
        }
        scr_x += major_x;
        scr_y += major_y;
        if (run.minor != 0) {
            int64_t across;

            rem += run.minor;
            if (rem >= run.major) {
                rem -= run.major;
                ++quot;
            }
            across = quot + ((2u * rem >= run.major) ? 1 : 0) - steps;
            steps += across;
            scr_x += minor_x * (int32_t)across;
            scr_y += minor_y * (int32_t)across;
        }
        if (lit && light.level_map != NULL) {
            light.pos_x += light.step_x;
            light.pos_y += light.step_y;
        }
    }
}

void dtr_gfx_tline(dtr_graphics_t *gfx,
                   int32_t         x0,
                   int32_t         y0,
                   int32_t         x1,
                   int32_t         y1,
                   double          u,
                   double          v,
                   double          du,
                   double          dv)
{
    prv_tline(gfx, NULL, x0, y0, x1, y1, u, v, du, dv);
}

void dtr_gfx_tline_map(dtr_graphics_t        *gfx,
                       const dtr_map_cells_t *map,
                       int32_t                x0,
                       int32_t                y0,
                       int32_t                x1,
                       int32_t                y1,
                       double                 u,
                       double                 v,
                       double                 du,
                       double                 dv)
{
    prv_tline(gfx, map, x0, y0, x1, y1, u, v, du, dv);
}

/** One nine-slice piece; skipped if its position is outside the int32 range. */
static void prv_nine_piece(dtr_graphics_t *gfx,
                           int64_t         sx,
                           int64_t         sy,
                           int32_t         sw,
                           int32_t         sh,
                           int64_t         dx,
                           int64_t         dy,
                           int32_t         dw,
                           int32_t         dh)
{
    if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) {
        return;
    }
    if (sx < INT32_MIN || sx > INT32_MAX || sy < INT32_MIN || sy > INT32_MAX || dx < INT32_MIN ||
        dx > INT32_MAX || dy < INT32_MIN || dy > INT32_MAX) {
        return;
    }
    dtr_gfx_sspr(
        gfx, (int32_t)sx, (int32_t)sy, sw, sh, (int32_t)dx, (int32_t)dy, dw, dh, false, false);
}

void dtr_gfx_nine_slice(dtr_graphics_t *gfx,
                        int32_t         sx,
                        int32_t         sy,
                        int32_t         sw,
                        int32_t         sh,
                        int32_t         dx,
                        int32_t         dy,
                        int32_t         dw,
                        int32_t         dh,
                        int32_t         border)
{
    int32_t src_off_x[3];
    int32_t src_off_y[3];
    int32_t src_len_x[3];
    int32_t src_len_y[3];
    int32_t dst_off_x[3];
    int32_t dst_off_y[3];
    int32_t dst_len_x[3];
    int32_t dst_len_y[3];

    if (border < 0 || sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) {
        return;
    }
    // Clamp border so it fits inside both source and destination.
    if ((int64_t)border * 2 > sw) {
        border = sw / 2;
    }
    if ((int64_t)border * 2 > sh) {
        border = sh / 2;
    }
    if ((int64_t)border * 2 > dw) {
        border = dw / 2;
    }
    if ((int64_t)border * 2 > dh) {
        border = dh / 2;
    }

    // Columns and rows: border, stretched centre, border
    src_off_x[0] = 0;
    src_off_x[1] = border;
    src_off_x[2] = sw - border;
    src_len_x[0] = border;
    src_len_x[1] = sw - border * 2;
    src_len_x[2] = border;
    src_off_y[0] = 0;
    src_off_y[1] = border;
    src_off_y[2] = sh - border;
    src_len_y[0] = border;
    src_len_y[1] = sh - border * 2;
    src_len_y[2] = border;
    dst_off_x[0] = 0;
    dst_off_x[1] = border;
    dst_off_x[2] = dw - border;
    dst_len_x[0] = border;
    dst_len_x[1] = dw - border * 2;
    dst_len_x[2] = border;
    dst_off_y[0] = 0;
    dst_off_y[1] = border;
    dst_off_y[2] = dh - border;
    dst_len_y[0] = border;
    dst_len_y[1] = dh - border * 2;
    dst_len_y[2] = border;

    // Corners at 1:1 (when border fits), edges stretch one axis, centre both
    for (int32_t row = 0; row < 3; ++row) {
        for (int32_t col = 0; col < 3; ++col) {
            prv_nine_piece(gfx,
                           (int64_t)sx + src_off_x[col],
                           (int64_t)sy + src_off_y[row],
                           src_len_x[col],
                           src_len_y[row],
                           (int64_t)dx + dst_off_x[col],
                           (int64_t)dy + dst_off_y[row],
                           dst_len_x[col],
                           dst_len_y[row]);
        }
    }
}

/**
 * Shared affine sprite transform.
 *
 * Both spr_rot and spr_affine use the same structure:
 *   Forward:  dx = fwd_a * rx - fwd_b * ry,  dy = fwd_b * rx + fwd_a * ry
 *   Inverse:  sx = inv_a * dx + inv_b * dy + ox,  sy = -inv_b * dx + inv_a * dy + oy
 */
static void prv_spr_xform(dtr_graphics_t *gfx,
                          int32_t         sx0,
                          int32_t         sy0,
                          int32_t         tile_w,
                          int32_t         tile_h,
                          int32_t         x,
                          int32_t         y,
                          float           fwd_a,
                          float           fwd_b,
                          float           inv_a,
                          float           inv_b,
                          float           ox,
                          float           oy)
{
    int32_t        sht_w;
    int32_t        cam_x;
    int32_t        cam_y;
    int32_t        clip_l;
    int32_t        clip_t;
    int32_t        clip_r;
    int32_t        clip_b;
    int32_t        fb_w;
    uint16_t       pat;
    const bool    *transp;
    const uint8_t *dpal;
    float          min_dx;
    float          max_dx;
    float          min_dy;
    float          max_dy;
    int32_t        d_x0;
    int32_t        d_x1;
    int32_t        d_y0;
    int32_t        d_y1;
    int32_t        vis_x0;
    int32_t        vis_y0;
    float          tile_wf;
    float          tile_hf;

    sht_w   = gfx->sheet.width;
    tile_wf = (float)tile_w;
    tile_hf = (float)tile_h;
    cam_x   = gfx->camera_x;
    cam_y   = gfx->camera_y;
    prv_get_clip_bounds(gfx, &clip_l, &clip_t, &clip_r, &clip_b);
    fb_w   = gfx->width;
    pat    = gfx->fill_pattern;
    transp = gfx->transparent;
    dpal   = gfx->draw_pal;

    // Forward-transform the 4 source corners to find output AABB
    min_dx = 1e9f;
    max_dx = -1e9f;
    min_dy = 1e9f;
    max_dy = -1e9f;

    for (int32_t c = 0; c < 4; ++c) {
        float rx;
        float ry;
        float od_x;
        float od_y;
        float sx_f;
        float sy_f;

        // The sprite covers the source range 0..tile_w, so the far edge is tile_w itself
        sx_f = (c & 1) ? (float)tile_w : 0.0f;
        sy_f = (c & 2) ? (float)tile_h : 0.0f;
        rx   = sx_f - ox;
        ry   = sy_f - oy;
        od_x = fwd_a * rx - fwd_b * ry;
        od_y = fwd_b * rx + fwd_a * ry;

        if (od_x < min_dx) {
            min_dx = od_x;
        }
        if (od_x > max_dx) {
            max_dx = od_x;
        }
        if (od_y < min_dy) {
            min_dy = od_y;
        }
        if (od_y > max_dy) {
            max_dy = od_y;
        }
    }

    // Clamped so a huge scale can't make the int32 conversion undefined
    d_x0 = (int32_t)floorf(prv_clamp_screen_f(min_dx));
    d_x1 = (int32_t)ceilf(prv_clamp_screen_f(max_dx)) - 1;
    d_y0 = (int32_t)floorf(prv_clamp_screen_f(min_dy));
    d_y1 = (int32_t)ceilf(prv_clamp_screen_f(max_dy)) - 1;

    /*
     * Clip to screen. Exact (not saturated) screen coordinates: the offsets
     * are corrected by the clipped amount below, so an approximation would
     * shift the visible pixels.
     */
    {
        int64_t org_x = (int64_t)x - cam_x;
        int64_t org_y = (int64_t)y - cam_y;

        if (org_x + d_x1 < clip_l || org_x + d_x0 > clip_r || org_y + d_y1 < clip_t ||
            org_y + d_y0 > clip_b) {
            return;
        }
        // Offsets so that org + d stays within the clip rect
        if (org_x + d_x0 < clip_l) {
            d_x0 = (int32_t)(clip_l - org_x);
        }
        if (org_y + d_y0 < clip_t) {
            d_y0 = (int32_t)(clip_t - org_y);
        }
        if (org_x + d_x1 > clip_r) {
            d_x1 = (int32_t)(clip_r - org_x);
        }
        if (org_y + d_y1 > clip_b) {
            d_y1 = (int32_t)(clip_b - org_y);
        }
        vis_x0 = (int32_t)(org_x + d_x0);
        vis_y0 = (int32_t)(org_y + d_y0);
    }

    for (int32_t dy_val = d_y0; dy_val <= d_y1; ++dy_val) {
        int32_t  scr_y;
        uint8_t *dst_row;
        uint16_t row_pat;
        float    base_fx;
        float    base_fy;

        scr_y   = vis_y0 + (dy_val - d_y0);
        dst_row = &gfx->framebuffer[(ptrdiff_t)scr_y * fb_w];
        row_pat = prv_row_pattern(pat, scr_y);

        // Precompute the dy_val contribution to the inverse transform
        // Sample at each destination pixel's centre, so a right angle never lands on an edge
        base_fx = inv_b * ((float)dy_val + 0.5f) + 0.5f * inv_a + ox;
        base_fy = inv_a * ((float)dy_val + 0.5f) - 0.5f * inv_b + oy;

        for (int32_t dx_val = d_x0; dx_val <= d_x1; ++dx_val) {
            int32_t src_x;
            int32_t src_y;
            uint8_t col;
            float   fx;
            float   fy;
            int32_t scr_x;

            fx = inv_a * (float)dx_val + base_fx;
            fy = -inv_b * (float)dx_val + base_fy;

            // Inside the sprite, tested in float: also rejects NaN before the conversion
            if (!(fx >= 0.0f && fy >= 0.0f && fx < tile_wf && fy < tile_hf)) {
                continue;
            }
            src_x = (int32_t)fx;
            src_y = (int32_t)fy;

            col = gfx->sheet.pixels[(sy0 + src_y) * sht_w + (sx0 + src_x)];
            if (transp[col]) {
                continue;
            }

            scr_x = vis_x0 + (dx_val - d_x0);
            if (pat == 0 || (row_pat & (1 << (scr_x & 3)))) {
                dst_row[scr_x] = dpal[col];
            }
        }
    }
}

void dtr_gfx_spr_rot(dtr_graphics_t *gfx,
                     int32_t         idx,
                     int32_t         x,
                     int32_t         y,
                     float           angle,
                     int32_t         cx,
                     int32_t         cy)
{
    dtr_sprite_sheet_t *sht;
    int32_t             tile_w;
    int32_t             tile_h;
    float               cos_a;
    float               sin_a;
    float               pivot_x;
    float               pivot_y;

    sht = &gfx->sheet;
    if (sht->pixels == NULL || idx < 0 || idx >= sht->count) {
        return;
    }

    tile_w = sht->tile_w;
    tile_h = sht->tile_h;
    cos_a  = cosf(angle);
    sin_a  = sinf(angle);

    pivot_x = (cx == DTR_GFX_PIVOT_CENTRE) ? (float)tile_w * 0.5f : (float)cx;
    pivot_y = (cy == DTR_GFX_PIVOT_CENTRE) ? (float)tile_h * 0.5f : (float)cy;

    // Rotation is orthonormal: forward = (cos, sin), inverse = (cos, sin)
    prv_spr_xform(gfx,
                  (idx % sht->cols) * tile_w,
                  (idx / sht->cols) * tile_h,
                  tile_w,
                  tile_h,
                  x,
                  y,
                  cos_a,
                  sin_a,
                  cos_a,
                  sin_a,
                  pivot_x,
                  pivot_y);
}

void dtr_gfx_spr_affine(dtr_graphics_t *gfx,
                        int32_t         idx,
                        int32_t         x,
                        int32_t         y,
                        float           origin_x,
                        float           origin_y,
                        float           rot_x,
                        float           rot_y)
{
    dtr_sprite_sheet_t *sht;
    int32_t             tile_w;
    int32_t             tile_h;
    float               det;
    float               inv_det;

    sht = &gfx->sheet;
    if (sht->pixels == NULL || idx < 0 || idx >= sht->count) {
        return;
    }

    det = rot_x * rot_x + rot_y * rot_y;
    if (det < 0.001f) {
        return;
    }

    tile_w  = sht->tile_w;
    tile_h  = sht->tile_h;
    inv_det = 1.0f / det;

    // Affine: forward = (rot_x, rot_y), inverse = (rot_x/det, rot_y/det)
    prv_spr_xform(gfx,
                  (idx % sht->cols) * tile_w,
                  (idx / sht->cols) * tile_h,
                  tile_w,
                  tile_h,
                  x,
                  y,
                  rot_x,
                  rot_y,
                  rot_x * inv_det,
                  rot_y * inv_det,
                  origin_x,
                  origin_y);
}

// ------------------------------------------------------------------
// Batch tilemap draw
// ------------------------------------------------------------------

void dtr_gfx_map_draw(dtr_graphics_t *gfx,
                      const int32_t  *tiles,
                      int32_t         map_w,
                      int32_t         map_h,
                      int32_t         src_x,
                      int32_t         src_y,
                      int32_t         num_w,
                      int32_t         num_h,
                      int32_t         dst_x,
                      int32_t         dst_y,
                      int32_t         tile_pw,
                      int32_t         tile_ph)
{
    dtr_sprite_sheet_t *sht;
    int32_t             sht_tw;
    int32_t             sht_th;
    int32_t             sht_w;
    int32_t             sht_cols;
    int32_t             sht_count;
    int32_t             ty_start;
    int32_t             ty_end;
    int32_t             tx_start;
    int32_t             tx_end;
    int32_t             clip_l;
    int32_t             clip_t;
    int32_t             clip_r;
    int32_t             clip_b;
    int32_t             fb_w;
    uint16_t            pat;
    const bool         *transp;
    const uint8_t      *dpal;
    const uint8_t      *sheet;
    prv_blit_kind_t     kind;
    dtr_tile_cache_t   *cache;
    bool                use_cache;

    sht = &gfx->sheet;
    if (sht->pixels == NULL || tiles == NULL || num_w <= 0 || num_h <= 0) {
        return;
    }

    /*
     * With no fill pattern a tile row is a copy: from the sheet in the default
     * palette state, else from a copy of the tile remapped once for this call
     * (kept from the second time a tile comes up).
     */
    kind  = prv_blit_kind(gfx);
    cache = &gfx->tile_cache;
    use_cache =
        gfx->fill_pattern == 0 && kind == PRV_BLIT_GENERAL && prv_tile_cache_begin(cache, sht);

    sht_tw    = sht->tile_w;
    sht_th    = sht->tile_h;
    sht_w     = sht->width;
    sht_cols  = sht->cols;
    sht_count = sht->count;
    prv_get_clip_bounds(gfx, &clip_l, &clip_t, &clip_r, &clip_b);
    fb_w   = gfx->width;
    pat    = gfx->fill_pattern;
    transp = gfx->transparent;
    dpal   = gfx->draw_pal;
    sheet  = sht->pixels;

    // Only the cells that exist in the map: num_w/num_h may be huge
    ty_start = (int32_t)prv_clamp64(-(int64_t)src_y, 0, num_h);
    ty_end   = (int32_t)prv_clamp64((int64_t)map_h - src_y, ty_start, num_h);
    tx_start = (int32_t)prv_clamp64(-(int64_t)src_x, 0, num_w);
    tx_end   = (int32_t)prv_clamp64((int64_t)map_w - src_x, tx_start, num_w);

    /*
     * Narrow the columns to the ones that can reach the clip rectangle. The
     * bounds are widened by two cells, so rounding never drops a visible one;
     * the per-tile test below stays the exact check.
     */
    if (tile_pw > 0) {
        int64_t base;
        int64_t first;
        int64_t last;

        base     = (int64_t)dst_x - (int64_t)gfx->camera_x;
        first    = ((int64_t)clip_l - sht_tw + 1 - base) / tile_pw - 2;
        last     = ((int64_t)clip_r - base) / tile_pw + 2;
        tx_start = (int32_t)prv_clamp64(first, tx_start, tx_end);
        tx_end   = (int32_t)prv_clamp64(last + 1, tx_start, tx_end);
    }

    for (int32_t ty = ty_start; ty < ty_end; ++ty) {
        int32_t my;
        int32_t tile_dy;
        int32_t tile_dy1;

        my = src_y + ty;
        if (my < 0 || my >= map_h) {
            continue;
        }

        tile_dy  = prv_screen_y(gfx, (int64_t)dst_y + (int64_t)ty * tile_ph);
        tile_dy1 = tile_dy + sht_th - 1;

        // Skip entire row if off-screen
        if (tile_dy1 < clip_t || tile_dy > clip_b) {
            continue;
        }

        for (int32_t tx = tx_start; tx < tx_end; ++tx) {
            int32_t mx;
            int32_t tile;
            int32_t idx;
            int32_t sx0;
            int32_t sy0;
            int32_t tile_dx;
            int32_t tile_dx1;
            int32_t vis_x0;
            int32_t vis_y0;
            int32_t vis_x1;
            int32_t vis_y1;

            mx = src_x + tx;
            if (mx < 0 || mx >= map_w) {
                continue;
            }

            tile = tiles[my * map_w + mx];
            if (tile <= 0) {
                continue;
            }

            idx = tile - 1;
            if (idx >= sht_count) {
                continue;
            }

            // Dest rect for this tile
            tile_dx  = prv_screen_x(gfx, (int64_t)dst_x + (int64_t)tx * tile_pw);
            tile_dx1 = tile_dx + sht_tw - 1;

            // Skip tile if off-screen horizontally
            if (tile_dx1 < clip_l || tile_dx > clip_r) {
                continue;
            }

            // Source position in sprite sheet
            sx0 = (idx % sht_cols) * sht_tw;
            sy0 = (idx / sht_cols) * sht_th;

            // Visible region
            vis_x0 = (tile_dx > clip_l) ? tile_dx : clip_l;
            vis_y0 = (tile_dy > clip_t) ? tile_dy : clip_t;
            vis_x1 = (tile_dx1 < clip_r) ? tile_dx1 : clip_r;
            vis_y1 = (tile_dy1 < clip_b) ? tile_dy1 : clip_b;

            if (pat == 0 && kind != PRV_BLIT_GENERAL) {
                int32_t span = vis_x1 - vis_x0 + 1;

                for (int32_t scr_y = vis_y0; scr_y <= vis_y1; ++scr_y) {
                    const uint8_t *src_px;
                    uint8_t       *dst_px;

                    src_px = &sheet[(ptrdiff_t)(sy0 + scr_y - tile_dy) * sht_w + sx0 +
                                    (vis_x0 - tile_dx)];
                    dst_px = &gfx->framebuffer[(ptrdiff_t)scr_y * fb_w + vis_x0];
                    if (kind == PRV_BLIT_OPAQUE) {
                        prv_copy_fwd(dst_px, src_px, span);
                    } else {
                        prv_blit_key0(dst_px, src_px, span);
                    }
                }
                continue;
            }

            if (use_cache) {
                int32_t slot;

                slot = prv_tile_cache_get_seen(cache, sht, dpal, transp, idx);
                if (slot >= 0) {
                    const uint8_t *tile_px;
                    const uint8_t *tile_mask;
                    int32_t        span;

                    tile_px   = cache->pixels + (ptrdiff_t)slot * cache->area;
                    tile_mask = cache->masks + (ptrdiff_t)slot * cache->area;
                    span      = vis_x1 - vis_x0 + 1;
                    for (int32_t scr_y = vis_y0; scr_y <= vis_y1; ++scr_y) {
                        ptrdiff_t src_off;

                        src_off = (ptrdiff_t)(scr_y - tile_dy) * sht_tw + (vis_x0 - tile_dx);
                        prv_blit_masked(&gfx->framebuffer[(ptrdiff_t)scr_y * fb_w + vis_x0],
                                        tile_px + src_off,
                                        tile_mask + src_off,
                                        span);
                    }
                    continue;
                }
            }

            for (int32_t scr_y = vis_y0; scr_y <= vis_y1; ++scr_y) {
                int32_t  src_row;
                int32_t  row_off;
                uint8_t *dst_row;
                uint16_t row_pat;
#if DTR_HAS_SIMD
                const uint8_t *src_ptr;
                int32_t        span;
#endif

                src_row = scr_y - tile_dy;
                row_off = (sy0 + src_row) * sht_w + sx0;
                dst_row = &gfx->framebuffer[(ptrdiff_t)scr_y * fb_w];
                row_pat = prv_row_pattern(pat, scr_y);

#if DTR_HAS_SIMD
                if (pat == 0) {
                    int32_t start_col;
                    int32_t scr_x;

                    start_col = vis_x0 - tile_dx;
                    src_ptr   = &sheet[row_off + start_col];
                    scr_x     = vis_x0;
                    span      = vis_x1 - vis_x0 + 1;

                    prv_blit_span(dst_row, src_ptr, scr_x, span, transp, dpal);
                } else
#endif // DTR_HAS_SIMD
                {
                    for (int32_t scr_x = vis_x0; scr_x <= vis_x1; ++scr_x) {
                        int32_t src_col;
                        uint8_t col;

                        src_col = scr_x - tile_dx;
                        col     = sheet[row_off + src_col];
                        if (transp[col]) {
                            continue;
                        }
                        if (pat != 0 && !(row_pat & (1 << (scr_x & 3)))) {
                            continue;
                        }
                        dst_row[scr_x] = dpal[col];
                    }
                }
            }
        }
    }
}

void dtr_gfx_map_draw_small(dtr_graphics_t *gfx,
                            const int32_t  *tiles,
                            int32_t         map_w,
                            int32_t         map_h,
                            int32_t         src_x,
                            int32_t         src_y,
                            int32_t         num_w,
                            int32_t         num_h,
                            int32_t         dst_x,
                            int32_t         dst_y,
                            int32_t         cell_w,
                            int32_t         cell_h)
{
    const dtr_sprite_sheet_t *sht;
    int32_t                   ty_start;
    int32_t                   ty_end;
    int32_t                   tx_start;
    int32_t                   tx_end;
    int32_t                   clip_l;
    int32_t                   clip_t;
    int32_t                   clip_r;
    int32_t                   clip_b;
    int64_t                   step_x;
    int64_t                   step_y;
    int64_t                   base_x;
    int64_t                   base_y;
    uint16_t                  pat;
    const bool               *transp;
    const uint8_t            *dpal;

    sht = &gfx->sheet;
    if (sht->pixels == NULL || tiles == NULL || num_w <= 0 || num_h <= 0 || cell_w < 1 ||
        cell_h < 1 || cell_w > sht->tile_w || cell_h > sht->tile_h) {
        return;
    }

    prv_get_clip_bounds(gfx, &clip_l, &clip_t, &clip_r, &clip_b);
    // The steps through a tile, in 16.16 as dtr_gfx_sspr takes them
    step_x = ((int64_t)sht->tile_w << 16) / cell_w;
    step_y = ((int64_t)sht->tile_h << 16) / cell_h;
    pat    = gfx->fill_pattern;
    transp = gfx->transparent;
    dpal   = gfx->draw_pal;
    base_x = (int64_t)dst_x - (int64_t)gfx->camera_x;
    base_y = (int64_t)dst_y - (int64_t)gfx->camera_y;

    /*
     * Only the cells that exist in the map, and of those the ones that can
     * reach the clip rectangle. The bounds are widened by a cell, as division
     * rounds toward zero; the test of each pixel is the exact one.
     */
    ty_start = (int32_t)prv_clamp64(-(int64_t)src_y, 0, num_h);
    ty_end   = (int32_t)prv_clamp64((int64_t)map_h - src_y, ty_start, num_h);
    tx_start = (int32_t)prv_clamp64(-(int64_t)src_x, 0, num_w);
    tx_end   = (int32_t)prv_clamp64((int64_t)map_w - src_x, tx_start, num_w);
    ty_start = (int32_t)prv_clamp64((clip_t - base_y) / cell_h - 1, ty_start, ty_end);
    ty_end   = (int32_t)prv_clamp64((clip_b - base_y) / cell_h + 2, ty_start, ty_end);
    tx_start = (int32_t)prv_clamp64((clip_l - base_x) / cell_w - 1, tx_start, tx_end);
    tx_end   = (int32_t)prv_clamp64((clip_r - base_x) / cell_w + 2, tx_start, tx_end);

    for (int32_t ty = ty_start; ty < ty_end; ++ty) {
        const int32_t *row_tiles;
        int64_t        top;

        row_tiles = &tiles[(ptrdiff_t)(src_y + ty) * map_w];
        top       = base_y + (int64_t)ty * cell_h;
        for (int32_t sub_y = 0; sub_y < cell_h; ++sub_y) {
            int64_t  scr_y;
            int32_t  from_y;
            uint8_t *dst_row;
            uint16_t row_pat;

            scr_y = top + sub_y;
            if (scr_y < clip_t || scr_y > clip_b) {
                continue;
            }
            from_y  = (int32_t)((sub_y * step_y) >> 16);
            dst_row = &gfx->framebuffer[(ptrdiff_t)scr_y * gfx->width];
            row_pat = prv_row_pattern(pat, (int32_t)scr_y);
            for (int32_t tx = tx_start; tx < tx_end; ++tx) {
                const uint8_t *src_row;
                int32_t        idx;
                int64_t        left;

                idx = row_tiles[src_x + tx];
                if (idx <= 0 || idx > sht->count) {
                    continue;
                }
                --idx;
                src_row = &sht->pixels[(ptrdiff_t)((idx / sht->cols) * sht->tile_h + from_y) *
                                           sht->width +
                                       (ptrdiff_t)(idx % sht->cols) * sht->tile_w];
                left    = base_x + (int64_t)tx * cell_w;
                for (int32_t sub_x = 0; sub_x < cell_w; ++sub_x) {
                    int64_t scr_x;
                    uint8_t col;

                    scr_x = left + sub_x;
                    if (scr_x < clip_l || scr_x > clip_r) {
                        continue;
                    }
                    col = src_row[(sub_x * step_x) >> 16];
                    if (!transp[col] && (pat == 0 || (row_pat & (1 << (int32_t)(scr_x & 3))))) {
                        dst_row[scr_x] = dpal[col];
                    }
                }
            }
        }
    }
}

// ------------------------------------------------------------------
// Draw list (sprite batch)
// ------------------------------------------------------------------

void dtr_gfx_dl_begin(dtr_graphics_t *gfx)
{
    gfx->draw_list.count   = 0;
    gfx->draw_list.dropped = 0;
    gfx->draw_list.active  = true;
}

static int prv_draw_cmd_cmp(const void *a, const void *b)
{
    const dtr_draw_cmd_t *ca;
    const dtr_draw_cmd_t *cb;

    ca = (const dtr_draw_cmd_t *)a;
    cb = (const dtr_draw_cmd_t *)b;
    if (ca->layer != cb->layer) {
        return (ca->layer < cb->layer) ? -1 : 1;
    }
    return (ca->order < cb->order) ? -1 : 1;
}

void dtr_gfx_dl_spr(dtr_graphics_t *gfx,
                    int32_t         layer,
                    int32_t         idx,
                    int32_t         x,
                    int32_t         y,
                    int32_t         w,
                    int32_t         h,
                    bool            flip_x,
                    bool            flip_y)
{
    dtr_draw_cmd_t *cmd;

    if (gfx->draw_list.count >= CONSOLE_MAX_DRAW_CMDS) {
        // Counted, for gfx.dlEnd to warn of: the list is full until it ends
        ++gfx->draw_list.dropped;
        return;
    }
    cmd            = &gfx->draw_list.cmds[gfx->draw_list.count];
    cmd->type      = DTR_DRAW_SPR;
    cmd->layer     = layer;
    cmd->order     = gfx->draw_list.count;
    cmd->u.spr.idx = idx;
    cmd->u.spr.x   = x;
    cmd->u.spr.y   = y;
    cmd->u.spr.w   = w;
    cmd->u.spr.h   = h;
    cmd->u.spr.fx  = flip_x;
    cmd->u.spr.fy  = flip_y;
    ++gfx->draw_list.count;
}

void dtr_gfx_dl_sspr(dtr_graphics_t *gfx,
                     int32_t         layer,
                     int32_t         sx,
                     int32_t         sy,
                     int32_t         sw,
                     int32_t         sh,
                     int32_t         dx,
                     int32_t         dy,
                     int32_t         dw,
                     int32_t         dh,
                     bool            flip_x,
                     bool            flip_y)
{
    dtr_draw_cmd_t *cmd;

    if (gfx->draw_list.count >= CONSOLE_MAX_DRAW_CMDS) {
        // Counted, for gfx.dlEnd to warn of: the list is full until it ends
        ++gfx->draw_list.dropped;
        return;
    }
    cmd            = &gfx->draw_list.cmds[gfx->draw_list.count];
    cmd->type      = DTR_DRAW_SSPR;
    cmd->layer     = layer;
    cmd->order     = gfx->draw_list.count;
    cmd->u.sspr.sx = sx;
    cmd->u.sspr.sy = sy;
    cmd->u.sspr.sw = sw;
    cmd->u.sspr.sh = sh;
    cmd->u.sspr.dx = dx;
    cmd->u.sspr.dy = dy;
    cmd->u.sspr.dw = dw;
    cmd->u.sspr.dh = dh;
    cmd->u.sspr.fx = flip_x;
    cmd->u.sspr.fy = flip_y;
    ++gfx->draw_list.count;
}

void dtr_gfx_dl_nine_slice(dtr_graphics_t *gfx,
                           int32_t         layer,
                           int32_t         sx,
                           int32_t         sy,
                           int32_t         sw,
                           int32_t         sh,
                           int32_t         dx,
                           int32_t         dy,
                           int32_t         dw,
                           int32_t         dh,
                           int32_t         border)
{
    dtr_draw_cmd_t *cmd;

    if (gfx->draw_list.count >= CONSOLE_MAX_DRAW_CMDS) {
        // Counted, for gfx.dlEnd to warn of: the list is full until it ends
        ++gfx->draw_list.dropped;
        return;
    }
    cmd                      = &gfx->draw_list.cmds[gfx->draw_list.count];
    cmd->type                = DTR_DRAW_NINE_SLICE;
    cmd->layer               = layer;
    cmd->order               = gfx->draw_list.count;
    cmd->u.nine_slice.sx     = sx;
    cmd->u.nine_slice.sy     = sy;
    cmd->u.nine_slice.sw     = sw;
    cmd->u.nine_slice.sh     = sh;
    cmd->u.nine_slice.dx     = dx;
    cmd->u.nine_slice.dy     = dy;
    cmd->u.nine_slice.dw     = dw;
    cmd->u.nine_slice.dh     = dh;
    cmd->u.nine_slice.border = border;
    ++gfx->draw_list.count;
}

void dtr_gfx_dl_spr_rot(dtr_graphics_t *gfx,
                        int32_t         layer,
                        int32_t         idx,
                        int32_t         x,
                        int32_t         y,
                        float           angle,
                        int32_t         cx,
                        int32_t         cy)
{
    dtr_draw_cmd_t *cmd;

    if (gfx->draw_list.count >= CONSOLE_MAX_DRAW_CMDS) {
        // Counted, for gfx.dlEnd to warn of: the list is full until it ends
        ++gfx->draw_list.dropped;
        return;
    }
    cmd                  = &gfx->draw_list.cmds[gfx->draw_list.count];
    cmd->type            = DTR_DRAW_SPR_ROT;
    cmd->layer           = layer;
    cmd->order           = gfx->draw_list.count;
    cmd->u.spr_rot.idx   = idx;
    cmd->u.spr_rot.x     = x;
    cmd->u.spr_rot.y     = y;
    cmd->u.spr_rot.angle = angle;
    cmd->u.spr_rot.cx    = cx;
    cmd->u.spr_rot.cy    = cy;
    ++gfx->draw_list.count;
}

void dtr_gfx_dl_spr_affine(dtr_graphics_t *gfx,
                           int32_t         layer,
                           int32_t         idx,
                           int32_t         x,
                           int32_t         y,
                           float           origin_x,
                           float           origin_y,
                           float           rot_x,
                           float           rot_y)
{
    dtr_draw_cmd_t *cmd;

    if (gfx->draw_list.count >= CONSOLE_MAX_DRAW_CMDS) {
        // Counted, for gfx.dlEnd to warn of: the list is full until it ends
        ++gfx->draw_list.dropped;
        return;
    }
    cmd                   = &gfx->draw_list.cmds[gfx->draw_list.count];
    cmd->type             = DTR_DRAW_SPR_AFFINE;
    cmd->layer            = layer;
    cmd->order            = gfx->draw_list.count;
    cmd->u.spr_affine.idx = idx;
    cmd->u.spr_affine.x   = x;
    cmd->u.spr_affine.y   = y;
    cmd->u.spr_affine.ox  = origin_x;
    cmd->u.spr_affine.oy  = origin_y;
    cmd->u.spr_affine.rx  = rot_x;
    cmd->u.spr_affine.ry  = rot_y;
    ++gfx->draw_list.count;
}

int32_t dtr_gfx_dl_end(dtr_graphics_t *gfx)
{
    int32_t cnt;
    int32_t dropped;

    // Counted again from here, as dlSpr and the rest don't need a dlBegin
    dropped                = gfx->draw_list.dropped;
    gfx->draw_list.dropped = 0;
    gfx->draw_list.active  = false;
    cnt                    = gfx->draw_list.count;
    if (cnt == 0) {
        return dropped;
    }

    /*
     * Stable counting sort by layer.
     * Items with the same layer keep their insertion order because the
     * counting sort scans forward.
     */
    {
        int32_t         min_l;
        int32_t         max_l;
        int64_t         span;
        dtr_draw_cmd_t *cmds;

        cmds  = gfx->draw_list.cmds;
        min_l = cmds[0].layer;
        max_l = cmds[0].layer;

        for (int32_t i = 1; i < cnt; ++i) {
            if (cmds[i].layer < min_l) {
                min_l = cmds[i].layer;
            }
            if (cmds[i].layer > max_l) {
                max_l = cmds[i].layer;
            }
        }

        // Layers are arbitrary int32 values from JS; widen to avoid overflow
        span = (int64_t)max_l - (int64_t)min_l + 1;

        if (span == 1) {
            // All on same layer — already in insertion order, no sort needed
        } else if (span <= 512) {
            // Small range: counting sort into a static scratch buffer
            int32_t               range = (int32_t)span;
            int32_t               counts[512];
            static dtr_draw_cmd_t scratch[CONSOLE_MAX_DRAW_CMDS];

            memset(counts, 0, (size_t)range * sizeof(int32_t));

            // Count
            for (int32_t i = 0; i < cnt; ++i) {
                ++counts[cmds[i].layer - min_l];
            }

            // Prefix sum
            for (int32_t i = 1; i < range; ++i) {
                counts[i] += counts[i - 1];
            }

            // Place in reverse to maintain stability
            for (int32_t i = cnt - 1; i >= 0; --i) {
                int32_t bucket;

                bucket                    = cmds[i].layer - min_l;
                scratch[--counts[bucket]] = cmds[i];
            }

            memcpy(cmds, scratch, (size_t)cnt * sizeof(dtr_draw_cmd_t));
        } else {
            // Wide range: fallback to qsort
            qsort(cmds, (size_t)cnt, sizeof(dtr_draw_cmd_t), prv_draw_cmd_cmp);
        }
    }

    // Flush all commands
    for (int32_t i = 0; i < gfx->draw_list.count; ++i) {
        dtr_draw_cmd_t *cmd;

        cmd = &gfx->draw_list.cmds[i];
        switch (cmd->type) {
            case DTR_DRAW_SPR:
                dtr_gfx_spr(gfx,
                            cmd->u.spr.idx,
                            cmd->u.spr.x,
                            cmd->u.spr.y,
                            cmd->u.spr.w,
                            cmd->u.spr.h,
                            cmd->u.spr.fx,
                            cmd->u.spr.fy);
                break;
            case DTR_DRAW_SSPR:
                dtr_gfx_sspr(gfx,
                             cmd->u.sspr.sx,
                             cmd->u.sspr.sy,
                             cmd->u.sspr.sw,
                             cmd->u.sspr.sh,
                             cmd->u.sspr.dx,
                             cmd->u.sspr.dy,
                             cmd->u.sspr.dw,
                             cmd->u.sspr.dh,
                             cmd->u.sspr.fx,
                             cmd->u.sspr.fy);
                break;
            case DTR_DRAW_NINE_SLICE:
                dtr_gfx_nine_slice(gfx,
                                   cmd->u.nine_slice.sx,
                                   cmd->u.nine_slice.sy,
                                   cmd->u.nine_slice.sw,
                                   cmd->u.nine_slice.sh,
                                   cmd->u.nine_slice.dx,
                                   cmd->u.nine_slice.dy,
                                   cmd->u.nine_slice.dw,
                                   cmd->u.nine_slice.dh,
                                   cmd->u.nine_slice.border);
                break;
            case DTR_DRAW_SPR_ROT:
                dtr_gfx_spr_rot(gfx,
                                cmd->u.spr_rot.idx,
                                cmd->u.spr_rot.x,
                                cmd->u.spr_rot.y,
                                cmd->u.spr_rot.angle,
                                cmd->u.spr_rot.cx,
                                cmd->u.spr_rot.cy);
                break;
            case DTR_DRAW_SPR_AFFINE:
                dtr_gfx_spr_affine(gfx,
                                   cmd->u.spr_affine.idx,
                                   cmd->u.spr_affine.x,
                                   cmd->u.spr_affine.y,
                                   cmd->u.spr_affine.ox,
                                   cmd->u.spr_affine.oy,
                                   cmd->u.spr_affine.rx,
                                   cmd->u.spr_affine.ry);
                break;
        }
    }

    gfx->draw_list.count = 0;
    return dropped;
}

// ------------------------------------------------------------------
// Flip — palette framebuffer → RGBA
// ------------------------------------------------------------------

/** One colour from 0xRRGGBBAA to 0xAARRGGBB, the order the host's texture takes */
static inline uint32_t prv_rgba_to_argb(uint32_t px)
{
    return (px >> 8) | (px << 24);
}

/** Draw one overlay pixel over dst by mask; ovl is 0 where nothing is drawn */
static inline void
prv_overlay_pixel(const uint8_t *src, uint32_t *dst, const uint32_t *ovl, size_t idx)
{
    uint32_t col  = ovl[src[idx]];
    uint32_t mask = (uint32_t)0 - (uint32_t)(col != 0);

    dst[idx] = (dst[idx] & ~mask) | (col & mask);
}

/*
 * Draw the overlay's set pixels over dst, eight at a time, skipping empty
 * runs. ovl holds the overlay colours in dst's byte order; every one is
 * opaque, so zero is the only "none".
 */
static void prv_overlay_draw(const dtr_graphics_t *overlay, uint32_t *dst, const uint32_t *ovl)
{
    const uint8_t *src;
    size_t         total;
    size_t         idx;

    src   = overlay->framebuffer;
    total = (size_t)overlay->width * (size_t)overlay->height;
    idx   = 0;
    for (; idx + sizeof(uint64_t) <= total; idx += sizeof(uint64_t)) {
        uint64_t word;

        memcpy(&word, src + idx, sizeof(word));
        if (word != 0) {
            for (size_t pos = idx; pos < idx + sizeof(uint64_t); ++pos) {
                prv_overlay_pixel(src, dst, ovl, pos);
            }
        }
    }
    for (; idx < total; ++idx) {
        prv_overlay_pixel(src, dst, ovl, idx);
    }
}

/** The byte of \p word that came from memory offset \p pos (0..7) */
static inline uint8_t prv_word_byte(uint64_t word, int32_t pos)
{
    uint8_t bytes[sizeof(word)];

    memcpy(bytes, &word, sizeof(word));
    return bytes[pos];
}

/** Palette indices to colours: \p lut holds the colour of each index */
static void prv_flip_plain(const uint8_t *src, uint32_t *dst, const uint32_t *lut, int32_t total)
{
    int32_t idx;

    // Eight indices per load: the lookups no longer wait on a byte load each
    for (idx = 0; idx + 8 <= total; idx += 8) {
        uint64_t word;

        memcpy(&word, src + idx, sizeof(word));
        for (int32_t pos = 0; pos < 8; ++pos) {
            dst[idx + pos] = lut[prv_word_byte(word, pos)];
        }
    }
    for (; idx < total; ++idx) {
        dst[idx] = lut[src[idx]];
    }
}

/**
 * \brief           prv_flip_plain with the interface layer over it: a layer pixel
 *                  that is not 0 shows its colour from \p ovl (opaque, so never 0)
 */
static void prv_flip_layered(const uint8_t  *src,
                             const uint8_t  *layer,
                             uint32_t       *dst,
                             const uint32_t *lut,
                             const uint32_t *ovl,
                             int32_t         total)
{
    int32_t idx;

    for (idx = 0; idx + 8 <= total; idx += 8) {
        uint64_t word;
        uint64_t over;

        memcpy(&word, src + idx, sizeof(word));
        memcpy(&over, layer + idx, sizeof(over));
        if (over == 0) {
            for (int32_t pos = 0; pos < 8; ++pos) {
                dst[idx + pos] = lut[prv_word_byte(word, pos)];
            }
        } else {
            for (int32_t pos = 0; pos < 8; ++pos) {
                uint32_t col = ovl[prv_word_byte(over, pos)];

                dst[idx + pos] = (col != 0) ? col : lut[prv_word_byte(word, pos)];
            }
        }
    }
    for (; idx < total; ++idx) {
        uint32_t col = ovl[layer[idx]];

        dst[idx] = (col != 0) ? col : lut[src[idx]];
    }
}

/** The overlay's colours in the flip's byte order; a number that has none stays 0 */
static void prv_overlay_lut(const dtr_graphics_t *overlay, uint32_t *ovl, bool argb)
{
    for (int32_t idx = 1; idx < overlay->palette_count; ++idx) {
        ovl[idx] = argb ? prv_rgba_to_argb(overlay->colors[idx]) : overlay->colors[idx];
    }
}

/**
 * \brief           The palette flip, into either byte order
 * \param[in]       argb  true for 0xAARRGGBB, false for 0xRRGGBBAA
 */
static void prv_flip(dtr_graphics_t *gfx, uint32_t *dst, bool argb)
{
    int32_t        total;
    int32_t        idx;
    const uint8_t *src;
    uint32_t       lut[CONSOLE_PALETTE_SIZE];

    for (idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        uint32_t col = gfx->colors[gfx->screen_pal[idx]];

        lut[idx] = argb ? prv_rgba_to_argb(col) : col;
    }

    total = gfx->width * gfx->height;
    src   = gfx->framebuffer;

    // The interface layer goes over the frame in the same pass
    if (gfx->overlay_used && gfx->overlay != NULL && gfx->overlay->width == gfx->width &&
        gfx->overlay->height == gfx->height) {
        uint32_t ovl[CONSOLE_PALETTE_SIZE] = {0};

        prv_overlay_lut(gfx->overlay, ovl, argb);
        prv_flip_layered(src, gfx->overlay->framebuffer, dst, lut, ovl, total);
        return;
    }

    prv_flip_plain(src, dst, lut, total);
    if (gfx->overlay_used) {
        uint32_t ovl[CONSOLE_PALETTE_SIZE] = {0};

        prv_overlay_lut(gfx->overlay, ovl, argb);
        prv_overlay_draw(gfx->overlay, dst, ovl);
    }
}

void dtr_gfx_flip_to(dtr_graphics_t *gfx, uint32_t *dst)
{
    prv_flip(gfx, dst, false);
}

void dtr_gfx_flip_argb_to(dtr_graphics_t *gfx, uint32_t *dst)
{
    prv_flip(gfx, dst, true);
}

void dtr_gfx_flip(dtr_graphics_t *gfx)
{
    dtr_gfx_flip_to(gfx, gfx->pixels);
}

dtr_graphics_t *dtr_gfx_overlay(dtr_graphics_t *gfx)
{
    dtr_graphics_t *overlay;

    if (gfx == NULL) {
        return NULL;
    }
    overlay = gfx->overlay;
    if (overlay == NULL) {
        // No RGBA buffer: the overlay is only ever drawn over the frame's
        overlay = DTR_CALLOC(1, sizeof(dtr_graphics_t));
        if (overlay == NULL) {
            return NULL;
        }
        overlay->width       = gfx->width;
        overlay->height      = gfx->height;
        overlay->framebuffer = DTR_CALLOC((size_t)gfx->width * (size_t)gfx->height, 1);
        if (overlay->framebuffer == NULL) {
            DTR_FREE(overlay);
            return NULL;
        }
        for (int32_t idx = 0; idx < DTR_OVERLAY_COLOR_COUNT; ++idx) {
            overlay->colors[idx] = OVERLAY_COLORS[idx];
        }
        overlay->palette_count = DTR_OVERLAY_COLOR_COUNT;
        dtr_gfx_reset(overlay);
        overlay->color    = DTR_OVERLAY_WHITE;
        overlay->stand_in = gfx->stand_in;
        gfx->overlay      = overlay;
    }
    if (!gfx->overlay_used) {
        memset(overlay->framebuffer, 0, (size_t)overlay->width * (size_t)overlay->height);
        gfx->overlay_used = true;
    }
    return overlay;
}

bool dtr_gfx_overlay_colors(dtr_graphics_t *gfx, const uint32_t *rgb, int32_t count)
{
    dtr_graphics_t *overlay;

    if (count < 0 || count > DTR_OVERLAY_EXTRA_MAX || (rgb == NULL && count > 0)) {
        return false;
    }
    overlay = dtr_gfx_overlay(gfx);
    if (overlay == NULL) {
        return false;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        overlay->colors[DTR_OVERLAY_COLOR_COUNT + idx] = ((rgb[idx] & 0xFFFFFFu) << 8) | 0xFFu;
    }
    overlay->palette_count = DTR_OVERLAY_COLOR_COUNT + count;
    return true;
}

void dtr_gfx_overlay_clear(dtr_graphics_t *gfx)
{
    if (gfx != NULL) {
        gfx->overlay_used = false;
    }
}

void dtr_gfx_rgba_to_argb(uint32_t *pixels, size_t count)
{
    for (size_t idx = 0; idx < count; ++idx) {
        uint32_t px;

        px          = pixels[idx];
        pixels[idx] = (px >> 8) | (px << 24);
    }
}
