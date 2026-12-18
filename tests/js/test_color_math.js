// ─── Colours as numbers ──────────────────────────────────────────────────────
//
// The colour picker's own source (packages/editor/src/color_math.ts, bundled
// as `ColorMath`) runs before this file.

var __failures = 0;
var __tests = 0;

function assertEq(a, b, msg) {
    __tests++;
    if (a !== b) {
        __failures++;
        throw new Error("ASSERT_EQ: " + a + " !== " + b + (msg ? " — " + msg : ""));
    }
}

(function () {
    var M = ColorMath;
    var hex = function (h, s, v) {
        return M.hsvToRgb({ h: h, s: s, v: v }).toString(16).padStart(6, "0");
    };

    assertEq(M.partsOf(0x123456).join(), "18,52,86");
    assertEq(M.ofParts(0x12, 0x34, 0x56), 0x123456);

    // Round the hues, and at the ends of strength and brightness
    assertEq(hex(0, 1, 1), "ff0000");
    assertEq(hex(60, 1, 1), "ffff00");
    assertEq(hex(120, 1, 1), "00ff00");
    assertEq(hex(180, 1, 1), "00ffff");
    assertEq(hex(240, 1, 1), "0000ff");
    assertEq(hex(300, 1, 1), "ff00ff");
    assertEq(hex(360, 1, 1), "ff0000");
    assertEq(hex(200, 0, 1), "ffffff");
    assertEq(hex(200, 1, 0), "000000");

    // Every colour comes back from its hue as it was
    for (var red = 0; red < 256; red += 15) {
        for (var green = 0; green < 256; green += 15) {
            for (var blue = 0; blue < 256; blue += 15) {
                var rgb = M.ofParts(red, green, blue);
                assertEq(M.hsvToRgb(M.rgbToHsv(rgb)), rgb);
            }
        }
    }

    // A grey keeps the hue it came from, and black the strength too
    var was = { h: 200, s: 0.5, v: 1 };
    assertEq(JSON.stringify(M.rgbToHsv(0xffffff, was)), '{"h":200,"s":0,"v":1}');
    assertEq(JSON.stringify(M.rgbToHsv(0, was)), '{"h":200,"s":0.5,"v":0}');
    assertEq(JSON.stringify(M.rgbToHsv(0)), '{"h":0,"s":0,"v":0}');
})();
