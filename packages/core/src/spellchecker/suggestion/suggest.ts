/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/spellchecker/suggestions.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2006 - 2010
 * the Initial Developer. All Rights Reserved.
 */

import { voikkoCsetReformat, voikkoNormalise } from "../../character/charset.ts";
import { isUpperCode } from "../../character/simple-char.ts";
import {
	CaseType,
	LIBVOIKKO_MAX_WORD_CHARS,
	voikkoCasetype,
	voikkoSetCase,
} from "../../utils/case.ts";
import type { VoikkoRuntimeOptions } from "../types.ts";
import type { SuggestionGenerator } from "./generators.ts";
import { SuggestionStatus } from "./status.ts";

const MAX_SUGGESTIONS = 5;

export function voikkoSuggest(
	generator: SuggestionGenerator,
	options: VoikkoRuntimeOptions,
	word: string,
): string[] {
	if (word.length <= 1 || word.length > LIBVOIKKO_MAX_WORD_CHARS) {
		return [];
	}

	let nword = voikkoNormalise(word);
	let wlen = nword.length;
	let addDots = false;

	if (options.ignoreDot) {
		if (wlen === 2) {
			return [];
		}
		if (nword[wlen - 1] === ".") {
			nword = nword.slice(0, wlen - 1);
			wlen--;
			addDots = true;
		}
	}

	const status = new SuggestionStatus(nword, MAX_SUGGESTIONS * 3);
	generator.generate(status);

	if (status.getSuggestionCount() === 0) {
		return [];
	}

	status.sortSuggestions();

	const originalSuggestions = status.getSuggestions();
	const returnedCount = Math.min(MAX_SUGGESTIONS, originalSuggestions.length);
	const suggestions: string[] = [];
	for (let i = 0; i < returnedCount; i++) {
		const s = originalSuggestions[i]!.word;
		if (addDots && s[s.length - 1] !== ".") {
			suggestions.push(s + ".");
		} else {
			suggestions.push(s);
		}
	}

	// Change the character case to match the original word
	const origCase = voikkoCasetype(nword, wlen);
	if (
		origCase === CaseType.FIRST_UPPER ||
		(origCase === CaseType.COMPLEX && wlen > 0 && isUpperCode(nword.charCodeAt(0)))
	) {
		for (let i = 0; i < suggestions.length; i++) {
			const s = suggestions[i]!;
			if (voikkoCasetype(s) === CaseType.ALL_LOWER) {
				suggestions[i] = voikkoSetCase(CaseType.FIRST_UPPER, s);
			}
		}
	}
	if (origCase === CaseType.ALL_UPPER && options.acceptAllUppercase) {
		for (let i = 0; i < suggestions.length; i++) {
			suggestions[i] = voikkoSetCase(CaseType.ALL_UPPER, suggestions[i]!);
		}
	}

	// Undo character set normalisation
	for (let i = 0; i < suggestions.length; i++) {
		suggestions[i] = voikkoCsetReformat(word, wlen, suggestions[i]!);
	}

	return suggestions;
}
