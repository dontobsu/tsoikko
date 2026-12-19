/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko:
 *   src/grammar/FinnishRuleEngine/checks.cpp
 *   src/grammar/FinnishRuleEngine/MissingVerbCheck.cpp
 *   src/grammar/FinnishRuleEngine/NegativeVerbCheck.cpp
 *   src/grammar/FinnishRuleEngine/CompoundVerbCheck.cpp
 *   src/grammar/FinnishRuleEngine/SidesanaCheck.cpp
 * Original Code Copyright (C) 2008 - 2012 Harri Pitkänen <hatapitk@iki.fi>.
 */

import { isFinnishQuotationMark } from "../character/charset.ts";
import {
	equalsIgnoreCase,
	isDigitCode,
	isLowerCode,
} from "../character/simple-char.ts";
import type { VoikkoRuntimeOptions } from "../spellchecker/types.ts";
import {
	type AppendGrammarError,
	FollowingVerbType,
	type GrammarParagraph,
	type GrammarSentence,
	type GrammarToken,
} from "./types.ts";

function isAllowedSentenceStarterPunctuation(c: number): boolean {
	return (
		c === 0x28 || // '('
		c === 0x29 || // ')'
		c === 0x27 || // '\''
		c === 0x2d || // '-'
		c === 0x201c || // '“'
		c === 0x2013 || // '–'
		c === 0x2014 || // '—'
		isFinnishQuotationMark(c)
	);
}

export function gcLocalPunctuation(
	sentence: GrammarSentence,
	appendError: AppendGrammarError,
): void {
	const tokens = sentence.tokens;
	const tokenCount = tokens.length;

	for (let i = 0; i < tokenCount; i++) {
		const t = tokens[i]!;
		switch (t.type) {
			case "whitespace":
				if (t.tokenlen > 1) {
					appendError({
						code: "extra_whitespace",
						start: t.pos,
						length: t.tokenlen,
						suggestions: [" "],
					});
				} else if (i + 1 < tokenCount) {
					const t2 = tokens[i + 1]!;
					if (
						t2.type === "punctuation" &&
						t2.str.charCodeAt(0) === 0x2c /* ',' */
					) {
						appendError({
							code: "space_before_punctuation",
							start: t.pos,
							length: 2,
							suggestions: [","],
						});
					}
				}
				break;

			case "punctuation": {
				const c0 = t.str.charCodeAt(0);
				if (c0 === 0x5b /* '[' */) {
					// [2] etc. can be skipped
					if (
						i + 2 < tokenCount &&
						tokens[i + 2]!.str.charCodeAt(0) === 0x5d /* ']' */
					) {
						i += 2;
						continue;
					}
				}
				if (i === 0) {
					if (isAllowedSentenceStarterPunctuation(c0)) {
						continue;
					}
					appendError({
						code: "invalid_sentence_starter",
						start: t.pos === 0 ? 0 : t.pos - 1,
						length: t.pos === 0 ? 1 : 2,
						suggestions: [],
					});
					continue;
				}
				if (c0 === 0x2c /* ',' */ && i + 1 < tokenCount) {
					const t2 = tokens[i + 1]!;
					if (
						t2.type === "punctuation" &&
						t2.str.charCodeAt(0) === 0x2c /* ',' */
					) {
						appendError({
							code: "extra_comma",
							start: t.pos,
							length: 2,
							suggestions: [","],
						});
					}
				}
				break;
			}

			default:
				break;
		}
	}
}

export function gcPunctuationOfQuotations(
	sentence: GrammarSentence,
	appendError: AppendGrammarError,
): void {
	const tokens = sentence.tokens;
	const tokenCount = tokens.length;

	for (let i = 0; i + 2 < tokenCount; i++) {
		const t0 = tokens[i]!;
		if (t0.type !== "punctuation") {
			continue;
		}
		const c0 = t0.str.charCodeAt(0);
		if (c0 === 0x201c /* '“' */) {
			// Foreign quotation mark -> report error and stop processing further.
			appendError({
				code: "foreign_quotation_mark",
				start: t0.pos,
				length: 1,
				suggestions: ["\u201d"],
			});
			return;
		}

		const t1 = tokens[i + 1]!;
		if (
			t1.type !== "punctuation" ||
			!isFinnishQuotationMark(t1.str.charCodeAt(0))
		) {
			continue;
		}

		const t2 = tokens[i + 2]!;
		if (
			t2.type !== "punctuation" ||
			t2.str.charCodeAt(0) !== 0x2c /* ',' */
		) {
			continue;
		}

		const quoteChar = t1.str[0]!;
		if (c0 === 0x2e /* '.' */) {
			appendError({
				code: "invalid_punctuation_at_end_of_quotation",
				start: t0.pos,
				length: 3,
				suggestions: [`${quoteChar},`],
			});
		} else if (c0 === 0x21 /* '!' */ || c0 === 0x3f /* '?' */) {
			appendError({
				code: "invalid_punctuation_at_end_of_quotation",
				start: t0.pos,
				length: 3,
				suggestions: [`${c0 === 0x21 ? "!" : "?"}${quoteChar}`],
			});
		}
	}
}

export function gcRepeatingWords(
	sentence: GrammarSentence,
	appendError: AppendGrammarError,
): void {
	const tokens = sentence.tokens;
	const tokenCount = tokens.length;

	for (let i = 0; i + 2 < tokenCount; i++) {
		const t0 = tokens[i]!;
		if (t0.type !== "word") continue;
		const t1 = tokens[i + 1]!;
		if (t1.type !== "whitespace") {
			i++;
			continue;
		}
		const t2 = tokens[i + 2]!;
		if (t2.type !== "word") {
			i += 2;
			continue;
		}
		if (!equalsIgnoreCase(t0.str, t2.str)) {
			i++;
			continue;
		}
		if (isDigitCode(t0.str.charCodeAt(0))) {
			i++;
			continue;
		}
		if (t0.str === "ollut" || t0.str === "olleet" || t0.str === "sillä") {
			// Valid words to be repeated
			i++;
			continue;
		}
		appendError({
			code: "repeating_word",
			start: t0.pos,
			length: t0.tokenlen + t1.tokenlen + t2.tokenlen,
			suggestions: [t0.str],
		});
	}
}

export function gcEndPunctuation(
	paragraph: GrammarParagraph,
	options: VoikkoRuntimeOptions,
	appendError: AppendGrammarError,
): void {
	if (options.acceptTitlesInGc && paragraph.sentences.length === 1) return;
	if (options.acceptUnfinishedParagraphsInGc) return;
	if (options.acceptBulletedListsInGc) return;

	if (paragraph.sentences.length === 0) return;
	const sentence = paragraph.sentences[paragraph.sentences.length - 1]!;
	if (sentence.tokens.length === 0) return;
	const token = sentence.tokens[sentence.tokens.length - 1]!;
	if (token.type === "punctuation") return;

	appendError({
		code: "terminating_punctuation_missing",
		start: token.pos,
		length: token.tokenlen,
		suggestions: [],
	});
}

export function checkMissingVerb(
	sentence: GrammarSentence,
	options: VoikkoRuntimeOptions,
	appendError: AppendGrammarError,
): void {
	const tokens = sentence.tokens;
	const tokenCount = tokens.length;
	if (tokenCount === 0) {
		return;
	}

	const firstToken = tokens[0]!;
	if (firstToken.type === "punctuation") {
		return;
	}
	if (
		options.acceptBulletedListsInGc &&
		sentence.pos === 0 &&
		(isLowerCode(firstToken.str.charCodeAt(0)) || !firstToken.firstLetterLcase)
	) {
		return;
	}

	let wordCount = 0;
	let lastNonWhitespace: GrammarToken | null = null;
	let foundVerbInSentence = false;
	let foundVerbInCurrentClause = false;
	let lastVerbStartToken = 0;

	for (let i = 0; i < tokenCount; i++) {
		const token = tokens[i]!;
		if (token.str.charCodeAt(0) === 0x09 /* '\t' */) {
			return;
		}
		if (token.type === "opaque") {
			wordCount++;
			if (token.possibleMainVerb) {
				foundVerbInSentence = true;
			}
		} else if (token.type === "word") {
			wordCount++;
			if (
				!token.isValidWord ||
				token.possibleMainVerb ||
				token.isVerbNegative
			) {
				foundVerbInSentence = true;
			}
			if (token.possibleConjunction) {
				foundVerbInCurrentClause = false;
			} else if (
				i + 2 < tokenCount &&
				token.str.startsWith("siinä") &&
				tokens[i + 2]!.str.startsWith("missä")
			) {
				// "siinä missä" may separate clauses without a comma
				foundVerbInCurrentClause = false;
			} else if (
				i + 2 < tokenCount &&
				token.str.startsWith("kävi") &&
				tokens[i + 2]!.str.startsWith("miten")
			) {
				// "kävi miten kävi" does not require a comma
				foundVerbInCurrentClause = false;
			} else if (token.isMainVerb) {
				if (foundVerbInCurrentClause) {
					// Suppress if generic repeating word check applies here
					const prevVerb = tokens[lastVerbStartToken]!;
					if (i !== lastVerbStartToken + 2 || token.str !== prevVerb.str) {
						appendError({
							code: "extra_main_verb",
							start: prevVerb.pos,
							length: token.pos + token.tokenlen - prevVerb.pos,
							suggestions: [],
						});
					}
					foundVerbInCurrentClause = false;
				} else {
					foundVerbInCurrentClause = true;
					lastVerbStartToken = i;
				}
			}
		} else if (token.type === "punctuation") {
			foundVerbInCurrentClause = false;
		}
		if (token.type !== "whitespace") {
			lastNonWhitespace = token;
		}
	}

	if (lastNonWhitespace === null) {
		return;
	}
	const lastChar = lastNonWhitespace.str.charCodeAt(0);
	if (
		foundVerbInSentence ||
		wordCount < 2 ||
		(lastChar !== 0x2e /* '.' */ && lastChar !== 0x3f /* '?' */) ||
		lastNonWhitespace.str === "..."
	) {
		return;
	}

	appendError({
		code: "missing_main_verb",
		start: sentence.pos,
		length:
			lastNonWhitespace.pos + lastNonWhitespace.tokenlen - sentence.pos,
		suggestions: [],
	});
}

export function checkNegativeVerb(
	sentence: GrammarSentence,
	appendError: AppendGrammarError,
): void {
	const tokens = sentence.tokens;
	const tokenCount = tokens.length;

	for (let i = 0; i + 2 < tokenCount; i++) {
		const token = tokens[i]!;
		if (
			token.type === "word" &&
			tokens[i + 1]!.type === "whitespace" &&
			tokens[i + 2]!.type === "word"
		) {
			const word2 = tokens[i + 2]!;
			if (token.isVerbNegative && word2.isPositiveVerb) {
				appendError({
					code: "negative_verb_mismatch",
					start: token.pos,
					length: word2.pos + word2.tokenlen - token.pos,
					suggestions: [],
				});
			}
		}
	}
}

export function checkCompoundVerb(
	sentence: GrammarSentence,
	appendError: AppendGrammarError,
): void {
	const tokens = sentence.tokens;
	const tokenCount = tokens.length;

	for (let i = 0; i + 2 < tokenCount; i++) {
		const token = tokens[i]!;
		if (
			token.type === "word" &&
			tokens[i + 1]!.type === "whitespace" &&
			tokens[i + 2]!.type === "word"
		) {
			const word2 = tokens[i + 2]!;
			if (
				token.requireFollowingVerb === FollowingVerbType.A_INFINITIVE &&
				word2.verbFollowerType === FollowingVerbType.MA_INFINITIVE
			) {
				appendError({
					code: "a_infinitive_required",
					start: token.pos,
					length: word2.pos + word2.tokenlen - token.pos,
					suggestions: [],
				});
			} else if (
				token.requireFollowingVerb === FollowingVerbType.MA_INFINITIVE &&
				word2.verbFollowerType === FollowingVerbType.A_INFINITIVE
			) {
				appendError({
					code: "ma_infinitive_required",
					start: token.pos,
					length: word2.pos + word2.tokenlen - token.pos,
					suggestions: [],
				});
			}
		}
	}
}

export function checkSidesana(
	sentence: GrammarSentence,
	appendError: AppendGrammarError,
): void {
	const tokens = sentence.tokens;
	let tokenCount = tokens.length;
	if (tokenCount === 0) {
		return;
	}
	if (tokens[tokenCount - 1]!.type === "whitespace") {
		tokenCount--;
	}
	if (tokenCount >= 2) {
		const secondLast = tokens[tokenCount - 2]!;
		const last = tokens[tokenCount - 1]!;
		if (
			secondLast.isConjunction &&
			secondLast.str !== "vaan" && // "mitä vaan" ~ "mitä vain"
			last.type === "punctuation" &&
			last.str === "."
		) {
			appendError({
				code: "misplaced_sidesana",
				start: secondLast.pos,
				length: secondLast.tokenlen,
				suggestions: [],
			});
		}
	}
}
