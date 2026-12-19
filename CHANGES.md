# Changes Relative to Upstream `voikko/corevoikko`

`tsoikko` is an independent TypeScript port derived from [voikko/corevoikko](https://github.com/voikko/corevoikko).
The pinned upstream commit is recorded in [`UPSTREAM_COMMIT`](./UPSTREAM_COMMIT).

## Summary

### Baseline Port
- Ported `libvoikko` Finnish VFST runtime (`fst`, `character`, `utils`, `morphology`, `hyphenator`, `spellchecker`, `suggestion`, `tokenizer`, `sentence`, `grammar` including `FinnishGrammarChecker`, `FinnishAnalysis`, Finnish rule checks, `CapitalizationCheck`, and `VfstAutocorrectCheck`) and `voikkovfstc` to TypeScript under **MPL-2.0** (`@tsoikko/core`).
- Implemented LEXC parser, Finnish phonological rewrite-rule composer (`[[IE]]`, `[[L]]`, `[[HV]]` with `flag-is-epsilon ON`), pure-epsilon removal, pair-DFA determinization, and Hopcroft/Valmari minimization in `@tsoikko/core/fst` under **MPL-2.0**.
- Ported `voikko-fi` lexicon generators (`voikkoutils.py`, `hfconv.py`, `generate_lex_common.py`, `generate_lex.py`, `generate_taivutuskaavat.py`, `filter_lexc.py`, `autocorrect_to_lexc.py`) and `tools/pylib/voikkoinfl.py` to TypeScript under **GPL-2.0-or-later** (`@tsoikko/fi`), along with the `tsoikko-fi` CLI and NDJSON stdio worker (`bin.ts`).
- Kept verbatim upstream data files (`joukahainen.xml`, `flags.txt`, `autocorrect/fi.xml`, `vvfst/*.lexc*`, `subst.aff`, `verb.aff`) unmodified under `packages/fi/data/`.

### Bugfixes
- **Flag diacritic state reset (`UnweightedTransducer.prepare`)**: Reset `currentFlagValues` when a prior traversal exits early with `flagDepth > 0` (e.g. hitting loop/output/buffer limits on very long inputs) and guard stack bounds.
- **Supplementary Unicode & UTF-16 offsets**: Keep UTF-16 surrogate pairs (`U+10000+`) intact as single `length: 2` tokens in `tokenize()` and decode surrogate pairs in `UnweightedTransducer.prepare()`. Report UTF-16 `start` and `length` offsets on `Token`, `Sentence`, and `GrammarError`.
- **Order-independent `verbFollowerType` in `FinnishAnalysis`**: Mark `verbFollowerTypeSet` on agent participle in abessive (`vajanto`), ensuring words such as `välttämättä` suppress `MA-infinitive` regardless of FST output order.
- **Autocorrect span mapping in `VfstAutocorrectCheck`**: Map `nextPrefix` matches in normalized code-point coordinates back to original UTF-16 token boundaries.

### TypeScript API & Toolchain Design (`0.2.0`)
- **Immutable `Voikko` API**: Single `new Voikko(morVfst, options?)` constructor without mutable `set*()` setters or the legacy bit-packed `SpellerCache` (replaced by `VoikkoOptions.caches`). Internal components are encapsulated on `Voikko`, with low-level building blocks moved to `@tsoikko/core/internals` and `"sideEffects": false` on `@tsoikko/core`.
- **String-union public types & unified ranges**: `TokenType`, `SentenceType`, `SuggestionStrategy`, and `GrammarErrorCode` use readable string unions instead of numeric C enums; `GrammarError` aligns with `Token`/`Sentence` on `{ code, start, length, suggestions, description }`; `grammarErrors(text, { language?, disabledErrorCodes? })` takes a single options object; `VoikkoCaches.grammarToken` exposes an opaque `CacheStore<NonNullable<unknown>, unknown>` compatible with both `LRUCache<string, {}>` and `Map`.
- **Vocabulary overlays & exclusions (`@tsoikko/fi`)**: `CompileDictionaryOptions` supports `overrideWordlistXmls`, `overrideWords`, `excludeWordIds`, and `excludeWords` (matching stock Joukahainen entries by `id` or normalized `(form, classes?)` with `=`/`|` stripped) without forking `joukahainen.xml`.
- **Additive custom autocorrect rules (`@tsoikko/fi`)**: `CompileDictionaryOptions` supports `extraAutocorrectXmls` and `extraAutocorrectEntries` merged on top of base rules (deduplicated by normalized `incorrect` key, last-wins), exposed alongside overlays/exclusions in both the CLI and `serve`.
- **Versioned `serve` wire protocol & package exports (`@tsoikko/fi`)**: `tsoikko-fi serve` exports its typed NDJSON schema (`ServeRequest`, `ServeResponse`, `SERVE_PROTOCOL_VERSION`, `TSOIKKO_FI_VERSION`), reports `version` and `protocolVersion` in `ping`, caches parsed inflection tables per resolved `dataDir`, and exports `./bundle` and `./package.json`.

### Opt-In Extensions (Default `false`)
- **`attachTrailingHyphenBeforePunctuation`**: Attaches a trailing hyphen to a word before non-dash punctuation (e.g. `sisä- ja ulko-.`, `(etu-)`) without consuming `--`, `---`, `–`, or `—`.
- **`"opaque"` placeholder token**: `recognizeOpaqueTokens` / `opaqueCodePoint` (default `U+FFFC`) recognizes inline placeholders with optional colon-attached Finnish inflection suffixes (`\uFFFC:n`, `\uFFFC:ssa`) as single `"opaque"` tokens. Handled directly by `spell()`, `analyze()`, `spellToken()`, and grammar checking (including capitalization and sentence-start state across bare placeholders).
- **`acceptDottedListMarkersInGc`**: Recognizes dotted list markers with closing parentheses (`a.)`, `i.)`, `ii.)`, `iii.)`, `II.)`, `1.)`, `1.2.)`) in sentence splitting and capitalization checks.
- **Per-call grammar error filtering (`GrammarCheckOptions.disabledErrorCodes`)**: Excludes selected `GrammarErrorCode` values in `grammarErrors()` and skips rule passes whose error codes are all disabled.
- **`SharedArrayBuffer` transducer sharing (`UnweightedTransducer.toSharedData`)**: Packs transition tables and optional precomputed lookahead masks into a `SharedArrayBuffer`-backed `UnweightedTransducerData` snapshot.
- **Custom-wordlist compiler warnings (`CompiledDictionary.warnings`)**: Collects structured `WordlistWarning[]` diagnostics for skipped or incomplete entries in `overrideWordlistXmls` / `overrideWords` / `extraWordlistXmls` / `extraWords` while leaving stock vocabulary silent, returned on `CompiledDictionary.warnings` and `tsoikko-fi build` JSON output.

### Performance & Packaging
- Lazy 64-bit first-symbol lookahead masks, binary search on sorted transitions, flat typed-array character/case LUTs, and ASCII/Latin-1 fast path in `voikkoNormalise`.
- Streaming `spellFast` evaluating FST outputs into a reusable `Uint16Array` buffer without allocating `Analysis` objects.
- Opt-in cache injection via `VoikkoOptions.caches` (`spell`, `suggest`, `grammarToken`, `dotWord`) accepting any `CacheStore<V>` (`Map` or `lru-cache`'s `LRUCache`), disabled by default.
- Precompiled inflection regex/suffix tables and typed-array compiler hot paths (`rewrite-rules.ts`, `minimize.ts`, `lexc-parser.ts`, `vfst-writer.ts`).
- Compiled `dist/**/*.js` + `dist/**/*.d.ts` builds for both packages and a single-file `tsoikko-fi.mjs` ESM CLI bundle with portable `data/` resolution via `import.meta.url`.
