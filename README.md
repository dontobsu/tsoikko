# tsoikko

Independent TypeScript port of the Finnish VFST runtime, FST/VFST compiler, dictionary toolchain, and inflection previewer derived from [voikko/corevoikko](https://github.com/voikko/corevoikko).

Not affiliated with or endorsed by the Voikko project.

## Packages

| Package | License | Contents |
|---|---|---|
| [`@tsoikko/core`](./packages/core) | **MPL-2.0** | Runtime-agnostic port of `libvoikko`'s Finnish VFST runtime (morphology analysis, spell checking, suggestions, grammar checking with VFST autocorrect, hyphenation, tokenization, sentence splitting) plus VFST binary codec and LEXC-to-VFST compiler (`@tsoikko/core/fst`). Zero runtime dependencies. |
| [`@tsoikko/fi`](./packages/fi) | **GPL-2.0-or-later** | Port of `voikko-fi`'s Finnish lexicon generator, `voikkoinfl` inflection previewer, verbatim upstream linguistic data (`joukahainen.xml`, `.lexc`, `.aff`), and CLI / NDJSON stdio worker (`tsoikko-fi`). |

## Usage

### Runtime (`@tsoikko/core`)

```ts
import { readFileSync } from "node:fs";
import { BoundedCache, GrammarErrorCode, Voikko } from "@tsoikko/core";

const voikko = new Voikko(readFileSync("mor.vfst"), {
  autocorrVfst: readFileSync("autocorr.vfst"), // optional
  caches: {
    // Optional; all caches default to disabled. Accepts Map, LRUCache, or BoundedCache.
    spell: new BoundedCache<boolean>(8192),
    suggest: new BoundedCache<readonly string[]>(1024),
    grammarToken: new BoundedCache<number>(8192),
    dotWord: new BoundedCache<boolean>(2048),
  },
});

voikko.spell("kissa");        // true
voikko.suggest("kisssa");     // ["kissa", ...]
voikko.analyze("talossakaan");
voikko.hyphenate("kissa");    // "kis-sa"
voikko.tokens("Kissa istuu.");
voikko.sentences("Hän lähti. Kissa jäi.");
voikko.grammarErrors("Se oli joten  kuten.", "fi", {
  disabledErrorCodes: [GrammarErrorCode.MISSING_MAIN_VERB],
});
```

`UnweightedTransducer.toSharedData({ precomputeLookahead: true })` creates a `SharedArrayBuffer`-backed snapshot that can be passed to `new Voikko(sharedData)` across worker threads.

### Dictionary Compilation & Inflection Preview (`@tsoikko/fi`)

```ts
import { compileFinnishDictionary, suggestInflections } from "@tsoikko/fi";

const compiled = compileFinnishDictionary({ extraWordlistXmls: [customXml] });
// compiled.morVfst, compiled.autocorrVfst, compiled.indexTxt, compiled.warnings

const suggestions = suggestInflections("talo", ["noun"], { characteristicOnly: true });
```

### CLI & Standalone Bundle (`tsoikko-fi`)

```sh
# Build dist/*.js, dist/*.d.ts, and packages/fi/dist/tsoikko-fi.mjs
pnpm run build

# Compile Finnish dictionary (stock + optional custom XML wordlists)
node packages/fi/dist/tsoikko-fi.mjs build --out ./dist-dict --extra-xml custom.xml

# Preview inflection paradigms
node packages/fi/dist/tsoikko-fi.mjs inflect --word kukka --class noun --characteristic-only

# Run NDJSON stdio worker (commands: ping, inflect, build)
node packages/fi/dist/tsoikko-fi.mjs serve

# Export a self-contained directory (tsoikko-fi.mjs + data/ + license files)
pnpm run bundle:fi -- --out-dir ./tsoikko-fi-bundle
node ./tsoikko-fi-bundle/tsoikko-fi.mjs serve
```

## Syncing Upstream Data

Upstream linguistic data under `packages/fi/data/` and test vectors under `test/voikkotest/` are kept verbatim from `voikko/corevoikko` at the commit recorded in [`UPSTREAM_COMMIT`](./UPSTREAM_COMMIT). To sync from a local checkout:

```sh
node scripts/sync-upstream.ts --from /path/to/corevoikko
```

See [`CHANGES.md`](./CHANGES.md) for differences relative to upstream.

## Development

```sh
pnpm install
pnpm run build
pnpm run typecheck
pnpm run test
node test/benchmarks/bench.ts --build
```
