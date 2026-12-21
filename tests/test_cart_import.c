/**
 * \file            test_cart_import.c
 * \brief           Unit tests for sprite sheet image loading (PNG / BMP)
 */

#include "cart_import.h"
#include "graphics.h"
#include "test_harness.h"

#include <stdio.h>
#include <stdlib.h>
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

static void test_bmp_refused(void)
{
    const char  *path = "_test_refused.png";
    SDL_Surface *src;
    uint8_t     *pixels;
    int32_t      w = 1;
    int32_t      h = 1;

    src = SDL_CreateSurface(3, 2, SDL_PIXELFORMAT_RGBA32);
    DTR_ASSERT(src != NULL);
    DTR_ASSERT(SDL_SaveBMP(src, path));
    SDL_DestroySurface(src);

    pixels = dtr_import_png(path, &w, &h);
    remove(path);

    DTR_ASSERT(pixels == NULL);
    DTR_ASSERT_EQ_INT(w, 0);
    DTR_ASSERT_EQ_INT(h, 0);
    DTR_PASS();
}

static void test_png_header_oversize_refused(void)
{
    // A PNG signature and IHDR declaring 8192x8192 at 8 bits a channel, with nothing after it
    static const uint8_t big[25] = {0x89, 'P',  'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0,
                                    0,    0,    13,  'I', 'H',  'D',  'R',  0,    0,
                                    0x20, 0x00, 0,   0,   0x20, 0x00, 8};
    uint8_t             *pixels;
    int32_t              w = 1;
    int32_t              h = 1;

    pixels = dtr_import_png_mem(big, sizeof(big), &w, &h);
    DTR_ASSERT(pixels == NULL);
    DTR_ASSERT_EQ_INT(w, 0);
    DTR_ASSERT_EQ_INT(h, 0);

    // A small PNG header of 16 bits a channel
    {
        static const uint8_t deep[25] = {0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0,
                                         0,    0,   13,  'I', 'H',  'D',  'R',  0,    0,
                                         0,    8,   0,   0,   0,    8,    16};

        DTR_ASSERT(dtr_import_png_mem(deep, sizeof(deep), &w, &h) == NULL);
    }

    // The same bytes with BMP content in memory
    pixels = dtr_import_png_mem("BM\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0", 24, &w, &h);
    DTR_ASSERT(pixels == NULL);
    DTR_PASS();
}

// ------------------------------------------------------------------
// The memory the largest PNG takes
// ------------------------------------------------------------------

// Four times the 4 MiB of pixels in the largest sheet. The web player's heap
// ends at 512 MiB (MAXIMUM_MEMORY in CMakeLists.txt)
#define MEM_LIMIT ((size_t)16 * 1024 * 1024)
#define MEM_HEAD  16

static size_t prv_mem_now;
static size_t prv_mem_peak;

/** A block with its size kept in front of it, counted */
static void *prv_mem_take(uint8_t *block, size_t size)
{
    if (block == NULL) {
        return NULL;
    }
    memcpy(block, &size, sizeof(size));
    prv_mem_now += size;
    if (prv_mem_now > prv_mem_peak) {
        prv_mem_peak = prv_mem_now;
    }
    return block + MEM_HEAD;
}

/** The start of a counted block, taken off the count; NULL for NULL */
static uint8_t *prv_mem_give(void *mem)
{
    uint8_t *block;
    size_t   size;

    if (mem == NULL) {
        return NULL;
    }
    block = (uint8_t *)mem - MEM_HEAD;
    memcpy(&size, block, sizeof(size));
    prv_mem_now -= size;
    return block;
}

static void *SDLCALL prv_mem_malloc(size_t size)
{
    return prv_mem_take(malloc(size + MEM_HEAD), size);
}

static void *SDLCALL prv_mem_calloc(size_t count, size_t size)
{
    return prv_mem_take(calloc(1, count * size + MEM_HEAD), count * size);
}

static void *SDLCALL prv_mem_realloc(void *mem, size_t size)
{
    size_t   was;
    uint8_t *block;
    uint8_t *grown;

    was   = prv_mem_now;
    block = prv_mem_give(mem);
    grown = realloc(block, size + MEM_HEAD);
    if (grown == NULL) {
        // The old block is still there
        prv_mem_now = was;
        return NULL;
    }
    return prv_mem_take(grown, size);
}

static void SDLCALL prv_mem_free(void *mem)
{
    free(prv_mem_give(mem));
}

/** Bits of a deflate stream, first bit lowest */
typedef struct {
    uint8_t *data;
    size_t   len;
    uint32_t acc;
    int32_t  count;
} bits_t;

static void prv_put_bits(bits_t *out, uint32_t value, int32_t count)
{
    for (int32_t bit = 0; bit < count; ++bit) {
        out->acc |= ((value >> bit) & 1u) << out->count;
        if (++out->count == 8) {
            out->data[out->len++] = (uint8_t)out->acc;
            out->acc              = 0;
            out->count            = 0;
        }
    }
}

/** A Huffman code, which goes in highest bit first */
static void prv_put_code(bits_t *out, uint32_t code, int32_t count)
{
    for (int32_t bit = count - 1; bit >= 0; --bit) {
        prv_put_bits(out, (code >> bit) & 1u, 1);
    }
}

static void prv_put_be32(uint8_t *dst, uint32_t value)
{
    dst[0] = (uint8_t)(value >> 24);
    dst[1] = (uint8_t)(value >> 16);
    dst[2] = (uint8_t)(value >> 8);
    dst[3] = (uint8_t)value;
}

static uint32_t prv_crc32(const uint8_t *data, size_t len)
{
    uint32_t crc = 0xFFFFFFFFu;

    for (size_t idx = 0; idx < len; ++idx) {
        crc ^= data[idx];
        for (int32_t bit = 0; bit < 8; ++bit) {
            crc = (crc >> 1) ^ (0xEDB88320u & (0u - (crc & 1u)));
        }
    }
    return ~crc;
}

/** Close the chunk whose type is at \p type: its length in front, its CRC behind */
static size_t prv_end_chunk(uint8_t *png, size_t type, size_t end)
{
    prv_put_be32(png + type - 4, (uint32_t)(end - type - 4));
    prv_put_be32(png + end, prv_crc32(png + type, end - type));
    return end + 4;
}

/**
 * An RGBA PNG of \p width by \p height pixels, all of them zero, interlaced
 * or not. The pixels are one deflate block of a zero and copies of it, so the
 * file is small. Freed with free().
 */
static uint8_t *prv_blank_png(uint32_t width, uint32_t height, bool interlaced, size_t *out_len)
{
    static const uint8_t  sig[8]   = {0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
    static const uint32_t first[7] = {0, 4, 0, 2, 0, 1, 0};
    static const uint32_t row0[7]  = {0, 0, 4, 0, 2, 0, 1};
    static const uint32_t step[7]  = {8, 8, 4, 4, 2, 2, 1};
    static const uint32_t rows[7]  = {8, 8, 8, 4, 4, 2, 2};
    size_t                raw;
    size_t                left;
    size_t                type;
    size_t                len;
    uint8_t              *png;
    bits_t                out;

    // What the pixels inflate to: a filter byte and the pixels of each row of each pass
    raw = 0;
    if (interlaced) {
        for (int32_t pass = 0; pass < 7; ++pass) {
            size_t wide = (width + step[pass] - 1 - first[pass]) / step[pass];
            size_t high = (height + rows[pass] - 1 - row0[pass]) / rows[pass];

            // A pass with no pixels has no rows
            if (width > first[pass] && height > row0[pass]) {
                raw += high * (1 + wide * 4);
            }
        }
    } else {
        raw = (size_t)height * (1 + (size_t)width * 4);
    }

    // 13 bits for every 258 bytes, and room for the rest
    png = malloc(raw / 128 + 1024);
    if (png == NULL) {
        return NULL;
    }
    memcpy(png, sig, sizeof(sig));
    len = sizeof(sig);

    type = len + 4;
    memcpy(png + type, "IHDR", 4);
    prv_put_be32(png + type + 4, width);
    prv_put_be32(png + type + 8, height);
    png[type + 12] = 8; // bits a channel
    png[type + 13] = 6; // RGBA
    png[type + 14] = 0;
    png[type + 15] = 0;
    png[type + 16] = interlaced ? 1 : 0;
    len            = prv_end_chunk(png, type, type + 17);

    type = len + 4;
    memcpy(png + type, "IDAT", 4);
    png[type + 4] = 0x78;
    png[type + 5] = 0x01;
    out.data      = png;
    out.len       = type + 6;
    out.acc       = 0;
    out.count     = 0;
    prv_put_bits(&out, 1, 1);    // the last block
    prv_put_bits(&out, 1, 2);    // fixed codes
    prv_put_code(&out, 0x30, 8); // a zero
    left = raw - 1;
    while (left >= 258) {
        prv_put_code(&out, 0xC5, 8); // 258 bytes
        prv_put_code(&out, 0, 5);    // from one byte back
        left -= 258;
    }
    while (left > 0) {
        prv_put_code(&out, 0x30, 8);
        --left;
    }
    prv_put_code(&out, 0, 7); // the end of the block
    if (out.count != 0) {
        prv_put_bits(&out, 0, 8 - out.count);
    }
    // Adler-32 of zeros: the first sum stays 1, the second counts the bytes
    prv_put_be32(png + out.len, ((uint32_t)(raw % 65521) << 16) | 1u);
    len = prv_end_chunk(png, type, out.len + 4);

    type = len + 4;
    memcpy(png + type, "IEND", 4);
    len = prv_end_chunk(png, type, type + 4);

    *out_len = len;
    return png;
}

/** The most memory held at once while the largest RGBA PNG is read, or 0 if it failed */
static size_t prv_png_peak(bool interlaced)
{
    size_t   len = 0;
    size_t   before;
    uint8_t *png;
    uint8_t *pixels;
    int32_t  w = 0;
    int32_t  h = 0;
    bool     good;

    // SDL keeps a few blocks from the first picture it reads: take them before counting
    png = prv_blank_png(8, 8, interlaced, &len);
    if (png == NULL) {
        return 0;
    }
    DTR_FREE(dtr_import_png_mem(png, len, &w, &h));
    free(png);

    png = prv_blank_png(DTR_SHEET_MAX_DIM, DTR_SHEET_MAX_DIM, interlaced, &len);
    if (png == NULL) {
        return 0;
    }
    before       = prv_mem_now;
    prv_mem_peak = prv_mem_now;
    pixels       = dtr_import_png_mem(png, len, &w, &h);
    good = pixels != NULL && w == DTR_SHEET_MAX_DIM && h == DTR_SHEET_MAX_DIM && pixels[0] == 0 &&
           pixels[(size_t)DTR_SHEET_MAX_DIM * DTR_SHEET_MAX_DIM * 4 - 1] == 0;
    DTR_FREE(pixels);
    free(png);
    // Nothing of the decoder stays behind
    if (prv_mem_now != before) {
        return 0;
    }
    return good ? prv_mem_peak - before : 0;
}

/*
 * The largest sheet the importer takes, 1024 by 1024, needs twice its 4 MiB of
 * pixels while it is read, and three and a half times when interlaced: the
 * decoder reads each pass into a picture of its own before it copies it in.
 * An update of SDL that decodes another way must not take much more.
 */
static void test_png_largest_fits_web_heap(void)
{
    size_t plain;
    size_t interlaced;

    plain      = prv_png_peak(false);
    interlaced = prv_png_peak(true);
    DTR_ASSERT(plain > 0);
    DTR_ASSERT(interlaced > 0);
    DTR_ASSERT(plain <= MEM_LIMIT);
    DTR_ASSERT(interlaced <= MEM_LIMIT);
    // The count works: the pixels handed back are 4 MiB of it
    DTR_ASSERT(plain >= (size_t)4 * 1024 * 1024);
    DTR_PASS();
}

/** Whether a whole PNG of this size is read, with the size it has */
static bool prv_png_taken(uint32_t width, uint32_t height, bool interlaced)
{
    size_t   len = 0;
    uint8_t *png;
    uint8_t *pixels;
    int32_t  w = 1;
    int32_t  h = 1;
    bool     taken;

    png = prv_blank_png(width, height, interlaced, &len);
    if (png == NULL) {
        return false;
    }
    pixels = dtr_import_png_mem(png, len, &w, &h);
    taken  = pixels != NULL && w == (int32_t)width && h == (int32_t)height;
    // A refusal leaves no size behind
    if (pixels == NULL && (w != 0 || h != 0)) {
        taken = true;
    }
    DTR_FREE(pixels);
    free(png);
    return taken;
}

/** A PNG is read up to the largest sheet's size, and refused one pixel over, either way */
static void test_png_over_sheet_limit_refused(void)
{
    DTR_ASSERT(prv_png_taken(DTR_SHEET_MAX_DIM, 1, false));
    DTR_ASSERT(prv_png_taken(1, DTR_SHEET_MAX_DIM, false));
    DTR_ASSERT(prv_png_taken(DTR_SHEET_MAX_DIM, 3, true));
    DTR_ASSERT(!prv_png_taken(DTR_SHEET_MAX_DIM + 1, 1, false));
    DTR_ASSERT(!prv_png_taken(1, DTR_SHEET_MAX_DIM + 1, false));
    DTR_ASSERT(!prv_png_taken(DTR_SHEET_MAX_DIM + 1, DTR_SHEET_MAX_DIM + 1, false));
    DTR_ASSERT(!prv_png_taken(DTR_SHEET_MAX_DIM + 1, 3, true));
    DTR_PASS();
}

// ------------------------------------------------------------------

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    // Before SDL allocates anything, so that every block is counted
    prv_mem_now  = 0;
    prv_mem_peak = 0;
    if (!SDL_SetMemoryFunctions(prv_mem_malloc, prv_mem_calloc, prv_mem_realloc, prv_mem_free)) {
        fprintf(stderr, "SDL_SetMemoryFunctions: %s\n", SDL_GetError());
        return 1;
    }

    DTR_TEST_BEGIN("test_cart_import");

    // PNG
    DTR_RUN_TEST(test_png_missing_file);
    DTR_RUN_TEST(test_png_corrupt_file);
    DTR_RUN_TEST(test_png_round_trip);
    DTR_RUN_TEST(test_bmp_refused);
    DTR_RUN_TEST(test_png_header_oversize_refused);
    DTR_RUN_TEST(test_png_largest_fits_web_heap);
    DTR_RUN_TEST(test_png_over_sheet_limit_refused);

    DTR_TEST_END();
}
