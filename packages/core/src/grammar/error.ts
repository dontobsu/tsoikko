/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/grammar/error.hpp, src/grammar/error.cpp).
 * Original Code Copyright (C) 2008 - 2012 Harri Pitkänen <hatapitk@iki.fi>.
 */

export type GrammarErrorCode =
	| "invalid_spelling"
	| "extra_whitespace"
	| "space_before_punctuation"
	| "extra_comma"
	| "invalid_sentence_starter"
	| "write_first_lowercase"
	| "write_first_uppercase"
	| "repeating_word"
	| "terminating_punctuation_missing"
	| "invalid_punctuation_at_end_of_quotation"
	| "foreign_quotation_mark"
	| "misplaced_closing_parenthesis"
	| "negative_verb_mismatch"
	| "a_infinitive_required"
	| "ma_infinitive_required"
	| "misplaced_sidesana"
	| "missing_main_verb"
	| "extra_main_verb";

export interface RawGrammarError {
	readonly code: GrammarErrorCode;
	readonly start: number;
	readonly length: number;
	readonly suggestions: readonly string[];
}

export interface GrammarError extends RawGrammarError {
	readonly description: string;
}

export function getGrammarErrorDescription(
	code: GrammarErrorCode,
	language: string = "fi",
): string {
	if (language.startsWith("fi")) {
		switch (code) {
			case "invalid_spelling":
				return "Virheellinen kirjoitusasu";
			case "extra_whitespace":
				return "Poista ylimääräinen väli.";
			case "space_before_punctuation":
				return "Ylimääräinen väli välimerkin edessä";
			case "extra_comma":
				return "Poista ylimääräinen pilkku.";
			case "invalid_sentence_starter":
				return "Virheellinen virkkeen aloittava merkki";
			case "write_first_lowercase":
				return "Harkitse sanan kirjoittamista pienellä alkukirjaimella.";
			case "write_first_uppercase":
				return "Sana on kirjoitettava isolla alkukirjaimella.";
			case "repeating_word":
				return "Sana on kirjoitettu kahteen kertaan.";
			case "terminating_punctuation_missing":
				return "Välimerkki puuttuu virkkeen lopusta.";
			case "invalid_punctuation_at_end_of_quotation":
				return "Virheelliset välimerkit lainauksen lopussa";
			case "foreign_quotation_mark":
				return "Suomenkieliseen tekstiin sopimaton lainausmerkki";
			case "misplaced_closing_parenthesis":
				return "Väärin sijoitettu sulkumerkki";
			case "negative_verb_mismatch":
				return "Kieltoverbi ja pääverbi eivät sovi yhteen.";
			case "a_infinitive_required":
				return "Jälkimmäisen verbin tulisi olla a/ä-päätteisessä infinitiivissä.";
			case "ma_infinitive_required":
				return "Jälkimmäisen verbin tulisi olla maan/mään-päätteisessä infinitiivissä.";
			case "misplaced_sidesana":
				return "Sidesana (ja, tai, mutta, ...) ei voi olla virkkeen viimeinen sana.";
			case "missing_main_verb":
				return "Tarkista, puuttuuko virkkeestä pääverbi tai -verbejä.";
			case "extra_main_verb":
				return "Virkkeestä saattaa puuttua pilkku, tai siinä voi olla ylimääräinen verbi.";
		}
	}

	switch (code) {
		case "invalid_spelling":
			return "Incorrect spelling of word(s)";
		case "extra_whitespace":
			return "Remove extra space.";
		case "space_before_punctuation":
			return "Remove space before punctuation.";
		case "extra_comma":
			return "Remove extra comma.";
		case "invalid_sentence_starter":
			return "Invalid character at the start of a sentence";
		case "write_first_lowercase":
			return "Consider changing first letter to lower case.";
		case "write_first_uppercase":
			return "Change first letter to upper case.";
		case "repeating_word":
			return "Remove duplicate word.";
		case "terminating_punctuation_missing":
			return "Terminating punctuation is missing.";
		case "invalid_punctuation_at_end_of_quotation":
			return "Invalid punctuation at the end of quotation";
		case "foreign_quotation_mark":
			return "Foreign quotation mark";
		case "misplaced_closing_parenthesis":
			return "Misplaced closing parenthesis";
		case "negative_verb_mismatch":
			return "Mismatched negative and verb";
		case "a_infinitive_required":
			return "You should use infinitive ending with a/ä as the second verb.";
		case "ma_infinitive_required":
			return "You should use infinitive ending with maan/mään as the second verb.";
		case "misplaced_sidesana":
			return "Sentence should not end with a conjunction.";
		case "missing_main_verb":
			return "Sentence should contain one or more main verbs.";
		case "extra_main_verb":
			return "Check if sentence contains unnecessary verbs or if a comma is missing.";
	}
}
