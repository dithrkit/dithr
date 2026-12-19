/**
 * \file            inflate.h
 * \brief           Decompressing deflate data (RFC 1951), for cart files
 *
 * The whole input and the size of the output are known, so there is no state
 * to keep between calls and no memory to allocate. The input is not trusted:
 * nothing is read past its end or written past the output's.
 */

#ifndef DTR_INFLATE_H
#define DTR_INFLATE_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           Decompress raw deflate data, with no zlib or gzip header
 * \param[in]       src: The compressed data
 * \param[in]       src_len: Its length; the data must end there
 * \param[out]      dst: Receives the output; what it holds after a failure is
 *                  not to be used
 * \param[in]       dst_len: Length of the output, which must be exactly this
 * \return          false if the data is damaged, or of another length
 */
bool dtr_inflate(const uint8_t *src, size_t src_len, uint8_t *dst, size_t dst_len);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_INFLATE_H
