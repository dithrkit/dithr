# Changelog

## Unreleased

### Added

- Named custom software post-processing effects through `postfx.define()`.
- Custom effects are discoverable through `postfx.available()` and work with
  `postfx.use()`, `postfx.stack()`, and string-based `postfx.push()`.
- Browser tests for touch input, high-DPI viewports, and custom postfx behavior.

### Changed

- Custom effect callbacks avoid recreating parameter arrays for every pixel.
- Custom effect names are restricted to portable identifiers and reject
  prototype-collision names.
- `postfx.useShader()` explicitly documents and returns `false` because the
  renderer remains software-based across native and WASM targets.

### Performance

- Custom JavaScript effects execute once per framebuffer pixel. Use them
  sparingly and prefer built-in native effects for performance-sensitive carts.
- The optional `perf_postfx` micro-benchmark tracks a full 320×180 custom-effect
  frame for regression comparison.
