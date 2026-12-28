/**
 * \file            utf8.h
 * \brief           Reading text one character at a time
 */

#ifndef DTR_UTF8_H
#define DTR_UTF8_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/** What dtr_utf8_read gives for a byte that is not part of a character */
#define DTR_UTF8_BAD ((uint32_t)0xFFFFFFFF)
/** The most bytes a character takes */
#define DTR_UTF8_MAX_LEN 4

/**
 * \brief           Read the character at the start of a text
 *
 * Half of a surrogate pair, which a JavaScript string may hold, is read as one character.
 * \param[in]       str: The text, up to its NUL; not at the NUL itself
 * \param[out]      len: How many bytes the character takes: 1 when it is DTR_UTF8_BAD
 * \return          Its code point, or DTR_UTF8_BAD
 */
static inline uint32_t dtr_utf8_read(const char *str, int32_t *len)
{
    // The first code point that needs as many bytes: a shorter form is the only valid one
    static const uint32_t least[DTR_UTF8_MAX_LEN + 1] = {0, 0, 0x80, 0x800, 0x10000};
    uint8_t               lead                        = (uint8_t)str[0];
    uint32_t              code;
    int32_t               want;

    *len = 1;
    if (lead < 0x80) {
        return lead;
    }
    if (lead >= 0xC0 && lead < 0xE0) {
        want = 2;
        code = lead & 0x1FU;
    } else if (lead >= 0xE0 && lead < 0xF0) {
        want = 3;
        code = lead & 0x0FU;
    } else if (lead >= 0xF0 && lead < 0xF8) {
        want = 4;
        code = lead & 0x07U;
    } else {
        return DTR_UTF8_BAD;
    }
    for (int32_t idx = 1; idx < want; ++idx) {
        uint8_t next = (uint8_t)str[idx];

        // The NUL at the end is no such byte, so nothing after it is read
        if ((next & 0xC0) != 0x80) {
            return DTR_UTF8_BAD;
        }
        code = (code << 6) | (next & 0x3FU);
    }
    if (code < least[want] || code > 0x10FFFF) {
        return DTR_UTF8_BAD;
    }
    *len = want;
    return code;
}

/**
 * \brief           Write a character
 * \param[out]      out: Its bytes, with a NUL after them
 * \param[in]       code: Its code point, up to 0x10FFFF
 */
static inline void dtr_utf8_write(char out[DTR_UTF8_MAX_LEN + 1], uint32_t code)
{
    int32_t len = 0;

    if (code < 0x80) {
        out[len++] = (char)code;
    } else {
        if (code < 0x800) {
            out[len++] = (char)(0xC0 | (code >> 6));
        } else {
            if (code < 0x10000) {
                out[len++] = (char)(0xE0 | (code >> 12));
            } else {
                out[len++] = (char)(0xF0 | (code >> 18));
                out[len++] = (char)(0x80 | ((code >> 12) & 0x3F));
            }
            out[len++] = (char)(0x80 | ((code >> 6) & 0x3F));
        }
        out[len++] = (char)(0x80 | (code & 0x3F));
    }
    out[len] = '\0';
}

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_UTF8_H
