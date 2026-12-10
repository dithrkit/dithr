/**
 * \file            cart.c
 * \brief           Cart loading, parsing, validation, and persistence
 */

#include "cart.h"

#include "cart_zip.h"
#include "runtime.h"

#include <math.h>
#include <stdarg.h>

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#endif

// ------------------------------------------------------------------
// Create
// ------------------------------------------------------------------

dtr_cart_t *dtr_cart_create(void)
{
    dtr_cart_t *cart;

    cart = DTR_CALLOC(1, sizeof(dtr_cart_t));
    if (cart != NULL) {
        dtr_cart_defaults(cart);
    }
    return cart;
}

// ------------------------------------------------------------------
// Defaults
// ------------------------------------------------------------------

void dtr_cart_defaults(dtr_cart_t *cart)
{
    SDL_memset(cart, 0, sizeof(dtr_cart_t));

    // Display defaults
    cart->display.width         = CONSOLE_FB_WIDTH;
    cart->display.height        = CONSOLE_FB_HEIGHT;
    cart->display.window_width  = 0;
    cart->display.window_height = 0;
    cart->display.scale_mode    = 0; // integer
    cart->display.fullscreen    = false;
    cart->display.pause_key     = true;

    // Timing defaults
    cart->timing.fps    = CONSOLE_FPS;
    cart->timing.ups    = CONSOLE_FPS;
    cart->timing.frozen = false;

    // Sprite defaults
    cart->sprites.tile_w = CONSOLE_TILE_W;
    cart->sprites.tile_h = CONSOLE_TILE_H;

    // Runtime defaults
    cart->runtime.mem_limit   = CONSOLE_JS_MEM_MB * 1024 * 1024;
    cart->runtime.stack_limit = CONSOLE_JS_STACK_KB * 1024;

    // Audio defaults
    cart->audio.channels = CONSOLE_AUDIO_CHANNELS;

    // Meta defaults
    SDL_strlcpy(cart->meta.title, "Untitled", sizeof(cart->meta.title));
    cart->meta.version[0] = '\0';
}

// ------------------------------------------------------------------
// Helper: read a JSON property
// ------------------------------------------------------------------

/**
 * \brief           Read an integer from a JSON object property
 */
/**
 * \brief           cartFormat: 0 when absent; -1, which no player runs, unless a
 *                  whole number from 0 to INT32_MAX (not wrapped round as an int32)
 */
static int32_t prv_json_format(JSContext *ctx, JSValue root)
{
    JSValue val;
    double  num;
    int32_t format;

    val = JS_GetPropertyStr(ctx, root, "cartFormat");
    if (JS_IsUndefined(val)) {
        JS_FreeValue(ctx, val);
        return 0;
    }
    format = -1;
    if (JS_IsNumber(val) && JS_ToFloat64(ctx, &num, val) == 0 && num >= 0.0 &&
        num <= (double)INT32_MAX && SDL_floor(num) == num) {
        format = (int32_t)num;
    }
    JS_FreeValue(ctx, val);
    return format;
}

static int32_t prv_json_int(JSContext *ctx, JSValue obj, const char *key, int32_t dflt)
{
    JSValue val;
    int32_t result;

    val = JS_GetPropertyStr(ctx, obj, key);
    if (JS_IsUndefined(val) || JS_IsNull(val)) {
        JS_FreeValue(ctx, val);
        return dflt;
    }
    if (JS_ToInt32(ctx, &result, val) != 0) {
        JS_FreeValue(ctx, val);
        return dflt;
    }
    JS_FreeValue(ctx, val);
    return result;
}

/**
 * \brief           Read a string from a JSON object property
 */
static void prv_json_str(JSContext  *ctx,
                         JSValue     obj,
                         const char *key,
                         char       *out,
                         size_t      out_sz,
                         const char *dflt)
{
    JSValue     val;
    const char *str;

    val = JS_GetPropertyStr(ctx, obj, key);
    if (JS_IsUndefined(val) || JS_IsNull(val)) {
        JS_FreeValue(ctx, val);
        SDL_strlcpy(out, dflt, out_sz);
        return;
    }

    str = JS_ToCString(ctx, val);
    if (str != NULL) {
        SDL_strlcpy(out, str, out_sz);
        JS_FreeCString(ctx, str);
    } else {
        SDL_strlcpy(out, dflt, out_sz);
    }
    JS_FreeValue(ctx, val);
}

/**
 * \brief           Read a boolean from a JSON object property
 */
static bool prv_json_bool(JSContext *ctx, JSValue obj, const char *key, bool dflt)
{
    JSValue val;
    int     bval;

    val = JS_GetPropertyStr(ctx, obj, key);
    if (JS_IsUndefined(val) || JS_IsNull(val)) {
        JS_FreeValue(ctx, val);
        return dflt;
    }
    bval = JS_ToBool(ctx, val);
    JS_FreeValue(ctx, val);
    return (bval > 0);
}

// ------------------------------------------------------------------
// Parse cart.json
// ------------------------------------------------------------------

bool dtr_cart_parse(dtr_cart_t *cart, JSContext *ctx, const char *json, size_t len)
{
    JSValue root;
    JSValue sub;

    dtr_cart_defaults(cart);

    root = JS_ParseJSON(ctx, json, len, "<cart>");
    if (JS_IsException(root)) {
        JS_FreeValue(ctx, JS_GetException(ctx));
        SDL_Log("Failed to parse cart.json");
        return false;
    }

    // --- meta (flat at root level) ---
    prv_json_str(ctx, root, "title", cart->meta.title, sizeof(cart->meta.title), "Untitled");
    prv_json_str(ctx, root, "author", cart->meta.author, sizeof(cart->meta.author), "");
    prv_json_str(ctx, root, "version", cart->meta.version, sizeof(cart->meta.version), "");
    prv_json_str(
        ctx, root, "description", cart->meta.description, sizeof(cart->meta.description), "");
    prv_json_str(ctx, root, "id", cart->meta.id, sizeof(cart->meta.id), "");
    cart->cart_format = prv_json_format(ctx, root);
    cart->sealed      = prv_json_bool(ctx, root, "sealed", false);

    // --- display ---
    sub = JS_GetPropertyStr(ctx, root, "display");
    if (JS_IsObject(sub)) {
        cart->display.width         = prv_json_int(ctx, sub, "width", CONSOLE_FB_WIDTH);
        cart->display.height        = prv_json_int(ctx, sub, "height", CONSOLE_FB_HEIGHT);
        cart->display.window_width  = prv_json_int(ctx, sub, "windowWidth", 0);
        cart->display.window_height = prv_json_int(ctx, sub, "windowHeight", 0);
        cart->display.fullscreen    = prv_json_bool(ctx, sub, "fullscreen", false);
        cart->display.pause_key     = prv_json_bool(ctx, sub, "pauseKey", true);

        // palette: a palette.hex path; anything else (such as the old number) is ignored
        {
            JSValue pal = JS_GetPropertyStr(ctx, sub, "palette");

            if (JS_IsString(pal)) {
                prv_json_str(
                    ctx, sub, "palette", cart->palette_path, sizeof(cart->palette_path), "");
            }
            JS_FreeValue(ctx, pal);
        }

        // scaleMode: "integer" (default), "letterbox", "stretch", "overscan"
        {
            char mode_str[32] = "";
            prv_json_str(ctx, sub, "scaleMode", mode_str, sizeof(mode_str), "integer");
            if (SDL_strcmp(mode_str, "letterbox") == 0)
                cart->display.scale_mode = 1;
            else if (SDL_strcmp(mode_str, "stretch") == 0)
                cart->display.scale_mode = 2;
            else if (SDL_strcmp(mode_str, "overscan") == 0)
                cart->display.scale_mode = 3;
            else
                cart->display.scale_mode = 0;
        }
    }
    JS_FreeValue(ctx, sub);

    // --- timing ---
    sub = JS_GetPropertyStr(ctx, root, "timing");
    if (JS_IsObject(sub)) {
        cart->timing.fps = prv_json_int(ctx, sub, "fps", CONSOLE_FPS);
        cart->timing.ups = prv_json_int(ctx, sub, "ups", CONSOLE_FPS);
    }
    JS_FreeValue(ctx, sub);

    // --- sprites ---
    sub = JS_GetPropertyStr(ctx, root, "sprites");
    if (JS_IsObject(sub)) {
        JSValue sheet;

        cart->sprites.tile_w  = prv_json_int(ctx, sub, "tileW", CONSOLE_TILE_W);
        cart->sprites.tile_h  = prv_json_int(ctx, sub, "tileH", CONSOLE_TILE_H);
        cart->sprites.sheet_w = prv_json_int(ctx, sub, "sheetW", 128);
        cart->sprites.sheet_h = prv_json_int(ctx, sub, "sheetH", 128);

        sheet = JS_GetPropertyStr(ctx, sub, "sheet");
        if (JS_IsString(sheet)) {
            const char *path;

            path = JS_ToCString(ctx, sheet);
            if (path != NULL) {
                SDL_strlcpy(cart->sprite_sheet_path, path, sizeof(cart->sprite_sheet_path));
                JS_FreeCString(ctx, path);
            }
        }
        JS_FreeValue(ctx, sheet);

        {
            JSValue flags_val;

            flags_val = JS_GetPropertyStr(ctx, sub, "flags");
            if (JS_IsString(flags_val)) {
                const char *path;

                path = JS_ToCString(ctx, flags_val);
                if (path != NULL) {
                    SDL_strlcpy(cart->sprite_flags_path, path, sizeof(cart->sprite_flags_path));
                    JS_FreeCString(ctx, path);
                }
            }
            JS_FreeValue(ctx, flags_val);
        }
    }
    JS_FreeValue(ctx, sub);

    // --- runtime ---
    sub = JS_GetPropertyStr(ctx, root, "runtime");
    if (JS_IsObject(sub)) {
        int32_t mem_mb;
        int32_t stack_kb;

        mem_mb   = prv_json_int(ctx, sub, "memoryLimitMB", CONSOLE_JS_MEM_MB);
        stack_kb = prv_json_int(ctx, sub, "stackLimitKB", CONSOLE_JS_STACK_KB);
        if (mem_mb < 1) {
            mem_mb = CONSOLE_JS_MEM_MB;
        }
        if (stack_kb < 1) {
            stack_kb = CONSOLE_JS_STACK_KB;
        }
        // Clamp before converting to bytes so the product can't wrap to 0
        if (mem_mb > CONSOLE_JS_MEM_MB) {
            SDL_Log("Cart: runtime.memoryLimitMB %d above the %d MB ceiling, clamped",
                    (int)mem_mb,
                    CONSOLE_JS_MEM_MB);
            mem_mb = CONSOLE_JS_MEM_MB;
        }
        if (stack_kb > CONSOLE_JS_STACK_KB) {
            SDL_Log("Cart: runtime.stackLimitKB %d above the %d KB ceiling, clamped",
                    (int)stack_kb,
                    CONSOLE_JS_STACK_KB);
            stack_kb = CONSOLE_JS_STACK_KB;
        }
        cart->runtime.mem_limit   = (uint32_t)mem_mb * 1024u * 1024u;
        cart->runtime.stack_limit = (uint32_t)stack_kb * 1024u;
    }
    JS_FreeValue(ctx, sub);

    // --- audio ---
    sub = JS_GetPropertyStr(ctx, root, "audio");
    if (JS_IsObject(sub)) {
        cart->audio.channels = prv_json_int(ctx, sub, "channels", CONSOLE_AUDIO_CHANNELS);
        prv_json_str(ctx, sub, "sfx", cart->synth_sfx_path, sizeof(cart->synth_sfx_path), "");
        prv_json_str(ctx, sub, "music", cart->synth_music_path, sizeof(cart->synth_music_path), "");
    }
    JS_FreeValue(ctx, sub);

    // --- code (inline or path) ---
    {
        JSValue code_val;

        code_val = JS_GetPropertyStr(ctx, root, "code");
        if (JS_IsString(code_val)) {
            const char *code;

            code = JS_ToCString(ctx, code_val);
            if (code != NULL) {
                SDL_strlcpy(cart->code_path, code, sizeof(cart->code_path));
                JS_FreeCString(ctx, code);
            }
        }
        JS_FreeValue(ctx, code_val);
    }

    // --- maps ---
    {
        JSValue maps_val;
        int32_t maps_len;

        maps_val = JS_GetPropertyStr(ctx, root, "maps");
        if (JS_IsArray(maps_val)) {
            JSValue length_val;

            length_val = JS_GetPropertyStr(ctx, maps_val, "length");
            JS_ToInt32(ctx, &maps_len, length_val);
            JS_FreeValue(ctx, length_val);

            cart->map_count = (maps_len > CONSOLE_MAP_SLOTS) ? CONSOLE_MAP_SLOTS : maps_len;
            for (int32_t idx = 0; idx < cart->map_count; ++idx) {
                JSValue elem;

                elem = JS_GetPropertyUint32(ctx, maps_val, (uint32_t)idx);
                if (JS_IsString(elem)) {
                    const char *path;

                    path = JS_ToCString(ctx, elem);
                    if (path != NULL) {
                        SDL_strlcpy(cart->map_paths[idx], path, sizeof(cart->map_paths[idx]));
                        JS_FreeCString(ctx, path);
                    }
                }
                JS_FreeValue(ctx, elem);
            }
        }
        JS_FreeValue(ctx, maps_val);
    }

    // --- input.default_mappings ---
    sub = JS_GetPropertyStr(ctx, root, "input");
    if (JS_IsObject(sub)) {
        JSValue         dm;
        JSPropertyEnum *props;
        uint32_t        prop_count;

        dm = JS_GetPropertyStr(ctx, sub, "default_mappings");
        if (JS_IsObject(dm)) {
            if (JS_GetOwnPropertyNames(
                    ctx, &props, &prop_count, dm, JS_GPN_STRING_MASK | JS_GPN_ENUM_ONLY) == 0) {
                for (uint32_t pi = 0;
                     pi < prop_count && cart->input.mapping_count < DTR_CART_MAX_INPUT_ACTIONS;
                     ++pi) {
                    const char               *action_name;
                    JSValue                   bindings_arr;
                    dtr_cart_input_mapping_t *mapping;

                    action_name = JS_AtomToCString(ctx, props[pi].atom);
                    if (action_name == NULL) {
                        continue;
                    }

                    bindings_arr = JS_GetProperty(ctx, dm, props[pi].atom);
                    if (!JS_IsArray(bindings_arr)) {
                        JS_FreeValue(ctx, bindings_arr);
                        JS_FreeCString(ctx, action_name);
                        continue;
                    }

                    mapping = &cart->input.mappings[cart->input.mapping_count];
                    SDL_strlcpy(mapping->action, action_name, sizeof(mapping->action));
                    mapping->bind_count = 0;

                    {
                        JSValue blen_val;
                        int32_t blen;

                        blen_val = JS_GetPropertyStr(ctx, bindings_arr, "length");
                        JS_ToInt32(ctx, &blen, blen_val);
                        JS_FreeValue(ctx, blen_val);

                        for (int32_t bi = 0;
                             bi < blen && mapping->bind_count < DTR_CART_MAX_INPUT_BINDINGS;
                             ++bi) {
                            JSValue     belem;
                            const char *bstr;

                            belem = JS_GetPropertyUint32(ctx, bindings_arr, (uint32_t)bi);
                            bstr  = JS_ToCString(ctx, belem);
                            JS_FreeValue(ctx, belem);
                            if (bstr != NULL) {
                                SDL_strlcpy(mapping->bindings[mapping->bind_count],
                                            bstr,
                                            DTR_CART_BIND_NAME_LEN);
                                mapping->bind_count++;
                                JS_FreeCString(ctx, bstr);
                            }
                        }
                    }

                    cart->input.mapping_count++;
                    JS_FreeValue(ctx, bindings_arr);
                    JS_FreeCString(ctx, action_name);
                }

                if (prop_count > DTR_CART_MAX_INPUT_ACTIONS) {
                    SDL_Log("Warning: cart defines %u input actions, max is %d — "
                            "excess mappings ignored",
                            (unsigned)prop_count,
                            DTR_CART_MAX_INPUT_ACTIONS);
                }

                for (uint32_t pi = 0; pi < prop_count; ++pi) {
                    JS_FreeAtom(ctx, props[pi].atom);
                }
                js_free(ctx, props);
            }
        }
        JS_FreeValue(ctx, dm);
    }
    JS_FreeValue(ctx, sub);

    JS_FreeValue(ctx, root);
    return true;
}

// ------------------------------------------------------------------
// Validate
// ------------------------------------------------------------------

bool dtr_cart_validate(dtr_cart_t *cart)
{
    bool valid;

    valid = true;

    // Clamp display to compiled ceilings
    if (cart->display.width < 64 || cart->display.width > CONSOLE_FB_MAX_WIDTH) {
        SDL_Log("Cart: display.width %d out of range, clamped", cart->display.width);
        cart->display.width = CONSOLE_FB_WIDTH;
        valid               = false;
    }
    if (cart->display.height < 64 || cart->display.height > CONSOLE_FB_MAX_HEIGHT) {
        SDL_Log("Cart: display.height %d out of range, clamped", cart->display.height);
        cart->display.height = CONSOLE_FB_HEIGHT;
        valid                = false;
    }

    // Window size: 0 derives from the framebuffer, keeping its aspect when only one is set
    if (cart->display.window_width < 0 || cart->display.window_width > CONSOLE_MAX_WINDOW_SIZE) {
        SDL_Log("Cart: display.windowWidth %d out of range, using default",
                cart->display.window_width);
        cart->display.window_width = 0;
        valid                      = false;
    }
    if (cart->display.window_height < 0 || cart->display.window_height > CONSOLE_MAX_WINDOW_SIZE) {
        SDL_Log("Cart: display.windowHeight %d out of range, using default",
                cart->display.window_height);
        cart->display.window_height = 0;
        valid                       = false;
    }
    if (cart->display.window_width == 0 && cart->display.window_height == 0) {
        cart->display.window_width  = cart->display.width * CONSOLE_WINDOW_SCALE;
        cart->display.window_height = cart->display.height * CONSOLE_WINDOW_SCALE;
    } else if (cart->display.window_height == 0) {
        cart->display.window_height =
            (int32_t)(((int64_t)cart->display.window_width * cart->display.height) /
                      cart->display.width);
    } else if (cart->display.window_width == 0) {
        cart->display.window_width =
            (int32_t)(((int64_t)cart->display.window_height * cart->display.width) /
                      cart->display.height);
    }
    // A size derived from the aspect ratio can pass the limit the explicit ones are held to
    cart->display.window_width = SDL_clamp(cart->display.window_width, 1, CONSOLE_MAX_WINDOW_SIZE);
    cart->display.window_height =
        SDL_clamp(cart->display.window_height, 1, CONSOLE_MAX_WINDOW_SIZE);

    // Clamp FPS
    if (cart->timing.fps < 15) {
        cart->timing.fps = 15;
        valid            = false;
    }
    if (cart->timing.fps > CONSOLE_FPS) {
        cart->timing.fps = CONSOLE_FPS;
        valid            = false;
    }

    // Clamp UPS
    if (cart->timing.ups < 15) {
        cart->timing.ups = 15;
        valid            = false;
    }
    if (cart->timing.ups > 240) {
        cart->timing.ups = 240;
        valid            = false;
    }

    // Audio channels
    if (cart->audio.channels < 0) {
        SDL_Log("Cart: audio.channels %d out of range, clamped", cart->audio.channels);
        cart->audio.channels = CONSOLE_AUDIO_CHANNELS;
        valid                = false;
    }

    // Clamp memory limits
    if (cart->runtime.mem_limit > (uint32_t)CONSOLE_JS_MEM_MB * 1024u * 1024u) {
        cart->runtime.mem_limit = (uint32_t)CONSOLE_JS_MEM_MB * 1024u * 1024u;
        valid                   = false;
    }

    // Stack limit
    if (cart->runtime.stack_limit > (uint32_t)CONSOLE_JS_STACK_KB * 1024u) {
        cart->runtime.stack_limit = (uint32_t)CONSOLE_JS_STACK_KB * 1024u;
        valid                     = false;
    }

    // Tile dimensions must be in range 4-64
    if (cart->sprites.tile_w < 4 || cart->sprites.tile_w > 64) {
        cart->sprites.tile_w = CONSOLE_TILE_W;
        valid                = false;
    }
    if (cart->sprites.tile_h < 4 || cart->sprites.tile_h > 64) {
        cart->sprites.tile_h = CONSOLE_TILE_H;
        valid                = false;
    }

    return valid;
}

// ------------------------------------------------------------------
// File loading
// ------------------------------------------------------------------

bool dtr_cart_load(dtr_cart_t *cart, JSContext *ctx, const char *path)
{
    char  *json;
    size_t len;
    bool   result;
    char   dir[512];

    // Store base path for relative asset resolution
    {
        const char *last_sep;
        size_t      dir_len;

        last_sep = SDL_strrchr(path, '/');
        if (last_sep == NULL) {
            last_sep = SDL_strrchr(path, '\\');
        }
        if (last_sep != NULL) {
            // The folder with its separator, as the console stores it
            dir_len = (size_t)(last_sep - path + 1);
            if (dir_len >= sizeof(dir)) {
                dir_len = sizeof(dir) - 1;
            }
            SDL_memcpy(dir, path, dir_len);
            dir[dir_len] = '\0';
        } else {
            SDL_strlcpy(dir, "./", sizeof(dir));
        }
        SDL_strlcpy(cart->base_path, dir, sizeof(cart->base_path));
    }

    // Read JSON file
    json = (char *)SDL_LoadFile(path, &len);
    if (json == NULL) {
        SDL_Log("Failed to load cart file: %s", path);
        return false;
    }

    result = dtr_cart_parse(cart, ctx, json, len);
    SDL_free(json);

    if (result) {
        result = dtr_cart_validate(cart);
    }

    return result;
}

// ------------------------------------------------------------------
// Code loading
// ------------------------------------------------------------------

const char *dtr_cart_code_dir(const dtr_cart_t *cart)
{
    return (cart->code_dir[0] != '\0') ? cart->code_dir : cart->base_path;
}

// ------------------------------------------------------------------
// Persistence (key-value)
// ------------------------------------------------------------------

/**
 * \brief           Find a key-value entry by key
 *
 * Long keys are stored truncated, so compare the key as it would be stored.
 */
static int32_t prv_find_key(dtr_cart_t *cart, const char *key)
{
    char stored[DTR_CART_KEY_LEN];

    SDL_utf8strlcpy(stored, key, sizeof(stored));
    for (int32_t idx = 0; idx < cart->kv_count; ++idx) {
        if (SDL_strcmp(cart->kv_keys[idx], stored) == 0) {
            return idx;
        }
    }
    return -1;
}

void dtr_cart_save(dtr_cart_t *cart, const char *key, const char *value)
{
    int32_t idx;

    idx = prv_find_key(cart, key);
    if (idx >= 0) {
        SDL_utf8strlcpy(cart->kv_values[idx], value, sizeof(cart->kv_values[idx]));
        return;
    }

    if (cart->kv_count >= DTR_CART_MAX_KV) {
        SDL_Log("Cart persistence: max keys reached");
        return;
    }

    // Truncate on a character boundary: a split UTF-8 sequence would make
    // save.json invalid and lose every saved value on the next load
    SDL_utf8strlcpy(cart->kv_keys[cart->kv_count], key, sizeof(cart->kv_keys[cart->kv_count]));
    SDL_utf8strlcpy(
        cart->kv_values[cart->kv_count], value, sizeof(cart->kv_values[cart->kv_count]));
    ++cart->kv_count;
}

const char *dtr_cart_load_key(dtr_cart_t *cart, const char *key)
{
    int32_t idx;

    idx = prv_find_key(cart, key);
    if (idx >= 0) {
        return cart->kv_values[idx];
    }
    return NULL;
}

bool dtr_cart_has_key(dtr_cart_t *cart, const char *key)
{
    return prv_find_key(cart, key) >= 0;
}

void dtr_cart_delete_key(dtr_cart_t *cart, const char *key)
{
    int32_t idx;

    idx = prv_find_key(cart, key);
    if (idx < 0) {
        return;
    }

    // Compact: move last entry into removed slot
    --cart->kv_count;
    if (idx < cart->kv_count) {
        SDL_strlcpy(cart->kv_keys[idx], cart->kv_keys[cart->kv_count], sizeof(cart->kv_keys[idx]));
        SDL_strlcpy(
            cart->kv_values[idx], cart->kv_values[cart->kv_count], sizeof(cart->kv_values[idx]));
    }
}

// ------------------------------------------------------------------
// Data-slot persistence (dset/dget)
// ------------------------------------------------------------------

void dtr_cart_dset(dtr_cart_t *cart, int32_t slot, double value)
{
    if (slot >= 0 && slot < DTR_CART_MAX_DSLOTS) {
        cart->dslots[slot] = value;
    }
}

double dtr_cart_dget(dtr_cart_t *cart, int32_t slot)
{
    if (slot >= 0 && slot < DTR_CART_MAX_DSLOTS) {
        return cart->dslots[slot];
    }
    return 0.0;
}

// ------------------------------------------------------------------
// Disk persistence — JSON file
// ------------------------------------------------------------------

/**
 * \brief           Turn a cart title into a single safe folder name.
 *
 * SDL_GetPrefPath uses the name as-is, so a title containing "/", "\\"
 * or ".." could put the save file outside dithr's folder. Path separators,
 * characters Windows forbids in names, and control characters become '_';
 * a leading '.' becomes '_' so the name is never "." or ".." (or hidden).
 */
static void prv_safe_folder_name(const char *title, char *out, size_t out_sz)
{
    size_t len;

    len = 0;
    for (const char *src = title; *src != '\0' && len + 1 < out_sz; ++src) {
        unsigned char chr;

        chr = (unsigned char)*src;
        if (chr < 0x20 || chr == 0x7f || SDL_strchr("/\\:*?\"<>|", (int)chr) != NULL ||
            (len == 0 && chr == '.')) {
            chr = '_';
        }
        out[len++] = (char)chr;
    }
    out[len] = '\0';

    if (len == 0) {
        SDL_strlcpy(out, "default", out_sz);
    }
}

void dtr_cart_set_origin(dtr_cart_t *cart, const char *origin)
{
    // FNV-1a: it keeps carts apart, and nothing a cart controls goes into it
    uint64_t hash = 0xCBF29CE484222325u;

    for (const unsigned char *chr = (const unsigned char *)origin; *chr != '\0'; ++chr) {
        hash ^= *chr;
        hash *= 0x100000001B3u;
    }
    cart->origin = hash;
}

void dtr_cart_save_folder(const dtr_cart_t *cart, char *out, size_t out_sz)
{
    char title[sizeof(cart->meta.title)];

    prv_safe_folder_name(cart->meta.title, title, sizeof(title));
    SDL_snprintf(out, out_sz, "%s-%016" SDL_PRIx64, title, cart->origin);
}

/**
 * \brief           Build the save-file path: SDL_GetPrefPath("dithr", <title>-<hash>)/save.json
 *
 * The hash comes from where the cart is (dtr_cart_set_origin), not from its title.
 */
static bool prv_save_path(dtr_cart_t *cart, char *out, size_t out_sz)
{
    char  folder[sizeof(cart->meta.title) + 17];
    char *pref;

    out[0] = '\0';

    dtr_cart_save_folder(cart, folder, sizeof(folder));
    pref = SDL_GetPrefPath("dithr", folder);
    if (pref == NULL) {
        return false;
    }

    SDL_snprintf(out, out_sz, "%ssave.json", pref);
    SDL_free(pref);
    return true;
}

/** snprintf onto the end of \p buf, never moving \p pos past the buffer. */
static void SDL_PRINTF_VARARG_FUNC(4)
    prv_append(char *buf, size_t cap, size_t *pos, SDL_PRINTF_FORMAT_STRING const char *fmt, ...)
{
    va_list args;
    int     written;

    if (*pos + 1 >= cap) {
        return;
    }
    va_start(args, fmt);
    written = SDL_vsnprintf(buf + *pos, cap - *pos, fmt, args);
    va_end(args);
    if (written > 0) {
        *pos += SDL_min((size_t)written, cap - *pos - 1);
    }
}

/** Append \p str as a quoted, escaped JSON string. */
static void prv_append_json_str(char *buf, size_t cap, size_t *pos, const char *str)
{
    prv_append(buf, cap, pos, "\"");
    for (const unsigned char *chr = (const unsigned char *)str; *chr != '\0'; ++chr) {
        switch (*chr) {
            case '"':
                prv_append(buf, cap, pos, "\\\"");
                break;
            case '\\':
                prv_append(buf, cap, pos, "\\\\");
                break;
            case '\n':
                prv_append(buf, cap, pos, "\\n");
                break;
            case '\r':
                prv_append(buf, cap, pos, "\\r");
                break;
            case '\t':
                prv_append(buf, cap, pos, "\\t");
                break;
            default:
                if (*chr < 0x20) {
                    prv_append(buf, cap, pos, "\\u%04x", (unsigned int)*chr);
                } else {
                    prv_append(buf, cap, pos, "%c", (int)*chr);
                }
                break;
        }
    }
    prv_append(buf, cap, pos, "\"");
}

bool dtr_cart_persist_flush(dtr_cart_t *cart)
{
    if (cart == NULL || !cart->save_dirty) {
        return true;
    }
    return dtr_cart_persist_save(cart);
}

bool dtr_cart_persist_save(dtr_cart_t *cart)
{
    char    path[512];
    char   *buf;
    size_t  cap;
    size_t  pos;
    int32_t idx;
    bool    first;

    // A failed write is not retried every frame: the next cart.save/dset marks the data dirty again
    cart->save_dirty = false;

    if (!prv_save_path(cart, path, sizeof(path))) {
        return false;
    }

    /*
     * Upper bound: each slot is at most 24 chars plus a comma; each key or
     * value character escapes to at most 6 ("\\u00XX"), plus quotes,
     * colon and comma.
     */
    cap = (size_t)DTR_CART_MAX_DSLOTS * 25 +
          (size_t)DTR_CART_MAX_KV * ((DTR_CART_KEY_LEN + DTR_CART_VAL_LEN) * 6 + 6) + 64;
    buf = DTR_MALLOC(cap);
    if (buf == NULL) {
        return false;
    }

    pos = 0;
    prv_append(buf, cap, &pos, "{\n\"dslots\":[");

    // Write dslots array (JSON has no NaN / Infinity: store them as 0)
    for (idx = 0; idx < DTR_CART_MAX_DSLOTS; ++idx) {
        double val;

        val = cart->dslots[idx];
        if (!isfinite(val)) {
            val = 0.0;
        }
        prv_append(buf, cap, &pos, idx > 0 ? ",%.17g" : "%.17g", val);
    }
    prv_append(buf, cap, &pos, "],\n\"kv\":{");

    // Write kv object
    first = true;
    for (idx = 0; idx < cart->kv_count; ++idx) {
        if (!first) {
            prv_append(buf, cap, &pos, ",");
        }
        first = false;
        prv_append_json_str(buf, cap, &pos, cart->kv_keys[idx]);
        prv_append(buf, cap, &pos, ":");
        prv_append_json_str(buf, cap, &pos, cart->kv_values[idx]);
    }
    prv_append(buf, cap, &pos, "}\n}");

    // Write file
    {
        bool ok;

        ok = SDL_SaveFile(path, buf, pos);
        if (!ok) {
            SDL_Log("persist: failed to write %s: %s", path, SDL_GetError());
        }
        DTR_FREE(buf);

#ifdef __EMSCRIPTEN__
        // Flush virtual FS to IndexedDB so data survives tab close
        if (ok) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wvariadic-macro-arguments-omitted"
            EM_ASM(FS.syncfs(
                false, function(err) {
                    if (err)
                        console.warn('IDBFS sync failed:', err);
                }););
#pragma clang diagnostic pop
        }
#endif

        return ok;
    }
}

bool dtr_cart_persist_load(dtr_cart_t *cart)
{
    char   path[512];
    char  *json;
    size_t len;

    if (!prv_save_path(cart, path, sizeof(path))) {
        return false;
    }

    {
        SDL_PathInfo info;

        // A save file larger than the limit is not read at all
        if (SDL_GetPathInfo(path, &info) && info.type == SDL_PATHTYPE_FILE &&
            info.size > DTR_CART_SAVE_MAX_BYTES) {
            SDL_Log("persist: %s is over %d bytes, not loaded", path, (int)DTR_CART_SAVE_MAX_BYTES);
            return false;
        }
    }

    json = (char *)SDL_LoadFile(path, &len);
    if (json == NULL) {
        // No save file — not an error
        return true;
    }
    if (len > DTR_CART_SAVE_MAX_BYTES || !dtr_cart_persist_parse(cart, json, len)) {
        SDL_Log("persist: failed to parse %s", path);
        SDL_free(json);
        return false;
    }
    SDL_free(json);
    SDL_Log("persist: loaded %s (%d kv entries)", path, cart->kv_count);
    return true;
}

bool dtr_cart_persist_parse(dtr_cart_t *cart, const char *json, size_t len)
{
    JSContext *ctx;
    JSRuntime *jrt;
    JSValue    root;
    JSValue    dslots;
    JSValue    kv_obj;

    // Use a temporary JS context for JSON parsing
    jrt = JS_NewRuntime();
    if (jrt == NULL) {
        return false;
    }
    JS_SetMemoryLimit(jrt, DTR_CART_SAVE_MEM_BYTES);
    JS_SetMaxStackSize(jrt, (size_t)256 * 1024);
    ctx = JS_NewContext(jrt);
    if (ctx == NULL) {
        JS_FreeRuntime(jrt);
        return false;
    }

    root = JS_ParseJSON(ctx, json, len, "<save>");
    if (JS_IsException(root)) {
        JS_FreeValue(ctx, JS_GetException(ctx));
        JS_FreeContext(ctx);
        JS_FreeRuntime(jrt);
        return false;
    }

    // dslots array
    dslots = JS_GetPropertyStr(ctx, root, "dslots");
    if (JS_IsArray(dslots)) {
        for (int32_t idx = 0; idx < DTR_CART_MAX_DSLOTS; ++idx) {
            JSValue val;
            double  dbl;

            val = JS_GetPropertyUint32(ctx, dslots, (uint32_t)idx);
            if (JS_IsNumber(val) && JS_ToFloat64(ctx, &dbl, val) == 0) {
                cart->dslots[idx] = dbl;
            }
            JS_FreeValue(ctx, val);
        }
    }
    JS_FreeValue(ctx, dslots);

    // kv object
    kv_obj = JS_GetPropertyStr(ctx, root, "kv");
    if (JS_IsObject(kv_obj)) {
        JSPropertyEnum *props;
        uint32_t        prop_count;

        if (JS_GetOwnPropertyNames(
                ctx, &props, &prop_count, kv_obj, JS_GPN_STRING_MASK | JS_GPN_ENUM_ONLY) == 0) {
            for (uint32_t pi = 0; pi < prop_count && cart->kv_count < DTR_CART_MAX_KV; ++pi) {
                const char *key;
                JSValue     val;
                const char *str;

                key = JS_AtomToCString(ctx, props[pi].atom);
                val = JS_GetProperty(ctx, kv_obj, props[pi].atom);
                str = JS_ToCString(ctx, val);

                if (key != NULL && str != NULL) {
                    SDL_strlcpy(
                        cart->kv_keys[cart->kv_count], key, sizeof(cart->kv_keys[cart->kv_count]));
                    SDL_strlcpy(cart->kv_values[cart->kv_count],
                                str,
                                sizeof(cart->kv_values[cart->kv_count]));
                    ++cart->kv_count;
                }

                if (str != NULL) {
                    JS_FreeCString(ctx, str);
                }
                JS_FreeValue(ctx, val);
                if (key != NULL) {
                    JS_FreeCString(ctx, key);
                }
            }

            for (uint32_t pi = 0; pi < prop_count; ++pi) {
                JS_FreeAtom(ctx, props[pi].atom);
            }
            js_free(ctx, props);
        }
    }
    JS_FreeValue(ctx, kv_obj);

    JS_FreeValue(ctx, root);
    JS_FreeContext(ctx);
    JS_FreeRuntime(jrt);

    return true;
}

// ------------------------------------------------------------------
// Cleanup
// ------------------------------------------------------------------

void dtr_map_level_destroy(dtr_map_level_t *level, JSContext *ctx)
{
    if (level == NULL) {
        return;
    }
    for (int32_t li = 0; li < level->layer_count; ++li) {
        DTR_FREE(level->layers[li].tiles);
        for (int32_t oi = 0; oi < level->layers[li].object_count; ++oi) {
            dtr_map_object_t *obj = &level->layers[li].objects[oi];
            if (ctx != NULL && !JS_IsUndefined(obj->props)) {
                JS_FreeValue(ctx, obj->props);
            }
        }
        DTR_FREE(level->layers[li].objects);
    }
    DTR_FREE(level->layers);
    DTR_FREE(level);
}

size_t dtr_map_level_tile_bytes(const dtr_map_level_t *level)
{
    size_t total;

    total = 0;
    if (level == NULL) {
        return 0;
    }
    for (int32_t li = 0; li < level->layer_count; ++li) {
        const dtr_map_layer_t *layer = &level->layers[li];

        if (layer->is_tile_layer && layer->tiles != NULL) {
            total += (size_t)layer->width * (size_t)layer->height * sizeof(int32_t);
        }
    }
    return total;
}

size_t dtr_cart_map_tile_bytes(const dtr_cart_t *cart, int32_t skip_idx)
{
    size_t total;

    total = 0;
    if (cart == NULL) {
        return 0;
    }
    for (int32_t idx = 0; idx < cart->map_count && idx < DTR_CART_MAX_MAPS; ++idx) {
        if (idx != skip_idx) {
            total += dtr_map_level_tile_bytes(cart->maps[idx]);
        }
    }
    return total;
}

void dtr_cart_free_map(dtr_cart_t *cart, int32_t idx)
{
    if (cart == NULL || idx < 0 || idx >= cart->map_count) {
        return;
    }
    dtr_map_level_destroy(cart->maps[idx], cart->ctx);
    cart->maps[idx] = NULL;
}

/**
 * \brief           Copy a JSON-safe value from one context to another
 * \return          The copy in \p dst, or JS_UNDEFINED if it can't be copied
 */
JSValue dtr_cart_copy_json_value(JSContext *src, JSContext *dst, JSValueConst val)
{
    JSValue     json;
    const char *str;
    size_t      len;
    JSValue     copy;

    json = JS_JSONStringify(src, val, JS_UNDEFINED, JS_UNDEFINED);
    if (JS_IsException(json)) {
        JS_FreeValue(src, JS_GetException(src));
        return JS_UNDEFINED;
    }
    str = JS_ToCStringLen(src, &len, json);
    JS_FreeValue(src, json);
    if (str == NULL) {
        JS_FreeValue(src, JS_GetException(src));
        return JS_UNDEFINED;
    }
    copy = JS_ParseJSON(dst, str, len, "<props>");
    JS_FreeCString(src, str);
    if (JS_IsException(copy)) {
        JS_FreeValue(dst, JS_GetException(dst));
        return JS_UNDEFINED;
    }
    return copy;
}

void dtr_cart_rebind_ctx(dtr_cart_t *cart, JSContext *new_ctx)
{
    if (cart == NULL || cart->ctx == new_ctx) {
        return;
    }

    for (int32_t mi = 0; mi < cart->map_count; ++mi) {
        dtr_map_level_t *level;

        level = cart->maps[mi];
        if (level == NULL) {
            continue;
        }
        for (int32_t li = 0; li < level->layer_count; ++li) {
            for (int32_t oi = 0; oi < level->layers[li].object_count; ++oi) {
                dtr_map_object_t *obj;
                JSValue           copy;

                obj = &level->layers[li].objects[oi];
                if (JS_IsUndefined(obj->props)) {
                    continue;
                }
                copy = JS_UNDEFINED;
                if (cart->ctx != NULL) {
                    copy = dtr_cart_copy_json_value(cart->ctx, new_ctx, obj->props);
                    JS_FreeValue(cart->ctx, obj->props);
                }
                obj->props = copy;
            }
        }
    }

    cart->ctx = new_ctx;
}

/**
 * \brief           Copy one layer's tiles and objects into a zeroed layer
 * \return          false if memory runs out (the layer may be partly filled)
 */
static bool prv_clone_layer(dtr_map_layer_t       *dst,
                            const dtr_map_layer_t *src,
                            JSContext             *src_ctx,
                            JSContext             *dst_ctx)
{
    *dst                 = *src;
    dst->tiles           = NULL;
    dst->objects         = NULL;
    dst->object_count    = 0;
    dst->object_capacity = 0;

    if (src->tiles != NULL) {
        size_t size = (size_t)src->width * (size_t)src->height * sizeof(int32_t);

        dst->tiles = DTR_MALLOC(size);
        if (dst->tiles == NULL) {
            return false;
        }
        SDL_memcpy(dst->tiles, src->tiles, size);
    }
    if (src->object_count > 0) {
        dst->objects = DTR_CALLOC((size_t)src->object_count, sizeof(dtr_map_object_t));
        if (dst->objects == NULL) {
            return false;
        }
        dst->object_capacity = src->object_count;
        for (int32_t oi = 0; oi < src->object_count; ++oi) {
            dtr_map_object_t *obj = &dst->objects[oi];

            *obj       = src->objects[oi];
            obj->props = JS_UNDEFINED;
            if (src_ctx != NULL && dst_ctx != NULL && !JS_IsUndefined(src->objects[oi].props)) {
                obj->props = dtr_cart_copy_json_value(src_ctx, dst_ctx, src->objects[oi].props);
            }
            dst->object_count = oi + 1;
        }
    }
    return true;
}

dtr_map_level_t *
dtr_map_level_clone(const dtr_map_level_t *src, JSContext *src_ctx, JSContext *dst_ctx)
{
    dtr_map_level_t *level;

    if (src == NULL) {
        return NULL;
    }
    level = DTR_CALLOC(1, sizeof(dtr_map_level_t));
    if (level == NULL) {
        return NULL;
    }
    *level             = *src;
    level->layers      = NULL;
    level->layer_count = 0;
    if (src->layer_count > 0) {
        level->layers = DTR_CALLOC((size_t)src->layer_count, sizeof(dtr_map_layer_t));
        if (level->layers == NULL) {
            DTR_FREE(level);
            return NULL;
        }
        for (int32_t li = 0; li < src->layer_count; ++li) {
            bool cloned = prv_clone_layer(&level->layers[li], &src->layers[li], src_ctx, dst_ctx);

            level->layer_count = li + 1;
            if (!cloned) {
                dtr_map_level_destroy(level, dst_ctx);
                return NULL;
            }
        }
    }
    return level;
}

bool dtr_cart_copy_maps(dtr_cart_t *dst, const dtr_cart_t *src)
{
    if (dst == NULL || src == NULL || dst == src) {
        return false;
    }
    for (int32_t idx = 0; idx < dst->map_count; ++idx) {
        dtr_cart_free_map(dst, idx);
    }
    dst->map_count = 0;
    for (int32_t idx = 0; idx < src->map_count; ++idx) {
        dst->maps[idx] = NULL;
        if (src->maps[idx] != NULL) {
            dst->maps[idx] = dtr_map_level_clone(src->maps[idx], src->ctx, dst->ctx);
            if (dst->maps[idx] == NULL) {
                dst->map_count   = idx;
                dst->current_map = 0;
                return false;
            }
        }
        dst->map_count = idx + 1;
    }
    if (dst->current_map < 0 || dst->current_map >= dst->map_count ||
        dst->maps[dst->current_map] == NULL) {
        dst->current_map = 0;
    }
    return true;
}

void dtr_cart_destroy(dtr_cart_t *cart)
{
    if (cart == NULL) {
        return;
    }

    for (int32_t idx = 0; idx < cart->map_count; ++idx) {
        dtr_cart_free_map(cart, idx);
    }

    DTR_FREE(cart->sprite_rgba);
    DTR_FREE(cart->code);
    dtr_cart_zip_close(cart->archive);
    DTR_FREE(cart);
}
