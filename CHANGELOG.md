# Changelog

## Unreleased

### Added

- Configurable native `display.fullscreen` with `sys.scale()` window resizing.
- `DithrWeb` helpers and a responsive default web shell with user-controlled
  fullscreen, integer nearest-neighbor scaling, and Dithr attribution.
- Custom web shell exports through `cart.json` or `--web-shell`.
- Opt-in editable web shells through `--init-shell`, with `--force` protection.

### Changed

- Removed JavaScript custom PostFX callbacks. Post-processing uses native
  built-ins, including tint and invert, to keep frame costs predictable.
- Cart scale and CLI scale now use the same 1–10 range, and CLI display
  overrides are applied before cart initialization and survive restarts.
- Browser builds never enter fullscreen automatically.
- WASM development builds stage only runtime cart files, excluding
  dependencies, source trees, and generated development output.
- npm release reruns skip package versions that are already published.
- Dist-tag verification waits up to 15 minutes for npm registry propagation.
- Published-package verification checks synchronized dist tags before running
  consumer tests.

## 0.5.8

### Added

- Named custom software post-processing effects through `postfx.define()`.
- Custom effects are discoverable through `postfx.available()` and work with
  `postfx.use()`, `postfx.stack()`, and string-based `postfx.push()`.
- A `tint` post-processing effect.
- `mus.current()` for querying the active music track.
- A dedicated particles demo covering bursts, fountains, interpolation,
  input handling, and all particle render kinds.
- Browser tests for touch input, high-DPI viewports, and custom postfx behavior.
- API parity tests that verify C registrations, TypeScript declarations,
  documentation, and JavaScript examples stay synchronized.

### Changed

- Touch coordinates are normalized correctly after SDL converts pointer events
  into render coordinates, including high-DPI browser viewports.
- Custom effect callbacks avoid recreating parameter arrays for every pixel.
- Custom effect parameter arrays are immutable during each pass.
- Custom effect names are restricted to portable identifiers and reject
  prototype-collision names.
- `postfx.useShader()` explicitly documents and returns `false` because the
  renderer remains software-based across native and WASM targets.
- npm publication and package-visibility checks retry transient registry
  propagation failures.
- Release verification runs published consumer flows on Windows, macOS, and
  Linux, including native and WASM exports.
- Example API documentation now includes particles, UI groups, tween
  sequences, noise, wrapped text, batching, nine-slice drawing, and file
  deletion.

### Performance

- Custom JavaScript effects execute once per framebuffer pixel. Use them
  sparingly and prefer built-in native effects for performance-sensitive carts.
- The optional `perf_postfx` micro-benchmark tracks a full 320×180 custom-effect
  frame for regression comparison.

### Security

- Updated all example lockfiles to `cross-spawn` 7.1.2.
- Added high-severity npm audits to example CI validation.
