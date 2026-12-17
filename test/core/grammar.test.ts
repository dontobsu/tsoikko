/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	getGrammarErrorShortDescription,
	GrammarErrorCode,
	Voikko,
} from "../../packages/core/src/index.ts";
import { loadTestDictionary } from "../helpers/dict.ts";

describe("core grammar checker (grammarErrors)", () => {
	it("returns localized Finnish and English short descriptions for all 18 error codes", () => {
		for (let code = 1; code <= 18; code++) {
			const fi = getGrammarErrorShortDescription(code, "fi");
			const en = getGrammarErrorShortDescription(code, "en");
			assert.notEqual(fi, "Tuntematon virhe", `missing fi description for ${code}`);
			assert.notEqual(en, "Unknown error", `missing en description for ${code}`);
			assert.notEqual(fi, en, `fi and en descriptions identical for ${code}`);
		}
		assert.equal(getGrammarErrorShortDescription(999, "fi"), "Tuntematon virhe");
		assert.equal(getGrammarErrorShortDescription(999, "en"), "Unknown error");
		assert.equal(
			getGrammarErrorShortDescription(GrammarErrorCode.EXTRA_WHITESPACE, "fi-FI"),
			"Poista ylimääräinen väli.",
		);
	});

	it("checks multi-paragraph text with accurate offsets, option toggles, and no-autocorr fallback", () => {
		const { morVfst: morBytes, autocorrVfst } = loadTestDictionary();
		const autocorrBytes = autocorrVfst ?? undefined;

		const voikko = new Voikko({
			morVfst: morBytes,
			autocorrVfst: autocorrBytes,
		});

		// Multi-paragraph checking with blank line between paragraphs
		const multiPara =
			"Kissa ja koira ovat karvaisia.\n\nLause , jossa on pilkku.\nToinen  virke on tässä.";
		const errs = voikko.grammarErrors(multiPara, "en");
		assert.equal(errs.length, 2);
		assert.equal(errs[0]!.errorCode, GrammarErrorCode.SPACE_BEFORE_PUNCTUATION);
		assert.equal(errs[0]!.startPos, "Kissa ja koira ovat karvaisia.\n\nLause".length);
		assert.equal(errs[0]!.errorLen, 2);
		assert.deepEqual(errs[0]!.suggestions, [","]);
		assert.equal(errs[0]!.shortDescription, "Remove space before punctuation.");

		assert.equal(errs[1]!.errorCode, GrammarErrorCode.EXTRA_WHITESPACE);
		assert.equal(
			errs[1]!.startPos,
			"Kissa ja koira ovat karvaisia.\n\nLause , jossa on pilkku.\nToinen".length,
		);
		assert.equal(errs[1]!.errorLen, 2);
		assert.deepEqual(errs[1]!.suggestions, [" "]);

		// Cache invalidates properly when GC options toggle
		assert.equal(voikko.grammarErrors("Hieno otsikko").length, 1);
		voikko.setAcceptTitlesInGc(true);
		assert.equal(voikko.grammarErrors("Hieno otsikko").length, 0);
		voikko.setAcceptTitlesInGc(false);
		assert.equal(voikko.grammarErrors("Hieno otsikko").length, 1);

		// Unfinished paragraph with trailing space
		voikko.setAcceptUnfinishedParagraphsInGc(true);
		assert.equal(voikko.grammarErrors("Seuraava sana puuttuu ").length, 0);
		voikko.setAcceptUnfinishedParagraphsInGc(false);

		// Supplementary Unicode (UTF-16 surrogate pairs) preserve exact UTF-16 offsets
		const withEmoji = "😀 Lause  kaksi.";
		const emojiErrs = voikko.grammarErrors(withEmoji);
		const spaceErr = emojiErrs.find(
			(e) => e.errorCode === GrammarErrorCode.EXTRA_WHITESPACE,
		);
		assert.ok(spaceErr);
		assert.equal(
			withEmoji.slice(spaceErr.startPos, spaceErr.startPos + spaceErr.errorLen),
			"  ",
		);

		if (autocorrBytes !== undefined) {
			const emojiAc = "😀 Se oli joten  kuten.";
			const acErrs = voikko.grammarErrors(emojiAc);
			const acErr = acErrs.find(
				(e) => e.errorCode === GrammarErrorCode.INVALID_SPELLING,
			);
			assert.ok(acErr);
			assert.equal(
				emojiAc.slice(acErr.startPos, acErr.startPos + acErr.errorLen),
				"joten  kuten",
			);
			assert.deepEqual(acErr.suggestions, ["jotenkuten"]);
		}

		// Works cleanly without autocorr.vfst (structural rules still run)
		const voikkoNoAc = new Voikko(morBytes);
		const noAcErrs = voikkoNoAc.grammarErrors(
			"Se oli joten  kuten, ja minä en juoksen.",
		);
		assert.ok(
			!noAcErrs.some((e) => e.errorCode === GrammarErrorCode.INVALID_SPELLING),
		);
		assert.ok(
			noAcErrs.some((e) => e.errorCode === GrammarErrorCode.EXTRA_WHITESPACE),
		);
		assert.ok(
			noAcErrs.some(
				(e) => e.errorCode === GrammarErrorCode.NEGATIVE_VERB_MISMATCH,
			),
		);
	});
});
