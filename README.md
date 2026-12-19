# tsoikko

Independent TypeScript port of the Finnish VFST runtime, FST/VFST compiler, dictionary toolchain, and inflection previewer derived from [voikko/corevoikko](https://github.com/voikko/corevoikko).

Not affiliated with or endorsed by the Voikko project.

## Packages

| Package | License | Contents |
|---|---|---|
| [`@tsoikko/core`](./packages/core) | **MPL-2.0** | Runtime-agnostic port of `libvoikko`'s Finnish VFST runtime (morphology analysis, spell checking, suggestions, grammar checking with VFST autocorrect, hyphenation, tokenization, sentence splitting), VFST binary codec and LEXC-to-VFST compiler (`@tsoikko/core/fst`), and low-level building blocks (`@tsoikko/core/internals`). Zero runtime dependencies, `"sideEffects": false`. |
| [`@tsoikko/fi`](./packages/fi) | **GPL-2.0-or-later** | Port of `voikko-fi`'s Finnish lexicon generator (with vocabulary overlays/exclusions and additive autocorrect rules), `voikkoinfl` inflection previewer, verbatim upstream linguistic data (`joukahainen.xml`, `.lexc`, `.aff`), CLI / versioned NDJSON stdio worker (`tsoikko-fi`), and `./bundle` + `./package.json` exports. |

## Usage

### Runtime (`@tsoikko/core`)

```ts
import { readFileSync } from "node:fs";
import { BoundedCache, Voikko } from "@tsoikko/core";

const voikko = new Voikko(readFileSync("mor.vfst"), {
  autocorrVfst: readFileSync("autocorr.vfst"), // optional
  caches: {
    // Optional; all caches default to disabled. Accepts Map, LRUCache, or BoundedCache.
    spell: new BoundedCache<boolean>(8192),
    suggest: new BoundedCache<readonly string[]>(1024),
    grammarToken: new BoundedCache(8192),
    dotWord: new BoundedCache<boolean>(2048),
  },
});

voikko.spell("kissa");        // true
voikko.suggest("kisssa");     // ["kissa", ...]
voikko.analyze("talossakaan");
voikko.hyphenate("kissa");    // "kis-sa"
voikko.tokens("Kissa istuu."); // type: "word" | "punctuation" | "whitespace" | "opaque" | ...
voikko.sentences("Hän lähti. Kissa jäi.");
voikko.grammarErrors("Se oli joten  kuten.", {
  language: "fi",
  disabledErrorCodes: ["missing_main_verb"],
});
// -> [{ code, start, length, suggestions, description }, ...]
```

Options are immutable per `Voikko` instance; constructing additional `Voikko` instances over a shared `UnweightedTransducer` is cheap. `UnweightedTransducer.toSharedData({ precomputeLookahead: true })` creates a `SharedArrayBuffer`-backed snapshot that can be passed to `new Voikko(sharedData)` across worker threads.

### Dictionary Compilation & Inflection Preview (`@tsoikko/fi`)

```ts
import { compileFinnishDictionary, suggestInflections } from "@tsoikko/fi";

const compiled = compileFinnishDictionary({
  extraWordlistXmls: [customXml],
  overrideWordlistXmls: [overlayXml], // replaces stock entries by id or normalized (form, classes?)
  excludeWords: ["kissa", { form: "panna", classes: ["noun"] }],
  excludeWordIds: ["w517751"],
  extraAutocorrectXmls: [customAutocorrectXml], // merged on top of stock rules (last-wins)
  extraAutocorrectEntries: [{ incorrect: "my typo", correct: "my correction" }],
});
// compiled.morVfst, compiled.autocorrVfst, compiled.indexTxt, compiled.warnings

const suggestions = suggestInflections("talo", ["noun"], { characteristicOnly: true });
```

### CLI, NDJSON Worker (`serve`), & Standalone Bundle (`tsoikko-fi`)

```sh
# Build dist/*.js, dist/*.d.ts, and packages/fi/dist/tsoikko-fi.mjs
pnpm run build

# Compile Finnish dictionary (stock + extra/override XMLs, exclusions, extra autocorrect)
node packages/fi/dist/tsoikko-fi.mjs build --out ./dist-dict \
  --extra-xml custom.xml \
  --override-xml overlay.xml \
  --exclude-word kissa,panna:noun \
  --exclude-word-id w517751 \
  --extra-autocorrect-xml extra-autocorrect.xml

# Preview inflection paradigms
node packages/fi/dist/tsoikko-fi.mjs inflect --word kukka --class noun --characteristic-only

# Run persistent NDJSON stdio worker (commands: ping, inflect, build)
node packages/fi/dist/tsoikko-fi.mjs serve

# Export a self-contained directory (tsoikko-fi.mjs + data/ + license files)
pnpm run bundle:fi -- --out-dir ./tsoikko-fi-bundle
node ./tsoikko-fi-bundle/tsoikko-fi.mjs serve
```

#### `serve` Wire Protocol

`tsoikko-fi serve` reads one JSON request per line from `stdin` and writes one JSON response per line to `stdout`. TypeScript schemas (`ServeRequest`, `ServeResponse`, `SERVE_PROTOCOL_VERSION`, `TSOIKKO_FI_VERSION`) are exported from `@tsoikko/fi`, and the standalone bundle is resolvable via `@tsoikko/fi/bundle` (with package metadata at `@tsoikko/fi/package.json`):

- `{"id": 1, "cmd": "ping"}` → `{"id": 1, "ok": true, "pong": true, "version": "0.2.0", "protocolVersion": 1}`
- `{"id": 2, "cmd": "inflect", "word": "kukka", "wordClasses": ["noun"], "dataDir"?: "...", "vowelType"?: "a"|"ä"|"aä", "characteristicOnly"?: true}` → `{"id": 2, "ok": true, "word": "kukka", "suggestions": [...]}` (inflection tables are cached per resolved `dataDir`)
- `{"id": 3, "cmd": "build", "outDir": "...", "extraWordlistPaths"?: [...], "extraWordlistXmls"?: [...], "overrideWordlistPaths"?: [...], "overrideWordlistXmls"?: [...], "excludeWordIds"?: [...], "excludeWords"?: [...], "autocorrectXmlPath"?: "...", "autocorrectXml"?: "...", "extraAutocorrectPaths"?: [...], "extraAutocorrectXmls"?: [...], "extraAutocorrectEntries"?: [...], ...}` → `{"id": 3, "ok": true, "morPath": "...", "autocorrPath": "...", "indexPath": "...", "morBytes": ..., "stats": {...}, "warnings": [...], "elapsedMs": ...}`
- On error: `{"id"?: ..., "ok": false, "error": "..."}`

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
