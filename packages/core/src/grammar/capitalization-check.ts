/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/grammar/FinnishRuleEngine/CapitalizationCheck.cpp).
 * Original Code Copyright (C) 2010 - 2013 Harri Pitkänen <hatapitk@iki.fi>.
 */

import { isFinnishQuotationMark } from "../character/charset.ts";
import {
	isDigitCode,
	isLowerCode,
	isUpperCode,
	lowerCode,
	upperCode,
} from "../character/simple-char.ts";
import type { VoikkoRuntimeOptions } from "../spellchecker/types.ts";
import { TokenType } from "../tokenizer/tokenizer.ts";
import {
	CaseType,
	isChapterNumber,
	isInteger,
	isPossibleListItem,
	voikkoCasetype,
} from "../utils/case.ts";
import { GrammarErrorCode } from "./error.ts";
import type {
	AppendGrammarError,
	GrammarParagraph,
	GrammarSentence,
	GrammarToken,
} from "./types.ts";

const CapitalizationState = {
	INITIAL: 0,
	UPPER: 1,
	LOWER: 2,
	DONT_CARE: 3,
	QUOTED: 4,
} as const;

type CapitalizationStateValue =
	(typeof CapitalizationState)[keyof typeof CapitalizationState];

interface CapitalizationContext {
	readonly paragraph: GrammarParagraph;
	currentSentence: number;
	currentToken: number;
	tokenBeforeNextWord: GrammarToken | null;
	nextWord: GrammarToken | null;
	readonly options: VoikkoRuntimeOptions;
	readonly appendError: AppendGrammarError;
	readonly quotes: number[];
	sentenceEnded: boolean;
}

function shouldSkipSentence(sentence: GrammarSentence): boolean {
	// Skip sentences written fully in upper case or containing foreign quotation marks.
	let onlyUpper = true;
	const tokens = sentence.tokens;
	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i]!;
		if (t.str.charCodeAt(0) === 0x201c /* '“' */) {
			return true;
		}
		if (t.type !== TokenType.WORD) {
			continue;
		}
		for (let j = 0; j < t.tokenlen; j++) {
			if (isLowerCode(t.str.charCodeAt(j))) {
				onlyUpper = false;
				break;
			}
		}
		if (!onlyUpper) {
			break;
		}
	}
	return onlyUpper;
}

function getTokenAndAdvance(context: CapitalizationContext): GrammarToken | null {
	let sentence: GrammarSentence;
	while (true) {
		if (context.paragraph.sentences.length === context.currentSentence) {
			return null;
		}
		sentence = context.paragraph.sentences[context.currentSentence]!;
		if (shouldSkipSentence(sentence) || sentence.tokens.length === 0) {
			context.currentSentence++;
			context.currentToken = 0;
		} else {
			break;
		}
	}

	const token = sentence.tokens[context.currentToken]!;
	context.currentToken++;
	if (sentence.tokens.length === context.currentToken) {
		context.currentToken = 0;
		context.currentSentence++;
	}
	return token;
}

function getTokensUntilNextWord(context: CapitalizationContext): GrammarToken[] {
	const tokens: GrammarToken[] = [];
	context.tokenBeforeNextWord = context.nextWord;
	while (true) {
		const token = getTokenAndAdvance(context);
		if (token === null) {
			context.nextWord = null;
			break;
		}
		if (token.type === TokenType.WORD || token.type === TokenType.OPAQUE) {
			context.nextWord = token;
			break;
		}
		tokens.push(token);
		context.tokenBeforeNextWord = token;
	}
	return tokens;
}

function containsToken(tokens: readonly GrammarToken[], expectedText: string): boolean {
	for (let i = 0; i < tokens.length; i++) {
		if (tokens[i]!.str === expectedText) {
			return true;
		}
	}
	return false;
}

function lastPunctuationEndsSentence(tokens: readonly GrammarToken[]): boolean {
	for (let i = tokens.length - 1; i >= 0; i--) {
		const t = tokens[i]!;
		if (t.type === TokenType.PUNCTUATION) {
			const c = t.str.charCodeAt(0);
			if (c !== 0x2c /* ',' */) {
				return c === 0x2e /* '.' */ || c === 0x3f /* '?' */ || c === 0x21 /* '!' */;
			}
		}
	}
	return false;
}

function placeNameInInstitutionName(
	word: GrammarToken,
	separators: readonly GrammarToken[],
): boolean {
	return (
		word.isGeographicalNameInGenitive &&
		separators.length === 1 &&
		separators[0]!.str.charCodeAt(0) === 0x20 /* ' ' */
	);
}

function pushAndPopQuotes(
	context: CapitalizationContext,
	tokens: readonly GrammarToken[],
): boolean {
	let hasQuotes = false;
	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i]!;
		if (t.type === TokenType.PUNCTUATION) {
			const c = t.str.charCodeAt(0);
			if (isFinnishQuotationMark(c)) {
				hasQuotes = true;
				if (context.quotes.length === 0) {
					context.quotes.push(c);
				} else {
					const previous = context.quotes[context.quotes.length - 1]!;
					if (previous === c) {
						context.quotes.pop();
					} else {
						context.quotes.push(c);
					}
				}
			} else if (c === 0x28 /* '(' */ || c === 0x5b /* '[' */) {
				context.quotes.push(c);
			} else if (c === 0x29 /* ')' */ || c === 0x5d /* ']' */) {
				if (context.quotes.length === 0) {
					context.appendError({
						errorCode: GrammarErrorCode.MISPLACED_CLOSING_PARENTHESIS,
						startPos: t.pos,
						errorLen: 1,
						suggestions: [],
					});
				} else {
					const top = context.quotes[context.quotes.length - 1]!;
					if (top === 0x28 || top === 0x5b) {
						context.quotes.pop();
					}
				}
			} else if (c === 0x2e /* '.' */ || c === 0x21 /* '!' */ || c === 0x3f /* '?' */) {
				context.sentenceEnded = true;
			}
		}
	}
	return hasQuotes;
}

function listItemClosingParenCount(
	word: GrammarToken,
	separators: readonly GrammarToken[],
	acceptDottedListMarkers: boolean,
): number {
	if (word.type !== TokenType.WORD || separators.length === 0) {
		return 0;
	}
	if (!isPossibleListItem(word.str)) {
		return 0;
	}
	const c0 = separators[0]!.str.charCodeAt(0);
	if (c0 === 0x29 /* ')' */) {
		return 1;
	}
	if (
		acceptDottedListMarkers &&
		c0 === 0x2e /* '.' */ &&
		separators.length >= 2 &&
		separators[1]!.str.charCodeAt(0) === 0x29 /* ')' */
	) {
		return 2;
	}
	return 0;
}

function inInitial(context: CapitalizationContext): CapitalizationStateValue {
	const separators = getTokensUntilNextWord(context);
	pushAndPopQuotes(context, separators);
	if (context.quotes.length > 0) {
		return CapitalizationState.QUOTED;
	}
	if (context.options.acceptBulletedListsInGc) {
		return CapitalizationState.DONT_CARE;
	}
	if (containsToken(separators, "-")) {
		// May be some sort of bulleted list
		return CapitalizationState.DONT_CARE;
	}
	return CapitalizationState.UPPER;
}

function inUpper(context: CapitalizationContext): CapitalizationStateValue {
	const tokenBeforeWord = context.tokenBeforeNextWord;
	const word = context.nextWord;
	const separators = getTokensUntilNextWord(context);
	if (word === null) {
		return CapitalizationState.UPPER;
	}
	const markerLen = listItemClosingParenCount(
		word,
		separators,
		context.options.acceptDottedListMarkersInGc === true,
	);
	if (markerLen > 0) {
		// A) or a.) Some sentence.
		separators.splice(0, markerLen);
		pushAndPopQuotes(context, separators);
		return CapitalizationState.DONT_CARE;
	}
	const c0 = word.str.charCodeAt(0);
	if (
		word.type === TokenType.WORD &&
		!isUpperCode(c0) &&
		!isDigitCode(c0) &&
		!word.possibleSentenceStart
	) {
		const suggestion = String.fromCharCode(upperCode(c0)) + word.str.slice(1);
		context.appendError({
			errorCode: GrammarErrorCode.WRITE_FIRST_UPPERCASE,
			startPos: word.pos,
			errorLen: word.tokenlen,
			suggestions: [suggestion],
		});
	}
	pushAndPopQuotes(context, separators);
	if (context.quotes.length > 0) {
		return CapitalizationState.QUOTED;
	}
	if (
		containsToken(separators, "\t") ||
		placeNameInInstitutionName(word, separators)
	) {
		return CapitalizationState.DONT_CARE;
	}
	if (context.options.acceptTitlesInGc && isChapterNumber(word.str)) {
		return CapitalizationState.DONT_CARE;
	}
	if (
		isInteger(word.str) &&
		tokenBeforeWord !== null &&
		tokenBeforeWord.type !== TokenType.WHITESPACE
	) {
		return CapitalizationState.DONT_CARE;
	}
	if (lastPunctuationEndsSentence(separators)) {
		context.sentenceEnded = true;
		return CapitalizationState.UPPER;
	}
	if (word.type === TokenType.OPAQUE && word.str.indexOf(":") === -1) {
		// A bare leading opaque placeholder may precede either a continuation word
		// ("\uFFFC on hyvä.") or a capitalized sentence start ("\uFFFC Kissa istuu.").
		return CapitalizationState.DONT_CARE;
	}
	return CapitalizationState.LOWER;
}

function inLower(context: CapitalizationContext): CapitalizationStateValue {
	const word = context.nextWord;
	if (word === null) {
		return CapitalizationState.LOWER;
	}
	const c0 = word.str.charCodeAt(0);
	if (
		word.type === TokenType.WORD &&
		word.isValidWord &&
		word.firstLetterLcase &&
		isUpperCode(c0) &&
		!word.possibleSentenceStart &&
		word.tokenlen > 1 && // Single letters are OK in upper case
		word.str.charCodeAt(1) !== 0x2d /* '-' */ && // A-rapussa etc.
		word.str.charCodeAt(1) !== 0x3a /* ':' */ && // A:n
		voikkoCasetype(word.str, word.tokenlen) !== CaseType.ALL_UPPER && // KISSA
		!word.possibleGeographicalName
	) {
		const suggestion = String.fromCharCode(lowerCode(c0)) + word.str.slice(1);
		context.appendError({
			errorCode: GrammarErrorCode.WRITE_FIRST_LOWERCASE,
			startPos: word.pos,
			errorLen: word.tokenlen,
			suggestions: [suggestion],
		});
	}
	const separators = getTokensUntilNextWord(context);
	const markerLen = listItemClosingParenCount(
		word,
		separators,
		context.options.acceptDottedListMarkersInGc === true,
	);
	if (markerLen > 0) {
		// A) or a.) Some sentence.
		separators.splice(0, markerLen);
		pushAndPopQuotes(context, separators);
		return CapitalizationState.DONT_CARE;
	}
	pushAndPopQuotes(context, separators);
	if (context.quotes.length > 0) {
		return CapitalizationState.QUOTED;
	}
	if (
		containsToken(separators, "\t") ||
		placeNameInInstitutionName(word, separators)
	) {
		return CapitalizationState.DONT_CARE;
	}
	if (lastPunctuationEndsSentence(separators)) {
		context.sentenceEnded = true;
		return CapitalizationState.UPPER;
	}
	return CapitalizationState.LOWER;
}

function inDontCare(context: CapitalizationContext): CapitalizationStateValue {
	const word = context.nextWord;
	const separators = getTokensUntilNextWord(context);
	if (word === null) {
		return CapitalizationState.DONT_CARE;
	}
	const markerLen = listItemClosingParenCount(
		word,
		separators,
		context.options.acceptDottedListMarkersInGc === true,
	);
	if (markerLen > 0) {
		// A) or a.) Some sentence.
		separators.splice(0, markerLen);
		pushAndPopQuotes(context, separators);
		return CapitalizationState.DONT_CARE;
	}
	pushAndPopQuotes(context, separators);
	if (context.quotes.length > 0) {
		return CapitalizationState.QUOTED;
	}
	if (containsToken(separators, "\t")) {
		return CapitalizationState.DONT_CARE;
	}
	if (context.options.acceptTitlesInGc && isChapterNumber(word.str)) {
		return CapitalizationState.DONT_CARE;
	}
	if (lastPunctuationEndsSentence(separators)) {
		context.sentenceEnded = true;
		return CapitalizationState.UPPER;
	}
	if (word.type === TokenType.OPAQUE && word.str.indexOf(":") === -1) {
		// A bare leading opaque placeholder in a list or tabbed item may precede
		// a capitalized sentence start ("\uFFFC Kissa istuu.").
		return CapitalizationState.DONT_CARE;
	}
	return CapitalizationState.LOWER;
}

function inQuoted(context: CapitalizationContext): CapitalizationStateValue {
	const separators = getTokensUntilNextWord(context);
	const hadQuotes = pushAndPopQuotes(context, separators);
	if (context.quotes.length > 0) {
		return CapitalizationState.QUOTED;
	}
	if (lastPunctuationEndsSentence(separators)) {
		context.sentenceEnded = false;
		return CapitalizationState.UPPER;
	}
	if (hadQuotes || context.sentenceEnded) {
		context.sentenceEnded = false;
		return CapitalizationState.DONT_CARE;
	}
	return CapitalizationState.LOWER;
}

export function checkCapitalization(
	paragraph: GrammarParagraph,
	options: VoikkoRuntimeOptions,
	appendError: AppendGrammarError,
): void {
	const context: CapitalizationContext = {
		paragraph,
		currentSentence: 0,
		currentToken: 0,
		tokenBeforeNextWord: null,
		nextWord: null,
		options,
		appendError,
		quotes: [],
		sentenceEnded: false,
	};

	let state: CapitalizationStateValue = CapitalizationState.INITIAL;
	while (
		paragraph.sentences.length >= context.currentSentence + 1 &&
		paragraph.sentences[context.currentSentence]!.tokens.length >=
			context.currentToken + 1
	) {
		switch (state) {
			case CapitalizationState.INITIAL:
				state = inInitial(context);
				break;
			case CapitalizationState.UPPER:
				state = inUpper(context);
				break;
			case CapitalizationState.LOWER:
				state = inLower(context);
				break;
			case CapitalizationState.DONT_CARE:
				state = inDontCare(context);
				break;
			case CapitalizationState.QUOTED:
				state = inQuoted(context);
				break;
		}
	}
}
