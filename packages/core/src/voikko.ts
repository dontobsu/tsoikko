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
import { type GrammarError } from "./grammar/error.ts";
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
import { SpellerCache } from "./spellchecker/speller-cache.ts";
import type { SuggestionGenerator } from "./spellchecker/suggestion/generators.ts";
import {
	SuggestionStrategyOcr,
	SuggestionStrategyType,
	type SuggestionStrategyTypeValue,
	SuggestionStrategyTyping,
} from "./spellchecker/suggestion/strategies.ts";
import { voikkoSuggest } from "./spellchecker/suggestion/suggest.ts";
import { SpellResult, type Speller, type VoikkoRuntimeOptions } from "./spellchecker/types.ts";
import {
	DEFAULT_OPAQUE_CODE_POINT,
	type Token,
	tokenize,
	TokenType,
} from "./tokenizer/tokenizer.ts";
import type { CacheStore, VoikkoCaches } from "./utils/cache.ts";
import { CaseType, voikkoCasetype, voikkoSetCase } from "./utils/case.ts";

export interface VoikkoOptions {
	ignoreDot?: boolean;
	ignoreNumbers?: boolean;
	ignoreUppercase?: boolean;
	ignoreNonwords?: boolean;
	acceptFirstUppercase?: boolean;
	acceptAllUppercase?: boolean;
	acceptExtraHyphens?: boolean;
	acceptMissingHyphens?: boolean;
	acceptTitlesInGc?: boolean;
	acceptUnfinishedParagraphsInGc?: boolean;
	acceptBulletedListsInGc?: boolean;
	acceptDottedListMarkersInGc?: boolean;
	noUglyHyphenation?: boolean;
	hyphenateUnknownWords?: boolean;
	minHyphenatedWordLength?: number;
	spellerCacheSize?: number;
	suggestionStrategy?: SuggestionStrategyTypeValue;
	attachTrailingHyphenBeforePunctuation?: boolean;
	recognizeOpaqueTokens?: boolean;
	opaqueCodePoint?: number;
	/** Optional binary contents of autocorr.vfst or a pre-loaded UnweightedTransducer for grammar autocorrect rules. */
	autocorrVfst?:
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
	caches?: VoikkoCaches;
}

export interface VoikkoInitOptions extends VoikkoOptions {
	/** Binary contents of mor.vfst, a pre-loaded UnweightedTransducer, or shared transducer data. */
	readonly morVfst:
		| Uint8Array
		| ArrayBuffer
		| SharedArrayBuffer
		| UnweightedTransducer
		| UnweightedTransducerData;
}

export class Voikko {
	readonly transducer: UnweightedTransducer;
	readonly analyzer: FinnishVfstAnalyzer;
	readonly speller: Speller;
	readonly hyphenator: FinnishHyphenator;
	readonly grammarChecker: FinnishGrammarChecker;
	private suggestionGenerator: SuggestionGenerator;
	private spellerCache: SpellerCache | null;
	private readonly spellCache: CacheStore<boolean> | null;
	private readonly suggestCache: CacheStore<readonly string[]> | null;

	private readonly options: VoikkoRuntimeOptions = {
		ignoreDot: false,
		ignoreNumbers: false,
		ignoreUppercase: false,
		ignoreNonwords: true,
		acceptFirstUppercase: true,
		acceptAllUppercase: true,
		acceptExtraHyphens: false,
		acceptMissingHyphens: false,
		acceptTitlesInGc: false,
		acceptUnfinishedParagraphsInGc: false,
		acceptBulletedListsInGc: false,
		acceptDottedListMarkersInGc: false,
		attachTrailingHyphenBeforePunctuation: false,
		recognizeOpaqueTokens: false,
		opaqueCodePoint: DEFAULT_OPAQUE_CODE_POINT,
	};

	constructor(
		init:
			| VoikkoInitOptions
			| Uint8Array
			| ArrayBuffer
			| SharedArrayBuffer
			| UnweightedTransducer
			| UnweightedTransducerData,
		extraOptions?: VoikkoOptions,
	) {
		const isInitOptions =
			typeof init === "object" &&
			init !== null &&
			"morVfst" in init &&
			!(init instanceof Uint8Array) &&
			!(init instanceof ArrayBuffer) &&
			!(
				typeof SharedArrayBuffer !== "undefined" &&
				init instanceof SharedArrayBuffer
			) &&
			!(init instanceof UnweightedTransducer);
		const raw = isInitOptions ? init.morVfst : init;
		const initOpts = isInitOptions ? { ...init, ...extraOptions } : extraOptions;

		this.transducer =
			raw instanceof UnweightedTransducer ? raw : new UnweightedTransducer(raw);
		this.analyzer = new FinnishVfstAnalyzer(this.transducer);
		const baseSpeller = new AnalyzerToSpellerAdapter(this.analyzer);
		this.speller = new FinnishSpellerTweaksWrapper(
			baseSpeller,
			this.analyzer,
			this.options,
		);
		this.hyphenator = new FinnishHyphenator(this.analyzer);
		this.spellCache = initOpts?.caches?.spell ?? null;
		this.suggestCache = initOpts?.caches?.suggest ?? null;
		this.grammarChecker = new FinnishGrammarChecker(
			this.speller,
			this.analyzer,
			this.options,
			initOpts?.autocorrVfst,
			initOpts?.caches,
		);
		this.suggestionGenerator = new SuggestionStrategyTyping(this.analyzer, 800);
		this.spellerCache = null;

		if (initOpts) {
			if (initOpts.ignoreDot !== undefined) this.setIgnoreDot(initOpts.ignoreDot);
			if (initOpts.ignoreNumbers !== undefined)
				this.setIgnoreNumbers(initOpts.ignoreNumbers);
			if (initOpts.ignoreUppercase !== undefined)
				this.setIgnoreUppercase(initOpts.ignoreUppercase);
			if (initOpts.ignoreNonwords !== undefined)
				this.setIgnoreNonwords(initOpts.ignoreNonwords);
			if (initOpts.acceptFirstUppercase !== undefined)
				this.setAcceptFirstUppercase(initOpts.acceptFirstUppercase);
			if (initOpts.acceptAllUppercase !== undefined)
				this.setAcceptAllUppercase(initOpts.acceptAllUppercase);
			if (initOpts.acceptExtraHyphens !== undefined)
				this.setAcceptExtraHyphens(initOpts.acceptExtraHyphens);
			if (initOpts.acceptMissingHyphens !== undefined)
				this.setAcceptMissingHyphens(initOpts.acceptMissingHyphens);
			if (initOpts.acceptTitlesInGc !== undefined)
				this.setAcceptTitlesInGc(initOpts.acceptTitlesInGc);
			if (initOpts.acceptUnfinishedParagraphsInGc !== undefined)
				this.setAcceptUnfinishedParagraphsInGc(
					initOpts.acceptUnfinishedParagraphsInGc,
				);
			if (initOpts.acceptBulletedListsInGc !== undefined)
				this.setAcceptBulletedListsInGc(initOpts.acceptBulletedListsInGc);
			if (initOpts.acceptDottedListMarkersInGc !== undefined)
				this.setAcceptDottedListMarkersInGc(
					initOpts.acceptDottedListMarkersInGc,
				);
			if (initOpts.noUglyHyphenation !== undefined)
				this.setNoUglyHyphenation(initOpts.noUglyHyphenation);
			if (initOpts.hyphenateUnknownWords !== undefined)
				this.setHyphenateUnknownWords(initOpts.hyphenateUnknownWords);
			if (initOpts.minHyphenatedWordLength !== undefined)
				this.setMinHyphenatedWordLength(initOpts.minHyphenatedWordLength);
			if (initOpts.spellerCacheSize !== undefined)
				this.setSpellerCacheSize(initOpts.spellerCacheSize);
			if (initOpts.suggestionStrategy !== undefined)
				this.setSuggestionStrategy(initOpts.suggestionStrategy);
			if (initOpts.attachTrailingHyphenBeforePunctuation !== undefined)
				this.setAttachTrailingHyphenBeforePunctuation(
					initOpts.attachTrailingHyphenBeforePunctuation,
				);
			if (initOpts.recognizeOpaqueTokens !== undefined)
				this.setRecognizeOpaqueTokens(initOpts.recognizeOpaqueTokens);
			if (initOpts.opaqueCodePoint !== undefined)
				this.setOpaqueCodePoint(initOpts.opaqueCodePoint);
		}
	}

	spell(word: string): boolean {
		if (this.spellCache !== null) {
			const hit = this.spellCache.get(word);
			if (hit !== undefined) {
				return hit;
			}
			const result = voikkoSpell(this.speller, this.spellerCache, this.options, word);
			this.spellCache.set(word, result);
			return result;
		}
		return voikkoSpell(this.speller, this.spellerCache, this.options, word);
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

	/** Clears all attached caches (consumer-provided caches and optional `SpellerCache`). */
	clearCaches(): void {
		this.spellCache?.clear();
		this.suggestCache?.clear();
		this.spellerCache?.clear();
		this.grammarChecker.clearCaches();
	}

	analyze(word: string, fullMorphology: boolean = true): Analysis[] {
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

	grammarErrors(
		text: string,
		language: string = "fi",
		options?: GrammarCheckOptions,
	): GrammarError[] {
		return this.grammarChecker.grammarErrors(text, language, options);
	}

	/**
	 * Validates a Finnish colon-attached inflection suffix for an opaque placeholder
	 * token (e.g. `"n"`, `"ssa"`, `"ään"`, `"lle"`), using the loaded dictionary's
	 * symbol/abbreviation inflection rules.
	 */
	validateOpaqueSuffix(suffix: string): boolean {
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

	/**
	 * Checks an `OPAQUE` token's spelling: bare placeholders are always valid,
	 * while colon-inflected placeholders (`\uFFFC:<suffix>`) validate `<suffix>`.
	 */
	spellOpaque(tokenText: string): boolean {
		const colonIdx = tokenText.indexOf(":");
		if (colonIdx === -1) {
			return tokenText.length > 0;
		}
		return this.validateOpaqueSuffix(tokenText.slice(colonIdx + 1));
	}

	/**
	 * Returns morphological analyses for the inflection suffix attached to an `OPAQUE`
	 * token (e.g. `"\uFFFC:ssa"` -> `SIJAMUOTO: "sisaolento"`, `NUMBER: "singular"`).
	 */
	analyzeOpaque(tokenText: string, fullMorphology: boolean = true): Analysis[] {
		const colonIdx = tokenText.indexOf(":");
		if (colonIdx === -1) {
			return [];
		}
		const suffix = tokenText.slice(colonIdx + 1);
		if (suffix.length === 0) {
			return [];
		}
		const lowerSuffix = voikkoSetCase(CaseType.ALL_LOWER, suffix);
		return this.analyzer.analyze(`0:${lowerSuffix}`, fullMorphology);
	}

	/**
	 * Context-aware token spell check that handles abbreviations followed by an
	 * adjacent dot punctuation token (e.g. `esim` + `.` -> `esim.`) when `ignoreDot`
	 * is false, and validates `OPAQUE` token suffixes.
	 */
	spellToken(tokens: readonly Token[], index: number): boolean {
		const tok = tokens[index];
		if (!tok) return true;
		if (tok.type === TokenType.OPAQUE) {
			return this.spellOpaque(tok.text);
		}
		if (tok.type !== TokenType.WORD) {
			return true;
		}
		if (this.spell(tok.text)) {
			return true;
		}
		if (!this.options.ignoreDot) {
			const next = tokens[index + 1];
			if (
				next !== undefined &&
				next.type === TokenType.PUNCTUATION &&
				next.text === "." &&
				next.start === tok.start + tok.length
			) {
				return this.spell(`${tok.text}.`);
			}
		}
		return false;
	}

	setIgnoreDot(value: boolean): void {
		if (this.options.ignoreDot !== value) {
			this.options.ignoreDot = value;
			this.hyphenator.ignoreDot = value;
			this.spellCache?.clear();
			this.suggestCache?.clear();
		}
	}

	setIgnoreNumbers(value: boolean): void {
		if (this.options.ignoreNumbers !== value) {
			this.options.ignoreNumbers = value;
			this.spellCache?.clear();
			this.suggestCache?.clear();
		}
	}

	setIgnoreUppercase(value: boolean): void {
		if (this.options.ignoreUppercase !== value) {
			this.options.ignoreUppercase = value;
			this.spellCache?.clear();
			this.suggestCache?.clear();
		}
	}

	setIgnoreNonwords(value: boolean): void {
		if (this.options.ignoreNonwords !== value) {
			this.options.ignoreNonwords = value;
			this.spellCache?.clear();
			this.suggestCache?.clear();
		}
	}

	setAcceptFirstUppercase(value: boolean): void {
		if (this.options.acceptFirstUppercase !== value) {
			this.options.acceptFirstUppercase = value;
			this.spellCache?.clear();
			this.suggestCache?.clear();
		}
	}

	setAcceptAllUppercase(value: boolean): void {
		if (this.options.acceptAllUppercase !== value) {
			this.options.acceptAllUppercase = value;
			this.spellCache?.clear();
			this.suggestCache?.clear();
		}
	}

	setAcceptExtraHyphens(value: boolean): void {
		if (this.options.acceptExtraHyphens !== value) {
			this.options.acceptExtraHyphens = value;
			this.spellCache?.clear();
			this.suggestCache?.clear();
			this.spellerCache?.clear();
			this.grammarChecker.clearDotCache();
		}
	}

	setAcceptMissingHyphens(value: boolean): void {
		if (this.options.acceptMissingHyphens !== value) {
			this.options.acceptMissingHyphens = value;
			this.spellCache?.clear();
			this.suggestCache?.clear();
			this.spellerCache?.clear();
			this.grammarChecker.clearDotCache();
		}
	}

	setAcceptTitlesInGc(value: boolean): void {
		this.options.acceptTitlesInGc = value;
	}

	setAcceptUnfinishedParagraphsInGc(value: boolean): void {
		this.options.acceptUnfinishedParagraphsInGc = value;
	}

	setAcceptBulletedListsInGc(value: boolean): void {
		this.options.acceptBulletedListsInGc = value;
	}

	setAcceptDottedListMarkersInGc(value: boolean): void {
		this.options.acceptDottedListMarkersInGc = value;
	}

	setNoUglyHyphenation(value: boolean): void {
		this.hyphenator.uglyHyphenation = !value;
	}

	setHyphenateUnknownWords(value: boolean): void {
		this.hyphenator.hyphenateUnknown = value;
	}

	setMinHyphenatedWordLength(value: number): void {
		this.hyphenator.minHyphenatedWordLength = value;
	}

	setAttachTrailingHyphenBeforePunctuation(value: boolean): void {
		this.options.attachTrailingHyphenBeforePunctuation = value;
	}

	setRecognizeOpaqueTokens(value: boolean): void {
		this.options.recognizeOpaqueTokens = value;
	}

	setOpaqueCodePoint(codePoint: number): void {
		this.options.opaqueCodePoint = codePoint;
	}

	setSpellerCacheSize(value: number): void {
		if (this.spellerCache !== null) {
			if (this.spellerCache.getSizeParam() !== value) {
				this.spellerCache = value >= 0 ? new SpellerCache(value) : null;
			}
		} else if (value >= 0) {
			this.spellerCache = new SpellerCache(value);
		}
	}

	setSuggestionStrategy(strategy: SuggestionStrategyTypeValue): void {
		this.suggestCache?.clear();
		if (strategy === SuggestionStrategyType.OCR) {
			this.suggestionGenerator = new SuggestionStrategyOcr(this.analyzer, 2000);
		} else {
			this.suggestionGenerator = new SuggestionStrategyTyping(this.analyzer, 800);
		}
	}
}
