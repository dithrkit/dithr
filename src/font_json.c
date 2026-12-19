/**
 * \file            font_json.c
 * \brief           A cart's fonts, in the format the editor saves
 */

#include "font_json.h"

#include "json_read.h"

// Pixels after each letter, at most
#define PRV_MAX_GAP 16

/** Which characters a weight of the font has drawn */
typedef struct prv_drawn {
    bool has[DTR_CART_FONT_COUNT];
} prv_drawn_t;

// ------------------------------------------------------------------
// Letters
// ------------------------------------------------------------------

static int32_t prv_hex_value(char chr)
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

/**
 * \brief           Read a letter's rows: \p height hex numbers with spaces between
 *
 * Each has 2, 4, 6 or 8 digits, and its first bit is the leftmost pixel.
 * \param[out]      rows: The numbers, with the leftmost pixel in bit 31
 */
static bool prv_parse_rows(const char *text, int32_t height, uint32_t *rows)
{
    for (int32_t row = 0; row < height; ++row) {
        uint32_t bits;
        int32_t  digits;

        while (*text == ' ') {
            ++text;
        }
        bits   = 0;
        digits = 0;
        while (digits < 8 && prv_hex_value(*text) >= 0) {
            bits = (bits << 4) | (uint32_t)prv_hex_value(*text);
            ++digits;
            ++text;
        }
        if (digits == 0 || digits % 2 != 0 || (*text != ' ' && *text != '\0')) {
            return false;
        }
        rows[row] = bits << (32 - digits * 4);
    }
    while (*text == ' ') {
        ++text;
    }
    return *text == '\0';
}

/** The bits of a row that a letter of a width has */
static uint32_t prv_width_mask(int32_t width)
{
    return ~(uint32_t)0 << (32 - width);
}

/**
 * \brief           Read the letter of one character
 * \param[in]       mono: The width of every letter, or 0 when each has its own
 */
static bool prv_parse_letter(JSContext       *ctx,
                             JSValueConst     letter,
                             int32_t          mono,
                             int32_t          idx,
                             dtr_cart_font_t *font,
                             int32_t          weight)
{
    uint32_t   *rows = font->rows[weight][idx];
    JSValue     val;
    const char *text;
    int32_t     width;
    uint32_t    mask;
    bool        valid;

    if (!dtr_json_is_object(letter)) {
        return false;
    }
    width = mono;
    if (mono == 0 && (!dtr_json_opt_int(ctx, letter, "width", &width) || width < 1 ||
                      width > CONSOLE_MAX_FONT_SIZE)) {
        return false;
    }

    val   = dtr_json_get_own(ctx, letter, "rows");
    text  = JS_IsString(val) ? JS_ToCString(ctx, val) : NULL;
    valid = text != NULL && prv_parse_rows(text, font->height, rows);
    JS_FreeCString(ctx, text);
    JS_FreeValue(ctx, val);
    if (!valid) {
        return false;
    }

    mask = prv_width_mask(width);
    for (int32_t row = 0; row < font->height; ++row) {
        // A letter drawn at a width of its own may be wider than a mono font's: it is cut there
        if (mono == 0 && (rows[row] & ~mask) != 0) {
            return false;
        }
        rows[row] &= mask;
    }
    font->advance[weight][idx] = (uint8_t)(width + font->gap);
    return true;
}

/** Read `letters` or `bold`. Characters that the engine does not know are left alone */
static bool prv_parse_letters(JSContext       *ctx,
                              JSValueConst     letters,
                              const char      *what,
                              int32_t          mono,
                              dtr_cart_font_t *font,
                              int32_t          weight,
                              prv_drawn_t     *drawn)
{
    if (!dtr_json_is_object(letters)) {
        SDL_Log("%s: %s must be an object of letters", what, weight == 0 ? "letters" : "bold");
        return false;
    }
    for (int32_t idx = 0; idx < DTR_CART_FONT_COUNT; ++idx) {
        char    key[2] = {(char)(DTR_CART_FONT_FIRST + idx), '\0'};
        JSValue letter;
        bool    valid;

        letter = dtr_json_get_own(ctx, letters, key);
        if (JS_IsUndefined(letter)) {
            continue;
        }
        valid = prv_parse_letter(ctx, letter, mono, idx, font, weight);
        JS_FreeValue(ctx, letter);
        if (!valid) {
            SDL_Log("%s: the %s letter '%s' needs %s%d rows of hex, with no pixel past its width",
                    what,
                    weight == 0 ? "regular" : "bold",
                    key,
                    mono == 0 ? "a width from 1 to 32 and " : "",
                    (int)font->height);
            return false;
        }
        drawn->has[idx] = true;
    }
    return true;
}

// ------------------------------------------------------------------
// Letters that the file leaves out
// ------------------------------------------------------------------

static void prv_copy_letter(dtr_cart_font_t *font, int32_t weight, int32_t dst, int32_t src)
{
    SDL_memcpy(font->rows[weight][dst], font->rows[weight][src], sizeof(font->rows[weight][dst]));
    font->advance[weight][dst] = font->advance[weight][src];
}

/** A box with an X in it, from the top to the baseline: the letter is missing */
static void
prv_draw_missing(dtr_cart_font_t *font, int32_t weight, int32_t idx, int32_t width, int32_t base)
{
    uint32_t *rows = font->rows[weight][idx];
    uint32_t  left = (uint32_t)1 << 31;

    for (int32_t row = 0; row < base; ++row) {
        // Where the diagonal is in this row, to the nearest pixel
        int32_t at = base > 1 ? ((row * (width - 1) * 2) + base - 1) / ((base - 1) * 2) : 0;

        rows[row] = left | (left >> (width - 1)) | (left >> at) | (left >> (width - 1 - at));
        if (row == 0 || row == base - 1) {
            rows[row] = prv_width_mask(width);
        }
    }
    font->advance[weight][idx] = (uint8_t)(width + font->gap);
}

static void prv_fill_missing(dtr_cart_font_t   *font,
                             int32_t            weight,
                             int32_t            mono,
                             int32_t            base,
                             const prv_drawn_t *drawn)
{
    int32_t space = mono != 0 ? mono : SDL_max(font->height / 3, 1);
    // Two thirds of the height, rounded up: room for the X to be read as one
    int32_t box = mono != 0 ? mono : ((font->height * 2) + 2) / 3;

    for (int32_t idx = 0; idx < DTR_CART_FONT_COUNT; ++idx) {
        int32_t chr     = DTR_CART_FONT_FIRST + idx;
        int32_t capital = idx - ('a' - 'A');

        if (drawn->has[idx]) {
            continue;
        }
        if (chr == ' ') {
            // A space in bold is as wide as the regular one, which is filled in first
            font->advance[weight][idx] =
                weight == 0 ? (uint8_t)(space + font->gap) : font->advance[0][idx];
        } else if (chr >= 'a' && chr <= 'z' && drawn->has[capital]) {
            prv_copy_letter(font, weight, idx, capital);
        } else {
            prv_draw_missing(font, weight, idx, box, base);
        }
    }
    // What the font does not cover moves the text as a space does (prv_char_step)
    font->advance[weight][DTR_CART_FONT_COUNT] = font->advance[weight][0];
}

// ------------------------------------------------------------------
// The file
// ------------------------------------------------------------------

/** Read the optional `{ right, left }` of the slant */
static bool prv_parse_italic(JSContext *ctx, JSValueConst root, dtr_cart_font_t *font)
{
    JSValue italic;
    bool    valid;

    italic = dtr_json_get_own(ctx, root, "italic");
    if (JS_IsUndefined(italic) || JS_IsNull(italic)) {
        JS_FreeValue(ctx, italic);
        return true;
    }
    font->upright = -1;
    font->back    = -1;
    valid = dtr_json_is_object(italic) && dtr_json_opt_int(ctx, italic, "right", &font->upright) &&
            dtr_json_opt_int(ctx, italic, "left", &font->back) && font->upright >= 0 &&
            font->back >= font->upright && font->back <= font->height;
    JS_FreeValue(ctx, italic);
    font->has_italic = true;
    return valid;
}

/** Read the name and the numbers of the font; \p mono and \p base are for its letters */
static bool prv_parse_head(JSContext       *ctx,
                           JSValueConst     root,
                           const char      *what,
                           dtr_cart_font_t *font,
                           int32_t         *mono,
                           int32_t         *base)
{
    // One byte over what a name may have, to tell one that is cut short
    char    name[DTR_CART_FONT_NAME + 1];
    JSValue width;
    bool    given;

    name[0] = '\0';
    if (!dtr_json_opt_str(ctx, root, "name", name, sizeof(name)) || name[0] == '\0' ||
        SDL_strlen(name) >= DTR_CART_FONT_NAME) {
        SDL_Log("%s: a font needs a name, of at most %d bytes", what, DTR_CART_FONT_NAME - 1);
        return false;
    }
    if (dtr_gfx_font_name_taken(name)) {
        SDL_Log("%s: '%s' is the name of a font of dithr's own", what, name);
        return false;
    }
    SDL_strlcpy(font->name, name, sizeof(font->name));

    if (!dtr_json_opt_int(ctx, root, "height", &font->height) || font->height < 1 ||
        font->height > CONSOLE_MAX_FONT_SIZE) {
        SDL_Log("%s: height must be a whole number from 1 to %d", what, CONSOLE_MAX_FONT_SIZE);
        return false;
    }
    // A sixth of the height is below the baseline, to the nearest row
    *base = SDL_max(font->height - ((font->height + 3) / 6), 1);
    if (!dtr_json_opt_int(ctx, root, "baseline", base) || *base < 1 || *base > font->height) {
        SDL_Log("%s: baseline must be a whole number from 1 to the height", what);
        return false;
    }
    font->gap = 1;
    if (!dtr_json_opt_int(ctx, root, "gap", &font->gap) || font->gap < 0 ||
        font->gap > PRV_MAX_GAP) {
        SDL_Log("%s: gap must be a whole number from 0 to %d", what, PRV_MAX_GAP);
        return false;
    }
    // Without a width, each letter has one of its own
    width = dtr_json_get_own(ctx, root, "width");
    given = !JS_IsUndefined(width) && !JS_IsNull(width);
    JS_FreeValue(ctx, width);
    *mono = 0;
    if (given && (!dtr_json_opt_int(ctx, root, "width", mono) || *mono < 1 ||
                  *mono > CONSOLE_MAX_FONT_SIZE)) {
        SDL_Log("%s: width must be a whole number from 1 to %d", what, CONSOLE_MAX_FONT_SIZE);
        return false;
    }
    if (!prv_parse_italic(ctx, root, font)) {
        SDL_Log("%s: italic needs right and left, rows from 0 to the height with left not above "
                "right",
                what);
        return false;
    }
    return true;
}

static bool
prv_parse_font(JSContext *ctx, JSValueConst root, const char *what, dtr_cart_font_t *font)
{
    static const char *const keys[] = {"letters", "bold"};
    int32_t                  mono;
    int32_t                  base;

    if (!dtr_json_is_object(root)) {
        SDL_Log("%s: a font is an object", what);
        return false;
    }
    if (!prv_parse_head(ctx, root, what, font, &mono, &base)) {
        return false;
    }
    for (int32_t weight = 0; weight < 2; ++weight) {
        prv_drawn_t drawn;
        JSValue     letters;
        bool        valid;

        letters = dtr_json_get_own(ctx, root, keys[weight]);
        if (weight == 1 && (JS_IsUndefined(letters) || JS_IsNull(letters))) {
            JS_FreeValue(ctx, letters);
            break;
        }
        SDL_zero(drawn);
        valid = prv_parse_letters(ctx, letters, what, mono, font, weight, &drawn);
        JS_FreeValue(ctx, letters);
        if (!valid) {
            return false;
        }
        prv_fill_missing(font, weight, mono, base, &drawn);
        font->has_bold = weight == 1;
    }
    return true;
}

bool dtr_font_json_parse(JSContext       *ctx,
                         const char      *json,
                         size_t           len,
                         const char      *what,
                         dtr_cart_font_t *font)
{
    JSValue root;
    bool    valid;

    if (font == NULL) {
        return false;
    }
    SDL_zerop(font);
    if (!dtr_json_parse(ctx, json, len, what, &root)) {
        return false;
    }
    valid = prv_parse_font(ctx, root, what, font);
    JS_FreeValue(ctx, root);
    return valid;
}
