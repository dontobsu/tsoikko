/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compileLexcToVfst } from "../../packages/core/src/fst/index.ts";
import { Voikko } from "../../packages/core/src/index.ts";
import { tokenize } from "../../packages/core/src/internals.ts";
import { loadTestDictionary } from "../helpers/dict.ts";

describe("core bugfixes: flag diacritic state isolation", () => {
    it("resets currentFlagValues in prepare() after early DFS exit", () => {
        // Construct a small FST where a long repeated input sets @P.LOCK.ON@ and hits stack/output limits,
        // while a valid short word requires @D.LOCK@.
        const lexc = `
Multichar_Symbols
[Ln] [Sn] [Ny]
@P.LOCK.ON@ @D.LOCK@

LEXICON Root
@D.LOCK@[Ln]kissa[Sn][Ny]:@D.LOCK@kissa # ;
@P.LOCK.ON@a:@P.LOCK.ON@a Loop ;

LEXICON Loop
[Ln]a:a Loop ;
[Ln]a:a # ;
`;
        const { bytes } = compileLexcToVfst(lexc, {
            invert: true,
            applyRewriteRules: false,
        });
        const voikko = new Voikko(bytes);
        assert.equal(voikko.spell("kissa"), true);

        // Long word triggers early exit (maxOutputLen / stackDepth) while LOCK flag is set
        voikko.analyze("a".repeat(250));
        // Subsequent spell/analyze must NOT be poisoned by dirty flag values
        assert.equal(voikko.spell("kissa"), true);
        assert.equal(voikko.analyze("kissa").length, 1);
    });

    it("does not poison Finnish dictionary runtime on 240-char repeated compounds", () => {
        const { morVfst } = loadTestDictionary();
        const voikko = new Voikko(morVfst);
        assert.equal(voikko.spell("ja"), true);
        assert.equal(voikko.spell("kissa"), true);

        // Trigger MAX_LOOP_COUNT / stack depth / output buffer early exit mid-DFS
        voikko.analyze("ali".repeat(80));
        voikko.spell("ali".repeat(80));
        voikko.suggest("ali".repeat(80));

        assert.equal(voikko.spell("ja"), true);
        assert.equal(voikko.spell("ei"), true);
        assert.equal(voikko.spell("kissa"), true);
        assert.equal(voikko.spell("talo"), true);
    });
});

describe("core bugfixes: supplementary Unicode and native UTF-16 offsets", () => {
    it("keeps UTF-16 surrogate pairs intact in tokenizer and tracks exact UTF-16 offsets", () => {
        const text = "Kissa 😀 on 𐐷 ja koira.";
        const tokens = tokenize(text, { ignoreDot: false });

        for (const tok of tokens) {
            assert.equal(text.slice(tok.start, tok.start + tok.length), tok.text);
        }

        const emojiTok = tokens.find((t) => t.text === "😀");
        assert.ok(emojiTok, "Emoji surrogate pair must remain a single token");
        assert.equal(emojiTok.type, "unknown");
        assert.equal(emojiTok.length, 2);

        const suppTok = tokens.find((t) => t.text === "𐐷");
        assert.ok(suppTok, "Supplementary Unicode character must remain a single token");
        assert.equal(suppTok.type, "unknown");
        assert.equal(suppTok.length, 2);

        const koiraTok = tokens.find((t) => t.text === "koira");
        assert.ok(koiraTok);
        assert.equal(koiraTok.start, text.indexOf("koira"));
        assert.equal(koiraTok.length, 5);
    });

    it("handles supplementary Unicode cleanly in spell, analyze, and sentences", () => {
        const lexc = `
Multichar_Symbols
[Ln] [Sn] [Ny]

LEXICON Root
[Ln]kissa[Sn][Ny]:kissa # ;
[Ln]koira[Sn][Ny]:koira # ;
`;
        const { bytes } = compileLexcToVfst(lexc, {
            invert: true,
            applyRewriteRules: false,
        });
        const voikko = new Voikko(bytes);
        assert.equal(voikko.spell("kissa😀"), false);
        assert.equal(voikko.spell("😀"), false);
        assert.equal(voikko.analyze("𐐷").length, 0);
        assert.equal(voikko.spell("kissa"), true);

        const para = "Kissa 😀. Koira 𐐷.";
        const sents = voikko.sentences(para);
        assert.equal(sents.length, 2);
        for (const s of sents) {
            assert.equal(para.slice(s.start, s.start + s.length), s.text);
        }
        assert.equal(sents[0]!.text, "Kissa 😀. ");
        assert.equal(sents[1]!.text, "Koira 𐐷.");
    });

    it("supports immutable Voikko instances sharing one transducer with independent options", () => {
        const lexc = `
Multichar_Symbols
[Ln] [Sn] [Ny]

LEXICON Root
[Ln]kissa[Sn][Ny]:kissa # ;
[Ln]-kissa-[Sn][Ny]:-kissa- # ;
`;
        const { bytes } = compileLexcToVfst(lexc, {
            invert: true,
            applyRewriteRules: false,
        });
        const base = new Voikko(bytes);
        const extraHyphens = new Voikko(base.transducer, { acceptExtraHyphens: true });
        assert.equal(base.spell("kis-sa"), false);
        assert.equal(extraHyphens.spell("kis-sa"), true);
    });

    it("supports consumer-provided CacheStore instances and clearCaches()", () => {
        const lexc = `
Multichar_Symbols
[Ln] [Sn] [Ny]

LEXICON Root
[Ln]kissa[Sn][Ny]:kissa # ;
[Ln]-kissa-[Sn][Ny]:-kissa- # ;
`;
        const { bytes } = compileLexcToVfst(lexc, {
            invert: true,
            applyRewriteRules: false,
        });
        const spellMap = new Map<string, boolean>();
        const suggestMap = new Map<string, readonly string[]>();
        const grammarTokenMap = new Map<string, unknown>();
        const dotWordMap = new Map<string, boolean>();

        const voikko = new Voikko(bytes, {
            caches: {
                spell: spellMap,
                suggest: suggestMap,
                grammarToken: grammarTokenMap,
                dotWord: dotWordMap,
            },
        });

        assert.equal(voikko.spell("kissa"), true);
        assert.equal(spellMap.get("kissa"), true);

        const suggs = voikko.suggest("kisssa");
        assert.ok(suggs.includes("kissa"));
        assert.ok(suggestMap.has("kisssa"));
        // Mutating returned array does not corrupt cached entry
        suggs.push("mutated");
        assert.ok(!voikko.suggest("kisssa").includes("mutated"));

        voikko.grammarErrors("Kissa on kotona. Kissa.");
        assert.ok(grammarTokenMap.has("Kissa"));
        assert.ok(dotWordMap.has("kotona."));

        // Explicit clearCaches() clears all attached caches
        voikko.clearCaches();
        assert.equal(spellMap.size, 0);
        assert.equal(suggestMap.size, 0);
        assert.equal(grammarTokenMap.size, 0);
        assert.equal(dotWordMap.size, 0);

        // Also accepts non-nullish-constrained caches (e.g. lru-cache's LRUCache<string, {}>)
        class NonNullishCache<V extends NonNullable<unknown>> {
            private readonly map = new Map<string, V>();
            get(key: string): V | undefined {
                return this.map.get(key);
            }
            set(key: string, value: V): this {
                this.map.set(key, value);
                return this;
            }
            clear(): void {
                this.map.clear();
            }
            get size(): number {
                return this.map.size;
            }
        }
        const lruLike = new NonNullishCache<NonNullable<unknown>>();
        const voikkoLru = new Voikko(bytes, {
            caches: { grammarToken: lruLike },
        });
        voikkoLru.grammarErrors("Kissa on kotona.");
        assert.ok(lruLike.size > 0);
        voikkoLru.clearCaches();
        assert.equal(lruLike.size, 0);
    });
});
