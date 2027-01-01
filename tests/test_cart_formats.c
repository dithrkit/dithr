// test_cart_formats.c — every cart format still loads as it did
//
// tests/carts/format-<n> is a project in the forms of cart format n, with every
// field and kind of file it has, and summary.txt beside it says what the
// engine loaded from it when it was added. They are never edited: a version
// of dithr that reads one differently, or not at all, fails here, and breaks
// the promise that a cart made with an older version runs in every later one
// (docs/cart-format.md).

#include "cart.h"
#include "cart_summary.h"
#include "console.h"
#include "test_harness.h"
#include "test_save_dir.h"

#include <SDL3/SDL.h>
#include <string.h>

// Load the fixed project \p dir and compare what was loaded with its summary
static void prv_loads_as_it_did(const char *dir)
{
    char           cart[1024];
    char          *kept;
    const char    *now;
    dtr_console_t *con;

    (void)SDL_snprintf(cart, sizeof(cart), "%s/%s/cart.json", DTR_CARTS_DIR, dir);
    con = dtr_console_create(cart);
    DTR_ASSERT(con != NULL);
    // Each of them has two maps and a font, which a summary made without them would miss
    DTR_ASSERT_EQ_INT(con->cart->map_count, 2);
    DTR_ASSERT(con->cart->maps[0] != NULL && con->cart->maps[1] != NULL);
    DTR_ASSERT_EQ_INT(con->graphics->font_count, 1);
    DTR_ASSERT(con->graphics->sheet.width > 0);

    now = prv_cart_summary(con);
    (void)SDL_snprintf(cart, sizeof(cart), "%s/%s/summary.txt", DTR_CARTS_DIR, dir);
    kept = prv_summary_file(cart);
    if (kept == NULL || strcmp(kept, now) != 0) {
        fprintf(stderr, "  %s loads as:\n%s", dir, now);
    }
    DTR_ASSERT(kept != NULL);
    DTR_ASSERT_EQ_STR(now, kept);
    SDL_free(kept);
    dtr_console_destroy(con);
}

static void test_format_1(void)
{
    prv_loads_as_it_did("format-1");
    DTR_PASS();
}

static void test_format_2(void)
{
    prv_loads_as_it_did("format-2");
    DTR_PASS();
}

static void test_format_3(void)
{
    prv_loads_as_it_did("format-3");
    DTR_PASS();
}

static void test_format_4(void)
{
    prv_loads_as_it_did("format-4");
    DTR_PASS();
}

static void test_format_5(void)
{
    prv_loads_as_it_did("format-5");
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("cart formats");
    dtr_test_use_save_dir();
    if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) {
        fprintf(stderr, "  SKIP SDL_Init failed (no dummy drivers?): %s\n", SDL_GetError());
        DTR_TEST_END();
    }

    DTR_RUN_TEST(test_format_1);
    DTR_RUN_TEST(test_format_2);
    DTR_RUN_TEST(test_format_3);
    DTR_RUN_TEST(test_format_4);
    DTR_RUN_TEST(test_format_5);

    SDL_Quit();
    DTR_TEST_END();
}
