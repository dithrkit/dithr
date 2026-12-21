/**
 * \file            dev_msg.h
 * \brief           Console panel messages of the dev runtime
 *
 * The editor's console panel lists messages from four sources: the game's
 * logs and uncaught errors, the host's notes on the game, and the build and
 * type-check results `dithrkit dev` sends. The host keeps them in a log the
 * editor takes them from each frame (dev.messages).
 *
 * `dithrkit dev` writes one JSON object per line to the runtime's standard
 * input, which a reader thread collects (dtr_dev_channel_t):
 *
 *     {"source":"types","level":"error","text":"...","file":"src/main.ts",
 *      "line":3,"col":5}
 *     {"source":"build","clear":true}
 *
 * - source: "build" or "types" (required).
 * - level: "info", "warning" or "error" (default "info").
 * - text, file: strings; line, col: whole numbers from 1 (all optional).
 * - clear: true to drop that source's earlier messages first, as a new build
 *   or type check replaces the last one's results.
 *
 * The editor can ask `dithrkit dev` for work only Node does, such as an
 * export. A request (dev.request) is one line on the runtime's standard
 * output, DTR_DEV_REQUEST_PREFIX and then the editor's text, which is JSON:
 *
 *     dithr-request: {"id":1,"do":"export","target":"cart"}
 *
 * An answer is a line on standard input that starts with DTR_DEV_REPLY_PREFIX.
 * The host does not read into it: the editor takes the line whole
 * (dev.replies). `dithrkit dev` sends one unasked when it starts, which says
 * what it can be asked for:
 *
 *     {"reply":{"hello":["export","can-export","show","try"]}}
 *     {"reply":{"id":1,"ok":true,"dir":"build","files":["game.dithr"]}}
 *
 * Only the dev runtime has any of this.
 */

#ifndef DTR_DEV_MSG_H
#define DTR_DEV_MSG_H

#include "console.h"
#include "quickjs_compat.h"

#include <stdio.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

#if DEV_BUILD

/** \brief          Longest message text kept, in bytes, with its terminator */
#define DTR_DEV_MSG_TEXT_LEN 1024

/** \brief          Longest file name kept, in bytes, with its terminator */
#define DTR_DEV_MSG_FILE_LEN 256

/** \brief          Messages the log holds before it drops the oldest */
#define DTR_DEV_LOG_MAX 256

/** \brief          Longest line the channel accepts; longer ones are skipped */
#define DTR_DEV_CHANNEL_LINE_MAX 16384

/** \brief          Most bytes of lines the channel holds before it drops new ones */
#define DTR_DEV_CHANNEL_BUF_MAX ((size_t)1024 * 1024)

/** \brief          What a line of the editor's to dithrkit starts with, on standard output */
#define DTR_DEV_REQUEST_PREFIX "dithr-request: "

/** \brief          Longest request text, in bytes */
#define DTR_DEV_REQUEST_MAX 4096

/** \brief          What a line of dithrkit's that answers the editor starts with */
#define DTR_DEV_REPLY_PREFIX "{\"reply\":"

/** \brief          Answers kept for the editor before the oldest is dropped */
#define DTR_DEV_REPLIES_MAX 32

/**
 * \brief           Where a message comes from
 */
typedef enum dtr_dev_source {
    DTR_DEV_SOURCE_GAME,  /**< The game's sys.log, sys.warn, sys.error and uncaught errors */
    DTR_DEV_SOURCE_DEV,   /**< The host's notes on the game: started, reloaded, ignored calls */
    DTR_DEV_SOURCE_BUILD, /**< esbuild, from dithrkit dev */
    DTR_DEV_SOURCE_TYPES, /**< The TypeScript compiler, from dithrkit dev */
} dtr_dev_source_t;

/**
 * \brief           How serious a message is
 */
typedef enum dtr_dev_level {
    DTR_DEV_INFO,
    DTR_DEV_WARNING,
    DTR_DEV_ERROR,
} dtr_dev_level_t;

/**
 * \brief           One console panel message
 */
typedef struct dtr_dev_msg {
    dtr_dev_source_t source;
    dtr_dev_level_t  level;
    bool             clear; /**< Drop the source's earlier messages first */
    int32_t          line;  /**< From 1, or 0 for none */
    int32_t          col;   /**< From 1, or 0 for none */
    char             file[DTR_DEV_MSG_FILE_LEN];
    char             text[DTR_DEV_MSG_TEXT_LEN];
} dtr_dev_msg_t;

/** \brief          The source's name: "game", "dev", "build" or "types" */
const char *dtr_dev_source_name(dtr_dev_source_t source);

/** \brief          The level's name: "info", "warning" or "error" */
const char *dtr_dev_level_name(dtr_dev_level_t level);

/**
 * \brief           Fill a message with a source, a level and a text
 *
 * The text is cut, on a character boundary, to fit. Line, column and file
 * are left empty.
 */
void dtr_dev_msg_set(dtr_dev_msg_t   *msg,
                     dtr_dev_source_t source,
                     dtr_dev_level_t  level,
                     const char      *text);

/**
 * \brief           Parse one line of the channel from dithrkit
 * \param[in]       ctx: JS context to parse the JSON in
 * \param[in]       line: The line, without its newline (need not be NUL-terminated)
 * \param[in]       len: Its length in bytes
 * \param[out]      out: The message
 * \return          false, with \p out unspecified, if the line is not a valid
 *                  message as the file comment describes
 */
bool dtr_dev_msg_parse(JSContext *ctx, const char *line, size_t len, dtr_dev_msg_t *out);

// ------------------------------------------------------------------------
// The log the editor takes messages from
// ------------------------------------------------------------------------

/**
 * \brief           Messages waiting for the editor, oldest first
 */
typedef struct dtr_dev_log {
    dtr_dev_msg_t *msgs;    /**< A ring of DTR_DEV_LOG_MAX, allocated on first use */
    int32_t        head;    /**< Index of the oldest */
    int32_t        count;   /**< Messages waiting */
    uint32_t       dropped; /**< Messages dropped since the editor last took them */
} dtr_dev_log_t;

/**
 * \brief           Add a message; when the log is full, the oldest from the
 *                  game or the host is dropped first, so build and type-check
 *                  results stay whole
 */
void dtr_dev_log_add(dtr_dev_log_t *log, const dtr_dev_msg_t *msg);

/**
 * \brief           Take the oldest message
 *
 * When messages were dropped, the first message taken after says how many.
 * \return          false when the log is empty
 */
bool dtr_dev_log_take(dtr_dev_log_t *log, dtr_dev_msg_t *out);

/**
 * \brief           Free the log's messages
 */
void dtr_dev_log_free(dtr_dev_log_t *log);

// ------------------------------------------------------------------------
// The channel: lines from dithrkit on standard input
// ------------------------------------------------------------------------

/** \brief          Lines read from a stream on a thread of their own */
typedef struct dtr_dev_channel dtr_dev_channel_t;

/**
 * \brief           Start reading lines from \p input on a reader thread
 *
 * The thread stops at the end of the stream. It may block in a read until
 * then, so closing the channel does not wait for it: what it shares with the
 * host is freed by whichever of the two lets go last.
 * \param[in]       input: Stream to read, such as stdin; it is not closed
 * \return          The channel, or NULL if the thread could not start
 */
dtr_dev_channel_t *dtr_dev_channel_open(FILE *input);

/**
 * \brief           Add a line as if the reader thread had read it
 *
 * The thread uses this. A line over DTR_DEV_CHANNEL_LINE_MAX bytes, or one
 * that does not fit in the DTR_DEV_CHANNEL_BUF_MAX bytes not yet taken, is
 * dropped.
 * \return          false if the line was dropped
 */
bool dtr_dev_channel_put(dtr_dev_channel_t *channel, const char *line, size_t len);

/**
 * \brief           Take every line read so far
 * \param[out]      len: Bytes taken: whole lines, each ending in '\n'
 * \return          The lines, to free with DTR_FREE, or NULL when there are none
 */
char *dtr_dev_channel_take(dtr_dev_channel_t *channel, size_t *len);

/**
 * \brief           Whether the reader thread reached the end of its stream
 */
bool dtr_dev_channel_ended(dtr_dev_channel_t *channel);

/**
 * \brief           Let go of the channel; the reader thread ends on its own
 */
void dtr_dev_channel_close(dtr_dev_channel_t *channel);

#endif // DEV_BUILD

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_DEV_MSG_H
