/**
 * \file            test_cart_import.c
 * \brief           Unit tests for sprite sheet image loading (PNG / BMP)
 */

#include "cart_import.h"
#include "test_harness.h"

#include <stdio.h>
#include <string.h>

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

/** Write a string to a temporary file.  Returns true on success. */
static bool prv_write_file(const char *path, const char *data)
{
    FILE *f;

    f = fopen(path, "wb");
    if (f == NULL) {
        return false;
    }
    fwrite(data, 1, strlen(data), f);
    fclose(f);
    return true;
}

// ------------------------------------------------------------------
// PNG importer (missing file)
// ------------------------------------------------------------------

static void test_png_missing_file(void)
{
    int32_t  w = -1;
    int32_t  h = -1;
    uint8_t *pixels;

    pixels = dtr_import_png("nonexistent_file.png", &w, &h);
    DTR_ASSERT(pixels == NULL);
    DTR_ASSERT_EQ_INT(w, 0);
    DTR_ASSERT_EQ_INT(h, 0);

    DTR_PASS();
}

// ------------------------------------------------------------------
// PNG importer (corrupt file → graceful failure)
// ------------------------------------------------------------------

static void test_png_corrupt_file(void)
{
    int32_t     w = -1;
    int32_t     h = -1;
    uint8_t    *pixels;
    const char *path = "_test_corrupt.png";

    DTR_ASSERT(prv_write_file(path, "this is not a PNG file"));
    pixels = dtr_import_png(path, &w, &h);
    remove(path);

    DTR_ASSERT(pixels == NULL);
    DTR_ASSERT_EQ_INT(w, 0);
    DTR_ASSERT_EQ_INT(h, 0);

    DTR_PASS();
}

// ------------------------------------------------------------------
// Image importer round trip (PNG and BMP via SDL)
// ------------------------------------------------------------------

static void prv_check_image_round_trip(bool png)
{
    const char  *path = png ? "_test_round_trip.png" : "_test_round_trip.bmp";
    SDL_Surface *src;
    uint8_t     *pixels;
    uint8_t     *expect;
    int32_t      w = 0;
    int32_t      h = 0;

    src = SDL_CreateSurface(3, 2, SDL_PIXELFORMAT_RGBA32);
    DTR_ASSERT(src != NULL);
    expect = (uint8_t *)src->pixels;
    for (int32_t y = 0; y < 2; ++y) {
        for (int32_t x = 0; x < 3; ++x) {
            uint8_t *px = expect + ((size_t)y * (size_t)src->pitch) + ((size_t)x * 4);

            px[0] = (uint8_t)(40 * x);
            px[1] = (uint8_t)(100 * y);
            px[2] = (uint8_t)(17 + x + y);
            px[3] = 255;
        }
    }
    DTR_ASSERT(png ? SDL_SavePNG(src, path) : SDL_SaveBMP(src, path));

    pixels = dtr_import_png(path, &w, &h);
    remove(path);

    DTR_ASSERT(pixels != NULL);
    DTR_ASSERT_EQ_INT(w, 3);
    DTR_ASSERT_EQ_INT(h, 2);
    for (int32_t y = 0; y < 2; ++y) {
        DTR_ASSERT(memcmp(pixels + ((size_t)y * 3 * 4),
                          expect + ((size_t)y * (size_t)src->pitch),
                          3 * 4) == 0);
    }

    DTR_FREE(pixels);
    SDL_DestroySurface(src);
}

static void test_png_round_trip(void)
{
    prv_check_image_round_trip(true);
    DTR_PASS();
}

static void test_bmp_round_trip(void)
{
    prv_check_image_round_trip(false);
    DTR_PASS();
}
// ------------------------------------------------------------------

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    DTR_TEST_BEGIN("test_cart_import");

    // PNG
    DTR_RUN_TEST(test_png_missing_file);
    DTR_RUN_TEST(test_png_corrupt_file);
    DTR_RUN_TEST(test_png_round_trip);
    DTR_RUN_TEST(test_bmp_round_trip);

    DTR_TEST_END();
}
