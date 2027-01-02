/**
 * \file            test_console.c
 * \brief           Unit tests for the console lifecycle
 */

#include "api/api_common.h"
#include "audio.h"
#include "cart.h"
#include "console.h"
#include "event.h"
#include "graphics.h"
#include "host.h"
#include "input.h"
#include "mouse.h"
#include "runtime.h"
#include "test_harness.h"
#include "test_save_dir.h"
#include "test_zip_writer.h"

#include <SDL3/SDL.h>

#ifdef _WIN32
#include <direct.h>
#else
#include <unistd.h>
#endif

// ------------------------------------------------------------------
// NULL safety
// ------------------------------------------------------------------

static void test_console_destroy_null(void)
{
    dtr_console_destroy(NULL); // must not crash
    DTR_PASS();
}

static void test_console_reload_null(void)
{
    DTR_ASSERT(!dtr_console_reload(NULL));
    DTR_PASS();
}

static void test_console_reload_assets_null(void)
{
    DTR_ASSERT(!dtr_console_reload_assets(NULL));
    DTR_PASS();
}

// ------------------------------------------------------------------
// Lifecycle: create with nonexistent cart (uses defaults)
// ------------------------------------------------------------------

static void test_console_create_no_cart(void)
{
    dtr_console_t *con;

    // Verify struct layout matches between library and test translation unit
    DTR_ASSERT_EQ_INT((long long)dtr_console_sizeof(), (long long)sizeof(dtr_console_t));

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);

    // Verify subsystem pointers were populated
    DTR_ASSERT(con->runtime != NULL);
    DTR_ASSERT(con->graphics != NULL);
    DTR_ASSERT(con->keys != NULL);
    DTR_ASSERT(con->mouse != NULL);
    DTR_ASSERT(con->gamepads != NULL);
    DTR_ASSERT(con->input != NULL);
    DTR_ASSERT(con->events != NULL);
    DTR_ASSERT(con->cart != NULL);

    // The postfx namespace was removed
    {
        JSValue val;

        val = JS_Eval(
            con->runtime->ctx, "typeof postfx === 'undefined'", 29, "<test>", JS_EVAL_TYPE_GLOBAL);
        DTR_ASSERT(!JS_IsException(val));
        DTR_ASSERT(JS_ToBool(con->runtime->ctx, val));
        JS_FreeValue(con->runtime->ctx, val);
    }

    // Verify default framebuffer dimensions
    DTR_ASSERT(con->fb_width > 0);
    DTR_ASSERT(con->fb_height > 0);

    // A console alone has no window: a host shows it
    DTR_ASSERT_NULL(con->host);

#if DEV_BUILD
    DTR_ASSERT_EQ_INT(con->watch_asset_mtime, 0);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);
#endif

    dtr_console_destroy(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// iterate: single frame must not crash
// ------------------------------------------------------------------

static void test_console_iterate_once(void)
{
    dtr_console_t *con;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);

    con->running = true;
    dtr_console_iterate(con);

    // Frame count should have advanced
    DTR_ASSERT(con->frame_count >= 1);

    dtr_console_destroy(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// event: quit event sets running to false
// ------------------------------------------------------------------

static void test_console_event_quit(void)
{
    dtr_host_t *host;
    SDL_Event   ev;

    host = dtr_host_create("__nonexistent_cart__.json", NULL);
    DTR_ASSERT(host != NULL);
    DTR_ASSERT(dtr_host_main(host)->running);

    SDL_memset(&ev, 0, sizeof(ev));
    ev.type = SDL_EVENT_QUIT;
    dtr_host_event(host, &ev);

    DTR_ASSERT(!dtr_host_main(host)->running);
    DTR_ASSERT(!dtr_host_iterate(host));

    dtr_host_destroy(host);
    DTR_PASS();
}

// ------------------------------------------------------------------
// host: shows its console, and keeps its window when the cart restarts
// ------------------------------------------------------------------

static void test_host_presents_and_restarts(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    SDL_Window                 *window;

    host = dtr_host_create("__nonexistent_cart__.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT_NOT_NULL(host->window);
    DTR_ASSERT_NOT_NULL(host->renderer);
    DTR_ASSERT_NOT_NULL(host->programs[DTR_HOST_MAIN].texture);
    DTR_ASSERT(dtr_host_main(host)->host == host);
    if (dtr_host_main(host)->audio != NULL) {
        DTR_ASSERT(dtr_audio_get_master_volume(dtr_host_main(host)->audio) == 0.0f);
    }

    // The console renders a frame and the host presents it
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_host_main(host)->frame_ready);

    // sys.restart(): a new console, the same window, still muted
    DTR_ASSERT(dtr_host_main(host)->frame_count > 0);
    window                       = host->window;
    dtr_host_main(host)->restart = true;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT((int32_t)dtr_host_main(host)->frame_count, 0);
    DTR_ASSERT(dtr_host_main(host)->host == host);
    DTR_ASSERT(host->window == window);
    if (dtr_host_main(host)->audio != NULL) {
        DTR_ASSERT(dtr_audio_get_master_volume(dtr_host_main(host)->audio) == 0.0f);
    }

    dtr_host_destroy(host);
    DTR_PASS();
}

// ------------------------------------------------------------------
// reload_assets: safe on default console (no assets to load)
// ------------------------------------------------------------------

static void test_console_reload_assets_empty(void)
{
    dtr_console_t *con;
    bool           ok;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);

    ok = dtr_console_reload_assets(con);
    DTR_ASSERT(ok);

    dtr_console_destroy(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// reload: full round-trip with on-disk JS file
// ------------------------------------------------------------------

#if DEV_BUILD
// The name of the folder a path ends in, with or without a trailing separator
static void prv_folder_name(const char *path, char *out, size_t out_size)
{
    size_t end   = SDL_strlen(path);
    size_t start = 0;

    while (end > 0 && (path[end - 1] == '/' || path[end - 1] == '\\')) {
        --end;
    }
    for (size_t i = 0; i < end; ++i) {
        if (path[i] == '/' || path[i] == '\\') {
            start = i + 1;
        }
    }
    SDL_strlcpy(out, path + start, SDL_min(out_size, end - start + 1));
}
#endif

static void test_console_reload_roundtrip(void)
{
#if DEV_BUILD
    dtr_console_t *con;
    char          *cwd;
    char           js_path[1024];
    char           folder[256];
    const char    *src1 = "globalThis.__rl = 1;";
    const char    *src2 = "globalThis.__rl = 2; gfx.font('sm'); gfx.pal(5, 6); gfx.palt(1, true);"
                          "cam.set(7, 7); gfx.tex(1, 2, 3, 4); gfx.light(9);";
    bool           ok;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);

    // Wire up an on-disk JS file under a known sandbox base.
    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    SDL_strlcpy(con->cart->base_path, cwd, sizeof(con->cart->base_path));
    SDL_free(cwd);

    SDL_strlcpy(con->cart->code_path, "__dtr_reload_test.js", sizeof(con->cart->code_path));
    SDL_snprintf(js_path, sizeof(js_path), "%s/%s", con->cart->base_path, con->cart->code_path);

    // Initial load
    DTR_ASSERT(SDL_SaveFile(js_path, src1, SDL_strlen(src1)));
    ok = dtr_console_reload(con);
    DTR_ASSERT(ok);

    // Mutate source and reload again; the game had set a font size
    dtr_gfx_font_size(con->graphics, DTR_FONT_SIZE_MD);
    DTR_ASSERT(dtr_gfx_font_family(con->graphics, DTR_FONT_FAMILY_MAVEE));
    dtr_gfx_font_style(con->graphics, DTR_FONT_STYLE_ITALIC);
    dtr_gfx_pal(con->graphics, 3, 9, false);
    dtr_gfx_palt(con->graphics, 0, false);
    dtr_gfx_palt(con->graphics, 7, true);
    dtr_gfx_palt(con->graphics, 8, true);
    dtr_gfx_tex(con->graphics, 64, 0, 32, 16);
    dtr_gfx_tex_map(con->graphics, 2, 5, false);
    dtr_gfx_light_from(con->graphics, 3.0, 4.0, 0.5);
    // and had been warned of a limit, once
    con->graphics->draw_list.warned = true;
    con->tween.warned               = true;
    con->cart->save_warned          = true;
    con->old_calls                  = 1;
    // and was drawing its HUD, with the camera on its way to 100
    dtr_gfx_camera_follow(con->graphics, 100.0, 0.0, 0.5);
    dtr_gfx_camera(con->graphics, 0, 0);
    // and had once run more tweens than it does now
    dtr_usage_set(&con->usage, DTR_USAGE_TWEENS, 9.0);
    dtr_usage_set(&con->usage, DTR_USAGE_TWEENS, 2.0);
    dtr_usage_set(&con->usage, DTR_USAGE_HEAP, 3.5);
    DTR_ASSERT(SDL_SaveFile(js_path, src2, SDL_strlen(src2)));
    ok = dtr_console_reload(con);
    DTR_ASSERT(ok);

    // The new code's most starts again from what runs now
    DTR_ASSERT(con->usage.counts[DTR_USAGE_TWEENS].most == 2.0);
    DTR_ASSERT(con->usage.counts[DTR_USAGE_TWEENS].now == 2.0);
    // and its memory is its own, measured when asked
    DTR_ASSERT(con->usage.counts[DTR_USAGE_HEAP].most == 0.0);

    // New code is warned again
    DTR_ASSERT(!con->graphics->draw_list.warned);
    DTR_ASSERT(!con->tween.warned);
    DTR_ASSERT(!con->cart->save_warned);
    DTR_ASSERT(con->old_calls == 0);

    // The palette tables are kept over what the new code set as it loaded,
    // and the counts drawing goes by match them
    DTR_ASSERT_EQ_INT(con->graphics->draw_pal[3], 9);
    DTR_ASSERT_EQ_INT(con->graphics->draw_pal[5], 5);
    DTR_ASSERT_EQ_INT(con->graphics->pal_remapped, 1);
    DTR_ASSERT_EQ_INT(con->graphics->transp_count, 2);

    // So is the texture that lines are drawn from
    DTR_ASSERT(!con->graphics->tex.whole);
    DTR_ASSERT_EQ_INT(con->graphics->tex.x, 64);
    DTR_ASSERT_EQ_INT(con->graphics->tex.w, 32);
    DTR_ASSERT_EQ_INT(con->graphics->tex.h, 16);
    DTR_ASSERT(con->graphics->tex.map);
    DTR_ASSERT(!con->graphics->tex.map_current);
    DTR_ASSERT_EQ_INT(con->graphics->tex.map_layer, 2);
    DTR_ASSERT_EQ_INT(con->graphics->tex.map_slot, 5);

    // and where their light comes from
    DTR_ASSERT(con->graphics->light.from_map);
    DTR_ASSERT(con->graphics->light.x == 3.0);
    DTR_ASSERT(con->graphics->light.step == 0.5);

    // The font size the game had set is kept, as the custom font is, over
    // one set as the new code loads; so are its family and its style
    DTR_ASSERT_EQ_INT(con->graphics->font_size, DTR_FONT_SIZE_MD);
    DTR_ASSERT_EQ_INT(con->graphics->font_family, DTR_FONT_FAMILY_MAVEE);
    DTR_ASSERT_EQ_INT(con->graphics->font_style, DTR_FONT_STYLE_ITALIC);

    // The camera goes on from where it was, not from where the new code set it as it loaded
    DTR_ASSERT_EQ_INT(con->graphics->camera_x, 0);
    dtr_gfx_camera_follow(con->graphics, 100.0, 0.0, 0.5);
    DTR_ASSERT_EQ_INT(con->graphics->camera_x, 75);

    // Code outside the cart is not read on reload, as it is not at start
    // (a path that does reach the file: up, and back into the folder by name)
    prv_folder_name(con->cart->base_path, folder, sizeof(folder));
    SDL_snprintf(
        con->cart->code_path, sizeof(con->cart->code_path), "../%s/__dtr_reload_test.js", folder);
    DTR_ASSERT(SDL_GetPathInfo(js_path, NULL));
    DTR_ASSERT(!dtr_console_reload(con));

    // Cleanup test file
    SDL_RemovePath(js_path);

    dtr_console_destroy(con);
#endif
    DTR_PASS();
}

// ------------------------------------------------------------------
// The cart's fonts: from disk, and kept over a reload
// ------------------------------------------------------------------

static void prv_save_font(const char *path, const char *name, int height, const char *more)
{
    char json[256];

    SDL_snprintf(
        json,
        sizeof(json),
        "{\"name\":\"%s\",\"height\":%d,\"width\":%d,\"letters\":{\"\\u00e9\":{\"rows\":\"\"}}%s}",
        name,
        height,
        height,
        more);
    DTR_ASSERT(SDL_SaveFile(path, json, SDL_strlen(json)));
}

static void test_console_fonts(void)
{
    static const char cart[] = "{\"code\":\"main.js\",\"audio\":{\"enabled\":false},\"fonts\":["
                               "\"talk.json\",\"gone.json\",\"again.json\",\"bad.json\",5,"
                               "\"big.json\"]}";
    static const char code[] = "globalThis.n = 1;";
    dtr_console_t    *con;

    DTR_ASSERT(SDL_CreateDirectory("test_console_fonts"));
    DTR_ASSERT(SDL_SaveFile("test_console_fonts/cart.json", cart, sizeof(cart) - 1));
    DTR_ASSERT(SDL_SaveFile("test_console_fonts/main.js", code, sizeof(code) - 1));
    DTR_ASSERT(SDL_SaveFile("test_console_fonts/bad.json", "{", 1));
    prv_save_font("test_console_fonts/talk.json", "talk", 9, "");
    prv_save_font("test_console_fonts/again.json", "talk", 12, "");
    prv_save_font("test_console_fonts/big.json", "big", 30, ",\"bold\":{}");

    // Files that cannot be used are left out, the others loaded
    con = dtr_console_create("test_console_fonts/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_INT(con->graphics->font_count, 2);
    DTR_ASSERT_EQ_INT(dtr_gfx_find_font(con->graphics, "talk")->height, 9);
    DTR_ASSERT_EQ_INT(dtr_gfx_find_font(con->graphics, "big")->height, 30);

    // Assets read again: the font that is set is the new one
    DTR_ASSERT(dtr_gfx_cart_font(
        con->graphics, dtr_gfx_find_font(con->graphics, "big"), DTR_FONT_STYLE_BOLD));
    prv_save_font("test_console_fonts/big.json", "big", 20, ",\"bold\":{}");
    (void)dtr_console_reload_assets(con);
    DTR_ASSERT_EQ_INT(dtr_gfx_text_height(con->graphics, "A"), 20);
    // One with an error in it leaves the font as it was, and the others are read
    DTR_ASSERT(SDL_SaveFile("test_console_fonts/big.json", "{", 1));
    prv_save_font("test_console_fonts/talk.json", "talk", 8, "");
    (void)dtr_console_reload_assets(con);
    DTR_ASSERT_EQ_INT(dtr_gfx_text_height(con->graphics, "A"), 20);
    DTR_ASSERT_EQ_INT(dtr_gfx_find_font(con->graphics, "talk")->height, 8);
    // ... but not beside another that has its name by now
    prv_save_font("test_console_fonts/talk.json", "big", 8, "");
    (void)dtr_console_reload_assets(con);
    DTR_ASSERT_EQ_INT(dtr_gfx_find_font(con->graphics, "big")->height, 8);
    DTR_ASSERT_EQ_INT(dtr_gfx_find_font(con->graphics, "talk")->height, 12);
    DTR_ASSERT_EQ_INT(con->graphics->font_count, 2);
    prv_save_font("test_console_fonts/talk.json", "talk", 9, "");
    prv_save_font("test_console_fonts/big.json", "big", 20, ",\"bold\":{}");
    (void)dtr_console_reload_assets(con);
    DTR_ASSERT(dtr_gfx_cart_font(
        con->graphics, dtr_gfx_find_font(con->graphics, "big"), DTR_FONT_STYLE_BOLD));

#if DEV_BUILD
    // New code: the font stays set, though the code loads the fonts anew as it starts
    {
        static const char again[] = "gfx.font('talk'); cart.reloadAssets(); globalThis.n = 2;";

        DTR_ASSERT(SDL_SaveFile("test_console_fonts/main.js", again, sizeof(again) - 1));
        DTR_ASSERT(dtr_console_reload(con));
        DTR_ASSERT(con->graphics->cart_font == dtr_gfx_find_font(con->graphics, "big"));
        DTR_ASSERT_EQ_INT(con->graphics->font_style, DTR_FONT_STYLE_BOLD);
        // ... unless it is gone by then: text is in xs
        DTR_ASSERT(SDL_RemovePath("test_console_fonts/big.json"));
        DTR_ASSERT(dtr_console_reload(con));
        DTR_ASSERT_NULL(con->graphics->cart_font);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_height(con->graphics, "A"), 6);
    }
#endif
    dtr_console_destroy(con);
    (void)SDL_RemovePath("test_console_fonts/big.json");
    (void)SDL_RemovePath("test_console_fonts/talk.json");
    (void)SDL_RemovePath("test_console_fonts/again.json");
    (void)SDL_RemovePath("test_console_fonts/bad.json");
    (void)SDL_RemovePath("test_console_fonts/main.js");
    (void)SDL_RemovePath("test_console_fonts/cart.json");
    (void)SDL_RemovePath("test_console_fonts");
    DTR_PASS();
}

// ------------------------------------------------------------------
// The cart's 3D scenes: loaded from its files, drawn, and read again
// ------------------------------------------------------------------

/** What the cart's code gives for \p code, which must be a true or false of its own */
static bool prv_js_true(dtr_console_t *con, const char *code)
{
    JSContext *ctx = con->runtime->ctx;
    JSValue    val = JS_Eval(ctx, code, SDL_strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    bool       res = JS_IsBool(val) && JS_ToBool(ctx, val) > 0;

    if (JS_IsException(val)) {
        JSValue     err  = JS_GetException(ctx);
        const char *text = JS_ToCString(ctx, err);

        fprintf(stderr, "  %s: %s\n", code, text == NULL ? "?" : text);
        JS_FreeCString(ctx, text);
        JS_FreeValue(ctx, err);
    }
    JS_FreeValue(ctx, val);
    return res;
}

/** Save a scene: a floor of 4 by 4 cells, \p height high, with an object whose props say so */
static void prv_save_scene(const char *path, const char *name, int32_t height)
{
    char json[1024];

    (void)SDL_snprintf(json,
                       sizeof(json),
                       "{\"name\":\"%s\",\"blocks\":[[0,1,1,1,1,1,1]],"
                       "\"parts\":[{\"size\":[4,1,4],\"at\":[[0,%d,0]],"
                       "\"cells\":[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]}],"
                       "\"objects\":[{\"name\":\"start\",\"props\":{\"height\":%d}}]}",
                       name,
                       (int)height,
                       (int)height);
    DTR_ASSERT(SDL_SaveFile(path, json, SDL_strlen(json)));
}

static void test_console_scenes(void)
{
    static const char cart[] =
        "{\"code\":\"main.js\",\"audio\":{\"enabled\":false},\"scenes\":["
        "\"bad.json\",\"yard.json\",\"gone.json\",5,\"none.json\",\"cave.json\"]}";
    static const char code[] =
        "gfx.sheetCreate(8, 8, 8, 8); for (let i = 0; i < 64; i++) gfx.sset(i % 8, i >> 3, 9);"
        // The colour in the middle of the screen, from above the floor at a height
        "globalThis.seen = (h) => { gfx.cls(1); scene.look(2, h, 2, 0, -1.5); scene.draw();"
        " return gfx.pget(160, 90); };";
    dtr_console_t *con;

    DTR_ASSERT(SDL_CreateDirectory("test_console_scenes"));
    DTR_ASSERT(SDL_SaveFile("test_console_scenes/cart.json", cart, sizeof(cart) - 1));
    DTR_ASSERT(SDL_SaveFile("test_console_scenes/main.js", code, sizeof(code) - 1));
    DTR_ASSERT(SDL_SaveFile("test_console_scenes/bad.json", "{", 1));
    DTR_ASSERT(SDL_SaveFile("test_console_scenes/none.json", "{}", 2));
    prv_save_scene("test_console_scenes/yard.json", "yard", 0);
    prv_save_scene("test_console_scenes/cave.json", "cave", 10);

    // Files that cannot be used are left out, and the first place in the list is the one in use
    con = dtr_console_create("test_console_scenes/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_INT(con->cart->scene_count, 6);
    DTR_ASSERT_NULL(con->cart->scenes[0]);
    DTR_ASSERT(prv_js_true(con, "scene.list().join() === 'yard,scene_4,cave'"));
    DTR_ASSERT(prv_js_true(con, "scene.current() === ''"));
    DTR_ASSERT(prv_js_true(con, "seen(5) === 1"));

    DTR_ASSERT(prv_js_true(con, "scene.load('yard') && scene.current() === 'yard'"));
    DTR_ASSERT(prv_js_true(con, "seen(5) === 9"));
    DTR_ASSERT(con->cart->scenes[1]->built);
    // A name that no scene has changes nothing
    DTR_ASSERT(prv_js_true(con, "!scene.load('attic') && !scene.load() && !scene.load(null)"));
    DTR_ASSERT(prv_js_true(con, "scene.current() === 'yard'"));
    // Only the one in use takes memory for its faces
    DTR_ASSERT(prv_js_true(con, "scene.load('cave') && seen(5) === 1 && seen(15) === 9"));
    DTR_ASSERT(!con->cart->scenes[1]->built);
    DTR_ASSERT(con->cart->scenes[5]->built);

    // A sprite stands in front of what is behind it only
    DTR_ASSERT(prv_js_true(con,
                           "gfx.cls(1); scene.look(2, 20.5, 8); scene.spr(0, 2, 20, 2);"
                           "gfx.pget(160, 80) === 9 && gfx.pget(10, 80) === 1"));
    DTR_ASSERT(prv_js_true(con,
                           "gfx.cls(1); scene.look(2, 20.5, 8); scene.spr(0, 2, 20, 9);"
                           "gfx.pget(160, 80) === 1"));

    // A sheet with larger tiles: the blocks show all of them
    DTR_ASSERT(prv_js_true(con,
                           "gfx.sheetCreate(16, 16, 16, 16); for (let i = 0; i < 256; i++)"
                           " gfx.sset(i % 16, i >> 4, i % 16 < 8 ? 9 : 10);"
                           "gfx.cls(1); scene.look(1.75, 12, 2.5, 0, -1.5707963); scene.draw();"
                           "gfx.pget(160, 90) === 10"));
    DTR_ASSERT(prv_js_true(con,
                           "gfx.sheetCreate(8, 8, 8, 8); for (let i = 0; i < 64; i++)"
                           " gfx.sset(i % 8, i >> 3, 9); seen(15) === 9"));

    // Numbers that are none, or too large, and calls with nothing
    DTR_ASSERT(prv_js_true(
        con,
        "for (const bad of [NaN, Infinity, -1e300, 1e300, {}, 'x', undefined]) {"
        " scene.look(bad, bad, bad, bad, bad, bad); scene.draw(); scene.spr(0, 2, 20, 2);"
        " scene.look(2, 20, 8, 0, 0, bad); scene.draw();"
        " scene.look(2, 20, 8, bad, bad); scene.draw();"
        " scene.spr(bad, bad, bad, bad, bad, bad, bad, bad);"
        " scene.spr(0, 2, 20, 2, bad, bad); scene.spr(0, bad, 20, 2); }"
        "scene.look(); scene.draw(); scene.spr();"
        "scene.spr(1e9, 2, 20, 2, 1e9, 1e9); scene.spr(-5, 2, 20, 2, -3, -3); true"));
    // An argument whose code takes the scene away while the call reads it
    DTR_ASSERT(prv_js_true(con,
                           "scene.look(2, 15, 2, 0, -1.5);"
                           "scene.spr(0, { valueOf() { cart.reloadAssets(); return 2; } }, 12, 2);"
                           "scene.draw(); scene.current() === 'cave'"));
    // The height the camera works with is that of the screen it was placed for
    DTR_ASSERT(prv_js_true(con, "seen(15) === 9"));
    DTR_ASSERT(dtr_console_resize(con, 200, 100));
    DTR_ASSERT(prv_js_true(con, "gfx.cls(1); scene.draw(); gfx.pget(100, 50) === 1"));
    DTR_ASSERT(dtr_console_resize(con, 320, 180));

    // Assets read again: the same scene is in use, as its file is now
    prv_save_scene("test_console_scenes/cave.json", "cave", 2);
    (void)dtr_console_reload_assets(con);
    DTR_ASSERT(prv_js_true(con, "scene.current() === 'cave' && seen(5) === 9"));
    // One with an error in it is not there until it is right again
    DTR_ASSERT(SDL_SaveFile("test_console_scenes/cave.json", "{", 1));
    (void)dtr_console_reload_assets(con);
    DTR_ASSERT(prv_js_true(con, "scene.current() === '' && seen(5) === 1"));
    prv_save_scene("test_console_scenes/cave.json", "cave", 2);
    (void)dtr_console_reload_assets(con);
    DTR_ASSERT(prv_js_true(con, "scene.current() === 'cave' && seen(5) === 9"));

#if DEV_BUILD
    // New code: the scene stays in use, and its props are values of the new runtime
    DTR_ASSERT(dtr_console_reload(con));
    DTR_ASSERT(prv_js_true(con, "scene.current() === 'cave' && seen(5) === 9"));
    {
        JSContext *ctx = con->runtime->ctx;
        JSValue    val = JS_GetPropertyStr(ctx, con->cart->scenes[5]->objects[0].props, "height");
        int32_t    num = 0;

        DTR_ASSERT(JS_ToInt32(ctx, &num, val) == 0);
        DTR_ASSERT_EQ_INT(num, 2);
        JS_FreeValue(ctx, val);
    }
#endif
    dtr_console_destroy(con);
    (void)SDL_RemovePath("test_console_scenes/cave.json");
    (void)SDL_RemovePath("test_console_scenes/yard.json");
    (void)SDL_RemovePath("test_console_scenes/none.json");
    (void)SDL_RemovePath("test_console_scenes/bad.json");
    (void)SDL_RemovePath("test_console_scenes/main.js");
    (void)SDL_RemovePath("test_console_scenes/cart.json");
    (void)SDL_RemovePath("test_console_scenes");
    DTR_PASS();
}

/** What a game asks of a 3D scene, and changes in it */
static void test_console_scene_play(void)
{
    static const char cart[] = "{\"code\":\"main.js\",\"audio\":{\"enabled\":false},"
                               "\"scenes\":[\"yard.json\"]}";
    static const char yard[] =
        "{\"name\":\"yard\",\"blocks\":[[0,1,2,3,4,5,6],[0,7,7,7,7,7,7]],\"parts\":["
        "{\"name\":\"ground\",\"size\":[4,3,4],\"cells\":[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,"
        "0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]},"
        "{\"name\":\"gate\",\"size\":[1,2,1],\"cells\":[2,2],\"at\":[[2,1,1]],"
        "\"pivotX\":0,\"pivotZ\":1}],"
        "\"objects\":[{\"name\":\"start\",\"type\":\"spot\",\"x\":1.5,\"y\":1,\"z\":3.5},"
        "{\"name\":\"key\",\"x\":3,\"y\":1,\"z\":2,\"tile\":8,\"h\":2,\"light\":90,"
        "\"props\":{\"opens\":\"gate\",\"uses\":3}},"
        "{\"name\":\"key\",\"type\":\"opens\",\"props\":{\"uses\":4}}]}";
    static const char code[] = "gfx.sheetCreate(64, 8, 8, 8); for (let i = 0; i < 512; i++)"
                               " gfx.sset(i % 64, i >> 6, 10 + ((i % 64) >> 3)); gfx.fset(6, 0, "
                               "true); gfx.fset(2, 3, true);"
                               "globalThis.near = (a, b) => Math.abs(a - b) < 0.001;";
    dtr_console_t    *con;

    DTR_ASSERT(SDL_CreateDirectory("test_console_play"));
    DTR_ASSERT(SDL_SaveFile("test_console_play/cart.json", cart, sizeof(cart) - 1));
    DTR_ASSERT(SDL_SaveFile("test_console_play/main.js", code, sizeof(code) - 1));
    DTR_ASSERT(SDL_SaveFile("test_console_play/yard.json", yard, sizeof(yard) - 1));
    con = dtr_console_create("test_console_play/cart.json");
    DTR_ASSERT_NOT_NULL(con);

    // Objects, as on a map
    DTR_ASSERT(
        prv_js_true(con,
                    "const all = scene.objects(); all.length === 3 && all[0].name === 'start'"
                    " && all[0].type === 'spot' && all[0].x === 1.5 && all[0].z === 3.5"
                    " && all[0].tile === 0 && Object.keys(all[0].props).length === 0"));
    DTR_ASSERT(prv_js_true(con,
                           "const key = scene.object('key'); key.tile === 8 && key.w === 1"
                           " && key.h === 2 && key.light === 90 && key.reach === 6"
                           " && key.lightY === 1.5 && key.tint === 0 && key.props.uses === 3"));
    DTR_ASSERT(prv_js_true(con, "scene.objects('key').length === 2 && !scene.objects('x').length"));
    DTR_ASSERT(prv_js_true(con, "scene.object('x') === undefined && scene.object() === undefined"));
    DTR_ASSERT(prv_js_true(con,
                           "scene.objectsWith('opens').length === 2"
                           " && scene.objectsWith('opens', 'gate').length === 1"
                           " && scene.objectsWith('uses', 4)[0].type === 'opens'"
                           " && scene.objectsWith('spot')[0].name === 'start'"
                           " && !scene.objectsWith('none').length && !scene.objectsWith().length"));
    // A property with a getter that takes the scene away
    DTR_ASSERT(prv_js_true(con,
                           "Object.defineProperty(scene.object('key').props, 'trap',"
                           " { get() { cart.reloadAssets(); return 1; } });"
                           "scene.objectsWith('trap').length === 1"
                           " && scene.objectsWith('trap').length === 0"));

    // Cells
    DTR_ASSERT(prv_js_true(con, "scene.get(1, 0, 1) === 1 && scene.get(2.9, 1.5, 1.2) === 2"));
    DTR_ASSERT(prv_js_true(con,
                           "scene.get(2, 1, 1, 'ground') === 0 && scene.get(2, 1, 1, 'x') === 0"
                           " && scene.get(-1, 0, 0) === 0 && scene.get(NaN, 0, 0) === 0"));
    DTR_ASSERT(prv_js_true(con,
                           "scene.tile(1, 0, 1, scene.RIGHT) === 1"
                           " && scene.tile(1, 0, 1, scene.LEFT) === 2"
                           " && scene.tile(1, 0, 1, scene.TOP) === 3"
                           " && scene.tile(1, 0, 1, scene.BOTTOM) === 4"
                           " && scene.tile(1, 0, 1, scene.FRONT) === 5"
                           " && scene.tile(1, 0, 1, scene.BACK) === 6"
                           " && scene.tile(1, 0, 1, 6) === 0 && scene.tile(1, 0, 1, -1) === 0"
                           " && scene.tile(0, 1, 0, 0) === 0"));
    DTR_ASSERT(prv_js_true(con,
                           "scene.flag(1, 0, 1, scene.TOP, 3) && !scene.flag(1, 0, 1, scene.TOP, 0)"
                           " && !scene.flag(1, 0, 1, scene.LEFT, 3)"
                           " && !scene.flag(1, 0, 1, scene.TOP, 99)"));
    DTR_ASSERT(prv_js_true(con,
                           "scene.set(0, 1, 0, 2) && scene.get(0, 1, 0) === 2"
                           " && scene.set(0, 1, 0, 0) && scene.get(0, 1, 0) === 0"
                           " && !scene.set(0, 1, 0, 3) && !scene.set(0, 1, 0, -1)"
                           " && !scene.set(9, 0, 0, 1) && !scene.set(0, 1, 0, 1, 'x')"
                           " && !scene.set(0, 1, 0, 1, 'gate')"));
    DTR_ASSERT(prv_js_true(con,
                           "scene.setTile(3, 0, 3, scene.TOP, 7) && scene.get(3, 0, 3) === 3"
                           " && scene.tile(3, 0, 3, scene.TOP) === 7"
                           " && scene.tile(3, 0, 3, scene.LEFT) === 2"
                           " && !scene.setTile(3, 1, 3, scene.TOP, 7)"
                           " && !scene.setTile(3, 0, 3, scene.TOP, -1)"
                           " && !scene.setTile(3, 0, 3, scene.TOP, 1e6)"
                           " && scene.setTile(3, 0, 3, scene.TOP, 3) && scene.get(3, 0, 3) === 1"));

    // A number that is none, or is left out, changes nothing
    DTR_ASSERT(
        prv_js_true(con,
                    "!scene.set(1, 0, 1, NaN) && !scene.set(1, 0, 1) && !scene.set(NaN, 0, 1, 0)"
                    " && !scene.set(1, 0, 1, undefined, 'ground')"
                    " && !scene.setTile(1, 0, 1, scene.TOP, NaN)"
                    " && !scene.setTile(1, 0, 1, scene.TOP) && !scene.setTile(1, 0, 1, NaN, 5)"
                    " && scene.get(1, 0, 1) === 1 && scene.tile(1, 0, 1) === 0"
                    " && !scene.flag(1, 0, 1, scene.TOP) && !scene.flag(1, 0, 1, NaN, 3)"));
    // A name that cannot be read is that of nothing
    DTR_ASSERT(prv_js_true(con,
                           "const odd = { toString() { throw 1; } };"
                           "!scene.move(Symbol(), 0, 1, 0) && !scene.show(odd, false)"
                           " && scene.get(1, 0, 1, odd) === 0 && scene.objects(odd).length === 0"
                           " && scene.object(Symbol()) === undefined"
                           " && scene.objectsWith(odd).length === 0"));
    DTR_ASSERT(prv_js_true(con,
                           "const long = 'a'.repeat(72); scene.object('key').props[long] = 1;"
                           "scene.objectsWith(long).length === 1"));

    // Boxes, and the gate that opens: x, y, z is the middle of the foot
    DTR_ASSERT(prv_js_true(con,
                           "scene.hits(2.5, 1, 1.5, 0.6, 1.8, 0.6, 0)"
                           " && !scene.hits(1.5, 1, 1.5, 0.6, 1.8, 0.6, 0)"
                           " && !scene.hits(1.5, 1, 1.5, 1, 1.8, 1, 0)"
                           " && scene.hits(1.5, 1, 1.5, 1.01, 1.8, 1, 0)"
                           " && scene.hits(1.5, 0.99, 1.5, 1, 1, 1, 3)"
                           " && !scene.hits(1.5, 1, 1.5, 1, 1, 1, 3)"
                           " && !scene.hits(2.5, 1, 1.5, 1, 1, 1, 16)"
                           " && !scene.hits(NaN, 1, 1.5, 1, 1, 1, 0)"
                           " && scene.hits(2.5, 1.5, 1.5) && !scene.hits(1.5, 1, 1.5, 0, 0, 0, 3)"
                           " && scene.hits(1.5, 0.999, 1.5, 0, 0, 0, 3)"));
    DTR_ASSERT(
        prv_js_true(con,
                    "scene.move('gate', 0, 0.9, 0) && !scene.hits(2.5, 1, 1.5, 0.6, 0.8, 1, 0)"
                    " && scene.hits(2.5, 1, 1.5, 0.6, 1, 1, 0)"));
    // Round its corner at the front left, as a door: a quarter turn to the left takes it to the
    // left
    DTR_ASSERT(prv_js_true(con,
                           "scene.move('gate', 0, 0, 0, -Math.PI / 2)"
                           " && !scene.hits(2.5, 1, 1.5, 0.9, 1, 0.9, 0)"
                           " && scene.hits(2.5, 1, 2.5, 0.9, 1, 0.9, 0)"));
    DTR_ASSERT(prv_js_true(con,
                           "!scene.move('x', 0, 1, 0) && !scene.move() && !scene.show('x', true)"
                           " && !scene.show() && !scene.move('gate', NaN, 0, 0)"
                           " && !scene.move('gate', 0, 0, 0, Infinity)"
                           " && scene.hits(2.5, 1, 2.5, 0.9, 1, 0.9, 0)"));
    DTR_ASSERT(prv_js_true(con,
                           "scene.move('gate', 0, 0, 0) && scene.show('gate', false)"
                           " && !scene.hits(2.5, 1, 1.5, 1, 1, 1, 0) && scene.show('gate')"
                           " && scene.hits(2.5, 1, 1.5, 1, 1, 1, 0)"));

    // Walking: into the gate, out of its way, and down from above
    DTR_ASSERT(prv_js_true(con,
                           "const walk = (...a) => { const s = scene.walk(...a); return ["
                           "s.x, s.y, s.z, s.ground, s.wall, s.roof].map((v) => typeof v === "
                           "'number' ? Math.round(v * 100) / 100 : +v).join(); };"
                           "gfx.fset(2, 0, true);"
                           "walk(1.5, 1, 1.5, 0.6, 1.8, 1, 0, 0) === '1.7,1,1.5,1,1,0'"));
    DTR_ASSERT(prv_js_true(con,
                           "walk(1.5, 1, 1.5, 0.6, 1.8, 1, -0.1, 0) === '1.7,1,1.5,1,1,0'"
                           " && walk(1.5, 2, 1.5, 0.6, 1.8, 0, -5, 0) === '1.5,1,1.5,1,0,0'"
                           " && walk(1.5, 1, 1.5, 0.6, 1.8, 0, -0.1, 1) === '1.5,1,2.5,1,0,0'"
                           " && walk(2.5, 1, 3, 0.6, 1, 0, -0.1, -2, 2) === '2.5,3,1,1,0,0'"
                           " && walk(1.5, 1, 1.5, 0.6, 1.8, 1, 0, 0, 0.5, 9) === '2.5,1,1.5,0,0,0'"
                           " && walk(1.5, 1, 1.5, 0.6, 1.8, NaN, -0.1, 0) === '1.5,1,1.5,1,0,0'"
                           " && walk() === '0,0,0,0,1,0'"
                           " && walk(1.5, 1, 1.5, 0.6, 1.8, 0, -0.1, 1, { n: 0, valueOf() {"
                           " return this.n++ ? 1e300 : 0; } }) === '1.5,1,2.5,1,0,0'"));

    // Objects that change
    DTR_ASSERT(prv_js_true(
        con,
        "const ids = scene.objects().map((o) => o.id).join(); const third = scene.objects()[2];"
        "ids === '0,1,2' && scene.setObject('key', { x: 2.5, light: 50, tile: 0, type: 'gone' })"
        " && scene.object('key').x === 2.5 && scene.object('key').light === 50"
        " && scene.object('key').tile === 0 && scene.object('key').type === 'gone'"
        " && scene.object('key').z === 2 && scene.object('key').props.uses === 3"
        " && scene.setObject(third.id, { name: 'lid', props: { a: 1 } })"
        " && scene.object('lid').props.a === 1 && scene.object('lid').props.uses === undefined"
        " && scene.setObject(2, scene.object('start')) && scene.objects('start').length === 2"));
    DTR_ASSERT(prv_js_true(
        con,
        "!scene.setObject('x', { x: 1 }) && !scene.setObject() && !scene.setObject('key')"
        " && !scene.setObject(3, { x: 1 }) && !scene.setObject(-1, { x: 1 })"
        " && !scene.setObject(NaN, { x: 1 }) && !scene.setObject(Symbol(), { x: 1 })"
        " && !scene.setObject('key', { x: NaN, props: {} }) && !scene.setObject('key', { h: 0 })"
        " && !scene.setObject('key', { tile: 1e12 }) && scene.object('key').props.uses === 3"
        " && scene.setObject('key', { x: undefined, name: 5, light: Symbol() })"
        " && scene.object('key').x === 2.5"));
    // Getters that fail, or take the scene away
    DTR_ASSERT(prv_js_true(
        con,
        "scene.setObject('key', { get x() { throw 1; }, y: 1.5 }) && scene.object('key').y === 1.5"
        " && scene.setObject('key', { get props() { cart.reloadAssets(); return { b: 2 }; }, y: 2 "
        "})"
        " && scene.object('key').y === 2 && scene.object('key').props.b === 2"
        " && scene.object('key').light === 90"));
    DTR_ASSERT(prv_js_true(con,
                           "scene.shadow(1, 1, 1) === undefined && scene.shadow() === undefined"
                           " && scene.shadow(NaN, 0, 0, 1) === undefined"));

    // Lines
    DTR_ASSERT(prv_js_true(
        con,
        "const hit = scene.ray(0.5, 1.5, 1.5, 2, 0, 0); near(hit.x, 2) && near(hit.y, 1.5)"
        " && near(hit.dist, 1.5) && hit.nx === -1 && hit.ny === 0 && near(hit.cx, 2.5)"
        " && near(hit.cy, 1.5) && near(hit.cz, 1.5) && hit.side === scene.LEFT && hit.tile === 7"
        " && hit.part === 'gate' && near(hit.z, 1.5) && hit.nz === 0"));
    DTR_ASSERT(prv_js_true(con,
                           "scene.ray(0.5, 1.5, 1.5, 2, 0, 0, 1.4) === undefined"
                           " && scene.ray(0.5, 1.5, 1.5, 2, 0, 0, 9, 3) === undefined"
                           " && scene.ray(0.5, 1.5, 1.5, 2, 0, 0, 9, 0).tile === 7"
                           " && scene.ray(0.5, 3, 1.5, 0, -1, 0, undefined, 3).y === 1"
                           " && scene.ray(0.5, 1.5, 1.5, 0, 0, 0) === undefined"
                           " && scene.ray(0.5, 1.5, 1.5, NaN, 0, 0) === undefined"
                           " && scene.ray(0.5, 1.5, 1.5, 1, 0, 0, NaN) === undefined"
                           " && scene.ray(0.5, 1.5, 1.5, 1, 0, 0, -1) === undefined"
                           " && scene.ray() === undefined"));

    // The screen
    DTR_ASSERT(prv_js_true(con,
                           "scene.pick(160, 90) === undefined"
                           " && scene.project(1, 1, 1) === undefined"));
    DTR_ASSERT(prv_js_true(
        con,
        "scene.look(2.5, 2, 6); const seen = scene.pick(160, 89.9); seen.part === 'gate'"
        " && seen.side === scene.FRONT && near(seen.dist, 4) && near(seen.z, 2)"
        " && scene.pick(0, 0) === undefined && scene.pick(-1, 0) === undefined"
        " && scene.pick() === undefined"));
    DTR_ASSERT(prv_js_true(con,
                           "const at = scene.project(2.5, 3, 2); near(at.x, 160) && near(at.y, 45)"
                           " && near(at.scale, 45) && scene.project(2.5, 2, 7) === undefined"
                           " && scene.project(NaN, 2, 1) === undefined"));
    // What is drawn is as it is now, with its light
    DTR_ASSERT(prv_js_true(con,
                           "gfx.cls(1); scene.draw(); gfx.pget(160, 80) === 16"
                           " && scene.setTile(2, 2, 1, scene.FRONT, 8)"
                           " && (gfx.cls(1), scene.look(2.5, 2, 6), scene.draw(),"
                           " gfx.pget(160, 80) === 17)"));
    DTR_ASSERT(prv_js_true(con,
                           "scene.show('gate', false); gfx.cls(1); scene.look(2.5, 2, 6);"
                           "scene.draw(); gfx.pget(160, 80) === 1"));

    // Arguments whose code takes the scene away
    DTR_ASSERT(prv_js_true(
        con,
        "const bad = { valueOf() { cart.reloadAssets(); return 1; }, toString() {"
        " cart.reloadAssets(); return 'gate'; } };"
        "for (const call of ['get', 'set', 'tile', 'setTile', 'flag', 'hits', 'ray', 'pick',"
        " 'project', 'move', 'show', 'objects', 'object', 'objectsWith'])"
        " for (let n = 0; n < 9; n++) { const args = [1, 0, 1, 1, 1, 1, 1, 1]; args[n] = bad;"
        " scene[call](...args.slice(0, n + 1)); scene[call](...args); }"
        "scene.draw(); scene.current() === 'yard'"));

    dtr_console_destroy(con);
    (void)SDL_RemovePath("test_console_play/yard.json");
    (void)SDL_RemovePath("test_console_play/main.js");
    (void)SDL_RemovePath("test_console_play/cart.json");
    (void)SDL_RemovePath("test_console_play");
    DTR_PASS();
}

// ------------------------------------------------------------------
// reload: JS values held by the engine move to the new runtime
// ------------------------------------------------------------------

static void test_console_reload_rebinds_js_values(void)
{
#if DEV_BUILD
    dtr_console_t    *con;
    dtr_map_level_t  *level;
    dtr_map_object_t *obj;
    char             *cwd;
    char              js_path[1024];
    const char       *src1 = "globalThis.__p = tween.start(0, 1, 10).done;"
                             "globalThis.__p.catch(function() {});";
    const char       *src2 = "globalThis.__rl = 2;";
    JSContext        *ctx;
    JSValue           val;
    int32_t           num;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);

    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    SDL_strlcpy(con->cart->base_path, cwd, sizeof(con->cart->base_path));
    SDL_free(cwd);
    SDL_strlcpy(con->cart->code_path, "__dtr_rebind_test.js", sizeof(con->cart->code_path));
    SDL_snprintf(js_path, sizeof(js_path), "%s/%s", con->cart->base_path, con->cart->code_path);

    // Runtime 1: a pending tween Promise
    DTR_ASSERT(SDL_SaveFile(js_path, src1, SDL_strlen(src1)));
    DTR_ASSERT(dtr_console_reload(con));

    // A map object whose props belong to runtime 1 (as an imported map's do)
    ctx   = con->runtime->ctx;
    level = DTR_CALLOC(1, sizeof(dtr_map_level_t));
    DTR_ASSERT_NOT_NULL(level);
    level->layer_count = 1;
    level->layers      = DTR_CALLOC(1, sizeof(dtr_map_layer_t));
    DTR_ASSERT_NOT_NULL(level->layers);
    level->layers[0].objects = DTR_CALLOC(1, sizeof(dtr_map_object_t));
    DTR_ASSERT_NOT_NULL(level->layers[0].objects);
    level->layers[0].object_count    = 1;
    level->layers[0].object_capacity = 1;
    obj                              = &level->layers[0].objects[0];
    obj->props                       = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj->props, "hp", JS_NewInt32(ctx, 7));
    con->cart->maps[0]   = level;
    con->cart->map_count = 1;

    // Runtime 2 replaces runtime 1
    DTR_ASSERT(SDL_SaveFile(js_path, src2, SDL_strlen(src2)));
    DTR_ASSERT(dtr_console_reload(con));
    SDL_RemovePath(js_path);

    // props now live in runtime 2
    ctx = con->runtime->ctx;
    DTR_ASSERT(con->cart->ctx == ctx);
    val = JS_GetPropertyStr(ctx, obj->props, "hp");
    DTR_ASSERT(JS_ToInt32(ctx, &num, val) == 0);
    DTR_ASSERT_EQ_INT(num, 7);
    JS_FreeValue(ctx, val);

    // The surviving tween finishes in runtime 2 without touching runtime 1
    val = JS_Eval(ctx, "tween.update(100)", 17, "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    JS_FreeValue(ctx, val);

    dtr_console_destroy(con);
#endif
    DTR_PASS();
}

// ------------------------------------------------------------------
// event: key down sets key state
// ------------------------------------------------------------------

static void test_console_event_key_down(void)
{
    dtr_console_t *con;
    SDL_Event      ev;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);

    SDL_memset(&ev, 0, sizeof(ev));
    ev.type         = SDL_EVENT_KEY_DOWN;
    ev.key.scancode = SDL_SCANCODE_Z;
    ev.key.repeat   = false;
    dtr_console_event(con, &ev);

    // The key should now be pressed
    DTR_ASSERT(dtr_key_btn(con->keys, DTR_KEY_Z));

    dtr_console_destroy(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// event: key up clears key state
// ------------------------------------------------------------------

static void test_console_event_key_up(void)
{
    dtr_console_t *con;
    SDL_Event      ev;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);

    // Press
    SDL_memset(&ev, 0, sizeof(ev));
    ev.type         = SDL_EVENT_KEY_DOWN;
    ev.key.scancode = SDL_SCANCODE_Z;
    ev.key.repeat   = false;
    dtr_console_event(con, &ev);
    DTR_ASSERT(dtr_key_btn(con->keys, DTR_KEY_Z));

    // Release
    SDL_memset(&ev, 0, sizeof(ev));
    ev.type         = SDL_EVENT_KEY_UP;
    ev.key.scancode = SDL_SCANCODE_Z;
    dtr_console_event(con, &ev);
    DTR_ASSERT(!dtr_key_btn(con->keys, DTR_KEY_Z));

    dtr_console_destroy(con);
    DTR_PASS();
}

/** Evaluate \p code in \p con and return it as an integer (-999 on an exception) */
static int32_t prv_con_eval_i32(dtr_console_t *con, const char *code)
{
    JSContext *ctx;
    JSValue    val;
    int32_t    out;

    ctx = con->runtime->ctx;
    val = JS_Eval(ctx, code, SDL_strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    out = -999;
    if (!JS_IsException(val)) {
        JS_ToInt32(ctx, &out, val);
    } else {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }
    JS_FreeValue(ctx, val);
    dtr_runtime_drain_jobs(con->runtime);
    return out;
}

// ------------------------------------------------------------------
// event: escape is the cart's key, with no pause screen of the engine's
// ------------------------------------------------------------------

static void test_console_event_escape_is_cart_key(void)
{
    dtr_console_t *con;
    SDL_Event      ev;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);

    SDL_memset(&ev, 0, sizeof(ev));
    ev.type         = SDL_EVENT_KEY_DOWN;
    ev.key.scancode = SDL_SCANCODE_ESCAPE;
    ev.key.repeat   = false;
    dtr_console_event(con, &ev);
    DTR_ASSERT(dtr_key_btn(con->keys, DTR_KEY_ESCAPE));

    // The cart runs on: its _update sees the key
    DTR_ASSERT_EQ_INT(
        prv_con_eval_i32(con,
                         "globalThis.esc = 0;"
                         "globalThis._update = () => { esc += key.btn(key.ESCAPE) ? 1 : 0; };"
                         "0"),
        0);
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "esc"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "typeof sys.pause === 'undefined' ? 1 : 0"), 1);

    dtr_console_destroy(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// event: mouse button events
// ------------------------------------------------------------------

static void test_console_event_mouse_button(void)
{
    dtr_console_t *con;
    SDL_Event      ev;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);

    // Press left mouse button
    SDL_memset(&ev, 0, sizeof(ev));
    ev.type          = SDL_EVENT_MOUSE_BUTTON_DOWN;
    ev.button.button = SDL_BUTTON_LEFT;
    ev.button.x      = 10.0f;
    ev.button.y      = 20.0f;
    ev.button.clicks = 2;
    dtr_console_event(con, &ev);

    DTR_ASSERT(dtr_mouse_btn(con->mouse, DTR_MOUSE_LEFT));
    // The system's click count for the press is kept, per button
    DTR_ASSERT_EQ_INT(con->mouse->btn_clicks[DTR_MOUSE_LEFT], 2);
    DTR_ASSERT_EQ_INT(con->mouse->btn_clicks[DTR_MOUSE_RIGHT], 0);

    // Release left mouse button
    SDL_memset(&ev, 0, sizeof(ev));
    ev.type          = SDL_EVENT_MOUSE_BUTTON_UP;
    ev.button.button = SDL_BUTTON_LEFT;
    dtr_console_event(con, &ev);

    DTR_ASSERT(!dtr_mouse_btn(con->mouse, DTR_MOUSE_LEFT));

    dtr_console_destroy(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// event: typed text is kept for the frame, for ui.textField
// ------------------------------------------------------------------

static void test_console_event_text_input(void)
{
    dtr_console_t *con;
    SDL_Event      ev;
    JSContext     *ctx;
    JSValue        val;
    const char    *str;
    char           flood[DTR_UI_TEXT_TYPED_MAX + 32];

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);
    DTR_ASSERT_EQ_INT((int)con->text_typed_len, 0);

    // Two events in one frame add up
    SDL_memset(&ev, 0, sizeof(ev));
    ev.type      = SDL_EVENT_TEXT_INPUT;
    ev.text.text = "h\xC3\xA9";
    dtr_console_event(con, &ev);
    ev.text.text = "!";
    dtr_console_event(con, &ev);
    DTR_ASSERT_EQ_INT((int)con->text_typed_len, 4);
    DTR_ASSERT(SDL_memcmp(con->text_typed, "h\xC3\xA9!", 4) == 0);

    // ui.textField reads it, as often as it is asked within the frame
    ctx = con->runtime->ctx;
    val = JS_Eval(ctx, "ui.textField('a').text", 22, "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    str = JS_ToCString(ctx, val);
    DTR_ASSERT(str != NULL);
    DTR_ASSERT_EQ_STR(str, "ah\xC3\xA9!");
    JS_FreeCString(ctx, str);
    JS_FreeValue(ctx, val);

    // A missing text is ignored
    ev.text.text = NULL;
    dtr_console_event(con, &ev);
    DTR_ASSERT_EQ_INT((int)con->text_typed_len, 4);

    // The frame's end drops it
    con->running = true;
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT((int)con->text_typed_len, 0);

    // More than fits is cut off, not written past the buffer
    SDL_memset(flood, 'x', sizeof(flood) - 1);
    flood[sizeof(flood) - 1] = '\0';
    ev.text.text             = flood;
    dtr_console_event(con, &ev);
    DTR_ASSERT_EQ_INT((int)con->text_typed_len, DTR_UI_TEXT_TYPED_MAX);

    dtr_console_destroy(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// iterate: multiple frames advance frame count
// ------------------------------------------------------------------

static void test_console_iterate_multi_frame(void)
{
    dtr_console_t *con;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);

    con->running = true;
    dtr_console_iterate(con);
    dtr_console_iterate(con);
    dtr_console_iterate(con);

    DTR_ASSERT(con->frame_count >= 3);

    dtr_console_destroy(con);
    DTR_PASS();
}

static void test_console_display_overrides(void)
{
    const char *cart_path = "test_console_display_cart.json";
    const char *json =
        "{\"display\":{\"windowWidth\":800,\"windowHeight\":600,\"fullscreen\":true}}";
    const dtr_console_options_t options = {
        .window_width        = 1000,
        .window_height       = 700,
        .fullscreen          = false,
        .fullscreen_override = true,
    };
    dtr_host_t    *host;
    dtr_console_t *con;

    DTR_ASSERT(SDL_SaveFile(cart_path, json, SDL_strlen(json)));

    host = dtr_host_create(cart_path, &options);
    DTR_ASSERT_NOT_NULL(host);
    con = dtr_host_main(host);
    DTR_ASSERT_EQ_INT(con->cart->display.window_width, 1000);
    DTR_ASSERT_EQ_INT(con->cart->display.window_height, 700);
    DTR_ASSERT(!con->cart->display.fullscreen);
    DTR_ASSERT(!host->fullscreen);
    DTR_ASSERT(con->cart->display.vsync);
    DTR_ASSERT(con->vsync);
    DTR_ASSERT_EQ_INT(host->win_width, 1000);
    DTR_ASSERT_EQ_INT(host->win_height, 700);

    DTR_ASSERT(dtr_host_set_window_size(host, con, 640, 480));
    DTR_ASSERT_EQ_INT(con->cart->display.window_width, 640);
    DTR_ASSERT_EQ_INT(con->cart->display.window_height, 480);
    DTR_ASSERT_EQ_INT(host->win_width, 640);
    DTR_ASSERT_EQ_INT(host->win_height, 480);
    DTR_ASSERT(!dtr_host_set_window_size(host, con, 0, 480));
    DTR_ASSERT(!dtr_host_set_window_size(host, con, 640, CONSOLE_MAX_WINDOW_SIZE + 1));
    DTR_ASSERT_EQ_INT(host->win_width, 640);

    dtr_host_destroy(host);
    SDL_RemovePath(cart_path);
    DTR_PASS();
}

// ------------------------------------------------------------------
// cart.json maps: the editor's map.json format loads into map slots
// ------------------------------------------------------------------

// ------------------------------------------------------------------
// Two consoles in one process keep their own sounds and tweens
// ------------------------------------------------------------------

/** Change the working folder; false if it could not */
static bool prv_chdir(const char *path)
{
#ifdef _WIN32
    return _chdir(path) == 0;
#else
    return chdir(path) == 0;
#endif
}

// ------------------------------------------------------------------
// The screen can be given a new size, as the editor's is
// ------------------------------------------------------------------

static void test_console_resize(void)
{
    dtr_console_t *con = dtr_console_create("__nonexistent_cart__.json");

    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.cls(3), gfx.pget(0, 0)"), 3);
    DTR_ASSERT(dtr_console_resize(con, 400, 300));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.width() * 1000 + sys.height()"), 400300);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.pget(0, 0)"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.pset(399, 299, 1), gfx.pget(399, 299)"), 1);
    DTR_ASSERT_EQ_INT(con->touch->fb_width, 400);
    DTR_ASSERT_EQ_INT(con->touch->fb_height, 300);
    // A bad size is refused
    DTR_ASSERT(!dtr_console_resize(con, 0, 300));
    DTR_ASSERT(!dtr_console_resize(NULL, 10, 10));
    DTR_ASSERT_EQ_INT(con->fb_width, 400);
    // A frame runs at the new size
    dtr_console_iterate(con);
    dtr_gfx_flip(con->graphics);
    dtr_console_destroy(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// A cart opened as plain "cart.json" resolves its files in the working folder,
// not at the root
// ------------------------------------------------------------------

static void test_console_bare_cart_name(void)
{
    static const char CART[] = "{ \"code\": \"main.js\" }";
    static const char CODE[] = "globalThis.__v = 1;";
    dtr_console_t    *con;

    (void)SDL_CreateDirectory("test_console_bare");
    DTR_ASSERT(SDL_SaveFile("test_console_bare/cart.json", CART, SDL_strlen(CART)));
    DTR_ASSERT(SDL_SaveFile("test_console_bare/main.js", CODE, SDL_strlen(CODE)));
    DTR_ASSERT(prv_chdir("test_console_bare"));

    con = dtr_console_create("cart.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_STR(con->cart->base_path, "./");
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "globalThis.__v"), 1);
    // Files are read and written beside cart.json, not at the root
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.writeFile('out.txt', 'hi') ? 1 : 0"), 1);
    DTR_ASSERT(SDL_GetPathInfo("out.txt", NULL));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.readFile('main.js').length"),
                      (int32_t)SDL_strlen(CODE));
#if DEV_BUILD
    // The code reloads from the same folder
    DTR_ASSERT(SDL_SaveFile("main.js", "globalThis.__v = 2;", 19));
    DTR_ASSERT(dtr_console_reload(con));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "globalThis.__v"), 2);
#endif
    dtr_console_destroy(con);

    (void)SDL_RemovePath("out.txt");
    (void)SDL_RemovePath("main.js");
    (void)SDL_RemovePath("cart.json");
    DTR_ASSERT(prv_chdir(".."));
    (void)SDL_RemovePath("test_console_bare");

    // So does a console with no cart file
    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_STR(con->cart->base_path, "./");
    dtr_console_destroy(con);
    DTR_PASS();
}

static void test_console_two_programs_keep_own_state(void)
{
    dtr_console_t *game;
    dtr_console_t *editor;

    game   = dtr_console_create("__nonexistent_cart__.json");
    editor = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT_NOT_NULL(editor);
    DTR_ASSERT(game->synth != editor->synth);

    // A sound defined in one is not in the other
    DTR_ASSERT_EQ_INT(
        prv_con_eval_i32(editor, "synth.set(3, [{pitch: 49, waveform: 0, volume: 7}], 4)"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(editor, "synth.count()"), 4);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(game, "synth.count()"), 0);

    // Both start tween 0; each one's Promise settles in its own console
    prv_con_eval_i32(game, "tween.start(0, 1, 0.5).done.then(() => { globalThis.__done = 1; }), 0");
    prv_con_eval_i32(editor,
                     "tween.start(0, 1, 0.5).done.then(() => { globalThis.__done = 2; }), 0");
    prv_con_eval_i32(game, "tween.update(1), 0");
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(game, "globalThis.__done ?? 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(editor, "globalThis.__done ?? 0"), 0);

    // Stopping the game leaves the editor's pending tween working
    dtr_console_destroy(game);
    prv_con_eval_i32(editor, "tween.update(1), 0");
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(editor, "globalThis.__done ?? 0"), 2);

    dtr_console_destroy(editor);
    DTR_PASS();
}

// ------------------------------------------------------------------
// --editor: the editor bundle runs on a project
// ------------------------------------------------------------------

static void test_console_runs_editor_on_project(void)
{
#if DEV_BUILD
    const dtr_console_options_t options = {.editor_dir = "test_console_editor/bundle"};
    const dtr_console_options_t missing = {.editor_dir = "test_console_editor/none"};
    const char *const           bundle  = "{\"display\":{\"width\":960,\"height\":500},"
                                          "\"timing\":{\"fps\":50},"
                                          "\"code\":\"main.js\"}";
    const char *const           project = "{\"title\":\"Moon\",\"display\":{\"width\":64,"
                                          "\"height\":64,\"palette\":\"palette.hex\"},"
                                          "\"input\":{\"mappings\":{\"jump\":[\"KEY_Z\"]}},"
                                          "\"code\":\"dist/main.js\"}";
    const char *const           editor  = "globalThis.__who = 1;";
    const char *const           game    = "globalThis.__who = 2;";
    dtr_console_t              *con;
    int32_t                     white;

    DTR_ASSERT(SDL_CreateDirectory("test_console_editor/bundle"));
    DTR_ASSERT(SDL_CreateDirectory("test_console_editor/project/dist"));
    DTR_ASSERT(SDL_SaveFile("test_console_editor/bundle/cart.json", bundle, SDL_strlen(bundle)));
    DTR_ASSERT(SDL_SaveFile("test_console_editor/bundle/main.js", editor, SDL_strlen(editor)));
    DTR_ASSERT(SDL_SaveFile("test_console_editor/project/cart.json", project, SDL_strlen(project)));
    DTR_ASSERT(SDL_SaveFile("test_console_editor/project/dist/main.js", game, SDL_strlen(game)));
    DTR_ASSERT(SDL_SaveFile("test_console_editor/project/palette.hex", "000000\nff004d\n", 14));

    con = dtr_console_create_ex("test_console_editor/project/cart.json", &options);
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT(con->is_editor);
    DTR_ASSERT(con->graphics->stand_in);
    // The editor's code, screen and timing: its screen may be larger than a game's
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "globalThis.__who"), 1);
    DTR_ASSERT_EQ_INT(con->fb_width, 960);
    DTR_ASSERT_EQ_INT(con->fb_height, 500);
    DTR_ASSERT_EQ_INT(con->target_fps, 50);
    DTR_ASSERT_EQ_STR(con->cart->display.window_title, "Moon - dithr editor");
    DTR_ASSERT_EQ_INT(con->cart->input.mapping_count, 0);
    // The project's palette, and files resolve in the project folder
    DTR_ASSERT_EQ_INT(con->graphics->palette_count, 2);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.readFile('dist/main.js').length"),
                      (int32_t)SDL_strlen(game));
    // The editor's own code is not hot-reloaded
    DTR_ASSERT_EQ_STR(con->watch_path, "");

    // Shapes and text go to the interface layer, in the editor palette...
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.layer() === 'ui' ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.cls(0), gfx.pset(3, 2, 12), gfx.pget(3, 2)"), 12);
    DTR_ASSERT_NOT_NULL(con->graphics->overlay);
    DTR_ASSERT_EQ_INT(con->graphics->overlay->framebuffer[2 * 960 + 3], 12);
    DTR_ASSERT_EQ_INT(con->graphics->framebuffer[2 * 960 + 3], 0);
    // ...until the editor draws the project's content, in its palette
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.layer('content') === 'content' ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.pset(3, 2, 1), gfx.pget(3, 2)"), 1);
    DTR_ASSERT_EQ_INT(con->graphics->framebuffer[2 * 960 + 3], 1);
    DTR_ASSERT_EQ_INT(con->graphics->overlay->framebuffer[2 * 960 + 3], 12);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.layer('ui'), gfx.pget(3, 2)"), 12);
    // Colour 0 in the interface layer shows the content; others cover it
    dtr_gfx_flip(con->graphics);
    DTR_ASSERT_EQ_INT((int32_t)con->graphics->pixels[2 * 960 + 3], (int32_t)0xFFA300FFu);
    DTR_ASSERT_EQ_INT((int32_t)con->graphics->pixels[0], 0x000000FF);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.pset(3, 2, 0), 0"), 0);
    dtr_gfx_flip(con->graphics);
    DTR_ASSERT_EQ_INT((int32_t)con->graphics->pixels[2 * 960 + 3], (int32_t)0xFF004DFFu);
    // The interface layer takes colours of the editor's own after its 16, which
    // leave the project's palette alone
    DTR_ASSERT_EQ_INT(
        prv_con_eval_i32(con, "dev.uiColors([0x102030, 0xabcdef]) && (gfx.pset(3, 2, 18), 1)"), 1);
    dtr_gfx_flip(con->graphics);
    DTR_ASSERT_EQ_INT((int32_t)con->graphics->pixels[2 * 960 + 3], (int32_t)0xABCDEFFFu);
    DTR_ASSERT_EQ_INT(
        prv_con_eval_i32(con,
                         "[dev.uiColors(Array(239).fill(1)), dev.uiColors(Array(240).fill(1)), "
                         "dev.uiColors(), dev.uiColors('a')].join() === 'true,false,false,false' "
                         "? 1 : 0"),
        1);
    DTR_ASSERT_EQ_INT(
        prv_con_eval_i32(
            con,
            "(() => { try { dev.uiColors([{ valueOf() { throw Error('x') } }]) } catch (e) "
            "{ return e.message === 'x' ? 1 : 0 } return 0 })()"),
        1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.uiColors([]) ? 1 : 0"), 1);
    // Bad layer names throw; the project's palette size is there to read
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.layer('sky')"), -999);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.layer() === 'ui' ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.paletteSize()"), 2);
    // A font size is the layer's own, so the interface's text is sized apart
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.font('sm'), gfx.textHeight('A')"), 9);
    DTR_ASSERT_EQ_INT(con->graphics->overlay->font_size, DTR_FONT_SIZE_SM);
    DTR_ASSERT_EQ_INT(con->graphics->font_size, DTR_FONT_SIZE_XS);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.layer('content'), gfx.textHeight('A')"), 6);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.font('lg'), dev.layer('ui'), gfx.textHeight('A')"),
                      9);
    DTR_ASSERT_EQ_INT(con->graphics->font_size, DTR_FONT_SIZE_LG);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.font(), gfx.textHeight('A')"), 6);
    DTR_ASSERT_EQ_INT(con->graphics->font_size, DTR_FONT_SIZE_LG);
    // A layout measures its text in the layer it is drawn in
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "gfx.font('md'), ui.layout(ui.rect(0, 0, 100, 50),"
                                       " { align: 'start', children: [{ id: 'a', text: 'AB' }] })"
                                       ".a.w * 100 + gfx.textWidth('AB')"),
                      1616);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "ui.layout(ui.rect(0, 0, 100, 50),"
                                       " { align: 'start', children: [{ id: 'a', text: 'AB' }] })"
                                       ".a.h"),
                      13);
    // The FPS widget keeps to xs, and leaves the interface's size as it was
    DTR_ASSERT_EQ_INT(
        prv_con_eval_i32(con,
                         "gfx.cls(0), gfx.font('xl', 'mavee mono', 'italic'), sys.drawFps(), 0"),
        0);
    {
        int32_t label = 0;
        int32_t below = 0;

        // White is only the label's: within its first 8 rows
        for (int32_t y = 0; y < 40; ++y) {
            for (int32_t x = 0; x < 960; ++x) {
                if (con->graphics->overlay->framebuffer[(y * 960) + x] == DTR_OVERLAY_WHITE) {
                    label += y < 8 ? 1 : 0;
                    below += y < 8 ? 0 : 1;
                }
            }
        }
        DTR_ASSERT(label > 0);
        DTR_ASSERT_EQ_INT(below, 0);
    }
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.textHeight('A')"), 20);
    DTR_ASSERT_EQ_INT(con->graphics->overlay->font_style, DTR_FONT_STYLE_ITALIC);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.font('md'), 0"), 0);
    // ... and its family. A layout measures letters that have their own widths
    DTR_ASSERT(dtr_gfx_font_family(con->graphics->overlay, DTR_FONT_FAMILY_MAVEE));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.drawFps(), 0"), 0);
    DTR_ASSERT_EQ_INT(con->graphics->overlay->font_family, DTR_FONT_FAMILY_MAVEE);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "ui.layout(ui.rect(0, 0, 100, 50),"
                                       " { align: 'start', children: [{ id: 'a', text: 'il' }] })"
                                       ".a.w * 100 + gfx.textWidth('il')"),
                      404);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.font('md'), gfx.textWidth('il')"), 16);
    // The screen's custom font is the screen's: going back to xs in the interface leaves it
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "dev.layer('content'), gfx.font(0, 0, 8, 7),"
                                       " dev.layer('ui'), gfx.font(), dev.layer('content'),"
                                       " gfx.textHeight('A')"),
                      7);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.font(), dev.layer('ui'), gfx.textHeight('A')"), 6);
    // The editor reads, replaces and loads the project's palette
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.palette()[1]"), 0xFF004D);
    DTR_ASSERT_EQ_INT(
        prv_con_eval_i32(con, "dev.setPalette([0, 0x29adff, 0xffec27]) ? dev.paletteSize() : -1"),
        3);
    DTR_ASSERT_EQ_INT((int32_t)con->graphics->colors[2], (int32_t)0xFFEC27FFu);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.setPalette([]) ? 1 : 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.setPalette('000000') ? 1 : 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.setPalette(new Array(257).fill(0)) ? 1 : 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.setPalette([0, Symbol()]) ? 1 : 0"), -999);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.paletteSize()"), 3);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.removeColor(1, 2) ? dev.palette()[1] : -1"),
                      0xFFEC27);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.removeColor(0, 1) ? 1 : 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.removeColor() ? 1 : 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.loadPalette('#000000\\n123456\\n') ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.palette().length * 1000 + dev.palette()[1]"),
                      2 * 1000 + 0x123456);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.loadPalette('red') || dev.loadPalette() ? 1 : 0"),
                      0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.paletteSize()"), 2);
    // No PNG sheet was loaded: it has no colours to add
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.sheetNewColors().length"), 0);
    // A sheet that can't be read again leaves none of the last one's image behind
    {
        char saved[sizeof(con->cart->sprite_sheet_path)];

        SDL_strlcpy(saved, con->cart->sprite_sheet_path, sizeof(saved));
        con->cart->sprite_rgba   = DTR_CALLOC(4, 1);
        con->cart->sprite_rgba_w = 1;
        con->cart->sprite_rgba_h = 1;
        SDL_strlcpy(con->cart->sprite_sheet_path,
                    "missing-sheet.png",
                    sizeof(con->cart->sprite_sheet_path));
        DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.loadSheet() ? 1 : 0"), 0);
        DTR_ASSERT_NULL(con->cart->sprite_rgba);
        DTR_ASSERT_EQ_INT(con->cart->sprite_rgba_w, 0);
        SDL_strlcpy(con->cart->sprite_sheet_path, saved, sizeof(con->cart->sprite_sheet_path));
    }
    // Without a host there is no game to play or push into
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.play(), dev.playing() ? 1 : 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.gameView(0, 0, 100, 100) === null ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.push('sheet'), dev.stop(), 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.push('sprites')"), -999);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.gameView(NaN, 0, 100, 100), 0"), -999);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.gameFocused() ? 1 : 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.gameStats() === null ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.gameFrames(0).length"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.gameMemory() === null ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "dev.gameUsage() === null ? 1 : 0"), 1);
    // One folder of the project is listed, and nothing below it
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "(l => l.dirs.join() === 'dist' && "
                                       "l.files.includes('cart.json') && "
                                       "!l.files.includes('main.js') ? 1 : 0)(dev.listFolder())"),
                      1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "(l => l.files.join() === 'main.js' && "
                                       "l.dirs.length === 0 ? 1 : 0)(dev.listFolder('dist'))"),
                      1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "dev.listFolder('none') === null && "
                                       "dev.listFolder('../bundle') === null ? 1 : 0"),
                      1);
    // A file is copied and given another name, bytes as they are, never over one that is there
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "dev.copyFile('palette.hex', 'two.hex') && "
                                       "sys.readFile('two.hex') === sys.readFile('palette.hex') && "
                                       "!dev.copyFile('palette.hex', 'two.hex') ? 1 : 0"),
                      1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "dev.moveFile('two.hex', 'dist/three.hex') && "
                                       "!dev.listFolder().files.includes('two.hex') && "
                                       "sys.readFile('dist/three.hex') === "
                                       "sys.readFile('palette.hex') ? 1 : 0"),
                      1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "[dev.moveFile('dist/three.hex', 'dist/main.js'), "
                                       "dev.moveFile('dist/three.hex', '../three.hex'), "
                                       "dev.moveFile('dist/three.hex', 'none/three.hex'), "
                                       "dev.moveFile('none.hex', 'four.hex'), "
                                       "dev.moveFile('dist', 'dist2'), "
                                       "dev.copyFile('../bundle/main.js', 'five.js'), "
                                       "dev.copyFile('palette.hex')].some(Boolean) ? 1 : 0"),
                      0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "dev.listFolder('dist').files.sort().join() === "
                                       "'main.js,three.hex' && "
                                       "sys.deleteFile('dist/three.hex') ? 1 : 0"),
                      1);
    // Folders are made, moved with what is in them, and deleted, all inside the project
    DTR_ASSERT_EQ_INT(
        prv_con_eval_i32(con,
                         "dev.makeFolder('art') && !dev.makeFolder('art') && "
                         "dev.makeFolder('art/small') && !dev.makeFolder('none/small') && "
                         "!dev.makeFolder('cart.json') && "
                         "dev.copyFile('palette.hex', 'art/small/two.hex') && "
                         "sys.writeFile('art/.hidden', 'x') && "
                         "dev.moveFolder('art/small', 'tiny') && "
                         "dev.listFolder().dirs.sort().join() === 'art,dist,tiny' && "
                         "sys.readFile('tiny/two.hex') === sys.readFile('palette.hex') && "
                         "dev.moveFolder('tiny', 'art/tiny') ? 1 : 0"),
        1);
    DTR_ASSERT_EQ_INT(
        prv_con_eval_i32(con,
                         "['', '.', '..', './art', 'art/', 'art/.hid', '../art2', '/art2', 'a//b']"
                         ".some(p => { for (const f of [p => dev.makeFolder(p), "
                         "p => dev.deleteFolder(p), p => dev.moveFolder(p, 'ok'), "
                         "p => dev.moveFolder('art', p)]) { if (f(p)) return true; } "
                         "return false; }) ? 1 : 0"),
        0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "[dev.moveFolder('art', 'dist'), "
                                       "dev.moveFolder('art', 'art/in'), "
                                       "dev.moveFolder('cart.json', 'cart2'), "
                                       "dev.moveFolder('none', 'some'), dev.moveFolder('art'), "
                                       "dev.deleteFolder('none'), dev.deleteFolder('cart.json'), "
                                       "dev.deleteFolder(), dev.makeFolder()]"
                                       ".some(Boolean) ? 1 : 0"),
                      0);
#if !defined(_WIN32)
    // A link in a folder is deleted, and not what it leads to
    DTR_ASSERT_EQ_INT(symlink("../dist", "test_console_editor/project/art/out"), 0);
#endif
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "dev.deleteFolder('art') && "
                                       "dev.listFolder().dirs.join() === 'dist' && "
                                       "dev.listFolder('dist').files.join() === 'main.js' "
                                       "? 1 : 0"),
                      1);
    // The engine's screens ignore the camera the editor left on its layer
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.camera(-150, -80), 0"), 0);
    con->runtime->error_active = true;
    dtr_console_iterate(con);
    dtr_gfx_flip(con->graphics);
    white = 0;
    for (int32_t idx = 0; idx < 960 * 500; ++idx) {
        white += con->graphics->pixels[idx] == 0xFFF1E8FFu;
    }
    DTR_ASSERT(white > 0);
    con->runtime->error_active = false;
    dtr_console_destroy(con);

    // A game has no dev namespace, even in the dev runtime
    con = dtr_console_create("test_console_editor/project/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "typeof dev === 'undefined' ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.pset(3, 2, 1), 0"), 0);
    DTR_ASSERT_EQ_INT(con->graphics->framebuffer[2 * 64 + 3], 1);
    dtr_console_destroy(con);

    // A folder without an editor fails
    DTR_ASSERT_NULL(dtr_console_create_ex("test_console_editor/project/cart.json", &missing));

    (void)SDL_RemovePath("test_console_editor/bundle/cart.json");
    (void)SDL_RemovePath("test_console_editor/bundle/main.js");
    (void)SDL_RemovePath("test_console_editor/bundle");
    (void)SDL_RemovePath("test_console_editor/project/cart.json");
    (void)SDL_RemovePath("test_console_editor/project/palette.hex");
    (void)SDL_RemovePath("test_console_editor/project/dist/main.js");
    (void)SDL_RemovePath("test_console_editor/project/dist");
    (void)SDL_RemovePath("test_console_editor/project");
    (void)SDL_RemovePath("test_console_editor");
#endif
    DTR_PASS();
}

// ------------------------------------------------------------------
// Hot reload watches the whole cart folder
// ------------------------------------------------------------------

#if DEV_BUILD
static void prv_watch_save(const char *path, const char *text)
{
    // Leave the file system clock time to tick between writes
    SDL_Delay(20);
    DTR_ASSERT(SDL_SaveFile(path, text, SDL_strlen(text)));
}

static void prv_watch_poll(dtr_console_t *con)
{
    con->watch_last_poll = 0;
    dtr_console_iterate(con);
}
#endif

static void test_console_watches_cart_folder(void)
{
#if DEV_BUILD
    dtr_console_t *con;

    DTR_ASSERT(SDL_CreateDirectory("test_console_watch/dist"));
    DTR_ASSERT(SDL_CreateDirectory("test_console_watch/src"));
    prv_watch_save("test_console_watch/cart.json", "{\"code\":\"dist/main.js\"}");
    prv_watch_save("test_console_watch/dist/main.js", "globalThis.__w = 1;");
    prv_watch_save("test_console_watch/src/main.ts", "export {};");
    prv_watch_save("test_console_watch/extra.hex", "00");

    con = dtr_console_create("test_console_watch/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_STR(con->watch_dir, "test_console_watch/");
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);

    // TypeScript is not reloaded directly: dithrkit dev rebuilds it into dist/
    prv_watch_save("test_console_watch/src/main.ts", "export const changed = 1;");
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);

    // An asset beside cart.json, though the code lives in dist/
    prv_watch_save("test_console_watch/extra.hex", "01");
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_ASSET);

    // The built code in dist/
    prv_watch_save("test_console_watch/dist/main.js", "globalThis.__w = 2;");
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_CODE);

    dtr_console_destroy(con);
    SDL_RemovePath("test_console_watch/extra.hex");
    SDL_RemovePath("test_console_watch/cart.json");
    SDL_RemovePath("test_console_watch/src/main.ts");
    SDL_RemovePath("test_console_watch/dist/main.js");
    SDL_RemovePath("test_console_watch/src");
    SDL_RemovePath("test_console_watch/dist");
    SDL_RemovePath("test_console_watch");
#endif
    DTR_PASS();
}

// ------------------------------------------------------------------
// reload: handlers registered at top level, failed reloads, one attempt per save
// ------------------------------------------------------------------

#if DEV_BUILD
static int32_t prv_global_int(dtr_console_t *con, const char *name)
{
    JSContext *ctx;
    JSValue    global;
    JSValue    val;
    int32_t    num;

    ctx    = con->runtime->ctx;
    global = JS_GetGlobalObject(ctx);
    val    = JS_GetPropertyStr(ctx, global, name);
    num    = 0;
    if (JS_IsNumber(val)) {
        JS_ToInt32(ctx, &num, val);
    }
    JS_FreeValue(ctx, val);
    JS_FreeValue(ctx, global);
    return num;
}

static void prv_ping(dtr_console_t *con)
{
    dtr_event_emit(con->events, "ping", JS_UNDEFINED);
    dtr_event_flush(con->events);
}
#endif

static void test_console_reload_top_level_evt_on(void)
{
#if DEV_BUILD
    dtr_console_t *con;
    char          *cwd;
    char           js_path[1024];
    const char    *src1 = "globalThis.__a = 0; evt.on('ping', function() { globalThis.__a++; });";
    const char    *src2 = "globalThis.__b = 0; evt.on('ping', function() { globalThis.__b++; });";
    const char *bad = "evt.on('ping', function() { globalThis.__c = 1; }); throw new Error('x');";

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT(con != NULL);
    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    SDL_strlcpy(con->cart->base_path, cwd, sizeof(con->cart->base_path));
    SDL_free(cwd);
    SDL_strlcpy(con->cart->code_path, "__dtr_evt_test.js", sizeof(con->cart->code_path));
    SDL_snprintf(js_path, sizeof(js_path), "%s/%s", con->cart->base_path, con->cart->code_path);

    DTR_ASSERT(SDL_SaveFile(js_path, src1, SDL_strlen(src1)));
    DTR_ASSERT(dtr_console_reload(con));
    prv_ping(con);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__a"), 1);

    // New code replaces the old handler; the old one is freed with its own context
    DTR_ASSERT(SDL_SaveFile(js_path, src2, SDL_strlen(src2)));
    DTR_ASSERT(dtr_console_reload(con));
    prv_ping(con);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__b"), 1);

    // A reload that registers a handler and then throws changes nothing
    DTR_ASSERT(SDL_SaveFile(js_path, bad, SDL_strlen(bad)));
    DTR_ASSERT(!dtr_console_reload(con));
    prv_ping(con);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__b"), 2);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__c"), 0);

    SDL_RemovePath(js_path);
    dtr_console_destroy(con);
#endif
    DTR_PASS();
}

static void test_console_failed_reload_is_one_attempt(void)
{
#if DEV_BUILD
    dtr_console_t *con;

    DTR_ASSERT(SDL_CreateDirectory("test_console_once"));
    prv_watch_save("test_console_once/cart.json", "{\"code\":\"main.js\"}");
    prv_watch_save("test_console_once/main.js", "globalThis.__w = 1;");

    con = dtr_console_create("test_console_once/cart.json");
    DTR_ASSERT_NOT_NULL(con);

    prv_watch_save("test_console_once/main.js", "throw new Error('broken');");
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_CODE);
    DTR_ASSERT(!dtr_console_reload(con));
    con->reload_pending      = false;
    con->reload_pending_kind = DTR_RELOAD_PENDING_NONE;

    // The failed attempt recorded the file's time: no second attempt without a new save
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);
    DTR_ASSERT(!con->reload_pending);

    dtr_console_destroy(con);
    SDL_RemovePath("test_console_once/cart.json");
    SDL_RemovePath("test_console_once/main.js");
    SDL_RemovePath("test_console_once");
#endif
    DTR_PASS();
}

// ------------------------------------------------------------------
// Frame timing, and events and input while paused
// ------------------------------------------------------------------

static void test_console_delta_clamped(void)
{
    dtr_console_t *con;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    dtr_console_iterate(con);

    // A five second gap (hidden tab, sleep)
    con->time_prev -= 5 * SDL_GetPerformanceFrequency();
    dtr_console_iterate(con);
    DTR_ASSERT(con->delta <= con->fixed_dt * 8.0f + 0.0001f);
    DTR_ASSERT(con->time < 1.0);

    dtr_console_destroy(con);
    DTR_PASS();
}

static void test_console_error_flushes_events_and_input(void)
{
    dtr_console_t *con;
    JSContext     *ctx;
    JSValue        res;
    int32_t        hit;
    const char    *src = "globalThis.__e = 0; evt.on('t', () => { globalThis.__e++; });";

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    ctx = con->runtime->ctx;
    res = JS_Eval(ctx, src, SDL_strlen(src), "<t>", 0);
    JS_FreeValue(ctx, res);
    dtr_console_iterate(con);

    con->runtime->error_active = true;
    dtr_event_emit(con->events, "t", JS_UNDEFINED);
    dtr_key_set(con->keys, DTR_KEY_W, true);
    dtr_console_iterate(con);
    dtr_console_iterate(con);

    res = JS_Eval(ctx, "globalThis.__e", 14, "<t>", 0);
    hit = JS_VALUE_GET_INT(res);
    JS_FreeValue(ctx, res);
    DTR_ASSERT_EQ_INT(hit, 1);

    // Held through the error screen: not a fresh press on the first frame after it
    con->runtime->error_active = false;
    DTR_ASSERT(!dtr_key_btnp(con->keys, DTR_KEY_W));

    dtr_console_destroy(con);
    DTR_PASS();
}

// A press made while the cart is not running is not new on the first tick after resume
static void test_console_idle_press_not_new_on_resume(void)
{
    dtr_console_t *con;
    dtr_binding_t  bind;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    bind.type      = DTR_BIND_KEY;
    bind.code      = DTR_KEY_Z;
    bind.threshold = 0.0f;
    dtr_input_map(con->input, "jump", &bind, 1);
    dtr_console_iterate(con);

    con->runtime->error_active = true;
    dtr_key_set(con->keys, DTR_KEY_Z, false);
    dtr_console_iterate(con);
    dtr_key_set(con->keys, DTR_KEY_Z, true);
    con->mouse->btn_pressed[DTR_MOUSE_LEFT]     = true;
    con->mouse->pending_pressed[DTR_MOUSE_LEFT] = true; // held from before the error
    dtr_console_iterate(con);
    dtr_console_iterate(con);
    con->runtime->error_active = false;

    // What the fixed loop of the next frame would read
    con->keys->in_fixed_update  = true;
    con->input->in_fixed_update = true;
    con->mouse->in_fixed_update = true;
    DTR_ASSERT(!dtr_key_btnp(con->keys, DTR_KEY_Z));
    DTR_ASSERT(!dtr_input_btnp(con->input, "jump"));
    DTR_ASSERT(!dtr_mouse_btnp(con->mouse, DTR_MOUSE_LEFT));
    con->keys->in_fixed_update  = false;
    con->input->in_fixed_update = false;
    con->mouse->in_fixed_update = false;

    dtr_console_destroy(con);
    DTR_PASS();
}

#ifdef __APPLE__
// A Cmd+W flag left standing on the error screen would make the host drop every QUIT
static void test_console_idle_clears_cmd_close_flag(void)
{
    dtr_console_t *con;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    dtr_console_iterate(con);

    con->runtime->error_active = true;
    con->mac_cmd_close_frames  = 2;
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(con->mac_cmd_close_frames, 0);
    con->runtime->error_active = false;

    dtr_console_destroy(con);
    DTR_PASS();
}
#endif

static void test_console_event_name_range_error(void)
{
    dtr_console_t *con;
    JSContext     *ctx;
    JSValue        res;
    const char    *src = "var n = 'x'.repeat(48); var r = 0;"
                         "try { evt.on(n, function(){}); } catch (e) { r += (e instanceof "
                         "RangeError) ? 1 : 0; }"
                         "try { evt.once(n, function(){}); } catch (e) { r += 1; }"
                         "try { evt.emit(n); } catch (e) { r += 1; }"
                         "evt.on('x'.repeat(47), function(){}); r;";

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    ctx = con->runtime->ctx;
    res = JS_Eval(ctx, src, SDL_strlen(src), "<t>", 0);
    DTR_ASSERT_EQ_INT(JS_VALUE_GET_INT(res), 3);
    JS_FreeValue(ctx, res);
    dtr_console_destroy(con);
    DTR_PASS();
}

#if DEV_BUILD
static bool prv_reload_with(dtr_console_t *con, const char *src)
{
    char js_path[1024];

    SDL_snprintf(js_path, sizeof(js_path), "%s/%s", con->cart->base_path, con->cart->code_path);
    DTR_ASSERT(SDL_SaveFile(js_path, src, SDL_strlen(src)));
    return dtr_console_reload(con);
}

static dtr_console_t *prv_reload_console(const char *file)
{
    dtr_console_t *con;
    char          *cwd;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    cwd = SDL_GetCurrentDirectory();
    SDL_strlcpy(con->cart->base_path, cwd, sizeof(con->cart->base_path));
    SDL_free(cwd);
    SDL_strlcpy(con->cart->code_path, file, sizeof(con->cart->code_path));
    return con;
}
#endif

static void test_console_reload_handles_and_payloads(void)
{
#if DEV_BUILD
    dtr_console_t *con;
    int32_t        old_handle;
    JSValue        res;
    char           path[1024];
    const char    *off = "evt.off(globalThis.__g);";

    con = prv_reload_console("__dtr_evt2_test.js");
    DTR_ASSERT(prv_reload_with(con,
                               "globalThis.__b = 0;"
                               "globalThis.__h = evt.on('ping', function() {});"));
    old_handle = prv_global_int(con, "__h");

    // Top level of the new code: a handler, a once handler and an object payload
    DTR_ASSERT(prv_reload_with(con,
                               "globalThis.__b = 0; globalThis.__o = 0; globalThis.__pl = 0;"
                               "globalThis.__g = evt.on('ping', function() { globalThis.__b++; });"
                               "evt.once('o', function() { globalThis.__o++; });"
                               "evt.on('pl', function(p) { globalThis.__pl = p.v; });"
                               "evt.emit('pl', { v: 7 });"
                               "evt.emit('o'); evt.emit('o');"));
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__pl"), 7);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__o"), 1);

    // A handle the old code kept does not remove a handler of the new code
    dtr_event_off(con->events, old_handle);
    prv_ping(con);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__b"), 1);

    // evt.off on the new code's own handle works
    res = JS_Eval(con->runtime->ctx, off, SDL_strlen(off), "<t>", 0);
    JS_FreeValue(con->runtime->ctx, res);
    prv_ping(con);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__b"), 1);

    // A failing reload with an object payload queued frees it with the new context
    DTR_ASSERT(!prv_reload_with(con,
                                "evt.emit('pl', { v: [1, 2, 3] });"
                                "evt.on('pl', function() {}); throw new Error('x');"));
    prv_ping(con);

    SDL_snprintf(path, sizeof(path), "%s/%s", con->cart->base_path, con->cart->code_path);
    SDL_RemovePath(path);
    dtr_console_destroy(con);
#endif
    DTR_PASS();
}

static void test_console_failed_reload_keeps_asset_change(void)
{
#if DEV_BUILD
    dtr_console_t *con;

    DTR_ASSERT(SDL_CreateDirectory("test_console_keep"));
    prv_watch_save("test_console_keep/cart.json", "{\"code\":\"main.js\"}");
    prv_watch_save("test_console_keep/main.js", "globalThis.__w = 1;");
    prv_watch_save("test_console_keep/extra.hex", "00");

    con = dtr_console_create("test_console_keep/cart.json");
    DTR_ASSERT_NOT_NULL(con);

    prv_watch_save("test_console_keep/extra.hex", "01");
    prv_watch_save("test_console_keep/main.js", "throw new Error('broken');");
    DTR_ASSERT(!dtr_console_reload(con));

    // The code attempt is spent, but the asset change is still pending
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_ASSET);

    dtr_console_destroy(con);
    SDL_RemovePath("test_console_keep/extra.hex");
    SDL_RemovePath("test_console_keep/cart.json");
    SDL_RemovePath("test_console_keep/main.js");
    SDL_RemovePath("test_console_keep");
#endif
    DTR_PASS();
}

static void test_console_delta_not_clamped_for_slow_fps(void)
{
    dtr_console_t *con;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    con->target_fps = 20;
    con->fixed_dt   = 1.0f / 240.0f;
    dtr_console_iterate(con);

    // A normal 20 fps frame (50 ms) is passed through whole
    con->time_prev -= SDL_GetPerformanceFrequency() / 20;
    dtr_console_iterate(con);
    DTR_ASSERT(con->delta >= 0.049f && con->delta < 0.09f);

    // A long gap still is clamped
    con->time_prev -= 5 * SDL_GetPerformanceFrequency();
    dtr_console_iterate(con);
    DTR_ASSERT(con->delta <= 0.21f);

    dtr_console_destroy(con);
    DTR_PASS();
}

static void test_console_snap_delta_jitter(void)
{
    const float period = 1.0f / 60.0f;
    float       residue;
    float       raw_sum;
    float       out_sum;
    float       out;

    // Sleep jitter either side of 60 fps hands out exactly one frame each time
    residue = 0.0f;
    raw_sum = 0.0f;
    out_sum = 0.0f;
    for (int32_t idx = 0; idx < 600; ++idx) {
        float raw = period + ((idx % 3 == 0) ? 0.0012f : -0.0006f);

        out = dtr_console_snap_delta(raw, 60.0f, &residue);
        DTR_ASSERT_NEAR(out, period, 0.00001f);
        raw_sum += raw;
        out_sum += out;
    }
    // Nothing is lost: what was handed out follows the clock
    DTR_ASSERT_NEAR(out_sum + residue, raw_sum, 0.001f);
    DTR_ASSERT(residue < 0.002f && residue > -0.002f);
    DTR_PASS();
}

static void test_console_snap_delta_whole_frames(void)
{
    const float period = 1.0f / 60.0f;
    float       residue;
    float       out;

    // A missed frame is two whole frames
    residue = 0.0f;
    out     = dtr_console_snap_delta((2.0f * period) + 0.0008f, 60.0f, &residue);
    DTR_ASSERT_NEAR(out, 2.0f * period, 0.00001f);
    DTR_ASSERT_NEAR(residue, 0.0008f, 0.00001f);

    // A frame far from whole frames is handed out whole, with what was carried
    out = dtr_console_snap_delta(0.025f, 60.0f, &residue);
    DTR_ASSERT_NEAR(out, 0.0258f, 0.00001f);
    DTR_ASSERT_NEAR(residue, 0.0f, 0.000001f);

    // A long gap is not rounded (the console clamps it)
    out = dtr_console_snap_delta(5.0f, 60.0f, &residue);
    DTR_ASSERT_NEAR(out, 5.0f, 0.00001f);

    // No target rate: untouched
    residue = 0.001f;
    out     = dtr_console_snap_delta(0.0173f, 0.0f, &residue);
    DTR_ASSERT_NEAR(out, 0.0173f, 0.000001f);
    DTR_ASSERT_NEAR(residue, 0.0f, 0.000001f);
    DTR_PASS();
}

static void test_console_snap_delta_slow_clock(void)
{
    const float period = 1.0f / 60.0f;
    const float raw    = 1.0f / 59.94f;
    float       residue;
    float       raw_sum;
    float       out_sum;
    int32_t     exact;

    // A display a little slower than the target: almost every frame is exact,
    // and the drift is handed out now and then rather than lost
    residue = 0.0f;
    raw_sum = 0.0f;
    out_sum = 0.0f;
    exact   = 0;
    for (int32_t idx = 0; idx < 600; ++idx) {
        float out = dtr_console_snap_delta(raw, 60.0f, &residue);

        if (out > period - 0.00001f && out < period + 0.00001f) {
            ++exact;
        }
        raw_sum += raw;
        out_sum += out;
    }
    DTR_ASSERT(exact >= 590);
    DTR_ASSERT_NEAR(out_sum + residue, raw_sum, 0.001f);
    DTR_PASS();
}

static void test_console_snap_delta_refresh(void)
{
    const float refresh = 1.0f / 144.0f;
    float       residue;
    float       out;

    // 60 fps shown on a 144 Hz display: frames last two or three refreshes
    residue = 0.0f;
    out     = dtr_console_snap_delta((2.0f * refresh) + 0.0004f, 144.0f, &residue);
    DTR_ASSERT_NEAR(out, 2.0f * refresh, 0.00001f);
    out = dtr_console_snap_delta((3.0f * refresh) - 0.0007f, 144.0f, &residue);
    DTR_ASSERT_NEAR(out, 3.0f * refresh, 0.00001f);
    // 10 fps on 240 Hz: 24 refreshes a frame
    residue = 0.0f;
    out     = dtr_console_snap_delta(0.1f + 0.0006f, 240.0f, &residue);
    DTR_ASSERT_NEAR(out, 0.1f, 0.00001f);
    // The tolerance is at most a quarter refresh
    residue = 0.0f;
    out     = dtr_console_snap_delta(refresh + 0.0019f, 144.0f, &residue);
    DTR_ASSERT_NEAR(out, refresh + 0.0019f, 0.00001f);
    DTR_PASS();
}

static void test_console_fixed_steps_uneven_frames(void)
{
    const float step = 1.0f / 60.0f;
    float       acc;
    int32_t     total;

    // 60 fps on 144 Hz: frames of 2 and 3 refreshes each run exactly one step
    acc = 0.0f;
    for (int32_t idx = 0; idx < 600; ++idx) {
        float delta = ((idx % 5) % 2 == 0 ? 2.0f : 3.0f) / 144.0f;

        DTR_ASSERT_EQ_INT(dtr_console_fixed_steps(&acc, delta, step, 8), 1);
    }
    DTR_ASSERT(acc < step * 0.5f && acc >= -step * 0.5f);

    // 60 fps on 60 Hz, with float error piling up: one each, never 0 then 2
    acc = 0.0f;
    for (int32_t idx = 0; idx < 6000; ++idx) {
        DTR_ASSERT_EQ_INT(dtr_console_fixed_steps(&acc, step, step, 8), 1);
    }

    // 30 fps runs two a frame; 120 fps runs one every other frame
    acc = 0.0f;
    DTR_ASSERT_EQ_INT(dtr_console_fixed_steps(&acc, 2.0f * step, step, 8), 2);
    acc   = 0.0f;
    total = 0;
    for (int32_t idx = 0; idx < 100; ++idx) {
        total += dtr_console_fixed_steps(&acc, step * 0.5f, step, 8);
    }
    DTR_ASSERT(total >= 49 && total <= 51);
    DTR_PASS();
}

static void test_console_fixed_steps_limits(void)
{
    float acc;

    // A long frame runs at most max_steps and drops the rest, also when rounding goes over
    acc = 0.0f;
    DTR_ASSERT_EQ_INT(dtr_console_fixed_steps(&acc, 1.0f, 1.0f / 60.0f, 8), 8);
    DTR_ASSERT_NEAR(acc, 0.0f, 0.00001f);
    acc = 0.0f;
    DTR_ASSERT_EQ_INT(dtr_console_fixed_steps(&acc, 8.6f / 60.0f, 1.0f / 60.0f, 8), 8);
    DTR_ASSERT_NEAR(acc, 0.0f, 0.00001f);

    // Ahead by almost half a step (kept across a reload): a short frame runs none
    acc = -0.49f / 60.0f;
    DTR_ASSERT_EQ_INT(dtr_console_fixed_steps(&acc, 0.4f / 60.0f, 1.0f / 60.0f, 8), 0);
    DTR_ASSERT_NEAR(acc, -0.09f / 60.0f, 0.00001f);

    // No step size, or no time: nothing runs
    acc = 0.5f;
    DTR_ASSERT_EQ_INT(dtr_console_fixed_steps(&acc, 0.1f, 0.0f, 8), 0);
    DTR_ASSERT_NEAR(acc, 0.0f, 0.00001f);
    acc = 0.0f;
    DTR_ASSERT_EQ_INT(dtr_console_fixed_steps(&acc, -1.0f, 1.0f / 60.0f, 8), 0);
    DTR_ASSERT_EQ_INT(dtr_console_fixed_steps(&acc, 0.0f, 1.0f / 60.0f, 8), 0);
    DTR_PASS();
}

// A click on a frame that runs no fixed step is held for the next frame's step, then dropped
static void test_console_fixed_step_holds_presses(void)
{
    dtr_console_t *con;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    dtr_console_iterate(con);

    con->fixed_dt              = 10.0f; // no step this frame
    con->fixed_acc             = 0.0f;
    con->mouse->btn_pressed[0] = true;
    dtr_console_iterate(con);
    DTR_ASSERT(con->mouse->pending_pressed[0]);
    DTR_ASSERT(!con->mouse->in_fixed_update);

    con->fixed_dt  = 1.0f / 60.0f; // steps run this frame
    con->fixed_acc = 1.0f / 60.0f;
    dtr_console_iterate(con);
    DTR_ASSERT(!con->mouse->pending_pressed[0]);

    dtr_console_destroy(con);
    DTR_PASS();
}

// What _fixedUpdate reads: a click once over a two-step frame, and once after a frame with no step
static void test_console_fixed_update_reads_press_once(void)
{
    dtr_console_t *con;
    const float    step = 1.0f / 60.0f;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "globalThis.__n = 0; globalThis.__t = 0;"
                                       "globalThis._fixedUpdate = () => {"
                                       "  __t++; if (mouse.btnp(0)) __n++; }, 0"),
                      0);
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "__t = 0, 0"), 0);

    con->fixed_dt              = step;
    con->fixed_acc             = 2.0f * step;
    con->mouse->btn_pressed[0] = true;
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "__t"), 2);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "__n"), 1);

    con->fixed_dt              = 10.0f; // no step this frame
    con->fixed_acc             = 0.0f;
    con->mouse->btn_pressed[0] = true;
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "__t"), 2);
    con->fixed_dt  = step;
    con->fixed_acc = step;
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "__t"), 3);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "__n"), 2);

    dtr_console_destroy(con);
    DTR_PASS();
}

// sys.setTargetUps in a step: the frame's remaining steps are counted again at the new size
static void test_console_fixed_update_ups_change(void)
{
    dtr_console_t *con;
    const float    step = 1.0f / 60.0f;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con,
                                       "globalThis.__t = 0;"
                                       "globalThis._fixedUpdate = () => {"
                                       "  __t++; sys.setTargetUps(15); }, 0"),
                      0);
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "__t = 0, 0"), 0);

    con->fixed_dt  = step;
    con->fixed_acc = 2.0f * step;
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "__t"), 1);
    DTR_ASSERT_NEAR(con->fixed_dt, 1.0f / 15.0f, 0.00001f);
    // The step not run is still owed, in seconds
    DTR_ASSERT(con->fixed_acc >= step * 0.5f && con->fixed_acc < step * 1.6f);

    dtr_console_destroy(con);
    DTR_PASS();
}

static void test_console_counts_its_frames(void)
{
    dtr_console_t *con;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);

    // Nothing to show until a second of frames has been counted
    DTR_ASSERT_NEAR(con->fps_run, 0.0f, 0.001f);
    con->delta = 1.0f / 30.0f;
    for (int32_t idx = 0; idx < 28; ++idx) {
        dtr_console_count_frame(con);
    }
    DTR_ASSERT_NEAR(con->fps_run, 0.0f, 0.001f);
    for (int32_t idx = 0; idx < 4 && con->fps_run_frames != 0; ++idx) {
        dtr_console_count_frame(con);
    }
    DTR_ASSERT_EQ_INT(con->fps_run_frames, 0);
    DTR_ASSERT_NEAR(con->fps_run, 30.0f, 0.5f);

    // It holds between seconds, then takes the next one in; a frame of no time is not counted
    con->delta = 1.0f / 60.0f;
    for (int32_t idx = 0; idx < 30; ++idx) {
        dtr_console_count_frame(con);
        DTR_ASSERT_NEAR(con->fps_run, 30.0f, 0.5f);
    }
    con->delta = 0.0f;
    dtr_console_count_frame(con);
    DTR_ASSERT_EQ_INT(con->fps_run_frames, 30);
    con->delta = 1.0f / 60.0f;
    for (int32_t idx = 0; idx < 34 && con->fps_run_frames != 0; ++idx) {
        dtr_console_count_frame(con);
    }
    DTR_ASSERT_EQ_INT(con->fps_run_frames, 0);
    DTR_ASSERT_NEAR(con->fps_run, 60.0f, 0.5f);

    // The console counts as it steps, whatever its cart draws
    con->fps_run_frames = 0;
    dtr_console_iterate(con);
    dtr_console_iterate(con);
    DTR_ASSERT(con->fps_run_frames >= 1);

    dtr_console_destroy(con);
    DTR_PASS();
}

static void test_console_draw_fps_uneven_frames(void)
{
    dtr_console_t *con;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);

    // 60 fps on 144 Hz: frames of 2 and 3 refreshes read as 60, not 62 and up
    for (int32_t idx = 0; idx < 500; ++idx) {
        con->delta = ((idx % 5) % 2 == 0 ? 2.0f : 3.0f) / 144.0f;
        DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.drawFps(), 0"), 0);
    }
    DTR_ASSERT_NEAR(con->fps_smooth, 60.0f, 1.0f);
    DTR_ASSERT_NEAR(con->fps_label, 60.0f, 0.5f);

    // The label holds between windows: one slow frame does not move it
    con->delta             = 0.1f;
    con->fps_window_time   = 0.0f;
    con->fps_window_frames = 0;
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.drawFps(), 0"), 0);
    DTR_ASSERT_NEAR(con->fps_label, 60.0f, 0.5f);
    // ...and the next window takes it in: 1 frame of 0.1 s, then 1/60 s frames to a second
    con->delta = 1.0f / 60.0f;
    for (int32_t idx = 0; idx < 60 && con->fps_window_frames != 0; ++idx) {
        DTR_ASSERT_NEAR(con->fps_label, 60.0f, 0.5f);
        DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.drawFps(), 0"), 0);
    }
    DTR_ASSERT_EQ_INT(con->fps_window_frames, 0);
    DTR_ASSERT_NEAR(con->fps_label, 55.0f, 1.0f);

    dtr_console_destroy(con);
    DTR_PASS();
}

static void test_console_delta_snapped(void)
{
    dtr_console_t *con;
    uint64_t       freq;

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    con->target_fps = 60;
    dtr_console_iterate(con);

    // A frame 0.6 ms late still reaches the cart as exactly 1/60 s
    freq = SDL_GetPerformanceFrequency();
    con->time_prev -= (freq / 60) + (freq * 6 / 10000);
    dtr_console_iterate(con);
    DTR_ASSERT_NEAR(con->delta, 1.0f / 60.0f, 0.00001f);

    dtr_console_destroy(con);
    DTR_PASS();
}

static void test_console_error_screen_flushes_events_and_input(void)
{
    dtr_console_t *con;
    JSContext     *ctx;
    JSValue        res;
    int32_t        hit;
    const char    *src = "globalThis.__e = 0; evt.on('t', () => { globalThis.__e++; });";

    con = dtr_console_create("__nonexistent_cart__.json");
    DTR_ASSERT_NOT_NULL(con);
    ctx = con->runtime->ctx;
    res = JS_Eval(ctx, src, SDL_strlen(src), "<t>", 0);
    JS_FreeValue(ctx, res);
    dtr_console_iterate(con);

    con->runtime->error_active = true;
    SDL_strlcpy(con->runtime->error_msg, "boom", sizeof(con->runtime->error_msg));
    dtr_event_emit(con->events, "t", JS_UNDEFINED);
    dtr_key_set(con->keys, DTR_KEY_W, true);
    dtr_console_iterate(con);
    dtr_console_iterate(con);

    res = JS_Eval(ctx, "globalThis.__e", 14, "<t>", 0);
    hit = JS_VALUE_GET_INT(res);
    JS_FreeValue(ctx, res);
    DTR_ASSERT_EQ_INT(hit, 1);

    con->runtime->error_active = false;
    DTR_ASSERT(!dtr_key_btnp(con->keys, DTR_KEY_W));

    dtr_console_destroy(con);
    DTR_PASS();
}

static void test_console_reload_queries_map_objects_at_top_level(void)
{
#if DEV_BUILD
    dtr_console_t    *con;
    dtr_map_level_t  *level;
    dtr_map_object_t *obj;
    JSContext        *ctx;
    char              path[1024];

    con = prv_reload_console("__dtr_mapq_test.js");
    DTR_ASSERT(prv_reload_with(con, "globalThis.__x = 0;"));

    // A map object whose props belong to the running runtime
    ctx   = con->runtime->ctx;
    level = DTR_CALLOC(1, sizeof(dtr_map_level_t));
    DTR_ASSERT_NOT_NULL(level);
    level->layer_count = 1;
    level->layers      = DTR_CALLOC(1, sizeof(dtr_map_layer_t));
    DTR_ASSERT_NOT_NULL(level->layers);
    level->layers[0].objects = DTR_CALLOC(1, sizeof(dtr_map_object_t));
    DTR_ASSERT_NOT_NULL(level->layers[0].objects);
    level->layers[0].object_count    = 1;
    level->layers[0].object_capacity = 1;
    obj                              = &level->layers[0].objects[0];
    obj->props                       = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj->props, "hp", JS_NewInt32(ctx, 7));
    con->cart->maps[0]   = level;
    con->cart->map_count = 1;

    // The new code asks for the objects while it is evaluated, then keeps them
    DTR_ASSERT(prv_reload_with(con,
                               "var o = map.objects()[0];"
                               "globalThis.__hp = o ? o.props.hp : -1;"
                               "globalThis.__kept = o;"));
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__hp"), 7);
    dtr_console_iterate(con);
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__hp"), 7);

    SDL_snprintf(path, sizeof(path), "%s/%s", con->cart->base_path, con->cart->code_path);
    SDL_RemovePath(path);
    dtr_console_destroy(con);
#endif
    DTR_PASS();
}

#if DEV_BUILD
// Run a line of script in the console's runtime and give its number
static int32_t prv_eval_int(dtr_console_t *con, const char *src)
{
    JSContext *ctx;
    JSValue    res;
    int32_t    num;

    ctx = con->runtime->ctx;
    res = JS_Eval(ctx, src, SDL_strlen(src), "<t>", 0);
    num = -1;
    if (JS_IsException(res)) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    } else if (JS_IsBool(res)) {
        num = JS_ToBool(ctx, res);
    } else {
        JS_ToInt32(ctx, &num, res);
    }
    JS_FreeValue(ctx, res);
    return num;
}

static void prv_remove_code(dtr_console_t *con)
{
    char path[1024];

    SDL_snprintf(path, sizeof(path), "%s/%s", con->cart->base_path, con->cart->code_path);
    SDL_RemovePath(path);
}
#endif

// The text of a value of a bare context, as JSON; "" if it has none
static const char *prv_json_of(JSContext *ctx, JSValueConst val)
{
    static char text[512];
    JSValue     json;
    const char *str;

    text[0] = '\0';
    json    = JS_JSONStringify(ctx, val, JS_UNDEFINED, JS_UNDEFINED);
    str     = JS_ToCString(ctx, json);
    if (str != NULL) {
        SDL_strlcpy(text, str, sizeof(text));
        JS_FreeCString(ctx, str);
    }
    JS_FreeValue(ctx, json);
    return text;
}

// Copy what a script of one context gives into another, and give the copy's JSON text
static const char *prv_copy_of(JSContext *src, JSContext *dst, const char *script)
{
    static char text[512];
    JSValue     val;
    JSValue     copy;

    val  = JS_Eval(src, script, SDL_strlen(script), "<t>", 0);
    copy = dtr_cart_copy_json_value(src, dst, val);
    SDL_strlcpy(text, JS_IsUndefined(copy) ? "none" : prv_json_of(dst, copy), sizeof(text));
    JS_FreeValue(dst, copy);
    JS_FreeValue(src, val);
    return text;
}

static void test_cart_copies_plain_data_without_running_code(void)
{
    JSRuntime  *rt_a;
    JSRuntime  *rt_b;
    JSContext  *src;
    JSContext  *dst;
    JSValue     val;
    const char *latin = "({ '\\u00c3\\u00a9': 1, '\\u00c3\\u00a9x': 2 })";

    rt_a = JS_NewRuntime();
    rt_b = JS_NewRuntime();
    src  = JS_NewContext(rt_a);
    dst  = JS_NewContext(rt_b);

    // What JSON keeps, with the holes and the left-out values JSON has
    DTR_ASSERT_EQ_STR(prv_copy_of(src,
                                  dst,
                                  "({ n: 1.5, i: -3, s: 'h\\u00e9\\ud83d\\ude00', t: true, z: null,"
                                  "   u: undefined, f: function () {}, nan: NaN, inf: -Infinity,"
                                  "   arr: [1, , undefined, function () {}, [2], 'x'],"
                                  "   o: { k: 'v' }, '': 0, sym: Symbol('s') })"),
                      "{\"n\":1.5,\"i\":-3,\"s\":\"h\xC3\xA9\xF0\x9F\x98\x80\",\"t\":true,"
                      "\"z\":null,\"nan\":null,\"inf\":null,"
                      "\"arr\":[1,null,null,null,[2],\"x\"],\"o\":{\"k\":\"v\"},\"\":0}");
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "'text'"), "\"text\"");

    // A name keeps its letters where the other side has one with the same bytes as Latin-1
    val = JS_Eval(dst, latin, SDL_strlen(latin), "<t>", 0);
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "({ '\\u00e9': 1, '\\u00e9x': 2 })"),
                      "{\"\xC3\xA9\":1,\"\xC3\xA9x\":2}");
    JS_FreeValue(dst, val);
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "[]"), "[]");
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "(function () {})"), "none");
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "undefined"), "none");

    // An own property named __proto__ stays one: nothing is set through a prototype
    DTR_ASSERT_EQ_STR(prv_copy_of(src,
                                  dst,
                                  "var p = {}; Object.defineProperty(p, '__proto__',"
                                  "  { value: 5, enumerable: true }); p"),
                      "{\"__proto__\":5}");

    // No code of the source runs: not a getter, a toJSON (its own or inherited), or a Proxy
    DTR_ASSERT_EQ_STR(
        prv_copy_of(src,
                    dst,
                    "globalThis.ran = 0;"
                    "function run() { globalThis.ran++; return 9; }"
                    "Object.prototype.toJSON = run; Array.prototype.toJSON = run;"
                    "var v = { hp: 7, toJSON: run, list: [1, { toJSON: run, a: 2 }],"
                    "  px: new Proxy({ a: 1 }, { ownKeys: run, get: run,"
                    "    getOwnPropertyDescriptor: run }) };"
                    "Object.defineProperty(v, 'got', { get: run, enumerable: true });"
                    "Object.defineProperty(v.list, 2, { get: run, enumerable: true });"
                    "v"),
        "{\"hp\":7,\"list\":[1,{\"a\":2},null]}");
    val = JS_Eval(src, "globalThis.ran", 14, "<t>", 0);
    DTR_ASSERT_EQ_INT(JS_VALUE_GET_INT(val), 0);
    JS_FreeValue(src, val);
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "new Proxy({}, {})"), "none");
    val = JS_Eval(
        src, "delete Object.prototype.toJSON; delete Array.prototype.toJSON;", 62, "<t>", 0);
    JS_FreeValue(src, val);

    // Bounded: a value that holds itself, nests too deep or is too long is not copied
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "var c = { k: 1 }; c.self = c; c"), "none");
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "var d = 1; for (var i = 0; i < 40; i++) d = [d]; d"),
                      "none");
    DTR_ASSERT(
        SDL_strcmp(prv_copy_of(src, dst, "var e = 1; for (var i = 0; i < 30; i++) e = [e]; e"),
                   "none") != 0);
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "new Array(70000).fill(0)"), "none");
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "var s = []; s[4000000000] = 1; s"), "none");
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "new Uint8Array(100000)"), "none");
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "[new Array(3).fill(2)]"), "[[2,2,2]]");

    // Freeing the runtimes asserts that neither kept a value of the other
    JS_FreeContext(dst);
    JS_FreeContext(src);
    JS_FreeRuntime(rt_b);
    JS_FreeRuntime(rt_a);
    DTR_PASS();
}

/*
 * A module's namespace, one of whose exports has no value yet: reading that one throws, and
 * making the error calls Error.prepareStackTrace, which is the cart's to set
 */
static void test_cart_copy_leaves_a_module_out(void)
{
    JSRuntime  *rt_a;
    JSRuntime  *rt_b;
    JSContext  *src;
    JSContext  *dst;
    JSValue     val;
    const char *count = "globalThis.ran = 0; Error.prepareStackTrace = () => { ++ran; return ''; };"
                        "try { null.x; } catch (err) { void err.stack; } ran";
    const char *module =
        "import * as self from 'mod'; globalThis.ns = self; throw 0; export let late = 1;";

    rt_a = JS_NewRuntime();
    rt_b = JS_NewRuntime();
    src  = JS_NewContext(rt_a);
    dst  = JS_NewContext(rt_b);

    val = JS_Eval(src, module, SDL_strlen(module), "mod", JS_EVAL_TYPE_MODULE);
    JS_FreeValue(src, val);
    JS_FreeValue(src, JS_GetException(src));

    // The hook is heard, by an error and by a look at the module
    val = JS_Eval(src, count, SDL_strlen(count), "<t>", 0);
    DTR_ASSERT(JS_VALUE_GET_INT(val) > 0);
    JS_FreeValue(src, val);
    count = "ran = 0; try { Object.keys(ns); } catch (err) { void err.stack; } ran";
    val   = JS_Eval(src, count, SDL_strlen(count), "<t>", 0);
    DTR_ASSERT(JS_VALUE_GET_INT(val) > 0);
    JS_FreeValue(src, val);

    val = JS_Eval(src, "ran = 0", 7, "<t>", 0);
    JS_FreeValue(src, val);
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "ns"), "none");
    val = JS_Eval(src, "ran", 3, "<t>", 0);
    DTR_ASSERT_EQ_INT(JS_VALUE_GET_INT(val), 0);
    JS_FreeValue(src, val);
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "({ hp: 7, ns, list: [ns, 1] })"),
                      "{\"hp\":7,\"list\":[null,1]}");
    val = JS_Eval(src, "ran", 3, "<t>", 0);
    DTR_ASSERT_EQ_INT(JS_VALUE_GET_INT(val), 0);
    JS_FreeValue(src, val);

    // Other objects that aren't plain are read as before: their own properties
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "[new Uint8Array([4, 5]), new Date(0), new Map()]"),
                      "[{\"0\":4,\"1\":5},{},{}]");
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "class Foe { hp = 3 } new Foe()"), "{\"hp\":3}");
    DTR_ASSERT_EQ_STR(prv_copy_of(src, dst, "var o = Object.create(null); o.hp = 4; o"),
                      "{\"hp\":4}");

    JS_FreeContext(dst);
    JS_FreeContext(src);
    JS_FreeRuntime(rt_b);
    JS_FreeRuntime(rt_a);
    DTR_PASS();
}

static void test_console_reload_copies_props_without_running_them(void)
{
#if DEV_BUILD
    dtr_console_t *con;
    // Props that run code whichever way they are read. Run by the reload, that code could
    // free the objects being copied, or leave the old runtime's values with the new one
    const char *setup =
        "map.create(4, 4, 'lvl');"
        "globalThis.li = map.addObjectLayer('objs');"
        "function bad() {"
        "  map.removeObject(li, 0); map.removeLayer(li); map.create(8, 8, 'other');"
        "  evt.on('ping', function () {}); evt.emit('ping', { a: 1 });"
        "  var o = map.objects(); if (o[0]) { Object.keys(o[0].props); }"
        "  for (;;) {}"
        "}"
        "Object.prototype.toJSON = bad;"
        "var props = { hp: 7, list: [1, 'two', { deep: true }], toJSON: bad };"
        "Object.defineProperty(props, 'got', { get: bad, enumerable: true });"
        "map.addObject(li, { name: 'a', props: { hp: 3 } });"
        "map.addObject(li, { name: 'b', props: props });"
        "map.addObject(li, { name: 'c', props: new Proxy({}, { ownKeys: bad, get: bad }) });"
        "map.layerObjects(li).length;";

    con = prv_reload_console("__dtr_mapprops_test.js");
    DTR_ASSERT(prv_reload_with(con, "globalThis.__x = 0;"));
    DTR_ASSERT_EQ_INT(prv_eval_int(con, setup), 3);

    // The new code reads the objects while it is evaluated (one copy), and the reload
    // then moves every object's props to it (another)
    DTR_ASSERT(prv_reload_with(con,
                               "var objs = map.objects();"
                               "globalThis.__n = objs.length;"
                               "globalThis.__hp = objs[1].props.hp;"
                               "globalThis.__keys = Object.keys(objs[1].props).join() === 'hp,list'"
                               "  ? 1 : 0;"
                               "globalThis.__deep = objs[1].props.list[2].deep ? 1 : 0;"
                               "globalThis.__px = Object.keys(objs[2].props).length;"));
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__n"), 3);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__hp"), 7);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__keys"), 1);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__deep"), 1);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "__px"), 0);

    // Nothing was freed or moved, and the plain data came across
    DTR_ASSERT_EQ_INT(con->cart->map_count, 1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "map.width()"), 4);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "map.layers().length"), 2);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "map.objects().length"), 3);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "map.objects()[0].props.hp"), 3);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "map.objects()[1].props.hp"), 7);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "map.objects()[1].props.list[1] === 'two' ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "Object.keys(map.objects()[1].props).length"), 2);
    DTR_ASSERT(!con->runtime->error_active);

    prv_remove_code(con);
    dtr_console_destroy(con);
#endif
    DTR_PASS();
}

#if DEV_BUILD
static int32_t prv_active_tweens(const dtr_console_t *con)
{
    int32_t count = 0;

    for (int32_t idx = 0; idx < CONSOLE_MAX_TWEENS; ++idx) {
        count += con->tween.pool[idx].active ? 1 : 0;
    }
    return count;
}
#endif

static void test_console_reload_keeps_tweens_of_new_code(void)
{
#if DEV_BUILD
    dtr_console_t *con;
    int32_t        handle;
    char           code[64];

    con = prv_reload_console("__dtr_tween_test.js");
    DTR_ASSERT(prv_reload_with(con, "globalThis.__a = tween.start(0, 10, 5);"));
    DTR_ASSERT_EQ_INT(prv_active_tweens(con), 1);

    // A tween the new code starts at top level runs on, beside the one in flight
    DTR_ASSERT(prv_reload_with(con, "globalThis.__b = tween.start(0, 1, 5);"));
    DTR_ASSERT_EQ_INT(prv_active_tweens(con), 2);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "tween.done(__b) ? 1 : 0"), 0);

    // Its handle is its own: the next tween does not answer to it
    DTR_ASSERT_EQ_INT(prv_eval_int(con,
                                   "globalThis.__c = tween.start(0, 1, 5);"
                                   "tween.cancel(__c); tween.done(__b) ? 1 : 0"),
                      0);
    DTR_ASSERT_EQ_INT(prv_active_tweens(con), 2);

    // Code that fails to load takes the tweens it started with it
    DTR_ASSERT(!prv_reload_with(con,
                                "tween.start(0, 1, 5); tween.start(0, 1, 5);"
                                "throw new Error('broken');"));
    DTR_ASSERT_EQ_INT(prv_active_tweens(con), 2);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "tween.done(__b) ? 1 : 0"), 0);

    // Failing code that cancelled the tweens in flight and reused their slots: they
    // stay cancelled, their Promises settled in the runtime that made them
    DTR_ASSERT(!prv_reload_with(con,
                                "tween.cancelAll(); tween.start(0, 1, 5); tween.start(0, 1, 5);"
                                "throw new Error('broken');"));
    DTR_ASSERT_EQ_INT(prv_active_tweens(con), 0);
    dtr_console_iterate(con);
    DTR_ASSERT(!con->runtime->error_active);

    // So does code that loads
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "globalThis.__d = tween.start(0, 1, 5); 1"), 1);
    DTR_ASSERT(prv_reload_with(con, "tween.cancelAll(); globalThis.__e = tween.start(0, 1, 5);"));
    DTR_ASSERT_EQ_INT(prv_active_tweens(con), 1);
    dtr_console_iterate(con);
    DTR_ASSERT(!con->runtime->error_active);

    // New code cancelling an old tween by its number, as a sequence is cancelled
    handle = prv_eval_int(con,
                          "globalThis.__f = tween.start(0, 1, 5);"
                          "__f.done.then(function () {}, function () {}); __f.id");
    DTR_ASSERT(handle > 0);
    SDL_snprintf(code, sizeof(code), "tween.cancel(%d);", (int)handle);
    DTR_ASSERT(prv_reload_with(con, code));
    DTR_ASSERT_EQ_INT(prv_active_tweens(con), 1);
    dtr_console_iterate(con);
    DTR_ASSERT(!con->runtime->error_active);

    prv_remove_code(con);
    dtr_console_destroy(con);
#endif
    DTR_PASS();
}

static void test_console_own_writes_are_not_asset_changes(void)
{
#if DEV_BUILD
    dtr_console_t *con;

    DTR_ASSERT(SDL_CreateDirectory("test_console_own"));
    prv_watch_save("test_console_own/cart.json", "{\"code\":\"main.js\"}");
    prv_watch_save("test_console_own/main.js", "globalThis.__w = 1;");
    prv_watch_save("test_console_own/extra.hex", "00");
    // The newest asset is one the game goes on to write itself
    prv_watch_save("test_console_own/save.json", "{\"n\":0}");

    con = dtr_console_create("test_console_own/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);

    // A game saving to its own folder does not reload its assets: an old file, a new one,
    // either again, a screenshot, and one deleted
    SDL_Delay(20);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.writeFile('save.json', '{\"n\":1}')"), 1);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);
    SDL_Delay(20);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.writeFile('level.json', '{}')"), 1);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);
    SDL_Delay(20);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.writeFile('save.json', '{\"n\":2}')"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.writeFile('./level.json', '{\"a\":1}')"), 1);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);
    SDL_Delay(20);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.deleteFile('level.json')"), 1);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);
    DTR_ASSERT(!con->reload_assets);

    // A script it writes is not its code changing
    SDL_Delay(20);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.writeFile('gen.js', '1')"), 1);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);
    DTR_ASSERT(!con->reload);

    // Another program's change is not lost when the game first writes a file just then
    prv_watch_save("test_console_own/extra.hex", "01");
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.writeFile('slot1.json', '{}')"), 1);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_ASSET);
    con->reload_pending      = false;
    con->reload_pending_kind = DTR_RELOAD_PENDING_NONE;
    (void)dtr_console_reload_assets(con);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);

    // The same file changed by another program is a change
    prv_watch_save("test_console_own/save.json", "{\"n\":3}");
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_ASSET);
    con->reload_pending      = false;
    con->reload_pending_kind = DTR_RELOAD_PENDING_NONE;
    (void)dtr_console_reload_assets(con);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);

    // More files than the console keeps track of: the ones it forgets are no change either
    SDL_Delay(20);
    DTR_ASSERT_EQ_INT(prv_eval_int(con,
                                   "var n = 0;"
                                   "for (var i = 0; i < 300; ++i) {"
                                   "  if (sys.writeFile('many' + i + '.json', '{}')) ++n;"
                                   "}"
                                   "n"),
                      300);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);
    SDL_Delay(20);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.writeFile('many300.json', '{}') ? 1 : 0"), 1);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);
    DTR_ASSERT(!con->reload_assets);
    DTR_ASSERT_EQ_INT(
        prv_eval_int(con,
                     "for (var i = 0; i <= 300; ++i) sys.deleteFile('many' + i + '.json');"
                     "1"),
        1);
    prv_watch_poll(con);
    DTR_ASSERT_EQ_INT(con->reload_pending_kind, DTR_RELOAD_PENDING_NONE);

    dtr_console_destroy(con);
    SDL_RemovePath("test_console_own/save.json");
    SDL_RemovePath("test_console_own/level.json");
    SDL_RemovePath("test_console_own/gen.js");
    SDL_RemovePath("test_console_own/slot1.json");
    SDL_RemovePath("test_console_own/extra.hex");
    SDL_RemovePath("test_console_own/cart.json");
    SDL_RemovePath("test_console_own/main.js");
    SDL_RemovePath("test_console_own");
#endif
    DTR_PASS();
}

static void test_console_watch_stays_off_linked_folders(void)
{
#if DEV_BUILD && !defined(_WIN32)
    dtr_console_t *con;
    bool           made;
    int32_t        before;
    int32_t        after;

    DTR_ASSERT(SDL_CreateDirectory("test_console_links"));
    DTR_ASSERT(SDL_CreateDirectory("test_console_linked"));
    prv_watch_save("test_console_links/cart.json", "{\"code\":\"main.js\"}");
    prv_watch_save("test_console_links/main.js", "globalThis.__w = 1;");
    prv_watch_save("test_console_links/extra.hex", "00");
    prv_watch_save("test_console_linked/far.hex", "00");
    // Two folders linked back into the project (following them never ends) and one out of it
    made = symlink(".", "test_console_links/loop_a") == 0 &&
           symlink(".", "test_console_links/loop_b") == 0 &&
           symlink("../test_console_linked", "test_console_links/out") == 0;

    before = -1;
    after  = -1;
    con    = made ? dtr_console_create("test_console_links/cart.json") : NULL;
    if (con != NULL) {
        prv_watch_poll(con);
        before = (int32_t)con->reload_pending_kind;
        // A file reached only through the link is not the project's
        prv_watch_save("test_console_linked/far.hex", "01");
        prv_watch_poll(con);
        // Pending, or already asked for where the scan itself took the wait
        after = con->reload_assets ? (int32_t)DTR_RELOAD_PENDING_ASSET :
                                     (int32_t)con->reload_pending_kind;
        dtr_console_destroy(con);
    }

    (void)unlink("test_console_links/loop_a");
    (void)unlink("test_console_links/loop_b");
    (void)unlink("test_console_links/out");
    SDL_RemovePath("test_console_linked/far.hex");
    SDL_RemovePath("test_console_linked");
    SDL_RemovePath("test_console_links/extra.hex");
    SDL_RemovePath("test_console_links/cart.json");
    SDL_RemovePath("test_console_links/main.js");
    SDL_RemovePath("test_console_links");

    DTR_ASSERT(made);
    DTR_ASSERT_EQ_INT(before, DTR_RELOAD_PENDING_NONE);
    DTR_ASSERT_EQ_INT(after, DTR_RELOAD_PENDING_NONE);
#endif
    DTR_PASS();
}

// ------------------------------------------------------------------
// Cart files: a .dithr runs as its folder would, read-only
// ------------------------------------------------------------------

#define TEST_CART_FILE "test_console_cart.dithr"

static bool prv_save_cart_file(const tzip_entry_t *ents, int32_t count)
{
    static uint8_t buf[8192];
    tzip_layout_t  lay;
    size_t         len;

    len = tzip_build(ents, count, buf, sizeof(buf), &lay);
    return len > 0 && SDL_SaveFile(TEST_CART_FILE, buf, len);
}

static void prv_save_text(const char *path, const char *text)
{
    DTR_ASSERT(SDL_SaveFile(path, text, SDL_strlen(text)));
}

static bool prv_file_is(const char *path, const char *text)
{
    size_t len;
    char  *data = (char *)SDL_LoadFile(path, &len);
    bool   same = data != NULL && SDL_strcmp(data, text) == 0;

    SDL_free(data);
    return same;
}

static void test_console_runs_cart_file(void)
{
    dtr_console_t *con;
    dtr_console_t *folder;
    tzip_entry_t   ents[5];

    ents[0] = tzip_text("cart.json", "{\"title\":\"Zipped\",\"code\":\"zdist/main.js\"}");
    ents[1] = tzip_text("zdist/main.js",
                        "import { v } from 'zlib/v.js';\n"
                        "globalThis.__v = v;\n"
                        "globalThis.__r = sys.readFile('data/msg.txt');\n"
                        "globalThis.__w = sys.writeFile('out.txt', 'x');\n"
                        "globalThis.__d = sys.deleteFile('data/msg.txt');\n"
                        "globalThis.__e = synth.exportWav(0, 'out.wav');\n"
                        "globalThis.__l = sys.listFiles('data').join(',') + '|' +"
                        " sys.listDirs().join(',') + '|' + sys.listDirs('./data').length;\n");
    ents[2] = tzip_text("zlib/v.js", "export const v = 42;");
    ents[3] = tzip_text("data/msg.txt", "hi");
    ents[4] = tzip_text("data/", "");
    DTR_ASSERT(prv_save_cart_file(ents, 5));
    // Files of the same names beside the cart file are not the cart's
    DTR_ASSERT(SDL_CreateDirectory("zdist"));
    DTR_ASSERT(SDL_CreateDirectory("zlib"));
    prv_save_text("zdist/main.js", "globalThis.__v = -1;");
    prv_save_text("zlib/v.js", "export const v = 1;");
    DTR_ASSERT(SDL_CreateDirectory("data"));
    prv_save_text("data/msg.txt", "on disk");
    // ...nor are modules a folder cart running beside it compiled from them
    prv_save_text("test_console_folder.json", "{\"code\":\"zdist/folder.js\"}");
    prv_save_text("zdist/folder.js", "import { v } from 'zlib/v.js';\nglobalThis.__v = v;\n");
    folder = dtr_console_create("test_console_folder.json");
    DTR_ASSERT_NOT_NULL(folder);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(folder, "globalThis.__v"), 1);

    con = dtr_console_create(TEST_CART_FILE);
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_STR(con->cart->meta.title, "Zipped");
    DTR_ASSERT(con->cart->archive != NULL);
    // Its code and the module it imports come from the cart file
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "globalThis.__v"), 42);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "globalThis.__r === 'hi' ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.readFile('./data\\\\msg.txt') === 'hi' ? 1 : 0"),
                      1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.readFile('cart.json').length > 0 ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.readFile('data') === undefined ? 1 : 0"), 1);
    // Paths are checked as for a folder
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.readFile('../x')"), -999);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "sys.listFiles('../')"), -999);
    // Nothing is written into it, or beside it
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "globalThis.__w === false ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "globalThis.__d === false ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "globalThis.__e === false ? 1 : 0"), 1);
    DTR_ASSERT(!SDL_GetPathInfo("out.txt", NULL));
    DTR_ASSERT(SDL_GetPathInfo("data/msg.txt", NULL));
    DTR_ASSERT(!SDL_GetPathInfo("out.wav", NULL));
    DTR_ASSERT_EQ_INT(
        prv_con_eval_i32(con, "globalThis.__l === 'msg.txt|data,zdist,zlib|0' ? 1 : 0"), 1);
    // With a sprite sheet, exportPNG would write one; not from a cart file
    DTR_ASSERT(dtr_gfx_load_sheet_hex(con->graphics, "0102", 4, 2, 1, 1, 1));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "gfx.exportPNG('out.png') ? 1 : 0"), 0);
    DTR_ASSERT(!SDL_GetPathInfo("out.png", NULL));
#if DEV_BUILD
    // A finished cart: nothing is watched for changes, though its code's
    // name is also a file on disk, and the reload keys do nothing
    DTR_ASSERT_EQ_STR(con->watch_path, "");
    {
        SDL_Event ev;

        SDL_zero(ev);
        ev.type         = SDL_EVENT_KEY_DOWN;
        ev.key.scancode = SDL_SCANCODE_F5;
        dtr_console_event(con, &ev);
        DTR_ASSERT(!con->reload);
        // Undo, had a reload kept the code before it, would write it to disk
        con->prev_code     = SDL_strdup("globalThis.__v = -2;");
        con->prev_code_len = SDL_strlen(con->prev_code);
        ev.key.scancode    = SDL_SCANCODE_F4;
        dtr_console_event(con, &ev);
        DTR_ASSERT(!con->reload);
        DTR_ASSERT(!SDL_GetPathInfo("./zdist/main.js", NULL) ||
                   prv_file_is("zdist/main.js", "globalThis.__v = -1;"));
    }
#endif
    dtr_console_destroy(con);
    dtr_console_destroy(folder);

    (void)SDL_RemovePath("test_console_folder.json");
    (void)SDL_RemovePath("zdist/folder.js");
    (void)SDL_RemovePath("zdist/main.js");
    (void)SDL_RemovePath("zlib/v.js");
    (void)SDL_RemovePath("zdist");
    (void)SDL_RemovePath("zlib");
    (void)SDL_RemovePath("data/msg.txt");
    (void)SDL_RemovePath("data");
    (void)SDL_RemovePath(TEST_CART_FILE);
    DTR_PASS();
}

// A cart's saves are kept by where it is, not by its title
static void test_console_saves_by_origin(void)
{
    dtr_console_t *con;
    uint64_t       here;
    uint64_t       there;

    DTR_ASSERT(SDL_CreateDirectory("test_console_origin/b"));
    prv_save_text("test_console_origin/cart.json", "{\"title\":\"Same\"}");
    prv_save_text("test_console_origin/b/cart.json", "{\"title\":\"Same\"}");

    con = dtr_console_create("test_console_origin/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    here = con->cart->origin;
    DTR_ASSERT(here != 0);
    dtr_console_destroy(con);
    // The same cart, spelt another way
    con = dtr_console_create("./test_console_origin/b/../cart.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT(con->cart->origin == here);
    dtr_console_destroy(con);
    // Another cart with the same title
    con = dtr_console_create("test_console_origin/b/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    there = con->cart->origin;
    DTR_ASSERT(there != here);
    dtr_console_destroy(con);

    (void)SDL_RemovePath("test_console_origin/b/cart.json");
    (void)SDL_RemovePath("test_console_origin/b");
    (void)SDL_RemovePath("test_console_origin/cart.json");
    (void)SDL_RemovePath("test_console_origin");
    DTR_PASS();
}

// Quitting writes nothing the cart did not change: a save that would not load is left as it is
static void test_console_quit_keeps_unreadable_save(void)
{
    dtr_console_t *con;
    char           folder[300];
    char          *dir;
    char           file[1100];

    DTR_ASSERT(SDL_CreateDirectory("test_console_damaged"));
    prv_save_text("test_console_damaged/cart.json", "{\"title\":\"dithr_test_quit_damaged\"}");

    con = dtr_console_create("test_console_damaged/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    dtr_cart_save_folder(con->cart, folder, sizeof(folder));
    dtr_console_destroy(con);
    dir = dtr_cart_save_root(folder, true);
    DTR_ASSERT_NOT_NULL(dir);
    SDL_snprintf(file, sizeof(file), "%ssave.json", dir);
    (void)SDL_RemovePath(file);

    // A save that will not parse, there when the cart starts and quits without saving
    prv_save_text(file, "{\"dslots\":[1,2");
    con = dtr_console_create("test_console_damaged/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT(con->cart->save_load_failed);
    dtr_console_destroy(con);
    DTR_ASSERT(prv_file_is(file, "{\"dslots\":[1,2"));

    (void)SDL_RemovePath(file);
    {
        int    count = 0;
        char **files = SDL_GlobDirectory(dir, NULL, 0, &count);
        char   path[1200];

        for (int32_t idx = 0; files != NULL && idx < count; ++idx) {
            SDL_snprintf(path, sizeof(path), "%s%s", dir, files[idx]);
            (void)SDL_RemovePath(path);
        }
        SDL_free(files);
    }
    (void)SDL_RemovePath(dir);
    SDL_free(dir);
    (void)SDL_RemovePath("test_console_damaged/cart.json");
    (void)SDL_RemovePath("test_console_damaged");
    DTR_PASS();
}

static bool s_saw_size_refusal;

static void SDLCALL prv_watch_log(void           *userdata,
                                  int             category,
                                  SDL_LogPriority prio,
                                  const char     *msg)
{
    (void)userdata;
    (void)category;
    (void)prio;
    if (SDL_strstr(msg, "Rejected") != NULL && SDL_strstr(msg, "over 33554432 bytes") != NULL) {
        s_saw_size_refusal = true;
    }
}

static char s_log_seen[4096];

static void SDLCALL prv_keep_log(void           *userdata,
                                 int             category,
                                 SDL_LogPriority prio,
                                 const char     *msg)
{
    (void)userdata;
    (void)category;
    (void)prio;
    SDL_strlcat(s_log_seen, msg, sizeof(s_log_seen));
    SDL_strlcat(s_log_seen, "\n", sizeof(s_log_seen));
}

// A sheet, flags or fonts that cannot be used are said: the game would only look wrong
static void test_console_names_bad_assets(void)
{
    static const struct {
        const char *cart;
        const char *said;
    } CASES[] = {
        {"{\"sprites\":{\"flags\":\"bad.hex\"}}", "Rejected bad.hex: expected 4 hex digits"},
        {"{\"sprites\":{\"flags\":\"gone.hex\"}}", "Cannot read gone.hex"},
        {"{\"sprites\":{\"sheet\":\"bad.hex\"}}", "Rejected bad.hex: expected 2 hex digits"},
        {"{\"sprites\":{\"sheet\":\"gone.hex\"}}", "Cannot read gone.hex"},
        {"{\"sprites\":{\"sheet\":\"bad.png\"}}",
         "Rejected bad.png: expected a PNG of 8 bits a channel or less, at most 1024 by 1024 "
         "pixels"},
        // Eight rows of 1025 pixels: whole tiles, and one pixel more than a sheet is wide
        {"{\"sprites\":{\"sheet\":\"wide.hex\"}}",
         "Rejected wide.hex: expected 2 hex digits a pixel, in rows of one length, at most 1024 by "
         "1024 pixels"},
        {"{\"fonts\":\"talk.json\"}", "fonts: expected a list"},
    };
    static const char     BAD[]  = "0001\n<<<<<<< mine\n0002\n";
    static const char     FITS[] = "{\"sprites\":{\"sheet\":\"wide.hex\"}}";
    static char           wide[8 * (2 * (DTR_SHEET_MAX_DIM + 1) + 1)];
    const size_t          row = sizeof(wide) / 8;
    dtr_console_t        *fits;
    SDL_LogOutputFunction old_fn;
    void                 *old_data;

    DTR_ASSERT(SDL_CreateDirectory("test_console_bad"));
    DTR_ASSERT(SDL_SaveFile("test_console_bad/bad.hex", BAD, sizeof(BAD) - 1));
    DTR_ASSERT(SDL_SaveFile("test_console_bad/bad.png", BAD, sizeof(BAD) - 1));
    SDL_memset(wide, '0', sizeof(wide));
    for (size_t line = 1; line <= 8; ++line) {
        wide[line * row - 1] = '\n';
    }
    DTR_ASSERT(SDL_SaveFile("test_console_bad/wide.hex", wide, sizeof(wide)));
    SDL_GetLogOutputFunction(&old_fn, &old_data);
    for (size_t idx = 0; idx < SDL_arraysize(CASES); ++idx) {
        dtr_console_t *con;

        DTR_ASSERT(SDL_SaveFile(
            "test_console_bad/cart.json", CASES[idx].cart, SDL_strlen(CASES[idx].cart)));
        s_log_seen[0] = '\0';
        SDL_SetLogOutputFunction(prv_keep_log, NULL);
        con = dtr_console_create("test_console_bad/cart.json");
        SDL_SetLogOutputFunction(old_fn, old_data);
        DTR_ASSERT_NOT_NULL(con);
        dtr_console_destroy(con);
        DTR_ASSERT(SDL_strstr(s_log_seen, CASES[idx].said) != NULL);
    }

    // The same file with rows of 1024 pixels is a sheet: only the width was wrong
    for (size_t line = 0; line < 8; ++line) {
        SDL_memset(wide + line * (row - 2), '0', row - 2);
        wide[(line + 1) * (row - 2) - 1] = '\n';
    }
    DTR_ASSERT(SDL_SaveFile("test_console_bad/wide.hex", wide, 8 * (row - 2)));
    DTR_ASSERT(SDL_SaveFile("test_console_bad/cart.json", FITS, sizeof(FITS) - 1));
    s_log_seen[0] = '\0';
    SDL_SetLogOutputFunction(prv_keep_log, NULL);
    fits = dtr_console_create("test_console_bad/cart.json");
    SDL_SetLogOutputFunction(old_fn, old_data);
    DTR_ASSERT_NOT_NULL(fits);
    DTR_ASSERT_EQ_INT(fits->graphics->sheet.width, DTR_SHEET_MAX_DIM);
    DTR_ASSERT_EQ_INT(fits->graphics->sheet.height, 8);
    DTR_ASSERT(SDL_strstr(s_log_seen, "Rejected") == NULL);
    dtr_console_destroy(fits);

    (void)SDL_RemovePath("test_console_bad/cart.json");
    (void)SDL_RemovePath("test_console_bad/bad.hex");
    (void)SDL_RemovePath("test_console_bad/bad.png");
    (void)SDL_RemovePath("test_console_bad/wide.hex");
    (void)SDL_RemovePath("test_console_bad");
    DTR_PASS();
}

// A folder's cart.json is capped like a cart file's entries, not read whatever its size
static void test_console_refuses_huge_cart_json(void)
{
    SDL_LogOutputFunction old_fn;
    void                 *old_data;

    dtr_console_t *con;
    size_t         size = (size_t)CONSOLE_MAX_CART_FILE_BYTES + 1;
    char          *text;

    text = (char *)SDL_malloc(size + 1);
    DTR_ASSERT_NOT_NULL(text);
    SDL_memset(text, ' ', size);
    SDL_memcpy(text, "{\"title\":\"hugejson\"}", 20);
    DTR_ASSERT(SDL_CreateDirectory("test_console_huge"));
    DTR_ASSERT(SDL_SaveFile("test_console_huge/cart.json", text, size));
    SDL_free(text);

    // The parse would fail on the JS heap limit anyway: the refusal is what the log shows
    s_saw_size_refusal = false;
    SDL_GetLogOutputFunction(&old_fn, &old_data);
    SDL_SetLogOutputFunction(prv_watch_log, NULL);
    con = dtr_console_create("test_console_huge/cart.json");
    SDL_SetLogOutputFunction(old_fn, old_data);
    DTR_ASSERT(s_saw_size_refusal);
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT(SDL_strcmp(con->cart->meta.title, "hugejson") != 0);
    dtr_console_destroy(con);

    (void)SDL_RemovePath("test_console_huge/cart.json");
    (void)SDL_RemovePath("test_console_huge");
    DTR_PASS();
}

/*
 * tests/fixtures/sdk-cart.dithr.png is what dithrkit export --png writes: a picture
 * with the cart after it
 */
static void test_console_runs_picture(void)
{
    const char    *fixture = DTR_SOURCE_DIR "/tests/fixtures/sdk-cart.dithr.png";
    const char    *saved   = "test_console_picture.png";
    dtr_console_t *con;
    size_t         len;
    void          *data;

    con = dtr_console_create(fixture);
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT(con->cart->archive != NULL);
    DTR_ASSERT_EQ_STR(con->cart->meta.title, "SDK Picture");
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "globalThis.picture"), 42);
    dtr_console_destroy(con);

    // The picture alone, as a site that saves it again leaves it
    data = SDL_LoadFile(fixture, &len);
    DTR_ASSERT_NOT_NULL(data);
    DTR_ASSERT(SDL_SaveFile(saved, data, len / 2));
    DTR_ASSERT_NULL(dtr_console_create(saved));
    SDL_free(data);
    (void)SDL_RemovePath(saved);
    DTR_PASS();
}

static void test_console_refuses_cart_files(void)
{
    tzip_entry_t ents[2];

    // A newer format than this player runs
    DTR_ASSERT_EQ_INT(CONSOLE_CART_FORMAT, 5);
    ents[0] = tzip_text("cart.json", "{\"cartFormat\":6,\"code\":\"main.js\"}");
    ents[1] = tzip_text("main.js", "globalThis.x = 1;");
    DTR_ASSERT(prv_save_cart_file(ents, 2));
    DTR_ASSERT_NULL(dtr_console_create(TEST_CART_FILE));
    // ...while the formats it knows run
    {
        const char *known[] = {"{\"cartFormat\":5,\"code\":\"main.js\"}",
                               "{\"cartFormat\":4,\"code\":\"main.js\"}",
                               "{\"cartFormat\":2,\"code\":\"main.js\"}",
                               "{\"cartFormat\":1,\"code\":\"main.js\"}",
                               "{\"cartFormat\":0,\"code\":\"main.js\"}"};

        for (size_t idx = 0; idx < SDL_arraysize(known); ++idx) {
            dtr_console_t *con;

            ents[0] = tzip_text("cart.json", known[idx]);
            DTR_ASSERT(prv_save_cart_file(ents, 2));
            con = dtr_console_create(TEST_CART_FILE);
            DTR_ASSERT_NOT_NULL(con);
            dtr_console_destroy(con);
        }
    }
    // A format that isn't a whole number of 0 or more, or that wraps round as an int32
    {
        const char *bad[] = {"{\"cartFormat\":-1}",
                             "{\"cartFormat\":1.5}",
                             "{\"cartFormat\":4294967297}",
                             "{\"cartFormat\":\"1\"}",
                             "{\"cartFormat\":null}",
                             "{not json"};

        for (size_t idx = 0; idx < SDL_arraysize(bad); ++idx) {
            ents[0] = tzip_text("cart.json", bad[idx]);
            DTR_ASSERT(prv_save_cart_file(ents, 2));
            DTR_ASSERT_NULL(dtr_console_create(TEST_CART_FILE));
        }
    }
    // No cart.json, not a zip, or no file at all
    DTR_ASSERT(prv_save_cart_file(&ents[1], 1));
    DTR_ASSERT_NULL(dtr_console_create(TEST_CART_FILE));
    DTR_ASSERT(SDL_SaveFile(TEST_CART_FILE, "not a zip", 9));
    DTR_ASSERT_NULL(dtr_console_create(TEST_CART_FILE));
    (void)SDL_RemovePath(TEST_CART_FILE);
    DTR_ASSERT_NULL(dtr_console_create(TEST_CART_FILE));

#if DEV_BUILD
    // The editor opens project folders only
    {
        dtr_console_options_t options;

        dtr_console_t *con;

        // A real editor bundle, which a folder cart opens with
        DTR_ASSERT(SDL_CreateDirectory("test_console_bundle"));
        prv_save_text("test_console_bundle/cart.json", "{\"code\":\"main.js\"}");
        prv_save_text("test_console_bundle/main.js", "globalThis.editor = 1;");
        prv_save_text("test_console_folder.json", "{\"code\":\"main.js\"}");
        SDL_memset(&options, 0, sizeof(options));
        options.editor_dir = "test_console_bundle";
        con                = dtr_console_open("test_console_folder.json", &options);
        DTR_ASSERT_NOT_NULL(con);
        dtr_console_destroy(con);

        // A project of a newer format plays nowhere and opens in no editor
        prv_save_text("test_console_folder.json", "{\"code\":\"main.js\",\"cartFormat\":6}");
        DTR_ASSERT_NULL(dtr_console_open("test_console_folder.json", &options));
        DTR_ASSERT_NULL(dtr_console_create("test_console_folder.json"));
        // ...and one of the current format does both
        prv_save_text("test_console_folder.json", "{\"code\":\"main.js\",\"cartFormat\":5}");
        con = dtr_console_open("test_console_folder.json", &options);
        DTR_ASSERT_NOT_NULL(con);
        DTR_ASSERT_EQ_INT(con->cart->cart_format, 5);
        dtr_console_destroy(con);

        // "sealed": false is an open cart
        prv_save_text("test_console_folder.json", "{\"code\":\"main.js\",\"sealed\":false}");
        con = dtr_console_open("test_console_folder.json", &options);
        DTR_ASSERT_NOT_NULL(con);
        DTR_ASSERT(!con->cart->sealed);
        dtr_console_destroy(con);

        ents[0] = tzip_text("cart.json", "{\"code\":\"main.js\"}");
        DTR_ASSERT(prv_save_cart_file(ents, 2));
        DTR_ASSERT_NULL(dtr_console_open(TEST_CART_FILE, &options));

        // A sealed cart plays, from a folder or a cart file, but never opens
        // in the editor
        prv_save_text("test_console_folder.json", "{\"code\":\"main.js\",\"sealed\":true}");
        DTR_ASSERT_NULL(dtr_console_open("test_console_folder.json", &options));
        con = dtr_console_create("test_console_folder.json");
        DTR_ASSERT_NOT_NULL(con);
        DTR_ASSERT(con->cart->sealed);
        dtr_console_destroy(con);
        ents[0] = tzip_text("cart.json", "{\"code\":\"main.js\",\"sealed\":true}");
        DTR_ASSERT(prv_save_cart_file(ents, 2));
        DTR_ASSERT_NULL(dtr_console_open(TEST_CART_FILE, &options));
        con = dtr_console_create(TEST_CART_FILE);
        DTR_ASSERT_NOT_NULL(con);
        DTR_ASSERT(con->cart->sealed);
        dtr_console_destroy(con);
        (void)SDL_RemovePath(TEST_CART_FILE);
        (void)SDL_RemovePath("test_console_folder.json");
        (void)SDL_RemovePath("test_console_bundle/cart.json");
        (void)SDL_RemovePath("test_console_bundle/main.js");
        (void)SDL_RemovePath("test_console_bundle");
    }
#endif
    DTR_PASS();
}

static void test_console_loads_palette(void)
{
    const char    *cart_path  = "test_console_palette_cart.json";
    const char    *pal_path   = "test_console_palette.hex";
    const char    *sheet_path = "test_console_palette_sheet.png";
    const char    *cart       = "{\"display\":{\"palette\":\"test_console_palette.hex\"},"
                                "\"sprites\":{\"sheet\":\"test_console_palette_sheet.png\"}}";
    SDL_Surface   *sheet;
    dtr_console_t *con;

    // An 8x8 pure red sheet: its nearest colour in this palette is slot 1
    sheet = SDL_CreateSurface(8, 8, SDL_PIXELFORMAT_RGBA32);
    DTR_ASSERT_NOT_NULL(sheet);
    DTR_ASSERT(SDL_FillSurfaceRect(sheet, NULL, SDL_MapSurfaceRGBA(sheet, 255, 0, 0, 255)));
    DTR_ASSERT(SDL_SavePNG(sheet, sheet_path));
    SDL_DestroySurface(sheet);
    DTR_ASSERT(SDL_SaveFile(cart_path, cart, SDL_strlen(cart)));
    DTR_ASSERT(SDL_SaveFile(pal_path, "000000\nff004d\n", 14));

    con = dtr_console_create(cart_path);
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_INT(con->graphics->palette_count, 2);
    // The lightest colour is the one drawn with by default
    DTR_ASSERT_EQ_INT(con->graphics->color, 1);
    DTR_ASSERT_EQ_INT(con->graphics->colors[1], 0xFF004DFF);
    // The palette loads before the sheet, so the sheet is quantised to it
    DTR_ASSERT_EQ_INT(con->graphics->sheet.pixels[0], 1);

    // Reloading the assets brings back the file's colours after gfx.palSet,
    // but keeps the colour the cart chose to draw with
    dtr_gfx_pal_set(con->graphics, 1, 0x00E436);
    dtr_gfx_color(con->graphics, 0);
    DTR_ASSERT(dtr_console_reload_assets(con));
    DTR_ASSERT_EQ_INT(con->graphics->colors[1], 0xFF004DFF);
    DTR_ASSERT_EQ_INT(con->graphics->color, 0);

    // An edited file is picked up; a malformed one keeps the palette in use
    DTR_ASSERT(SDL_SaveFile(pal_path, "000000\n00e436\nff004d\n", 21));
    DTR_ASSERT(dtr_console_reload_assets(con));
    DTR_ASSERT_EQ_INT(con->graphics->palette_count, 3);
    DTR_ASSERT_EQ_INT(con->graphics->colors[2], 0xFF004DFFu);
    DTR_ASSERT_EQ_INT(con->graphics->sheet.pixels[0], 2);
    DTR_ASSERT(SDL_SaveFile(pal_path, "000000\nnot a colour\n", 20));
    (void)dtr_console_reload_assets(con);
    DTR_ASSERT_EQ_INT(con->graphics->palette_count, 3);
    DTR_ASSERT_EQ_INT(con->graphics->colors[2], 0xFF004DFFu);
    dtr_console_destroy(con);

    // A malformed palette is skipped and the cart gets black and white
    DTR_ASSERT(SDL_SaveFile(pal_path, "000000\nnot a colour\n", 20));
    con = dtr_console_create(cart_path);
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_INT(con->graphics->palette_count, 2);
    DTR_ASSERT_EQ_INT(con->graphics->colors[1], 0xFFFFFFFFu);
    dtr_console_destroy(con);

    (void)SDL_RemovePath(cart_path);
    (void)SDL_RemovePath(pal_path);
    (void)SDL_RemovePath(sheet_path);
    DTR_PASS();
}

// The pixel at (x, y) of the frame as the screen shows it
static uint32_t prv_screen_px(dtr_console_t *con, int32_t pos_x, int32_t pos_y)
{
    dtr_gfx_flip(con->graphics);
    return con->graphics->pixels[pos_y * con->fb_width + pos_x];
}

static void test_console_screens_ignore_cart_palette(void)
{
    const char    *cart_path = "test_console_screens_cart.json";
    const char    *pal_path  = "test_console_screens.hex";
    const char    *code_path = "test_console_screens.js";
    const char    *cart      = "{\"display\":{\"palette\":\"test_console_screens.hex\"},"
                               "\"code\":\"test_console_screens.js\"}";
    const char    *code      = "export function _draw() {\n"
                               "    gfx.cls(1);\n"
                               "    gfx.camera(-40, -40);\n"
                               "    sys.drawFps();\n"
                               "    if (globalThis.boom) throw new Error('boom');\n"
                               "}\n";
    const int32_t  fps_x     = 320 - 54; // the FPS widget's black left edge
    dtr_console_t *con;
    JSValue        val;

    // A palette with neither black, white nor the overlay's red
    DTR_ASSERT(SDL_SaveFile(pal_path, "123456\n29adff\n", 14));
    DTR_ASSERT(SDL_SaveFile(cart_path, cart, SDL_strlen(cart)));
    DTR_ASSERT(SDL_SaveFile(code_path, code, SDL_strlen(code)));
    con = dtr_console_create(cart_path);
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;

    // The FPS widget is drawn in the editor's colours, ignoring the cart's camera
    dtr_console_iterate(con);
    DTR_ASSERT(!con->runtime->error_active);
    DTR_ASSERT_EQ_INT(prv_screen_px(con, 0, 100), 0x29ADFFFF);
    DTR_ASSERT_EQ_INT(prv_screen_px(con, fps_x, 24), 0x000000FF);
    // The cart's own pixels under it are unchanged
    DTR_ASSERT_EQ_INT(con->graphics->framebuffer[24 * 320 + fps_x], 1);

#if DEV_BUILD
    // The reload toast too
    con->reload_toast        = 1.0f;
    con->reload_toast_failed = false;
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_screen_px(con, 0, 0), 0x00E436FF);
    con->reload_toast = 0.0f;
#endif

    // A frame that does not draw them does not show them
    val = JS_Eval(con->runtime->ctx, "sys.drawFps = () => {}", 22, "<test>", JS_EVAL_TYPE_GLOBAL);
    JS_FreeValue(con->runtime->ctx, val);
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_screen_px(con, fps_x, 24), 0x29ADFFFF);

    // The error screen: a red bar, white text, black background
    val = JS_Eval(con->runtime->ctx, "globalThis.boom = true", 22, "<test>", JS_EVAL_TYPE_GLOBAL);
    JS_FreeValue(con->runtime->ctx, val);
    dtr_console_iterate(con);
    DTR_ASSERT(con->runtime->error_active);
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_screen_px(con, 0, 0), 0xFF004DFF);
    DTR_ASSERT_EQ_INT(prv_screen_px(con, 0, 100), 0x000000FF);

    // Its message goes on to the next line after the 63 characters that fit, whole ones: here
    // of two bytes, each a box of 4 pixels with a gap after it
    con->runtime->error_msg[0] = '\0';
    for (int32_t idx = 0; idx < 64; ++idx) {
        SDL_strlcat(con->runtime->error_msg, "\xD0\x96", sizeof(con->runtime->error_msg));
    }
    dtr_console_iterate(con);
    for (int32_t idx = 0; idx < 64; ++idx) {
        DTR_ASSERT_EQ_INT(prv_screen_px(con, 2 + (idx * 5), 14),
                          idx < 63 ? 0xFFF1E8FF : 0x000000FF);
        DTR_ASSERT_EQ_INT(prv_screen_px(con, 2 + (idx * 5), 21), idx < 1 ? 0xFFF1E8FF : 0x000000FF);
    }

    dtr_console_destroy(con);
    (void)SDL_RemovePath(cart_path);
    (void)SDL_RemovePath(pal_path);
    (void)SDL_RemovePath(code_path);
    DTR_PASS();
}

static void test_console_loads_synth_data(void)
{
    const char    *cart_path  = "test_console_synth_cart.json";
    const char    *sfx_path   = "test_console_synth_sfx.json";
    const char    *music_path = "test_console_synth_music.json";
    const char    *cart       = "{\"audio\":{\"sfx\":\"test_console_synth_sfx.json\","
                                "\"music\":\"test_console_synth_music.json\"}}";
    const char    *music      = "[{\"i\":2,\"ch\":[3,-1,-1,-1],\"f\":3,\"nm\":\"theme\"}]";
    const char    *expr = "synth.get(3).notes[31].pitch === 40 && synth.get(3).speed === 6 && "
                          "synth.count() === 4 && synth.getWave(9)[63] === -5 && "
                          "synth.getWave(8)[63] === 0";
    char           sfx[1024];
    size_t         len;
    dtr_console_t *con;
    JSValue        val;

    len = (size_t)SDL_snprintf(sfx, sizeof(sfx), "[{\"i\":3,\"s\":6,\"n\":[");
    for (int32_t ni = 0; ni < 32; ++ni) {
        len += (size_t)SDL_snprintf(sfx + len, sizeof(sfx) - len, "%s[40,0,7,0]", ni ? "," : "");
    }
    SDL_strlcat(sfx, "],\"nm\":\"jump\"},{\"w\":9,\"v\":[", sizeof(sfx));
    for (int32_t si = 0; si < DTR_WAVE_STEPS; ++si) {
        SDL_strlcat(sfx, si > 0 ? ",-5" : "-5", sizeof(sfx));
    }
    SDL_strlcat(sfx, "]}]", sizeof(sfx));
    DTR_ASSERT(SDL_SaveFile(cart_path, cart, SDL_strlen(cart)));
    DTR_ASSERT(SDL_SaveFile(sfx_path, sfx, SDL_strlen(sfx)));
    DTR_ASSERT(SDL_SaveFile(music_path, music, SDL_strlen(music)));

    con = dtr_console_create(cart_path);
    DTR_ASSERT_NOT_NULL(con);
    val = JS_Eval(con->runtime->ctx, expr, SDL_strlen(expr), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    DTR_ASSERT(JS_ToBool(con->runtime->ctx, val));
    JS_FreeValue(con->runtime->ctx, val);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(con->synth, "jump", false), 3);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(con->synth, "theme", true), 2);
    if (con->audio != NULL) {
        DTR_ASSERT(dtr_synth_music_play(con->synth, con->audio, 2));
        DTR_ASSERT(!dtr_synth_music_play(con->synth, con->audio, 0)); // not in the file
    }
    dtr_console_destroy(con);

    // A malformed file is skipped, and the next console starts with an empty bank
    DTR_ASSERT(SDL_SaveFile(sfx_path, "[{\"i\":3}]", 9));
    con = dtr_console_create(cart_path);
    DTR_ASSERT_NOT_NULL(con);
    val = JS_Eval(con->runtime->ctx, "synth.count()", 13, "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(JS_IsNumber(val));
    DTR_ASSERT_EQ_INT(JS_VALUE_GET_INT(val), 0);
    JS_FreeValue(con->runtime->ctx, val);
    dtr_console_destroy(con);

    SDL_RemovePath(cart_path);
    SDL_RemovePath(sfx_path);
    SDL_RemovePath(music_path);
    DTR_PASS();
}

static void test_console_loads_map_json(void)
{
    const char    *cart_path = "test_console_map_cart.json";
    const char    *good_path = "test_console_map_good.json";
    const char    *bad_path  = "test_console_map_bad.json";
    const char    *cart      = "{\"maps\":[\"test_console_map_good.json\","
                               "\"test_console_map_bad.json\"]}";
    const char    *good      = "{\"width\":3,\"height\":2,\"layers\":[{\"name\":\"Base\","
                               "\"type\":\"tilelayer\",\"data\":[1,2,3,4,5,6]}]}";
    const char    *bad       = "{\"width\":3,\"height\":2,\"layers\":[{\"type\":\"tilelayer\","
                               "\"data\":[1]}]}";
    const char    *expr      = "map.width() === 3 && map.height() === 2 && map.get(1, 1) === 5";
    dtr_console_t *con;
    JSValue        val;

    DTR_ASSERT(SDL_SaveFile(cart_path, cart, SDL_strlen(cart)));
    DTR_ASSERT(SDL_SaveFile(good_path, good, SDL_strlen(good)));
    DTR_ASSERT(SDL_SaveFile(bad_path, bad, SDL_strlen(bad)));

    con = dtr_console_create(cart_path);
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_INT(con->cart->map_count, 2);
    DTR_ASSERT_NOT_NULL(con->cart->maps[0]);
    DTR_ASSERT_EQ_STR(con->cart->maps[0]->name, "map_0");
    DTR_ASSERT_NULL(con->cart->maps[1]);

    val = JS_Eval(con->runtime->ctx, expr, SDL_strlen(expr), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    DTR_ASSERT(JS_ToBool(con->runtime->ctx, val));
    JS_FreeValue(con->runtime->ctx, val);

    dtr_console_destroy(con);
    SDL_RemovePath(cart_path);
    SDL_RemovePath(good_path);
    SDL_RemovePath(bad_path);
    DTR_PASS();
}

static void test_console_cart_window_size(void)
{
    const char *cart_path = "test_console_window_cart.json";
    const char *json      = "{\"display\":{\"windowWidth\":1000,\"windowHeight\":700}}";
    dtr_host_t *host;

    DTR_ASSERT(SDL_SaveFile(cart_path, json, SDL_strlen(json)));

    // Without options the cart window size is used as-is where it fits the display, even when not
    // an integer multiple
    host = dtr_host_create(cart_path, NULL);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT_EQ_INT(host->win_width, 1000);
    DTR_ASSERT_EQ_INT(host->win_height, 700);

    dtr_host_destroy(host);
    SDL_RemovePath(cart_path);
    DTR_PASS();
}

static void test_console_integer_presentation_fallback(void)
{
    const char                     *cart_path = "test_console_present_cart.json";
    const char                     *json      = "{\"display\":{\"scaleMode\":\"integer\"}}";
    dtr_host_t                     *host;
    dtr_console_t                  *con;
    SDL_RendererLogicalPresentation mode;
    int                             log_w;
    int                             log_h;

    DTR_ASSERT(SDL_SaveFile(cart_path, json, SDL_strlen(json)));

    host = dtr_host_create(cart_path, NULL);
    DTR_ASSERT_NOT_NULL(host);
    con = dtr_host_main(host);
    DTR_ASSERT(SDL_GetRenderLogicalPresentation(host->renderer, &log_w, &log_h, &mode));
    DTR_ASSERT_EQ_INT(log_w, con->fb_width);
    DTR_ASSERT_EQ_INT((int32_t)mode, (int32_t)SDL_LOGICAL_PRESENTATION_INTEGER_SCALE);

    /*
     * Smaller than the framebuffer (in pixels, even on high-density displays): integer scaling
     * would crop, so it letterboxes instead
     */
    DTR_ASSERT(dtr_host_set_window_size(host, con, con->fb_width / 4, con->fb_height / 4));
    DTR_ASSERT(SDL_GetRenderLogicalPresentation(host->renderer, &log_w, &log_h, &mode));
    DTR_ASSERT_EQ_INT((int32_t)mode, (int32_t)SDL_LOGICAL_PRESENTATION_LETTERBOX);

    // Back at or above 1x: integer scaling again
    DTR_ASSERT(dtr_host_set_window_size(host, con, con->fb_width * 2, con->fb_height * 2));
    DTR_ASSERT(SDL_GetRenderLogicalPresentation(host->renderer, &log_w, &log_h, &mode));
    DTR_ASSERT_EQ_INT((int32_t)mode, (int32_t)SDL_LOGICAL_PRESENTATION_INTEGER_SCALE);

    dtr_host_destroy(host);
    SDL_RemovePath(cart_path);
    DTR_PASS();
}

static void test_console_cart_fullscreen(void)
{
    const char *cart_path = "test_console_fullscreen_cart.json";
    const char *json      = "{\"display\":{\"fullscreen\":true}}";

    DTR_ASSERT(SDL_SaveFile(cart_path, json, SDL_strlen(json)));

    {
        dtr_host_t *host = dtr_host_create(cart_path, NULL);

        DTR_ASSERT_NOT_NULL(host);
        DTR_ASSERT(dtr_host_main(host)->cart->display.fullscreen);
        DTR_ASSERT(host->fullscreen);
        dtr_host_destroy(host);
    }

    SDL_RemovePath(cart_path);
    DTR_PASS();
}

static void test_console_cart_vsync_off(void)
{
    const char *cart_path = "test_console_vsync_cart.json";
    const char *json      = "{\"display\":{\"vsync\":false}}";
    dtr_host_t *host;

    DTR_ASSERT(SDL_SaveFile(cart_path, json, SDL_strlen(json)));
    host = dtr_host_create(cart_path, NULL);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT(!dtr_host_main(host)->cart->display.vsync);
    DTR_ASSERT(!dtr_host_main(host)->vsync);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!host->vsync_on);
    DTR_ASSERT_EQ_INT(host->rate, dtr_host_main(host)->target_fps);
    dtr_host_destroy(host);

    SDL_RemovePath(cart_path);
    DTR_PASS();
}

// ------------------------------------------------------------------
// synth.exportWav: the file it writes
// ------------------------------------------------------------------

static uint32_t prv_le(const uint8_t *data, int32_t bytes)
{
    uint32_t value;

    value = 0;
    for (int32_t idx = bytes - 1; idx >= 0; --idx) {
        value = (value << 8) | data[idx];
    }
    return value;
}

static void test_console_exports_wav(void)
{
    dtr_console_t *con;
    uint8_t       *wav;
    size_t         len;
    int32_t        samples;

    DTR_ASSERT(SDL_CreateDirectory("test_console_wav"));
    prv_save_text("test_console_wav/cart.json",
                  "{\"code\":\"main.js\",\"audio\":{\"enabled\":false}}");
    prv_save_text("test_console_wav/main.js",
                  "synth.set(3, [{ pitch: 49, waveform: 3, volume: 7 }], 2);"
                  "globalThis.pcm = new Int16Array(synth.render(3));");
    con = dtr_console_create("test_console_wav/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    samples = prv_con_eval_i32(con, "pcm.length");
    DTR_ASSERT(samples > 0);

    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "synth.exportWav(3, 'out.wav') ? 1 : 0"), 1);
    wav = (uint8_t *)SDL_LoadFile("test_console_wav/out.wav", &len);
    DTR_ASSERT_NOT_NULL(wav);
    DTR_ASSERT_EQ_INT((int32_t)len, 44 + samples * 2);

    // 16-bit samples, one channel
    DTR_ASSERT(SDL_memcmp(wav, "RIFF", 4) == 0);
    DTR_ASSERT_EQ_INT((int32_t)prv_le(wav + 4, 4), (int32_t)len - 8);
    DTR_ASSERT(SDL_memcmp(wav + 8, "WAVEfmt ", 8) == 0);
    DTR_ASSERT_EQ_INT((int32_t)prv_le(wav + 16, 4), 16);
    DTR_ASSERT_EQ_INT((int32_t)prv_le(wav + 20, 2), 1);
    DTR_ASSERT_EQ_INT((int32_t)prv_le(wav + 22, 2), 1);
    DTR_ASSERT_EQ_INT((int32_t)prv_le(wav + 24, 4), DTR_SYNTH_SAMPLE_RATE);
    DTR_ASSERT_EQ_INT((int32_t)prv_le(wav + 28, 4), DTR_SYNTH_SAMPLE_RATE * 2);
    DTR_ASSERT_EQ_INT((int32_t)prv_le(wav + 32, 2), 2);
    DTR_ASSERT_EQ_INT((int32_t)prv_le(wav + 34, 2), 16);
    DTR_ASSERT(SDL_memcmp(wav + 36, "data", 4) == 0);
    DTR_ASSERT_EQ_INT((int32_t)prv_le(wav + 40, 4), samples * 2);

    // The samples are those synth.render gives
    for (int32_t idx = 0; idx < samples; idx += samples / 16) {
        char code[32];

        SDL_snprintf(code, sizeof(code), "pcm[%d]", (int)idx);
        DTR_ASSERT_EQ_INT((int16_t)prv_le(wav + 44 + (size_t)idx * 2, 2),
                          prv_con_eval_i32(con, code));
    }
    SDL_free(wav);

    // Not outside the cart's folder, where there is no folder, or for a sound there is not
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "synth.exportWav(3, '../out.wav') ? 1 : 0"), 0);
    DTR_ASSERT(!SDL_GetPathInfo("out.wav", NULL));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "synth.exportWav(3, 'gone/out.wav') ? 1 : 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "synth.exportWav(-1, 'two.wav') ? 1 : 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "synth.exportWav(100000, 'two.wav') ? 1 : 0"), 0);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "synth.exportWav(3) ? 1 : 0"), 0);
    DTR_ASSERT(!SDL_GetPathInfo("test_console_wav/two.wav", NULL));

    dtr_console_destroy(con);
    (void)SDL_RemovePath("test_console_wav/out.wav");
    (void)SDL_RemovePath("test_console_wav/main.js");
    (void)SDL_RemovePath("test_console_wav/cart.json");
    (void)SDL_RemovePath("test_console_wav");
    DTR_PASS();
}

// ------------------------------------------------------------------
// reload: what _save returns reaches the new code's _restore
// ------------------------------------------------------------------

static void test_console_reload_saves_and_restores(void)
{
#if DEV_BUILD
    static const char restore[] = "globalThis.got = null; globalThis.calls = 0;"
                                  "globalThis._restore = (state) => { ++calls; got = state; };";
    dtr_console_t    *con;
    char              src[512];
    char              path[1024];

    con = prv_reload_console("__dtr_state_test.js");
    DTR_ASSERT(prv_reload_with(con, "globalThis._save = () => ({ lives: 3, at: [4, 5] });"));
    DTR_ASSERT(prv_reload_with(con, restore));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "calls"), 1);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "got.lives * 100 + got.at[0] * 10 + got.at[1]"), 345);

    // Nothing to keep: _restore is not called, whether there is no _save, it returns nothing or
    // it throws
    DTR_ASSERT(prv_reload_with(con, restore));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "calls"), 0);
    SDL_snprintf(src, sizeof(src), "%s globalThis._save = () => {};", restore);
    DTR_ASSERT(prv_reload_with(con, src));
    DTR_ASSERT(prv_reload_with(con, restore));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "calls"), 0);
    SDL_snprintf(
        src, sizeof(src), "%s globalThis._save = () => { throw new Error('no'); };", restore);
    DTR_ASSERT(prv_reload_with(con, src));
    DTR_ASSERT(prv_reload_with(con, restore));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "calls"), 0);

    // A _restore that throws does not stop the new code, and leaves no error behind
    DTR_ASSERT(prv_reload_with(con, "globalThis._save = () => 7;"));
    DTR_ASSERT(prv_reload_with(con,
                               "globalThis.ups = 0; globalThis._update = () => { ++ups; };"
                               "globalThis._restore = () => { throw new Error('no'); };"));
    DTR_ASSERT(!JS_HasException(con->runtime->ctx));
    DTR_ASSERT(!con->runtime->error_active);
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "ups"), 1);

    SDL_snprintf(path, sizeof(path), "%s/%s", con->cart->base_path, con->cart->code_path);
    (void)SDL_RemovePath(path);
    dtr_console_destroy(con);
#endif
    DTR_PASS();
}

// ------------------------------------------------------------------
// event: F4, F5 and F6 undo a reload, reload the code and read the assets again
// ------------------------------------------------------------------

static void test_console_reload_keys(void)
{
#if DEV_BUILD
    static const char first[]  = "globalThis.v = 1;";
    static const char second[] = "globalThis.v = 2;";
    dtr_console_t    *con;
    SDL_Event         ev;

    DTR_ASSERT(SDL_CreateDirectory("test_console_keys"));
    prv_save_text("test_console_keys/cart.json",
                  "{\"code\":\"main.js\",\"audio\":{\"enabled\":false},\"fonts\":[\"talk.json\"]}");
    prv_save_text("test_console_keys/main.js", first);
    prv_save_font("test_console_keys/talk.json", "talk", 9, "");
    con = dtr_console_create("test_console_keys/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    SDL_zero(ev);
    ev.type = SDL_EVENT_KEY_DOWN;

    // Nothing to undo yet
    ev.key.scancode = SDL_SCANCODE_F4;
    dtr_console_event(con, &ev);
    DTR_ASSERT(!con->reload);

    // F6 reads the assets, and leaves the code alone
    prv_save_font("test_console_keys/talk.json", "talk", 12, "");
    prv_save_text("test_console_keys/main.js", second);
    ev.key.scancode = SDL_SCANCODE_F6;
    dtr_console_event(con, &ev);
    DTR_ASSERT(!con->reload);
    DTR_ASSERT_EQ_INT(dtr_gfx_find_font(con->graphics, "talk")->height, 12);
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "v"), 1);

    // F5 asks for the code, which the host then reloads
    ev.key.scancode = SDL_SCANCODE_F5;
    dtr_console_event(con, &ev);
    DTR_ASSERT(con->reload);
    con->reload = false;
    DTR_ASSERT(dtr_console_reload(con));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "v"), 2);

    // F4 puts the code before that back, on disk too, and again undoes the undoing
    ev.key.scancode = SDL_SCANCODE_F4;
    dtr_console_event(con, &ev);
    DTR_ASSERT(con->reload);
    con->reload = false;
    DTR_ASSERT(prv_file_is("test_console_keys/main.js", first));
    DTR_ASSERT(dtr_console_reload(con));
    DTR_ASSERT_EQ_INT(prv_con_eval_i32(con, "v"), 1);

    // None of these are keys the cart sees
    DTR_ASSERT(!dtr_key_btn(con->keys, DTR_KEY_F4));
    DTR_ASSERT(!dtr_key_btn(con->keys, DTR_KEY_F5));
    DTR_ASSERT(!dtr_key_btn(con->keys, DTR_KEY_F6));

    dtr_console_destroy(con);
    (void)SDL_RemovePath("test_console_keys/talk.json");
    (void)SDL_RemovePath("test_console_keys/main.js");
    (void)SDL_RemovePath("test_console_keys/cart.json");
    (void)SDL_RemovePath("test_console_keys");
#endif
    DTR_PASS();
}

// ------------------------------------------------------------------
// event: Ctrl+C copies the error the cart stopped on
// ------------------------------------------------------------------

static void test_console_copies_error(void)
{
    dtr_console_t *con;
    SDL_Event      ev;
    char          *text;

    DTR_ASSERT(SDL_CreateDirectory("test_console_copy"));
    prv_save_text("test_console_copy/cart.json",
                  "{\"code\":\"main.js\",\"audio\":{\"enabled\":false}}");
    prv_save_text("test_console_copy/main.js",
                  "globalThis._update = () => {\n    throw new Error('out of cheese');\n};\n");
    con = dtr_console_create("test_console_copy/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT(SDL_SetClipboardText("before"));
    SDL_zero(ev);
    ev.type         = SDL_EVENT_KEY_DOWN;
    ev.key.scancode = SDL_SCANCODE_C;
    ev.key.mod      = SDL_KMOD_LCTRL;

    // While the cart runs the key is its own
    dtr_console_event(con, &ev);
    text = SDL_GetClipboardText();
    DTR_ASSERT_EQ_STR(text, "before");
    SDL_free(text);
    DTR_ASSERT(dtr_key_btn(con->keys, DTR_KEY_C));
    dtr_key_set(con->keys, DTR_KEY_C, false);

    dtr_console_iterate(con);
    DTR_ASSERT(con->runtime->error_active);
    // Without Ctrl nothing is copied
    ev.key.mod = SDL_KMOD_NONE;
    dtr_console_event(con, &ev);
    text = SDL_GetClipboardText();
    DTR_ASSERT_EQ_STR(text, "before");
    SDL_free(text);
    dtr_key_set(con->keys, DTR_KEY_C, false);

    // With it, the error and the line it is on
    ev.key.mod = SDL_KMOD_LCTRL;
    dtr_console_event(con, &ev);
    text = SDL_GetClipboardText();
    DTR_ASSERT_NOT_NULL(text);
    DTR_ASSERT(SDL_strncmp(text, "line 2: Error: out of cheese", 28) == 0);
    SDL_free(text);
    DTR_ASSERT(!dtr_key_btn(con->keys, DTR_KEY_C));

    // Without a line, the error alone
    con->runtime->error_line = 0;
    dtr_console_event(con, &ev);
    text = SDL_GetClipboardText();
    DTR_ASSERT_EQ_STR(text, con->runtime->error_msg);
    SDL_free(text);

    dtr_console_destroy(con);
    (void)SDL_RemovePath("test_console_copy/main.js");
    (void)SDL_RemovePath("test_console_copy/cart.json");
    (void)SDL_RemovePath("test_console_copy");
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

int main(void)
{
    DTR_TEST_BEGIN("console");
    dtr_test_use_save_dir();

    // NULL safety — no SDL init required
    DTR_RUN_TEST(test_console_destroy_null);
    DTR_RUN_TEST(test_console_reload_null);
    DTR_RUN_TEST(test_console_reload_assets_null);

    // Full lifecycle tests — need SDL with dummy drivers
    if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) {
        fprintf(stderr, "  SKIP SDL_Init failed (no dummy drivers?): %s\n", SDL_GetError());
        DTR_TEST_END();
    }

    DTR_RUN_TEST(test_console_create_no_cart);
    DTR_RUN_TEST(test_console_iterate_once);
    DTR_RUN_TEST(test_console_event_quit);
    DTR_RUN_TEST(test_host_presents_and_restarts);
    DTR_RUN_TEST(test_console_reload_assets_empty);
    DTR_RUN_TEST(test_console_reload_roundtrip);
    DTR_RUN_TEST(test_console_fonts);
    DTR_RUN_TEST(test_console_scenes);
    DTR_RUN_TEST(test_console_scene_play);
    DTR_RUN_TEST(test_console_runs_cart_file);
    DTR_RUN_TEST(test_console_runs_picture);
    DTR_RUN_TEST(test_console_refuses_cart_files);
    DTR_RUN_TEST(test_console_names_bad_assets);
    DTR_RUN_TEST(test_console_refuses_huge_cart_json);
    DTR_RUN_TEST(test_console_quit_keeps_unreadable_save);
    DTR_RUN_TEST(test_console_saves_by_origin);
    DTR_RUN_TEST(test_console_bare_cart_name);
    DTR_RUN_TEST(test_console_resize);
    DTR_RUN_TEST(test_console_reload_rebinds_js_values);
    DTR_RUN_TEST(test_console_event_key_down);
    DTR_RUN_TEST(test_console_event_key_up);
    DTR_RUN_TEST(test_console_event_escape_is_cart_key);
    DTR_RUN_TEST(test_console_event_mouse_button);
    DTR_RUN_TEST(test_console_event_text_input);
    DTR_RUN_TEST(test_console_iterate_multi_frame);
    DTR_RUN_TEST(test_console_display_overrides);
    DTR_RUN_TEST(test_console_loads_map_json);
    DTR_RUN_TEST(test_console_loads_synth_data);
    DTR_RUN_TEST(test_console_watches_cart_folder);
    DTR_RUN_TEST(test_console_reload_top_level_evt_on);
    DTR_RUN_TEST(test_console_failed_reload_is_one_attempt);
    DTR_RUN_TEST(test_console_delta_clamped);
    DTR_RUN_TEST(test_console_error_flushes_events_and_input);
    DTR_RUN_TEST(test_console_idle_press_not_new_on_resume);
#ifdef __APPLE__
    DTR_RUN_TEST(test_console_idle_clears_cmd_close_flag);
#endif
    DTR_RUN_TEST(test_console_event_name_range_error);
    DTR_RUN_TEST(test_console_reload_handles_and_payloads);
    DTR_RUN_TEST(test_console_failed_reload_keeps_asset_change);
    DTR_RUN_TEST(test_console_delta_not_clamped_for_slow_fps);
    DTR_RUN_TEST(test_console_snap_delta_jitter);
    DTR_RUN_TEST(test_console_snap_delta_whole_frames);
    DTR_RUN_TEST(test_console_snap_delta_slow_clock);
    DTR_RUN_TEST(test_console_snap_delta_refresh);
    DTR_RUN_TEST(test_console_fixed_steps_uneven_frames);
    DTR_RUN_TEST(test_console_fixed_steps_limits);
    DTR_RUN_TEST(test_console_fixed_step_holds_presses);
    DTR_RUN_TEST(test_console_fixed_update_reads_press_once);
    DTR_RUN_TEST(test_console_fixed_update_ups_change);
    DTR_RUN_TEST(test_console_counts_its_frames);
    DTR_RUN_TEST(test_console_draw_fps_uneven_frames);
    DTR_RUN_TEST(test_console_delta_snapped);
    DTR_RUN_TEST(test_console_error_screen_flushes_events_and_input);
    DTR_RUN_TEST(test_console_reload_queries_map_objects_at_top_level);
    DTR_RUN_TEST(test_cart_copies_plain_data_without_running_code);
    DTR_RUN_TEST(test_cart_copy_leaves_a_module_out);
    DTR_RUN_TEST(test_console_reload_copies_props_without_running_them);
    DTR_RUN_TEST(test_console_reload_keeps_tweens_of_new_code);
    DTR_RUN_TEST(test_console_own_writes_are_not_asset_changes);
    DTR_RUN_TEST(test_console_watch_stays_off_linked_folders);
    DTR_RUN_TEST(test_console_two_programs_keep_own_state);
    DTR_RUN_TEST(test_console_runs_editor_on_project);
    DTR_RUN_TEST(test_console_loads_palette);
    DTR_RUN_TEST(test_console_screens_ignore_cart_palette);
    DTR_RUN_TEST(test_console_cart_window_size);
    DTR_RUN_TEST(test_console_integer_presentation_fallback);
    DTR_RUN_TEST(test_console_cart_fullscreen);
    DTR_RUN_TEST(test_console_cart_vsync_off);
    DTR_RUN_TEST(test_console_exports_wav);
    DTR_RUN_TEST(test_console_reload_saves_and_restores);
    DTR_RUN_TEST(test_console_reload_keys);
    DTR_RUN_TEST(test_console_copies_error);

    SDL_Quit();
    DTR_TEST_END();
}
