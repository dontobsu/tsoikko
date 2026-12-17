/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/grammar/Token.hpp, Sentence.hpp, Paragraph.hpp, GcCache.cpp).
 * Original Code Copyright (C) 2008 - 2012 Harri Pitkänen <hatapitk@iki.fi>.
 */

import type { SentenceTypeValue } from "../sentence/sentence.ts";
import type { TokenTypeValue } from "../tokenizer/tokenizer.ts";
import type { RawGrammarError } from "./error.ts";

export const FollowingVerbType = {
	NONE: 0,
	A_INFINITIVE: 1,
	MA_INFINITIVE: 2,
} as const;

export type FollowingVerbTypeValue =
	(typeof FollowingVerbType)[keyof typeof FollowingVerbType];

export const MAX_TOKENS_IN_SENTENCE = 500;
export const MAX_SENTENCES_IN_PARAGRAPH = 200;

export interface GrammarToken {
	type: TokenTypeValue;
	str: string;
	tokenlen: number;
	pos: number;
	isValidWord: boolean;
	firstLetterLcase: boolean;
	possibleSentenceStart: boolean;
	isGeographicalNameInGenitive: boolean;
	possibleGeographicalName: boolean;
	possibleMainVerb: boolean;
	isMainVerb: boolean;
	isVerbNegative: boolean;
	isPositiveVerb: boolean;
	isConjunction: boolean;
	possibleConjunction: boolean;
	requireFollowingVerb: FollowingVerbTypeValue;
	verbFollowerType: FollowingVerbTypeValue;
}

export interface GrammarSentence {
	type: SentenceTypeValue;
	pos: number;
	tokens: GrammarToken[];
}

export interface GrammarParagraph {
	sentences: GrammarSentence[];
}

export type AppendGrammarError = (error: RawGrammarError) => void;

/**
 * Inserts a grammar error into a sorted error array while preserving
 * insertion order for equal `startPos` values (matching `GcCache::appendError`).
 */
export function appendSortedGrammarError(
	errors: RawGrammarError[],
	entry: RawGrammarError,
): void {
	const len = errors.length;
	if (len === 0 || errors[len - 1]!.startPos <= entry.startPos) {
		errors.push(entry);
		return;
	}
	let idx = len - 1;
	while (idx > 0 && errors[idx - 1]!.startPos > entry.startPos) {
		idx--;
	}
	errors.splice(idx, 0, entry);
}
