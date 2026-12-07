/**
 * \file            ui_text.h
 * \brief           Keyboard editing of one line of text
 */

#ifndef DTR_UI_TEXT_H
#define DTR_UI_TEXT_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/** Bytes of typed text the console keeps for one frame. */
#define DTR_UI_TEXT_TYPED_MAX 128

/**
 * \brief           What the keyboard did this frame. A key is true on the
 *                  frame it goes down and again each time it repeats.
 */
typedef struct dtr_ui_text_keys {
    const char *typed;     /**< UTF-8 text typed this frame; may be NULL when typed_len is 0 */
    size_t      typed_len; /**< Its length in bytes */
    bool        left;
    bool        right;
    bool        home;
    bool        end;
    bool        backspace;
    bool        del;
    bool        enter;
    bool        escape;
} dtr_ui_text_keys_t;

/**
 * \brief           Limits on what may be typed
 */
typedef struct dtr_ui_text_opts {
    const char *allow;     /**< UTF-8 characters that may be typed; NULL = any */
    size_t      allow_len; /**< Its length in bytes */
    int32_t     max_len;   /**< Longest text, in UTF-16 units; negative = no limit */
} dtr_ui_text_opts_t;

/**
 * \brief           Result of dtr_ui_text_edit
 */
typedef struct dtr_ui_text_result {
    size_t  len;       /**< New length of the text in bytes */
    int32_t caret;     /**< New caret position, in UTF-16 units from the start */
    bool    changed;   /**< The text itself changed (not only the caret) */
    bool    submitted; /**< Enter was pressed */
    bool    cancelled; /**< Escape was pressed */
} dtr_ui_text_result_t;

/**
 * \brief           Apply one frame of keyboard input to a line of UTF-8 text.
 *
 * The movement and delete keys apply first, then the typed text goes in at
 * the caret. Control characters and bytes that are not UTF-8 are never
 * inserted. Lengths and the caret are counted in UTF-16 units, the way a
 * JavaScript string counts them, and the caret never stops inside a
 * character. Text that is already longer than max_len is left alone, but
 * nothing more can be typed into it. In a text that is not UTF-8, each byte
 * that starts no complete character counts as a character of one unit.
 *
 * \param[in,out]   buf: The text; need not be NUL-terminated
 * \param[in]       len: Its length in bytes
 * \param[in]       cap: Size of buf in bytes; typing stops when it is full
 * \param[in]       caret: Caret position in UTF-16 units; negative or past
 *                  the end = the end of the text
 * \param[in]       keys: This frame's keyboard; NULL = nothing pressed
 * \param[in]       opts: Limits; NULL = none
 * \return          The new length and caret. With a NULL buf, or len greater
 *                  than cap, nothing is edited and len is 0
 */
dtr_ui_text_result_t dtr_ui_text_edit(char                     *buf,
                                      size_t                    len,
                                      size_t                    cap,
                                      int32_t                   caret,
                                      const dtr_ui_text_keys_t *keys,
                                      const dtr_ui_text_opts_t *opts);

/**
 * \brief           Add typed text to the frame's buffer, whole characters only
 * \param[in,out]   buf: Buffer of cap bytes holding len bytes
 * \param[in]       len: Bytes already in buf
 * \param[in]       cap: Size of buf in bytes
 * \param[in]       src: NUL-terminated UTF-8 text to add; NULL adds nothing
 * \return          The new number of bytes in buf
 */
size_t dtr_ui_text_append(char *buf, size_t len, size_t cap, const char *src);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_UI_TEXT_H
