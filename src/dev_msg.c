/**
 * \file            dev_msg.c
 * \brief           Console panel messages: the parser, the log and the channel
 */

#include "dev_msg.h"

#include "json_read.h"

#if DEV_BUILD

// ------------------------------------------------------------------
// Messages
// ------------------------------------------------------------------

const char *dtr_dev_source_name(dtr_dev_source_t source)
{
    switch (source) {
        case DTR_DEV_SOURCE_GAME:
            return "game";
        case DTR_DEV_SOURCE_DEV:
            return "dev";
        case DTR_DEV_SOURCE_BUILD:
            return "build";
        case DTR_DEV_SOURCE_TYPES:
            return "types";
    }
    return "dev";
}

const char *dtr_dev_level_name(dtr_dev_level_t level)
{
    switch (level) {
        case DTR_DEV_INFO:
            return "info";
        case DTR_DEV_WARNING:
            return "warning";
        case DTR_DEV_ERROR:
            return "error";
    }
    return "info";
}

void dtr_dev_msg_set(dtr_dev_msg_t   *msg,
                     dtr_dev_source_t source,
                     dtr_dev_level_t  level,
                     const char      *text)
{
    SDL_zerop(msg);
    msg->source = source;
    msg->level  = level;
    SDL_utf8strlcpy(msg->text, (text != NULL) ? text : "", sizeof(msg->text));
}

/**
 * \brief           Read an optional string property, cut to fit on a character boundary
 */
static bool prv_opt_str(JSContext *ctx, JSValueConst obj, const char *key, char *dst, size_t size)
{
    JSValue     val;
    const char *str;
    bool        valid;

    val = dtr_json_get_own(ctx, obj, key);
    if (JS_IsUndefined(val)) {
        return true;
    }
    valid = false;
    if (JS_IsString(val)) {
        str = JS_ToCString(ctx, val);
        if (str != NULL) {
            SDL_utf8strlcpy(dst, str, size);
            JS_FreeCString(ctx, str);
            valid = true;
        }
    }
    JS_FreeValue(ctx, val);
    return valid;
}

/**
 * \brief           Read an optional line or column: a whole number from 1
 */
static bool prv_opt_position(JSContext *ctx, JSValueConst obj, const char *key, int32_t *out)
{
    int32_t num;

    num = 0;
    if (!dtr_json_opt_int(ctx, obj, key, &num) || num < 0) {
        return false;
    }
    *out = num;
    return true;
}

bool dtr_dev_msg_parse(JSContext *ctx, const char *line, size_t len, dtr_dev_msg_t *out)
{
    static const struct {
        const char     *name;
        dtr_dev_level_t level;
    } levels[] = {
        {"info", DTR_DEV_INFO},
        {"warning", DTR_DEV_WARNING},
        {"error", DTR_DEV_ERROR},
    };
    JSValue root;
    JSValue clear;
    char    source[16];
    char    level[16];
    bool    valid;

    if (ctx == NULL || out == NULL || !dtr_json_parse(ctx, line, len, "dev message", &root)) {
        return false;
    }
    SDL_zerop(out);
    source[0] = '\0';
    SDL_strlcpy(level, "info", sizeof(level));
    valid = dtr_json_is_object(root) && prv_opt_str(ctx, root, "source", source, sizeof(source)) &&
            prv_opt_str(ctx, root, "level", level, sizeof(level)) &&
            prv_opt_str(ctx, root, "text", out->text, sizeof(out->text)) &&
            prv_opt_str(ctx, root, "file", out->file, sizeof(out->file)) &&
            prv_opt_position(ctx, root, "line", &out->line) &&
            prv_opt_position(ctx, root, "col", &out->col);

    // Only dithrkit's own sources come over the channel
    if (valid) {
        if (SDL_strcmp(source, "build") == 0) {
            out->source = DTR_DEV_SOURCE_BUILD;
        } else if (SDL_strcmp(source, "types") == 0) {
            out->source = DTR_DEV_SOURCE_TYPES;
        } else {
            valid = false;
        }
    }
    if (valid) {
        valid = false;
        for (size_t idx = 0; idx < countof(levels); ++idx) {
            if (SDL_strcmp(level, levels[idx].name) == 0) {
                out->level = levels[idx].level;
                valid      = true;
            }
        }
    }
    if (valid) {
        clear = dtr_json_get_own(ctx, root, "clear");
        if (JS_IsBool(clear)) {
            out->clear = JS_ToBool(ctx, clear) != 0;
        } else if (!JS_IsUndefined(clear)) {
            valid = false;
        }
        JS_FreeValue(ctx, clear);
    }
    JS_FreeValue(ctx, root);
    return valid;
}

// ------------------------------------------------------------------
// The log
// ------------------------------------------------------------------

/**
 * \brief           Make room in a full log: drop the oldest message the game
 *                  or the host sent
 *
 * Build and type-check results are sent once per build or check, so they are
 * kept: dropping one would leave the panel with a stale or mixed result.
 * Only when the log holds nothing else does the oldest of them go.
 */
static void prv_drop_one(dtr_dev_log_t *log)
{
    int32_t pos;

    pos = 0;
    while (pos < log->count) {
        dtr_dev_source_t source = log->msgs[(log->head + pos) % DTR_DEV_LOG_MAX].source;

        if (source == DTR_DEV_SOURCE_GAME || source == DTR_DEV_SOURCE_DEV) {
            break;
        }
        ++pos;
    }
    if (pos == log->count) {
        pos = 0;
    }
    // Move the messages before it up one place, over it
    for (int32_t idx = pos; idx > 0; --idx) {
        log->msgs[(log->head + idx) % DTR_DEV_LOG_MAX] =
            log->msgs[(log->head + idx - 1) % DTR_DEV_LOG_MAX];
    }
    log->head = (log->head + 1) % DTR_DEV_LOG_MAX;
    --log->count;
    ++log->dropped;
}

void dtr_dev_log_add(dtr_dev_log_t *log, const dtr_dev_msg_t *msg)
{
    int32_t slot;

    if (log == NULL || msg == NULL) {
        return;
    }
    if (log->msgs == NULL) {
        log->msgs = DTR_CALLOC(DTR_DEV_LOG_MAX, sizeof(dtr_dev_msg_t));
        if (log->msgs == NULL) {
            ++log->dropped;
            return;
        }
        log->head  = 0;
        log->count = 0;
    }
    if (log->count == DTR_DEV_LOG_MAX) {
        prv_drop_one(log);
    }
    slot            = (log->head + log->count) % DTR_DEV_LOG_MAX;
    log->msgs[slot] = *msg;
    log->count += 1;
}

bool dtr_dev_log_take(dtr_dev_log_t *log, dtr_dev_msg_t *out)
{
    if (log == NULL || out == NULL) {
        return false;
    }
    if (log->dropped > 0u) {
        char text[64];

        SDL_snprintf(text,
                     sizeof(text),
                     "%u earlier message%s dropped",
                     (unsigned)log->dropped,
                     log->dropped == 1u ? " was" : "s were");
        dtr_dev_msg_set(out, DTR_DEV_SOURCE_DEV, DTR_DEV_WARNING, text);
        log->dropped = 0;
        return true;
    }
    if (log->count == 0) {
        return false;
    }
    *out      = log->msgs[log->head];
    log->head = (log->head + 1) % DTR_DEV_LOG_MAX;
    log->count -= 1;
    return true;
}

void dtr_dev_log_free(dtr_dev_log_t *log)
{
    if (log == NULL) {
        return;
    }
    DTR_FREE(log->msgs);
    log->msgs    = NULL;
    log->head    = 0;
    log->count   = 0;
    log->dropped = 0;
}

// ------------------------------------------------------------------
// The channel
// ------------------------------------------------------------------

/*
 * Shared by the host and the reader thread. The thread may be blocked in a
 * read when the host lets go, so each holds a reference and the last one out
 * frees it.
 */
struct dtr_dev_channel {
    SDL_Mutex    *lock;
    SDL_AtomicInt refs;
    SDL_AtomicInt ended; /**< The thread reached the end of its stream */
    FILE         *input;
    char         *buf; /**< Whole lines not yet taken */
    size_t        len;
    size_t        cap;
};

static void prv_channel_release(dtr_dev_channel_t *channel)
{
    if (SDL_AtomicDecRef(&channel->refs)) {
        SDL_DestroyMutex(channel->lock);
        DTR_FREE(channel->buf);
        DTR_FREE(channel);
    }
}

bool dtr_dev_channel_put(dtr_dev_channel_t *channel, const char *line, size_t len)
{
    bool kept;

    if (channel == NULL || line == NULL || len > DTR_DEV_CHANNEL_LINE_MAX) {
        return false;
    }
    kept = false;
    SDL_LockMutex(channel->lock);
    if (channel->len + len + 1 <= DTR_DEV_CHANNEL_BUF_MAX) {
        if (channel->len + len + 1 > channel->cap) {
            size_t cap = (channel->cap == 0) ? 4096 : channel->cap;
            char  *grown;

            while (cap < channel->len + len + 1) {
                cap *= 2;
            }
            grown = DTR_REALLOC(channel->buf, cap);
            if (grown != NULL) {
                channel->buf = grown;
                channel->cap = cap;
            }
        }
        if (channel->len + len + 1 <= channel->cap) {
            SDL_memcpy(channel->buf + channel->len, line, len);
            channel->buf[channel->len + len] = '\n';
            channel->len += len + 1;
            kept = true;
        }
    }
    SDL_UnlockMutex(channel->lock);
    return kept;
}

char *dtr_dev_channel_take(dtr_dev_channel_t *channel, size_t *len)
{
    char *lines;

    *len = 0;
    if (channel == NULL) {
        return NULL;
    }
    SDL_LockMutex(channel->lock);
    lines = NULL;
    if (channel->len > 0) {
        lines        = channel->buf;
        *len         = channel->len;
        channel->buf = NULL;
        channel->len = 0;
        channel->cap = 0;
    }
    SDL_UnlockMutex(channel->lock);
    return lines;
}

bool dtr_dev_channel_ended(dtr_dev_channel_t *channel)
{
    return channel != NULL && SDL_GetAtomicInt(&channel->ended) != 0;
}

/**
 * \brief           The reader thread: one line at a time until the stream ends
 */
static int SDLCALL prv_channel_read(void *data)
{
    dtr_dev_channel_t *channel = data;
    char              *line;
    size_t             len;
    bool               whole;
    bool               skipping;

    line = DTR_MALLOC(DTR_DEV_CHANNEL_LINE_MAX + 2);
    if (line != NULL) {
        skipping = false;
        while (SDL_GetAtomicInt(&channel->refs) > 1 &&
               fgets(line, DTR_DEV_CHANNEL_LINE_MAX + 2, channel->input) != NULL) {
            len   = SDL_strlen(line);
            whole = (len > 0 && line[len - 1] == '\n');
            if (whole) {
                line[--len] = '\0';
                if (len > 0 && line[len - 1] == '\r') {
                    line[--len] = '\0';
                }
            }
            // A piece that fills the buffer is part of a line too long to keep:
            // skip it and the rest of that line
            if (!skipping && len > 0 && len <= DTR_DEV_CHANNEL_LINE_MAX) {
                (void)dtr_dev_channel_put(channel, line, len);
            }
            if (whole) {
                skipping = false;
            } else if (len > DTR_DEV_CHANNEL_LINE_MAX) {
                skipping = true;
            }
        }
        DTR_FREE(line);
    }
    SDL_SetAtomicInt(&channel->ended, 1);
    prv_channel_release(channel);
    return 0;
}

dtr_dev_channel_t *dtr_dev_channel_open(FILE *input)
{
    dtr_dev_channel_t *channel;
    SDL_Thread        *thread;

    if (input == NULL) {
        return NULL;
    }
    channel = DTR_CALLOC(1, sizeof(*channel));
    if (channel == NULL) {
        return NULL;
    }
    channel->lock  = SDL_CreateMutex();
    channel->input = input;
    if (channel->lock == NULL) {
        DTR_FREE(channel);
        return NULL;
    }
    // One reference for the host, one for the thread
    SDL_SetAtomicInt(&channel->refs, 2);
    thread = SDL_CreateThread(prv_channel_read, "dithr-dev-channel", channel);
    if (thread == NULL) {
        SDL_DestroyMutex(channel->lock);
        DTR_FREE(channel);
        return NULL;
    }
    SDL_DetachThread(thread);
    return channel;
}

void dtr_dev_channel_close(dtr_dev_channel_t *channel)
{
    if (channel != NULL) {
        prv_channel_release(channel);
    }
}

#endif // DEV_BUILD
