# Contributing to dithr

Thank you for your interest in contributing! This guide covers the workflow and
conventions used in the project.

## Getting Started

1. **Fork and clone** the repository.
2. Install the [prerequisites](docs/building.md) — CMake >= 3.22.1, a C11
   compiler (MSVC, GCC, or Clang), and Git.
3. Configure and build:
    ```bash
    cmake --preset debug
    cmake --build build/debug --config Debug
    ```
4. Run the tests:
    ```bash
    cd build/debug
    ctest --output-on-failure -C Debug
    ```

See [docs/testing.md](docs/testing.md) for details on writing tests, running
sanitizers, and collecting code coverage.

## Code Style

Follow the rules in [docs/code-style.md](docs/code-style.md). The key points:

- C11 with `stdint.h` types (`int32_t`, `uint8_t`, …)
- 4-space indentation, 100-character line limit
- `dtr_` prefix for public functions, `prv_` prefix for file-static helpers
- `//` for single-line comments; `/* */` with a leading `*` on each line for
  multi-line comments; `/** */` only for Doxygen documentation
- Declare variables at the start of each block

## Adding a New API Namespace

The engine exposes JS namespaces (e.g. `gfx`, `sfx`, `col`). To add one:

1. Create `src/api/my_api.c` following the pattern in existing files:
    - Include `"api_common.h"`
    - Write `static JSValue` wrapper functions
    - Define a `JSCFunctionListEntry` array
    - Implement `dtr_my_api_register(JSContext *ctx, JSValue global)`
2. Add the declaration to `src/api/api_common.h`:
    ```c
    void dtr_my_api_register(JSContext *ctx, JSValue global);
    ```
3. Call it from `src/api/api_register.c`:
    ```c
    dtr_my_api_register(ctx, global);
    ```
4. Add the source file to the `dithr_core` source list in `src/CMakeLists.txt`.
5. Add TypeScript declarations to `packages/sdk/types/dithr.d.ts`, with a
   description over each function, then run
   `node packages/sdk/scripts/build-api-list.js` so that the editor completes and
   explains them.
6. Add the namespace and its interface to `namespaceTypes` in
   `packages/sdk/test/api-parity.test.js`, so every function stays declared
   and documented.
7. Document the namespace in `docs/api-reference.md`.
8. Add tests (`tests/test_api_bridge*.c` or a module test) and a
   `CHANGELOG.md` entry under `## Unreleased`.

The same applies to a new function in an existing namespace, minus steps 1 to 4.

## Testing

- Test files live in `tests/` and are named `test_<module>.c`.
- Each test uses the lightweight harness in `tests/test_harness.h`.
- Build and run all tests:
    ```bash
    cmake --build build/debug --config Debug
    ctest --test-dir build/debug --output-on-failure -C Debug
    ```
- Run a single suite: `ctest --test-dir build/debug -R test_graphics`
- The JS and tooling tests are separate: `npm test --prefix packages/sdk` and
  `node --test tools/*.test.js`. See [docs/testing.md](docs/testing.md).
- On Linux/macOS you can use the `asan` preset for AddressSanitizer + UBSan.

## Pull Request Guidelines

- Keep changes focused — one feature or fix per PR.
- Make sure all tests pass before submitting.
- Follow the existing code style (see above).
- Update documentation if you add or change API surface.

## Releasing

Release tags run the full cross-platform build, GitHub asset publication, npm
publication, and post-publish consumer verification. For a patch release:

1. Rename `## Unreleased` in `CHANGELOG.md` to `## X.Y.Z` and merge it. Release
   notes come from this section (RC tags use it too); the release fails early
   if it is missing. Preview with `node tools/changelog-notes.js vX.Y.Z`.
2. Release `vX.Y.Z-rc.1` and confirm all seven npm packages appear on `next`.
3. Confirm the RC GitHub assets and `SHA256SUMS` pass the verification job.
4. Run the RC through the consumer flow: create a project, then run and export it.
5. Release `vX.Y.Z`; the release job verifies `latest` for all packages before
   post-publish checks run. A prior RC may remain on `next`.
6. Confirm GitHub assets and Pages.

If a published release is faulty:

1. Do not overwrite or reuse its tag/version.
2. Deprecate the affected npm version with a corrective message:
   `npm deprecate @dithrkit/<package>@X.Y.Z "Broken release; use X.Y.Z+1."`
3. Mark the GitHub release as superseded and document the known issue.
4. Fix forward, release a new RC, and publish the next patch version.

## Running Examples

Example carts are TypeScript, so bundle one before running it:

```bash
cd examples/hello_world && npm ci --ignore-scripts && npm run build && cd ../..
./build/debug/dithr examples/hello_world/cart.json
```

With a multi-config generator such as Visual Studio, the binary is at
`build\debug\Debug\dithr.exe`.

## Formatting

The project uses `clang-format` (version 22). Format all source files before
committing:

```bash
find src/ tests/ -name '*.c' -o -name '*.h' | xargs clang-format -i
```

CI enforces formatting — PRs with style violations will fail the format check.

## Code Coverage

On Linux/macOS, use the `coverage` preset to generate a coverage report.
`npm ci` installs what the editor's suites are built with; without it they are
left out and the figure is lower than CI's:

```bash
npm ci --ignore-scripts --prefix packages/editor
cmake --preset coverage
cmake --build build/coverage
ctest --test-dir build/coverage --output-on-failure
lcov --capture --directory build/coverage --include "$PWD/src/*" \
     --output-file build/coverage.info --ignore-errors mismatch
genhtml build/coverage.info --output-directory build/coverage-report
```

Open `build/coverage-report/index.html` in a browser to view the results.

CI enforces an **85 % line-coverage minimum**. If overall coverage drops below
this threshold the coverage job will fail.

## WASM Builds

Requires [Emscripten](https://emscripten.org/) (>= 3.x):

```bash
cmake --preset wasm -DDTR_WASM_CART_DIR=examples/hello_world
cmake --build build/wasm
```

Serve the output locally:

```bash
node tools/serve-wasm.js
```
