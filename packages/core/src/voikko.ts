/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Clean TypeScript public API over the libvoikko Finnish VFST runtime port.
 * Original libvoikko concepts and defaults Copyright (C) 2006 - 2015 Harri Pitkänen <hatapitk@iki.fi>.
 */

import {
	UnweightedTransducer,
	type UnweightedTransducerData,
} from "./fst/unweighted-transducer.ts";
import type { GrammarError } from "./grammar/error.ts";
import {
	FinnishGrammarChecker,
	type GrammarCheckOptions,
} from "./grammar/grammar-checker.ts";
import { FinnishHyphenator } from "./hyphenator/finnish-hyphenator.ts";
import type { Analysis } from "./morphology/analysis.ts";
import { FinnishVfstAnalyzer } from "./morphology/finnish-vfst-analyzer.ts";
import { type Sentence, splitSentences } from "./sentence/sentence.ts";
import { AnalyzerToSpellerAdapter } from "./spellchecker/analyzer-speller.ts";
import { FinnishSpellerTweaksWrapper } from "./spellchecker/finnish-speller-tweaks.ts";
import { voikkoSpell } from "./spellchecker/spell.ts";
import type { SuggestionGenerator } from "./spellchecker/suggestion/generators.ts";
import {
	type SuggestionStrategy,
	SuggestionStrategyOcr,
	SuggestionStrategyTyping,
} from "./spellchecker/suggestion/strategies.ts";
import { voikkoSuggest } from "./spellchecker/suggestion/suggest.ts";
import { SpellResult, type Speller, type VoikkoRuntimeOptions } from "./spellchecker/types.ts";
import {
	DEFAULT_OPAQUE_CODE_POINT,
	type Token,
	tokenize,
} from "./tokenizer/tokenizer.ts";
import type { CacheStore, VoikkoCaches } from "./utils/cache.ts";
import { CaseType, voikkoCasetype, voikkoSetCase } from "./utils/case.ts";

export interface VoikkoOptions {
	readonly ignoreDot?: boolean;
	readonly ignoreNumbers?: boolean;
	readonly ignoreUppercase?: boolean;
	readonly ignoreNonwords?: boolean;
	readonly acceptFirstUppercase?: boolean;
	readonly acceptAllUppercase?: boolean;
	readonly acceptExtraHyphens?: boolean;
	readonly acceptMissingHyphens?: boolean;
	readonly acceptTitlesInGc?: boolean;
	readonly acceptUnfinishedParagraphsInGc?: boolean;
	readonly acceptBulletedListsInGc?: boolean;
	readonly acceptDottedListMarkersInGc?: boolean;
	readonly noUglyHyphenation?: boolean;
	readonly hyphenateUnknownWords?: boolean;
	readonly minHyphenatedWordLength?: number;
	readonly suggestionStrategy?: SuggestionStrategy;
	readonly attachTrailingHyphenBeforePunctuation?: boolean;
	readonly recognizeOpaqueTokens?: boolean;
	readonly opaqueCodePoint?: number;
	/** Optional binary contents of `autocorr.vfst` or a pre-loaded transducer for grammar autocorrect rules. */
	readonly autocorrVfst?:
		| Uint8Array
		| ArrayBuffer
		| SharedArrayBuffer
		| UnweightedTransducer
		| UnweightedTransducerData
		| null;
	/**
	 * Optional caches (compatible with `Map`, `LRUCache`, or `BoundedCache`).
	 * Disabled by default.
	 */
	readonly caches?: VoikkoCaches;
}

export type VoikkoDictionaryInput =
	| Uint8Array
	| ArrayBuffer
	| SharedArrayBuffer
	| UnweightedTransducer
	| UnweightedTransducerData;

export class Voikko {
	readonly transducer: UnweightedTransducer;
	private readonly analyzer: FinnishVfstAnalyzer;
	private readonly speller: Speller;
	private readonly hyphenator: FinnishHyphenator;
	private readonly grammarChecker: FinnishGrammarChecker;
	private readonly suggestionGenerator: SuggestionGenerator;
	private readonly spellCache: CacheStore<boolean> | null;
	private readonly suggestCache: CacheStore<readonly string[]> | null;
	private readonly options: VoikkoRuntimeOptions;

	constructor(morVfst: VoikkoDictionaryInput, options?: VoikkoOptions) {
		const runtimeOptions: VoikkoRuntimeOptions = {
			ignoreDot: options?.ignoreDot ?? false,
			ignoreNumbers: options?.ignoreNumbers ?? false,
			ignoreUppercase: options?.ignoreUppercase ?? false,
			ignoreNonwords: options?.ignoreNonwords ?? true,
			acceptFirstUppercase: options?.acceptFirstUppercase ?? true,
			acceptAllUppercase: options?.acceptAllUppercase ?? true,
			acceptExtraHyphens: options?.acceptExtraHyphens ?? false,
			acceptMissingHyphens: options?.acceptMissingHyphens ?? false,
			acceptTitlesInGc: options?.acceptTitlesInGc ?? false,
			acceptUnfinishedParagraphsInGc:
				options?.acceptUnfinishedParagraphsInGc ?? false,
			acceptBulletedListsInGc: options?.acceptBulletedListsInGc ?? false,
			acceptDottedListMarkersInGc:
				options?.acceptDottedListMarkersInGc ?? false,
			attachTrailingHyphenBeforePunctuation:
				options?.attachTrailingHyphenBeforePunctuation ?? false,
			recognizeOpaqueTokens: options?.recognizeOpaqueTokens ?? false,
			opaqueCodePoint: options?.opaqueCodePoint ?? DEFAULT_OPAQUE_CODE_POINT,
		};
		this.options = runtimeOptions;

		const transducer =
			morVfst instanceof UnweightedTransducer
				? morVfst
				: new UnweightedTransducer(morVfst);
		this.transducer = transducer;
		this.analyzer = new FinnishVfstAnalyzer(transducer);
		const baseSpeller = new AnalyzerToSpellerAdapter(this.analyzer);
		this.speller = new FinnishSpellerTweaksWrapper(
			baseSpeller,
			this.analyzer,
			runtimeOptions,
		);

		const hyphenator = new FinnishHyphenator(this.analyzer);
		hyphenator.ignoreDot = runtimeOptions.ignoreDot;
		if (options?.noUglyHyphenation !== undefined) {
			hyphenator.uglyHyphenation = !options.noUglyHyphenation;
		}
		if (options?.hyphenateUnknownWords !== undefined) {
			hyphenator.hyphenateUnknown = options.hyphenateUnknownWords;
		}
		if (options?.minHyphenatedWordLength !== undefined) {
			hyphenator.minHyphenatedWordLength = options.minHyphenatedWordLength;
		}
		this.hyphenator = hyphenator;

		const caches = options?.caches;
		this.spellCache = caches?.spell ?? null;
		this.suggestCache = caches?.suggest ?? null;
		this.grammarChecker = new FinnishGrammarChecker(
			this.speller,
			this.analyzer,
			runtimeOptions,
			options?.autocorrVfst,
			caches,
		);
		this.suggestionGenerator =
			options?.suggestionStrategy === "ocr"
				? new SuggestionStrategyOcr(this.analyzer, 2000)
				: new SuggestionStrategyTyping(this.analyzer, 800);
	}

	private validateOpaqueSuffix(suffix: string): boolean {
		if (suffix.length === 0) {
			return false;
		}
		const caps = voikkoCasetype(suffix, suffix.length);
		if (caps === CaseType.NO_LETTERS) {
			return false;
		}
		if (
			caps !== CaseType.ALL_LOWER &&
			!(caps === CaseType.ALL_UPPER && this.options.acceptAllUppercase)
		) {
			return false;
		}
		const lowerSuffix =
			caps === CaseType.ALL_LOWER
				? suffix
				: voikkoSetCase(CaseType.ALL_LOWER, suffix);
		if (this.speller.spell(`0:${lowerSuffix}`) !== SpellResult.FAILED) {
			return true;
		}
		// Fallback for minimal/custom dictionaries without numeric colon stems
		return (
			this.speller.spell(`a:${lowerSuffix}`) !== SpellResult.FAILED ||
			this.speller.spell(`ä:${lowerSuffix}`) !== SpellResult.FAILED
		);
	}

	private spellUncached(word: string): boolean {
		if (this.options.recognizeOpaqueTokens && word.length > 0) {
			const opaqueCp = this.options.opaqueCodePoint ?? DEFAULT_OPAQUE_CODE_POINT;
			if (word.codePointAt(0) === opaqueCp) {
				const opaqueLen = opaqueCp > 0xffff ? 2 : 1;
				if (word.length === opaqueLen) {
					return true;
				}
				if (word.charCodeAt(opaqueLen) === 0x3a /* ':' */) {
					return this.validateOpaqueSuffix(word.slice(opaqueLen + 1));
				}
				return false;
			}
		}
		return voikkoSpell(this.speller, this.options, word);
	}

	spell(word: string): boolean {
		if (this.spellCache !== null) {
			const hit = this.spellCache.get(word);
			if (hit !== undefined) {
				return hit;
			}
			const result = this.spellUncached(word);
			this.spellCache.set(word, result);
			return result;
		}
		return this.spellUncached(word);
	}

	suggest(word: string): string[] {
		if (this.suggestCache !== null) {
			const hit = this.suggestCache.get(word);
			if (hit !== undefined) {
				return hit.slice();
			}
			const result = voikkoSuggest(this.suggestionGenerator, this.options, word);
			this.suggestCache.set(word, result);
			return result.slice();
		}
		return voikkoSuggest(this.suggestionGenerator, this.options, word);
	}

	/** Clears all attached caches. */
	clearCaches(): void {
		this.spellCache?.clear();
		this.suggestCache?.clear();
		this.grammarChecker.clearCaches();
	}

	analyze(word: string, fullMorphology: boolean = true): Analysis[] {
		if (this.options.recognizeOpaqueTokens && word.length > 0) {
			const opaqueCp = this.options.opaqueCodePoint ?? DEFAULT_OPAQUE_CODE_POINT;
			if (word.codePointAt(0) === opaqueCp) {
				const opaqueLen = opaqueCp > 0xffff ? 2 : 1;
				if (
					word.length <= opaqueLen + 1 ||
					word.charCodeAt(opaqueLen) !== 0x3a /* ':' */
				) {
					return [];
				}
				const suffix = word.slice(opaqueLen + 1);
				const lowerSuffix = voikkoSetCase(CaseType.ALL_LOWER, suffix);
				return this.analyzer.analyze(`0:${lowerSuffix}`, fullMorphology);
			}
		}
		return this.analyzer.analyze(word, fullMorphology);
	}

	attributeValues(attributeName: string): string[] | null {
		return this.analyzer.getAttributeValues(attributeName);
	}

	getHyphenationPattern(word: string): string {
		return this.hyphenator.getHyphenationPattern(word);
	}

	hyphenate(
		word: string,
		separator: string = "-",
		allowContextChanges: boolean = true,
	): string {
		return this.hyphenator.hyphenate(word, separator, allowContextChanges);
	}

	tokens(text: string): Token[] {
		return tokenize(text, this.options);
	}

	sentences(text: string): Sentence[] {
		return splitSentences(this.speller, text, this.options);
	}

	grammarErrors(text: string, options?: GrammarCheckOptions): GrammarError[] {
		return this.grammarChecker.grammarErrors(text, options);
	}

	/**
	 * Context-aware token spell check that handles abbreviations followed by an
	 * adjacent dot punctuation token (e.g. `esim` + `.` -> `esim.`) when `ignoreDot`
	 * is false, and delegates `opaque` tokens to `spell()`.
	 */
	spellToken(tokens: readonly Token[], index: number): boolean {
		const tok = tokens[index];
		if (!tok) return true;
		if (tok.type === "opaque") {
			return this.spell(tok.text);
		}
		if (tok.type !== "word") {
			return true;
		}
		if (this.spell(tok.text)) {
			return true;
		}
		if (!this.options.ignoreDot) {
			const next = tokens[index + 1];
			if (
				next !== undefined &&
				next.type === "punctuation" &&
				next.text === "." &&
				next.start === tok.start + tok.length
			) {
				return this.spell(`${tok.text}.`);
			}
		}
		return false;
	}
}
