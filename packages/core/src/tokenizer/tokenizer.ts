/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/tokenizer/Tokenizer.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2007 - 2013
 * the Initial Developer. All Rights Reserved.
 */

import { CharType, getCharType, isFinnishQuotationMark } from "../character/charset.ts";

export const TokenType = {
	NONE: 0,
	WORD: 1,
	PUNCTUATION: 2,
	WHITESPACE: 3,
	UNKNOWN: 4,
	OPAQUE: 5,
} as const;

export type TokenTypeValue = (typeof TokenType)[keyof typeof TokenType];

export const TOKEN_TYPE_NAMES: readonly string[] = [
	"NONE",
	"WORD",
	"PUNCTUATION",
	"WHITESPACE",
	"UNKNOWN",
	"OPAQUE",
];

export const DEFAULT_OPAQUE_CODE_POINT = 0xfffc;

export interface Token {
	readonly type: TokenTypeValue;
	readonly text: string;
	readonly start: number;
	readonly length: number;
}

export interface TokenizerOptions {
	readonly ignoreDot: boolean;
	readonly attachTrailingHyphenBeforePunctuation?: boolean;
	readonly recognizeOpaqueTokens?: boolean;
	readonly opaqueCodePoint?: number;
}

const EMAIL_UNKNOWN_LUT = new Uint8Array(128);
for (const ch of "#$%*+=^_`|~") EMAIL_UNKNOWN_LUT[ch.charCodeAt(0)] = 1;
const EMAIL_PUNCT_LUT = new Uint8Array(128);
for (const ch of "!&'-/?{}.") EMAIL_PUNCT_LUT[ch.charCodeAt(0)] = 1;
const URL_UNKNOWN_LUT = new Uint8Array(128);
for (const ch of "=#%") URL_UNKNOWN_LUT[ch.charCodeAt(0)] = 1;

function findUrlOrEmail(text: string, start: number): number {
	const textlen = text.length - start;
	if (textlen < 6) {
		return 0;
	}
	const c0 = text.charCodeAt(start);
	const isUrl =
		c0 === 0x68 /* 'h' */ &&
		textlen >= 12 &&
		(text.startsWith("http://", start) || text.startsWith("https://", start));

	if (!isUrl) {
		let foundAt = false;
		let foundDot = false;
		for (let i = 0; i < textlen; i++) {
			const c = text.charCodeAt(start + i);
			switch (getCharType(c)) {
				case CharType.WHITESPACE:
					return foundAt && foundDot ? i : 0;
				case CharType.UNKNOWN:
					if (c === 0x40 /* '@' */) {
						if (foundAt) return 0;
						foundAt = true;
						break;
					}
					if (c >= 128 || EMAIL_UNKNOWN_LUT[c] === 0) {
						return foundAt && foundDot ? i : 0;
					}
					break;
				case CharType.DIGIT:
				case CharType.LETTER:
					break;
				case CharType.PUNCTUATION:
					if (c === 0x2e /* '.' */ && foundAt) {
						if (
							i + 1 === textlen ||
							getCharType(text.charCodeAt(start + i + 1)) === CharType.WHITESPACE
						) {
							return foundDot ? i : 0;
						}
						foundDot = true;
						break;
					}
					if (c >= 128 || EMAIL_PUNCT_LUT[c] === 0) {
						return foundAt && foundDot ? i : 0;
					}
					break;
			}
		}
		return foundAt && foundDot ? textlen : 0;
	}

	const startOffset = text.charCodeAt(start + 4) === 0x73 /* 's' */ ? 8 : 7;
	for (let i = startOffset; i < textlen; i++) {
		const c = text.charCodeAt(start + i);
		switch (getCharType(c)) {
			case CharType.WHITESPACE:
				return i;
			case CharType.UNKNOWN:
				if (c >= 128 || URL_UNKNOWN_LUT[c] === 0) {
					return i;
				}
				continue;
			case CharType.DIGIT:
			case CharType.LETTER:
				continue;
			case CharType.PUNCTUATION:
				if (
					c === 0x2e /* '.' */ &&
					(i + 1 === textlen ||
						getCharType(text.charCodeAt(start + i + 1)) === CharType.WHITESPACE)
				) {
					return i;
				}
				break;
		}
	}
	return textlen;
}

function wordLength(text: string, start: number, options: TokenizerOptions): number {
	const textlen = text.length - start;
	let wlen = 0;
	let processingNumber = false;
	let seenLetters = false;

	const urlLength = findUrlOrEmail(text, start);
	if (urlLength !== 0) {
		return urlLength;
	}

	const adot = options.ignoreDot ? 1 : 0;

	while (wlen < textlen) {
		const c = text.charCodeAt(start + wlen);
		switch (getCharType(c)) {
			case CharType.LETTER:
				processingNumber = false;
				seenLetters = true;
				wlen++;
				break;
			case CharType.DIGIT:
				processingNumber = true;
				wlen++;
				break;
			case CharType.WHITESPACE:
			case CharType.UNKNOWN:
				return wlen;
			case CharType.PUNCTUATION:
				switch (c) {
					case 0x27: // '\''
					case 0x2019: // RIGHT SINGLE QUOTATION MARK
					case 0x3a: // ':'
						if (wlen + 1 === textlen) return wlen;
						if (getCharType(text.charCodeAt(start + wlen + 1)) === CharType.LETTER) {
							break;
						}
						return wlen;
					case 0x2d: // '-'
					case 0x00ad: // SOFT HYPHEN
					case 0x2010: // HYPHEN
					case 0x2011: // NON-BREAKING HYPHEN
						if (wlen + 1 === textlen) {
							return wlen + 1;
						}
						if (isFinnishQuotationMark(text.charCodeAt(start + wlen + 1))) {
							return wlen + 1;
						}
						switch (getCharType(text.charCodeAt(start + wlen + 1))) {
							case CharType.LETTER:
							case CharType.DIGIT:
								break;
							case CharType.WHITESPACE:
							case CharType.UNKNOWN:
								return wlen + 1;
							case CharType.PUNCTUATION: {
								const nextC = text.charCodeAt(start + wlen + 1);
								if (nextC === 0x2c /* ',' */) {
									return wlen + 1;
								}
								if (
									options.attachTrailingHyphenBeforePunctuation &&
									c !== 0x00ad &&
									nextC !== 0x2d &&
									nextC !== 0x2010 &&
									nextC !== 0x2011 &&
									nextC !== 0x2013 &&
									nextC !== 0x2014
								) {
									return wlen + 1;
								}
								return wlen;
							}
						}
						break;
					case 0x2e: // '.'
						if (wlen + 1 === textlen) return wlen + adot;
						switch (getCharType(text.charCodeAt(start + wlen + 1))) {
							case CharType.LETTER:
								break;
							case CharType.DIGIT:
								if (seenLetters) {
									return wlen + adot;
								}
								break;
							case CharType.WHITESPACE:
							case CharType.UNKNOWN:
							case CharType.PUNCTUATION:
								return wlen + adot;
						}
						break;
					case 0x2c: // ','
						if (!processingNumber) return wlen;
						if (wlen + 1 === textlen) return wlen;
						if (getCharType(text.charCodeAt(start + wlen + 1)) === CharType.DIGIT) {
							break;
						}
						return wlen;
					default:
						return wlen;
				}
				wlen++;
				break;
		}
	}
	return textlen;
}

export function nextTokenParts(
	text: string,
	start: number,
	options: TokenizerOptions,
	out: { type: TokenTypeValue; length: number },
): void {
	const textlen = text.length - start;
	if (textlen <= 0) {
		out.type = TokenType.NONE;
		out.length = 0;
		return;
	}

	const c0 = text.charCodeAt(start);
	if (options.recognizeOpaqueTokens) {
		const opaqueCp = options.opaqueCodePoint ?? DEFAULT_OPAQUE_CODE_POINT;
		let matchedLen = 0;
		if (opaqueCp <= 0xffff) {
			if (c0 === opaqueCp) {
				matchedLen = 1;
			}
		} else if (
			c0 >= 0xd800 &&
			c0 <= 0xdbff &&
			textlen >= 2 &&
			text.codePointAt(start) === opaqueCp
		) {
			matchedLen = 2;
		}
		if (matchedLen > 0) {
			// Optionally attach a colon inflection suffix (e.g. "\uFFFC:n", "\uFFFC:ssa")
			if (
				matchedLen + 1 < textlen &&
				text.charCodeAt(start + matchedLen) === 0x3a /* ':' */ &&
				getCharType(text.charCodeAt(start + matchedLen + 1)) === CharType.LETTER
			) {
				let end = matchedLen + 2;
				while (
					end < textlen &&
					getCharType(text.charCodeAt(start + end)) === CharType.LETTER
				) {
					end++;
				}
				out.type = TokenType.OPAQUE;
				out.length = end;
				return;
			}
			out.type = TokenType.OPAQUE;
			out.length = matchedLen;
			return;
		}
	}

	switch (getCharType(c0)) {
		case CharType.LETTER:
		case CharType.DIGIT:
			out.type = TokenType.WORD;
			out.length = wordLength(text, start, options);
			return;
		case CharType.WHITESPACE: {
			for (let i = 1; i < textlen; i++) {
				if (getCharType(text.charCodeAt(start + i)) !== CharType.WHITESPACE) {
					out.type = TokenType.WHITESPACE;
					out.length = i;
					return;
				}
			}
			out.type = TokenType.WHITESPACE;
			out.length = textlen;
			return;
		}
		case CharType.PUNCTUATION:
			if (c0 === 0x2d /* '-' */ || c0 === 0x2010 || c0 === 0x2011) {
				if (textlen === 1) {
					out.type = TokenType.PUNCTUATION;
					out.length = 1;
					return;
				}
				const wlen = wordLength(text, start + 1, options);
				if (wlen === 0) {
					out.type = TokenType.PUNCTUATION;
					out.length = 1;
					return;
				}
				out.type = TokenType.WORD;
				out.length = wlen + 1;
				return;
			}
			if (
				textlen >= 3 &&
				c0 === 0x2e &&
				text.charCodeAt(start + 1) === 0x2e &&
				text.charCodeAt(start + 2) === 0x2e
			) {
				out.type = TokenType.PUNCTUATION;
				out.length = 3;
				return;
			}
			out.type = TokenType.PUNCTUATION;
			out.length = 1;
			return;
		case CharType.UNKNOWN:
			if (
				c0 >= 0xd800 &&
				c0 <= 0xdbff &&
				textlen >= 2 &&
				text.charCodeAt(start + 1) >= 0xdc00 &&
				text.charCodeAt(start + 1) <= 0xdfff
			) {
				out.type = TokenType.UNKNOWN;
				out.length = 2;
				return;
			}
			out.type = TokenType.UNKNOWN;
			out.length = 1;
			return;
	}
}

export function nextToken(
	text: string,
	start: number,
	options: TokenizerOptions,
): { type: TokenTypeValue; length: number } {
	const out: { type: TokenTypeValue; length: number } = {
		type: TokenType.NONE,
		length: 0,
	};
	nextTokenParts(text, start, options, out);
	return out;
}

export function tokenize(text: string, options: TokenizerOptions): Token[] {
	const result: Token[] = [];
	const scratch: { type: TokenTypeValue; length: number } = {
		type: TokenType.NONE,
		length: 0,
	};
	let pos = 0;
	const len = text.length;
	while (pos < len) {
		nextTokenParts(text, pos, options, scratch);
		if (scratch.type === TokenType.NONE) {
			break;
		}
		result.push({
			type: scratch.type,
			text: text.slice(pos, pos + scratch.length),
			start: pos,
			length: scratch.length,
		});
		pos += scratch.length;
	}
	return result;
}
