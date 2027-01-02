/**
 * \file            console.c
 * \brief           Console lifecycle — create, run, destroy
 */

#include "console.h"

#include "api/api_common.h"
#include "audio.h"
#include "cart.h"
#include "cart_fs.h"
#include "cart_import.h"
#include "cart_zip.h"
#include "event.h"
#include "font_json.h"
#include "gamepad.h"
#include "graphics.h"
#include "host.h"
#include "input.h"
#include "map_json.h"
#include "mouse.h"
#include "runtime.h"
#include "scene_json.h"
#include "synth_json.h"
#include "touch.h"
#include "utf8.h"

#include <stdarg.h>
#include <stdio.h>

// ------------------------------------------------------------------
// Forward declarations for internal helpers
// ------------------------------------------------------------------

static void             prv_console_cleanup(dtr_console_t *con);
static bool             prv_load_cart_assets(dtr_console_t *con);
static bool             prv_load_sheet(dtr_console_t *con);
static dtr_map_level_t *prv_parse_map_file(dtr_console_t *con, const char *path, int32_t idx);
static dtr_graphics_t  *prv_engine_layer(dtr_console_t *con);
static void             prv_render_error_overlay(dtr_console_t *con);
static void             prv_reload_note(dtr_console_t *con, bool failed, const char *fmt, ...)
    SDL_PRINTF_VARARG_FUNC(3);
#if DEV_BUILD
static SDL_EnumerationResult
    SDLCALL prv_scan_src_cb(void *userdata, const char *dirname, const char *fname);
#endif

/**
 * \brief           Flush the event bus with the script time limit on
 *
 * A handler that outlives the limit is stopped, and the error screen shows.
 */
static void prv_flush_events(dtr_console_t *con)
{
    dtr_runtime_watch_begin(con->runtime);
    dtr_event_flush(con->events);
    dtr_runtime_watch_end(con->runtime);
    dtr_runtime_check_timeout(con->runtime);
}

/**
 * \brief           Free all subsystem resources without event emission or
 *                  persistence save.  Safe to call when any subset of fields
 *                  is still NULL (e.g. during a partially-constructed console).
 */
static void prv_console_cleanup(dtr_console_t *con)
{
    if (con == NULL) {
        return;
    }

#if DEV_BUILD
    SDL_free(con->prev_code);
    con->prev_code     = NULL;
    con->prev_code_len = 0;
#endif
    SDL_free(con->clipboard);
    con->clipboard = NULL;
    dtr_particles_destroy(con->particles);
    dtr_scene_view_destroy(con->scene_view);
    dtr_ui_destroy(con->ui);
    con->ui = NULL;
    dtr_event_destroy(con->events);
    dtr_input_destroy(con->input);
    dtr_touch_destroy(con->touch);
    dtr_gamepad_destroy(con->gamepads);
    dtr_mouse_destroy(con->mouse);
    dtr_key_destroy(con->keys);
    dtr_synth_store_destroy(con->synth);
    con->synth = NULL;
    dtr_audio_destroy(con->audio);
    dtr_gfx_destroy(con->graphics);
    dtr_cart_destroy(con->cart);
    dtr_api_release_runtime(con->runtime);
    dtr_runtime_destroy(con->runtime);
    dtr_runtime_bc_cache_clear();

    DTR_FREE(con);
}

/**
 * \brief           Read a cart.json whole, refusing one over CONSOLE_MAX_CART_FILE_BYTES
 *
 * A cart file's entries have that limit; a folder's file would else be read whatever its size.
 *
 * \return          The text (free with SDL_free), or NULL if missing, too big or unreadable
 */
static char *prv_load_cart_json(const char *path, size_t *len)
{
    SDL_IOStream *stream;
    Sint64        size;

    stream = SDL_IOFromFile(path, "rb");
    if (stream == NULL) {
        return NULL;
    }
    size = SDL_GetIOSize(stream);
    if (size < 0 || (uint64_t)size > (uint64_t)CONSOLE_MAX_CART_FILE_BYTES) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "Rejected %s: over %u bytes",
                     path,
                     (unsigned)CONSOLE_MAX_CART_FILE_BYTES);
        SDL_CloseIO(stream);
        return NULL;
    }
    return (char *)SDL_LoadFile_IO(stream, len, true);
}

// ------------------------------------------------------------------
// Hot-reload: directory mtime scanning
// ------------------------------------------------------------------

#if DEV_BUILD

/** Deepest folder scanned for changes, counting the watched folder as 0 */
#define PRV_WATCH_MAX_DEPTH 16

typedef struct {
    const dtr_console_t *con;
    int64_t              max_code_mtime;
    int64_t              max_asset_mtime;
    int32_t              depth;
} prv_dir_scan_t;

/** Scan the watched folder for its newest code and asset files */
static void prv_scan_watch_dir(const dtr_console_t *con, prv_dir_scan_t *scan);

/**
 * A path as a number, the same for every spelling of it that names one file as
 * far as its text tells: either separator, a run of them and "./" count as
 * one "/", and ASCII case is ignored. Never 0.
 */
static uint64_t prv_path_hash(const char *path)
{
    uint64_t hash;
    bool     at_start;

    hash     = 14695981039346656037ULL;
    at_start = true;
    while (*path != '\0') {
        char chr;

        if (*path == '/' || *path == '\\') {
            at_start = true;
            ++path;
            continue;
        }
        if (at_start && path[0] == '.' && (path[1] == '/' || path[1] == '\\')) {
            path += 2;
            continue;
        }
        if (at_start) {
            hash     = (hash ^ (uint64_t)'/') * 1099511628211ULL;
            at_start = false;
        }
        chr  = (char)SDL_tolower((unsigned char)*path);
        hash = (hash ^ (uint64_t)(unsigned char)chr) * 1099511628211ULL;
        ++path;
    }
    return hash != 0 ? hash : 1;
}

/** Whether a file is as the cart itself last wrote it: not a change to reload for */
static bool prv_is_own_write(const dtr_console_t *con, const char *full, int64_t mtime)
{
    uint64_t hash;

    hash = prv_path_hash(full);
    for (int32_t idx = 0; idx < DTR_CONSOLE_OWN_WRITES; ++idx) {
        if (con->own_writes[idx].hash == hash && con->own_writes[idx].mtime == mtime) {
            return true;
        }
    }
    return false;
}

static bool prv_is_code_ext(const char *ext);
static bool prv_is_asset_ext(const char *ext);

void dtr_console_wrote(dtr_console_t *con, const char *full)
{
    SDL_PathInfo info;
    const char  *ext;
    uint64_t     hash;
    int32_t      slot;

    if (con == NULL || full == NULL || con->watch_dir[0] == '\0') {
        return;
    }
    // Only files the watch looks at
    ext = SDL_strrchr(full, '.');
    if (!prv_is_code_ext(ext) && !prv_is_asset_ext(ext)) {
        return;
    }
    hash = prv_path_hash(full);
    slot = -1;
    for (int32_t idx = 0; idx < DTR_CONSOLE_OWN_WRITES; ++idx) {
        if (con->own_writes[idx].hash == hash) {
            slot = idx;
            break;
        }
    }
    if (!SDL_GetPathInfo(full, &info) || info.type != SDL_PATHTYPE_FILE) {
        // Deleted: the newest file left may be an older one, which is no change either
        if (slot >= 0) {
            con->own_writes[slot].hash = 0;
        }
        con->watch_own_change = true;
        return;
    }
    if (slot < 0) {
        // A file not written before may have been the newest: see prv_poll_file_changes
        slot                = con->own_write_next;
        con->own_write_next = (con->own_write_next + 1) % DTR_CONSOLE_OWN_WRITES;
        /*
         * The file this slot held is forgotten and the scan counts it again.
         * It is no change either: take its time as seen.
         */
        if (con->own_writes[slot].hash != 0) {
            int64_t *seen;

            seen = con->own_writes[slot].is_code ? &con->watch_mtime : &con->watch_asset_mtime;
            if (con->own_writes[slot].mtime > *seen) {
                *seen = con->own_writes[slot].mtime;
            }
        }
        con->watch_own_change         = true;
        con->own_writes[slot].hash    = hash;
        con->own_writes[slot].is_code = prv_is_code_ext(ext);
    }
    con->own_writes[slot].mtime = info.modify_time;
}

static bool prv_is_code_ext(const char *ext)
{
    return ext != NULL && SDL_strcasecmp(ext, ".js") == 0;
}

static bool prv_is_asset_ext(const char *ext)
{
    return ext != NULL && (SDL_strcasecmp(ext, ".hex") == 0 || SDL_strcasecmp(ext, ".png") == 0 ||
                           SDL_strcasecmp(ext, ".json") == 0);
}

static void prv_refresh_watch_mtimes(dtr_console_t *con);

/**
 * \brief           Record the code time only: a failed code reload must not swallow an asset
 *                  change saved in the same window
 */
static void prv_refresh_code_mtime(dtr_console_t *con)
{
    int64_t asset_mtime;
    bool    own_change;

    asset_mtime = con->watch_asset_mtime;
    own_change  = con->watch_own_change;
    prv_refresh_watch_mtimes(con);
    con->watch_asset_mtime = asset_mtime;
    con->watch_own_change  = own_change;
}

static void prv_refresh_watch_mtimes(dtr_console_t *con)
{
    if (con->watch_dir[0] != '\0') {
        prv_dir_scan_t scan;

        prv_scan_watch_dir(con, &scan);
        con->watch_own_change  = false;
        con->watch_mtime       = scan.max_code_mtime;
        con->watch_asset_mtime = scan.max_asset_mtime;
    } else {
        SDL_PathInfo info;

        if (SDL_GetPathInfo(con->watch_path, &info)) {
            con->watch_mtime = info.modify_time;
        }
        con->watch_asset_mtime = 0;
    }
}

static SDL_EnumerationResult SDLCALL prv_scan_src_cb(void       *userdata,
                                                     const char *dirname,
                                                     const char *fname)
{
    prv_dir_scan_t *scan;
    const char     *ext;
    char            full[1024];
    SDL_PathInfo    info;
    int             len;

    scan = (prv_dir_scan_t *)userdata;

    // Skip editor temp / backup files
    if (fname[0] == '.') {
        return SDL_ENUM_CONTINUE;
    }
    ext = SDL_strrchr(fname, '.');
    if (ext != NULL) {
        if (SDL_strcasecmp(ext, ".tmp") == 0 || SDL_strcasecmp(ext, ".swp") == 0 ||
            SDL_strcasecmp(ext, ".bak") == 0 || SDL_strcasecmp(ext, ".crswap") == 0) {
            return SDL_ENUM_CONTINUE;
        }
    }
    {
        size_t name_len;

        name_len = SDL_strlen(fname);
        if (name_len > 0 && fname[name_len - 1] == '~') {
            return SDL_ENUM_CONTINUE;
        }
    }

    // A path too long to hold is not watched: cut short it would name another file
    len = SDL_snprintf(full, sizeof(full), "%s/%s", dirname, fname);
    if (len < 0 || (size_t)len + 1 >= sizeof(full)) {
        return SDL_ENUM_CONTINUE;
    }

    /*
     * Recurse into subdirectories (skip node_modules), but not through a link:
     * a linked folder can lead out of the project, or back into it without end.
     */
    if (SDL_GetPathInfo(full, &info) && info.type == SDL_PATHTYPE_DIRECTORY) {
        if (SDL_strcmp(fname, "node_modules") == 0 || scan->depth >= PRV_WATCH_MAX_DEPTH ||
            dtr_cart_fs_is_link(full)) {
            return SDL_ENUM_CONTINUE;
        }
        full[len]     = '/';
        full[len + 1] = '\0';
        ++scan->depth;
        SDL_EnumerateDirectory(full, prv_scan_src_cb, userdata);
        --scan->depth;
        return SDL_ENUM_CONTINUE;
    }

    if (!prv_is_code_ext(ext) && !prv_is_asset_ext(ext)) {
        return SDL_ENUM_CONTINUE;
    }

    if (SDL_strcasecmp(fname, "cart.json") == 0) {
        return SDL_ENUM_CONTINUE;
    }

    // A file the cart wrote itself (a save, a level it exports) is not one that changed
    if (SDL_GetPathInfo(full, &info) && !prv_is_own_write(scan->con, full, info.modify_time)) {
        if (prv_is_code_ext(ext) && info.modify_time > scan->max_code_mtime) {
            scan->max_code_mtime = info.modify_time;
        }
        if (prv_is_asset_ext(ext) && info.modify_time > scan->max_asset_mtime) {
            scan->max_asset_mtime = info.modify_time;
        }
    }

    return SDL_ENUM_CONTINUE;
}

static void prv_scan_watch_dir(const dtr_console_t *con, prv_dir_scan_t *scan)
{
    scan->con             = con;
    scan->max_code_mtime  = 0;
    scan->max_asset_mtime = 0;
    scan->depth           = 0;
    SDL_EnumerateDirectory(con->watch_dir, prv_scan_src_cb, scan);
}

/**
 * \brief           Poll for .js file changes and manage debounce timer.
 *
 * Called from iterate() both in normal and error states.  When a file
 * change is detected and the debounce window has elapsed, sets
 * con->reload = true.
 */
static void prv_poll_file_changes(dtr_console_t *con)
{
    uint64_t ticks;
    double   elapsed_ms;

    if (con->watch_path[0] == '\0') {
        return;
    }

    ticks = SDL_GetPerformanceCounter();
    elapsed_ms =
        (double)(ticks - con->watch_last_poll) / (double)SDL_GetPerformanceFrequency() * 1000.0;

    if (elapsed_ms >= 200.0) {
        bool code_changed;
        bool asset_changed;

        code_changed         = false;
        asset_changed        = false;
        con->watch_last_poll = ticks;

        if (con->watch_dir[0] != '\0') {
            prv_dir_scan_t scan;

            prv_scan_watch_dir(con, &scan);
            /*
             * The cart wrote or deleted the file that was the newest: the newest
             * time steps back, which is no change. A step forward is another
             * program's change and still counts.
             */
            if (con->watch_own_change) {
                con->watch_own_change = false;
                if (scan.max_asset_mtime < con->watch_asset_mtime) {
                    con->watch_asset_mtime = scan.max_asset_mtime;
                }
                if (scan.max_code_mtime < con->watch_mtime) {
                    con->watch_mtime = scan.max_code_mtime;
                }
            }
            code_changed  = (scan.max_code_mtime != con->watch_mtime);
            asset_changed = con->watch_assets && scan.max_asset_mtime != con->watch_asset_mtime;
        } else {
            SDL_PathInfo info;

            if (SDL_GetPathInfo(con->watch_path, &info)) {
                code_changed = (info.modify_time != con->watch_mtime);
            }
        }

        if (code_changed) {
            if (!con->reload_pending || con->reload_pending_kind != DTR_RELOAD_PENDING_CODE) {
                con->reload_pending      = true;
                con->reload_pending_kind = DTR_RELOAD_PENDING_CODE;
                con->reload_detect_time  = ticks;
            }
        } else if (asset_changed) {
            if (!con->reload_pending) {
                con->reload_pending      = true;
                con->reload_pending_kind = DTR_RELOAD_PENDING_ASSET;
                con->reload_detect_time  = ticks;
            }
        }
    }

    // Debounce: fire reload after 300 ms of detected change
    if (con->reload_pending) {
        double debounce_ms;

        debounce_ms = (double)(SDL_GetPerformanceCounter() - con->reload_detect_time) /
                      (double)SDL_GetPerformanceFrequency() * 1000.0;
        if (debounce_ms >= 300.0) {
            if (con->reload_pending_kind == DTR_RELOAD_PENDING_ASSET) {
                SDL_Log("hot-reload: asset change detected, reloading assets");
                con->reload_assets = true;
            } else {
                SDL_Log("hot-reload: code change detected, reloading code");
                con->reload = true;
            }
            con->reload_pending      = false;
            con->reload_pending_kind = DTR_RELOAD_PENDING_NONE;
        }
    }
}

#endif // DEV_BUILD

// ------------------------------------------------------------------
// Create
// ------------------------------------------------------------------

size_t dtr_console_sizeof(void)
{
    return sizeof(dtr_console_t);
}

dtr_console_t *dtr_console_create(const char *cart_path)
{
    return dtr_console_create_ex(cart_path, NULL);
}

dtr_console_t *dtr_console_create_ex(const char *cart_path, const dtr_console_options_t *options)
{
    dtr_console_t *con;

    con = dtr_console_open(cart_path, options);
    if (con != NULL) {
        dtr_console_boot(con);
    }
    return con;
}

#if DEV_BUILD
/**
 * \brief           Run the editor bundle on this cart instead of the cart's code
 *
 * The cart keeps its assets and palette, which the editor edits. The screen,
 * timing, sound and code come from the bundle's cart.json, and the code is
 * loaded from the bundle's folder.
 *
 * \return          false if the bundle has no cart.json
 */
static bool prv_apply_editor(dtr_console_t *con, const char *editor_dir)
{
    dtr_cart_t *cart;
    dtr_cart_t *bundle;
    char        path[1024];
    char       *json;
    size_t      len;

    SDL_snprintf(path, sizeof(path), "%s/cart.json", editor_dir);
    json = prv_load_cart_json(path, &len);
    if (json == NULL) {
        SDL_Log("No editor at '%s'", path);
        return false;
    }
    bundle = dtr_cart_create();
    if (bundle == NULL) {
        SDL_free(json);
        return false;
    }
    dtr_cart_defaults(bundle);
    if (!dtr_cart_parse(bundle, con->runtime->ctx, json, len)) {
        SDL_Log("Warning: editor cart.json parse failed, using defaults");
    }
    SDL_free(json);

    cart                        = con->cart;
    cart->display.width         = bundle->display.width;
    cart->display.height        = bundle->display.height;
    cart->display.window_width  = bundle->display.window_width;
    cart->display.window_height = bundle->display.window_height;
    cart->display.scale_mode    = bundle->display.scale_mode;
    cart->display.fullscreen    = bundle->display.fullscreen;
    cart->display.is_editor     = true;
    SDL_snprintf(cart->display.window_title,
                 sizeof(cart->display.window_title),
                 "%s - dithr editor",
                 cart->meta.title[0] != '\0' ? cart->meta.title : "Untitled");
    cart->timing              = bundle->timing;
    cart->runtime             = bundle->runtime;
    cart->audio.enabled       = bundle->audio.enabled;
    cart->input.mapping_count = 0;
    SDL_strlcpy(cart->code_path, bundle->code_path, sizeof(cart->code_path));
    SDL_snprintf(cart->code_dir, sizeof(cart->code_dir), "%s/", editor_dir);
    dtr_cart_destroy(bundle);

    // The editor draws its interface unless it chooses the content layer
    con->is_editor = true;
    con->draw_ui   = true;
    return true;
}
#endif

/**
 * \brief           Open a cart file and read its cart.json
 * \return          cart.json's text, to free with SDL_free, or NULL if the cart
 *                  file can't be run; \p archive then is NULL too
 */
static char *prv_open_cart_file(const char *path, dtr_cart_zip_t **archive, size_t *json_len)
{
    char  why[200];
    char *json;

    *archive = dtr_cart_zip_open(path, why, sizeof(why));
    if (*archive == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot run %s: %s", path, why);
        return NULL;
    }
    json = (char *)dtr_cart_zip_load(*archive, "cart.json", json_len);
    if (json == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot run %s: it has no cart.json", path);
        dtr_cart_zip_close(*archive);
        *archive = NULL;
    }
    return json;
}

dtr_console_t *dtr_console_open(const char *cart_path, const dtr_console_options_t *options)
{
    dtr_console_t  *con;
    char           *json_data;
    size_t          json_len;
    dtr_cart_zip_t *archive;

    con = DTR_CALLOC(1, sizeof(dtr_console_t));
    if (con == NULL) {
        return NULL;
    }

    // Default PRNG seed (xorshift64 needs non-zero)
    con->rng_state = 1;
#if DEV_BUILD
    // Set here, not in boot: the host turns it off before the game boots
    con->watch_assets = true;
#endif

    // Store cart path for restart support; a path that does not fit is refused, not cut short
    if (SDL_strlen(cart_path) >= sizeof(con->cart_path)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "Cannot open the cart: its path is longer than %d bytes",
                     (int)sizeof(con->cart_path) - 1);
        prv_console_cleanup(con);
        return NULL;
    }
    SDL_strlcpy(con->cart_path, cart_path, sizeof(con->cart_path));

    // --- Cart (create + defaults) ---
    con->cart = dtr_cart_create();
    if (con->cart == NULL) {
        prv_console_cleanup(con);
        return NULL;
    }
    dtr_cart_defaults(con->cart);

    // --- JS runtime (temporary for JSON parsing) ---
    con->runtime = dtr_runtime_create(con,
                                      (int32_t)(con->cart->runtime.mem_limit / (1024u * 1024u)),
                                      (int32_t)(con->cart->runtime.stack_limit / 1024u));
    if (con->runtime == NULL) {
        prv_console_cleanup(con);
        return NULL;
    }

    // --- Load and parse cart.json, from a folder or a cart file ---
    archive   = NULL;
    json_data = NULL;
    if (dtr_cart_fs_is_cart_file(cart_path)) {
        json_data = prv_open_cart_file(cart_path, &archive, &json_len);
        if (json_data == NULL) {
            prv_console_cleanup(con);
            return NULL;
        }
    } else {
        json_data = prv_load_cart_json(cart_path, &json_len);
    }
    if (json_data != NULL) {
        if (!dtr_cart_parse(con->cart, con->runtime->ctx, json_data, json_len)) {
            if (archive != NULL) {
                // A cart file is a finished cart: running it on defaults runs nothing
                SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                             "Cannot run %s: its cart.json can't be read",
                             cart_path);
                SDL_free(json_data);
                dtr_cart_zip_close(archive);
                prv_console_cleanup(con);
                return NULL;
            }
            SDL_Log("Warning: cart parse failed, using defaults");
        }
        SDL_free(json_data);

        // Store base path for relative asset resolution
        {
            const char *sep;
            size_t      base_len;

            sep = SDL_strrchr(cart_path, '/');
            if (sep == NULL) {
                sep = SDL_strrchr(cart_path, '\\');
            }
            if (sep != NULL) {
                base_len = (size_t)(sep - cart_path + 1);
                if (base_len >= sizeof(con->cart->base_path)) {
                    SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                                 "Cannot open the cart: its folder path is too long");
                    prv_console_cleanup(con);
                    return NULL;
                }
                SDL_memcpy(con->cart->base_path, cart_path, base_len);
                con->cart->base_path[base_len] = '\0';
            } else {
                // A cart.json named without a folder is in the working folder
                SDL_strlcpy(con->cart->base_path, "./", sizeof(con->cart->base_path));
            }
        }
    } else {
        SDL_Log("No cart file at '%s', using defaults", cart_path);
        SDL_strlcpy(con->cart->base_path, "./", sizeof(con->cart->base_path));
    }
    // Parsing cart.json reset the cart: the cart file and origin are set after it
    con->cart->archive = archive;
    {
        char origin[4096];

        if (!dtr_cart_fs_absolute(cart_path, origin, sizeof(origin))) {
            SDL_strlcpy(origin, cart_path, sizeof(origin));
        }
        dtr_cart_set_origin(con->cart, origin);
    }
    if (con->cart->cart_format < 0 || con->cart->cart_format > CONSOLE_CART_FORMAT) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "Cannot run %s: it needs a newer dithr (cartFormat %d; this one runs %d)",
                     cart_path,
                     (int)con->cart->cart_format,
                     (int)CONSOLE_CART_FORMAT);
        prv_console_cleanup(con);
        return NULL;
    }

#if DEV_BUILD
    if (options != NULL && options->editor_dir != NULL && con->cart->sealed) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "Cannot open %s in the editor: it was exported without its source, so it "
                     "only plays",
                     cart_path);
        prv_console_cleanup(con);
        return NULL;
    }
    if (options != NULL && options->editor_dir != NULL && archive != NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "The editor opens project folders, not cart files: run "
                     "`dithrkit unpack %s` to make one",
                     cart_path);
        prv_console_cleanup(con);
        return NULL;
    }
    if (options != NULL && options->editor_dir != NULL &&
        !prv_apply_editor(con, options->editor_dir)) {
        prv_console_cleanup(con);
        return NULL;
    }
#endif
    if (options != NULL) {
        if (options->window_width > 0 && options->window_height > 0) {
            con->cart->display.window_width  = options->window_width;
            con->cart->display.window_height = options->window_height;
        }
        if (options->fullscreen_override) {
            con->cart->display.fullscreen = options->fullscreen;
        }
    }
    if (!dtr_cart_validate(con->cart)) {
        SDL_Log("Warning: cart values clamped to compiled ceilings");
    }

    // The runtime was created before cart.json was read: apply its limits now
    dtr_runtime_set_limits(
        con->runtime, con->cart->runtime.mem_limit, con->cart->runtime.stack_limit);

    // --- Update SDL app metadata from cart ---
    SDL_SetAppMetadata(con->cart->meta.title[0] != '\0' ? con->cart->meta.title : "dithr",
                       con->cart->meta.version[0] != '\0' ? con->cart->meta.version :
                                                            CONSOLE_VERSION,
                       con->cart->meta.id[0] != '\0' ? con->cart->meta.id : "com.dithrkit.dithr");

    // --- Apply framebuffer dimensions ---
    con->fb_width   = con->cart->display.width;
    con->fb_height  = con->cart->display.height;
    con->target_fps = con->cart->timing.fps;
    con->vsync      = con->cart->display.vsync;
    con->fixed_dt   = 1.0f / (float)con->cart->timing.ups;
    con->fixed_acc  = 0.0f;

    // --- Graphics subsystem ---
    con->graphics = dtr_gfx_create(con->fb_width, con->fb_height);
    if (con->graphics == NULL) {
        prv_console_cleanup(con);
        return NULL;
    }
    con->graphics->stand_in = con->is_editor;

    // --- Audio subsystem ---
    if (con->cart->audio.enabled) {
        con->audio = dtr_audio_create();
        if (con->audio == NULL) {
            SDL_Log("Warning: audio subsystem failed to initialise — audio disabled");
        } else if (options != NULL && options->mute) {
            dtr_audio_set_master_volume(con->audio, 0.0f);
        }
    }

    // --- Synth: this console's sounds, music and voices ---
    con->synth = dtr_synth_store_create();
    if (con->synth == NULL) {
        prv_console_cleanup(con);
        return NULL;
    }

    // --- Input subsystems ---
    con->keys  = dtr_key_create();
    con->mouse = dtr_mouse_create();

    // Ensure gamepad subsystem is initialised (SDL callbacks only auto-init EVENTS)
    if (!SDL_WasInit(SDL_INIT_GAMEPAD)) {
        if (!SDL_InitSubSystem(SDL_INIT_GAMEPAD)) {
            SDL_Log("Warning: SDL_InitSubSystem(GAMEPAD) failed: %s", SDL_GetError());
        }
    }
    con->gamepads = dtr_gamepad_create();
    con->touch    = dtr_touch_create(con->fb_width, con->fb_height);
    con->input    = dtr_input_create();

    // --- Mouse coordinate mapping (handled by SDL_ConvertEventToRenderCoordinates) ---

    // --- Event bus ---
    con->events = dtr_event_create(con->runtime->ctx);

    // --- Tween pool ---
    dtr_tween_init(&con->tween);

    // --- Particle pool ---
    con->particles = dtr_particles_create();

    // --- UI context ---
    con->ui = dtr_ui_create(con->graphics);

    // Out of memory: every subsystem below is used unchecked by boot, events and frames
    if (con->keys == NULL || con->mouse == NULL || con->gamepads == NULL || con->touch == NULL ||
        con->input == NULL || con->events == NULL || con->particles == NULL || con->ui == NULL) {
        prv_console_cleanup(con);
        return NULL;
    }

    // --- Cart ref to JS context ---
    con->cart->ctx = con->runtime->ctx;

    // --- Load assets (sprites, maps, sfx, music) ---
    prv_load_cart_assets(con);

    // --- Load persisted save data (dslots + kv); the editor leaves the game's alone ---
    if (!con->is_editor) {
        dtr_cart_persist_load(con->cart);
    }

    // --- Register all JS APIs ---
    dtr_api_register_all(con->runtime);

    // --- Apply default input mappings from cart.json ---
    _Static_assert(DTR_CART_MAX_INPUT_ACTIONS <= DTR_INPUT_MAX_ACTIONS,
                   "every action cart.json gives must fit in the input system");
    for (int32_t mi = 0; mi < con->cart->input.mapping_count; ++mi) {
        dtr_cart_input_mapping_t *mapping;
        dtr_binding_t             bindings[DTR_INPUT_MAX_BINDINGS];
        int32_t                   valid;

        mapping = &con->cart->input.mappings[mi];
        valid   = 0;

        for (int32_t bi = 0; bi < mapping->bind_count && valid < DTR_INPUT_MAX_BINDINGS; ++bi) {
            if (dtr_input_parse_binding(mapping->bindings[bi], &bindings[valid])) {
                ++valid;
            } else {
                SDL_Log("Unknown input binding: %s", mapping->bindings[bi]);
            }
        }

        if (valid > 0) {
            dtr_input_map(con->input, mapping->action, bindings, valid);
        }
    }

    return con;
}

void dtr_console_boot(dtr_console_t *con)
{
    // --- Evaluate cart JS source ---
    if (con->cart->code != NULL && con->cart->code_len > 0) {
        dtr_runtime_eval(con->runtime, con->cart->code, con->cart->code_len, con->cart->code_path);
    }

    // --- Fire sys:cart_load ---
    dtr_event_emit(con->events, "sys:cart_load", JS_UNDEFINED);
    prv_flush_events(con);

    // --- Call _init() ---
    dtr_runtime_call(con->runtime, con->runtime->atom_init);

    // --- Ready ---
    con->running     = true;
    con->frame_count = 0;
    con->time        = 0.0;
    con->delta       = 0.0f;
    con->time_prev   = SDL_GetPerformanceCounter();

    // Initialise built-in FPS widget state
    con->fps_smooth        = 60.0f;
    con->frame_time_smooth = 1.0f / 60.0f;
    con->fps_label         = 60.0f;
    con->fps_window_time   = 0.0f;
    con->fps_run           = 0.0f;
    con->fps_run_time      = 0.0f;
    con->fps_run_frames    = 0;
    con->fps_window_frames = 0;
    con->fps_hist_idx      = 0;
    for (int32_t fi = 0; fi < 50; ++fi) {
        con->fps_history[fi] = 60.0f;
    }

#if DEV_BUILD
    // Set up file watcher for the source directory
    con->watch_dir[0]        = '\0';
    con->watch_path[0]       = '\0';
    con->watch_mtime         = 0;
    con->watch_asset_mtime   = 0;
    con->watch_last_poll     = SDL_GetPerformanceCounter();
    con->reload_toast        = 0.0f;
    con->reload_toast_failed = false;
    con->reload_pending      = false;
    con->reload_pending_kind = DTR_RELOAD_PENDING_NONE;
    con->reload_detect_time  = 0;
    con->reload_count        = 0;
    con->prev_code           = NULL;
    con->prev_code_len       = 0;
    // The editor's own code is not reloaded; the project's is the game's. A
    // cart file is a finished cart: only folders are watched
    if (con->cart->code_path[0] != '\0' && !con->is_editor && !dtr_cart_fs_is_archive(con->cart)) {
        SDL_PathInfo info;

        SDL_snprintf(con->watch_path,
                     sizeof(con->watch_path),
                     "%s/%s",
                     con->cart->base_path,
                     con->cart->code_path);
        if (SDL_GetPathInfo(con->watch_path, &info)) {
            con->watch_mtime = info.modify_time;

            /*
             * Watch the whole cart folder: built code lands in dist/ and the
             * assets sit beside cart.json. TypeScript sources are not code
             * here; `dithrkit dev` rebuilds them into the .js the cart runs.
             */
            SDL_strlcpy(con->watch_dir, con->cart->base_path, sizeof(con->watch_dir));

            /*
             * Scan all source files so watch_mtime covers the whole directory,
             * preventing a spurious reload on the first poll cycle.
             */
            if (con->watch_dir[0] != '\0') {
                prv_refresh_watch_mtimes(con);
                SDL_Log("hot-reload: watching directory %s", con->watch_dir);
            } else {
                SDL_Log("hot-reload: watching %s", con->watch_path);
            }
        } else {
            SDL_Log("hot-reload: WARNING: cannot access %s — file watching disabled",
                    con->watch_path);
            con->watch_path[0] = '\0';
        }
    }
#endif
}

// ------------------------------------------------------------------
// Per-event handler (called by SDL_AppEvent)
// ------------------------------------------------------------------

#if DEV_BUILD
/**
 * \brief           Whether F4, F5 and F6 reload or undo the game's code here:
 *                  not in the editor, whose keys are its own, and not for a cart file
 */
static bool prv_reload_keys(const dtr_console_t *con)
{
    return !con->is_editor && !dtr_cart_fs_is_archive(con->cart);
}
#endif

void dtr_console_event(dtr_console_t *con, SDL_Event *event)
{
    switch (event->type) {
        case SDL_EVENT_KEY_DOWN: {
            dtr_key_t key;

            // Copy error to clipboard: Ctrl+C while error overlay is shown
            if (con->runtime->error_active && event->key.scancode == SDL_SCANCODE_C &&
                (event->key.mod & SDL_KMOD_CTRL)) {
                char clip_buf[2048];
                if (con->runtime->error_line > 0) {
                    SDL_snprintf(clip_buf,
                                 sizeof(clip_buf),
                                 "line %d: %s",
                                 con->runtime->error_line,
                                 con->runtime->error_msg);
                } else {
                    SDL_strlcpy(clip_buf, con->runtime->error_msg, sizeof(clip_buf));
                }
                SDL_SetClipboardText(clip_buf);
                break;
            }

#if DEV_BUILD
            // Manual hot-reload: F5 (the editor's keys are its own). A cart
            // file is a finished cart: none of these keys apply to it
            if (event->key.scancode == SDL_SCANCODE_F5 && prv_reload_keys(con)) {
                con->reload = true;
                break;
            }
            // Manual asset-reload: F6
            if (event->key.scancode == SDL_SCANCODE_F6 && prv_reload_keys(con)) {
                SDL_Log("asset-reload: F6 pressed");
                dtr_console_reload_assets(con);
                break;
            }
            // Undo last reload: F4
            if (event->key.scancode == SDL_SCANCODE_F4 && prv_reload_keys(con)) {
                if (con->prev_code != NULL) {
                    // Swap current and previous code, then force a reload
                    char  *tmp_code;
                    size_t tmp_len;

                    tmp_code = con->cart->code;
                    tmp_len  = con->cart->code_len;

                    con->cart->code     = con->prev_code;
                    con->cart->code_len = con->prev_code_len;

                    con->prev_code     = tmp_code;
                    con->prev_code_len = tmp_len;

                    // Write the reverted code to disk so file watch doesn't re-trigger
                    {
                        char full[1024];

                        if (!dtr_cart_fs_resolve(dtr_cart_code_dir(con->cart),
                                                 con->cart->code_path,
                                                 full,
                                                 sizeof(full)) ||
                            !dtr_cart_fs_save_atomic(full, con->cart->code, con->cart->code_len)) {
                            SDL_Log(
                                "hot-reload: undo — failed to write %s: %s", full, SDL_GetError());
                        }
                    }

                    con->reload = true;
                    SDL_Log("hot-reload: undo — reverting to previous code");
                } else {
                    SDL_Log("hot-reload: undo — no previous code available");
                }
                break;
            }
#endif

            key = dtr_key_from_scancode(event->key.scancode);
            if (key != DTR_KEY_NONE) {
                dtr_key_set(con->keys, key, true);
            }
            break;
        }

        case SDL_EVENT_KEY_UP: {
            dtr_key_t key;

            key = dtr_key_from_scancode(event->key.scancode);
            if (key != DTR_KEY_NONE) {
                dtr_key_set(con->keys, key, false);
            }
            break;
        }

        case SDL_EVENT_MOUSE_MOTION:
            con->mouse->x = event->motion.x;
            con->mouse->y = event->motion.y;
            con->mouse->dx += event->motion.xrel;
            con->mouse->dy += event->motion.yrel;
            break;

        case SDL_EVENT_MOUSE_BUTTON_DOWN:
            if (event->button.button >= 1 && event->button.button <= DTR_MOUSE_BTN_COUNT) {
                int idx                      = event->button.button - 1;
                con->mouse->btn_current[idx] = true;
                con->mouse->btn_pressed[idx] = true;
                con->mouse->btn_clicks[idx]  = event->button.clicks;
            }
            break;

        case SDL_EVENT_MOUSE_BUTTON_UP:
            if (event->button.button >= 1 && event->button.button <= DTR_MOUSE_BTN_COUNT) {
                con->mouse->btn_current[event->button.button - 1] = false;
            }
            break;

        case SDL_EVENT_MOUSE_WHEEL:
            con->mouse->wheel_x += event->wheel.x;
            con->mouse->wheel += event->wheel.y;
            break;

        case SDL_EVENT_GAMEPAD_ADDED:
            dtr_gamepad_on_added(con->gamepads, event->gdevice.which);
            break;

        case SDL_EVENT_GAMEPAD_REMOVED:
            dtr_gamepad_on_removed(con->gamepads, event->gdevice.which);
            break;

        case SDL_EVENT_GAMEPAD_BUTTON_DOWN:
            dtr_gamepad_on_button(con->gamepads, event->gbutton.which, event->gbutton.button, true);
            break;

        case SDL_EVENT_GAMEPAD_BUTTON_UP:
            dtr_gamepad_on_button(
                con->gamepads, event->gbutton.which, event->gbutton.button, false);
            break;

        case SDL_EVENT_GAMEPAD_AXIS_MOTION:
            dtr_gamepad_on_axis(
                con->gamepads, event->gaxis.which, event->gaxis.axis, event->gaxis.value);
            break;

        case SDL_EVENT_FINGER_DOWN:
            dtr_touch_on_down(con->touch,
                              (int64_t)event->tfinger.fingerID,
                              event->tfinger.x / (float)con->fb_width,
                              event->tfinger.y / (float)con->fb_height,
                              event->tfinger.pressure);
            break;

        case SDL_EVENT_FINGER_MOTION:
            dtr_touch_on_motion(con->touch,
                                (int64_t)event->tfinger.fingerID,
                                event->tfinger.x / (float)con->fb_width,
                                event->tfinger.y / (float)con->fb_height,
                                event->tfinger.dx / (float)con->fb_width,
                                event->tfinger.dy / (float)con->fb_height,
                                event->tfinger.pressure);
            break;

        case SDL_EVENT_FINGER_UP:
        case SDL_EVENT_FINGER_CANCELED:
            dtr_touch_on_up(con->touch, (int64_t)event->tfinger.fingerID);
            break;

        case SDL_EVENT_WINDOW_FOCUS_LOST:
            dtr_event_emit(con->events, "sys:focus_lost", JS_UNDEFINED);
            break;

        case SDL_EVENT_WINDOW_FOCUS_GAINED:
            dtr_event_emit(con->events, "sys:focus_gained", JS_UNDEFINED);
            break;

        case SDL_EVENT_WINDOW_RESIZED:
            dtr_event_emit(con->events, "sys:resize", JS_UNDEFINED);
            break;

        case SDL_EVENT_TEXT_INPUT:
            if (event->text.text != NULL && !con->held) {
                JSContext *ctx;
                JSValue    payload;

                // Kept for the frame so that ui.textField can read it
                con->text_typed_len = dtr_ui_text_append(con->text_typed,
                                                         con->text_typed_len,
                                                         sizeof(con->text_typed),
                                                         event->text.text);

                ctx     = con->runtime->ctx;
                payload = JS_NewString(ctx, event->text.text);
                // dtr_event_emit takes ownership of payload — do NOT free here
                dtr_event_emit(con->events, "text:input", payload);
            }
            break;

        default:
            break;
    }
}

// ------------------------------------------------------------------
// Per-frame iteration (called by SDL_AppIterate)
// ------------------------------------------------------------------

/**
 * \brief           End-of-frame input bookkeeping: edge state and per-frame deltas
 */
static void prv_end_frame_input(dtr_console_t *con)
{
    dtr_key_update(con->keys, con->delta);
    dtr_mouse_update(con->mouse);
    con->text_typed_len = 0;

    // Reset per-frame mouse deltas after JS has consumed them
    con->mouse->dx      = 0.0f;
    con->mouse->dy      = 0.0f;
    con->mouse->wheel_x = 0.0f;
    con->mouse->wheel   = 0.0f;
    dtr_touch_update(con->touch);
    dtr_gamepad_update(con->gamepads);
}

/**
 * \brief           Drop the presses held for the fixed steps: a step has read them
 */
static void prv_consume_fixed_presses(dtr_console_t *con)
{
    dtr_key_consume_presses(con->keys);
    dtr_input_consume_presses(con->input);
    dtr_mouse_consume_presses(con->mouse);
    dtr_gamepad_consume_presses(con->gamepads);
    dtr_touch_consume_presses(con->touch);
}

/**
 * \brief           Enter or leave the fixed steps: inside them, the btnp-style queries read the
 *                  presses held since the last step rather than this frame's
 */
static void prv_set_fixed_input(dtr_console_t *con, bool fixed)
{
    con->keys->in_fixed_update     = fixed;
    con->input->in_fixed_update    = fixed;
    con->mouse->in_fixed_update    = fixed;
    con->gamepads->in_fixed_update = fixed;
    if (con->touch != NULL) {
        con->touch->in_fixed_update = fixed;
    }
}

/**
 * \brief           A frame the cart does not run (the error screen): still deliver events and
 *                  age the input, so nothing pressed meanwhile reads as new when it runs again
 */
static void prv_idle_frame_input(dtr_console_t *con)
{
    prv_flush_events(con);
    dtr_runtime_drain_jobs(con->runtime);
    dtr_input_update(con->input, con->keys, con->gamepads, con->mouse, con->touch);

    // Nothing ran to read them: a press made now is not new on the first tick after resume
    prv_consume_fixed_presses(con);

#ifdef __APPLE__
    /*
     * No frame will re-inject the W key and clear the flag, and a left-over flag makes the host
     * drop every QUIT (Cmd+Q) for good
     */
    con->mac_cmd_close_frames = 0;
#endif
    prv_end_frame_input(con);
}

// Frame times within 2 ms of whole frames are rounded to them, up to half a second
#define PRV_SNAP_TOLERANCE   0.002f
#define PRV_SNAP_MAX_SECONDS 0.5f

int32_t dtr_console_fixed_steps(float *acc, float delta, float step, int32_t max_steps)
{
    int32_t steps;

    if (!(step > 0.0f)) {
        *acc = 0.0f;
        return 0;
    }
    if (delta > 0.0f) {
        *acc += delta;
    }
    // Nearest whole step, not the floor: the remainder sits half a step from where the count flips
    steps = (int32_t)((*acc / step) + 0.5f);
    if (steps < 0) {
        steps = 0;
    }
    if (steps > max_steps) {
        // Too far behind to catch up: drop the rest rather than run late for frames on end
        *acc = 0.0f;
        return max_steps;
    }
    *acc -= step * (float)steps;
    return steps;
}

void dtr_console_count_frame(dtr_console_t *con)
{
    // A frame with no time (the first) is not one to count by
    if (con->delta <= 0.0f) {
        return;
    }
    con->fps_run_time += con->delta;
    ++con->fps_run_frames;
    if (con->fps_run_time >= 1.0f) {
        con->fps_run        = (float)con->fps_run_frames / con->fps_run_time;
        con->fps_run_time   = 0.0f;
        con->fps_run_frames = 0;
    }
}

float dtr_console_snap_delta(float raw, float rate, float *residue)
{
    float   period;
    float   total;
    float   tolerance;
    float   off;
    int32_t frames;

    if (rate < 1.0f || raw < 0.0f) {
        *residue = 0.0f;
        return raw;
    }
    period    = 1.0f / rate;
    total     = raw + *residue;
    frames    = (int32_t)((total / period) + 0.5f);
    tolerance = PRV_SNAP_TOLERANCE;
    if (tolerance > period * 0.25f) {
        tolerance = period * 0.25f;
    }
    if (frames < 1) {
        frames = 1;
    }
    off = total - (period * (float)frames);
    if (total > PRV_SNAP_MAX_SECONDS || off > tolerance || off < -tolerance) {
        *residue = 0.0f;
        return total;
    }
    *residue = off;
    return period * (float)frames;
}

#if DEV_BUILD
/**
 * \brief           Keep the times of the frame that has just run, in place of the oldest kept
 */
static void prv_log_frame(dtr_console_t *con)
{
    dtr_frame_times_t *log = &con->frame_log[con->frame_count % DTR_CONSOLE_FRAME_LOG];

    log->frame           = con->frame_count;
    log->delta           = con->delta;
    log->fps             = con->fps_run;
    log->fixed_update_ms = con->fixed_update_ms;
    log->update_ms       = con->update_ms;
    log->draw_ms         = con->draw_ms;
    log->marker_count    = 0;
    for (int32_t idx = 0; idx < con->perf_marker_count; ++idx) {
        // One that was begun and not ended has no time yet
        if (con->perf_markers[idx].active) {
            continue;
        }
        SDL_strlcpy(log->markers[log->marker_count].label,
                    con->perf_markers[idx].label,
                    CONSOLE_PERF_LABEL_LEN);
        log->markers[log->marker_count].elapsed_ms = con->perf_markers[idx].elapsed_ms;
        ++log->marker_count;
    }
}

const dtr_frame_times_t *dtr_console_frame(const dtr_console_t *con, uint64_t frame)
{
    const dtr_frame_times_t *log;

    if (con == NULL || frame == 0) {
        return NULL;
    }
    log = &con->frame_log[frame % DTR_CONSOLE_FRAME_LOG];
    return log->frame == frame ? log : NULL;
}
#endif

/** Bytes in a MiB, for the memory the game's code holds */
#define USAGE_MIB (1024.0 * 1024.0)

/*
 * What the game uses of the pools at the end of a frame: tweens, particles and
 * the saved names, and the longest saved value once one may be another. The
 * draw list and refusals are counted where they happen, and memory when asked.
 */
static void prv_count_usage(dtr_console_t *con)
{
    dtr_usage_set(&con->usage, DTR_USAGE_TWEENS, (double)dtr_tween_running(&con->tween));
    if (con->particles != NULL) {
        dtr_usage_set(
            &con->usage, DTR_USAGE_PARTICLES, (double)dtr_particles_count(con->particles));
    }
    if (con->cart != NULL) {
        dtr_usage_set(&con->usage, DTR_USAGE_SAVE_KEYS, (double)con->cart->kv_count);
        if (con->usage_kv != con->cart->kv_edits) {
            con->usage_kv = con->cart->kv_edits;
            dtr_usage_set(
                &con->usage, DTR_USAGE_SAVE_VALUE, (double)dtr_cart_longest_value(con->cart));
        }
    }
}

double dtr_console_usage_limit(const dtr_console_t *con, dtr_usage_key_t key)
{
    switch (key) {
        case DTR_USAGE_DRAW_CMDS:
            return (double)CONSOLE_MAX_DRAW_CMDS;
        case DTR_USAGE_TWEENS:
            return (double)CONSOLE_MAX_TWEENS;
        case DTR_USAGE_PARTICLES:
            return (double)CONSOLE_MAX_PARTICLES;
        case DTR_USAGE_SAVE_KEYS:
            return (double)DTR_CART_MAX_KV;
        case DTR_USAGE_SAVE_VALUE:
            return (double)(DTR_CART_VAL_LEN - 1);
        case DTR_USAGE_HEAP:
            return con->cart != NULL ? (double)con->cart->runtime.mem_limit / USAGE_MIB : 0.0;
        default:
            return 0.0;
    }
}

void dtr_console_measure_heap(dtr_console_t *con)
{
    JSMemoryUsage mem;

    if (con->runtime == NULL || con->runtime->rt == NULL) {
        return;
    }
    JS_ComputeMemoryUsage(con->runtime->rt, &mem);
    dtr_usage_set(&con->usage, DTR_USAGE_HEAP, (double)mem.malloc_size / USAGE_MIB);
}

void dtr_console_iterate(dtr_console_t *con)
{
    uint64_t now;
    float    freq;
    float    max_delta;

    // Anything left over from between frames (events, a pause): one write, not one per call
    dtr_cart_persist_flush(con->cart);

    // Timing
    freq           = (float)SDL_GetPerformanceFrequency();
    now            = SDL_GetPerformanceCounter();
    con->delta     = (float)(now - con->time_prev) / freq;
    con->time_prev = now;
    // Shown on the display's refresh, frames last whole refreshes; else whole target frames
    con->delta =
        dtr_console_snap_delta(con->delta,
                               con->frame_hz > 0.0f ? con->frame_hz : (float)con->target_fps,
                               &con->delta_residue);
    if (con->step_delta > 0.0f) {
        con->delta         = con->step_delta;
        con->step_delta    = 0.0f;
        con->delta_residue = 0.0f;
    }

    /*
     * A hidden tab, a sleep or a reload must not hand the cart the whole gap.
     * The editor keeps wall-clock time: its autosave counts real seconds.
     */
    max_delta = con->fixed_dt * 8.0f;
    if (con->target_fps > 0 && 4.0f / (float)con->target_fps > max_delta) {
        max_delta = 4.0f / (float)con->target_fps;
    }
    if (max_delta < 0.1f) {
        max_delta = 0.1f;
    }
    if (!con->is_editor && con->delta > max_delta) {
        con->delta = max_delta;
    }
    con->time += (double)con->delta;
    dtr_console_count_frame(con);

    // Music timing follows the voices, which play on during an error
    dtr_synth_music_update(con->synth, con->audio, (double)con->delta);

    // The engine's screens are drawn afresh each frame
    dtr_gfx_overlay_clear(con->graphics);

    // Mark start of a new frame
    con->new_frame         = true;
    con->perf_marker_count = 0;

    if (con->runtime->error_active) {
        prv_render_error_overlay(con);
        prv_idle_frame_input(con);

#if DEV_BUILD
        // Keep polling for file changes so auto-reload works during errors
        prv_poll_file_changes(con);
#endif
        return;
    }

#ifdef __APPLE__
    // Re-inject the W key that the macOS menu-close key-up cleared.
    if (con->mac_cmd_close_frames == 2) {
        dtr_key_set(con->keys, DTR_KEY_W, true);
        con->mac_cmd_close_frames = 1;
    }
#endif

    // Event bus flush
    prv_flush_events(con);

    /*
     * Virtual input update — runs BEFORE JS callbacks so that
     * input.btnp() is frame-stable across _fixedUpdate / _update / _draw.
     * Raw key/mouse/gamepad state is already current (set by SDL events).
     */
    dtr_input_update(con->input, con->keys, con->gamepads, con->mouse, con->touch);

    /*
     * JS _fixedUpdate(fixed_dt) — fixed-timestep accumulator loop. With ups equal to fps, a frame
     * that lasts about one step runs exactly one, even where frames alternate long and short
     * (60 fps on a 144 Hz display); at most 8 steps, so a slow frame can't spiral
     */
    {
        uint64_t t0   = SDL_GetPerformanceCounter();
        float    step = con->fixed_dt;
        int32_t  steps;

        steps = dtr_console_fixed_steps(&con->fixed_acc, con->delta, step, 8);

        // A press on a frame with no step waits for the next one; a frame with two reads it once
        dtr_key_latch_presses(con->keys);
        dtr_mouse_latch_presses(con->mouse);
        dtr_gamepad_latch_presses(con->gamepads);
        dtr_touch_latch_presses(con->touch);
        prv_set_fixed_input(con, true);

        for (int32_t tick = 0; tick < steps; ++tick) {
            JSValue fdt_arg;

            // sys.setUps in a step: give back the steps not run, to count at the new size
            if (con->fixed_dt != step) {
                con->fixed_acc += step * (float)(steps - tick);
                break;
            }
            fdt_arg = JS_NewFloat64(con->runtime->ctx, (double)con->fixed_dt);
            dtr_runtime_call_argv(con->runtime, con->runtime->atom_fixed_update, 1, &fdt_arg);
            JS_FreeValue(con->runtime->ctx, fdt_arg);

            // Consume pending presses so the next tick won't see them again
            prv_consume_fixed_presses(con);
        }

        prv_set_fixed_input(con, false);

        con->fixed_update_ms =
            (float)((double)(SDL_GetPerformanceCounter() - t0) / (double)freq * 1000.0);
    }

    // JS _update(dt)
    {
        uint64_t t0     = SDL_GetPerformanceCounter();
        JSValue  dt_arg = JS_NewFloat64(con->runtime->ctx, (double)con->delta);
        dtr_runtime_call_argv(con->runtime, con->runtime->atom_update, 1, &dt_arg);
        JS_FreeValue(con->runtime->ctx, dt_arg);
        con->update_ms =
            (float)((double)(SDL_GetPerformanceCounter() - t0) / (double)freq * 1000.0);
    }

    // JS _draw
    {
        uint64_t t0 = SDL_GetPerformanceCounter();
        dtr_runtime_call(con->runtime, con->runtime->atom_draw);
        con->draw_ms = (float)((double)(SDL_GetPerformanceCounter() - t0) / (double)freq * 1000.0);
    }

#if DEV_BUILD
    // Reload toast overlay
    if (con->reload_toast > 0.0f) {
        dtr_graphics_t *layer = prv_engine_layer(con);

        con->reload_toast -= con->delta;
        if (layer != NULL) {
            char    toast_buf[32];
            int32_t toast_w;
            uint8_t toast_bg;

            if (con->reload_toast_failed) {
                SDL_snprintf(toast_buf, sizeof(toast_buf), "RELOAD FAILED");
                toast_bg = DTR_OVERLAY_RED;
            } else {
                SDL_snprintf(toast_buf, sizeof(toast_buf), "RELOADED (%d)", (int)con->reload_count);
                toast_bg = DTR_OVERLAY_GREEN;
            }
            toast_w = (int32_t)SDL_strlen(toast_buf) * 5 + 3;
            dtr_gfx_rectfill(layer, 0, 0, toast_w, 8, toast_bg);
            dtr_gfx_print(layer, toast_buf, 2, 1, DTR_OVERLAY_BLACK);
        }
    }
#endif

    con->frame_ready = true;

    // Drain microtasks
    dtr_runtime_drain_jobs(con->runtime);

#ifdef __APPLE__
    // Clear the re-injected W press so it doesn't stick.
    if (con->mac_cmd_close_frames == 1) {
        con->keys->current[DTR_KEY_W] = false;
        con->mac_cmd_close_frames     = 0;
    }
#endif

    /*
     * Input update — must happen AFTER JS _update/_draw so that btnp()
     * edge detection (current && !previous) is visible during the frame.
     */
    prv_end_frame_input(con);

    ++con->frame_count;
#if DEV_BUILD
    prv_log_frame(con);
#endif
    prv_count_usage(con);

    // The frame's cart.save/dset/delete calls, written now: a tab may be hidden before the next
    dtr_cart_persist_flush(con->cart);

#if DEV_BUILD
    // Hot-reload: poll JS source directory for changes (every 200 ms)
    prv_poll_file_changes(con);
#endif
}

// ------------------------------------------------------------------
// Holding and stepping (the editor's pause)
// ------------------------------------------------------------------

void dtr_console_set_held(dtr_console_t *con, bool held)
{
    con->held = held;
    dtr_audio_set_held(con->audio, held);
    if (held) {
        return;
    }
    con->time_prev     = SDL_GetPerformanceCounter();
    con->delta_residue = 0.0f;
    con->step_delta    = 0.0f;
    // Nothing ran to read them: a press made during the hold is not new after it
    dtr_input_update(con->input, con->keys, con->gamepads, con->mouse, con->touch);
    prv_consume_fixed_presses(con);
    prv_end_frame_input(con);
}

void dtr_console_held_frame(dtr_console_t *con)
{
#ifdef __APPLE__
    // As in prv_idle_frame_input: a left-over flag makes the host drop every QUIT
    con->mac_cmd_close_frames = 0;
#endif
#if DEV_BUILD
    prv_poll_file_changes(con);
#else
    (void)con;
#endif
}

bool dtr_console_redraw(dtr_console_t *con)
{
    dtr_gfx_overlay_clear(con->graphics);
    if (!con->runtime->error_active) {
        prv_flush_events(con);
    }
    if (!con->runtime->error_active) {
        dtr_runtime_call(con->runtime, con->runtime->atom_draw);
        dtr_runtime_drain_jobs(con->runtime);
    }
    return !con->runtime->error_active;
}

void dtr_console_step(dtr_console_t *con)
{
    con->step_delta = 1.0f / (float)(con->target_fps > 0 ? con->target_fps : CONSOLE_TARGET_FPS);
}

// ------------------------------------------------------------------
// Hot reload (JS only)
// ------------------------------------------------------------------

bool dtr_console_reload(dtr_console_t *con)
{
    char          *saved_json = NULL;
    char          *new_code   = NULL;
    size_t         new_len    = 0;
    dtr_runtime_t *new_rt     = NULL;
    uint64_t       t_start;

    dtr_event_bus_t *old_events;
    dtr_event_bus_t *staged_bus;
    bool             eval_ok;

    // Camera / draw state snapshot
    int32_t  saved_cam_x    = 0;
    int32_t  saved_cam_y    = 0;
    double   saved_follow_x = 0.0;
    double   saved_follow_y = 0.0;
    uint8_t  saved_color    = 0;
    int32_t  saved_clip_x   = 0;
    int32_t  saved_clip_y   = 0;
    int32_t  saved_clip_w   = 0;
    int32_t  saved_clip_h   = 0;
    int32_t  saved_cursor_x = 0;
    int32_t  saved_cursor_y = 0;
    uint16_t saved_fill_pat = 0;

    // Fixed-update accumulator snapshot
    float saved_fixed_acc = 0.0f;

    // Tween pool snapshot: tells which tweens the new code started, if it fails to load
    dtr_tween_t saved_tween;

    // Palette state snapshot
    uint8_t saved_draw_pal[CONSOLE_PALETTE_SIZE];
    uint8_t saved_screen_pal[CONSOLE_PALETTE_SIZE];
    bool    saved_transparent[CONSOLE_PALETTE_SIZE];

    // The texture of dtr_gfx_tline, and where the light on it comes from
    dtr_tex_t   saved_tex   = {0};
    dtr_light_t saved_light = {0};

    // Custom font snapshot
    dtr_custom_font_t saved_custom_font = {0};
    dtr_font_family_t saved_font_family = DTR_FONT_FAMILY_MAVEE_MONO;
    dtr_font_size_t   saved_font_size   = DTR_FONT_SIZE_XS;
    uint8_t           saved_font_style  = 0;

    // The cart's font by its name: the new code may reload the fonts as it loads
    char saved_cart_font[DTR_CART_FONT_NAME] = "";

    if (con == NULL) {
        return false;
    }

    t_start = SDL_GetPerformanceCounter();

    // ---- 1. Read new JS source from disk (before destroying anything) ----
    new_code =
        (char *)dtr_cart_fs_load(con->cart, DTR_CART_FS_CODE, con->cart->code_path, &new_len);
    if (new_code == NULL) {
        prv_reload_note(con, true, "Code reload failed: cannot read %s", con->cart->code_path);
#if DEV_BUILD
        prv_refresh_code_mtime(con); // one save, one attempt
        con->reload_toast        = 1.5f;
        con->reload_toast_failed = true;
#endif
        return false;
    }

    // ---- 2. Call _save() to capture game state (optional) ----
    if (con->runtime != NULL && con->runtime->ctx != NULL && !con->runtime->error_active) {
        JSValue global;
        JSValue func;

        global = JS_GetGlobalObject(con->runtime->ctx);
        // Timed from the lookup: _save may be a getter
        dtr_runtime_watch_begin(con->runtime);
        func = JS_GetProperty(con->runtime->ctx, global, con->runtime->atom_save);

        if (JS_IsFunction(con->runtime->ctx, func)) {
            JSValue result;

            result = JS_Call(con->runtime->ctx, func, global, 0, NULL);
            if (JS_IsException(result)) {
                SDL_Log("hot-reload: _save() threw an exception, state not preserved");
            } else if (!JS_IsUndefined(result)) {
                JSValue json_val;
                JSValue stringify;
                JSValue json_obj;

                json_obj  = JS_GetPropertyStr(con->runtime->ctx, global, "JSON");
                stringify = JS_GetPropertyStr(con->runtime->ctx, json_obj, "stringify");
                json_val  = JS_Call(con->runtime->ctx, stringify, json_obj, 1, &result);

                if (JS_IsString(json_val)) {
                    const char *str;
                    str = JS_ToCString(con->runtime->ctx, json_val);
                    if (str != NULL) {
                        saved_json = SDL_strdup(str);
                        JS_FreeCString(con->runtime->ctx, str);
                    }
                }

                JS_FreeValue(con->runtime->ctx, json_val);
                JS_FreeValue(con->runtime->ctx, stringify);
                JS_FreeValue(con->runtime->ctx, json_obj);
            }
            JS_FreeValue(con->runtime->ctx, result);
        }
        dtr_runtime_watch_end(con->runtime);
        // What the getter, _save or JSON.stringify threw is not left for a later call
        if (JS_HasException(con->runtime->ctx)) {
            JS_FreeValue(con->runtime->ctx, JS_GetException(con->runtime->ctx));
        }

        JS_FreeValue(con->runtime->ctx, func);
        JS_FreeValue(con->runtime->ctx, global);
    }

    // ---- 2b. Snapshot camera / draw state ----
    if (con->graphics != NULL) {
        saved_cam_x    = con->graphics->camera_x;
        saved_cam_y    = con->graphics->camera_y;
        saved_follow_x = con->graphics->follow_x;
        saved_follow_y = con->graphics->follow_y;
        saved_color    = con->graphics->color;
        saved_clip_x   = con->graphics->clip_x;
        saved_clip_y   = con->graphics->clip_y;
        saved_clip_w   = con->graphics->clip_w;
        saved_clip_h   = con->graphics->clip_h;
        saved_cursor_x = con->graphics->cursor_x;
        saved_cursor_y = con->graphics->cursor_y;
        saved_fill_pat = con->graphics->fill_pattern;
        SDL_memcpy(saved_draw_pal, con->graphics->draw_pal, sizeof(saved_draw_pal));
        SDL_memcpy(saved_screen_pal, con->graphics->screen_pal, sizeof(saved_screen_pal));
        SDL_memcpy(saved_transparent, con->graphics->transparent, sizeof(saved_transparent));
        saved_tex         = con->graphics->tex;
        saved_light       = con->graphics->light;
        saved_custom_font = con->graphics->custom_font;
        saved_font_family = con->graphics->font_family;
        saved_font_size   = con->graphics->font_size;
        saved_font_style  = con->graphics->font_style;
        if (con->graphics->cart_font != NULL) {
            SDL_strlcpy(saved_cart_font, con->graphics->cart_font->name, sizeof(saved_cart_font));
        }
    }

    // ---- 2c. Snapshot fixed-update accumulator ----
    saved_fixed_acc = con->fixed_acc;

    // ---- 2d. Snapshot tween pool ----
    saved_tween = con->tween;

    // ---- 3. Create new runtime in temporary ----
    new_rt = dtr_runtime_create(con,
                                (int32_t)(con->cart->runtime.mem_limit / (1024u * 1024u)),
                                (int32_t)(con->cart->runtime.stack_limit / 1024u));
    if (new_rt == NULL) {
        prv_reload_note(con, true, "Code reload failed: no memory for a new runtime");
        SDL_free(new_code);
        SDL_free(saved_json);
#if DEV_BUILD
        prv_refresh_code_mtime(con);
        con->reload_toast        = 1.5f;
        con->reload_toast_failed = true;
#endif
        return false;
    }

    // ---- 4. Register APIs and evaluate new code on temp runtime ----
    dtr_api_register_all(new_rt);

    /*
     * The new code runs against a staging bus bound to the new context, so the
     * handlers it registers at top level belong to the new runtime. The live bus
     * (old context) is swapped back before anything else touches it.
     */
    old_events = con->events;
    staged_bus = dtr_event_create(new_rt->ctx);
    eval_ok    = false;
    if (staged_bus != NULL) {
        // Handles stay unique across the swap: old code may keep a handle through _save
        staged_bus->next_handle = old_events->next_handle;
        con->events             = staged_bus;
        eval_ok                 = dtr_runtime_eval(new_rt, new_code, new_len, con->cart->code_path);
        con->events             = old_events;
    }

    if (!eval_ok) {
        if (staged_bus == NULL) {
            prv_reload_note(con, true, "Code reload failed: no memory for a staging bus");
        } else {
            prv_reload_note(con, true, "Code reload failed: the game keeps running its old code");
        }
        // Tweens the failed code started go with it; what it did to the others stays
        dtr_tween_drop_since(&con->tween, &saved_tween);
        // Free the staged handlers with the context that owns them
        dtr_event_destroy(staged_bus);
        dtr_api_release_runtime(new_rt);
        dtr_runtime_destroy(new_rt);
        SDL_free(new_code);
        SDL_free(saved_json);
#if DEV_BUILD
        prv_refresh_code_mtime(con); // one save, one attempt
        con->reload_toast        = 1.5f;
        con->reload_toast_failed = true;
#endif
        // Old runtime + events stay intact; engine keeps running
        return false;
    }

    // ---- 5. Eval succeeded — commit: tear down old runtime, keep event bus ----
    if (con->events != NULL && con->runtime != NULL && con->runtime->ctx != NULL) {
        dtr_event_emit(con->events, "sys:cart_unload", JS_UNDEFINED);
        prv_flush_events(con);
    }

    dtr_event_clear(con->events, new_rt->ctx);
    dtr_event_adopt(con->events, staged_bus);
    dtr_cart_rebind_ctx(con->cart, new_rt->ctx);
    dtr_api_release_runtime(con->runtime);
    dtr_runtime_destroy(con->runtime);

    // Stash previous code for undo
#if DEV_BUILD
    SDL_free(con->prev_code);
    con->prev_code     = con->cart->code; // transfer ownership
    con->prev_code_len = con->cart->code_len;
#else
    SDL_free(con->cart->code);
#endif

    // Replace cart code buffer
    con->cart->code     = new_code;
    con->cart->code_len = new_len;

    // Install new runtime
    con->runtime   = new_rt;
    con->cart->ctx = con->runtime->ctx;

    // ---- 6. Call _restore(state) if we have saved state ----
    if (saved_json != NULL) {
        JSValue global;
        JSValue func;

        global = JS_GetGlobalObject(con->runtime->ctx);
        // Timed from the lookup: _restore may be a getter
        dtr_runtime_watch_begin(con->runtime);
        func = JS_GetProperty(con->runtime->ctx, global, con->runtime->atom_restore);

        if (JS_IsFunction(con->runtime->ctx, func)) {
            JSValue parsed;
            JSValue json_obj;
            JSValue parse_fn;

            json_obj = JS_GetPropertyStr(con->runtime->ctx, global, "JSON");
            parse_fn = JS_GetPropertyStr(con->runtime->ctx, json_obj, "parse");
            {
                JSValue json_str;

                json_str = JS_NewString(con->runtime->ctx, saved_json);
                parsed   = JS_Call(con->runtime->ctx, parse_fn, json_obj, 1, &json_str);
                JS_FreeValue(con->runtime->ctx, json_str);
            }

            if (!JS_IsException(parsed)) {
                JSValue res;

                res = JS_Call(con->runtime->ctx, func, global, 1, &parsed);
                if (JS_IsException(res)) {
                    SDL_Log("hot-reload: _restore() threw an exception");
                }
                JS_FreeValue(con->runtime->ctx, res);
            }

            JS_FreeValue(con->runtime->ctx, parsed);
            JS_FreeValue(con->runtime->ctx, parse_fn);
            JS_FreeValue(con->runtime->ctx, json_obj);
        }
        dtr_runtime_watch_end(con->runtime);
        // What the getter, JSON.parse or _restore threw is not left for a later call
        if (JS_HasException(con->runtime->ctx)) {
            JS_FreeValue(con->runtime->ctx, JS_GetException(con->runtime->ctx));
        }

        JS_FreeValue(con->runtime->ctx, func);
        JS_FreeValue(con->runtime->ctx, global);
        SDL_free(saved_json);
    }

    // ---- 6b. Restore camera / draw state ----
    if (con->graphics != NULL) {
        con->graphics->camera_x     = saved_cam_x;
        con->graphics->camera_y     = saved_cam_y;
        con->graphics->follow_x     = saved_follow_x;
        con->graphics->follow_y     = saved_follow_y;
        con->graphics->color        = saved_color;
        con->graphics->clip_x       = saved_clip_x;
        con->graphics->clip_y       = saved_clip_y;
        con->graphics->clip_w       = saved_clip_w;
        con->graphics->clip_h       = saved_clip_h;
        con->graphics->tex          = saved_tex;
        con->graphics->light        = saved_light;
        con->graphics->cursor_x     = saved_cursor_x;
        con->graphics->cursor_y     = saved_cursor_y;
        con->graphics->fill_pattern = saved_fill_pat;
        SDL_memcpy(con->graphics->draw_pal, saved_draw_pal, sizeof(saved_draw_pal));
        SDL_memcpy(con->graphics->screen_pal, saved_screen_pal, sizeof(saved_screen_pal));
        SDL_memcpy(con->graphics->transparent, saved_transparent, sizeof(saved_transparent));
        dtr_gfx_pal_sync(con->graphics);
        con->graphics->font_family = saved_font_family;
        con->graphics->font_size   = saved_font_size;
        con->graphics->font_style  = saved_font_style;
        con->graphics->cart_font   = NULL;
        if (saved_cart_font[0] != '\0' &&
            !dtr_gfx_cart_font(con->graphics,
                               dtr_gfx_find_font(con->graphics, saved_cart_font),
                               saved_font_style)) {
            dtr_gfx_font_reset(con->graphics);
        }
        con->graphics->custom_font = saved_custom_font;

        // Reset draw list in case reload hit mid-batch; new code may overflow it again
        con->graphics->draw_list.active  = false;
        con->graphics->draw_list.count   = 0;
        con->graphics->draw_list.dropped = 0;
        con->graphics->draw_list.warned  = false;
    }

    // ---- 6c. Restore fixed-update accumulator ----
    con->fixed_acc = saved_fixed_acc;

    /*
     * ---- 6d. The tween pool is left as it is: nothing in a reload clears it,
     * so tweens in flight carry on, beside those the new code started at top
     * level or in _restore (their handles stay good). Only its warning is
     * given again, for the new code.
     */
    con->tween.warned = false;

    // ---- 6d2. The new code is told again of values not saved, and of calls made the old way ----
    con->cart->save_warned = false;
    con->old_calls         = 0;

    // ---- 6d3. The new code's peaks are its own: the most starts again from now ----
    dtr_usage_restart(&con->usage);
    // The memory measured was the old code's: the new code's is measured when asked
    con->usage.counts[DTR_USAGE_HEAP].now  = 0.0;
    con->usage.counts[DTR_USAGE_HEAP].most = 0.0;

    /*
     * ---- 6e. Particle pool already survives — it's heap-allocated and the
     * runtime swap doesn't touch it.  Nothing to do. ----
     */

    // ---- 7. Call _init() ----
    dtr_runtime_call(con->runtime, con->runtime->atom_init);

    // ---- 8. Fire sys:cart_load ----
    dtr_event_emit(con->events, "sys:cart_load", JS_UNDEFINED);
    prv_flush_events(con);

    // ---- 9. Update watch mtime ----

#if DEV_BUILD
    {
        prv_refresh_watch_mtimes(con);
    }
#endif

    // The reload's own cost is not a frame
    con->time_prev = SDL_GetPerformanceCounter();

    // ---- 10. Log result with timing ----
    {
        uint64_t t_end;
        double   elapsed_ms;

        t_end      = SDL_GetPerformanceCounter();
        elapsed_ms = (double)(t_end - t_start) / (double)SDL_GetPerformanceFrequency() * 1000.0;
        prv_reload_note(con, false, "Code reloaded in %.0f ms", elapsed_ms);
    }

#if DEV_BUILD
    ++con->reload_count;
    con->reload_toast        = 1.0f; // show "RELOADED" for 1 second
    con->reload_toast_failed = false;
#endif

    return true;
}

// ------------------------------------------------------------------
// Destroy
// ------------------------------------------------------------------

void dtr_console_destroy(dtr_console_t *con)
{
    if (con == NULL) {
        return;
    }

    // Fire sys:quit before any cleanup
    if (con->events != NULL && con->runtime != NULL && con->runtime->ctx != NULL) {
        dtr_event_emit(con->events, "sys:quit", JS_UNDEFINED);
        prv_flush_events(con);
    }

    // Fire sys:cart_unload
    if (con->events != NULL && con->runtime != NULL && con->runtime->ctx != NULL) {
        dtr_event_emit(con->events, "sys:cart_unload", JS_UNDEFINED);
        prv_flush_events(con);
    }

    // Persist before teardown: only what the cart changed (a save that did not load stays)
    if (!con->is_editor) {
        dtr_cart_persist_close(con->cart);
    }

    prv_console_cleanup(con);
}

// ------------------------------------------------------------------
// Internal: load cart assets
// ------------------------------------------------------------------

/**
 * \brief           Read a map in the editor's map.json format, named for slot \p idx
 * \param[in]       path: Relative to the cart
 * \return          The level, or NULL if it could not be read or parsed
 */
static dtr_map_level_t *prv_parse_map_file(dtr_console_t *con, const char *path, int32_t idx)
{
    char            *json;
    size_t           len;
    dtr_map_level_t *level;

    json = (char *)dtr_cart_fs_load(con->cart, DTR_CART_FS_CART, path, &len);
    if (json == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot read map: %s", path);
        return NULL;
    }
    level = NULL;
    if (!dtr_map_json_parse(con->runtime->ctx, json, len, &level)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected map: %s", path);
        level = NULL;
    } else if (dtr_cart_map_tile_bytes(con->cart, idx) + dtr_map_level_tile_bytes(level) >
               DTR_MAP_TILE_BUDGET) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected map (too much tile data): %s", path);
        dtr_map_level_destroy(level, con->runtime->ctx);
        level = NULL;
    } else if (level->name[0] == '\0') {
        SDL_snprintf(level->name, sizeof(level->name), "map_%d", (int)idx);
    }
    SDL_free(json);
    return level;
}

/**
 * \brief           Read a 3D scene, named for slot \p idx if its file has no name for it
 * \return          The scene, or NULL, with a log message, if it could not be read or parsed
 */
static dtr_scene_t *prv_parse_scene_file(dtr_console_t *con, const char *path, int32_t idx)
{
    char        *json;
    size_t       len;
    dtr_scene_t *scene;

    json = (char *)dtr_cart_fs_load(con->cart, DTR_CART_FS_CART, path, &len);
    if (json == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot read scene: %s", path);
        return NULL;
    }
    scene = NULL;
    if (!dtr_scene_json_parse(con->runtime->ctx, json, len, &scene)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected scene: %s", path);
    } else if (scene->name[0] == '\0') {
        SDL_snprintf(scene->name, sizeof(scene->name), "scene_%d", (int)idx);
    }
    SDL_free(json);
    return scene;
}

/**
 * \brief           Load the cart's synth SFX bank or music patterns
 *
 * A file that cannot be read or parsed is skipped with a log message, and
 * whatever the synth already holds stays.
 */
static void prv_load_synth_file(dtr_console_t *con, const char *src, bool music)
{
    const char       *path = src;
    char             *json;
    size_t            len;
    void             *out;
    dtr_synth_name_t *names;
    dtr_synth_waves_t waves;
    bool              loaded;

    if (src[0] == '\0') {
        return;
    }
    json = (char *)dtr_cart_fs_load(con->cart, DTR_CART_FS_CART, src, &len);
    if (json == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot read %s", path);
        return;
    }

    loaded = false;
    if (music) {
        out   = DTR_MALLOC(sizeof(dtr_synth_pattern_t) * DTR_SYNTH_MAX_PATTERNS);
        names = DTR_MALLOC(sizeof(dtr_synth_name_t) * DTR_SYNTH_MAX_PATTERNS);
        if (out != NULL && names != NULL &&
            dtr_synth_json_parse_music(
                con->runtime->ctx, json, len, (dtr_synth_pattern_t *)out, names)) {
            dtr_synth_api_load_music(con->synth, (const dtr_synth_pattern_t *)out, names);
            loaded = true;
        }
    } else {
        out   = DTR_MALLOC(sizeof(dtr_synth_sfx_t) * DTR_SYNTH_MAX_SFX);
        names = DTR_MALLOC(sizeof(dtr_synth_name_t) * DTR_SYNTH_MAX_SFX);
        if (out != NULL && names != NULL &&
            dtr_synth_json_parse_sfx(
                con->runtime->ctx, json, len, (dtr_synth_sfx_t *)out, &waves, names)) {
            dtr_synth_api_load_sfx(con->synth, (const dtr_synth_sfx_t *)out, &waves, names);
            loaded = true;
        }
    }
    if (!loaded) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected %s", path);
    }
    DTR_FREE(names);
    DTR_FREE(out);
    SDL_free(json);
}

/**
 * \brief           Load the cart's palette.hex (display.palette), if it names one
 *
 * A file that cannot be read or parsed is skipped with a log message, and the
 * palette stays as it was.
 */
static void prv_load_palette(dtr_console_t *con)
{
    const char *path = con->cart->palette_path;
    char       *text;
    size_t      len;

    if (path[0] == '\0') {
        return;
    }
    text = (char *)dtr_cart_fs_load(con->cart, DTR_CART_FS_CART, path, &len);
    if (text == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot read %s", path);
        return;
    }
    if (!dtr_gfx_load_palette_hex(con->graphics, text, len)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "Rejected %s: expected 1 to %d lines of rrggbb",
                     path,
                     CONSOLE_PALETTE_SIZE);
    }
    SDL_free(text);
}

/** Load the sprites' flags cart.json names; a file that is wrong leaves every flag clear. */
static void prv_load_flags(dtr_console_t *con)
{
    const char *path = con->cart->sprite_flags_path;
    char       *text;
    size_t      len;

    if (path[0] == '\0') {
        return;
    }
    text = (char *)dtr_cart_fs_load(con->cart, DTR_CART_FS_CART, path, &len);
    if (text == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot read %s", path);
        return;
    }
    if (!dtr_gfx_load_flags_hex(con->graphics, text, len)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "Rejected %s: expected 4 hex digits for each of %d or %d sprites",
                     path,
                     DTR_FLAGS_SHORT,
                     CONSOLE_MAX_SPRITES);
    }
    SDL_free(text);
}

/**
 * \brief           Load the sprite sheet cart.json names, from PNG or hex
 * \return          false if there is none or it could not be read
 */
static bool prv_load_sheet(dtr_console_t *con)
{
    dtr_cart_t *cart = con->cart;
    size_t      path_len;
    size_t      len;
    void       *data;
    int32_t     w;
    int32_t     h;

    if (cart->sprite_sheet_path[0] == '\0') {
        return false;
    }
    // A sheet that can't be read leaves no image behind from the last one
    DTR_FREE(cart->sprite_rgba);
    cart->sprite_rgba   = NULL;
    cart->sprite_rgba_w = 0;
    cart->sprite_rgba_h = 0;
    data                = dtr_cart_fs_load(cart, DTR_CART_FS_CART, cart->sprite_sheet_path, &len);
    if (data == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot read %s", cart->sprite_sheet_path);
        return false;
    }
    path_len = SDL_strlen(cart->sprite_sheet_path);

    if (path_len > 4 && SDL_strcasecmp(cart->sprite_sheet_path + path_len - 4, ".hex") == 0) {
        // Hex-encoded palette-indexed sheet
        bool loaded;

        loaded = dtr_gfx_load_sheet_hex(con->graphics,
                                        (const char *)data,
                                        len,
                                        cart->sprites.sheet_w,
                                        cart->sprites.sheet_h,
                                        cart->sprites.tile_w,
                                        cart->sprites.tile_h);
        SDL_free(data);
        if (!loaded) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                         "Rejected %s: expected 2 hex digits a pixel, in rows of one length, "
                         "at most %d by %d pixels",
                         cart->sprite_sheet_path,
                         DTR_SHEET_MAX_DIM,
                         DTR_SHEET_MAX_DIM);
        }
        return loaded;
    }

    // PNG → RGBA → quantise to palette sheet
    w                 = 0;
    h                 = 0;
    cart->sprite_rgba = dtr_import_png_mem(data, len, &w, &h);
    SDL_free(data);
    cart->sprite_rgba_w = w;
    cart->sprite_rgba_h = h;
    if (cart->sprite_rgba == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "Rejected %s: expected a PNG of 8 bits a channel or less, at most %d by %d "
                     "pixels",
                     cart->sprite_sheet_path,
                     DTR_SHEET_MAX_DIM,
                     DTR_SHEET_MAX_DIM);
        return false;
    }
    return dtr_gfx_load_sheet(con->graphics,
                              cart->sprite_rgba,
                              cart->sprite_rgba_w,
                              cart->sprite_rgba_h,
                              cart->sprites.tile_w,
                              cart->sprites.tile_h);
}

/** Whether one of the first \p count fonts has the name of the one after them */
static bool prv_font_name_used(const dtr_cart_font_t *fonts, int32_t count)
{
    for (int32_t idx = 0; idx < count; ++idx) {
        if (SDL_strcmp(fonts[idx].name, fonts[count].name) == 0) {
            return true;
        }
    }
    return false;
}

/** Free a list of fonts, those that were never filled in too */
static void prv_free_fonts(dtr_cart_font_t *fonts, int32_t count)
{
    if (fonts == NULL) {
        return;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        dtr_gfx_font_free(&fonts[idx]);
    }
    DTR_FREE(fonts);
}

/** Take over the font that a file gave before, now that it cannot be loaded; false without one */
static bool prv_keep_old_font(const dtr_graphics_t *gfx, const char *path, dtr_cart_font_t *font)
{
    for (int32_t idx = 0; idx < gfx->font_count; ++idx) {
        if (SDL_strcmp(gfx->fonts[idx].file, path) == 0) {
            dtr_gfx_font_share(font, &gfx->fonts[idx]);
            return true;
        }
    }
    return false;
}

/**
 * \brief           Load the fonts that cart.json lists, in place of those there are
 *
 * A file that is not there, or cannot be parsed, or whose name another font
 * has, is skipped with a log message. One that cannot be parsed leaves the
 * font that it gave before, so that a mistake in it does not stop the game.
 * \param[out]      loaded: Whether each of the files was loaded, or NULL
 */
static void prv_load_fonts(dtr_console_t *con, bool *loaded)
{
    const dtr_cart_t *cart  = con->cart;
    dtr_cart_font_t  *fonts = NULL;
    int32_t           count = 0;

    if (cart->font_count > 0) {
        fonts = DTR_CALLOC((size_t)cart->font_count, sizeof(*fonts));
        if (fonts == NULL) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Out of memory loading the fonts");
            return;
        }
    }
    for (int32_t idx = 0; idx < cart->font_count; ++idx) {
        const char *path = cart->font_paths[idx];
        char       *json;
        size_t      len;
        bool        valid;

        json = (char *)dtr_cart_fs_load(cart, DTR_CART_FS_CART, path, &len);
        if (json == NULL) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Cannot read font: %s", path);
            continue;
        }
        valid = dtr_font_json_parse(con->runtime->ctx, json, len, path, &fonts[count]);
        SDL_free(json);
        SDL_strlcpy(fonts[count].file, path, sizeof(fonts[count].file));
        if (valid && prv_font_name_used(fonts, count)) {
            SDL_Log("%s: another font is named '%s' too", path, fonts[count].name);
            valid = false;
        }
        if (loaded != NULL) {
            loaded[idx] = valid;
        }
        if (!valid) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected font: %s", path);
        }
        if (valid || (prv_keep_old_font(con->graphics, path, &fonts[count]) &&
                      !prv_font_name_used(fonts, count))) {
            ++count;
        } else {
            // The next file is read into the same place
            dtr_gfx_font_free(&fonts[count]);
        }
    }
    if (!dtr_gfx_set_fonts(con->graphics, fonts, count)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Out of memory loading the fonts");
    }
    prv_free_fonts(fonts, cart->font_count);
}

static bool prv_load_cart_assets(dtr_console_t *con)
{
    dtr_cart_t *cart;

    cart = con->cart;

    // Palette first, so a PNG sprite sheet is quantised to it
    prv_load_palette(con);

    // Sprites: load sheet from PNG or hex file
    (void)prv_load_sheet(con);

    prv_load_flags(con);

    // Maps: the editor's map.json format
    for (int32_t idx = 0; idx < cart->map_count; ++idx) {
        const char *src;
        size_t      src_len;

        src     = cart->map_paths[idx];
        src_len = SDL_strlen(src);

        if (src_len > 5 && SDL_strcmp(src + src_len - 5, ".json") == 0) {
            con->cart->maps[idx] = prv_parse_map_file(con, src, idx);
        } else {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Unsupported map format: %s", src);
        }
    }

    for (int32_t idx = 0; idx < cart->scene_count; ++idx) {
        cart->scenes[idx] = prv_parse_scene_file(con, cart->scene_paths[idx], idx);
    }

    prv_load_fonts(con, NULL);

    // Synth SFX bank and music: the editor's sfx.json and music.json
    prv_load_synth_file(con, cart->synth_sfx_path, false);
    prv_load_synth_file(con, cart->synth_music_path, true);

    // JS source code
    if (cart->code == NULL && cart->code_path[0] != '\0') {
        size_t len;

        cart->code = (char *)dtr_cart_fs_load(cart, DTR_CART_FS_CODE, cart->code_path, &len);
        if (cart->code != NULL) {
            cart->code_len = len;
        } else {
            SDL_Log("Failed to load code: %s", cart->code_path);
        }
    }

    return true;
}

// ------------------------------------------------------------------
// Asset hot reload
// ------------------------------------------------------------------

bool dtr_console_reload_assets(dtr_console_t *con)
{
    uint64_t t_start;
    uint64_t t_end;
    double   elapsed_ms;
    uint8_t  color;

    if (con == NULL || con->cart == NULL) {
        return false;
    }

    t_start = SDL_GetPerformanceCounter();

    // Stop the music and sound effects: the synth bank may change under them
    dtr_synth_music_stop(con->synth);
    dtr_synth_sfx_stop(con->synth, -1);

    // Free existing map data to avoid leaks
    for (int32_t idx = 0; idx < con->cart->map_count; ++idx) {
        dtr_cart_free_map(con->cart, idx);
    }
    for (int32_t idx = 0; idx < con->cart->scene_count; ++idx) {
        dtr_cart_free_scene(con->cart, idx);
    }

    // A reloaded palette must not change the colour the cart is drawing with
    color = con->graphics->color;
    prv_load_cart_assets(con);
    con->graphics->color = color;
    ++con->assets_loaded;

#if DEV_BUILD
    prv_refresh_watch_mtimes(con);
#endif

    t_end      = SDL_GetPerformanceCounter();
    elapsed_ms = (double)(t_end - t_start) / (double)SDL_GetPerformanceFrequency() * 1000.0;
    SDL_Log("asset-reload: success (%.1f ms)", elapsed_ms);

    if (con->events != NULL) {
        dtr_event_emit(con->events, "sys:assets_reloaded", JS_UNDEFINED);
        prv_flush_events(con);
    }

    return true;
}

bool dtr_console_reload_sheet(dtr_console_t *con, const char *path)
{
    if (con == NULL || con->cart == NULL) {
        return false;
    }
    if (path != NULL) {
        if (!dtr_cart_fs_path_ok(path) ||
            SDL_strlen(path) >= sizeof(con->cart->sprite_sheet_path)) {
            return false;
        }
        SDL_strlcpy(con->cart->sprite_sheet_path, path, sizeof(con->cart->sprite_sheet_path));
    }
    return prv_load_sheet(con);
}

void dtr_console_reload_fonts(dtr_console_t *con, bool *loaded)
{
    if (con != NULL && con->cart != NULL) {
        prv_load_fonts(con, loaded);
    }
}

bool dtr_console_set_font(dtr_console_t *con, const char *path, const char *json, size_t len)
{
    const dtr_cart_t *cart;
    dtr_cart_font_t  *fonts;
    int32_t           count = 0;
    bool              taken = false;
    bool              set   = false;

    if (con == NULL || con->cart == NULL || path == NULL || con->cart->font_count <= 0) {
        return false;
    }
    cart  = con->cart;
    fonts = DTR_CALLOC((size_t)cart->font_count, sizeof(*fonts));
    if (fonts == NULL) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Out of memory setting a font");
        return false;
    }
    // The fonts stay in the order of cart.json, as when they are all loaded
    for (int32_t idx = 0; idx < cart->font_count && !taken; ++idx) {
        const char *file = cart->font_paths[idx];

        if (SDL_strcmp(file, path) == 0 && !set) {
            set   = dtr_font_json_parse(con->runtime->ctx, json, len, path, &fonts[count]);
            taken = !set;
            SDL_strlcpy(fonts[count].file, path, sizeof(fonts[count].file));
        } else if (!prv_keep_old_font(con->graphics, file, &fonts[count])) {
            continue;
        }
        taken = taken || prv_font_name_used(fonts, count);
        ++count;
    }
    set = set && !taken && dtr_gfx_set_fonts(con->graphics, fonts, count);
    prv_free_fonts(fonts, cart->font_count);
    return set;
}

bool dtr_console_reload_map(dtr_console_t *con, const char *path, int32_t slot)
{
    dtr_map_level_t *level;

    if (con == NULL || con->cart == NULL || path == NULL || !dtr_cart_fs_path_ok(path)) {
        return false;
    }
    if (slot < 0 || slot >= DTR_CART_MAX_MAPS) {
        return false;
    }
    // The map in use stays if the file cannot be read
    level = prv_parse_map_file(con, path, slot);
    if (level == NULL) {
        return false;
    }
    if (con->cart->map_count == 0) {
        con->cart->current_map = 0;
    }
    if (slot < con->cart->map_count) {
        dtr_cart_free_map(con->cart, slot);
    } else {
        // The slots between have no map, as ones whose file could not be read
        con->cart->map_count = slot + 1;
    }
    con->cart->maps[slot] = level;
    return true;
}

bool dtr_console_remove_map(dtr_console_t *con, int32_t slot)
{
    dtr_cart_t *cart;

    if (con == NULL || con->cart == NULL) {
        return false;
    }
    cart = con->cart;
    // A cart keeps one map at least, for the calls that work on the map in use
    if (slot < 0 || slot >= cart->map_count || cart->map_count < 2) {
        return false;
    }
    dtr_cart_free_map(cart, slot);
    for (int32_t idx = slot; idx < cart->map_count - 1; ++idx) {
        cart->maps[idx] = cart->maps[idx + 1];
    }
    --cart->map_count;
    cart->maps[cart->map_count] = NULL;
    // The map in use stays in use; when it is the one removed, the next is, or the last
    if (cart->current_map > slot || cart->current_map >= cart->map_count) {
        --cart->current_map;
    }
    return true;
}

bool dtr_console_reload_scene(dtr_console_t *con, const char *path, int32_t slot)
{
    dtr_scene_t *scene;

    if (con == NULL || con->cart == NULL || path == NULL || !dtr_cart_fs_path_ok(path) ||
        slot < 0 || slot >= CONSOLE_MAX_SCENES) {
        return false;
    }
    // The scene in use stays if the file cannot be read
    scene = prv_parse_scene_file(con, path, slot);
    if (scene == NULL) {
        return false;
    }
    dtr_cart_free_scene(con->cart, slot);
    con->cart->scene_count  = SDL_max(con->cart->scene_count, slot + 1);
    con->cart->scenes[slot] = scene;
    return true;
}

bool dtr_console_remove_scene(dtr_console_t *con, int32_t slot)
{
    dtr_cart_t *cart;

    if (con == NULL || con->cart == NULL || slot < 0 || slot >= con->cart->scene_count) {
        return false;
    }
    cart = con->cart;
    dtr_cart_free_scene(cart, slot);
    for (int32_t idx = slot; idx < cart->scene_count - 1; ++idx) {
        cart->scenes[idx] = cart->scenes[idx + 1];
    }
    --cart->scene_count;
    cart->scenes[cart->scene_count] = NULL;
    // The one in use stays in use; when it is the one removed, the next is, or the last
    if (cart->current_scene > slot ||
        (cart->current_scene >= cart->scene_count && cart->current_scene > 0)) {
        --cart->current_scene;
    }
    return true;
}

// ------------------------------------------------------------------
// Assets pushed from another program (the editor's live edits)
// ------------------------------------------------------------------

bool dtr_console_resize(dtr_console_t *con, int32_t width, int32_t height)
{
    if (con == NULL || !dtr_gfx_resize(con->graphics, width, height)) {
        return false;
    }
    con->fb_width  = width;
    con->fb_height = height;
    dtr_touch_set_size(con->touch, width, height);
    return true;
}

void dtr_console_push_assets(dtr_console_t *dst, const dtr_console_t *src, uint32_t kinds)
{
    if (dst == NULL || src == NULL || dst == src || kinds == 0) {
        return;
    }
    // Palette first, as for loading: the sheet's pixels are palette indices
    if ((kinds & DTR_ASSET_PALETTE) != 0u) {
        dtr_gfx_copy_palette(dst->graphics, src->graphics);
    }
    if ((kinds & DTR_ASSET_SHEET) != 0u && !dtr_gfx_copy_sheet(dst->graphics, src->graphics)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "push: out of memory copying the sheet");
    }
    if ((kinds & DTR_ASSET_FLAGS) != 0u) {
        dtr_gfx_copy_flags(dst->graphics, src->graphics);
    }
    if ((kinds & DTR_ASSET_MAP) != 0u && !dtr_cart_copy_maps(dst->cart, src->cart)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "push: out of memory copying the maps");
    }
    if ((kinds & DTR_ASSET_SCENE) != 0u && !dtr_cart_copy_scenes(dst->cart, src->cart)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "push: out of memory copying the scenes");
    }
    if ((kinds & DTR_ASSET_FONT) != 0u &&
        !dtr_gfx_set_fonts(dst->graphics, src->graphics->fonts, src->graphics->font_count)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "push: out of memory copying the fonts");
    }
    // New patterns must not leave voices of the old ones playing
    if ((kinds & DTR_ASSET_MUSIC) != 0u) {
        dtr_synth_music_stop(dst->synth);
    }
    if ((kinds & (DTR_ASSET_SFX | DTR_ASSET_MUSIC)) != 0u) {
        dtr_synth_api_copy(
            dst->synth, src->synth, (kinds & DTR_ASSET_SFX) != 0u, (kinds & DTR_ASSET_MUSIC) != 0u);
    }
}

// ------------------------------------------------------------------
// Internal: the layer the engine's screens are drawn into
// ------------------------------------------------------------------

/*
 * The overlay, with its camera, clip and colours reset. The editor draws its
 * interface into the same layer (dev.layer), so an engine screen must not
 * inherit what the editor left set there.
 */
static dtr_graphics_t *prv_engine_layer(dtr_console_t *con)
{
    dtr_graphics_t *layer;

    layer = dtr_gfx_overlay(con->graphics);
    if (layer != NULL) {
        dtr_gfx_reset(layer);
        layer->color = DTR_OVERLAY_WHITE;
    }
    return layer;
}

// ------------------------------------------------------------------
// Internal: hot reload notes
// ------------------------------------------------------------------

/**
 * \brief           Log how a code reload went; the game's also go to the
 *                  editor's console panel
 */
static void prv_reload_note(dtr_console_t *con, bool failed, const char *fmt, ...)
{
    char    text[256];
    va_list args;

    va_start(args, fmt);
    (void)SDL_vsnprintf(text, sizeof(text), fmt, args);
    va_end(args);
#if DEV_BUILD
    if (con->host != NULL && con == dtr_host_game(con->host)) {
        dtr_host_note(con->host, failed ? DTR_DEV_WARNING : DTR_DEV_INFO, "%s", text);
        return;
    }
#else
    (void)con;
    (void)failed;
#endif
    SDL_Log("hot-reload: %s", text);
}

// ------------------------------------------------------------------
// Internal: error overlay
// ------------------------------------------------------------------

static void prv_render_error_overlay(dtr_console_t *con)
{
    dtr_graphics_t *gfx;
    char            line_buf[64];
    const char     *msg;
    int32_t         y_pos;
    int32_t         step;
    int32_t         max_chars;

    gfx = prv_engine_layer(con);
    if (gfx == NULL) {
        con->frame_ready = true;
        return;
    }

    // Black background
    dtr_gfx_cls(gfx, DTR_OVERLAY_BLACK);

    // Red header bar
    dtr_gfx_rectfill(gfx, 0, 0, con->fb_width - 1, 10, DTR_OVERLAY_RED);
    dtr_gfx_print(gfx, "RUNTIME ERROR", 2, 2, DTR_OVERLAY_WHITE);

    // Line number (right-aligned in header)
    if (con->runtime->error_line > 0) {
        int32_t tw;

        SDL_snprintf(line_buf, sizeof(line_buf), "line %d", con->runtime->error_line);
        tw = dtr_gfx_text_width(gfx, line_buf);
        dtr_gfx_print(gfx, line_buf, con->fb_width - tw - 2, 2, DTR_OVERLAY_WHITE);
    }

    // As many characters on a line as fit, with the gap after the last one left out
    step      = dtr_gfx_text_width(gfx, "00") - dtr_gfx_text_width(gfx, "0");
    max_chars = SDL_max((con->fb_width - 4 + step - dtr_gfx_text_width(gfx, "0")) / step, 1);

    msg   = con->runtime->error_msg;
    y_pos = 14;

    while (*msg != '\0' && y_pos < con->fb_height - 8) {
        char    wrap_buf[512];
        int32_t chunk = 0;

        // Up to a newline or a full line, and never inside a character
        for (int32_t idx = 0; idx < max_chars && msg[chunk] != '\0' && msg[chunk] != '\n' &&
                              chunk + DTR_UTF8_MAX_LEN < (int32_t)sizeof(wrap_buf);
             ++idx) {
            int32_t len;

            (void)dtr_utf8_read(msg + chunk, &len);
            chunk += len;
        }
        SDL_memcpy(wrap_buf, msg, (size_t)chunk);
        wrap_buf[chunk] = '\0';

        dtr_gfx_print(gfx, wrap_buf, 2, y_pos, DTR_OVERLAY_WHITE);
        y_pos += 7;

        msg += chunk;
        if (*msg == '\n') {
            ++msg;
        }
    }

    // Hint at bottom
#ifdef __EMSCRIPTEN__
    dtr_gfx_print(gfx, "Ctrl+C copy", 2, con->fb_height - 8, DTR_OVERLAY_LIGHT_GREY);
#elif DEV_BUILD
    dtr_gfx_print(gfx, "Ctrl+C copy  F5 retry", 2, con->fb_height - 8, DTR_OVERLAY_LIGHT_GREY);
#else
    dtr_gfx_print(gfx, "Ctrl+C copy", 2, con->fb_height - 8, DTR_OVERLAY_LIGHT_GREY);
#endif

    con->frame_ready = true;
}
