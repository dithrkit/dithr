/**
 * \file            graphics_internal.h
 * \brief           Helpers shared between graphics.c and the split graphics_*.c
 *                  translation units.  Not part of the public API.
 */

#ifndef DTR_GRAPHICS_INTERNAL_H
#define DTR_GRAPHICS_INTERNAL_H

#include "console_defs.h"
#include "graphics.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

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
