/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Voikko } from "../../packages/core/src/index.ts";
import { tokenize } from "../../packages/core/src/internals.ts";
import { loadTestDictionary } from "../helpers/dict.ts";

describe("opt-in extension: attachTrailingHyphenBeforePunctuation", () => {
    it("preserves upstream default behavior when disabled", () => {
        const tokens = tokenize("sisä- ja ulko-.", { ignoreDot: false });
        assert.deepEqual(
            tokens.map((t) => [t.text, t.type]),
            [
                ["sisä-", "word"],
                [" ", "whitespace"],
                ["ja", "word"],
                [" ", "whitespace"],
                ["ulko", "word"],
                ["-", "punctuation"],
                [".", "punctuation"],
            ],
        );
    });

    it("attaches trailing hyphen before punctuation when enabled without swallowing dashes", () => {
        const opts = {
            ignoreDot: false,
            attachTrailingHyphenBeforePunctuation: true,
        };

        assert.deepEqual(
            tokenize("sisä- ja ulko-.", opts).map((t) => [t.text, t.type]),
            [
                ["sisä-", "word"],
                [" ", "whitespace"],
                ["ja", "word"],
                [" ", "whitespace"],
                ["ulko-", "word"],
                [".", "punctuation"],
            ],
        );

        assert.deepEqual(
            tokenize("(etu-); [taka-]", opts).map((t) => [t.text, t.type]),
            [
                ["(", "punctuation"],
                ["etu-", "word"],
                [")", "punctuation"],
                [";", "punctuation"],
                [" ", "whitespace"],
                ["[", "punctuation"],
                ["taka-", "word"],
                ["]", "punctuation"],
            ],
        );

        // Must NOT swallow double hyphens or en/em dashes onto the preceding word
        assert.deepEqual(
            tokenize("sana--toinen", opts).map((t) => [t.text, t.type]),
            tokenize("sana--toinen", { ignoreDot: false }).map((t) => [t.text, t.type]),
        );
        assert.equal(tokenize("sana--toinen", opts)[0]!.text, "sana");
        assert.equal(tokenize("sana---", opts)[0]!.text, "sana");
        assert.deepEqual(
            tokenize("sana---", opts).map((t) => [t.text, t.type]),
            tokenize("sana---", { ignoreDot: false }).map((t) => [t.text, t.type]),
        );
        assert.equal(tokenize("sana-–", opts)[0]!.text, "sana");
    });
});

describe("opt-in extension: opaque placeholder tokens and suffix validation", () => {
    it("leaves U+FFFC as unknown when recognizeOpaqueTokens is disabled", () => {
        const tokens = tokenize("Tämä \uFFFC:n osa on uusi.", { ignoreDot: false });
        assert.deepEqual(
            tokens.map((t) => [t.text, t.type]),
            [
                ["Tämä", "word"],
                [" ", "whitespace"],
                ["\uFFFC", "unknown"],
                [":", "punctuation"],
                ["n", "word"],
                [" ", "whitespace"],
                ["osa", "word"],
                [" ", "whitespace"],
                ["on", "word"],
                [" ", "whitespace"],
                ["uusi", "word"],
                [".", "punctuation"],
            ],
        );
    });

    it("tokenizes bare placeholders, colon-inflected placeholders, and hyphenated compounds", () => {
        const opts = { ignoreDot: false, recognizeOpaqueTokens: true };

        assert.deepEqual(
            tokenize("Tämä \uFFFC:n osa on \uFFFC.", opts).map((t) => [t.text, t.type]),
            [
                ["Tämä", "word"],
                [" ", "whitespace"],
                ["\uFFFC:n", "opaque"],
                [" ", "whitespace"],
                ["osa", "word"],
                [" ", "whitespace"],
                ["on", "word"],
                [" ", "whitespace"],
                ["\uFFFC", "opaque"],
                [".", "punctuation"],
            ],
        );

        // Colon followed by whitespace stays separate punctuation
        assert.deepEqual(
            tokenize("Kohta \uFFFC: seuraavaksi", opts).map((t) => [t.text, t.type]),
            [
                ["Kohta", "word"],
                [" ", "whitespace"],
                ["\uFFFC", "opaque"],
                [":", "punctuation"],
                [" ", "whitespace"],
                ["seuraavaksi", "word"],
            ],
        );

        // Hyphenated compound keeps -malli as a spell-checkable word
        assert.deepEqual(
            tokenize("\uFFFC-malli", opts).map((t) => [t.text, t.type]),
            [
                ["\uFFFC", "opaque"],
                ["-malli", "word"],
            ],
        );
    });

    it("does not split sentences on colon-inflected opaque tokens and handles them in spell/analyze", () => {
        const { morVfst } = loadTestDictionary();
        const voikko = new Voikko(morVfst, {
            recognizeOpaqueTokens: true,
        });

        // Sentence splitter keeps "\uFFFC:n" inside one sentence
        const text = "Kohdan \uFFFC:n nimi on \uFFFC:ssa. Toinen lause.";
        const sents = voikko.sentences(text);
        assert.equal(sents.length, 2);
        assert.equal(sents[0]!.text, "Kohdan \uFFFC:n nimi on \uFFFC:ssa. ");
        assert.equal(sents[0]!.nextStartType, "probable");
        assert.equal(sents[1]!.text, "Toinen lause.");

        // spell() directly validates bare placeholders and colon-attached Finnish suffixes
        assert.equal(voikko.spell("\uFFFC"), true);
        assert.equal(voikko.spell("\uFFFC:n"), true);
        assert.equal(voikko.spell("\uFFFC:ssa"), true);
        assert.equal(voikko.spell("\uFFFC:ssä"), true);
        assert.equal(voikko.spell("\uFFFC:aan"), true);
        assert.equal(voikko.spell("\uFFFC:ään"), true);
        assert.equal(voikko.spell("\uFFFC:lle"), true);
        assert.equal(voikko.spell("\uFFFC:ksi"), true);
        assert.equal(voikko.spell("\uFFFC:N"), true);
        assert.equal(voikko.spell("\uFFFC:llle"), false);
        assert.equal(voikko.spell("\uFFFC:sssa"), false);
        assert.equal(voikko.spell("\uFFFC:xyz"), false);
        assert.equal(voikko.spell("\uFFFC:Ssa"), false);
        assert.equal(voikko.spell("\uFFFC:"), false);
        assert.equal(voikko.spell("\uFFFCfoo"), false);

        // Compound trailing word after opaque placeholder spells properly
        assert.equal(voikko.spell("-malli"), true);

        // analyze() directly analyzes opaque suffixes and returns [] for bare placeholders
        assert.deepEqual(voikko.analyze("\uFFFC"), []);
        assert.deepEqual(voikko.analyze("\uFFFC:"), []);
        assert.deepEqual(voikko.analyze("\uFFFCfoo"), []);
        const ssaAnalyses = voikko.analyze("\uFFFC:ssa");
        assert.ok(ssaAnalyses.some((a) => a.SIJAMUOTO === "sisaolento"));

        // Context-aware spellToken handles abbreviations with adjacent dot
        const tokens = voikko.tokens("Tämä on esim. \uFFFC:ssa ja \uFFFC:llle.");
        const esimIdx = tokens.findIndex((tok) => tok.text === "esim");
        const okOpaqueIdx = tokens.findIndex((tok) => tok.text === "\uFFFC:ssa");
        const badOpaqueIdx = tokens.findIndex((tok) => tok.text === "\uFFFC:llle");
        assert.equal(voikko.spell("esim"), false);
        assert.equal(voikko.spellToken(tokens, esimIdx), true);
        assert.equal(voikko.spellToken(tokens, okOpaqueIdx), true);
        assert.equal(voikko.spellToken(tokens, badOpaqueIdx), false);

        // When disabled, U+FFFC is not treated as a valid opaque token
        const voikkoDisabled = new Voikko(voikko.transducer);
        assert.equal(voikkoDisabled.spell("\uFFFC"), false);
        assert.equal(voikkoDisabled.spell("\uFFFC:ssa"), false);
        assert.deepEqual(voikkoDisabled.analyze("\uFFFC:ssa"), []);
    });

    it("grammar-checks sentences containing opaque placeholders cleanly while catching real errors", () => {
        const { morVfst, autocorrVfst } = loadTestDictionary();
        const voikko = new Voikko(morVfst, {
            autocorrVfst,
            recognizeOpaqueTokens: true,
        });

        // Clean sentences with bare, colon-inflected, and hyphenated placeholders produce 0 errors
        const cleanSentences = [
            "\uFFFC on hyvä.",
            "\uFFFC Kissa on eläin.",
            "\uFFFC:n nimi on tuttu.",
            "\uFFFC-malli on valmis.",
            "Hän osti \uFFFC-mallin.",
            "Kohdan \uFFFC:n nimi on \uFFFC:ssa. Toinen lause on tässä.",
            "Tässä tapauksessa \uFFFC.",
            "Näin ollen \uFFFC.",
            "Vertaillaan \uFFFC \uFFFC keskenään.",
            "Hän sanoi \"\uFFFC on hyvä\" ja hymyili.",
            "1) \uFFFC on totta.",
            "\uFFFC",
        ];
        for (const s of cleanSentences) {
            assert.deepEqual(
                voikko.grammarErrors(s),
                [],
                `Expected 0 grammar errors for "${s}"`,
            );
        }

        // Capitalization errors around opaque placeholders
        const midCap = voikko.grammarErrors("\uFFFC on Kissa.");
        assert.equal(midCap.length, 1);
        assert.equal(midCap[0]!.code, "write_first_lowercase");
        assert.equal(midCap[0]!.start, 5);
        assert.equal(midCap[0]!.length, 5);
        assert.deepEqual(midCap[0]!.suggestions, ["kissa"]);

        // Colon-inflected leading opaque is a noun phrase, so the next word must be lowercase
        const afterInflectedOpaque = voikko.grammarErrors("\uFFFC:n Kissa on eläin.");
        assert.equal(afterInflectedOpaque.length, 1);
        assert.equal(afterInflectedOpaque[0]!.code, "write_first_lowercase");
        assert.deepEqual(afterInflectedOpaque[0]!.suggestions, ["kissa"]);

        // Bare leading opaque allows a capitalized next word, but still checks subsequent words
        const afterBareLead = voikko.grammarErrors("\uFFFC Kissa On eläin.");
        assert.equal(afterBareLead.length, 1);
        assert.equal(afterBareLead[0]!.code, "write_first_lowercase");
        assert.deepEqual(afterBareLead[0]!.suggestions, ["on"]);

        const afterOpaqueDot = voikko.grammarErrors("\uFFFC. kissa istuu.");
        assert.equal(afterOpaqueDot.length, 1);
        assert.equal(afterOpaqueDot[0]!.code, "write_first_uppercase");
        assert.deepEqual(afterOpaqueDot[0]!.suggestions, ["Kissa"]);

        const afterSentenceWithOpaque = voikko.grammarErrors("Jos \uFFFC. kissa istuu.");
        assert.equal(afterSentenceWithOpaque.length, 1);
        assert.equal(afterSentenceWithOpaque[0]!.code, "write_first_uppercase");
        assert.deepEqual(afterSentenceWithOpaque[0]!.suggestions, ["Kissa"]);

        // Bare opaque after colon/dash preserves possibleSentenceStart onto the next word
        assert.deepEqual(voikko.grammarErrors("Huomio: \uFFFC Kissa istuu."), []);
        assert.deepEqual(
            voikko.grammarErrors("Pituus on välillä \uFFFC–\uFFFC Silloin se riittää."),
            [],
        );
        // Subsequent capitalized words after the sentence-starting word are still caught
        const afterSentenceStartWord = voikko.grammarErrors("Huomio: \uFFFC Kissa Istuu.");
        assert.equal(afterSentenceStartWord.length, 1);
        assert.equal(afterSentenceStartWord[0]!.code, "write_first_lowercase");
        assert.deepEqual(afterSentenceStartWord[0]!.suggestions, ["istuu"]);

        // Colon-inflected opaque after colon consumes possibleSentenceStart as a nominal word
        const afterColonInflected = voikko.grammarErrors("Tässä on: \uFFFC:n Kissa.");
        assert.equal(afterColonInflected.length, 1);
        assert.equal(afterColonInflected[0]!.code, "write_first_lowercase");
        assert.deepEqual(afterColonInflected[0]!.suggestions, ["kissa"]);

        // Bare leading opaque in DONT_CARE contexts (bulleted lists / dash prefix / tabs)
        // accepts a capitalized following word while still checking later words
        assert.deepEqual(voikko.grammarErrors("- \uFFFC Kissa on eläin."), []);
        const voikkoBullet = new Voikko(voikko.transducer, {
            autocorrVfst,
            recognizeOpaqueTokens: true,
            acceptBulletedListsInGc: true,
        });
        assert.deepEqual(voikkoBullet.grammarErrors("\uFFFC Kissa on eläin."), []);
        const bulletLaterErr = voikkoBullet.grammarErrors("\uFFFC Kissa On eläin.");
        assert.equal(bulletLaterErr.length, 1);
        assert.equal(bulletLaterErr[0]!.code, "write_first_lowercase");
        assert.deepEqual(bulletLaterErr[0]!.suggestions, ["on"]);

        // Stray closing parenthesis right after opaque is not mistaken for list item "a)"
        const strayParen = voikko.grammarErrors("Tämä on \uFFFC).");
        assert.equal(strayParen.length, 1);
        assert.equal(strayParen[0]!.code, "misplaced_closing_parenthesis");

        // Colon-inflected opaque is nominal, so missing main verb is still detected
        const missingVerb = voikko.grammarErrors("Minä juoksema \uFFFC:ssa nopeasti.");
        assert.equal(missingVerb.length, 1);
        assert.equal(missingVerb[0]!.code, "missing_main_verb");

        // Punctuation, spacing, repeating word, verb, and sidesana errors still detected accurately
        const extraSpace = voikko.grammarErrors("Kissa  istuu \uFFFC:ssa.");
        assert.equal(extraSpace.length, 1);
        assert.equal(extraSpace[0]!.code, "extra_whitespace");
        assert.equal(extraSpace[0]!.start, 5);

        const spaceComma = voikko.grammarErrors("Kissa on \uFFFC:ssa , ja koira juoksee.");
        assert.equal(spaceComma.length, 1);
        assert.equal(spaceComma[0]!.code, "space_before_punctuation");

        const repWord = voikko.grammarErrors("Kissa juoksi juoksi \uFFFC:n luo.");
        assert.equal(repWord.length, 1);
        assert.equal(repWord[0]!.code, "repeating_word");

        const negVerb = voikko.grammarErrors("Minä en juoksen \uFFFC:n luo.");
        assert.equal(negVerb.length, 1);
        assert.equal(negVerb[0]!.code, "negative_verb_mismatch");

        const infVerb = voikko.grammarErrors("Pertti jaksaa tekemään \uFFFC:n.");
        assert.equal(infVerb.length, 1);
        assert.equal(infVerb[0]!.code, "a_infinitive_required");

        const sidesana = voikko.grammarErrors("Hän haluaa \uFFFC:n ja.");
        assert.equal(sidesana.length, 1);
        assert.equal(sidesana[0]!.code, "misplaced_sidesana");

        const missingDot = voikko.grammarErrors("Kissa on \uFFFC:ssa");
        assert.equal(missingDot.length, 1);
        assert.equal(missingDot[0]!.code, "terminating_punctuation_missing");
        assert.equal(missingDot[0]!.start, 9);
        assert.equal(missingDot[0]!.length, 5);

        // Autocorrect matches around opaque placeholders preserve exact UTF-16 spans
        if (autocorrVfst !== null) {
            const acStart = voikko.grammarErrors("Se on vaan \uFFFC.");
            assert.equal(acStart.length, 1);
            assert.equal(acStart[0]!.code, "invalid_spelling");
            assert.equal(acStart[0]!.start, 0);
            assert.equal(acStart[0]!.length, 10);
            assert.deepEqual(acStart[0]!.suggestions, ["Se on vain"]);

            const acMidText = "On \uFFFC:n takia joten kuten vaikeaa.";
            const acMid = voikko.grammarErrors(acMidText);
            assert.equal(acMid.length, 1);
            assert.equal(acMid[0]!.code, "invalid_spelling");
            assert.equal(
                acMidText.slice(acMid[0]!.start, acMid[0]!.start + acMid[0]!.length),
                "joten kuten",
            );
            assert.deepEqual(acMid[0]!.suggestions, ["jotenkuten"]);
        }

        // Disabled by default: upstream behavior treats U+FFFC as unknown
        const voikkoDefault = new Voikko(voikko.transducer, { autocorrVfst });
        const disabledErrs = voikkoDefault.grammarErrors("\uFFFC on hyvä.");
        assert.equal(disabledErrs.length, 1);
        assert.equal(disabledErrs[0]!.code, "write_first_uppercase");
    });
});

describe("opt-in extensions: dotted list markers, grammar error filters, and SharedArrayBuffer", () => {
    it("recognizes dotted list markers (a.), i.), iii.), II.), 1.)) when enabled while catching real stray parens", () => {
        const { morVfst } = loadTestDictionary();
        const voikkoDefault = new Voikko(morVfst);

        // Upstream default flags dotted list marker closing parens
        assert.ok(
            voikkoDefault
                .grammarErrors("a.) Luettelossa voi sulkumerkkiä käyttää näin.")
                .some((e) => e.code === "misplaced_closing_parenthesis"),
        );

        // Opt-in accepts dotted list markers across letters, Roman numerals, and numbers
        const voikkoDotted = new Voikko(voikkoDefault.transducer, {
            acceptDottedListMarkersInGc: true,
        });
        const validDotted = [
            "a.) Luettelossa voi sulkumerkkiä käyttää näin.",
            "b.) Luettelossa voi sulkumerkkiä käyttää näin.",
            "i.) Luettelossa voi sulkumerkkiä käyttää näin.",
            "ii.) Luettelossa voi sulkumerkkiä käyttää näin.",
            "iii.) Luettelossa voi sulkumerkkiä käyttää näin.",
            "A.) Luettelossa voi sulkumerkkiä käyttää näin.",
            "II.) Luettelossa voi sulkumerkkiä käyttää näin.",
            "1.) Luettelossa voi sulkumerkkiä käyttää näin.",
            "1.2.) Luettelossa voi sulkumerkkiä käyttää näin.",
            "Sulkumerkkiä voi käyttää a.) luettelossa ja b.) joskus muulloinkin.",
        ];
        for (const s of validDotted) {
            assert.deepEqual(
                voikkoDotted.grammarErrors(s),
                [],
                `Expected 0 grammar errors for "${s}"`,
            );
        }

        // Real stray closing parentheses are still caught
        const stray = voikkoDotted.grammarErrors("Kissa on eläin.) Koira juoksee.");
        assert.ok(stray.some((e) => e.code === "misplaced_closing_parenthesis"));
    });

    it("filters disabledErrorCodes cleanly in grammarErrors()", () => {
        const { morVfst } = loadTestDictionary();
        const voikko = new Voikko(morVfst);
        const text = "Minä juoksema  nopeasti.";
        const allErrs = voikko.grammarErrors(text);
        assert.ok(allErrs.some((e) => e.code === "extra_whitespace"));
        assert.ok(allErrs.some((e) => e.code === "missing_main_verb"));

        const filtered = voikko.grammarErrors(text, {
            language: "fi",
            disabledErrorCodes: ["missing_main_verb"],
        });
        assert.equal(filtered.length, 1);
        assert.equal(filtered[0]!.code, "extra_whitespace");

        const filteredSet = voikko.grammarErrors(text, {
            disabledErrorCodes: new Set(["missing_main_verb", "extra_whitespace"]),
        });
        assert.equal(filteredSet.length, 0);
    });

    it("supports SharedArrayBuffer-backed transducer sharing via toSharedData()", () => {
        const { morVfst } = loadTestDictionary();
        const v1 = new Voikko(morVfst);
        const shared = v1.transducer.toSharedData({ precomputeLookahead: true });
        assert.ok(shared.symIn.buffer instanceof SharedArrayBuffer);
        assert.ok(shared.maskLo?.buffer instanceof SharedArrayBuffer);

        const v2 = new Voikko(shared);
        assert.equal(v2.spell("kissa"), true);
        assert.equal(v2.spell("kisssa"), false);
        assert.deepEqual(v2.analyze("talossakaan"), v1.analyze("talossakaan"));
        assert.deepEqual(
            v2.grammarErrors("Minä en juoksen kotiin."),
            v1.grammarErrors("Minä en juoksen kotiin."),
        );
    });
});
