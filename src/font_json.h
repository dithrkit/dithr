/**
 * \file            font_json.h
 * \brief           A cart's fonts, in the format the editor saves
 *
 * A font file is an object: `name`, `height`, and `letters`, which has
 * `{ width, rows }` for each character, where `rows` is a hex number for each
 * row with the leftmost pixel in its first bit. `gap`, `baseline`, `width`
 * (every letter is as wide), `bold` (letters, as `letters`) and `italic`
 * (`{ right, left }`, the rows where the slant starts) are optional. Other keys
 * are ignored. Letters past ASCII are read too, up to CONSOLE_MAX_FONT_LETTERS.
 * docs/cart-format.md describes it in full.
 */

#ifndef DTR_FONT_JSON_H
#define DTR_FONT_JSON_H

#include "graphics.h"
#include "quickjs_compat.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           Parse a font file
 *
 * Letters that the file leaves out are filled in: a small one by its capital,
 * the space by an empty one, and any other by a box with an X in it. A letter past
 * ASCII with a mistake in it counts as left out.
 *
 * \param[in]       ctx: JS context used to parse the JSON
 * \param[in]       json: Document bytes (need not be NUL-terminated)
 * \param[in]       len: Length of \p json in bytes
 * \param[in]       what: The file's name, for the log
 * \param[out]      font: The font, for dtr_gfx_font_free; only meaningful when the call
 *                  succeeds. What it had before is not freed
 * \return          false, with the reason logged, when anything in it is malformed
 */
bool dtr_font_json_parse(JSContext       *ctx,
                         const char      *json,
                         size_t           len,
                         const char      *what,
                         dtr_cart_font_t *font);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_FONT_JSON_H
