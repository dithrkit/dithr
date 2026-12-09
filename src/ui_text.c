/**
 * \file            ui_text.c
 * \brief           Keyboard editing of one line of text
 */

#include "ui_text.h"

#include <string.h>

// ---- UTF-8 -------------------------------------------------------------

static bool prv_is_cont(char chr)
{
    return ((unsigned char)chr & 0xC0U) == 0x80U;
}

/*
 * Bytes in the character at the start of str, 1 to 4. A byte that does not
 * start a complete sequence counts as a character of its own, so any bytes
 * can be walked through.
 */
static size_t prv_char_len(const char *str, size_t len)
{
    unsigned char lead;
    size_t        want;
    size_t        idx;

    lead = (unsigned char)str[0];
    if (lead >= 0xF0U && lead <= 0xF7U) {
        want = 4;
    } else if (lead >= 0xE0U) {
        want = lead <= 0xEFU ? 3 : 1;
    } else if (lead >= 0xC0U) {
        want = 2;
    } else {
        want = 1;
    }
    if (want > len) {
        return 1;
    }
    for (idx = 1; idx < want; ++idx) {
        if (!prv_is_cont(str[idx])) {
            return 1;
        }
    }
    return want;
}

// UTF-16 units a character of clen bytes takes
static int32_t prv_units(size_t clen)
{
    return clen == 4 ? 2 : 1;
}

static int64_t prv_count_units(const char *str, size_t len)
{
    int64_t units;
    size_t  pos;
    size_t  clen;

    units = 0;
    for (pos = 0; pos < len; pos += clen) {
        clen = prv_char_len(str + pos, len - pos);
        units += prv_units(clen);
    }
    return units;
}

// Byte offset of the character boundary at, or just before, a caret in units
static size_t prv_offset_of(const char *str, size_t len, int32_t caret)
{
    int64_t units;
    size_t  pos;
    size_t  clen;

    if (caret < 0) {
        return len;
    }
    units = 0;
    for (pos = 0; pos < len; pos += clen) {
        clen = prv_char_len(str + pos, len - pos);
        if (units + prv_units(clen) > (int64_t)caret) {
            break;
        }
        units += prv_units(clen);
    }
    return pos;
}

// Start of the character that ends at pos
static size_t prv_prev(const char *str, size_t len, size_t pos)
{
    size_t cur;
    size_t clen;
    size_t last;

    last = 0;
    for (cur = 0; cur < pos; cur += clen) {
        clen = prv_char_len(str + cur, len - cur);
        last = cur;
    }
    return last;
}

/*
 * Whether a typed character may go into a line of text: not a C0 or C1
 * control character or DEL, and not a byte that is no character at all.
 */
static bool prv_is_printable(const char *chr, size_t clen)
{
    unsigned char lead;

    lead = (unsigned char)chr[0];
    if (clen == 1) {
        return lead >= 0x20U && lead < 0x7FU;
    }
    return !(clen == 2 && lead == 0xC2U && (unsigned char)chr[1] < 0xA0U);
}

/*
 * UTF-16 units before the last character boundary at or before pos. Counted
 * through the whole text, because deleting from broken bytes can join what
 * is left into one character with pos in the middle of it.
 */
static int64_t prv_units_before(const char *str, size_t len, size_t pos)
{
    int64_t units;
    size_t  cur;
    size_t  clen;

    units = 0;
    for (cur = 0; cur < pos; cur += clen) {
        clen = prv_char_len(str + cur, len - cur);
        if (cur + clen > pos) {
            break;
        }
        units += prv_units(clen);
    }
    return units;
}

static bool prv_allowed(const dtr_ui_text_opts_t *opts, const char *chr, size_t clen)
{
    size_t pos;
    size_t alen;

    if (opts == NULL || opts->allow == NULL) {
        return true;
    }
    for (pos = 0; pos < opts->allow_len; pos += alen) {
        alen = prv_char_len(opts->allow + pos, opts->allow_len - pos);
        if (alen == clen && memcmp(opts->allow + pos, chr, clen) == 0) {
            return true;
        }
    }
    return false;
}

// ---- Editing -----------------------------------------------------------

dtr_ui_text_result_t dtr_ui_text_edit(char                     *buf,
                                      size_t                    len,
                                      size_t                    cap,
                                      int32_t                   caret,
                                      const dtr_ui_text_keys_t *keys,
                                      const dtr_ui_text_opts_t *opts)
{
    dtr_ui_text_result_t out;
    int64_t              units;
    int64_t              result;
    size_t               pos;
    size_t               src;
    size_t               clen;

    out.len       = 0;
    out.caret     = 0;
    out.changed   = false;
    out.submitted = false;
    out.cancelled = false;
    if (buf == NULL || len > cap) {
        return out;
    }
    pos = prv_offset_of(buf, len, caret);

    if (keys != NULL) {
        if (keys->home) {
            pos = 0;
        }
        if (keys->end) {
            pos = len;
        }
        if (keys->left && pos > 0) {
            pos = prv_prev(buf, len, pos);
        }
        if (keys->right && pos < len) {
            pos += prv_char_len(buf + pos, len - pos);
        }
        if (keys->backspace && pos > 0) {
            clen = pos - prv_prev(buf, len, pos);
            memmove(buf + pos - clen, buf + pos, len - pos);
            pos -= clen;
            len -= clen;
            out.changed = true;
        }
        if (keys->del && pos < len) {
            clen = prv_char_len(buf + pos, len - pos);
            memmove(buf + pos, buf + pos + clen, len - pos - clen);
            len -= clen;
            out.changed = true;
        }

        units = prv_count_units(buf, len);
        for (src = 0; keys->typed != NULL && src < keys->typed_len; src += clen) {
            clen = prv_char_len(keys->typed + src, keys->typed_len - src);
            if (!prv_is_printable(keys->typed + src, clen) ||
                !prv_allowed(opts, keys->typed + src, clen)) {
                continue;
            }
            if (opts != NULL && opts->max_len >= 0 &&
                units + prv_units(clen) > (int64_t)opts->max_len) {
                continue;
            }
            if (clen > cap - len) {
                break;
            }
            memmove(buf + pos + clen, buf + pos, len - pos);
            memcpy(buf + pos, keys->typed + src, clen);
            /*
             * Counted again, not added: next to broken bytes, a character
             * typed into one that a delete joined splits it again
             */
            if (opts != NULL && opts->max_len >= 0) {
                int64_t now = prv_count_units(buf, len + clen);

                if (now > units && now > (int64_t)opts->max_len) {
                    memmove(buf + pos, buf + pos + clen, len - pos);
                    continue;
                }
                units = now;
            }
            pos += clen;
            len += clen;
            out.changed = true;
        }
        out.submitted = keys->enter;
        out.cancelled = keys->escape;
    }

    result    = prv_units_before(buf, len, pos);
    out.len   = len;
    out.caret = result > (int64_t)INT32_MAX ? INT32_MAX : (int32_t)result;
    return out;
}

size_t dtr_ui_text_append(char *buf, size_t len, size_t cap, const char *src)
{
    size_t total;
    size_t pos;
    size_t clen;

    if (buf == NULL || src == NULL || len > cap) {
        return len;
    }
    total = strlen(src);
    for (pos = 0; pos < total; pos += clen) {
        clen = prv_char_len(src + pos, total - pos);
        if (clen > cap - len) {
            break;
        }
        memcpy(buf + len, src + pos, clen);
        len += clen;
    }
    return len;
}
