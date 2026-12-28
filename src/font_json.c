/**
 * \file            font_json.c
 * \brief           A cart's fonts, in the format the editor saves
 */

#include "font_json.h"

#include "json_read.h"
#include "libunicode.h"
#include "utf8.h"

// Pixels after each letter, at most
#define PRV_MAX_GAP 16

// The first character past ASCII that a font may have: the no-break space
#define PRV_WIDE_FIRST 0xA0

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
 * \param[out]      rows: Its rows, font->height of them
 * \param[out]      advance: How far it moves the text
 */
static bool prv_parse_letter(JSContext             *ctx,
                             JSValueConst           letter,
                             int32_t                mono,
                             const dtr_cart_font_t *font,
                             uint32_t              *rows,
                             uint8_t               *advance)
{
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
    *advance = (uint8_t)(width + font->gap);
    return true;
}

/** Read the ASCII letters of `letters` or `bold` */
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
        valid = prv_parse_letter(
            ctx, letter, mono, font, font->rows[weight][idx], &font->advance[weight][idx]);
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
    // The letter of every character that the font does not cover (dtr_gfx_letter)
    prv_draw_missing(font, weight, DTR_CART_FONT_COUNT, box, base);
}

// ------------------------------------------------------------------
// Letters past ASCII
// ------------------------------------------------------------------

/** A list of code points that grows */
typedef struct prv_codes {
    uint32_t *codes;
    int32_t   count;
} prv_codes_t;

/** The code point of a letter's key past ASCII, or 0 for any other key */
static uint32_t prv_wide_key(const char *key)
{
    uint32_t code;
    int32_t  len;

    if (key[0] == '\0') {
        return 0;
    }
    code = dtr_utf8_read(key, &len);
    // Half of a surrogate pair is no character
    if (code == DTR_UTF8_BAD || key[len] != '\0' || code < PRV_WIDE_FIRST ||
        (code >= 0xD800 && code < 0xE000)) {
        return 0;
    }
    return code;
}

/** Add the characters past ASCII that `letters` or `bold` has a letter for */
static bool prv_add_codes(JSContext *ctx, JSValueConst letters, prv_codes_t *list)
{
    JSPropertyEnum *props = NULL;
    uint32_t        count = 0;
    uint32_t       *grown;
    bool            added = false;

    if (JS_GetOwnPropertyNames(
            ctx, &props, &count, letters, JS_GPN_STRING_MASK | JS_GPN_ENUM_ONLY) < 0) {
        JS_FreeValue(ctx, JS_GetException(ctx));
        return false;
    }
    // One more than there can be, as asking for no memory may give NULL
    grown = DTR_REALLOC(list->codes, ((size_t)list->count + count + 1) * sizeof(*grown));
    if (grown != NULL) {
        list->codes = grown;
        added       = true;
    }
    for (uint32_t idx = 0; idx < count; ++idx) {
        const char *key  = added ? JS_AtomToCString(ctx, props[idx].atom) : NULL;
        uint32_t    code = key != NULL ? prv_wide_key(key) : 0;

        if (code != 0) {
            list->codes[list->count] = code;
            ++list->count;
        }
        JS_FreeCString(ctx, key);
    }
    JS_FreePropertyEnum(ctx, props, count);
    return added;
}

static int SDLCALL prv_compare_codes(const void *lhs, const void *rhs)
{
    uint32_t left  = *(const uint32_t *)lhs;
    uint32_t right = *(const uint32_t *)rhs;

    return (left > right) - (left < right);
}

/** Put a list in order, with each code point once */
static void prv_sort_codes(prv_codes_t *list)
{
    int32_t kept = 0;

    SDL_qsort(list->codes, (size_t)list->count, sizeof(*list->codes), prv_compare_codes);
    for (int32_t idx = 0; idx < list->count; ++idx) {
        if (kept == 0 || list->codes[idx] != list->codes[kept - 1]) {
            list->codes[kept] = list->codes[idx];
            ++kept;
        }
    }
    list->count = kept;
}

/** A small letter that is not what its capital gives in lower case, with that capital */
typedef struct prv_odd {
    uint32_t lower;
    uint32_t capital;
} prv_odd_t;

static const prv_odd_t PRV_ODD[] = {
    {0xB5, 0x39C},  // The micro sign, a mu
    {0xDF, 0x1E9E}, // The sharp s, whose usual capital is two letters
    {0x131, 'I'},   // The Turkish i without a dot
    {0x17F, 'S'},   // The long s
    {0x3C2, 0x3A3}, // The sigma at the end of a word
};

/** The other case of a letter, or 0 if it has none that is one character past ASCII */
static uint32_t prv_other_case(uint32_t code, bool capital)
{
    uint32_t other[LRE_CC_RES_LEN_MAX];

    if (lre_case_conv(other, code, capital ? 0 : 1) != 1 || other[0] == code ||
        other[0] < PRV_WIDE_FIRST) {
        return 0;
    }
    return other[0];
}

/** The capital of a letter past ASCII, which may be an ASCII one, or 0 */
static uint32_t prv_capital(uint32_t code)
{
    for (size_t idx = 0; idx < SDL_arraysize(PRV_ODD); ++idx) {
        if (PRV_ODD[idx].lower == code) {
            return PRV_ODD[idx].capital;
        }
    }
    return prv_other_case(code, true);
}

/** Add the small letter of each capital, to be drawn as the capital if the font has no other */
static bool prv_add_small(prv_codes_t *list)
{
    int32_t   count = list->count;
    uint32_t *grown;

    grown =
        DTR_REALLOC(list->codes, (((size_t)count * 2) + SDL_arraysize(PRV_ODD)) * sizeof(*grown));
    if (grown == NULL) {
        return false;
    }
    list->codes = grown;
    for (int32_t idx = 0; idx < count; ++idx) {
        uint32_t lower = prv_other_case(list->codes[idx], false);

        if (lower != 0) {
            list->codes[list->count] = lower;
            ++list->count;
        }
    }
    // Always, as their capital may be an ASCII one: without it they get the box, as they would
    for (size_t idx = 0; idx < SDL_arraysize(PRV_ODD); ++idx) {
        list->codes[list->count] = PRV_ODD[idx].lower;
        ++list->count;
    }
    prv_sort_codes(list);
    return true;
}

/** Memory for letters past ASCII, with the characters of a list and nothing drawn */
static dtr_wide_letters_t *prv_make_wide(const prv_codes_t *list, int32_t weights, int32_t height)
{
    size_t              letters = (size_t)list->count * (size_t)weights;
    size_t              rows    = letters * (size_t)height;
    dtr_wide_letters_t *wide;

    // The bytes go last, so that all of it is aligned
    wide =
        DTR_CALLOC(1, sizeof(*wide) + (((size_t)list->count + rows) * sizeof(uint32_t)) + letters);
    if (wide == NULL) {
        return NULL;
    }
    wide->refs    = 1;
    wide->count   = list->count;
    wide->weights = weights;
    wide->height  = height;
    wide->codes   = (uint32_t *)(wide + 1);
    wide->rows    = wide->codes + list->count;
    wide->advance = (uint8_t *)(wide->rows + rows);
    SDL_memcpy(wide->codes, list->codes, (size_t)list->count * sizeof(*list->codes));
    return wide;
}

/** Give a letter in one weight the rows and the advance of another, or of the box */
static void
prv_fill_wide(dtr_cart_font_t *font, int32_t idx, int32_t weight, const uint32_t *rows, uint8_t adv)
{
    dtr_wide_letters_t *wide = font->wide;
    int32_t             slot = (idx * wide->weights) + weight;

    SDL_memcpy(
        &wide->rows[(ptrdiff_t)slot * wide->height], rows, (size_t)wide->height * sizeof(*rows));
    wide->advance[slot] = adv;
}

/** Fill in the letters past ASCII that a weight does not have: by the capital, or by the box */
static void prv_fill_missing_wide(dtr_cart_font_t *font, int32_t weight)
{
    dtr_wide_letters_t *wide = font->wide;

    // A letter that is drawn has an advance of its width at least. The capitals are drawn or not
    // by themselves: only small letters are given one here, and the boxes come after
    for (int32_t idx = 0; idx < wide->count; ++idx) {
        uint32_t capital = prv_capital(wide->codes[idx]);
        int32_t  src;

        if (wide->advance[(idx * wide->weights) + weight] != 0 || capital == 0) {
            continue;
        }
        if (capital < PRV_WIDE_FIRST) {
            src = (int32_t)capital - DTR_CART_FONT_FIRST;
            prv_fill_wide(font, idx, weight, font->rows[weight][src], font->advance[weight][src]);
            continue;
        }
        src = dtr_gfx_wide_letter(wide, capital);
        if (src >= 0) {
            src = (src * wide->weights) + weight;
            prv_fill_wide(
                font, idx, weight, &wide->rows[(ptrdiff_t)src * wide->height], wide->advance[src]);
        }
    }
    for (int32_t idx = 0; idx < wide->count; ++idx) {
        if (wide->advance[(idx * wide->weights) + weight] != 0) {
            continue;
        }
        if (wide->codes[idx] == PRV_WIDE_FIRST) {
            prv_fill_wide(font, idx, weight, font->rows[weight][0], font->advance[weight][0]);
        } else {
            prv_fill_wide(font,
                          idx,
                          weight,
                          font->rows[weight][DTR_CART_FONT_COUNT],
                          font->advance[weight][DTR_CART_FONT_COUNT]);
        }
    }
}

/**
 * \brief           Read the letters past ASCII of `letters` or `bold`
 *
 * One with a mistake in it is left out, unlike an ASCII one, which stops the font: dithr
 * before cart format 4 never looked at these, so an old font may have a broken one.
 */
static void prv_parse_wide_letters(JSContext       *ctx,
                                   JSValueConst     letters,
                                   const char      *what,
                                   int32_t          mono,
                                   dtr_cart_font_t *font,
                                   int32_t          weight)
{
    dtr_wide_letters_t *wide   = font->wide;
    int32_t             broken = 0;

    for (int32_t idx = 0; idx < wide->count; ++idx) {
        int32_t   slot = (idx * wide->weights) + weight;
        uint32_t *rows = &wide->rows[(ptrdiff_t)slot * wide->height];
        char      key[DTR_UTF8_MAX_LEN + 1];
        JSValue   letter;

        dtr_utf8_write(key, wide->codes[idx]);
        letter = dtr_json_get_own(ctx, letters, key);
        if (!JS_IsUndefined(letter) &&
            !prv_parse_letter(ctx, letter, mono, font, rows, &wide->advance[slot])) {
            // The first of them is named, and the rest are counted
            if (broken == 0) {
                SDL_Log("%s: the %s letter '%s' is left out: it needs %s%d rows of hex, with no "
                        "pixel past its width",
                        what,
                        weight == 0 ? "regular" : "bold",
                        key,
                        mono == 0 ? "a width from 1 to 32 and " : "",
                        (int)font->height);
            }
            ++broken;
        }
        JS_FreeValue(ctx, letter);
    }
    if (broken > 1) {
        SDL_Log("%s: %d more letters like it are left out", what, (int)(broken - 1));
    }
    prv_fill_missing_wide(font, weight);
}

/** Read all the letters past ASCII, once the ASCII ones are; false if there is no memory */
static bool prv_parse_wide(JSContext       *ctx,
                           JSValueConst     letters,
                           JSValueConst     bold,
                           const char      *what,
                           int32_t          mono,
                           dtr_cart_font_t *font)
{
    prv_codes_t list = {NULL, 0};
    bool        read;

    read =
        prv_add_codes(ctx, letters, &list) && (!font->has_bold || prv_add_codes(ctx, bold, &list));
    if (read && list.count > 0) {
        prv_sort_codes(&list);
        if (list.count > CONSOLE_MAX_FONT_LETTERS) {
            SDL_Log("%s: only the first %d of its %d letters past ASCII are loaded",
                    what,
                    CONSOLE_MAX_FONT_LETTERS,
                    (int)list.count);
            list.count = CONSOLE_MAX_FONT_LETTERS;
        }
        read = prv_add_small(&list);
        if (read) {
            font->wide = prv_make_wide(&list, font->has_bold ? 2 : 1, font->height);
            read       = font->wide != NULL;
        }
        if (read) {
            prv_parse_wide_letters(ctx, letters, what, mono, font, 0);
        }
        if (read && font->has_bold) {
            prv_parse_wide_letters(ctx, bold, what, mono, font, 1);
        }
    }
    DTR_FREE(list.codes);
    if (!read) {
        SDL_Log("%s: out of memory", what);
    }
    return read;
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
    JSValue                  letters[2];
    int32_t                  mono;
    int32_t                  base;
    bool                     valid;

    if (!dtr_json_is_object(root)) {
        SDL_Log("%s: a font is an object", what);
        return false;
    }
    if (!prv_parse_head(ctx, root, what, font, &mono, &base)) {
        return false;
    }
    for (int32_t weight = 0; weight < 2; ++weight) {
        letters[weight] = dtr_json_get_own(ctx, root, keys[weight]);
    }
    font->has_bold = !JS_IsUndefined(letters[1]) && !JS_IsNull(letters[1]);
    valid          = true;
    for (int32_t weight = 0; valid && weight < (font->has_bold ? 2 : 1); ++weight) {
        prv_drawn_t drawn;

        SDL_zero(drawn);
        valid = prv_parse_letters(ctx, letters[weight], what, mono, font, weight, &drawn);
        if (valid) {
            prv_fill_missing(font, weight, mono, base, &drawn);
        }
    }
    valid = valid && prv_parse_wide(ctx, letters[0], letters[1], what, mono, font);
    JS_FreeValue(ctx, letters[0]);
    JS_FreeValue(ctx, letters[1]);
    return valid;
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
