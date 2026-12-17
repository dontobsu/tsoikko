/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/grammar/FinnishRuleEngine/VfstAutocorrectCheck.cpp).
 * Original Code Copyright (C) 2015 Harri Pitkänen <hatapitk@iki.fi>.
 */

import { isUpperCode, lowerCode, upperCode } from "../character/simple-char.ts";
import { Configuration } from "../fst/configuration.ts";
import { FINAL_SYMBOL } from "../fst/types.ts";
import {
	UnweightedTransducer,
	type UnweightedTransducerData,
} from "../fst/unweighted-transducer.ts";
import { TokenType } from "../tokenizer/tokenizer.ts";
import { GrammarErrorCode } from "./error.ts";
import type { AppendGrammarError, GrammarSentence } from "./types.ts";

const BUFFER_SIZE = 20000;

/**
 * Computes the longest input symbol path from state 0 if the transducer is
 * acyclic (standard for autocorrect tries), capping per-word prefix preparation
 * from O(sentenceLen) down to O(maxRuleLen). Falls back to BUFFER_SIZE - 1 on cycles.
 */
function computeMaxInputLength(transducer: UnweightedTransducer): number {
	const { symIn, targetState, moreTransitions, overflowCounts, firstNormalChar } =
		transducer;
	const stateCount = symIn.length;
	if (stateCount === 0) {
		return 0;
	}

	const memo = new Int32Array(stateCount); // 0=unvisited, -1=in-progress, >=1=(maxLen+1)
	let hasCycle = false;

	const longestFrom = (s: number): number => {
		const cached = memo[s]!;
		if (cached > 0) return cached - 1;
		if (cached === -1) {
			hasCycle = true;
			return BUFFER_SIZE - 1;
		}
		memo[s] = -1;
		let best = 0;
		const more = moreTransitions[s]!;
		const hasOverflow = more === 255;
		const endCell = hasOverflow ? s + overflowCounts.get(s + 1)! + 1 : s + more;
		for (let c = s; c <= endCell; c++) {
			if (hasOverflow && c === s + 1) continue;
			const si = symIn[c]!;
			if (si === FINAL_SYMBOL) continue;
			const step = si >= firstNormalChar ? 1 : 0;
			const sub = longestFrom(targetState[c]!);
			if (hasCycle) {
				memo[s] = BUFFER_SIZE;
				return BUFFER_SIZE - 1;
			}
			if (step + sub > best) {
				best = step + sub;
			}
		}
		memo[s] = best + 1;
		return best;
	};

	const maxPath = longestFrom(0);
	return hasCycle || maxPath >= BUFFER_SIZE - 1 ? BUFFER_SIZE - 1 : maxPath;
}

export class VfstAutocorrectCheck {
	readonly transducer: UnweightedTransducer;
	private readonly configuration: Configuration;
	private readonly maxInputLen: number;

	constructor(
		transducer:
			| UnweightedTransducer
			| UnweightedTransducerData
			| Uint8Array
			| ArrayBuffer
			| SharedArrayBuffer,
	) {
		this.transducer =
			transducer instanceof UnweightedTransducer
				? transducer
				: new UnweightedTransducer(transducer);
		this.configuration = new Configuration(
			this.transducer.getFlagDiacriticFeatureCount(),
			BUFFER_SIZE,
		);
		this.maxInputLen = computeMaxInputLength(this.transducer);
	}

	check(sentence: GrammarSentence, appendError: AppendGrammarError): void {
		if (this.checkPass(sentence, false, appendError)) {
			this.checkPass(sentence, true, appendError);
		}
	}

	private checkPass(
		sentence: GrammarSentence,
		lowerFirst: boolean,
		appendError: AppendGrammarError,
	): boolean {
		const tokens = sentence.tokens;
		const tokenCount = tokens.length;
		if (tokenCount === 0) {
			return false;
		}

		const wordTokenIndices: number[] = [];
		const origUtf16Pos: number[] = [0];
		const normUtf16Pos: number[] = [0];
		const normCpPos: number[] = [0];

		let normalized = "";
		let curOrigUtf16 = 0;
		let curNormUtf16 = 0;
		let curNormCp = 0;

		for (let i = 0; i < tokenCount; i++) {
			const token = tokens[i]!;
			if (token.type === TokenType.WORD) {
				wordTokenIndices.push(i);
			}
			if (token.type === TokenType.WHITESPACE) {
				if (curNormCp >= BUFFER_SIZE) {
					return false; // sentence is unreasonably long
				}
				normalized += " ";
				curNormUtf16 += 1;
				curNormCp += 1;
			} else {
				const str = token.str;
				const len = token.tokenlen;
				if (curNormCp + len >= BUFFER_SIZE) {
					return false; // sentence is unreasonably long
				}
				const hasSoftHyphen = str.indexOf("\u00ad") !== -1;
				const needsLowerFirst = lowerFirst && i === 0 && len > 0;

				if (!hasSoftHyphen && !needsLowerFirst) {
					normalized += str;
					curNormUtf16 += len;
					let cpCount = len;
					for (let j = 0; j < len; j++) {
						const c = str.charCodeAt(j);
						if (
							c >= 0xd800 &&
							c <= 0xdbff &&
							j + 1 < len &&
							str.charCodeAt(j + 1) >= 0xdc00 &&
							str.charCodeAt(j + 1) <= 0xdfff
						) {
							cpCount--;
							j++;
						}
					}
					curNormCp += cpCount;
				} else {
					let tokNorm = "";
					let cpCount = 0;
					for (let j = 0; j < len; j++) {
						let c = str.charCodeAt(j);
						if (needsLowerFirst && j === 0) {
							c = lowerCode(c);
						}
						if (c === 0x00ad) {
							continue;
						}
						if (
							c >= 0xd800 &&
							c <= 0xdbff &&
							j + 1 < len &&
							str.charCodeAt(j + 1) >= 0xdc00 &&
							str.charCodeAt(j + 1) <= 0xdfff
						) {
							tokNorm += str.slice(j, j + 2);
							cpCount++;
							j++;
						} else {
							tokNorm += String.fromCharCode(c);
							cpCount++;
						}
					}
					normalized += tokNorm;
					curNormUtf16 += tokNorm.length;
					curNormCp += cpCount;
				}
			}

			curOrigUtf16 += token.tokenlen;
			origUtf16Pos.push(curOrigUtf16);
			normUtf16Pos.push(curNormUtf16);
			normCpPos.push(curNormCp);
		}

		let needLowering = false;
		const maxLen = this.maxInputLen;

		for (let wi = 0; wi < wordTokenIndices.length; wi++) {
			const tokIdx = wordTokenIndices[wi]!;
			const startUtf16 = normUtf16Pos[tokIdx]!;
			const startCp = normCpPos[tokIdx]!;
			if (lowerFirst && startCp > 0) {
				break;
			}

			this.transducer.prepareSlice(
				this.configuration,
				normalized,
				startUtf16,
				maxLen,
				true,
			);
			const match = this.transducer.nextPrefix(
				this.configuration,
				BUFFER_SIZE,
				true,
			);
			if (match !== null) {
				const endCp = startCp + match.prefixLength;
				let endTokIdx = -1;
				for (let k = tokIdx + 1; k <= tokenCount; k++) {
					const pos = normCpPos[k]!;
					if (pos === endCp) {
						endTokIdx = k;
						break;
					}
					if (pos > endCp) {
						break;
					}
				}
				if (endTokIdx === -1) {
					continue; // end is not at word boundary
				}

				const startOrig = origUtf16Pos[tokIdx]!;
				const endOrig = origUtf16Pos[endTokIdx]!;
				let suggestion = match.output;
				if (lowerFirst && suggestion.length > 0) {
					suggestion =
						String.fromCharCode(upperCode(suggestion.charCodeAt(0))) +
						suggestion.slice(1);
				}

				appendError({
					errorCode: GrammarErrorCode.INVALID_SPELLING,
					startPos: sentence.pos + startOrig,
					errorLen: endOrig - startOrig,
					suggestions: [suggestion],
				});
			} else if (
				!lowerFirst &&
				startCp === 0 &&
				tokens[0]!.tokenlen > 0 &&
				isUpperCode(tokens[0]!.str.charCodeAt(0))
			) {
				needLowering = true;
			}
		}

		return needLowering;
	}
}
