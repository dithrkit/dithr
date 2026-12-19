/**
 * \file            test_harness.h
 * \brief           Minimal test macros — always active (never compiled out)
 */

#ifndef DTR_TEST_HARNESS_H
#define DTR_TEST_HARNESS_H

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef _WIN32
#include <windows.h>
#endif

/** Always-on assertion: prints file/line and aborts on failure. */
#define DTR_ASSERT(expr)                                                                           \
    do {                                                                                           \
        if (!(expr)) {                                                                             \
            fprintf(stderr, "  FAIL %s:%d: %s\n", __FILE__, __LINE__, #expr);                      \
            fflush(stderr);                                                                        \
            abort();                                                                               \
        }                                                                                          \
    } while (0)

/** Assert a pointer is not NULL, printing the expression on failure. */
#define DTR_ASSERT_NOT_NULL(ptr)                                                                   \
    do {                                                                                           \
        if ((ptr) == NULL) {                                                                       \
            fprintf(stderr, "  FAIL %s:%d: %s == NULL\n", __FILE__, __LINE__, #ptr);               \
            fflush(stderr);                                                                        \
            abort();                                                                               \
        }                                                                                          \
    } while (0)

/** Assert a pointer IS NULL, printing the expression on failure. */
#define DTR_ASSERT_NULL(ptr)                                                                       \
    do {                                                                                           \
        if ((ptr) != NULL) {                                                                       \
            fprintf(stderr, "  FAIL %s:%d: %s != NULL\n", __FILE__, __LINE__, #ptr);               \
            fflush(stderr);                                                                        \
            abort();                                                                               \
        }                                                                                          \
    } while (0)

/** Convenience: assert two ints are equal, printing both on failure. */
#define DTR_ASSERT_EQ_INT(a, b)                                                                    \
    do {                                                                                           \
        long long _a = (long long)(a);                                                             \
        long long _b = (long long)(b);                                                             \
        if (_a != _b) {                                                                            \
            fprintf(stderr,                                                                        \
                    "  FAIL %s:%d: %s == %lld, expected %s == %lld\n",                             \
                    __FILE__,                                                                      \
                    __LINE__,                                                                      \
                    #a,                                                                            \
                    _a,                                                                            \
                    #b,                                                                            \
                    _b);                                                                           \
            fflush(stderr);                                                                        \
            abort();                                                                               \
        }                                                                                          \
    } while (0)

/** Convenience: assert two strings are equal, printing both on failure. */
#define DTR_ASSERT_EQ_STR(a, b)                                                                    \
    do {                                                                                           \
        const char *_a = (a);                                                                      \
        const char *_b = (b);                                                                      \
        if (_a == NULL || _b == NULL || strcmp(_a, _b) != 0) {                                     \
            fprintf(stderr,                                                                        \
                    "  FAIL %s:%d: %s == \"%s\", expected %s == \"%s\"\n",                         \
                    __FILE__,                                                                      \
                    __LINE__,                                                                      \
                    #a,                                                                            \
                    _a ? _a : "(null)",                                                            \
                    #b,                                                                            \
                    _b ? _b : "(null)");                                                           \
            fflush(stderr);                                                                        \
            abort();                                                                               \
        }                                                                                          \
    } while (0)

/** Float equality within epsilon. */
#define DTR_ASSERT_NEAR(a, b, eps)                                                                 \
    do {                                                                                           \
        double _a = (double)(a);                                                                   \
        double _b = (double)(b);                                                                   \
        if ((_a - _b) > (eps) || (_b - _a) > (eps)) {                                              \
            fprintf(stderr,                                                                        \
                    "  FAIL %s:%d: %s == %f, expected %s == %f (eps %f)\n",                        \
                    __FILE__,                                                                      \
                    __LINE__,                                                                      \
                    #a,                                                                            \
                    _a,                                                                            \
                    #b,                                                                            \
                    _b,                                                                            \
                    (double)(eps));                                                                \
            fflush(stderr);                                                                        \
            abort();                                                                               \
        }                                                                                          \
    } while (0)

/** Print a passing test name. */
#define DTR_PASS() printf("  PASS %s\n", __func__)

// ------------------------------------------------------------------
// Graphics test helper — create / destroy boilerplate
// ------------------------------------------------------------------

/**
 * Declare a graphics test function that creates a \c dtr_graphics_t*
 * named \c gfx with the given dimensions, runs the test body, then
 * destroys it.  Usage:
 *
 *     DTR_GFX_TEST(my_test, 16, 16)
 *     {
 *         dtr_gfx_cls(gfx, 0);
 *         DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);
 *         DTR_PASS();
 *     }
 */
#define DTR_GFX_TEST(name, w, h)                                                                   \
    static void name##_body(dtr_graphics_t *gfx);                                                  \
    static void name(void)                                                                         \
    {                                                                                              \
        dtr_graphics_t *gfx = dtr_gfx_create((w), (h));                                            \
        DTR_ASSERT_NOT_NULL(gfx);                                                                  \
        name##_body(gfx);                                                                          \
        dtr_gfx_destroy(gfx);                                                                      \
    }                                                                                              \
    static void name##_body(dtr_graphics_t *gfx)

// ------------------------------------------------------------------
// Test runner helpers — optional counter / summary
// ------------------------------------------------------------------

/**
 * A long suite can be built as several programs, each of which runs every
 * DTR_TEST_PARTS-th test, from the DTR_TEST_PART-th on (counted from 1).
 */
#ifndef DTR_TEST_PARTS
#define DTR_TEST_PARTS 1
#define DTR_TEST_PART  1
#endif

/** Declare the test counters (call once at the top of main). */
#define DTR_TEST_BEGIN(suite_name)                                                                 \
    int _dtr_test_count = 0;                                                                       \
    int _dtr_test_seen  = 0;                                                                       \
    dtr_test_suppress_crash_dialog_();                                                             \
    printf("=== %s ===\n", (suite_name))

/** Suppress Windows Error Reporting dialog so abort() terminates immediately. */
static inline void dtr_test_suppress_crash_dialog_(void)
{
#ifdef _WIN32
    SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX | SEM_NOOPENFILEERRORBOX);
    _set_abort_behavior(0, _WRITE_ABORT_MSG | _CALL_REPORTFAULT);
#endif
}

/** Run a single test function and bump the counter, if it is in this part. */
#define DTR_RUN_TEST(fn)                                                                           \
    do {                                                                                           \
        if (_dtr_test_seen++ % DTR_TEST_PARTS == DTR_TEST_PART - 1) {                              \
            ++_dtr_test_count;                                                                     \
            fn();                                                                                  \
        }                                                                                          \
    } while (0)

/** Print a summary line and return 0 (tests abort on failure, so reaching       */
/** this point means everything passed).                                         */
#define DTR_TEST_END()                                                                             \
    do {                                                                                           \
        printf("%d/%d tests passed.\n", _dtr_test_count, _dtr_test_count);                         \
        return 0;                                                                                  \
    } while (0)

#endif // DTR_TEST_HARNESS_H
