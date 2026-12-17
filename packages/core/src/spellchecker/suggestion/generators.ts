/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/spellchecker/suggestion/SuggestionGenerator*.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2006 - 2012
 * the Initial Developer. All Rights Reserved.
 */

import {
	isUpperCode,
	lowerChar,
	lowerCode,
	upperChar,
	upperCode,
} from "../../character/simple-char.ts";
import type { FinnishVfstAnalyzer } from "../../morphology/finnish-vfst-analyzer.ts";
import { spellWithPriority } from "../spell-with-priority.ts";
import { SpellResult } from "../types.ts";
import type { SuggestionStatus } from "./status.ts";

export interface SuggestionGenerator {
	generate(status: SuggestionStatus): void;
}

const BACK_VOWELS = "aouAOU";
const FRONT_VOWELS = "\u00e4\u00f6y\u00c4\u00d6Y";

export function suggestForBuffer(
	morAnalyzer: FinnishVfstAnalyzer,
	s: SuggestionStatus,
	word: string,
): void {
	if (s.shouldAbort()) {
		return;
	}
	const { result: sres, priority: prio } = spellWithPriority(morAnalyzer, word);
	s.charge();
	switch (sres) {
		case SpellResult.FAILED:
			return;
		case SpellResult.OK:
			s.addSuggestion(word, prio);
			return;
		case SpellResult.CAP_FIRST:
			s.addSuggestion(upperChar(word[0]!) + word.slice(1), prio);
			return;
		case SpellResult.CAP_ERROR: {
			const analyses = morAnalyzer.analyze(word, false);
			s.charge();
			if (analyses.length === 0) {
				return;
			}
			const structure = analyses[0]!.STRUCTURE ?? "";
			const chars = new Array<number>(word.length);
			for (let i = 0; i < word.length; i++) {
				chars[i] = word.charCodeAt(i);
			}
			let j = 0;
			for (let i = 0; i < word.length; i++) {
				while (j < structure.length && structure.charCodeAt(j) === 0x3d /* '=' */) {
					j++;
				}
				if (j >= structure.length) {
					break;
				}
				const sc = structure.charCodeAt(j);
				if (sc === 0x69 /* 'i' */ || sc === 0x6a /* 'j' */) {
					chars[i] = upperCode(chars[i]!);
				} else if (sc === 0x70 /* 'p' */ || sc === 0x71 /* 'q' */) {
					chars[i] = lowerCode(chars[i]!);
				}
				j++;
			}
			s.addSuggestion(String.fromCharCode(...chars), prio);
			return;
		}
	}
}

export class SuggestionGeneratorCaseChange implements SuggestionGenerator {
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(morAnalyzer: FinnishVfstAnalyzer) {
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		suggestForBuffer(this.morAnalyzer, s, s.getWord());
	}
}

export class SuggestionGeneratorSoftHyphens implements SuggestionGenerator {
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(morAnalyzer: FinnishVfstAnalyzer) {
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		const word = s.getWord();
		if (word.indexOf("\u00AD") !== -1) {
			const stripped = word.replaceAll("\u00AD", "");
			suggestForBuffer(this.morAnalyzer, s, stripped);
		}
	}
}

export class SuggestionGeneratorVowelChange implements SuggestionGenerator {
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(morAnalyzer: FinnishVfstAnalyzer) {
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		const word = s.getWord();
		const wlen = word.length;
		let mask = 0;
		let vcount = 0;
		for (let i = 0; i < wlen; i++) {
			const ch = word[i]!;
			if (BACK_VOWELS.includes(ch) || FRONT_VOWELS.includes(ch)) {
				vcount++;
				mask = (mask << 1) + 1;
			}
		}
		if (vcount === 0 || vcount > 7) {
			return;
		}
		const chars = new Array<string>(wlen);
		let pat = 1;
		while ((pat & mask) !== 0) {
			for (let k = 0; k < wlen; k++) {
				chars[k] = word[k]!;
			}
			let i = 0;
			for (let j = 0; j < vcount; j++) {
				while (!BACK_VOWELS.includes(chars[i]!) && !FRONT_VOWELS.includes(chars[i]!)) {
					i++;
				}
				if ((pat & (1 << j)) !== 0) {
					const bi = BACK_VOWELS.indexOf(chars[i]!);
					if (bi !== -1) {
						chars[i] = FRONT_VOWELS[bi]!;
					} else {
						const fi = FRONT_VOWELS.indexOf(chars[i]!);
						if (fi !== -1) {
							chars[i] = BACK_VOWELS[fi]!;
						}
					}
				}
				i++;
			}
			if (s.shouldAbort()) {
				return;
			}
			suggestForBuffer(this.morAnalyzer, s, chars.join(""));
			pat++;
		}
	}
}

export class SuggestionGeneratorReplacement implements SuggestionGenerator {
	private readonly replacements: string;
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(replacements: string, morAnalyzer: FinnishVfstAnalyzer) {
		this.replacements = replacements;
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		const word = s.getWord();
		const rep = this.replacements;
		const repLen = rep.length;

		for (let i = 0; i < repLen; i += 2) {
			const from = rep[i]!;
			const to = rep[i + 1]!;
			let pos = word.indexOf(from);
			while (pos !== -1) {
				suggestForBuffer(
					this.morAnalyzer,
					s,
					word.slice(0, pos) + to + word.slice(pos + 1),
				);
				if (s.shouldAbort()) return;
				pos = word.indexOf(from, pos + 1);
			}

			const upperFrom = upperChar(from);
			if (upperFrom === from) continue;
			pos = word.indexOf(upperFrom);
			if (pos === -1) continue;
			const upperTo = upperChar(to);
			while (pos !== -1) {
				suggestForBuffer(
					this.morAnalyzer,
					s,
					word.slice(0, pos) + upperTo + word.slice(pos + 1),
				);
				if (s.shouldAbort()) return;
				pos = word.indexOf(upperFrom, pos + 1);
			}
		}
	}
}

export class SuggestionGeneratorMultiReplacement implements SuggestionGenerator {
	private readonly replacements: string;
	private readonly replaceCount: number;
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(replacements: string, replaceCount: number, morAnalyzer: FinnishVfstAnalyzer) {
		this.replacements = replacements;
		this.replaceCount = replaceCount;
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		const chars = Array.from(s.getWord());
		this.doGenerate(s, chars, 0, this.replaceCount);
	}

	private doGenerate(
		s: SuggestionStatus,
		chars: string[],
		startPos: number,
		remainingReplacements: number,
	): void {
		const wlen = chars.length;
		for (let i = 0; i < this.replacements.length; i += 2) {
			const from = this.replacements[i]!;
			const to = this.replacements[i + 1]!;
			for (let pos = startPos; pos < wlen; pos++) {
				if (chars[pos] === from) {
					chars[pos] = to;
					if (remainingReplacements === 1) {
						suggestForBuffer(this.morAnalyzer, s, chars.join(""));
					} else {
						this.doGenerate(s, chars, pos, remainingReplacements - 1);
					}
					if (s.shouldAbort()) {
						return;
					}
					chars[pos] = from;
				}
			}
		}
	}
}

export class SuggestionGeneratorReplaceTwo implements SuggestionGenerator {
	private readonly replacements: string;
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(replacements: string, morAnalyzer: FinnishVfstAnalyzer) {
		this.replacements = replacements;
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		const word = s.getWord();
		const wlen = word.length;
		const chars = new Array<string>(wlen);
		for (let i = 0; i < wlen; i++) {
			chars[i] = lowerChar(word[i]!);
		}

		for (let i = 0; i < wlen - 1; i++) {
			const replaced = chars[i]!;
			if (replaced !== chars[i + 1]) {
				continue;
			}
			for (let j = 0; j < this.replacements.length; j += 2) {
				if (this.replacements[j] !== replaced) {
					continue;
				}
				const to = this.replacements[j + 1]!;
				chars[i] = to;
				chars[i + 1] = to;
				suggestForBuffer(this.morAnalyzer, s, chars.join(""));
				if (s.shouldAbort()) {
					break;
				}
			}
			chars[i] = replaced;
			chars[i + 1] = replaced;
			if (s.shouldAbort()) {
				break;
			}
			i++;
		}
	}
}

export class SuggestionGeneratorDeletion implements SuggestionGenerator {
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(morAnalyzer: FinnishVfstAnalyzer) {
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		const word = s.getWord();
		const wlen = word.length;
		for (let i = 0; i < wlen && !s.shouldAbort(); i++) {
			if (i === 0 || lowerCode(word.charCodeAt(i)) !== lowerCode(word.charCodeAt(i - 1))) {
				const candidate = word.slice(0, i) + word.slice(i + 1);
				suggestForBuffer(this.morAnalyzer, s, candidate);
			}
		}
	}
}

export class SuggestionGeneratorDeleteTwo implements SuggestionGenerator {
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(morAnalyzer: FinnishVfstAnalyzer) {
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		const word = s.getWord();
		const wlen = word.length;
		if (wlen < 6) {
			return;
		}
		const attempts = new Set<string>();
		for (let i = 0; i < wlen - 3 && !s.shouldAbort(); i++) {
			if (word[i] === word[i + 2] && word[i + 1] === word[i + 3]) {
				const candidate = word.slice(0, i) + word.slice(i + 2);
				if (!attempts.has(candidate)) {
					attempts.add(candidate);
					suggestForBuffer(this.morAnalyzer, s, candidate);
				}
			}
		}
	}
}

export class SuggestionGeneratorInsertion implements SuggestionGenerator {
	private readonly characters: string;
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(characters: string, morAnalyzer: FinnishVfstAnalyzer) {
		this.characters = characters;
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		const word = s.getWord();
		const wlen = word.length;
		for (let idx = 0; idx < this.characters.length; idx++) {
			const ins = this.characters[idx]!;
			const insCode = ins.charCodeAt(0);
			for (let j = 0; j < wlen && !s.shouldAbort(); j++) {
				if (insCode === lowerCode(word.charCodeAt(j))) {
					continue;
				}
				if (j > 0 && insCode === lowerCode(word.charCodeAt(j - 1))) {
					continue;
				}
				const candidate = word.slice(0, j) + ins + word.slice(j);
				suggestForBuffer(this.morAnalyzer, s, candidate);
			}
			if (s.shouldAbort()) {
				break;
			}
			if (ins === word[wlen - 1]) {
				continue;
			}
			suggestForBuffer(this.morAnalyzer, s, word + ins);
		}
	}
}

export class SuggestionGeneratorInsertSpecial implements SuggestionGenerator {
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(morAnalyzer: FinnishVfstAnalyzer) {
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		const word = s.getWord();
		const wlen = word.length;

		// suggest adding '-'
		for (let j = 2; j <= wlen - 2 && !s.shouldAbort(); j++) {
			if (
				word[j - 2] === "-" ||
				word[j - 1] === "-" ||
				word[j] === "-" ||
				word[j + 1] === "-"
			) {
				continue;
			}
			suggestForBuffer(this.morAnalyzer, s, word.slice(0, j) + "-" + word.slice(j));
		}

		// suggest character duplication
		for (let j = 0; j < wlen && !s.shouldAbort(); j++) {
			if (j < wlen - 1 && word[j] === word[j + 1]) {
				j++;
				continue;
			}
			if (word[j] === "-" || word[j] === "'") {
				continue;
			}
			suggestForBuffer(this.morAnalyzer, s, word.slice(0, j) + word[j]! + word.slice(j));
		}
	}
}

export class SuggestionGeneratorSwap implements SuggestionGenerator {
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(morAnalyzer: FinnishVfstAnalyzer) {
		this.morAnalyzer = morAnalyzer;
	}

	generate(s: SuggestionStatus): void {
		const word = s.getWord();
		const wlen = word.length;
		const maxDistance = wlen <= 8 ? 10 : Math.floor(50 / wlen);
		if (maxDistance === 0) {
			return;
		}
		for (let i = 0; i < wlen && !s.shouldAbort(); i++) {
			const ci = word.charCodeAt(i);
			const li = lowerCode(ci);
			const endJ = Math.min(wlen, i + maxDistance + 1);
			for (let j = i + 1; j < endJ && !s.shouldAbort(); j++) {
				const cj = word.charCodeAt(j);
				const lj = lowerCode(cj);
				if (li === lj) continue;

				if (
					(li === 0x61 && lj === 0xe4) ||
					(li === 0xe4 && lj === 0x61) ||
					(li === 0x6f && lj === 0xf6) ||
					(li === 0xf6 && lj === 0x6f) ||
					(li === 0x75 && lj === 0x79) ||
					(li === 0x79 && lj === 0x75)
				) {
					continue;
				}

				const candidate =
					word.slice(0, i) +
					word[j]! +
					word.slice(i + 1, j) +
					word[i]! +
					word.slice(j + 1);
				suggestForBuffer(this.morAnalyzer, s, candidate);
			}
		}
	}
}

export class SuggestionGeneratorSplitWord implements SuggestionGenerator {
	private readonly morAnalyzer: FinnishVfstAnalyzer;

	constructor(morAnalyzer: FinnishVfstAnalyzer) {
		this.morAnalyzer = morAnalyzer;
	}

	private spellOk(
		s: SuggestionStatus,
		word: string,
	): { ok: boolean; word: string; priority: number } {
		const firstUpper = isUpperCode(word.charCodeAt(0));
		const checkWord = firstUpper ? lowerChar(word[0]!) + word.slice(1) : word;
		const { result: wordRes, priority } = spellWithPriority(this.morAnalyzer, checkWord);
		s.charge();
		const outWord =
			firstUpper || wordRes === SpellResult.CAP_FIRST
				? upperChar(checkWord[0]!) + checkWord.slice(1)
				: checkWord;
		return {
			ok: wordRes === SpellResult.OK || wordRes === SpellResult.CAP_FIRST,
			word: outWord,
			priority,
		};
	}

	private getResultForPart1(
		s: SuggestionStatus,
		part1: string,
	): { ok: boolean; word: string; priority: number } {
		const res = this.spellOk(s, part1);
		if (res.ok || part1[part1.length - 1] !== ".") {
			return res;
		}
		// "kissa.Koira" -> "kissa. Koira"
		const resNoDot = this.spellOk(s, part1.slice(0, part1.length - 1));
		return {
			ok: resNoDot.ok,
			word: resNoDot.word + ".",
			priority: resNoDot.priority,
		};
	}

	generate(s: SuggestionStatus): void {
		const word = s.getWord();
		const wlen = word.length;
		for (let splitind = wlen - 2; splitind >= 2; splitind--) {
			if (
				word[splitind - 2] === "-" ||
				word[splitind - 1] === "-" ||
				word[splitind + 1] === "-"
			) {
				continue;
			}
			const stripLead2 = word[splitind] === "-" ? 1 : 0;
			const part1Res = this.getResultForPart1(s, word.slice(0, splitind));
			if (part1Res.ok) {
				const part2Raw = word.slice(splitind + stripLead2);
				const part2Res = this.spellOk(s, part2Raw);
				const prioTotal = (part1Res.priority + part2Res.priority) * (1 + stripLead2 * 5);
				if (part2Res.ok) {
					s.addSuggestion(part1Res.word + " " + part2Res.word, prioTotal);
				}
			}
			if (s.shouldAbort()) break;
		}
	}
}
