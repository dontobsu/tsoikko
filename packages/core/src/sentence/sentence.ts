/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/sentence/Sentence.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2008 - 2013
 * the Initial Developer. All Rights Reserved.
 */

import { isFinnishQuotationMark } from "../character/charset.ts";
import { isDigitCode, isUpperCode } from "../character/simple-char.ts";
import { SpellResult, type Speller } from "../spellchecker/types.ts";
import {
	nextTokenParts,
	type TokenizerOptions,
	type TokenType,
} from "../tokenizer/tokenizer.ts";
import { isPossibleListItem } from "../utils/case.ts";

export type SentenceType = "none" | "no_start" | "probable" | "possible";

export interface Sentence {
	readonly text: string;
	readonly nextStartType: SentenceType;
	readonly start: number;
	readonly length: number;
}

export interface SentenceOptions {
	readonly attachTrailingHyphenBeforePunctuation?: boolean;
	readonly recognizeOpaqueTokens?: boolean;
	readonly opaqueCodePoint?: number;
	readonly acceptDottedListMarkersInGc?: boolean;
}

const NO_IGNORE_DOT_OPTIONS: TokenizerOptions = { ignoreDot: false };

function dotPartOfWord(speller: Speller, wordWithDot: string): boolean {
	const len = wordWithDot.length;
	if (len < 2) {
		return false;
	}

	// Initials: Pertti K.
	if (len === 2 && isUpperCode(wordWithDot.charCodeAt(0))) {
		return true;
	}

	// ordinal numbers and dates
	let onlyNumbersOrDots = true;
	for (let i = 0; i < len - 1; i++) {
		const c = wordWithDot.charCodeAt(i);
		if (c !== 0x2e /* '.' */ && c !== 0x2d /* '-' */ && !isDigitCode(c)) {
			onlyNumbersOrDots = false;
			break;
		}
	}
	if (onlyNumbersOrDots) {
		return true;
	}

	// abbreviations
	if (speller.spell(wordWithDot) !== SpellResult.FAILED) {
		return true;
	}
	return false;
}

export function nextSentence(
	speller: Speller,
	text: string,
	start: number,
	options?: SentenceOptions,
): { nextStartType: SentenceType; length: number } {
	const textlen = text.length - start;
	const tokOptions: TokenizerOptions = options
		? {
				ignoreDot: false,
				attachTrailingHyphenBeforePunctuation:
					options.attachTrailingHyphenBeforePunctuation,
				recognizeOpaqueTokens: options.recognizeOpaqueTokens,
				opaqueCodePoint: options.opaqueCodePoint,
			}
		: NO_IGNORE_DOT_OPTIONS;
	const tokOut: { type: TokenType; length: number } = {
		type: "word",
		length: 0,
	};
	let slen = 0;
	let previousTokenStart = 0;
	let previousTokenType: TokenType = "none";
	let endFound = false;
	let inQuotation = false;
	let endDotword = false;
	let possibleEndPunctuation = false;

	while (tokOut.type !== "none" && textlen > slen) {
		nextTokenParts(text, start + slen, tokOptions, tokOut);
		const token = tokOut.type;
		const tokenlen = tokOut.length;

		if (endFound && !inQuotation) {
			if (token !== "whitespace") {
				if (
					endDotword ||
					possibleEndPunctuation ||
					(previousTokenType !== "whitespace" && token === "word")
				) {
					return { nextStartType: "possible", length: slen };
				}
				return { nextStartType: "probable", length: slen };
			}
		} else if (token === "punctuation") {
			const punct = text.charCodeAt(start + slen);
			if (punct === 0x21 /* '!' */ || punct === 0x3f /* '?' */) {
				endFound = true;
				if (inQuotation) {
					possibleEndPunctuation = true;
				}
			} else if ((punct === 0x2e && tokenlen === 3) || punct === 0x2026) {
				// ellipsis
				endFound = true;
				possibleEndPunctuation = true;
			} else if (punct === 0x2e /* '.' */) {
				endFound = true;
				if (
					slen !== 0 &&
					previousTokenType === "word" &&
					(dotPartOfWord(
						speller,
						text.slice(start + previousTokenStart, start + slen + 1),
					) ||
						(options?.acceptDottedListMarkersInGc &&
							slen + 1 < textlen &&
							text.charCodeAt(start + slen + 1) === 0x29 /* ')' */ &&
							isPossibleListItem(
								text.slice(start + previousTokenStart, start + slen),
							)))
				) {
					endDotword = true;
				}
			} else if (punct === 0x3a /* ':' */) {
				endFound = true;
				possibleEndPunctuation = true;
			} else if (isFinnishQuotationMark(punct) || punct === 0x201c) {
				inQuotation = !inQuotation;
				if (
					!inQuotation &&
					slen + 1 < textlen &&
					text.charCodeAt(start + slen + 1) === 0x2c /* ',' */
				) {
					endFound = false;
					possibleEndPunctuation = false;
				}
			}
		}

		previousTokenStart = slen;
		previousTokenType = token;
		slen += tokenlen;
	}

	return { nextStartType: "none", length: textlen };
}

export function splitSentences(
	speller: Speller,
	text: string,
	options?: SentenceOptions,
): Sentence[] {
	const result: Sentence[] = [];
	let pos = 0;
	const len = text.length;
	while (pos < len) {
		const s = nextSentence(speller, text, pos, options);
		result.push({
			text: text.slice(pos, pos + s.length),
			nextStartType: s.nextStartType,
			start: pos,
			length: s.length,
		});
		if (s.nextStartType === "none") {
			break;
		}
		pos += s.length;
	}
	return result;
}
