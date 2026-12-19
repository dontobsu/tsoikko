/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	getGrammarErrorDescription,
	type GrammarErrorCode,
	Voikko,
} from "../../packages/core/src/index.ts";
import { loadTestDictionary } from "../helpers/dict.ts";

const ALL_ERROR_CODES: readonly GrammarErrorCode[] = [
	"invalid_spelling",
	"extra_whitespace",
	"space_before_punctuation",
	"extra_comma",
	"invalid_sentence_starter",
	"write_first_lowercase",
	"write_first_uppercase",
	"repeating_word",
	"terminating_punctuation_missing",
	"invalid_punctuation_at_end_of_quotation",
	"foreign_quotation_mark",
	"misplaced_closing_parenthesis",
	"negative_verb_mismatch",
	"a_infinitive_required",
	"ma_infinitive_required",
	"misplaced_sidesana",
	"missing_main_verb",
	"extra_main_verb",
];

describe("core grammar checker (grammarErrors)", () => {
	it("returns localized Finnish and English descriptions for all 18 error codes", () => {
		for (const code of ALL_ERROR_CODES) {
			const fi = getGrammarErrorDescription(code, "fi");
			const en = getGrammarErrorDescription(code, "en");
			assert.ok(fi.length > 0, `missing fi description for ${code}`);
			assert.ok(en.length > 0, `missing en description for ${code}`);
			assert.notEqual(fi, en, `fi and en descriptions identical for ${code}`);
		}
		assert.equal(
			getGrammarErrorDescription("extra_whitespace", "fi-FI"),
			"Poista ylimääräinen väli.",
		);
	});

	it("checks multi-paragraph text with accurate offsets, immutable options, and no-autocorr fallback", () => {
		const { morVfst: morBytes, autocorrVfst } = loadTestDictionary();
		const autocorrBytes = autocorrVfst ?? undefined;

		const voikko = new Voikko(morBytes, {
			autocorrVfst: autocorrBytes,
		});

		// Multi-paragraph checking with blank line between paragraphs
		const multiPara =
			"Kissa ja koira ovat karvaisia.\n\nLause , jossa on pilkku.\nToinen  virke on tässä.";
		const errs = voikko.grammarErrors(multiPara, { language: "en" });
		assert.equal(errs.length, 2);
		assert.equal(errs[0]!.code, "space_before_punctuation");
		assert.equal(errs[0]!.start, "Kissa ja koira ovat karvaisia.\n\nLause".length);
		assert.equal(errs[0]!.length, 2);
		assert.deepEqual(errs[0]!.suggestions, [","]);
		assert.equal(errs[0]!.description, "Remove space before punctuation.");

		assert.equal(errs[1]!.code, "extra_whitespace");
		assert.equal(
			errs[1]!.start,
			"Kissa ja koira ovat karvaisia.\n\nLause , jossa on pilkku.\nToinen".length,
		);
		assert.equal(errs[1]!.length, 2);
		assert.deepEqual(errs[1]!.suggestions, [" "]);

		// Immutable GC options over a shared transducer
		assert.equal(voikko.grammarErrors("Hieno otsikko").length, 1);
		const voikkoTitles = new Voikko(voikko.transducer, {
			autocorrVfst: autocorrBytes,
			acceptTitlesInGc: true,
		});
		assert.equal(voikkoTitles.grammarErrors("Hieno otsikko").length, 0);

		const voikkoUnfinished = new Voikko(voikko.transducer, {
			autocorrVfst: autocorrBytes,
			acceptUnfinishedParagraphsInGc: true,
		});
		assert.equal(voikkoUnfinished.grammarErrors("Seuraava sana puuttuu ").length, 0);

		// Supplementary Unicode (UTF-16 surrogate pairs) preserve exact UTF-16 offsets
		const withEmoji = "😀 Lause  kaksi.";
		const emojiErrs = voikko.grammarErrors(withEmoji);
		const spaceErr = emojiErrs.find((e) => e.code === "extra_whitespace");
		assert.ok(spaceErr);
		assert.equal(
			withEmoji.slice(spaceErr.start, spaceErr.start + spaceErr.length),
			"  ",
		);

		if (autocorrBytes !== undefined) {
			const emojiAc = "😀 Se oli joten  kuten.";
			const acErrs = voikko.grammarErrors(emojiAc);
			const acErr = acErrs.find((e) => e.code === "invalid_spelling");
			assert.ok(acErr);
			assert.equal(
				emojiAc.slice(acErr.start, acErr.start + acErr.length),
				"joten  kuten",
			);
			assert.deepEqual(acErr.suggestions, ["jotenkuten"]);
		}

		// Works cleanly without autocorr.vfst (structural rules still run)
		const voikkoNoAc = new Voikko(morBytes);
		const noAcErrs = voikkoNoAc.grammarErrors(
			"Se oli joten  kuten, ja minä en juoksen.",
		);
		assert.ok(!noAcErrs.some((e) => e.code === "invalid_spelling"));
		assert.ok(noAcErrs.some((e) => e.code === "extra_whitespace"));
		assert.ok(noAcErrs.some((e) => e.code === "negative_verb_mismatch"));
	});
});
