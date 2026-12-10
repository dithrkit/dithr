/**
 * \file            simd.h
 * \brief           Portable SIMD abstraction — SSE2 / NEON / wasm-simd128
 *
 * Provides a thin wrapper over 128-bit SIMD intrinsics that compile
 * to native instructions on x86 (SSE2), ARM (NEON), and WebAssembly
 * (wasm-simd128).  When no SIMD ISA is available the code falls back
 * to plain scalar C via DTR_HAS_SIMD == 0.
 *
 * It holds only what the engine uses: 16 bytes at a time, loaded, compared,
 * selected, reversed and stored (the row copies of graphics.c). Every
 * function must give the same bytes on all three backends, and its caller
 * must give the same result without it.
 */

#ifndef DTR_SIMD_H
#define DTR_SIMD_H

#include <stdint.h>

// ------------------------------------------------------------------
// Detect SIMD support
// ------------------------------------------------------------------

#if defined(DTR_NO_SIMD)
// Scalar fallbacks only (CMake -DDTR_ENABLE_SIMD=OFF)
#elif defined(__wasm_simd128__)
#define DTR_SIMD_WASM 1
#elif defined(__SSE2__) || defined(_M_X64) || (defined(_M_IX86_FP) && _M_IX86_FP >= 2)
#define DTR_SIMD_SSE2 1
#elif defined(__ARM_NEON) || defined(__ARM_NEON__)
#define DTR_SIMD_NEON 1
#endif

#if defined(DTR_SIMD_WASM) || defined(DTR_SIMD_SSE2) || defined(DTR_SIMD_NEON)
#define DTR_HAS_SIMD 1
#else
#define DTR_HAS_SIMD 0
#endif

#if !DTR_HAS_SIMD
// No SIMD — header is still includable but nothing is defined
#else // DTR_HAS_SIMD

// ------------------------------------------------------------------
// Include platform headers
// ------------------------------------------------------------------

#if defined(DTR_SIMD_WASM)
#include <wasm_simd128.h>
typedef v128_t dtr_v16u8;
#elif defined(DTR_SIMD_SSE2)
#include <emmintrin.h>
typedef __m128i dtr_v16u8;
#elif defined(DTR_SIMD_NEON)
#include <arm_neon.h>
typedef uint8x16_t dtr_v16u8;
#endif

// ------------------------------------------------------------------
// 16×uint8 operations
// ------------------------------------------------------------------

/** All sixteen bytes zero */
static inline dtr_v16u8 dtr_v16u8_zero(void)
{
#if defined(DTR_SIMD_WASM)
    return wasm_i8x16_splat(0);
#elif defined(DTR_SIMD_SSE2)
    return _mm_setzero_si128();
#elif defined(DTR_SIMD_NEON)
    return vdupq_n_u8(0);
#endif
}

/** Load 16 bytes from (unaligned) memory */
static inline dtr_v16u8 dtr_v16u8_load(const uint8_t *ptr)
{
#if defined(DTR_SIMD_WASM)
    return wasm_v128_load(ptr);
#elif defined(DTR_SIMD_SSE2)
    return _mm_loadu_si128((const __m128i *)ptr);
#elif defined(DTR_SIMD_NEON)
    return vld1q_u8(ptr);
#endif
}

/** Store 16 bytes to (unaligned) memory */
static inline void dtr_v16u8_store(uint8_t *ptr, dtr_v16u8 v)
{
#if defined(DTR_SIMD_WASM)
    wasm_v128_store(ptr, v);
#elif defined(DTR_SIMD_SSE2)
    _mm_storeu_si128((__m128i *)ptr, v);
#elif defined(DTR_SIMD_NEON)
    vst1q_u8(ptr, v);
#endif
}

/** Per byte: 0xFF where \p a equals \p b, else 0x00 */
static inline dtr_v16u8 dtr_v16u8_eq(dtr_v16u8 a, dtr_v16u8 b)
{
#if defined(DTR_SIMD_WASM)
    return wasm_i8x16_eq(a, b);
#elif defined(DTR_SIMD_SSE2)
    return _mm_cmpeq_epi8(a, b);
#elif defined(DTR_SIMD_NEON)
    return vceqq_u8(a, b);
#endif
}

/** Bitwise select: bits of \p a where \p mask is set, else bits of \p b */
static inline dtr_v16u8 dtr_v16u8_select(dtr_v16u8 mask, dtr_v16u8 a, dtr_v16u8 b)
{
#if defined(DTR_SIMD_WASM)
    return wasm_v128_bitselect(a, b, mask);
#elif defined(DTR_SIMD_SSE2)
    return _mm_or_si128(_mm_and_si128(mask, a), _mm_andnot_si128(mask, b));
#elif defined(DTR_SIMD_NEON)
    return vbslq_u8(mask, a, b);
#endif
}

/** The sixteen bytes of \p v in the opposite order: byte 0 becomes byte 15 */
static inline dtr_v16u8 dtr_v16u8_reverse(dtr_v16u8 v)
{
#if defined(DTR_SIMD_WASM)
    return wasm_i8x16_shuffle(v, v, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0);
#elif defined(DTR_SIMD_SSE2)
    // SSE2 has no byte shuffle: swap the bytes of each 16-bit word, reverse
    // the four words of each half, then swap the halves
    v = _mm_or_si128(_mm_srli_epi16(v, 8), _mm_slli_epi16(v, 8));
    v = _mm_shufflelo_epi16(v, _MM_SHUFFLE(0, 1, 2, 3));
    v = _mm_shufflehi_epi16(v, _MM_SHUFFLE(0, 1, 2, 3));
    return _mm_shuffle_epi32(v, _MM_SHUFFLE(1, 0, 3, 2));
#elif defined(DTR_SIMD_NEON)
    v = vrev64q_u8(v);
    return vextq_u8(v, v, 8);
#endif
}

#endif // DTR_HAS_SIMD
#endif // DTR_SIMD_H
