/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/grammar/FinnishAnalysis.cpp).
 * Original Code Copyright (C) 2008 - 2011 Harri Pitkänen <hatapitk@iki.fi>.
 */

import type { FinnishVfstAnalyzer } from "../morphology/finnish-vfst-analyzer.ts";
import {
	nextSentence,
	type SentenceOptions,
	SentenceType,
	type SentenceTypeValue,
} from "../sentence/sentence.ts";
import type { Speller } from "../spellchecker/types.ts";
import {
	nextTokenParts,
	type TokenizerOptions,
	TokenType,
	type TokenTypeValue,
} from "../tokenizer/tokenizer.ts";
import type { CacheStore } from "../utils/cache.ts";
import { CaseType, voikkoSetCase } from "../utils/case.ts";
import {
	FollowingVerbType,
	type FollowingVerbTypeValue,
	type GrammarParagraph,
	type GrammarSentence,
	type GrammarToken,
	MAX_SENTENCES_IN_PARAGRAPH,
	MAX_TOKENS_IN_SENTENCE,
} from "./types.ts";

function stripSoftHyphens(word: string): string {
	if (word.indexOf("\u00ad") === -1) {
		return word;
	}
	let out = "";
	for (let i = 0; i < word.length; i++) {
		if (word.charCodeAt(i) !== 0x00ad) {
			out += word[i]!;
		}
	}
	return out;
}

function isPossibleSentenceSeparatorCode(c: number): boolean {
	return (
		c === 0x2e || // '.'
		c === 0x3a || // ':'
		c === 0x2026 || // '…'
		c === 0x2013 || // '–'
		c === 0x2014 // '—'
	);
}

const BIT_VALID_WORD = 1 << 0;
const BIT_FIRST_LETTER_LCASE = 1 << 1;
const BIT_GEO_GENITIVE = 1 << 2;
const BIT_POSSIBLE_GEO = 1 << 3;
const BIT_POSSIBLE_MAIN_VERB = 1 << 4;
const BIT_IS_MAIN_VERB = 1 << 5;
const BIT_IS_VERB_NEGATIVE = 1 << 6;
const BIT_IS_POSITIVE_VERB = 1 << 7;
const BIT_IS_CONJUNCTION = 1 << 8;
const BIT_POSSIBLE_CONJUNCTION = 1 << 9;
const REQ_VERB_SHIFT = 10;
const FOLLOWER_VERB_SHIFT = 12;

function packTokenFlags(token: GrammarToken): number {
	return (
		(token.isValidWord ? BIT_VALID_WORD : 0) |
		(token.firstLetterLcase ? BIT_FIRST_LETTER_LCASE : 0) |
		(token.isGeographicalNameInGenitive ? BIT_GEO_GENITIVE : 0) |
		(token.possibleGeographicalName ? BIT_POSSIBLE_GEO : 0) |
		(token.possibleMainVerb ? BIT_POSSIBLE_MAIN_VERB : 0) |
		(token.isMainVerb ? BIT_IS_MAIN_VERB : 0) |
		(token.isVerbNegative ? BIT_IS_VERB_NEGATIVE : 0) |
		(token.isPositiveVerb ? BIT_IS_POSITIVE_VERB : 0) |
		(token.isConjunction ? BIT_IS_CONJUNCTION : 0) |
		(token.possibleConjunction ? BIT_POSSIBLE_CONJUNCTION : 0) |
		(token.requireFollowingVerb << REQ_VERB_SHIFT) |
		(token.verbFollowerType << FOLLOWER_VERB_SHIFT)
	);
}

function unpackTokenFlags(token: GrammarToken, flags: number): void {
	token.possibleSentenceStart = false;
	token.isValidWord = (flags & BIT_VALID_WORD) !== 0;
	token.firstLetterLcase = (flags & BIT_FIRST_LETTER_LCASE) !== 0;
	token.isGeographicalNameInGenitive = (flags & BIT_GEO_GENITIVE) !== 0;
	token.possibleGeographicalName = (flags & BIT_POSSIBLE_GEO) !== 0;
	token.possibleMainVerb = (flags & BIT_POSSIBLE_MAIN_VERB) !== 0;
	token.isMainVerb = (flags & BIT_IS_MAIN_VERB) !== 0;
	token.isVerbNegative = (flags & BIT_IS_VERB_NEGATIVE) !== 0;
	token.isPositiveVerb = (flags & BIT_IS_POSITIVE_VERB) !== 0;
	token.isConjunction = (flags & BIT_IS_CONJUNCTION) !== 0;
	token.possibleConjunction = (flags & BIT_POSSIBLE_CONJUNCTION) !== 0;
	token.requireFollowingVerb = ((flags >>> REQ_VERB_SHIFT) &
		3) as FollowingVerbTypeValue;
	token.verbFollowerType = ((flags >>> FOLLOWER_VERB_SHIFT) &
		3) as FollowingVerbTypeValue;
}

export function analyseToken(
	analyzer: FinnishVfstAnalyzer,
	token: GrammarToken,
	tokenCache?: CacheStore<number> | null,
): void {
	let lowerKey: string | null = null;
	if (token.type === TokenType.WORD && tokenCache != null) {
		const cached = tokenCache.get(token.str);
		if (cached !== undefined) {
			unpackTokenFlags(token, cached);
			return;
		}
		// Only a trailing uppercase 'Ä' (0x00C4) can differ from its lowercase
		// counterpart on the `endsWith('ä')` conjunction check ("enkä"/"eikä").
		if (
			token.tokenlen > 0 &&
			token.tokenlen <= 255 &&
			token.str.charCodeAt(token.tokenlen - 1) !== 0x00c4
		) {
			const lower = voikkoSetCase(CaseType.ALL_LOWER, token.str);
			if (lower !== token.str) {
				lowerKey = lower;
				const lowerCached = tokenCache.get(lower);
				if (lowerCached !== undefined) {
					tokenCache.set(token.str, lowerCached);
					unpackTokenFlags(token, lowerCached);
					return;
				}
			}
		}
	}

	token.isValidWord = false;
	token.possibleSentenceStart = false;
	token.isGeographicalNameInGenitive = false;
	token.possibleGeographicalName = false;
	token.possibleMainVerb = false;
	token.possibleConjunction = false;
	token.isMainVerb = true;
	token.isVerbNegative = true;
	token.isPositiveVerb = true;
	token.isConjunction = true;
	token.requireFollowingVerb = FollowingVerbType.NONE;
	token.verbFollowerType = FollowingVerbType.NONE;

	if (token.type === TokenType.OPAQUE) {
		token.isValidWord = true;
		token.firstLetterLcase = false;
		token.isConjunction = false;
		token.isVerbNegative = false;
		token.isMainVerb = false;
		token.isPositiveVerb = false;
		// Bare opaque placeholders (without a colon suffix) may stand in for
		// an inline expression or clause, so allow them to satisfy the
		// missing-verb check without acting as an extra main verb.
		// Colon-inflected placeholders (e.g. "\uFFFC:n", "\uFFFC:ssa") are nominal.
		token.possibleMainVerb = token.str.indexOf(":") === -1;
		return;
	}

	if (token.type !== TokenType.WORD) {
		token.firstLetterLcase = false;
		token.isConjunction = false;
		token.isVerbNegative = false;
		token.isMainVerb = false;
		token.isPositiveVerb = false;
		return;
	}

	const wordBuffer = stripSoftHyphens(token.str);
	const analyses = analyzer.analyze(wordBuffer, false);

	token.firstLetterLcase = true;
	let verbFollowerTypeSet = false;

	for (let idx = 0; idx < analyses.length; idx++) {
		const analysis = analyses[idx]!;
		token.isValidWord = true;
		const structure = analysis.STRUCTURE;
		const wclass = analysis.CLASS;
		const mood = analysis.MOOD;
		const person = analysis.PERSON;
		const negative = analysis.NEGATIVE;
		const participle = analysis.PARTICIPLE;
		const sijamuoto = analysis.SIJAMUOTO;
		const possibleGeo = analysis.POSSIBLE_GEOGRAPHICAL_NAME;
		const reqFollowingVerb = analysis.REQUIRE_FOLLOWING_VERB;

		if (
			structure === undefined ||
			structure.length < 2 ||
			(structure.charCodeAt(1) !== 0x70 /* 'p' */ &&
				structure.charCodeAt(1) !== 0x71 /* 'q' */)
		) {
			// Word may start with a capital letter anywhere
			token.firstLetterLcase = false;
			if (wclass === "paikannimi" && sijamuoto === "omanto") {
				token.isGeographicalNameInGenitive = true;
			}
		}

		if (
			wclass === "sidesana" ||
			(wclass === "kieltosana" &&
				token.str.charCodeAt(token.tokenlen - 1) === 0x00e4) // "enkä", "etkä", "eikä" = "ja en", ...
		) {
			token.possibleConjunction = true;
		} else {
			token.isConjunction = false;
		}

		if (wclass === undefined) {
			token.isPositiveVerb = false;
			token.possibleMainVerb = true;
			token.isMainVerb = false;
			token.isVerbNegative = false;
		} else if (wclass === "kieltosana") {
			token.isPositiveVerb = false;
			token.isMainVerb = false;
		} else if (wclass === "teonsana") {
			if (
				negative !== "false" ||
				((mood === undefined || mood === "conditional") &&
					(person === undefined || person === "3"))
			) {
				// "en _lukisi_"
				token.isPositiveVerb = false;
			}
			if (
				(mood === undefined ||
					(mood !== "A-infinitive" && mood !== "E-infinitive")) &&
				negative !== "true"
			) {
				token.possibleMainVerb = true;
			}
			if (mood !== "indicative") {
				token.isMainVerb = false;
			}
			token.isVerbNegative = false;
		} else {
			token.isPositiveVerb = false;
			token.isMainVerb = false;
			token.isVerbNegative = false;
		}

		if (possibleGeo === "true") {
			token.possibleGeographicalName = true;
		}

		let requiredType: FollowingVerbTypeValue = FollowingVerbType.NONE;
		if (reqFollowingVerb === "A-infinitive") {
			requiredType = FollowingVerbType.A_INFINITIVE;
		} else if (reqFollowingVerb === "MA-infinitive") {
			requiredType = FollowingVerbType.MA_INFINITIVE;
		}
		if (requiredType === FollowingVerbType.NONE || idx === 0) {
			token.requireFollowingVerb = requiredType;
		} else if (token.requireFollowingVerb !== requiredType) {
			token.requireFollowingVerb = FollowingVerbType.NONE;
		}

		let followerType: FollowingVerbTypeValue = FollowingVerbType.NONE;
		if (mood === "A-infinitive") {
			followerType = FollowingVerbType.A_INFINITIVE;
		} else if (mood === "MA-infinitive") {
			followerType = FollowingVerbType.MA_INFINITIVE;
		}
		if (followerType !== FollowingVerbType.NONE) {
			if (!verbFollowerTypeSet) {
				token.verbFollowerType = followerType;
				verbFollowerTypeSet = true;
			} else if (token.verbFollowerType !== followerType) {
				token.verbFollowerType = FollowingVerbType.NONE;
			}
		} else if (participle === "agent" && sijamuoto === "vajanto") {
			token.verbFollowerType = FollowingVerbType.NONE;
			verbFollowerTypeSet = true;
		}
	}

	if (!token.isValidWord) {
		token.isPositiveVerb = false;
		token.isConjunction = false;
		token.isMainVerb = false;
		token.isVerbNegative = false;
	}

	if (tokenCache != null && token.tokenlen <= 255) {
		const packed = packTokenFlags(token);
		tokenCache.set(token.str, packed);
		if (lowerKey !== null) {
			tokenCache.set(lowerKey, packed);
		}
	}
}

export function analyseSentence(
	analyzer: FinnishVfstAnalyzer,
	sentenceText: string,
	sentencePos: number,
	sentenceType: SentenceTypeValue,
	tokenizerOptions: TokenizerOptions,
	tokenCache?: CacheStore<number> | null,
): GrammarSentence | null {
	const tokens: GrammarToken[] = [];
	const textlen = sentenceText.length;
	let pos = 0;
	let nextWordIsPossibleSentenceStart = false;
	const tokOut: { type: TokenTypeValue; length: number } = {
		type: TokenType.NONE,
		length: 0,
	};

	for (let i = 0; i < MAX_TOKENS_IN_SENTENCE; i++) {
		nextTokenParts(sentenceText, pos, tokenizerOptions, tokOut);
		const tt = tokOut.type;
		const tokenlen = tokOut.length;
		if (tt === TokenType.NONE) {
			return { type: sentenceType, pos: sentencePos, tokens };
		}

		const tstr = sentenceText.slice(pos, pos + tokenlen);
		const token: GrammarToken = {
			type: tt,
			str: tstr,
			tokenlen,
			pos: sentencePos + pos,
			isValidWord: false,
			firstLetterLcase: false,
			possibleSentenceStart: false,
			isGeographicalNameInGenitive: false,
			possibleGeographicalName: false,
			possibleMainVerb: false,
			isMainVerb: false,
			isVerbNegative: false,
			isPositiveVerb: false,
			isConjunction: false,
			possibleConjunction: false,
			requireFollowingVerb: FollowingVerbType.NONE,
			verbFollowerType: FollowingVerbType.NONE,
		};
		analyseToken(analyzer, token, tokenCache);

		if (nextWordIsPossibleSentenceStart) {
			if (tt === TokenType.WORD) {
				token.possibleSentenceStart = true;
				nextWordIsPossibleSentenceStart = false;
			} else if (tt === TokenType.OPAQUE) {
				token.possibleSentenceStart = true;
				// Only colon-inflected opaque tokens (e.g. "\uFFFC:n") act as a nominal
				// word consuming the sentence-start slot; bare placeholders ("\uFFFC")
				// preserve sentence-start eligibility for the immediately following word.
				if (tstr.indexOf(":") !== -1) {
					nextWordIsPossibleSentenceStart = false;
				}
			}
		} else if (
			tt === TokenType.PUNCTUATION &&
			((tokenlen === 1 && isPossibleSentenceSeparatorCode(tstr.charCodeAt(0))) ||
				tokenlen === 3)
		) {
			// . : ... may separate sentences
			nextWordIsPossibleSentenceStart = true;
		}

		tokens.push(token);
		pos += tokenlen;
		if (pos >= textlen) {
			return { type: sentenceType, pos: sentencePos, tokens };
		}
	}

	// Sentence exceeds MAX_TOKENS_IN_SENTENCE
	return null;
}

export function analyseParagraph(
	speller: Speller,
	analyzer: FinnishVfstAnalyzer,
	text: string,
	sentenceOptions?: SentenceOptions,
	tokenCache?: CacheStore<number> | null,
): GrammarParagraph | null {
	const textlen = text.length;
	if (textlen === 0) {
		return null;
	}

	const tokenizerOptions: TokenizerOptions = {
		ignoreDot: false,
		attachTrailingHyphenBeforePunctuation:
			sentenceOptions?.attachTrailingHyphenBeforePunctuation,
		recognizeOpaqueTokens: sentenceOptions?.recognizeOpaqueTokens,
		opaqueCodePoint: sentenceOptions?.opaqueCodePoint,
	};

	const sentences: GrammarSentence[] = [];
	let pos = 0;
	let st: SentenceTypeValue = SentenceType.NONE;

	do {
		let pos2 = pos;
		let sentencelen = 0;
		do {
			const res = nextSentence(speller, text, pos2, sentenceOptions);
			st = res.nextStartType;
			pos2 += res.length;
			sentencelen += res.length;
		} while (st === SentenceType.POSSIBLE && pos2 < textlen);

		const s = analyseSentence(
			analyzer,
			text.slice(pos, pos + sentencelen),
			pos,
			st,
			tokenizerOptions,
			tokenCache,
		);
		if (s === null) {
			return null;
		}
		sentences.push(s);
		pos += sentencelen;
	} while (
		st !== SentenceType.NONE &&
		st !== SentenceType.NO_START &&
		pos < textlen &&
		sentences.length < MAX_SENTENCES_IN_PARAGRAPH
	);

	return { sentences };
}
