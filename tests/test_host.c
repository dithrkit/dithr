/**
 * \file            test_host.c
 * \brief           Unit tests for the host: views, pacing, input routing, several programs
 */

#include "console.h"
#include "gamepad.h"
#include "host.h"
#include "input.h"
#include "mouse.h"
#include "test_harness.h"
#include "touch.h"

#include <SDL3/SDL.h>

#define TEST_GAME_CART "test_host_game.json"

// ------------------------------------------------------------------
// View layout (pure)
// ------------------------------------------------------------------

static dtr_host_view_t prv_layout(SDL_FRect panel, int32_t scale, float px)
{
    dtr_host_view_t view;

    SDL_zero(view);
    view.panel = panel;
    view.scale = scale;
    dtr_host_layout_view(&view, 320, 180, px, px);
    return view;
}

static void test_host_layout_fit(void)
{
    dtr_host_view_t view;

    // 400x300 editor pixels at 2 physical pixels each: the game fits at 2x physical
    view = prv_layout((SDL_FRect){0.0f, 0.0f, 400.0f, 300.0f}, 0, 2.0f);
    DTR_ASSERT(!view.shrunk);
    DTR_ASSERT_NEAR(view.rect.w, 320.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.h, 180.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.x, 40.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.y, 60.0f, 0.001f);

    // The same panel at 1 physical pixel each: 1x, centred
    view = prv_layout((SDL_FRect){10.0f, 20.0f, 400.0f, 300.0f}, 0, 1.0f);
    DTR_ASSERT_NEAR(view.rect.w, 320.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.x, 50.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.y, 80.0f, 0.001f);

    // A fractional pixel scale still gives whole physical pixels: 1x is 320 physical
    view = prv_layout((SDL_FRect){0.0f, 0.0f, 320.0f, 180.0f}, 0, 1.5f);
    DTR_ASSERT_NEAR(view.rect.w * 1.5f, 320.0f, 0.01f);
    DTR_ASSERT_NEAR(view.rect.x * 1.5f, 80.0f, 0.01f);
    DTR_PASS();
}

static void test_host_layout_shrinks_below_1x(void)
{
    dtr_host_view_t view;

    view = prv_layout((SDL_FRect){0.0f, 0.0f, 160.0f, 120.0f}, 0, 1.0f);
    DTR_ASSERT(view.shrunk);
    DTR_ASSERT_NEAR(view.rect.w, 160.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.h, 90.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.x, 0.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.y, 15.0f, 0.001f);
    DTR_PASS();
}

static void test_host_layout_fixed_crops(void)
{
    dtr_host_view_t view;

    // Fixed 2x does not fit a 400x300 panel at 1 physical pixel each: centred, overflowing
    view = prv_layout((SDL_FRect){0.0f, 0.0f, 400.0f, 300.0f}, 2, 1.0f);
    DTR_ASSERT(!view.shrunk);
    DTR_ASSERT_NEAR(view.rect.w, 640.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.h, 360.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.x, -120.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.y, -30.0f, 0.001f);

    // Fixed 1x at 2 physical pixels each covers half as many editor pixels
    view = prv_layout((SDL_FRect){0.0f, 0.0f, 400.0f, 300.0f}, 1, 2.0f);
    DTR_ASSERT_NEAR(view.rect.w, 160.0f, 0.001f);

    // No panel: nothing shown
    view = prv_layout((SDL_FRect){5.0f, 5.0f, 0.0f, 100.0f}, 0, 1.0f);
    DTR_ASSERT_NEAR(view.rect.w, 0.0f, 0.001f);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Pacing (pure)
// ------------------------------------------------------------------

/**
 * \brief           Count a program's steps over host frames with alternating jitter
 */
static int32_t prv_count_steps(int32_t host_fps, int32_t fps, int32_t frames, uint64_t jitter_ns)
{
    uint64_t frame_ns;
    uint64_t next_due;
    int32_t  steps;

    frame_ns = SDL_NS_PER_SECOND / (uint64_t)host_fps;
    next_due = 0;
    steps    = 0;
    for (int32_t idx = 0; idx < frames; ++idx) {
        uint64_t now = SDL_NS_PER_SECOND + (uint64_t)idx * frame_ns;

        now = (idx % 2 == 0) ? now + jitter_ns : now - jitter_ns;
        if (dtr_host_frame_due(now, &next_due, fps, frame_ns)) {
            ++steps;
        }
    }
    return steps;
}

static void test_host_frame_due(void)
{
    uint64_t next_due;

    // At the host's rate: every host frame, despite 2 ms of jitter
    DTR_ASSERT_EQ_INT(prv_count_steps(60, 60, 120, 2000000), 120);
    // Half the host's rate: every other host frame
    DTR_ASSERT_EQ_INT(prv_count_steps(60, 30, 120, 2000000), 60);
    DTR_ASSERT_EQ_INT(prv_count_steps(120, 60, 240, 1000000), 120);
    // A third
    DTR_ASSERT_EQ_INT(prv_count_steps(60, 20, 120, 0), 40);

    // A program far behind carries on from now instead of catching up
    next_due = SDL_NS_PER_SECOND;
    DTR_ASSERT(dtr_host_frame_due(10 * SDL_NS_PER_SECOND, &next_due, 60, 16666666));
    DTR_ASSERT(next_due > 10 * SDL_NS_PER_SECOND);
    DTR_ASSERT(!dtr_host_frame_due(10 * SDL_NS_PER_SECOND + 1, &next_due, 60, 16666666));
    DTR_PASS();
}

// ------------------------------------------------------------------
// Several programs
// ------------------------------------------------------------------

/**
 * \brief           A game cart at half the editor's default resolution
 */
static void prv_write_game_cart(void)
{
    static const char json[] =
        "{\"display\":{\"width\":160,\"height\":90},\"audio\":{\"channels\":0}}";

    DTR_ASSERT(SDL_SaveFile(TEST_GAME_CART, json, sizeof(json) - 1));
}

static dtr_host_t *prv_host_with_game(int32_t *game)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;

    prv_write_game_cart();
    host = dtr_host_create("__nonexistent_cart__.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    *game = dtr_host_add_program(host, TEST_GAME_CART, &options);
    return host;
}

/**
 * \brief           Send a mouse event at a point in the main program's pixels
 */
static void prv_mouse(dtr_host_t *host, SDL_EventType type, float x, float y)
{
    SDL_Event event;
    float     win_x;
    float     win_y;

    // Events arrive in window coordinates; the host converts them back
    DTR_ASSERT(SDL_RenderCoordinatesToWindow(host->renderer, x, y, &win_x, &win_y));
    SDL_zero(event);
    event.type = type;
    if (type == SDL_EVENT_MOUSE_MOTION) {
        event.motion.windowID = SDL_GetWindowID(host->window);
        event.motion.x        = win_x;
        event.motion.y        = win_y;
    } else {
        event.button.windowID = SDL_GetWindowID(host->window);
        event.button.button   = SDL_BUTTON_LEFT;
        event.button.clicks   = 1;
        event.button.x        = win_x;
        event.button.y        = win_y;
    }
    dtr_host_event(host, &event);
}

static void prv_key(dtr_host_t *host, SDL_EventType type, SDL_Scancode scancode)
{
    SDL_Event event;

    SDL_zero(event);
    event.type         = type;
    event.key.scancode = scancode;
    dtr_host_event(host, &event);
}

static void test_host_adds_and_removes_programs(void)
{
    dtr_host_t    *host;
    dtr_console_t *game;
    int32_t        index;

    host = prv_host_with_game(&index);
    DTR_ASSERT_EQ_INT(index, 1);
    game = dtr_host_program(host, index);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT(game != dtr_host_main(host));
    DTR_ASSERT(game->host == host);
    DTR_ASSERT_EQ_INT(game->fb_width, 160);
    DTR_ASSERT_EQ_INT(dtr_host_program_index(host, game), 1);
    DTR_ASSERT_NOT_NULL(host->programs[index].texture);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);

    // Both step on the first host frame, each in its own console
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT((int32_t)dtr_host_main(host)->frame_count, 1);
    DTR_ASSERT_EQ_INT((int32_t)game->frame_count, 1);

    // The slots fill up; the main slot is never offered
    DTR_ASSERT_EQ_INT(dtr_host_add_program(host, TEST_GAME_CART, NULL), 2);
    DTR_ASSERT_EQ_INT(dtr_host_add_program(host, TEST_GAME_CART, NULL), 3);
    DTR_ASSERT_EQ_INT(dtr_host_add_program(host, TEST_GAME_CART, NULL), -1);
    dtr_host_remove_program(host, 2);
    dtr_host_remove_program(host, 3);
    DTR_ASSERT_NULL(dtr_host_program(host, 2));

    // The main program cannot be removed; a removed slot is reused
    dtr_host_remove_program(host, DTR_HOST_MAIN);
    DTR_ASSERT_NOT_NULL(dtr_host_main(host));
    dtr_host_remove_program(host, index);
    DTR_ASSERT_NULL(dtr_host_program(host, index));
    DTR_ASSERT_NULL(host->programs[index].texture);
    DTR_ASSERT_EQ_INT(dtr_host_add_program(host, TEST_GAME_CART, NULL), 1);
    DTR_ASSERT_NULL(dtr_host_program(host, DTR_HOST_MAX_PROGRAMS));
    DTR_ASSERT_EQ_INT(dtr_host_program_index(host, NULL), -1);

    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_host_view_draws_and_maps_mouse(void)
{
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;
    int32_t        index;
    SDL_FRect      rect;

    host   = prv_host_with_game(&index);
    editor = dtr_host_main(host);
    game   = dtr_host_program(host, index);

    // Without a panel the game is not shown and the editor gets the mouse
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 50.0f, 40.0f);
    DTR_ASSERT_NEAR(editor->mouse->x, 50.0f, 0.5f);

    rect = dtr_host_set_view(host, index, (SDL_FRect){20.0f, 20.0f, 200.0f, 120.0f}, 0);
    DTR_ASSERT(rect.w > 0.0f && rect.h > 0.0f);
    DTR_ASSERT(rect.x >= 20.0f && rect.x + rect.w <= 220.0f + 0.01f);
    DTR_ASSERT_NEAR(rect.w / rect.h, 160.0f / 90.0f, 0.01f);
    DTR_ASSERT(dtr_host_set_view(host, DTR_HOST_MAIN, rect, 0).w == 0.0f);

    // Presenting with the view exercises the second texture
    DTR_ASSERT(dtr_host_iterate(host));

    // Pointer over the game: in the game's pixels, and only the game sees it
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, rect.x + rect.w * 0.5f, rect.y + rect.h * 0.25f);
    DTR_ASSERT_NEAR(game->mouse->x, 80.0f, 1.0f);
    DTR_ASSERT_NEAR(game->mouse->y, 22.5f, 1.0f);
    DTR_ASSERT_NEAR(editor->mouse->x, 50.0f, 0.5f);

    // Clicking in the game gives it focus, and the button stays with it while held
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_DOWN, rect.x + 1.0f, rect.y + 1.0f);
    DTR_ASSERT_EQ_INT(host->focus, index);
    DTR_ASSERT(game->mouse->btn_current[0]);
    DTR_ASSERT(!editor->mouse->btn_current[0]);
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 2.0f, 2.0f);
    DTR_ASSERT(game->mouse->x < 0.0f);
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_UP, 2.0f, 2.0f);
    DTR_ASSERT(!game->mouse->btn_current[0]);
    DTR_ASSERT_EQ_INT(host->mouse_capture, -1);

    // Clicking anywhere else gives focus back to the editor
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_DOWN, 2.0f, 2.0f);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    DTR_ASSERT(editor->mouse->btn_current[0]);
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_UP, 2.0f, 2.0f);

    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_host_routes_keys_touch_and_text(void)
{
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;
    int32_t        index;
    SDL_FRect      rect;
    SDL_Event      event;
    float          win_x;
    float          win_y;

    host   = prv_host_with_game(&index);
    editor = dtr_host_main(host);
    game   = dtr_host_program(host, index);
    rect   = dtr_host_set_view(host, index, (SDL_FRect){20.0f, 20.0f, 200.0f, 120.0f}, 0);

    // Keys go to the focused program; releases go to every program
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_A);
    DTR_ASSERT(editor->keys->current[DTR_KEY_A]);
    DTR_ASSERT(!game->keys->current[DTR_KEY_A]);
    dtr_host_set_focus(host, index);
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_A);
    DTR_ASSERT(!editor->keys->current[DTR_KEY_A]);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_B);
    DTR_ASSERT(game->keys->current[DTR_KEY_B]);
    DTR_ASSERT(!editor->keys->current[DTR_KEY_B]);

    // A key held before focus moved does not repeat into the newly focused program
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_B);
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_C);
    dtr_host_set_focus(host, index);
    SDL_zero(event);
    event.type         = SDL_EVENT_KEY_DOWN;
    event.key.scancode = SDL_SCANCODE_C;
    event.key.repeat   = true;
    dtr_host_event(host, &event);
    DTR_ASSERT(!game->keys->current[DTR_KEY_C]);
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_C);
    // ...but a key held in the focused program keeps repeating there
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_C);
    dtr_host_event(host, &event);
    DTR_ASSERT(game->keys->current[DTR_KEY_C]);
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_C);

    // Text input: the window has it while the focused program wants it
    dtr_host_text_input(host, editor, true);
    DTR_ASSERT(!SDL_TextInputActive(host->window));
    dtr_host_text_input(host, game, true);
    DTR_ASSERT(SDL_TextInputActive(host->window));
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    DTR_ASSERT(SDL_TextInputActive(host->window));
    dtr_host_text_input(host, editor, false);
    DTR_ASSERT(!SDL_TextInputActive(host->window));
    dtr_host_text_input(host, NULL, true);

    // A touch point stays with the program it went down in
    DTR_ASSERT(SDL_RenderCoordinatesToWindow(
        host->renderer, rect.x + rect.w * 0.5f, rect.y + rect.h * 0.5f, &win_x, &win_y));
    SDL_zero(event);
    event.type             = SDL_EVENT_FINGER_DOWN;
    event.tfinger.windowID = SDL_GetWindowID(host->window);
    event.tfinger.fingerID = 7;
    // Touch positions arrive as fractions of the window
    event.tfinger.x = win_x / (float)host->win_width;
    event.tfinger.y = win_y / (float)host->win_height;
    dtr_host_event(host, &event);
    DTR_ASSERT_EQ_INT(dtr_touch_count(game->touch), 1);
    DTR_ASSERT_EQ_INT(dtr_touch_count(editor->touch), 0);
    DTR_ASSERT_NEAR(game->touch->fingers[0].x, 80.0f, 1.0f);
    event.type      = SDL_EVENT_FINGER_MOTION;
    event.tfinger.x = 0.01f;
    dtr_host_event(host, &event);
    DTR_ASSERT_EQ_INT(dtr_touch_count(editor->touch), 0);
    event.type = SDL_EVENT_FINGER_UP;
    dtr_host_event(host, &event);
    DTR_ASSERT_EQ_INT(host->finger_count, 0);

    // Window focus reaches every program
    SDL_zero(event);
    event.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    dtr_host_event(host, &event);

    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_host_game_window_calls_and_lifecycle(void)
{
    dtr_host_t    *host;
    dtr_console_t *game;
    int32_t        index;

    host = prv_host_with_game(&index);
    game = dtr_host_program(host, index);

    // Only the main program controls the window
    DTR_ASSERT(!dtr_host_set_fullscreen(host, game, true));
    DTR_ASSERT(!host->fullscreen);
    DTR_ASSERT(!dtr_host_set_window_size(host, game, 640, 360));

    // sys.restart() in the focused game restarts only the game, which keeps focus
    DTR_ASSERT(dtr_host_iterate(host));
    dtr_host_set_focus(host, index);
    game->restart = true;
    // Not due again yet, whatever the time the first frame took
    host->programs[DTR_HOST_MAIN].next_due_ns = UINT64_MAX / 2;
    DTR_ASSERT(dtr_host_iterate(host));
    game = dtr_host_program(host, index);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT_EQ_INT((int32_t)game->frame_count, 0);
    DTR_ASSERT_EQ_INT((int32_t)dtr_host_main(host)->frame_count, 1);
    DTR_ASSERT_EQ_INT(host->focus, index);

    // sys.quit() in the game stops it; the editor keeps running
    dtr_host_set_focus(host, index);
    game->running = false;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_NULL(dtr_host_program(host, index));
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);

    dtr_host_destroy(host);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Gamepads handed to a new program are not added twice
// ------------------------------------------------------------------

static void test_host_gamepad_added_once(void)
{
    dtr_gamepad_state_t *pads;

    pads = dtr_gamepad_create();
    DTR_ASSERT_NOT_NULL(pads);
    pads->pads[0].connected = true;
    pads->pads[0].joy_id    = 42;
    pads->count             = 1;
    dtr_gamepad_on_added(pads, 42);
    DTR_ASSERT_EQ_INT(pads->count, 1);
    DTR_ASSERT(!pads->pads[1].connected);
    pads->pads[0].connected = false;
    dtr_gamepad_destroy(pads);
    DTR_PASS();
}

static void test_host_new_program_takes_gamepads(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *editor;

    prv_write_game_cart();
    host = dtr_host_create("__nonexistent_cart__.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);

    // A button and stick held in the editor when the game starts are let go there
    editor->gamepads->pads[0].btn_current[DTR_PAD_A] = true;
    editor->gamepads->pads[0].axes[DTR_PAD_AXIS_LX]  = 0.8f;
    DTR_ASSERT_EQ_INT(dtr_host_add_program(host, TEST_GAME_CART, &options), 1);
    DTR_ASSERT(!editor->gamepads->pads[0].btn_current[DTR_PAD_A]);
    DTR_ASSERT_NEAR(editor->gamepads->pads[0].axes[DTR_PAD_AXIS_LX], 0.0f, 0.0001f);

    dtr_host_destroy(host);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

int main(void)
{
    DTR_TEST_BEGIN("host");

    DTR_RUN_TEST(test_host_layout_fit);
    DTR_RUN_TEST(test_host_layout_shrinks_below_1x);
    DTR_RUN_TEST(test_host_layout_fixed_crops);
    DTR_RUN_TEST(test_host_frame_due);
    DTR_RUN_TEST(test_host_gamepad_added_once);

    if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) {
        fprintf(stderr, "  SKIP SDL_Init failed (no dummy drivers?): %s\n", SDL_GetError());
        DTR_TEST_END();
    }

    DTR_RUN_TEST(test_host_adds_and_removes_programs);
    DTR_RUN_TEST(test_host_view_draws_and_maps_mouse);
    DTR_RUN_TEST(test_host_routes_keys_touch_and_text);
    DTR_RUN_TEST(test_host_game_window_calls_and_lifecycle);
    DTR_RUN_TEST(test_host_new_program_takes_gamepads);

    SDL_RemovePath(TEST_GAME_CART);
    SDL_Quit();
    DTR_TEST_END();
}
