# License notices in exports

What an agent needs before it changes a library that ends up in the player. The rules
for every task are in [AGENTS.md](../../AGENTS.md).

Every copy of the player carries `packages/sdk/templates/NOTICES.txt`: the licenses
of dithr, QuickJS-NG, SDL and, in the web player, Emscripten and musl. Export puts it
in each export, and the workflows copy it into the release archives and the npm
packages that hold the player (`ci.yml` checks the packages). When
you change the `GIT_TAG` of SDL or QuickJS-NG in `CMakeLists.txt`, read that version's
license again and update the file and its version headings (an SDK test compares the
headings with the tags). A new library that ends up in the player needs a section.
