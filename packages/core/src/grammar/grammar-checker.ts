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
	getGrammarErrorDescription,
	type GrammarError,
	type GrammarErrorCode,
	type RawGrammarError,
} from "./error.ts";
import { analyseParagraph } from "./finnish-analysis.ts";
import { appendSortedGrammarError } from "./types.ts";
import { VfstAutocorrectCheck } from "./vfst-autocorrect-check.ts";

export interface GrammarCheckerCaches {
	readonly grammarToken?: CacheStore<NonNullable<unknown>, unknown> | null;
	readonly dotWord?: CacheStore<boolean> | null;
}

export interface GrammarCheckOptions {
	/** Language for localized error `description` (`"fi"` or `"en"`). Default: `"fi"`. */
	readonly language?: string;
	/**
	 * Error codes to exclude from this check. Underlying rule passes whose
	 * error codes are all disabled are skipped entirely.
	 */
	readonly disabledErrorCodes?:
		| ReadonlySet<GrammarErrorCode>
		| readonly GrammarErrorCode[];
}

function normalizeDisabledCodes(
	disabled?:
		| ReadonlySet<GrammarErrorCode>
		| readonly GrammarErrorCode[],
): ReadonlySet<GrammarErrorCode> | null {
	if (disabled === undefined) {
		return null;
	}
	if (Array.isArray(disabled)) {
		return disabled.length > 0 ? new Set(disabled) : null;
	}
	const set = disabled as ReadonlySet<GrammarErrorCode>;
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
	private readonly tokenCache: CacheStore<NonNullable<unknown>, unknown> | null;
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

	clearCaches(): void {
		this.tokenCache?.clear();
		this.dotWordCache?.clear();
	}

	checkParagraphRaw(
		paragraph: string,
		disabledCodes?: ReadonlySet<GrammarErrorCode> | null,
	): RawGrammarError[] {
		if (paragraph.length === 0) {
			return [];
		}

		const disabled = disabledCodes ?? null;
		const errors: RawGrammarError[] = [];
		const appendError = (entry: RawGrammarError): void => {
			if (disabled !== null && disabled.has(entry.code)) {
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
				if (sentence.tokens[i]!.type === "whitespace") {
					hasWhitespace = true;
					break;
				}
			}
			if (!hasWhitespace) {
				if (
					sentence.tokens.length > 2 ||
					sentence.tokens.length === 0 ||
					sentence.tokens[0]!.type !== "word"
				) {
					return errors;
				}
			}
		}

		const runLocalPunct =
			disabled === null ||
			!disabled.has("extra_whitespace") ||
			!disabled.has("space_before_punctuation") ||
			!disabled.has("extra_comma") ||
			!disabled.has("invalid_sentence_starter");
		const runQuotes =
			disabled === null ||
			!disabled.has("invalid_punctuation_at_end_of_quotation") ||
			!disabled.has("foreign_quotation_mark");
		const runRepeating =
			disabled === null || !disabled.has("repeating_word");
		const runMissingVerb =
			disabled === null ||
			!disabled.has("missing_main_verb") ||
			!disabled.has("extra_main_verb");
		const runNegativeVerb =
			disabled === null || !disabled.has("negative_verb_mismatch");
		const runCompoundVerb =
			disabled === null ||
			!disabled.has("a_infinitive_required") ||
			!disabled.has("ma_infinitive_required");
		const runSidesana =
			disabled === null || !disabled.has("misplaced_sidesana");
		const runAutocorrect =
			this.autocorrectCheck !== null &&
			(disabled === null || !disabled.has("invalid_spelling"));
		const runCapitalization =
			disabled === null ||
			!disabled.has("write_first_lowercase") ||
			!disabled.has("write_first_uppercase") ||
			!disabled.has("misplaced_closing_parenthesis");
		const runEndPunct =
			disabled === null || !disabled.has("terminating_punctuation_missing");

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
	 * Checks one or more newline-separated paragraphs for Finnish grammar errors.
	 */
	grammarErrors(
		text: string,
		options?: GrammarCheckOptions,
	): GrammarError[] {
		if (text.length === 0) {
			return [];
		}

		const language = options?.language ?? "fi";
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
						code: e.code,
						start: offset + e.start,
						length: e.length,
						suggestions: e.suggestions,
						description: getGrammarErrorDescription(e.code, language),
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
