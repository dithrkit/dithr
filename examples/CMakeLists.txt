# Example carts are JS-only and loaded at runtime by the dithr engine.
# No build targets are needed; run them with:
#   dithr <cart-folder>/cart.json
# e.g.  dithr examples/lamplighter/cart.json
#
# Available examples:
#   lamplighter        - The flagship: a small game made of editor files
#   hello_world        - Minimal starter cart
#   cinderdeep         - A Brogue-style roguelike of eight made floors
#   gravebell          - Top-down adventure: a village map of rooms, one a screen
#   ritekeeper         - Survivors-like: a ten-minute rite among hundreds of monsters
#   keybreaker         - Space shooter that teaches touch typing
#   knavefall          - Solo card game after Scoundrel, with a descent of three floors
#   puppy_capers       - Top-down stealth: a museum heist against the clock
#   curfew             - A small 3D adventure: a key, a lever and a gate
#   spritemark         - Bunnymark-style sprite benchmark
#   synth_demo         - Procedural sound synthesis with the synth API
#   touch_demo         - Multi-touch input: finger trails and taps

# The licenses of the examples' code and art
install(FILES LICENSE.md DESTINATION examples)

# Install example carts alongside the executable
install(DIRECTORY
    lamplighter
    hello_world
    cinderdeep
    gravebell
    ritekeeper
    keybreaker
    knavefall
    puppy_capers
    curfew
    spritemark
    synth_demo
    touch_demo
    DESTINATION examples
    PATTERN "node_modules" EXCLUDE
    PATTERN "build" EXCLUDE
)
