/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko:
 *   src/grammar/GrammarChecker.cpp
 *   src/grammar/FinnishGrammarChecker.cpp
 *   src/grammar/FinnishRuleEngine.cpp
 * Original Code Copyright (C) 2009 - 2015 Harri Pitkänen <hatapitk@iki.fi>.
 */

import type {
	UnweightedTransducer,
	UnweightedTransducerData,
} from "../fst/unweighted-transducer.ts";
import type { FinnishVfstAnalyzer } from "../morphology/finnish-vfst-analyzer.ts";
import {
	type Speller,
	SpellResult,
	type SpellResultValue,
	type VoikkoRuntimeOptions,
} from "../spellchecker/types.ts";
import { TokenType } from "../tokenizer/tokenizer.ts";
import type { CacheStore } from "../utils/cache.ts";
import { checkCapitalization } from "./capitalization-check.ts";
import {
	checkCompoundVerb,
	checkMissingVerb,
	checkNegativeVerb,
	checkSidesana,
	gcEndPunctuation,
	gcLocalPunctuation,
	gcPunctuationOfQuotations,
	gcRepeatingWords,
} from "./checks.ts";
import {
	getGrammarErrorShortDescription,
	type GrammarError,
	GrammarErrorCode,
	type GrammarErrorCodeValue,
	type RawGrammarError,
} from "./error.ts";
import { analyseParagraph } from "./finnish-analysis.ts";
import { appendSortedGrammarError } from "./types.ts";
import { VfstAutocorrectCheck } from "./vfst-autocorrect-check.ts";

export interface GrammarCheckerCaches {
	readonly grammarToken?: CacheStore<number> | null;
	readonly dotWord?: CacheStore<boolean> | null;
}

export interface GrammarCheckOptions {
	/**
	 * Error codes to exclude from this check. Underlying rule passes whose
	 * error codes are all disabled are skipped entirely.
	 */
	readonly disabledErrorCodes?:
		| ReadonlySet<GrammarErrorCodeValue>
		| readonly GrammarErrorCodeValue[];
}

function normalizeDisabledCodes(
	disabled?:
		| ReadonlySet<GrammarErrorCodeValue>
		| readonly GrammarErrorCodeValue[],
): ReadonlySet<GrammarErrorCodeValue> | null {
	if (disabled === undefined) {
		return null;
	}
	if (Array.isArray(disabled)) {
		return disabled.length > 0 ? new Set(disabled) : null;
	}
	const set = disabled as ReadonlySet<GrammarErrorCodeValue>;
	return set.size > 0 ? set : null;
}

function wrapDotWordSpeller(
	speller: Speller,
	dotWordCache: CacheStore<boolean>,
): Speller {
	return {
		spell(word: string): SpellResultValue {
			const hit = dotWordCache.get(word);
			if (hit !== undefined) {
				return hit ? SpellResult.OK : SpellResult.FAILED;
			}
			const res = speller.spell(word);
			dotWordCache.set(word, res !== SpellResult.FAILED);
			return res;
		},
	};
}

export class FinnishGrammarChecker {
	private readonly sentenceSpeller: Speller;
	private readonly analyzer: FinnishVfstAnalyzer;
	private readonly options: VoikkoRuntimeOptions;
	private readonly autocorrectCheck: VfstAutocorrectCheck | null;
	private readonly tokenCache: CacheStore<number> | null;
	private readonly dotWordCache: CacheStore<boolean> | null;

	constructor(
		speller: Speller,
		analyzer: FinnishVfstAnalyzer,
		options: VoikkoRuntimeOptions,
		autocorrVfst?:
			| Uint8Array
			| ArrayBuffer
			| SharedArrayBuffer
			| UnweightedTransducer
			| UnweightedTransducerData
			| null,
		caches?: GrammarCheckerCaches,
	) {
		this.dotWordCache = caches?.dotWord ?? null;
		this.sentenceSpeller =
			this.dotWordCache !== null
				? wrapDotWordSpeller(speller, this.dotWordCache)
				: speller;
		this.analyzer = analyzer;
		this.options = options;
		this.autocorrectCheck =
			autocorrVfst != null ? new VfstAutocorrectCheck(autocorrVfst) : null;
		this.tokenCache = caches?.grammarToken ?? null;
	}

	clearDotCache(): void {
		this.dotWordCache?.clear();
	}

	clearCaches(): void {
		this.tokenCache?.clear();
		this.dotWordCache?.clear();
	}

	checkParagraphRaw(
		paragraph: string,
		disabledCodes?: ReadonlySet<GrammarErrorCodeValue> | null,
	): RawGrammarError[] {
		if (paragraph.length === 0) {
			return [];
		}

		const disabled = disabledCodes ?? null;
		const errors: RawGrammarError[] = [];
		const appendError = (entry: RawGrammarError): void => {
			if (disabled !== null && disabled.has(entry.errorCode)) {
				return;
			}
			appendSortedGrammarError(errors, entry);
		};

		const para = analyseParagraph(
			this.sentenceSpeller,
			this.analyzer,
			paragraph,
			this.options,
			this.tokenCache,
		);
		if (para === null || para.sentences.length === 0) {
			return errors;
		}

		// If paragraph is a single sentence without any whitespace, skip grammar checking
		// unless it is a single-word sentence (e.g. "juokse!"). Avoids false positives on
		// bare URLs or similar strings.
		if (para.sentences.length === 1) {
			const sentence = para.sentences[0]!;
			let hasWhitespace = false;
			for (let i = 0; i < sentence.tokens.length; i++) {
				if (sentence.tokens[i]!.type === TokenType.WHITESPACE) {
					hasWhitespace = true;
					break;
				}
			}
			if (!hasWhitespace) {
				if (
					sentence.tokens.length > 2 ||
					sentence.tokens.length === 0 ||
					sentence.tokens[0]!.type !== TokenType.WORD
				) {
					return errors;
				}
			}
		}

		const runLocalPunct =
			disabled === null ||
			!disabled.has(GrammarErrorCode.EXTRA_WHITESPACE) ||
			!disabled.has(GrammarErrorCode.SPACE_BEFORE_PUNCTUATION) ||
			!disabled.has(GrammarErrorCode.EXTRA_COMMA) ||
			!disabled.has(GrammarErrorCode.INVALID_SENTENCE_STARTER);
		const runQuotes =
			disabled === null ||
			!disabled.has(GrammarErrorCode.INVALID_PUNCTUATION_AT_END_OF_QUOTATION) ||
			!disabled.has(GrammarErrorCode.FOREIGN_QUOTATION_MARK);
		const runRepeating =
			disabled === null || !disabled.has(GrammarErrorCode.REPEATING_WORD);
		const runMissingVerb =
			disabled === null ||
			!disabled.has(GrammarErrorCode.MISSING_MAIN_VERB) ||
			!disabled.has(GrammarErrorCode.EXTRA_MAIN_VERB);
		const runNegativeVerb =
			disabled === null ||
			!disabled.has(GrammarErrorCode.NEGATIVE_VERB_MISMATCH);
		const runCompoundVerb =
			disabled === null ||
			!disabled.has(GrammarErrorCode.A_INFINITIVE_REQUIRED) ||
			!disabled.has(GrammarErrorCode.MA_INFINITIVE_REQUIRED);
		const runSidesana =
			disabled === null || !disabled.has(GrammarErrorCode.MISPLACED_SIDESANA);
		const runAutocorrect =
			this.autocorrectCheck !== null &&
			(disabled === null || !disabled.has(GrammarErrorCode.INVALID_SPELLING));
		const runCapitalization =
			disabled === null ||
			!disabled.has(GrammarErrorCode.WRITE_FIRST_LOWERCASE) ||
			!disabled.has(GrammarErrorCode.WRITE_FIRST_UPPERCASE) ||
			!disabled.has(GrammarErrorCode.MISPLACED_CLOSING_PARENTHESIS);
		const runEndPunct =
			disabled === null ||
			!disabled.has(GrammarErrorCode.TERMINATING_PUNCTUATION_MISSING);

		for (let i = 0; i < para.sentences.length; i++) {
			const sentence = para.sentences[i]!;
			if (runLocalPunct) gcLocalPunctuation(sentence, appendError);
			if (runQuotes) gcPunctuationOfQuotations(sentence, appendError);
			if (runRepeating) gcRepeatingWords(sentence, appendError);
			if (runMissingVerb) checkMissingVerb(sentence, this.options, appendError);
			if (runNegativeVerb) checkNegativeVerb(sentence, appendError);
			if (runCompoundVerb) checkCompoundVerb(sentence, appendError);
			if (runSidesana) checkSidesana(sentence, appendError);
			if (runAutocorrect) {
				this.autocorrectCheck!.check(sentence, appendError);
			}
		}

		if (runCapitalization) {
			checkCapitalization(para, this.options, appendError);
		}
		if (runEndPunct) {
			gcEndPunctuation(para, this.options, appendError);
		}

		return errors;
	}

	/**
	 * Checks one or more newline-separated paragraphs for Finnish grammar errors,
	 * matching the multi-paragraph behavior of libvoikko's `Voikko.grammarErrors()`.
	 */
	grammarErrors(
		text: string,
		language: string = "fi",
		options?: GrammarCheckOptions,
	): GrammarError[] {
		if (text.length === 0) {
			return [];
		}

		const disabled = normalizeDisabledCodes(options?.disabledErrorCodes);
		const result: GrammarError[] = [];
		let offset = 0;
		const len = text.length;

		while (offset <= len) {
			const nl = text.indexOf("\n", offset);
			const end = nl === -1 ? len : nl;
			if (end > offset) {
				const paragraph = text.slice(offset, end);
				const rawErrors = this.checkParagraphRaw(paragraph, disabled);
				for (let i = 0; i < rawErrors.length; i++) {
					const e = rawErrors[i]!;
					result.push({
						errorCode: e.errorCode,
						startPos: offset + e.startPos,
						errorLen: e.errorLen,
						suggestions: e.suggestions,
						shortDescription: getGrammarErrorShortDescription(
							e.errorCode,
							language,
						),
					});
				}
			}
			if (nl === -1) {
				break;
			}
			offset = nl + 1;
		}

		return result;
	}
}
