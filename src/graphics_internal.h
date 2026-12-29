/**
 * \file            graphics_internal.h
 * \brief           Helpers shared between graphics.c and the split graphics_*.c
 *                  translation units.  Not part of the public API.
 */

#ifndef DTR_GRAPHICS_INTERNAL_H
#define DTR_GRAPHICS_INTERNAL_H

#include "console_defs.h"
#include "graphics.h"
#include "utf8.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           What to add to a light in sixteenths of a level before its last four bits go
 *
 * With \p dither the pixels of each 4x4 block turn to the next level one after the other as the
 * light grows, and without it the nearer level is taken.
 */
static inline uint32_t dtr_light_order(bool dither, int32_t scr_x, int32_t scr_y)
{
    static const uint8_t PATTERN[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};

    return dither ? PATTERN[((scr_y & 3) << 2) | (scr_x & 3)] : 8u;
}

/**
 * \brief           Convert a hex ASCII character to its 0–15 nibble value.
 * \return          true on success, false if \p chr is not a hex digit.
 */
static inline bool dtr_gfx_hex_nibble(uint8_t chr, int *out)
{
    if (chr >= '0' && chr <= '9') {
        *out = chr - '0';
        return true;
    }
    if (chr >= 'a' && chr <= 'f') {
        *out = chr - 'a' + 10;
        return true;
    }
    if (chr >= 'A' && chr <= 'F') {
        *out = chr - 'A' + 10;
        return true;
    }
    return false;
}

/**
 * \brief           Read the character at the start of a text, and move past it
 * \param[in,out]   str: The text, not at its end
 * \return          Its code point, or DTR_UTF8_BAD
 */
static inline uint32_t dtr_gfx_next_char(const char **str)
{
    uint8_t  chr = (uint8_t)**str;
    uint32_t code;
    int32_t  len;

    if (chr < 0x80) {
        ++*str;
        return chr;
    }
    code = dtr_utf8_read(*str, &len);
    *str += len;
    return code;
}

/**
 * \brief           Which of a font's letters draws a character
 *
 * A control character is a space, and so is the no-break space.
 * \param[in]       code: What dtr_gfx_next_char gave
 * \param[in]       count: How many letters the font has, from the space on
 * \return          Its index, or \p count for the box that comes after them: the font does
 *                  not have the character
 */
static inline int32_t dtr_gfx_letter(uint32_t code, int32_t count)
{
    // Below a space this wraps around, to far past the last letter
    uint32_t idx = code - DTR_CART_FONT_FIRST;

    if (idx < (uint32_t)count) {
        return (int32_t)idx;
    }
    return code <= 0xA0 ? 0 : count;
}

/** Free the cart's fonts that a screen has: it has none then */
void dtr_gfx_free_fonts(dtr_graphics_t *gfx);

/** What a text of bytes in hex, two digits each, holds */
typedef struct dtr_gfx_hex_shape {
    size_t count; /**< Bytes in all */
    size_t cols;  /**< Bytes on each line; the last may have fewer */
    size_t rows;  /**< Lines */
} dtr_gfx_hex_shape_t;

/**
 * \brief           Check a text of bytes in hex, on one line or on lines of one length
 *
 * Whitespace after the last byte is allowed: text editors end a file with a newline.
 * \param[in]       hex: The text; need not be NUL-terminated
 * \param[in]       len: Its length
 * \param[out]      shape: What it holds
 * \return          false if it has any other character, an empty line, half a byte, a
 *                  line longer than the first or a shorter one before the last
 */
bool dtr_gfx_hex_measure(const char *hex, size_t len, dtr_gfx_hex_shape_t *shape);

/**
 * \brief           Read the bytes of a text that dtr_gfx_hex_measure has accepted
 * \param[in]       hex: The text
 * \param[out]      out: The bytes
 * \param[in]       count: How many, at most what the text holds
 */
void dtr_gfx_hex_decode(const char *hex, uint8_t *out, size_t count);

/**
 * \brief           dtr_gfx_print_scaled in the cart's font that is set
 *
 * In a file of its own (graphics_font.c): inlined beside it, the code that draws the
 * built-in fonts is compiled worse.
 * \param[in]       scale: 1 to DTR_GFX_MAX_TEXT_SCALE
 */
int32_t dtr_gfx_print_cart_font(dtr_graphics_t *gfx,
                                const char     *str,
                                int32_t         x,
                                int32_t         y,
                                uint8_t         col,
                                int32_t         scale);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_GRAPHICS_INTERNAL_H
