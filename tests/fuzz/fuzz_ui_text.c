/**
 * \file            fuzz_ui_text.c
 * \brief           Fuzz harness for keyboard editing of one line of text
 *
 * Splits arbitrary bytes into a text, typed text, an allowed set, keys and
 * limits, runs one edit, and checks that the result stays inside its buffer,
 * that the caret is on a character boundary and that the limits hold.
 */

#include "ui_text.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define FUZZ_TEXT_MAX 256

static size_t prv_take(const uint8_t **data, size_t *size, size_t want)
{
    size_t got;

    got = want < *size ? want : *size;
    *data += got;
    *size -= got;
    return got;
}

// UTF-16 units in text, counted with the editor itself: the caret at the end
static int32_t prv_units(const char *text, size_t len)
{
    char copy[FUZZ_TEXT_MAX * 2];

    memcpy(copy, text, len);
    return dtr_ui_text_edit(copy, len, sizeof(copy), -1, NULL, NULL).caret;
}

static size_t prv_controls(const char *text, size_t len)
{
    size_t count;
    size_t idx;

    count = 0;
    for (idx = 0; idx < len; ++idx) {
        if ((unsigned char)text[idx] < 0x20U || (unsigned char)text[idx] == 0x7FU) {
            ++count;
        }
    }
    return count;
}

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_opts_t   opts;
    dtr_ui_text_result_t res;
    dtr_ui_text_result_t again;
    char                 buf[FUZZ_TEXT_MAX * 2];
    char                 before[FUZZ_TEXT_MAX];
    char                 typed[DTR_UI_TEXT_TYPED_MAX];
    const uint8_t       *part;
    uint8_t              head[8];
    size_t               len;
    size_t               cap;
    size_t               allow_len;
    int32_t              caret;
    int32_t              units_before;
    int32_t              units_after;
    bool                 deletes;

    memset(head, 0, sizeof(head));
    part = data;
    memcpy(head, part, prv_take(&data, &size, sizeof(head)));

    memset(&keys, 0, sizeof(keys));
    keys.left      = (head[0] & 0x01U) != 0;
    keys.right     = (head[0] & 0x02U) != 0;
    keys.home      = (head[0] & 0x04U) != 0;
    keys.end       = (head[0] & 0x08U) != 0;
    keys.backspace = (head[0] & 0x10U) != 0;
    keys.del       = (head[0] & 0x20U) != 0;
    keys.enter     = (head[0] & 0x40U) != 0;
    keys.escape    = (head[0] & 0x80U) != 0;
    caret = (int32_t)((uint32_t)head[1] | ((uint32_t)head[2] << 8) | ((uint32_t)head[3] << 16) |
                      ((uint32_t)head[4] << 24));
    // Mostly small carets, so that they land inside the text
    if ((head[5] & 0x01U) != 0) {
        caret = (int32_t)head[1] - 8;
    }
    opts.max_len = (head[5] & 0x02U) != 0 ? (int32_t)head[6] : -1;

    // The allowed set, the typed text, then the text itself
    part           = data;
    allow_len      = prv_take(&data, &size, (size_t)(head[7] & 0x0FU));
    opts.allow     = (head[5] & 0x04U) != 0 ? (const char *)part : NULL;
    opts.allow_len = allow_len;

    part           = data;
    keys.typed_len = prv_take(&data, &size, (size_t)(head[7] >> 4) * 4);
    memcpy(typed, part, keys.typed_len);
    keys.typed = typed;

    part = data;
    len  = prv_take(&data, &size, FUZZ_TEXT_MAX);
    memcpy(buf, part, len);
    memcpy(before, part, len);
    // Sometimes a buffer with no room to spare
    cap          = (head[5] & 0x08U) != 0 ? len + (size_t)(head[6] & 0x03U) : sizeof(buf);
    units_before = prv_units(before, len);
    deletes      = keys.backspace || keys.del;

    res = dtr_ui_text_edit(buf, len, cap, caret, &keys, &opts);

    if (res.len > cap) {
        abort();
    }
    units_after = prv_units(buf, res.len);
    if (res.caret < 0 || res.caret > units_after) {
        abort();
    }
    if (!res.changed && (res.len != len || memcmp(buf, before, len) != 0)) {
        abort();
    }
    if (res.submitted != keys.enter || res.cancelled != keys.escape) {
        abort();
    }
    // Typing never adds control characters, and never goes past the limit
    if (prv_controls(buf, res.len) > prv_controls(before, len)) {
        abort();
    }
    if (opts.max_len >= 0 && units_after > units_before && units_after > opts.max_len) {
        abort();
    }
    if (!deletes && res.len < len) {
        abort();
    }
    // The caret it reports is one it accepts unchanged
    again = dtr_ui_text_edit(buf, res.len, cap, res.caret, NULL, NULL);
    if (again.caret != res.caret || again.len != res.len || again.changed) {
        abort();
    }
    return 0;
}
