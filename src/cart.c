/**
 * \file            cart.c
 * \brief           Cart loading, parsing, validation, and persistence
 */

#include "cart.h"

#include "cart_fs.h"
#include "cart_zip.h"
#include "runtime.h"
#include "scene_json.h"

#include <math.h>
#include <stdarg.h>

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#endif

/*
 * Upper bound of a save file's size: each slot is at most 24 chars plus a comma;
 * each key or value character escapes to at most 6 ("\\u00XX"), plus quotes,
 * colon and comma. A file that size must still load.
 */
#define DTR_CART_SAVE_WRITE_MAX                                                                    \
    ((size_t)DTR_CART_MAX_DSLOTS * 25 +                                                            \
     (size_t)DTR_CART_MAX_KV * ((DTR_CART_KEY_LEN + DTR_CART_VAL_LEN) * 6 + 6) + 64)

_Static_assert(DTR_CART_SAVE_WRITE_MAX <= DTR_CART_SAVE_MAX_BYTES,
               "the largest save file written must load");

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
    cart->display.scale_mode    = DTR_SCALE_INTEGER;
    cart->display.fullscreen    = false;
    cart->display.vsync         = true;
    cart->display.boot_screen   = true;

    // Timing defaults
    cart->timing.fps    = CONSOLE_FPS;
    cart->timing.ups    = CONSOLE_FPS;
    cart->timing.frozen = false;

    // Sprite defaults
    cart->sprites.tile_w  = CONSOLE_TILE_W;
    cart->sprites.tile_h  = CONSOLE_TILE_H;
    cart->sprites.sheet_w = 128;
    cart->sprites.sheet_h = 128;

    // Runtime defaults
    cart->runtime.mem_limit   = CONSOLE_JS_MEM_MB * 1024 * 1024;
    cart->runtime.stack_limit = CONSOLE_JS_STACK_KB * 1024;

    // Audio defaults
    cart->audio.enabled = true;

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

/**
 * \brief           Whether the cart has sound: audio.enabled, or as it was named
 *                  before, audio.channels, where 0 was off. A value of neither
 *                  kind leaves it on
 */
static bool prv_audio_enabled(JSContext *ctx, JSValue audio)
{
    JSValue val;
    bool    enabled;

    val     = JS_GetPropertyStr(ctx, audio, "enabled");
    enabled = true;
    if (JS_IsBool(val)) {
        enabled = JS_ToBool(ctx, val) > 0;
    } else if (JS_IsUndefined(val)) {
        enabled = prv_json_int(ctx, audio, "channels", 1) != 0;
    } else {
        SDL_Log("Cart: audio.enabled must be true or false; sound stays on");
    }
    JS_FreeValue(ctx, val);
    return enabled;
}

/**
 * \brief           The cart's buttons: input.mappings, or as it was named
 *                  before, input.default_mappings. The new name wins
 */
static JSValue prv_input_mappings(JSContext *ctx, JSValue input)
{
    JSValue val;

    val = JS_GetPropertyStr(ctx, input, "mappings");
    if (!JS_IsUndefined(val)) {
        return val;
    }
    return JS_GetPropertyStr(ctx, input, "default_mappings");
}

// ------------------------------------------------------------------
// Parse cart.json
// ------------------------------------------------------------------

/*
 * The slot of the map the cart starts on: the one whose file startMap gives, as maps lists it,
 * or the first
 */
static int32_t prv_start_slot(const dtr_cart_t *cart, JSContext *ctx, JSValueConst root)
{
    JSValue     val;
    const char *path;
    int32_t     slot;

    slot = -1;
    val  = JS_GetPropertyStr(ctx, root, "startMap");
    path = JS_IsString(val) ? JS_ToCString(ctx, val) : NULL;
    JS_FreeValue(ctx, val);
    if (path == NULL) {
        return 0;
    }
    if (path[0] == '\0') {
        slot = 0;
    }
    for (int32_t idx = 0; idx < cart->map_count && slot < 0; ++idx) {
        if (SDL_strcmp(cart->map_paths[idx], path) == 0) {
            slot = idx;
        }
    }
    if (slot < 0) {
        SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION,
                    "startMap: %s is not in maps, so the cart starts on the first map",
                    path);
        slot = 0;
    }
    JS_FreeCString(ctx, path);
    return slot;
}

/** The files that a list of cart.json has. Returns how many, at most \p most */
static int32_t prv_parse_files(JSContext   *ctx,
                               JSValueConst root,
                               const char  *key,
                               int32_t      most,
                               char (*paths)[512])
{
    JSValue files;
    int64_t count;

    count = 0;
    files = JS_GetPropertyStr(ctx, root, key);
    if (JS_IsArray(files)) {
        JSValue length = JS_GetPropertyStr(ctx, files, "length");

        (void)JS_ToInt64(ctx, &count, length);
        JS_FreeValue(ctx, length);
    } else if (!JS_IsUndefined(files) && !JS_IsNull(files)) {
        SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "%s: expected a list of files", key);
    }
    if (count > most) {
        SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION,
                    "%s: a cart has at most %d, so the rest are not loaded",
                    key,
                    (int)most);
        count = most;
    }
    for (int32_t idx = 0; idx < (int32_t)count; ++idx) {
        JSValue elem = JS_GetPropertyUint32(ctx, files, (uint32_t)idx);

        paths[idx][0] = '\0';
        if (JS_IsString(elem)) {
            const char *path = JS_ToCString(ctx, elem);

            if (path != NULL) {
                SDL_strlcpy(paths[idx], path, sizeof(paths[idx]));
                JS_FreeCString(ctx, path);
            }
        }
        JS_FreeValue(ctx, elem);
    }
    JS_FreeValue(ctx, files);
    return (int32_t)count;
}

bool dtr_cart_parse(dtr_cart_t *cart, JSContext *ctx, const char *json, size_t len)
{
    JSValue root;
    JSValue sub;

    dtr_cart_defaults(cart);

    root = dtr_runtime_read_json(ctx, json, len, "<cart>");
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
        cart->display.vsync         = prv_json_bool(ctx, sub, "vsync", true);
        cart->display.boot_screen   = prv_json_bool(ctx, sub, "bootScreen", true);

        // palette: a palette.hex path; anything else (such as the old number) is ignored
        {
            JSValue pal = JS_GetPropertyStr(ctx, sub, "palette");

            if (JS_IsString(pal)) {
                prv_json_str(
                    ctx, sub, "palette", cart->palette_path, sizeof(cart->palette_path), "");
            }
            JS_FreeValue(ctx, pal);
        }

        // scaleMode: "integer" (default), "letterbox", "stretch", "overscan", "expand"
        {
            char mode_str[32] = "";
            prv_json_str(ctx, sub, "scaleMode", mode_str, sizeof(mode_str), "integer");
            if (SDL_strcmp(mode_str, "letterbox") == 0)
                cart->display.scale_mode = DTR_SCALE_LETTERBOX;
            else if (SDL_strcmp(mode_str, "stretch") == 0)
                cart->display.scale_mode = DTR_SCALE_STRETCH;
            else if (SDL_strcmp(mode_str, "overscan") == 0)
                cart->display.scale_mode = DTR_SCALE_OVERSCAN;
            else if (SDL_strcmp(mode_str, "expand") == 0)
                cart->display.scale_mode = DTR_SCALE_EXPAND;
            else
                cart->display.scale_mode = DTR_SCALE_INTEGER;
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
        cart->audio.enabled = prv_audio_enabled(ctx, sub);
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
        cart->current_map = prv_start_slot(cart, ctx, root);
    }

    cart->font_count  = prv_parse_files(ctx, root, "fonts", CONSOLE_MAX_FONTS, cart->font_paths);
    cart->scene_count = prv_parse_files(ctx, root, "scenes", CONSOLE_MAX_SCENES, cart->scene_paths);

    // --- input.mappings ---
    sub = JS_GetPropertyStr(ctx, root, "input");
    if (JS_IsObject(sub)) {
        JSValue         dm;
        JSPropertyEnum *props;
        uint32_t        prop_count;

        dm = prv_input_mappings(ctx, sub);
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

/**
 * \brief           Give a cart whose screen is too small or too large the default one
 * \return          true if the screen it asks for is allowed
 */
static bool prv_validate_screen(dtr_cart_display_t *display)
{
    int32_t long_side;
    int32_t short_side;
    int32_t max_long;
    int32_t max_short;

    long_side  = SDL_max(display->width, display->height);
    short_side = SDL_min(display->width, display->height);
    max_long   = display->is_editor ? CONSOLE_EDITOR_FB_MAX_LONG : CONSOLE_FB_MAX_LONG;
    max_short  = display->is_editor ? CONSOLE_EDITOR_FB_MAX_SHORT : CONSOLE_FB_MAX_SHORT;
    if (short_side >= CONSOLE_FB_MIN_SIDE && short_side <= max_short && long_side <= max_long) {
        return true;
    }
    SDL_Log("Cart: the screen in display is %dx%d, and can be %dx%d to %dx%d, either way up: "
            "using %dx%d",
            (int)display->width,
            (int)display->height,
            CONSOLE_FB_MIN_SIDE,
            CONSOLE_FB_MIN_SIDE,
            (int)max_long,
            (int)max_short,
            CONSOLE_FB_WIDTH,
            CONSOLE_FB_HEIGHT);
    // Both sides: one of them alone would give a shape nobody asked for
    display->width  = CONSOLE_FB_WIDTH;
    display->height = CONSOLE_FB_HEIGHT;
    return false;
}

bool dtr_cart_validate(dtr_cart_t *cart)
{
    bool valid;

    valid = prv_validate_screen(&cart->display);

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

dtr_cart_save_result_t dtr_cart_save(dtr_cart_t *cart, const char *key, const char *value)
{
    int32_t idx;

    // A value cut short would be another value: refuse it, and keep the one before
    if (SDL_strlen(value) >= DTR_CART_VAL_LEN) {
        return DTR_CART_SAVE_TOO_LONG;
    }

    idx = prv_find_key(cart, key);
    if (idx >= 0) {
        if (SDL_strcmp(cart->kv_values[idx], value) == 0) {
            return DTR_CART_SAVE_SAME;
        }
        SDL_strlcpy(cart->kv_values[idx], value, sizeof(cart->kv_values[idx]));
        ++cart->kv_edits;
        return DTR_CART_SAVE_CHANGED;
    }

    if (cart->kv_count >= DTR_CART_MAX_KV) {
        return DTR_CART_SAVE_FULL;
    }

    // Truncate a long key on a character boundary: a split UTF-8 sequence would
    // make save.json invalid and lose every saved value on the next load
    SDL_utf8strlcpy(cart->kv_keys[cart->kv_count], key, sizeof(cart->kv_keys[cart->kv_count]));
    SDL_strlcpy(cart->kv_values[cart->kv_count], value, sizeof(cart->kv_values[cart->kv_count]));
    ++cart->kv_count;
    ++cart->kv_edits;
    return DTR_CART_SAVE_CHANGED;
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

bool dtr_cart_delete_key(dtr_cart_t *cart, const char *key)
{
    int32_t idx;

    idx = prv_find_key(cart, key);
    if (idx < 0) {
        return false;
    }

    // Compact: move last entry into removed slot
    --cart->kv_count;
    ++cart->kv_edits;
    if (idx < cart->kv_count) {
        SDL_strlcpy(cart->kv_keys[idx], cart->kv_keys[cart->kv_count], sizeof(cart->kv_keys[idx]));
        SDL_strlcpy(
            cart->kv_values[idx], cart->kv_values[cart->kv_count], sizeof(cart->kv_values[idx]));
    }
    return true;
}

size_t dtr_cart_longest_value(const dtr_cart_t *cart)
{
    size_t longest = 0;

    for (int32_t idx = 0; idx < cart->kv_count; ++idx) {
        size_t len = SDL_strlen(cart->kv_values[idx]);

        if (len > longest) {
            longest = len;
        }
    }
    return longest;
}

// ------------------------------------------------------------------
// Data-slot persistence (dset/dget)
// ------------------------------------------------------------------

bool dtr_cart_dset(dtr_cart_t *cart, int32_t slot, double value)
{
    if (slot < 0 || slot >= DTR_CART_MAX_DSLOTS) {
        return false;
    }
    // By its bytes: NaN is then equal to itself, and -0 differs from 0 as it does in the file
    if (SDL_memcmp(&cart->dslots[slot], &value, sizeof(value)) == 0) {
        return false;
    }
    cart->dslots[slot] = value;
    return true;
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

char *dtr_cart_save_root(const char *folder, bool make)
{
    char  *base;
    char  *dir;
    size_t len;
    char   sep;
#if !defined(__EMSCRIPTEN__)
    const char *root;

    // DITHR_SAVE_DIR moves every cart's saves, for a portable copy and for the tests
    root = SDL_getenv_unsafe("DITHR_SAVE_DIR");
    if (root != NULL && root[0] != '\0') {
        dir = NULL;
        if (SDL_asprintf(&dir, "%s/%s/", root, folder) < 0) {
            return NULL;
        }
        if (make && !SDL_CreateDirectory(dir)) {
            SDL_free(dir);
            return NULL;
        }
        return dir;
    }
#endif

    /*
     * SDL_GetPrefPath("dithr", folder) names the same folder, but makes it. Only
     * dithr's own folder is made here: SDL joins the two names with the separator
     * its answer ends in, so the cart's folder is that answer and the name.
     */
    base = SDL_GetPrefPath(NULL, "dithr");
    if (base == NULL) {
        return NULL;
    }
    len = SDL_strlen(base);
    sep = '/';
    if (len > 0) {
        sep = base[len - 1];
    }
    dir = NULL;
    if (SDL_asprintf(&dir, "%s%s%c", base, folder, sep) < 0) {
        dir = NULL;
    }
    SDL_free(base);
    if (dir != NULL && make && !SDL_CreateDirectory(dir)) {
        SDL_free(dir);
        return NULL;
    }
    return dir;
}

/**
 * \brief           Build the save-file path: <save root of "<title>-<hash>">/save.json
 *
 * The hash comes from where the cart is (dtr_cart_set_origin), not from its title.
 * The folder is made only with \p make, which a write passes: a cart that never
 * saves leaves no folder behind.
 */
static bool prv_save_path(dtr_cart_t *cart, bool make, char *out, size_t out_sz)
{
    char  folder[sizeof(cart->meta.title) + 17];
    char *pref;
    int   written;

    out[0] = '\0';

    dtr_cart_save_folder(cart, folder, sizeof(folder));
    pref = dtr_cart_save_root(folder, make);
    if (pref == NULL) {
        return false;
    }

    written = SDL_snprintf(out, out_sz, "%ssave.json", pref);
    SDL_free(pref);
    if (written < 0 || (size_t)written >= out_sz) {
        out[0] = '\0';
        return false;
    }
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
                } else if (*pos + 1 < cap) {
                    // Most bytes: no format to read for each one of a 4095-byte value
                    buf[*pos] = (char)*chr;
                    ++*pos;
                    buf[*pos] = '\0';
                }
                break;
        }
    }
    prv_append(buf, cap, pos, "\"");
}

/**
 * \brief           Rename a save file that could not be loaded to a name beside it
 *
 * \return          true when it is out of the way (or there is none)
 */
static bool prv_keep_damaged_save(const char *path)
{
    SDL_PathInfo info;
    SDL_Time     now;
    char         aside[560];

    if (!SDL_GetPathInfo(path, &info)) {
        return true; // gone since: nothing to keep
    }
    now = 0;
    if (!SDL_GetCurrentTime(&now)) {
        now = 0;
    }
    SDL_snprintf(aside, sizeof(aside), "%s.damaged-%lld", path, (long long)(now / 1000000000));
    for (int32_t attempt = 0; attempt < 100; ++attempt) {
        SDL_PathInfo other;
        char         name[600];

        if (attempt == 0) {
            SDL_strlcpy(name, aside, sizeof(name));
        } else {
            SDL_snprintf(name, sizeof(name), "%s.%d", aside, (int)attempt);
        }
        if (SDL_GetPathInfo(name, &other)) {
            continue;
        }
        if (SDL_RenamePath(path, name)) {
            SDL_Log("persist: kept the unreadable save as %s", name);
            return true;
        }
        break;
    }
    SDL_Log("persist: could not keep the unreadable save %s aside: %s", path, SDL_GetError());
    return false;
}

bool dtr_cart_persist_flush(dtr_cart_t *cart)
{
    if (cart == NULL || !cart->save_dirty) {
        return true;
    }
    return dtr_cart_persist_save(cart);
}

bool dtr_cart_persist_close(dtr_cart_t *cart)
{
    if (cart == NULL || (!cart->save_dirty && !cart->save_unwritten)) {
        return true;
    }
    return dtr_cart_persist_save(cart);
}

static bool prv_persist_write(dtr_cart_t *cart);

bool dtr_cart_persist_save(dtr_cart_t *cart)
{
    bool wrote;

    /*
     * A failed write is not retried every frame. It is tried again when a
     * cart.save/dset next changes the data, when the app goes to the
     * background, and when the cart closes: see dtr_cart_persist_close.
     */
    cart->save_dirty     = false;
    wrote                = prv_persist_write(cart);
    cart->save_unwritten = !wrote;
    return wrote;
}

static bool prv_persist_write(dtr_cart_t *cart)
{
    char    path[512];
    char   *buf;
    size_t  cap;
    size_t  pos;
    int32_t idx;
    bool    first;

    if (!prv_save_path(cart, true, path, sizeof(path))) {
        return false;
    }

    cap = DTR_CART_SAVE_WRITE_MAX;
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

        // A save that did not load is the player's: keep it beside the new one, never over it
        if (cart->save_load_failed) {
            if (!prv_keep_damaged_save(path)) {
                DTR_FREE(buf);
                return false;
            }
            cart->save_load_failed = false;
        }

#ifdef __EMSCRIPTEN__
        ok = SDL_SaveFile(path, buf, pos);
#else
        // Never seen half-written: a crash mid-write must not leave a save the next start can't
        // read
        ok = dtr_cart_fs_save_atomic(path, buf, pos);
#endif
        if (!ok) {
            SDL_Log("persist: failed to write %s: %s", path, SDL_GetError());
        }
        DTR_FREE(buf);

#ifdef __EMSCRIPTEN__
        // Flush virtual FS to IndexedDB so data survives tab close
        if (ok) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wvariadic-macro-arguments-omitted"
            // Not after a start-up sync that failed or timed out (see main.c): the empty virtual
            // FS would be reconciled over what is stored
            EM_ASM(if (!Module.dtrNoPersist) FS.syncfs(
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

    if (!prv_save_path(cart, false, path, sizeof(path))) {
        return false;
    }

    {
        SDL_PathInfo info;

        // A save file larger than the limit is not read at all
        if (SDL_GetPathInfo(path, &info) && info.type == SDL_PATHTYPE_FILE &&
            info.size > DTR_CART_SAVE_MAX_BYTES) {
            SDL_Log("persist: %s is over %d bytes, not loaded", path, (int)DTR_CART_SAVE_MAX_BYTES);
            cart->save_load_failed = true;
            return false;
        }
    }

    json = (char *)SDL_LoadFile(path, &len);
    if (json == NULL) {
        SDL_PathInfo info;

        // No save file is not an error; one that is there and can't be read is kept
        if (SDL_GetPathInfo(path, &info)) {
            SDL_Log("persist: failed to read %s: %s", path, SDL_GetError());
            cart->save_load_failed = true;
            return false;
        }
        return true;
    }
    if (len > DTR_CART_SAVE_MAX_BYTES || !dtr_cart_persist_parse(cart, json, len)) {
        SDL_Log("persist: failed to parse %s", path);
        cart->save_load_failed = true;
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
    // Far more than a save needs, and little enough for a browser (see dtr_runtime_read_json)
    JS_SetMaxStackSize(jrt, (size_t)64 * 1024);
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
                    // A file edited by hand can hold longer ones: cut them between characters
                    SDL_utf8strlcpy(
                        cart->kv_keys[cart->kv_count], key, sizeof(cart->kv_keys[cart->kv_count]));
                    SDL_utf8strlcpy(cart->kv_values[cart->kv_count],
                                    str,
                                    sizeof(cart->kv_values[cart->kv_count]));
                    ++cart->kv_count;
                    ++cart->kv_edits;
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

// ------------------------------------------------------------------
// Scenes
// ------------------------------------------------------------------

void dtr_cart_free_scene(dtr_cart_t *cart, int32_t idx)
{
    if (cart == NULL || idx < 0 || idx >= cart->scene_count) {
        return;
    }
    dtr_scene_destroy(cart->scenes[idx], cart->ctx);
    cart->scenes[idx] = NULL;
}

dtr_scene_t *dtr_cart_scene(dtr_cart_t *cart, int32_t tile_w, int32_t tile_h)
{
    dtr_scene_t *scene;

    if (cart->current_scene < 0 || cart->current_scene >= cart->scene_count) {
        return NULL;
    }
    scene = cart->scenes[cart->current_scene];
    if (scene != NULL && (!scene->built || scene->tile_w != tile_w || scene->tile_h != tile_h)) {
        (void)dtr_scene_build(scene, tile_w, tile_h);
    }
    return scene;
}

bool dtr_cart_use_scene(dtr_cart_t *cart, const char *name, int32_t tile_w, int32_t tile_h)
{
    for (int32_t idx = 0; idx < cart->scene_count; ++idx) {
        if (cart->scenes[idx] != NULL && SDL_strcmp(cart->scenes[idx]->name, name) == 0) {
            if (idx != cart->current_scene && cart->current_scene < cart->scene_count) {
                dtr_scene_unbuild(cart->scenes[cart->current_scene]);
            }
            cart->current_scene = idx;
            (void)dtr_cart_scene(cart, tile_w, tile_h);
            return true;
        }
    }
    return false;
}

// An array or object a copy is working through
typedef struct {
    JSValue         src;      // What is read, held for the time it takes
    JSValue         dst;      // Its copy, filled item by item
    JSPropertyEnum *tab;      // An object's property names
    uint32_t        count;    // Names, or the array's length
    uint32_t        next;     // Item to read next
    bool            is_array; // An array: items by index, none left out
} prv_copy_frame_t;

/*
 * One copy of a value between contexts. The values nested in one another are
 * worked through on a stack of its own, not by a function calling itself.
 */
typedef struct {
    JSContext       *src;
    JSContext       *dst;
    JSClassID        plain; // The class of a plain object of src
    int32_t          nodes; // Items read so far
    int32_t          depth; // Frames in use
    prv_copy_frame_t stack[DTR_PROPS_MAX_DEPTH];
} prv_copy_t;

// What a value is to a copy: one that can't go on, a value by itself, one holding others
typedef enum {
    PRV_COPY_FAIL,
    PRV_COPY_LEAF,
    PRV_COPY_NEST,
} prv_copy_kind_t;

// Drop an error of a context: the copy fails, it does not throw
static void prv_copy_clear(JSContext *ctx)
{
    if (JS_HasException(ctx)) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }
}

/**
 * \brief           Whether an object is the namespace of a module (import * as ns)
 *
 * Reading an export of one that has no value yet throws, and making that error calls
 * Error.prepareStackTrace, which is the cart's. QuickJS has no question for it, but it
 * is of a class of its own that has the name of a plain object's, "Object". So is what
 * JSON.rawJSON makes, which is no plain data either.
 */
static bool prv_copy_is_module(const prv_copy_t *cpy, JSValueConst val)
{
    JSRuntime *rtm;
    JSClassID  cls;
    JSAtom     name;
    JSAtom     plain;
    bool       same;

    cls = JS_GetClassID(val);
    if (cls == cpy->plain) {
        return false;
    }
    rtm   = JS_GetRuntime(cpy->src);
    name  = JS_GetClassName(rtm, cls);
    plain = JS_GetClassName(rtm, cpy->plain);
    same  = name == plain;
    JS_FreeAtomRT(rtm, name);
    JS_FreeAtomRT(rtm, plain);
    return same;
}

/**
 * \brief           Copy a value that holds no others
 * \param[out]      out: The copy; JS_UNDEFINED for a value that is left out, and
 *                  for an array or object, which prv_copy_enter starts on
 */
static prv_copy_kind_t prv_copy_leaf(prv_copy_t *cpy, JSValueConst val, JSValue *out)
{
    *out = JS_UNDEFINED;
    if (JS_IsNull(val)) {
        *out = JS_NULL;
        return PRV_COPY_LEAF;
    }
    if (JS_IsBool(val)) {
        *out = JS_NewBool(cpy->dst, JS_VALUE_GET_BOOL(val) != 0);
        return PRV_COPY_LEAF;
    }
    if (JS_IsNumber(val)) {
        double num = 0.0;

        // Of a number: no code runs
        (void)JS_ToFloat64(cpy->src, &num, val);
        *out = isfinite(num) ? JS_NewNumber(cpy->dst, num) : JS_NULL;
        return PRV_COPY_LEAF;
    }
    if (JS_IsString(val)) {
        const char *str;
        size_t      len;

        str = JS_ToCStringLen(cpy->src, &len, val);
        if (str == NULL) {
            prv_copy_clear(cpy->src);
            return PRV_COPY_FAIL;
        }
        *out = JS_NewStringLen(cpy->dst, str, len);
        JS_FreeCString(cpy->src, str);
        if (JS_IsException(*out)) {
            prv_copy_clear(cpy->dst);
            *out = JS_UNDEFINED;
            return PRV_COPY_FAIL;
        }
        return PRV_COPY_LEAF;
    }
    // A Proxy answers every question with code; a function is no data
    if (!JS_IsObject(val) || JS_IsProxy(val) || JS_IsFunction(cpy->src, val) ||
        prv_copy_is_module(cpy, val)) {
        return PRV_COPY_LEAF;
    }
    return PRV_COPY_NEST;
}

/**
 * \brief           Start on an array or object: a frame to read it, an empty copy to fill
 * \return          false if it nests too deep, is too long or memory ran out
 */
static bool prv_copy_enter(prv_copy_t *cpy, JSValueConst val)
{
    prv_copy_frame_t *frm;

    if (cpy->depth >= DTR_PROPS_MAX_DEPTH) {
        return false;
    }
    frm           = &cpy->stack[cpy->depth];
    frm->tab      = NULL;
    frm->count    = 0;
    frm->next     = 0;
    frm->is_array = JS_IsArray(val);
    if (frm->is_array) {
        int64_t len;

        if (JS_GetLength(cpy->src, val, &len) < 0) {
            prv_copy_clear(cpy->src);
            return false;
        }
        if (len > DTR_PROPS_MAX_NODES) {
            return false;
        }
        frm->count = (uint32_t)len;
        frm->dst   = JS_NewArray(cpy->dst);
    } else {
        if (JS_GetOwnPropertyNames(
                cpy->src, &frm->tab, &frm->count, val, JS_GPN_STRING_MASK | JS_GPN_ENUM_ONLY) < 0) {
            prv_copy_clear(cpy->src);
            return false;
        }
        frm->dst = JS_NewObject(cpy->dst);
    }
    if (JS_IsException(frm->dst)) {
        prv_copy_clear(cpy->dst);
        if (frm->tab != NULL) {
            JS_FreePropertyEnum(cpy->src, frm->tab, frm->count);
        }
        return false;
    }
    frm->src = JS_DupValue(cpy->src, val);
    cpy->depth += 1;
    return true;
}

/**
 * \brief           Leave the innermost frame
 * \return          Its copy, which is the caller's now
 */
static JSValue prv_copy_leave(prv_copy_t *cpy)
{
    prv_copy_frame_t *frm;

    cpy->depth -= 1;
    frm = &cpy->stack[cpy->depth];
    if (frm->tab != NULL) {
        JS_FreePropertyEnum(cpy->src, frm->tab, frm->count);
    }
    JS_FreeValue(cpy->src, frm->src);
    return frm->dst;
}

/**
 * \brief           Put a copied item into the innermost frame's copy, in the place of
 *                  the item read last
 * \param[in]       item: The copy, taken over; JS_UNDEFINED for an item left out
 */
static bool prv_copy_attach(prv_copy_t *cpy, JSValue item)
{
    prv_copy_frame_t *frm;
    const char       *name;
    size_t            name_len;
    JSAtom            key;
    JSValue           text;
    int               res;

    frm = &cpy->stack[cpy->depth - 1];
    if (frm->is_array) {
        // A hole, and what JSON leaves out, is null in an array
        if (JS_IsUndefined(item)) {
            item = JS_NULL;
        }
        if (JS_DefinePropertyValueUint32(cpy->dst, frm->dst, frm->next - 1, item, JS_PROP_C_W_E) <
            0) {
            prv_copy_clear(cpy->dst);
            return false;
        }
        return true;
    }
    if (JS_IsUndefined(item)) {
        return true;
    }
    // Atoms belong to a runtime: the name crosses as text
    name = JS_AtomToCStringLen(cpy->src, &name_len, frm->tab[frm->next - 1].atom);
    if (name == NULL) {
        prv_copy_clear(cpy->src);
        JS_FreeValue(cpy->dst, item);
        return false;
    }
    /*
     * Through a string: JS_NewAtomLen looks the UTF-8 bytes up among the
     * Latin-1 names the context already has, and "\xC3\xA9" finds another name
     */
    text = JS_NewStringLen(cpy->dst, name, name_len);
    JS_FreeCString(cpy->src, name);
    key = JS_IsException(text) ? JS_ATOM_NULL : JS_ValueToAtom(cpy->dst, text);
    JS_FreeValue(cpy->dst, text);
    if (key == JS_ATOM_NULL) {
        prv_copy_clear(cpy->dst);
        JS_FreeValue(cpy->dst, item);
        return false;
    }
    // Defined, not set: no setter of the other context's prototypes runs
    res = JS_DefinePropertyValue(cpy->dst, frm->dst, key, item, JS_PROP_C_W_E);
    JS_FreeAtom(cpy->dst, key);
    if (res < 0) {
        prv_copy_clear(cpy->dst);
        return false;
    }
    return true;
}

/**
 * \brief           Read the next item of the innermost frame: copy it into place, or
 *                  start on it if it holds others
 * \return          false if the copy must stop
 */
static bool prv_copy_step(prv_copy_t *cpy)
{
    prv_copy_frame_t    *frm;
    JSPropertyDescriptor desc;
    JSAtom               atom;
    JSValue              item;
    prv_copy_kind_t      kind;
    int                  found;
    bool                 done;

    frm = &cpy->stack[cpy->depth - 1];
    cpy->nodes += 1;
    if (cpy->nodes > DTR_PROPS_MAX_NODES) {
        return false;
    }
    atom = frm->is_array ? JS_NewAtomUInt32(cpy->src, frm->next) :
                           JS_DupAtom(cpy->src, frm->tab[frm->next].atom);
    frm->next += 1;
    // The descriptor, not the value: reading the value would call a getter
    found = JS_GetOwnProperty(cpy->src, &desc, frm->src, atom);
    JS_FreeAtom(cpy->src, atom);
    if (found < 0) {
        prv_copy_clear(cpy->src);
        return false;
    }
    if (found == 0) {
        return prv_copy_attach(cpy, JS_UNDEFINED);
    }
    item = JS_UNDEFINED;
    kind = PRV_COPY_LEAF;
    if ((desc.flags & JS_PROP_GETSET) == 0) {
        kind = prv_copy_leaf(cpy, desc.value, &item);
    }
    if (kind == PRV_COPY_LEAF) {
        done = prv_copy_attach(cpy, item);
    } else {
        done = kind == PRV_COPY_NEST && prv_copy_enter(cpy, desc.value);
    }
    JS_FreeValue(cpy->src, desc.value);
    JS_FreeValue(cpy->src, desc.getter);
    JS_FreeValue(cpy->src, desc.setter);
    return done;
}

JSValue dtr_cart_copy_json_value(JSContext *src, JSContext *dst, JSValueConst val)
{
    prv_copy_t      cpy;
    prv_copy_kind_t kind;
    JSValue         copy;
    JSValue         plain;
    bool            done;

    plain = JS_NewObject(src);
    if (JS_IsException(plain)) {
        prv_copy_clear(src);
        return JS_UNDEFINED;
    }
    cpy.src   = src;
    cpy.dst   = dst;
    cpy.plain = JS_GetClassID(plain);
    cpy.nodes = 0;
    cpy.depth = 0;
    JS_FreeValue(src, plain);
    kind = prv_copy_leaf(&cpy, val, &copy);
    if (kind != PRV_COPY_NEST) {
        return copy;
    }
    done = prv_copy_enter(&cpy, val);
    while (done && cpy.depth > 0) {
        const prv_copy_frame_t *frm = &cpy.stack[cpy.depth - 1];

        if (frm->next < frm->count) {
            done = prv_copy_step(&cpy);
            continue;
        }
        // Read to its end: its copy goes into the one it was found in
        copy = prv_copy_leave(&cpy);
        if (cpy.depth > 0) {
            done = prv_copy_attach(&cpy, copy);
            copy = JS_UNDEFINED;
        }
    }
    if (!done) {
        while (cpy.depth > 0) {
            JS_FreeValue(dst, prv_copy_leave(&cpy));
        }
        return JS_UNDEFINED;
    }
    return copy;
}

/** Move an object's props to another context. With no context to move them from they are gone */
static void prv_rebind_props(JSContext *old_ctx, JSContext *new_ctx, JSValue *props)
{
    JSValue copy = JS_UNDEFINED;

    if (JS_IsUndefined(*props)) {
        return;
    }
    if (old_ctx != NULL) {
        copy = dtr_cart_copy_json_value(old_ctx, new_ctx, *props);
        JS_FreeValue(old_ctx, *props);
    }
    *props = copy;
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
                prv_rebind_props(cart->ctx, new_ctx, &level->layers[li].objects[oi].props);
            }
        }
    }
    for (int32_t idx = 0; idx < cart->scene_count; ++idx) {
        dtr_scene_t *scene = cart->scenes[idx];

        for (int32_t oi = 0; scene != NULL && oi < scene->object_count; ++oi) {
            prv_rebind_props(cart->ctx, new_ctx, &scene->objects[oi].props);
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

bool dtr_map_level_move_layer(dtr_map_level_t *level, int32_t from, int32_t to)
{
    dtr_map_layer_t moved;

    if (level == NULL || from < 0 || from >= level->layer_count || to < 0 ||
        to >= level->layer_count) {
        return false;
    }
    moved = level->layers[from];
    for (int32_t idx = from; idx < to; ++idx) {
        level->layers[idx] = level->layers[idx + 1];
    }
    for (int32_t idx = from; idx > to; --idx) {
        level->layers[idx] = level->layers[idx - 1];
    }
    level->layers[to] = moved;
    return true;
}

// Make the map of a name the one in use, unless the one in use has that name or none does
static void prv_use_map_named(dtr_cart_t *cart, const char *name)
{
    if (name[0] == '\0' ||
        (cart->current_map < cart->map_count && cart->maps[cart->current_map] != NULL &&
         SDL_strcmp(cart->maps[cart->current_map]->name, name) == 0)) {
        return;
    }
    for (int32_t idx = 0; idx < cart->map_count; ++idx) {
        if (cart->maps[idx] != NULL && SDL_strcmp(cart->maps[idx]->name, name) == 0) {
            cart->current_map = idx;
            return;
        }
    }
}

bool dtr_cart_copy_maps(dtr_cart_t *dst, const dtr_cart_t *src)
{
    char used[sizeof(((dtr_map_level_t *)0)->name)];

    if (dst == NULL || src == NULL || dst == src) {
        return false;
    }
    // A map can have been taken out before the one in use, which is then in another slot
    used[0] = '\0';
    if (dst->current_map >= 0 && dst->current_map < dst->map_count &&
        dst->maps[dst->current_map] != NULL) {
        SDL_strlcpy(used, dst->maps[dst->current_map]->name, sizeof(used));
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
    prv_use_map_named(dst, used);
    if (dst->current_map < 0 || dst->current_map >= dst->map_count ||
        dst->maps[dst->current_map] == NULL) {
        dst->current_map = 0;
    }
    return true;
}

// Move and hide the parts of a scene, not built yet, as those with their names are in another
static void prv_pose_parts(dtr_scene_t *scene, const dtr_scene_t *was)
{
    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        dtr_scene_part_t *part = &scene->parts[idx];
        const int32_t     old  = dtr_scene_find_part(was, part->name);

        if (old >= 0) {
            part->hidden = was->parts[old].hidden;
            part->turn   = was->parts[old].turn;
            SDL_memcpy(part->move, was->parts[old].move, sizeof(part->move));
        }
    }
}

bool dtr_cart_copy_scenes(dtr_cart_t *dst, const dtr_cart_t *src)
{
    const int32_t used  = dst != NULL ? dst->current_scene : 0;
    dtr_scene_t  *was   = NULL;
    const int32_t count = dst != NULL ? dst->scene_count : 0;
    bool          all   = true;
    bool          kept  = false;

    if (dst == NULL || src == NULL || dst == src) {
        return false;
    }
    if (dst->current_scene >= 0 && dst->current_scene < dst->scene_count) {
        was                             = dst->scenes[dst->current_scene];
        dst->scenes[dst->current_scene] = NULL;
    }
    for (int32_t idx = 0; idx < dst->scene_count; ++idx) {
        dtr_cart_free_scene(dst, idx);
    }
    dst->scene_count = src->scene_count;
    if (dst->current_scene >= dst->scene_count) {
        dst->current_scene = 0;
    }
    for (int32_t idx = 0; idx < src->scene_count; ++idx) {
        size_t len  = 0;
        char  *text = NULL;

        if (src->scenes[idx] == NULL) {
            continue;
        }
        // By way of its text: the props of its objects are of another JS context
        text = dtr_scene_json_write(src->ctx, src->scenes[idx], &len);
        if (text == NULL || !dtr_scene_json_parse(dst->ctx, text, len, &dst->scenes[idx])) {
            all = false;
        } else if (was != NULL && SDL_strcmp(dst->scenes[idx]->name, was->name) == 0 &&
                   (!kept || idx == used)) {
            // Of several with its name, the one in its slot
            kept               = true;
            dst->current_scene = idx;
            prv_pose_parts(dst->scenes[idx], was);
        }
        DTR_FREE(text);
    }
    // None has its name, and as many parts are in its slot: it has another name now
    if (was != NULL && !kept && dst->scene_count == count && dst->scenes[used] != NULL &&
        dst->scenes[used]->part_count == was->part_count) {
        prv_pose_parts(dst->scenes[used], was);
    }
    dtr_scene_destroy(was, dst->ctx);
    return all;
}

void dtr_cart_destroy(dtr_cart_t *cart)
{
    if (cart == NULL) {
        return;
    }

    for (int32_t idx = 0; idx < cart->map_count; ++idx) {
        dtr_cart_free_map(cart, idx);
    }
    for (int32_t idx = 0; idx < cart->scene_count; ++idx) {
        dtr_cart_free_scene(cart, idx);
    }

    DTR_FREE(cart->sprite_rgba);
    DTR_FREE(cart->code);
    dtr_cart_zip_close(cart->archive);
    DTR_FREE(cart);
}
