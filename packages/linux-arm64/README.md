# @dithrkit/linux-arm64

Linux ARM64 (`aarch64`) runtime binary for [dithr](https://github.com/dithrkit/dithr), a pixel-art game engine for TypeScript.

This package ships the prebuilt `dithr` player and `dithr-dev` dev runtime (used by `dithrkit dev`) for Linux on 64-bit ARM CPUs (e.g. Raspberry Pi 4/5 running 64-bit Linux, AWS Graviton, Ampere). It is built on Ubuntu 24.04, so it needs glibc 2.39 or newer, and it does not install on musl-based distributions such as Alpine. It is not meant to be installed directly.

## Usage

Install the SDK, which will pull in the correct platform binary as an optional dependency:

```sh
npm install @dithrkit/sdk
```

Or scaffold a new project:

```sh
npm create @dithrkit my-game
```

The SDK resolves the binary at runtime via [`@dithrkit/sdk/lib/binary.js`](../sdk/lib/binary.js).

## License

MIT — see [LICENSE](../../LICENSE).
