/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/grammar/error.hpp, src/grammar/error.cpp).
 * Original Code Copyright (C) 2008 - 2012 Harri Pitkänen <hatapitk@iki.fi>.
 */

export const GrammarErrorCode = {
	INVALID_SPELLING: 1,
	EXTRA_WHITESPACE: 2,
	SPACE_BEFORE_PUNCTUATION: 3,
	EXTRA_COMMA: 4,
	INVALID_SENTENCE_STARTER: 5,
	WRITE_FIRST_LOWERCASE: 6,
	WRITE_FIRST_UPPERCASE: 7,
	REPEATING_WORD: 8,
	TERMINATING_PUNCTUATION_MISSING: 9,
	INVALID_PUNCTUATION_AT_END_OF_QUOTATION: 10,
	FOREIGN_QUOTATION_MARK: 11,
	MISPLACED_CLOSING_PARENTHESIS: 12,
	NEGATIVE_VERB_MISMATCH: 13,
	A_INFINITIVE_REQUIRED: 14,
	MA_INFINITIVE_REQUIRED: 15,
	MISPLACED_SIDESANA: 16,
	MISSING_MAIN_VERB: 17,
	EXTRA_MAIN_VERB: 18,
} as const;

export type GrammarErrorCodeValue =
	(typeof GrammarErrorCode)[keyof typeof GrammarErrorCode];

export interface RawGrammarError {
	readonly errorCode: GrammarErrorCodeValue;
	readonly startPos: number;
	readonly errorLen: number;
	readonly suggestions: readonly string[];
}

export interface GrammarError extends RawGrammarError {
	readonly shortDescription: string;
}

export function getGrammarErrorShortDescription(
	errorCode: number,
	language: string = "fi",
): string {
	if (language.startsWith("fi")) {
		switch (errorCode) {
			case GrammarErrorCode.INVALID_SPELLING:
				return "Virheellinen kirjoitusasu";
			case GrammarErrorCode.EXTRA_WHITESPACE:
				return "Poista ylimääräinen väli.";
			case GrammarErrorCode.SPACE_BEFORE_PUNCTUATION:
				return "Ylimääräinen väli välimerkin edessä";
			case GrammarErrorCode.EXTRA_COMMA:
				return "Poista ylimääräinen pilkku.";
			case GrammarErrorCode.INVALID_SENTENCE_STARTER:
				return "Virheellinen virkkeen aloittava merkki";
			case GrammarErrorCode.WRITE_FIRST_LOWERCASE:
				return "Harkitse sanan kirjoittamista pienellä alkukirjaimella.";
			case GrammarErrorCode.WRITE_FIRST_UPPERCASE:
				return "Sana on kirjoitettava isolla alkukirjaimella.";
			case GrammarErrorCode.REPEATING_WORD:
				return "Sana on kirjoitettu kahteen kertaan.";
			case GrammarErrorCode.TERMINATING_PUNCTUATION_MISSING:
				return "Välimerkki puuttuu virkkeen lopusta.";
			case GrammarErrorCode.INVALID_PUNCTUATION_AT_END_OF_QUOTATION:
				return "Virheelliset välimerkit lainauksen lopussa";
			case GrammarErrorCode.FOREIGN_QUOTATION_MARK:
				return "Suomenkieliseen tekstiin sopimaton lainausmerkki";
			case GrammarErrorCode.MISPLACED_CLOSING_PARENTHESIS:
				return "Väärin sijoitettu sulkumerkki";
			case GrammarErrorCode.NEGATIVE_VERB_MISMATCH:
				return "Kieltoverbi ja pääverbi eivät sovi yhteen.";
			case GrammarErrorCode.A_INFINITIVE_REQUIRED:
				return "Jälkimmäisen verbin tulisi olla a/ä-päätteisessä infinitiivissä.";
			case GrammarErrorCode.MA_INFINITIVE_REQUIRED:
				return "Jälkimmäisen verbin tulisi olla maan/mään-päätteisessä infinitiivissä.";
			case GrammarErrorCode.MISPLACED_SIDESANA:
				return "Sidesana (ja, tai, mutta, ...) ei voi olla virkkeen viimeinen sana.";
			case GrammarErrorCode.MISSING_MAIN_VERB:
				return "Tarkista, puuttuuko virkkeestä pääverbi tai -verbejä.";
			case GrammarErrorCode.EXTRA_MAIN_VERB:
				return "Virkkeestä saattaa puuttua pilkku, tai siinä voi olla ylimääräinen verbi.";
			default:
				return "Tuntematon virhe";
		}
	}

	switch (errorCode) {
		case GrammarErrorCode.INVALID_SPELLING:
			return "Incorrect spelling of word(s)";
		case GrammarErrorCode.EXTRA_WHITESPACE:
			return "Remove extra space.";
		case GrammarErrorCode.SPACE_BEFORE_PUNCTUATION:
			return "Remove space before punctuation.";
		case GrammarErrorCode.EXTRA_COMMA:
			return "Remove extra comma.";
		case GrammarErrorCode.INVALID_SENTENCE_STARTER:
			return "Invalid character at the start of a sentence";
		case GrammarErrorCode.WRITE_FIRST_LOWERCASE:
			return "Consider changing first letter to lower case.";
		case GrammarErrorCode.WRITE_FIRST_UPPERCASE:
			return "Change first letter to upper case.";
		case GrammarErrorCode.REPEATING_WORD:
			return "Remove duplicate word.";
		case GrammarErrorCode.TERMINATING_PUNCTUATION_MISSING:
			return "Terminating punctuation is missing.";
		case GrammarErrorCode.INVALID_PUNCTUATION_AT_END_OF_QUOTATION:
			return "Invalid punctuation at the end of quotation";
		case GrammarErrorCode.FOREIGN_QUOTATION_MARK:
			return "Foreign quotation mark";
		case GrammarErrorCode.MISPLACED_CLOSING_PARENTHESIS:
			return "Misplaced closing parenthesis";
		case GrammarErrorCode.NEGATIVE_VERB_MISMATCH:
			return "Mismatched negative and verb";
		case GrammarErrorCode.A_INFINITIVE_REQUIRED:
			return "You should use infinitive ending with a/ä as the second verb.";
		case GrammarErrorCode.MA_INFINITIVE_REQUIRED:
			return "You should use infinitive ending with maan/mään as the second verb.";
		case GrammarErrorCode.MISPLACED_SIDESANA:
			return "Sentence should not end with a conjunction.";
		case GrammarErrorCode.MISSING_MAIN_VERB:
			return "Sentence should contain one or more main verbs.";
		case GrammarErrorCode.EXTRA_MAIN_VERB:
			return "Check if sentence contains unnecessary verbs or if a comma is missing.";
		default:
			return "Unknown error";
	}
}
