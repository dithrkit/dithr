/**
 * \file            graphics_font.c
 * \brief           The cart's own fonts: keeping them, and drawing text in one
 */

#include "graphics.h"
#include "graphics_internal.h"

#if DEV_BUILD
#include "font_stand_in.h"
#endif

#include <string.h>

// ------------------------------------------------------------------
// The fonts
// ------------------------------------------------------------------

bool dtr_gfx_font_name_taken(const char *name)
{
    dtr_font_size_t   size;
    dtr_font_family_t family;

    return dtr_gfx_font_size_from_name(name, &size) || dtr_gfx_font_family_from_name(name, &family);
}

static const dtr_cart_font_t *
prv_find_font(const dtr_cart_font_t *fonts, int32_t count, const char *name)
{
    for (int32_t i = 0; i < count; ++i) {
        if (strcmp(fonts[i].name, name) == 0) {
            return &fonts[i];
        }
    }
    return NULL;
}

const dtr_cart_font_t *dtr_gfx_find_font(const dtr_graphics_t *gfx, const char *name)
{
    return name != NULL ? prv_find_font(gfx->fonts, gfx->font_count, name) : NULL;
}

void dtr_gfx_font_free(dtr_cart_font_t *font)
{
    if (font->wide != NULL && --font->wide->refs == 0) {
        DTR_FREE(font->wide);
    }
    font->wide = NULL;
}

void dtr_gfx_font_share(dtr_cart_font_t *dst, const dtr_cart_font_t *src)
{
    // First, in case both have the same letters
    if (src->wide != NULL) {
        ++src->wide->refs;
    }
    dtr_gfx_font_free(dst);
    *dst = *src;
}

void dtr_gfx_free_fonts(dtr_graphics_t *gfx)
{
    for (int32_t idx = 0; idx < gfx->font_count; ++idx) {
        dtr_gfx_font_free(&gfx->fonts[idx]);
    }
    DTR_FREE(gfx->fonts);
    gfx->fonts      = NULL;
    gfx->font_count = 0;
}

int32_t dtr_gfx_wide_letter(const dtr_wide_letters_t *wide, uint32_t code)
{
    int32_t low  = 0;
    int32_t high = wide->count - 1;

    while (low <= high) {
        int32_t mid = (low + high) / 2;

        if (wide->codes[mid] == code) {
            return mid;
        }
        if (wide->codes[mid] < code) {
            low = mid + 1;
        } else {
            high = mid - 1;
        }
    }
    return -1;
}

#if DEV_BUILD
/** Where a character is in a table's codes, which are in order, or -1 */
static int32_t prv_find_code(const uint16_t *codes, int32_t count, uint32_t code)
{
    int32_t low  = 0;
    int32_t high = count - 1;

    while (low <= high) {
        int32_t mid = (low + high) / 2;

        if (codes[mid] == code) {
            return mid;
        }
        if (codes[mid] < code) {
            low = mid + 1;
        } else {
            high = mid - 1;
        }
    }
    return -1;
}

bool dtr_gfx_stand_in(uint32_t code, dtr_stand_in_t *shape)
{
    int32_t idx = prv_find_code(DTR_STAND_IN_CODES, DTR_STAND_IN_COUNT, code);

    if (idx >= 0) {
        shape->rows   = DTR_STAND_IN_ROWS[idx];
        shape->width  = DTR_STAND_IN_W;
        shape->height = DTR_STAND_IN_H;
        shape->ascent = DTR_STAND_IN_ASCENT;
        return true;
    }
    idx = prv_find_code(DTR_STAND_IN_KANA_CODES, DTR_STAND_IN_KANA_COUNT, code);
    if (idx < 0) {
        return false;
    }
    shape->rows   = DTR_STAND_IN_KANA_ROWS[idx];
    shape->width  = DTR_STAND_IN_KANA_W;
    shape->height = DTR_STAND_IN_KANA_H;
    shape->ascent = DTR_STAND_IN_KANA_ASCENT;
    return true;
}
#endif

static bool prv_font_has_style(const dtr_cart_font_t *font, uint8_t style)
{
    return ((style & DTR_FONT_STYLE_BOLD) == 0 || font->has_bold) &&
           ((style & DTR_FONT_STYLE_ITALIC) == 0 || font->has_italic);
}

bool dtr_gfx_cart_font(dtr_graphics_t *gfx, const dtr_cart_font_t *font, uint8_t style)
{
    if (font == NULL || !prv_font_has_style(font, style)) {
        return false;
    }
    // Takes the place of any other font
    dtr_gfx_font_reset(gfx);
    gfx->cart_font  = font;
    gfx->font_style = style & (DTR_FONT_STYLE_BOLD | DTR_FONT_STYLE_ITALIC);
    return true;
}

/** Point a screen at the font that takes the place of the one it has set, or back to xs */
static void prv_keep_font(dtr_graphics_t *gfx, const dtr_cart_font_t *fonts, int32_t count)
{
    const dtr_cart_font_t *font;
    dtr_custom_font_t      custom;

    if (gfx == NULL || gfx->cart_font == NULL) {
        return;
    }
    font = prv_find_font(fonts, count, gfx->cart_font->name);
    if (font != NULL && prv_font_has_style(font, gfx->font_style)) {
        gfx->cart_font = font;
    } else {
        // A font on the sprite sheet that is used in place of it stays
        custom = gfx->custom_font;
        dtr_gfx_font_reset(gfx);
        gfx->custom_font = custom;
    }
}

bool dtr_gfx_set_fonts(dtr_graphics_t *gfx, const dtr_cart_font_t *fonts, int32_t count)
{
    dtr_cart_font_t *copy = NULL;

    if (fonts == NULL || count < 0) {
        count = 0;
    }
    if (count > 0) {
        copy = DTR_CALLOC((size_t)count, sizeof(*copy));
        if (copy == NULL) {
            return false;
        }
        for (int32_t idx = 0; idx < count; ++idx) {
            dtr_gfx_font_share(&copy[idx], &fonts[idx]);
        }
    }
    prv_keep_font(gfx, copy, count);
    prv_keep_font(gfx->overlay, copy, count);
    dtr_gfx_free_fonts(gfx);
    gfx->fonts      = copy;
    gfx->font_count = count;
    return true;
}

// ------------------------------------------------------------------
// Text
// ------------------------------------------------------------------

// The leftmost pixel of a letter's row
#define PRV_LEFT_BIT ((uint32_t)1 << 31)

static int32_t prv_clamp(int64_t val, int32_t lo, int32_t hi)
{
    if (val < lo) {
        return lo;
    }
    return val > hi ? hi : (int32_t)val;
}

/** How far right a row moves in italic, in font pixels */
static int32_t prv_slant(const dtr_cart_font_t *font, int32_t row)
{
    if (row < font->upright) {
        return 1;
    }
    return row >= font->back ? -1 : 0;
}

/** Draw a letter at scale 1 in a plain colour, when none of it can be outside the clip */
static void prv_draw_inside(const dtr_graphics_t  *gfx,
                            const dtr_cart_font_t *font,
                            const uint32_t        *glyph,
                            int32_t                scr_x,
                            int32_t                scr_y,
                            uint8_t                col,
                            bool                   italic)
{
    const int32_t height = font->height;
    const int32_t fb_w   = gfx->width;
    uint8_t      *line   = &gfx->framebuffer[((ptrdiff_t)scr_y * fb_w) + scr_x];

    for (int32_t row = 0; row < height; ++row) {
        uint8_t *dst = line + (italic ? prv_slant(font, row) : 0);

        for (uint32_t bits = glyph[row]; bits != 0; bits <<= 1) {
            if ((bits & PRV_LEFT_BIT) != 0) {
                *dst = col;
            }
            ++dst;
        }
        line += fb_w;
    }
}

/** Draw a letter at any scale, cut at the clip and through the fill pattern */
static void prv_draw_clipped(const dtr_graphics_t  *gfx,
                             const dtr_cart_font_t *font,
                             const uint32_t        *glyph,
                             int64_t                scr_x,
                             int64_t                scr_y,
                             uint8_t                col,
                             int32_t                scale,
                             bool                   italic)
{
    // One past the last pixel of the clip
    const int32_t  clip_r = gfx->clip_x + gfx->clip_w;
    const int32_t  clip_b = gfx->clip_y + gfx->clip_h;
    const uint32_t pat    = gfx->fill_pattern;

    for (int32_t row = 0; row < font->height; ++row) {
        int64_t first = scr_y + ((int64_t)row * scale);
        int32_t top   = prv_clamp(first, gfx->clip_y, clip_b);
        int32_t end   = prv_clamp(first + scale, gfx->clip_y, clip_b);
        int64_t row_x = scr_x + ((int64_t)(italic ? prv_slant(font, row) : 0) * scale);

        for (int32_t y = top; y < end; ++y) {
            uint8_t *dst_row = &gfx->framebuffer[(ptrdiff_t)y * gfx->width];
            uint32_t row_pat = (pat >> ((y & 3) * 4)) & 0xF;
            int64_t  px_x    = row_x;

            for (uint32_t bits = glyph[row]; bits != 0; bits <<= 1, px_x += scale) {
                int32_t right;

                if ((bits & PRV_LEFT_BIT) == 0) {
                    continue;
                }
                right = prv_clamp(px_x + scale, gfx->clip_x, clip_r);
                for (int32_t x = prv_clamp(px_x, gfx->clip_x, clip_r); x < right; ++x) {
                    if (pat == 0 || (row_pat & (1U << (x & 3))) != 0) {
                        dst_row[x] = col;
                    }
                }
            }
        }
    }
}

int32_t dtr_gfx_print_cart_font(dtr_graphics_t *gfx,
                                const char     *str,
                                int32_t         x,
                                int32_t         y,
                                uint8_t         col,
                                int32_t         scale)
{
    const dtr_cart_font_t *font   = gfx->cart_font;
    const int32_t          weight = (gfx->font_style & DTR_FONT_STYLE_BOLD) != 0 ? 1 : 0;
    const bool             italic = (gfx->font_style & DTR_FONT_STYLE_ITALIC) != 0;
    const bool             plain  = scale == 1 && gfx->fill_pattern == 0;
    const int32_t          clip_r = gfx->clip_x + gfx->clip_w;
    const int32_t          clip_b = gfx->clip_y + gfx->clip_h;
    const uint8_t          ink    = gfx->draw_pal[col];
    int64_t                pen_x  = x;
    int64_t                pen_y  = y;

    while (*str != '\0') {
        uint32_t        code = dtr_gfx_next_char(&str);
        const uint32_t *glyph;
        int32_t         idx;
        int32_t         step;

        if (code == '\n') {
            pen_x = x;
            pen_y += (int64_t)font->height * scale;
            continue;
        }
        idx = code >= 0x80 && font->wide != NULL ? dtr_gfx_wide_letter(font->wide, code) : -1;
        if (idx >= 0) {
            idx   = (idx * font->wide->weights) + weight;
            step  = font->wide->advance[idx] * scale;
            glyph = &font->wide->rows[(ptrdiff_t)idx * font->height];
        } else {
            idx   = dtr_gfx_letter(code, DTR_CART_FONT_COUNT);
            step  = font->advance[weight][idx] * scale;
            glyph = font->rows[weight][idx];
        }
        {
            int64_t scr_x = pen_x - gfx->camera_x;
            int64_t scr_y = pen_y - gfx->camera_y;

            // Slanted, a letter reaches a pixel past each of its sides
            if (plain && scr_x > gfx->clip_x && scr_x + step < clip_r && scr_y >= gfx->clip_y &&
                scr_y + font->height <= clip_b) {
                prv_draw_inside(gfx, font, glyph, (int32_t)scr_x, (int32_t)scr_y, ink, italic);
            } else if (scr_x - scale < clip_r && scr_x + step + scale > gfx->clip_x &&
                       scr_y < clip_b && scr_y + ((int64_t)font->height * scale) > gfx->clip_y) {
                prv_draw_clipped(gfx, font, glyph, scr_x, scr_y, ink, scale, italic);
            }
        }
        pen_x += step;
    }

    gfx->cursor_x = prv_clamp(pen_x, INT32_MIN, INT32_MAX);
    gfx->cursor_y = prv_clamp(pen_y, INT32_MIN, INT32_MAX);
    return prv_clamp(pen_x - x, 0, INT32_MAX);
}
