/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/morphology/Analysis.hpp, src/morphology/Analysis.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2009
 * the Initial Developer. All Rights Reserved.
 */

export type AnalysisKey =
	| "BASEFORM"
	| "CLASS"
	| "COMPARISON"
	| "FOCUS"
	| "FSTOUTPUT"
	| "KYSYMYSLIITE"
	| "MALAGA_VAPAA_JALKIOSA"
	| "MOOD"
	| "NEGATIVE"
	| "NUMBER"
	| "PARTICIPLE"
	| "PERSON"
	| "POSSESSIVE"
	| "POSSIBLE_GEOGRAPHICAL_NAME"
	| "REQUIRE_FOLLOWING_VERB"
	| "SIJAMUOTO"
	| "STRUCTURE"
	| "TENSE"
	| "WEIGHT"
	| "WORDBASES"
	| "WORDIDS";

export type Analysis = Partial<Record<AnalysisKey, string>>;

/**
 * Adds an attribute only if not already set (matching C++ std::map::insert semantics).
 */
export function addAnalysisAttribute(analysis: Analysis, key: AnalysisKey, value: string): void {
	if (analysis[key] === undefined) {
		analysis[key] = value;
	}
}
