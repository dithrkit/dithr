# Example carts are JS-only and loaded at runtime by the dithr engine.
# No build targets are needed; run them with:
#   dithr <cart-folder>
# e.g.  dithr examples/hello_world
#
# Available examples:
#   hello_world        - Minimal starter cart
#   tilemap            - Tile map rendering & scrolling
#   audio_demo         - SFX & music playback
#   postfx_demo        - Post-processing effect stack
#   platformer         - Simple side-scrolling platformer
#   spritemark         - Bunnymark-style sprite benchmark
#   editor             - Minimal text editor (640×360 framebuffer)
#   transition_demo    - Screen transitions (fade, wipe, dissolve)
#   synth_demo         - Procedural sound synthesis with the synth API
#   touch_demo         - Multi-touch input: finger trails and taps

# Install example carts alongside the executable
install(DIRECTORY
    hello_world
    tilemap
    audio_demo
    postfx_demo
    platformer
    spritemark
    editor
    transition_demo
    synth_demo
    touch_demo
    DESTINATION examples
    PATTERN "node_modules" EXCLUDE
)
