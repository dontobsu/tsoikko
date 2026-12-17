/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko
 * (src/hyphenator/AnalyzerToFinnishHyphenatorAdapter.cpp, src/hyphenator/interface.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2006 - 2011
 * the Initial Developer. All Rights Reserved.
 */

import { lowerCode as simpleLower } from "../character/simple-char.ts";
import type { Analysis } from "../morphology/analysis.ts";
import type { FinnishVfstAnalyzer } from "../morphology/finnish-vfst-analyzer.ts";
import { VOIKKO_CONSONANTS, VOIKKO_VOWELS, voikkoIsNonword } from "../utils/case.ts";

const SPLIT_VOWELS = [
	"ae",
	"ao",
	"ea",
	"eo",
	"ia",
	"io",
	"oa",
	"oe",
	"ua",
	"ue",
	"ye",
	"e\u00e4",
	"e\u00f6",
	"i\u00e4",
	"i\u00f6",
	"y\u00e4",
	"\u00e4e",
	"\u00f6e",
];

const LONG_CONSONANTS = ["shtsh", "\u0161t\u0161", "tsh", "t\u0161", "zh"];
const SPLIT_AFTER = ["ie", "ai"];
const SPECIAL_BEFORE_CV = "/.:&%'";
const MAX_HYPHEN_ANALYSIS_COUNT = 31;

function isVowelChar(ch: string): boolean {
	return VOIKKO_VOWELS.indexOf(ch) !== -1;
}

function isConsonantChar(ch: string): boolean {
	return VOIKKO_CONSONANTS.indexOf(ch) !== -1;
}

export class FinnishHyphenator {
	private readonly analyzer: FinnishVfstAnalyzer;
	uglyHyphenation = true;
	hyphenateUnknown = true;
	minHyphenatedWordLength = 2;
	ignoreDot = false;

	constructor(analyzer: FinnishVfstAnalyzer) {
		this.analyzer = analyzer;
	}

	setUglyHyphenation(value: boolean): void {
		this.uglyHyphenation = value;
	}

	setHyphenateUnknown(value: boolean): void {
		this.hyphenateUnknown = value;
	}

	setMinHyphenatedWordLength(value: number): void {
		this.minHyphenatedWordLength = value;
	}

	setIgnoreDot(value: boolean): void {
		this.ignoreDot = value;
	}

	getHyphenationPattern(word: string): string {
		const wlen = word.length;
		if (wlen < this.minHyphenatedWordLength) {
			return " ".repeat(wlen);
		}

		const { hyphenations, dotRemoved } = this.splitCompounds(word);
		const effLen = wlen - (dotRemoved ? 1 : 0);
		for (let i = 0; i < hyphenations.length; i++) {
			this.compoundHyphenation(word, hyphenations[i]!, effLen);
		}
		return this.intersectHyphenations(hyphenations);
	}

	allPossibleHyphenPositions(word: string): string {
		const wlen = word.length;
		if (wlen < this.minHyphenatedWordLength) {
			return " ".repeat(wlen);
		}

		const { hyphenations, dotRemoved } = this.splitCompounds(word);
		const effLen = wlen - (dotRemoved ? 1 : 0);
		for (let i = 0; i < hyphenations.length; i++) {
			this.compoundHyphenation(word, hyphenations[i]!, effLen);
		}
		return unionHyphenations(hyphenations);
	}

	hyphenate(word: string, separator = "-", allowContextChanges = true): string {
		if (word.length > 255) {
			return word;
		}
		const pattern = this.getHyphenationPattern(word);
		let out = "";
		for (let i = 0; i < pattern.length; i++) {
			const pc = pattern[i]!;
			if (pc === "-") {
				out += separator + word[i]!;
			} else if (pc === " " || !allowContextChanges) {
				out += word[i]!;
			} else if (pc === "=") {
				if (word[i] === "-") {
					out += "-";
				} else {
					out += separator;
				}
			}
		}
		return out;
	}

	private splitCompounds(word: string): { hyphenations: string[][]; dotRemoved: boolean } {
		const len = word.length;
		let analyses = this.analyzer.analyze(word, false);
		let dotRemoved = false;

		if (analyses.length === 0 && this.ignoreDot && len > 1 && word[len - 1] === ".") {
			dotRemoved = true;
			analyses = this.analyzer.analyze(word.slice(0, len - 1), false);
		}

		const allResults: string[][] = [];
		const effLen = len - (dotRemoved ? 1 : 0);
		for (let i = 0; i < analyses.length && allResults.length < MAX_HYPHEN_ANALYSIS_COUNT; i++) {
			const buf = new Array<string>(len).fill(" ");
			this.interpretAnalysis(analyses[i]!, buf, effLen);
			if (dotRemoved) {
				buf[len - 1] = " ";
			}
			allResults.push(buf);
		}

		if (allResults.length === 0) {
			const buf = new Array<string>(len).fill(this.hyphenateUnknown ? " " : "X");
			if (this.allowRuleHyphenation(word, 0, len)) {
				for (let i = 1; i < len - 1; i++) {
					if (word[i] === "-") {
						buf[i] = "=";
					}
				}
			}
			allResults.push(buf);
		}

		removeExtraHyphenations(allResults, len);
		return { hyphenations: allResults, dotRemoved };
	}

	private interpretAnalysis(analysis: Analysis, buffer: string[], len: number): void {
		const structure = analysis.STRUCTURE ?? "";
		let sp = 0;
		if (structure[0] === "=") {
			sp = 1;
		}
		for (let i = 0; i < len; i++) {
			if (sp >= structure.length) {
				break;
			}
			if (structure[sp] === "-" && structure[sp + 1] === "=") {
				if (i !== 0) {
					buffer[i] = "=";
				}
				sp += 2;
				continue;
			}
			if (structure[sp] === "=") {
				buffer[i] = "-";
				sp += 2;
				continue;
			}
			if (structure[sp] === "j" || structure[sp] === "q") {
				buffer[i] = "X";
			}
			sp++;
		}
	}

	private compoundHyphenation(word: string, hyphenation: string[], len: number): void {
		let start = 0;
		while (start < len && hyphenation[start] === "=") {
			start++;
		}
		let end = start + 1;
		while (end < len) {
			const h = hyphenation[end];
			if (h !== " " && h !== "X") {
				if (end >= start + this.minHyphenatedWordLength) {
					this.ruleHyphenation(word, hyphenation, start, end - start);
				}
				if (h === "=") {
					start = end + 1;
				} else {
					start = end;
				}
				end = start + 1;
			} else {
				end++;
			}
		}
		if (end === len && start < end && end >= start + this.minHyphenatedWordLength) {
			this.ruleHyphenation(word, hyphenation, start, end - start);
		}
	}

	private allowRuleHyphenation(word: string, offset: number, nchars: number): boolean {
		if (nchars <= 1) {
			return false;
		}
		if (!this.uglyHyphenation) {
			const slice = offset === 0 && nchars === word.length ? word : word.slice(offset, offset + nchars);
			if (voikkoIsNonword(slice)) {
				return false;
			}
			const last = word.charCodeAt(offset + nchars - 1);
			if (last >= 0x30 && last <= 0x39) {
				return false;
			}
		}
		return true;
	}

	private ruleHyphenation(
		word: string,
		hyphenationPoints: string[],
		offset: number,
		nchars: number,
	): void {
		if (!this.allowRuleHyphenation(word, offset, nchars)) {
			return;
		}
		if (hyphenationPoints[offset] === "X") {
			return;
		}

		let wordCopy = "";
		for (let i = 0; i < nchars; i++) {
			wordCopy += String.fromCharCode(simpleLower(word.charCodeAt(offset + i)));
		}

		// at least one vowel is required before the first hyphen
		let i = 0;
		while (i < nchars && isConsonantChar(wordCopy[i]!)) {
			i++;
		}

		// -CV
		for (; i <= nchars - 2; i++) {
			if (
				isConsonantChar(wordCopy[i]!) &&
				isVowelChar(wordCopy[i + 1]!) &&
				(i === 0 || SPECIAL_BEFORE_CV.indexOf(wordCopy[i - 1]!) === -1) &&
				(i <= 1 || this.uglyHyphenation || wordCopy[i - 2] !== "'")
			) {
				hyphenationPoints[offset + i] = "-";
			}
		}

		// 'V
		for (i = 1; i < nchars - 1; i++) {
			if (wordCopy[i] === "'" && isVowelChar(wordCopy[i + 1]!)) {
				hyphenationPoints[offset + i] = "=";
			}
		}

		// Split before and after long vowels
		for (i = 1; i < nchars - 1; i++) {
			if (isVowelChar(wordCopy[i]!) && wordCopy[i] === wordCopy[i + 1]) {
				if (
					isVowelChar(wordCopy[i - 1]!) &&
					isGoodHyphenPosition(wordCopy, hyphenationPoints, offset, i, nchars)
				) {
					hyphenationPoints[offset + i] = "-";
				}
				if (isGoodHyphenPosition(wordCopy, hyphenationPoints, offset, i + 2, nchars)) {
					hyphenationPoints[offset + i + 2] = "-";
				}
			}
		}

		// V-V
		for (i = 0; i < nchars - 1; i++) {
			if (hyphenationPoints[offset + i + 1] !== " ") {
				continue;
			}
			if (!isVowelChar(wordCopy[i]!) || !isVowelChar(wordCopy[i + 1]!)) {
				continue;
			}
			const pair = wordCopy.slice(i, i + 2);
			if (SPLIT_VOWELS.includes(pair)) {
				hyphenationPoints[offset + i + 1] = "-";
			}
		}

		// long consonants
		for (i = 1; i < nchars - 1; i++) {
			for (let j = 0; j < LONG_CONSONANTS.length; j++) {
				const lc = LONG_CONSONANTS[j]!;
				if (i + lc.length < nchars && wordCopy.startsWith(lc, i)) {
					for (let k = i + 1; k <= i + lc.length; k++) {
						if (hyphenationPoints[offset + k] === "-") {
							hyphenationPoints[offset + k] = " ";
							hyphenationPoints[offset + i] = "-";
						}
					}
				}
			}
		}

		if (!this.uglyHyphenation) {
			hyphenationPoints[offset + 1] = " ";
			hyphenationPoints[offset + nchars - 1] = " ";
			for (i = 0; i <= nchars - 2; i++) {
				if (isVowelChar(wordCopy[i]!) && isVowelChar(wordCopy[i + 1]!)) {
					hyphenationPoints[offset + i + 1] = " ";
				}
			}
		} else if (nchars >= 3) {
			// VV-V
			for (i = 0; i < nchars - 3; i++) {
				for (let j = 0; j < SPLIT_AFTER.length; j++) {
					if (
						hyphenationPoints[offset + i + 1] !== "-" &&
						wordCopy.startsWith(SPLIT_AFTER[j]!, i) &&
						isVowelChar(wordCopy[i + 2]!) &&
						isGoodHyphenPosition(wordCopy, hyphenationPoints, offset, i + 2, nchars)
					) {
						hyphenationPoints[offset + i + 2] = "-";
					}
				}
			}
		}
	}

	private intersectHyphenations(hyphenations: string[][]): string {
		const first = hyphenations[0]!;
		const len = first.length;
		const intersection = new Array<string>(len);
		for (let i = 0; i < len; i++) {
			intersection[i] = first[i] === "X" ? " " : first[i]!;
		}
		for (let k = 1; k < hyphenations.length; k++) {
			const cur = hyphenations[k]!;
			for (let i = 0; i < len; i++) {
				if (cur[i] === " " || cur[i] === "X") {
					intersection[i] = " ";
				}
			}
		}
		return intersection.join("");
	}
}

function unionHyphenations(hyphenations: string[][]): string {
	const first = hyphenations[0]!;
	const len = first.length;
	const result = new Array<string>(len);
	for (let i = 0; i < len; i++) {
		result[i] = first[i] === "X" ? " " : first[i]!;
	}
	for (let k = 1; k < hyphenations.length; k++) {
		const cur = hyphenations[k]!;
		for (let i = 0; i < len; i++) {
			if (cur[i] === "-") {
				result[i] = "-";
			}
		}
	}
	return result.join("");
}

function removeExtraHyphenations(hyphenations: string[][], len: number): void {
	let minParts = 0;
	for (let k = 0; k < hyphenations.length; k++) {
		const buf = hyphenations[k]!;
		let currentParts = 1;
		for (let i = 0; i < len; i++) {
			if (buf[i] !== " " && buf[i] !== "X") {
				currentParts++;
			}
		}
		if (minParts === 0 || minParts > currentParts) {
			minParts = currentParts;
		}
	}
	if (minParts > 1) {
		return;
	}

	let j = 0;
	while (j < hyphenations.length) {
		const buf = hyphenations[j]!;
		let currentParts = 1;
		for (let i = 0; i < len; i++) {
			if (buf[i] !== " " && buf[i] !== "X") {
				currentParts++;
			}
		}
		if (currentParts > minParts) {
			hyphenations[j] = hyphenations[hyphenations.length - 1]!;
			hyphenations.pop();
		} else {
			j++;
		}
	}
}

function isGoodHyphenPosition(
	word: string,
	hyphenationPoints: string[],
	offset: number,
	newHyphenPos: number,
	nchars: number,
): boolean {
	if (newHyphenPos === 0 || newHyphenPos + 1 >= nchars) {
		return false;
	}

	// Check backwards for vowels
	let hasVowel = false;
	for (
		let i = newHyphenPos - 1;
		hyphenationPoints[offset + i] !== "-" && hyphenationPoints[offset + i] !== "=";
		i--
	) {
		if (i === 0) {
			break;
		}
		if (isVowelChar(word[i]!)) {
			hasVowel = true;
		}
	}
	if (!hasVowel) {
		return false;
	}

	// Check forward for vowels
	hasVowel = false;
	for (
		let i = newHyphenPos;
		i < nchars &&
		hyphenationPoints[offset + i] !== "-" &&
		hyphenationPoints[offset + i] !== "=";
		i++
	) {
		if (word[i] === ".") {
			break;
		}
		if (isVowelChar(word[i]!)) {
			hasVowel = true;
		}
	}
	return hasVowel;
}
