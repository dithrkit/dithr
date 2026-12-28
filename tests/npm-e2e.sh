#!/usr/bin/env bash
set -euo pipefail

tarball_dir=${1:?usage: npm-e2e.sh <tarball-directory>}
repo_dir=$(cd "$(dirname "$0")/.." && pwd)
if [ -n "${E2E_WORK_DIR:-}" ]; then
    work_dir=$E2E_WORK_DIR
    mkdir -p "$work_dir"
else
    work_dir=$(mktemp -d)
    trap 'rm -rf "$work_dir"' EXIT
fi

sdk_tarball=$(find "$tarball_dir" -name 'dithrkit-sdk-*.tgz' -print -quit)
create_tarball=$(find "$tarball_dir" -name 'dithrkit-create-*.tgz' -print -quit)
wasm_tarball=$(find "$tarball_dir" -name 'dithrkit-wasm-*.tgz' -print -quit)
runtime_tarball=
runtime_name=
case "$(uname -s)-$(uname -m)" in
    Linux-x86_64)
        runtime_tarball=$(find "$tarball_dir" -name 'dithrkit-linux-x64-*.tgz' -print -quit)
        runtime_name=linux-x64
        ;;
    Darwin-arm64)
        runtime_tarball=$(find "$tarball_dir" -name 'dithrkit-darwin-arm64-*.tgz' -print -quit)
        runtime_name=darwin-arm64
        ;;
    *)
        echo "Unsupported E2E platform: $(uname -s)-$(uname -m)" >&2
        exit 1
        ;;
esac

test -n "$sdk_tarball"
test -n "$create_tarball"
test -n "$wasm_tarball"
test -n "$runtime_tarball"

sdk_tarball=$(realpath "$sdk_tarball")
create_tarball=$(realpath "$create_tarball")
wasm_tarball=$(realpath "$wasm_tarball")
runtime_tarball=$(realpath "$runtime_tarball")

cd "$work_dir"
npm init -y >/dev/null
npm install --no-save "$sdk_tarball" "$create_tarball" "$wasm_tarball" "$runtime_tarball"

project="test-project"
node node_modules/@dithrkit/create/index.js "$project"

cd "$project"
npm pkg set "devDependencies.@dithrkit/sdk=file:$sdk_tarball"
npm install
npm install --no-save "$sdk_tarball" "$wasm_tarball" "$runtime_tarball"
npm audit --audit-level=high
npm run lint
npm run format:check
npm run build
npm run typecheck

# New projects expand to fill the screen. The browser smoke tests run on this
# project's web export and check integer-mode sizing, so switch to it here;
# selector.spec.js covers expand mode in the browser.
test "$(node -p "require('./cart.json').display.scaleMode")" = "expand"
node -e '
const fs = require("fs");
const cart = JSON.parse(fs.readFileSync("cart.json", "utf-8"));
cart.display.scaleMode = "integer";
fs.writeFileSync("cart.json", JSON.stringify(cart, null, 4) + "\n");
'

npx dithrkit --version
npx dithrkit export --web --out build/web
npx dithrkit export --desktop --out build/desktop

test -s build/web/index.html
test -s build/web/dithr.js
test -s build/web/dithr.wasm
test -s build/web/dithr-web.js
test -s build/web/dithr-sw.js
test -s build/web/manifest.json
test -s build/web/icon-512.png
test "$(ls build/web/*.dithr | wc -l)" -eq 1
test ! -e build/web/dithr.data
test ! -e build/web/dithr.data.js
test -x build/desktop/dithr
test "$(ls build/desktop/*.dithr | wc -l)" -eq 1
test ! -e build/desktop/cart

# With no cart named, the player runs the cart file beside it
./build/desktop/dithr \
    --headless \
    --frames 2

# The dev runtime ships beside the player but never in an export
dev_binary=$(node -p "require('@dithrkit/$runtime_name/dev.js')")
test -x "$dev_binary"
"$dev_binary" --headless --frames 2 cart.json
if ls build/desktop | grep -q dev; then
    echo "Desktop export includes the dev runtime" >&2
    exit 1
fi

cd ..

# The flagship example, made of the editor's files, exports to the web and the
# desktop from the packaged SDK, with no node_modules of its own
flagship="$work_dir/lamplighter"
rm -rf "$flagship"
mkdir -p "$flagship"
for file in cart.json icon.png palette.hex sprites.hex flags.hex map.json sfx.json music.json; do
    cp "$repo_dir/examples/lamplighter/$file" "$flagship/"
done
cp -R "$repo_dir/examples/lamplighter/src" "$repo_dir/examples/lamplighter/fonts" "$flagship/"
(
    cd "$flagship"
    npx dithrkit export --web --out build/web
    npx dithrkit export --desktop --out build/desktop
    test -s build/web/index.html
    test "$(ls build/web/*.dithr | wc -l)" -eq 1
    test "$(ls build/desktop/*.dithr | wc -l)" -eq 1
    ./build/desktop/dithr --headless --frames 120
)

echo "Packaged E2E checks passed in $work_dir."
