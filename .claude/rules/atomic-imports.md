# Atomic symbol edits

After every Edit or Write, a hook runs `biome check --write --unsafe` on the file. Unused imports survive, but an unused variable or parameter is renamed with a `_` prefix, and the next edit that uses the real name points at nothing.

- Add a new function, variable or parameter in the same edit as its first use
- If that is too large for one edit, write the usage first, then the definition
- After several edits, search the file for `_`-prefixed names you did not write
