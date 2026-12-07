# Runtime sources

The four Linux binaries are copied from the upstream PoB test image for amd64. The image manifest and the SHA-256 of every redistributed file are pinned in `build_bundle.py`. Image layers are available at [GHCR](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/pkgs/container/pathofbuilding-tests).

- [LuaJIT source used by PoB](https://github.com/LuaJIT/LuaJIT/tree/2460b3ff93a1c955de3d62cfc825de7d68dc272e).
- [luautf8 source](https://luarocks.org/modules/xavier-wang/luautf8/0.1.6-1).
- [Alpine musl build recipe, 1.2.4-r3](https://gitlab.alpinelinux.org/alpine/aports/-/tree/17c73e0c9651fc963a977d7fd2fcd25432e43e8f/main/musl).
- [Alpine GCC build recipe and corresponding source references for libgcc, 12.2.1_git20220924-r10](https://gitlab.alpinelinux.org/alpine/aports/-/tree/079f8cf11099e978d12da6dd6b44d59ac706ad3e/main/gcc). The library is distributed under GPLv3 with the GCC Runtime Library Exception.

The PoB engine and runtime Lua files are from this fork with its included license and original file headers.
