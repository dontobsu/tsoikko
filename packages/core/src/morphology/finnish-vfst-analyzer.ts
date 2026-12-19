/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/morphology/FinnishVfstAnalyzer.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2012
 * the Initial Developer. All Rights Reserved.
 */

import { isDigitCode as isSimpleDigit, lowerCode as simpleLower, upperCode as simpleUpper } from "../character/simple-char.ts";
import { Configuration } from "../fst/configuration.ts";
import { UnweightedTransducer } from "../fst/unweighted-transducer.ts";
import { matchWordAndStructureBuf } from "../spellchecker/spell-utils.ts";
import { SpellResult, type SpellResultValue } from "../spellchecker/types.ts";
import { CaseType, isIntegerChar, isVoikkoVowel, voikkoSetCase } from "../utils/case.ts";
import { addAnalysisAttribute, type Analysis, type AnalysisKey } from "./analysis.ts";

const BUFFER_SIZE = 2000;
const MAX_ANALYSIS_COUNT = 100;
const LIBVOIKKO_MAX_WORD_CHARS = 255;

const CLASS_MAP = new Map<string, string>([
	["a", "lyhenne"],
	["c", "sidesana"],
	["d", "suhdesana"],
	["ee", "etunimi"],
	["em", "nimi"],
	["ep", "paikannimi"],
	["es", "sukunimi"],
	["h", "huudahdussana"],
	["k", "kieltosana"],
	["l", "laatusana"],
	["n", "nimisana"],
	["nl", "nimisana_laatusana"],
	["p", "etuliite"],
	["r", "asemosana"],
	["s", "seikkasana"],
	["t", "teonsana"],
	["u", "lukusana"],
	["ur", "lukusana"],
]);

const SIJAMUOTO_MAP = new Map<string, string>([
	["ab", "vajanto"],
	["abl", "ulkoeronto"],
	["ade", "ulkoolento"],
	["ak", "kohdanto"],
	["all", "ulkotulento"],
	["ela", "sisaeronto"],
	["es", "olento"],
	["g", "omanto"],
	["ill", "sisatulento"],
	["in", "keinonto"],
	["ine", "sisaolento"],
	["ko", "seuranto"],
	["n", "nimento"],
	["p", "osanto"],
	["sti", "kerrontosti"],
	["tr", "tulento"],
]);

const COMPARISON_MAP = new Map<string, string>([
	["c", "comparative"],
	["s", "superlative"],
]);

const MOOD_MAP = new Map<string, string>([
	["e", "conditional"],
	["k", "imperative"],
	["m", "potential"],
	["n1", "A-infinitive"],
	["n2", "E-infinitive"],
	["n3", "MA-infinitive"],
	["n4", "MINEN-infinitive"],
	["n5", "MAINEN-infinitive"],
	["t", "indicative"],
]);

const NUMBER_MAP = new Map<string, string>([
	["m", "plural"],
	["y", "singular"],
]);

const PERSON_MAP = new Map<string, string>([
	["1", "1"],
	["2", "2"],
	["3", "3"],
	["4", "4"],
]);

const TENSE_MAP = new Map<string, string>([
	["i", "past_imperfective"],
	["p", "present_simple"],
]);

const FOCUS_MAP = new Map<string, string>([
	["kaan", "kaan"],
	["kin", "kin"],
]);

const POSSESSIVE_MAP = new Map<string, string>([
	["1m", "1p"],
	["1y", "1s"],
	["2m", "2p"],
	["2y", "2s"],
	["3", "3"],
]);

const NEGATIVE_MAP = new Map<string, string>([
	["b", "both"],
	["f", "false"],
	["t", "true"],
]);

const PARTICIPLE_MAP = new Map<string, string>([
	["a", "present_passive"],
	["e", "negation"],
	["m", "agent"],
	["t", "past_passive"],
	["u", "past_active"],
	["v", "present_active"],
]);

function parseStructureInto(fstOutput: string, wlen: number, buf: Uint16Array): number {
	buf[0] = 0x3d; // '='
	let len = 1;
	const outputLen = fstOutput.length;
	let charsMissing = wlen;
	let charsSeen = 0;
	let charsFromDefault = 0;
	let defaultTitleCase = false;
	let isAbbr = false;

	for (let i = 0; i < outputLen; i++) {
		const ch = fstOutput.charCodeAt(i);
		if (ch === 0x5b /* '[' */ && i + 2 < outputLen) {
			const c1 = fstOutput.charCodeAt(i + 1);
			const c2 = fstOutput.charCodeAt(i + 2);
			if (
				i + 3 < outputLen &&
				c1 === 0x42 /* 'B' */ &&
				c2 !== 0x68 /* 'h' */ &&
				fstOutput.charCodeAt(i + 3) === 0x5d /* ']' */
			) {
				if (i === 1) {
					buf[len++] = 0x3d;
				}
				if (charsSeen > charsFromDefault) {
					let rem = charsSeen - charsFromDefault;
					const diff = rem;
					while (rem > 0) {
						if (defaultTitleCase) {
							buf[len++] = isAbbr ? 0x6a /* 'j' */ : 0x69 /* 'i' */;
							defaultTitleCase = false;
						} else {
							buf[len++] = isAbbr ? 0x71 /* 'q' */ : 0x70 /* 'p' */;
						}
						rem--;
					}
					charsMissing = diff <= charsMissing ? charsMissing - diff : 0;
				}
				if (
					i !== 1 &&
					i + 5 < outputLen &&
					len > 0 &&
					buf[len - 1] !== 0x3d
				) {
					buf[len++] = 0x3d;
				}
				i += 3;
				charsSeen = 0;
				charsFromDefault = 0;
			} else if (
				i + 3 < outputLen &&
				c1 === 0x58 /* 'X' */ &&
				fstOutput.charCodeAt(i + 3) === 0x5d /* ']' */
			) {
				if (c2 === 0x72 /* 'r' */) {
					defaultTitleCase = false;
					i += 4;
					while (i < outputLen && fstOutput.charCodeAt(i) !== 0x5b && charsMissing > 0) {
						const c = fstOutput.charCodeAt(i);
						buf[len++] = c;
						if (c !== 0x3d /* '=' */) {
							charsFromDefault++;
							if (c !== 0x2d /* '-' */) {
								charsMissing--;
							}
						}
						i++;
					}
					i += 2; // X]
				} else {
					i += 4;
					while (i < outputLen && fstOutput.charCodeAt(i) !== 0x5b) {
						i++;
					}
					i += 2;
				}
			} else if (i + 3 < outputLen && c1 === 0x4c /* 'L' */) {
				if (c2 === 0x65 /* 'e' */) {
					defaultTitleCase = true;
					isAbbr = false;
					i += 4;
				} else if (c2 === 0x6e /* 'n' */ && fstOutput.charCodeAt(i + 3) === 0x6c /* 'l' */) {
					isAbbr = false;
					i += 4;
				} else if (c2 === 0x61 /* 'a' */) {
					isAbbr = true;
					i += 3;
				} else if (
					c2 === 0x75 /* 'u' */ &&
					i + 5 < outputLen &&
					(fstOutput.charCodeAt(i + 3) === 0x72 /* 'r' */ ||
						isIntegerChar(fstOutput.charCodeAt(i + 4)))
				) {
					isAbbr = true;
					i += 3;
					if (fstOutput.charCodeAt(i) === 0x72 /* 'r' */) {
						i++;
					}
				} else {
					isAbbr = false;
					i += 3;
				}
			} else {
				while (i < outputLen && fstOutput.charCodeAt(i) !== 0x5d /* ']' */) {
					i++;
				}
			}
		} else if (ch === 0x2d /* '-' */) {
			if (charsSeen > charsFromDefault) {
				let rem = charsSeen - charsFromDefault;
				const diff = rem;
				while (rem > 0) {
					if (defaultTitleCase) {
						buf[len++] = isAbbr ? 0x6a : 0x69;
						defaultTitleCase = false;
					} else {
						buf[len++] = isAbbr ? 0x71 : 0x70;
					}
					rem--;
				}
				charsMissing = diff <= charsMissing ? charsMissing - diff : 0;
				buf[len++] = 0x2d;
				charsSeen = 0;
				charsFromDefault = 0;
			} else if (i !== 0) {
				if (charsSeen === charsFromDefault) {
					buf[len++] = 0x2d;
				} else {
					charsSeen++;
				}
			}
			if (charsMissing > 0) {
				charsMissing--;
			}
			if (len === 1) {
				buf[0] = 0x2d;
			}
		} else if (ch === 0x3a /* ':' */) {
			if (isAbbr) {
				if (charsSeen > charsFromDefault) {
					let rem = charsSeen - charsFromDefault;
					const diff = rem;
					while (rem > 0) {
						if (defaultTitleCase) {
							buf[len++] = 0x6a;
							defaultTitleCase = false;
						} else {
							buf[len++] = 0x71;
						}
						rem--;
					}
					charsMissing = diff <= charsMissing ? charsMissing - diff : 0;
					charsSeen = 0;
					charsFromDefault = 0;
				}
				isAbbr = false;
			}
			buf[len++] = 0x3a;
			if (charsMissing > 0) {
				charsMissing--;
			}
		} else {
			charsSeen++;
		}
	}

	while (charsMissing > 0) {
		if (defaultTitleCase) {
			buf[len++] = isAbbr ? 0x6a : 0x69;
			defaultTitleCase = false;
		} else {
			buf[len++] = isAbbr ? 0x71 : 0x70;
		}
		charsMissing--;
	}

	return len;
}

function codesToString(buf: Uint16Array, len: number): string {
	let out = "";
	for (let i = 0; i < len; i++) {
		out += String.fromCharCode(buf[i]!);
	}
	return out;
}

export function isValidAnalysis(fstOutput: string): boolean {
	const len = fstOutput.length;
	let beforeLastChar = 0;
	let lastChar = 0;
	let boundaryPassed = false;
	let hyphenPresent = false;
	let hyphenUnconditionallyAllowed = false;
	let hyphenUnconditionallyAllowedJustSet = false;
	let hyphenRequired = false;
	let requiredHyphenMissing = false;
	let startsWithProperNoun = false;
	let endsWithNonIcaNoun = false;

	for (let i = 0; i < len; i++) {
		const ch = fstOutput.charCodeAt(i);
		if (ch === 0x5b /* '[' */) {
			if (i + 2 >= len) {
				return false;
			}
			const c1 = fstOutput.charCodeAt(i + 1);
			if (i + 3 < len) {
				if (c1 === 0x49 /* 'I' */) {
					const c2 = fstOutput.charCodeAt(i + 2);
					const c3 = fstOutput.charCodeAt(i + 3);
					if (c2 === 0x73 /* 's' */ && c3 === 0x66 /* 'f' */) {
						hyphenUnconditionallyAllowed = true;
						hyphenUnconditionallyAllowedJustSet = true;
					} else if (c2 === 0x63 /* 'c' */ && c3 === 0x75 /* 'u' */) {
						boundaryPassed = false;
						hyphenUnconditionallyAllowed = true;
						hyphenRequired = true;
					} else if (c2 === 0x63 /* 'c' */ && c3 === 0x61 /* 'a' */) {
						requiredHyphenMissing = false;
						endsWithNonIcaNoun = false;
					}
				} else if (c1 === 0x4c /* 'L' */) {
					const c2 = fstOutput.charCodeAt(i + 2);
					if (c2 === 0x65 /* 'e' */) {
						startsWithProperNoun = true;
						endsWithNonIcaNoun = false;
					} else if (c2 === 0x6e /* 'n' */) {
						endsWithNonIcaNoun = true;
					}
				} else if (c1 === 0x44 /* 'D' */ && fstOutput.charCodeAt(i + 2) === 0x67 /* 'g' */) {
					startsWithProperNoun = false;
				}
			}
			if (c1 === 0x58 /* 'X' */) {
				while (i + 3 < len) {
					i++;
					if (
						fstOutput.charCodeAt(i) === 0x5b &&
						fstOutput.charCodeAt(i + 1) === 0x58 &&
						fstOutput.charCodeAt(i + 2) === 0x5d
					) {
						i += 2;
						break;
					}
				}
			} else if (c1 === 0x42 /* 'B' */ && fstOutput.charCodeAt(i + 2) === 0x68 /* 'h' */) {
				i += 3;
				boundaryPassed = true;
				hyphenPresent = false;
				if (requiredHyphenMissing) {
					return false;
				}
				if (hyphenRequired) {
					requiredHyphenMissing = true;
				}
			} else {
				while (++i < len && fstOutput.charCodeAt(i) !== 0x5d /* ']' */) {
					// skip tag
				}
			}
		} else if (ch === 0x2d /* '-' */) {
			startsWithProperNoun = false;
			endsWithNonIcaNoun = false;
			if (i + 5 < len && fstOutput.startsWith("[Bh]", i + 1)) {
				boundaryPassed = true;
				hyphenPresent = true;
				i += 4;
			}
		} else {
			if (boundaryPassed) {
				if (lastChar === 0 || (beforeLastChar === 0x69 /* 'i' */ && lastChar === 0x73 /* 's' */)) {
					hyphenUnconditionallyAllowed = true;
				}
				if (hyphenRequired) {
					if (hyphenPresent) {
						hyphenRequired = false;
					}
				}
				if (!(hyphenUnconditionallyAllowed && hyphenPresent)) {
					lastChar = simpleLower(lastChar);
					const nextChar = simpleLower(ch);
					const hyphenRequired2 =
						(lastChar === nextChar && isVoikkoVowel(lastChar)) ||
						(lastChar >= 0x30 && lastChar <= 0x39);
					if (hyphenRequired2 !== hyphenPresent) {
						return false;
					}
				}
				boundaryPassed = false;
				if (hyphenUnconditionallyAllowedJustSet) {
					hyphenUnconditionallyAllowedJustSet = false;
				} else {
					hyphenUnconditionallyAllowed = false;
				}
			}
			beforeLastChar = lastChar;
			lastChar = ch;
		}
	}

	return !requiredHyphenMissing && (!startsWithProperNoun || !endsWithNonIcaNoun);
}

function parseNumeralBaseform(fstOutput: string, startIndex: number): string | null {
	const fstLen = fstOutput.length - startIndex;
	let isInXp = false;
	let isInXr = false;
	let isInTag = false;
	let isInDigitSequence = false;
	let xpPassed = false;
	let baseform = "";

	for (let i = 0; i < fstLen; i++) {
		const absI = startIndex + i;
		const ch = fstOutput.charCodeAt(absI);
		if (i === 0 && (isSimpleDigit(ch) || ch === 0x2d /* '-' */)) {
			isInDigitSequence = true;
		}
		if (ch === 0x5b /* '[' */) {
			if (isInDigitSequence) {
				isInDigitSequence = false;
				xpPassed = true;
			}
			if (i + 2 >= fstLen) {
				return null;
			}
			if (i + 6 < fstLen && (fstOutput.startsWith("[Xp]", absI) || fstOutput.startsWith("[Xj]", absI))) {
				i += 3;
				isInXp = true;
			} else if (i + 6 < fstLen && fstOutput.startsWith("[Xr]", absI)) {
				i += 3;
				isInXr = true;
			} else if (i + 4 === fstLen && fstOutput.startsWith("[Bc]", absI)) {
				return null; // incomplete numeral is really a prefix
			} else if (i + 6 < fstLen && fstOutput.startsWith("[Bc]", absI)) {
				i += 3;
				xpPassed = false;
			} else if (
				i + 6 < fstLen &&
				(fstOutput.startsWith("[Ln]", absI) ||
					fstOutput.startsWith("[Ll]", absI) ||
					fstOutput.startsWith("[Lnl]", absI))
			) {
				return null; // give up and return to standard algorithm
			} else if (fstOutput.startsWith("[X]", absI)) {
				if (isInXp) {
					isInXp = false;
					xpPassed = true;
				}
				isInXr = false;
				i += 2;
			} else {
				isInTag = true;
			}
		} else if (isInXr) {
			// do nothing
		} else if (isInTag) {
			if (ch === 0x5d /* ']' */) {
				isInTag = false;
			}
		} else if (isInXp || isInDigitSequence) {
			baseform += fstOutput[absI]!;
		} else if (!xpPassed || ch === 0x2d /* '-' */) {
			baseform += fstOutput[absI]!;
		}
	}

	return baseform;
}

function parseBaseform(fstOutput: string, structure: string): string | null {
	const fstLen = fstOutput.length;
	const baseform: string[] = [];
	let latestXpStartInFst = 0;
	let latestXpStartInBaseform = 0;
	let hyphensInLatestXp = 0;
	let structurePos = 0;
	const structureLen = structure.length;
	let isInXp = false;
	let isInXr = false;
	let isInTag = false;
	let ignoreNextDe = false;
	let isDe = false;
	let classTagSeen = false;

	for (let i = 0; i < fstLen; i++) {
		const ch = fstOutput.charCodeAt(i);
		if (ch === 0x5b /* '[' */) {
			if (i + 2 >= fstLen) {
				return null;
			}
			const c1 = fstOutput.charCodeAt(i + 1);
			if (c1 === 0x58 /* 'X' */) {
				if (fstOutput.charCodeAt(i + 2) === 0x5d /* ']' */) {
					isInXp = false;
					isInXr = false;
					i += 2;
				} else if (i + 6 < fstLen && fstOutput.charCodeAt(i + 3) === 0x5d /* ']' */) {
					const c2 = fstOutput.charCodeAt(i + 2);
					if (c2 === 0x70 /* 'p' */ || c2 === 0x6a /* 'j' */) {
						i += 3;
						isInXp = true;
						latestXpStartInFst = i + 1;
						latestXpStartInBaseform = baseform.length;
						hyphensInLatestXp = 0;
					} else if (c2 === 0x72 /* 'r' */ || c2 === 0x73 /* 's' */) {
						i += 3;
						isInXr = true;
					}
				}
			} else if (!classTagSeen && i + 6 < fstLen && fstOutput.startsWith("Lu]", i + 1)) {
				i += 3;
				classTagSeen = true;
				const numeralSuffix = parseNumeralBaseform(fstOutput, i + 1);
				if (numeralSuffix !== null) {
					return baseform.join("") + numeralSuffix;
				}
			} else if (fstOutput.startsWith("De]", i + 1)) {
				isDe = !ignoreNextDe;
				i += 3;
			} else {
				if (c1 === 0x4c /* 'L' */) {
					classTagSeen = true;
					isDe = false;
					ignoreNextDe =
						i + 3 >= fstLen ||
						(fstOutput.charCodeAt(i + 2) !== 0x6c /* 'l' */ && !fstOutput.startsWith("nl", i + 2));
				}
				isInTag = true;
			}
		} else if (isInXr) {
			// do nothing
		} else if (isInTag) {
			if (ch === 0x5d /* ']' */) {
				isInTag = false;
			}
		} else if (isInXp) {
			if (ch === 0x2d /* '-' */) {
				hyphensInLatestXp++;
			}
		} else {
			let nextChar = ch;
			if (nextChar === 0x2d /* '-' */) {
				if (hyphensInLatestXp > 0) {
					hyphensInLatestXp--;
				} else {
					// Compound place name such as "Isolla-Britannialla" -> "Iso-Britannia",
					// but "-is" is never replaced with "-nen" ("Pohjois-Suomella").
					if (isDe && latestXpStartInFst !== 0 && (i < 2 || !fstOutput.startsWith("is", i - 2))) {
						for (let j = i; j + 4 < fstLen; j++) {
							if (fstOutput.startsWith("[Lep]", j)) {
								baseform.length = latestXpStartInBaseform;
								for (let k = latestXpStartInFst; k < fstLen && fstOutput.charCodeAt(k) !== 0x5b; k++) {
									const kc = fstOutput.charCodeAt(k);
									if (kc !== 0x3d /* '=' */) {
										if (k === latestXpStartInFst) {
											baseform.push(String.fromCharCode(simpleUpper(kc)));
										} else {
											baseform.push(fstOutput[k]!);
										}
									}
								}
								break;
							}
						}
					}
					latestXpStartInFst = 0;
				}
				isDe = false;
			}
			while (structurePos < structureLen) {
				const patternChar = structure.charCodeAt(structurePos);
				structurePos++;
				if (patternChar !== 0x3d /* '=' */) {
					if (patternChar === 0x69 /* 'i' */ || patternChar === 0x6a /* 'j' */) {
						nextChar = simpleUpper(nextChar);
					}
					break;
				}
			}
			baseform.push(String.fromCharCode(nextChar));
		}
	}

	if (latestXpStartInFst !== 0) {
		baseform.length = latestXpStartInBaseform;
		for (let i = latestXpStartInFst; i < fstLen && fstOutput.charCodeAt(i) !== 0x5b; i++) {
			if (fstOutput.charCodeAt(i) !== 0x3d /* '=' */) {
				baseform.push(fstOutput[i]!);
			}
		}
	}

	if (baseform.length === 0) {
		return null;
	}
	return baseform.join("");
}

function duplicateOrgName(analysis: Analysis, fstOutput: string, analysisList: Analysis[]): void {
	const oldClass = analysis.CLASS;
	if (oldClass !== "nimisana") {
		return;
	}
	const fstLen = fstOutput.length;
	if (fstLen < 13) {
		return;
	}
	if (fstOutput.charCodeAt(0) === 0x2d /* '-' */) {
		return;
	}
	if (fstOutput.startsWith("[La]")) {
		return;
	}
	for (let i = fstLen - 5; i >= 8; i--) {
		if (fstOutput.startsWith("[Bc]", i)) {
			return;
		}
		if (fstOutput.startsWith("[Ion]", i)) {
			for (let j = i - 4; j >= 4; j--) {
				if (fstOutput.startsWith("[Bc]", j)) {
					const newAnalysis: Analysis = {};
					let newStructure: string | undefined;
					for (const key of Object.keys(analysis) as AnalysisKey[]) {
						const val = analysis[key];
						if (val === undefined) {
							continue;
						}
						if (key === "CLASS") {
							addAnalysisAttribute(newAnalysis, "CLASS", "nimi");
						} else if (key === "STRUCTURE") {
							if (val.length >= 2) {
								newStructure = val[0]! + "i" + val.slice(2);
								addAnalysisAttribute(newAnalysis, "STRUCTURE", newStructure);
							}
						} else if (key === "POSSIBLE_GEOGRAPHICAL_NAME") {
							// skip
						} else {
							addAnalysisAttribute(newAnalysis, key, val);
						}
					}
					if (newStructure !== undefined) {
						const baseform = parseBaseform(fstOutput, newStructure);
						if (baseform !== null) {
							addAnalysisAttribute(newAnalysis, "BASEFORM", baseform);
						}
					}
					analysisList.push(newAnalysis);
					return;
				}
			}
		}
	}
}

function parseDebugAttributes(analysis: Analysis, fstOutput: string): void {
	const fstLen = fstOutput.length;
	const wordIds: string[] = [];
	const wordBases: string[] = [];
	const xsBuffer: string[] = [];
	const xpBuffer: string[] = [];
	let idposLast = 0;
	let baseposLast = 0;
	let inXs = false;
	let inXp = false;
	let inXj = false;
	let inXOther = false;
	let inContent = false;
	let inTag = false;
	let anyXs = false;

	const flushDebugContentEnd = (): void => {
		if (xsBuffer.length > 0) {
			wordIds.push("(", "w");
			for (let k = 0; k < xsBuffer.length; k++) {
				wordIds.push(xsBuffer[k]!);
			}
			wordIds.push(")");
			xsBuffer.length = 0;
		}
		if (xpBuffer.length > 0) {
			wordBases.push("(");
			for (let k = 0; k < xpBuffer.length; k++) {
				wordBases.push(xpBuffer[k]!);
			}
			wordBases.push(")");
			xpBuffer.length = 0;
		}
	};

	for (let i = 0; i < fstLen; i++) {
		if (fstOutput.startsWith("[L", i) || fstOutput.startsWith("-[B", i)) {
			inContent = false;
			inTag = true;
			flushDebugContentEnd();
			if (fstOutput.charCodeAt(i) === 0x2d /* '-' */) {
				wordIds.push("+", "-");
				wordBases.push("+", "-");
				i++;
			}
		} else if (fstOutput.charCodeAt(i) === 0x5b /* '[' */ && i + 2 < fstLen) {
			if (fstOutput.charCodeAt(i + 1) === 0x58 /* 'X' */) {
				const c2 = fstOutput.charCodeAt(i + 2);
				if (c2 === 0x73 /* 's' */) {
					inXs = true;
					anyXs = true;
					xsBuffer.length = 0;
					i += 3;
				} else if (c2 === 0x70 /* 'p' */) {
					inXp = true;
					xpBuffer.length = 0;
					i += 3;
				} else if (c2 === 0x6a /* 'j' */) {
					if (inContent) {
						flushDebugContentEnd();
						idposLast = wordIds.length;
						baseposLast = wordBases.length;
					}
					inXj = true;
					xpBuffer.length = 0;
					i += 3;
				} else if (c2 === 0x5d /* ']' */) {
					inXs = false;
					inXp = false;
					inXj = false;
					inXOther = false;
					i += 2;
				} else {
					inXOther = true;
					i += 3;
				}
			} else {
				inTag = true;
			}
		} else if (fstOutput.charCodeAt(i) === 0x5d /* ']' */) {
			inTag = false;
		} else {
			if (inTag || inXOther) {
				// do nothing
			} else if (inXs) {
				xsBuffer.push(fstOutput[i]!);
			} else if (inXp) {
				xpBuffer.push(fstOutput[i]!);
			} else if (inXj) {
				if (xpBuffer.length === 0) {
					xpBuffer.push("+");
				}
				xpBuffer.push(fstOutput[i]!);
			} else {
				if (!inContent) {
					wordIds.push("+");
					wordBases.push("+");
					idposLast = wordIds.length;
					baseposLast = wordBases.length;
					inContent = true;
				}
				const ch = fstOutput[i]!;
				wordIds.push(ch);
				wordBases.push(ch);
			}
		}
	}

	if (xpBuffer.length > 0) {
		wordBases.length = baseposLast;
		wordIds.length = idposLast;
		const plus =
			wordBases.length > 0 && xpBuffer[0] === "+" && wordBases[wordBases.length - 1] === "+"
				? 1
				: 0;
		wordBases.length -= plus;
		wordIds.length -= plus;
		for (let i = 0; i < xpBuffer.length; i++) {
			const c = xpBuffer[i]!;
			if (c !== "=") {
				wordBases.push(c);
				wordIds.push(c);
			}
		}
		wordBases.push("(");
		for (let i = 0; i < xpBuffer.length; i++) {
			wordBases.push(xpBuffer[i]!);
		}
		wordBases.push(")");
	}

	if (xsBuffer.length > 0) {
		wordIds.push("(", "w");
		for (let i = 0; i < xsBuffer.length; i++) {
			wordIds.push(xsBuffer[i]!);
		}
		wordIds.push(")");
	}

	if (anyXs) {
		addAnalysisAttribute(analysis, "WORDIDS", wordIds.join(""));
	}
	addAnalysisAttribute(analysis, "WORDBASES", wordBases.join(""));
}

function parseBasicAttributes(analysis: Analysis, fstOutput: string): void {
	const fstLen = fstOutput.length;
	let convertNimiLaatusanaToLaatusana = false;
	let bcPassed = false;
	let classSet = false;

	let wclass: string | undefined;
	let numberVal: string | undefined;
	let person: string | undefined;
	let sijamuoto: string | undefined;
	let mood: string | undefined;
	let tense: string | undefined;
	let kysymysliite: string | undefined;
	let focus: string | undefined;
	let possessive: string | undefined;
	let comparison: string | undefined;
	let negative: string | undefined;
	let participle: string | undefined;
	let malagaVapaaJalkiosa: string | undefined;
	let possibleGeographicalName: string | undefined;
	let requireFollowingVerb: string | undefined;

	for (let i = fstLen - 1; i >= 2; i--) {
		if (fstOutput.charCodeAt(i) === 0x5d /* ']' */) {
			let j = i;
			while (j >= 1) {
				j--;
				if (fstOutput.charCodeAt(j) === 0x5b /* '[' */) {
					const tagType = fstOutput.charCodeAt(j + 1);
					if (tagType === 0x4c /* 'L' */) {
						if (!classSet || fstOutput.charCodeAt(j + 2) === 0x5d /* ']' */) {
							if (fstOutput.startsWith("nl", j + 2)) {
								if (wclass === undefined) {
									if (
										convertNimiLaatusanaToLaatusana ||
										comparison === "comparative" ||
										comparison === "superlative" ||
										fstOutput.startsWith("[Lu]")
									) {
										wclass = "laatusana";
									} else {
										wclass = "nimisana_laatusana";
									}
								}
							} else if (wclass === undefined) {
								wclass = CLASS_MAP.get(fstOutput.slice(j + 2, i));
							}
							classSet = true;
						}
					} else if (tagType === 0x4e /* 'N' */) {
						if (
							numberVal === undefined &&
							(wclass === undefined || (wclass !== "etuliite" && wclass !== "seikkasana"))
						) {
							numberVal = NUMBER_MAP.get(fstOutput.slice(j + 2, i));
						}
					} else if (tagType === 0x50 /* 'P' */) {
						if (person === undefined) {
							person = PERSON_MAP.get(fstOutput.slice(j + 2, i));
						}
					} else if (tagType === 0x53 /* 'S' */) {
						if (wclass === undefined || (wclass !== "etuliite" && wclass !== "seikkasana")) {
							if (sijamuoto === undefined) {
								sijamuoto = SIJAMUOTO_MAP.get(fstOutput.slice(j + 2, i));
							}
							if (j + 5 < fstLen && fstOutput.startsWith("sti", j + 2)) {
								convertNimiLaatusanaToLaatusana = true;
							}
						}
					} else if (tagType === 0x54 /* 'T' */) {
						if (wclass === undefined && mood === undefined) {
							mood = MOOD_MAP.get(fstOutput.slice(j + 2, i));
						}
					} else if (tagType === 0x41 /* 'A' */) {
						if (tense === undefined) {
							tense = TENSE_MAP.get(fstOutput.slice(j + 2, i));
						}
					} else if (tagType === 0x46 /* 'F' */) {
						if (fstOutput.startsWith("ko", j + 2)) {
							if (kysymysliite === undefined) {
								kysymysliite = "true";
							}
						} else if (focus === undefined) {
							focus = FOCUS_MAP.get(fstOutput.slice(j + 2, i));
						}
					} else if (tagType === 0x4f /* 'O' */) {
						if (possessive === undefined) {
							possessive = POSSESSIVE_MAP.get(fstOutput.slice(j + 2, i));
						}
					} else if (tagType === 0x43 /* 'C' */) {
						if (wclass === undefined && comparison === undefined) {
							comparison = COMPARISON_MAP.get(fstOutput.slice(j + 2, i));
						}
					} else if (tagType === 0x45 /* 'E' */) {
						if (negative === undefined) {
							negative = NEGATIVE_MAP.get(fstOutput.slice(j + 2, i));
						}
					} else if (tagType === 0x52 /* 'R' */) {
						if (
							!bcPassed &&
							participle === undefined &&
							(wclass === undefined ||
								wclass === "laatusana" ||
								fstOutput.endsWith("[Ln]"))
						) {
							participle = PARTICIPLE_MAP.get(fstOutput.slice(j + 2, i));
						}
					} else if (tagType === 0x49 /* 'I' */) {
						const outputPos = j + 2;
						if (fstOutput.startsWith("vj", outputPos)) {
							if (
								malagaVapaaJalkiosa === undefined &&
								fstOutput.charCodeAt(0) !== 0x2d /* '-' */
							) {
								malagaVapaaJalkiosa = "true";
							}
						} else if (fstOutput.startsWith("ca", outputPos)) {
							if (
								possibleGeographicalName === undefined &&
								fstOutput.indexOf("[Bc]", outputPos) === -1 &&
								fstOutput.indexOf("[Ll]", outputPos) === -1 &&
								(wclass === undefined || wclass.startsWith("nimisana"))
							) {
								possibleGeographicalName = "true";
							}
						} else if (
							requireFollowingVerb === undefined &&
							(mood === undefined ||
								(mood !== "E-infinitive" &&
									mood !== "MINEN-infinitive" &&
									mood !== "MA-infinitive")) &&
							(wclass === undefined || wclass === "teonsana")
						) {
							if (fstOutput.startsWith("ra", outputPos)) {
								requireFollowingVerb = "A-infinitive";
							} else if (fstOutput.startsWith("rm", outputPos)) {
								requireFollowingVerb = "MA-infinitive";
							}
						}
					} else if (tagType === 0x42 /* 'B' */) {
						if (j >= 5 && fstOutput.charCodeAt(j + 2) === 0x63 /* 'c' */) {
							if (
								!classSet &&
								wclass === undefined &&
								(fstOutput.charCodeAt(j - 1) === 0x2d /* '-' */ ||
									fstOutput.startsWith("-[Bh]", j - 5))
							) {
								wclass = "etuliite";
								classSet = true;
							}
							bcPassed = true;
						}
					}
					break;
				}
			}
			if (j < 3) {
				break;
			}
			i = j;
		}
	}

	if (
		negative !== undefined &&
		((wclass !== undefined && wclass !== "teonsana") ||
			mood === "MINEN-infinitive" ||
			mood === "E-infinitive" ||
			mood === "MA-infinitive")
	) {
		negative = undefined;
	}
	if (participle === "past_passive") {
		wclass = "laatusana";
	}
	if (numberVal !== undefined && sijamuoto === "kerrontosti") {
		numberVal = undefined;
	}
	if (comparison === undefined) {
		if (wclass === "laatusana" || wclass === "nimisana_laatusana") {
			comparison = "positive";
		}
	} else if (wclass === "nimisana") {
		comparison = undefined;
	}

	if (wclass !== undefined) analysis.CLASS = wclass;
	if (numberVal !== undefined) analysis.NUMBER = numberVal;
	if (person !== undefined) analysis.PERSON = person;
	if (sijamuoto !== undefined) analysis.SIJAMUOTO = sijamuoto;
	if (mood !== undefined) analysis.MOOD = mood;
	if (tense !== undefined) analysis.TENSE = tense;
	if (kysymysliite !== undefined) analysis.KYSYMYSLIITE = kysymysliite;
	if (focus !== undefined) analysis.FOCUS = focus;
	if (possessive !== undefined) analysis.POSSESSIVE = possessive;
	if (comparison !== undefined) analysis.COMPARISON = comparison;
	if (negative !== undefined) analysis.NEGATIVE = negative;
	if (participle !== undefined) analysis.PARTICIPLE = participle;
	if (malagaVapaaJalkiosa !== undefined) {
		analysis.MALAGA_VAPAA_JALKIOSA = malagaVapaaJalkiosa;
	}
	if (possibleGeographicalName !== undefined) {
		analysis.POSSIBLE_GEOGRAPHICAL_NAME = possibleGeographicalName;
	}
	if (requireFollowingVerb !== undefined) {
		analysis.REQUIRE_FOLLOWING_VERB = requireFollowingVerb;
	}
}

function fixStructureInPlace(buf: Uint16Array, structLen: number, fstOutput: string): void {
	const fstLen = fstOutput.length;
	let isDe = false;
	let hyphenCount = 0;

	for (let j = 0; j < fstLen; j++) {
		const ch = fstOutput.charCodeAt(j);
		if (j + 3 < fstLen && ch === 0x5b /* '[' */) {
			if (fstOutput.charCodeAt(j + 1) === 0x44 /* 'D' */) {
				const c2 = fstOutput.charCodeAt(j + 2);
				if (c2 === 0x67 /* 'g' */) {
					let hyphensInStructure = 0;
					for (let i = 0; i < structLen; i++) {
						const sc = buf[i]!;
						if (sc === 0x69 /* 'i' */) {
							if (hyphensInStructure === hyphenCount) {
								buf[i] = 0x70; // 'p'
							}
						} else if (sc === 0x2d /* '-' */) {
							hyphensInStructure++;
						}
					}
				} else if (c2 === 0x65 /* 'e' */) {
					isDe = true;
				}
			} else if (fstOutput.startsWith("Ln]", j + 1)) {
				isDe = false;
			}
		} else if (ch === 0x2d /* '-' */) {
			hyphenCount++;
			if (isDe) {
				let toUpper = j === fstLen - 1;
				j++;
				while (!toUpper && j + 4 < fstLen) {
					if (fstOutput.startsWith("[Lep]", j)) {
						toUpper = true;
					}
					j++;
				}
				if (toUpper) {
					for (let i = 0; i < structLen; i++) {
						const sc = buf[i]!;
						if (sc === 0x69 /* 'i' */ || sc === 0x70 /* 'p' */) {
							buf[i] = 0x69; // 'i'
							return;
						}
					}
				}
			}
		}
	}
}

function hasOrgNameIonRule(fstOutput: string): boolean {
	const fstLen = fstOutput.length;
	if (
		fstLen < 13 ||
		fstOutput.charCodeAt(0) === 0x2d /* '-' */ ||
		fstOutput.startsWith("[La]") ||
		fstOutput.indexOf("[Ion]") === -1
	) {
		return false;
	}
	for (let i = fstLen - 5; i >= 8; i--) {
		if (fstOutput.startsWith("[Bc]", i)) {
			return false;
		}
		if (fstOutput.startsWith("[Ion]", i)) {
			for (let j = i - 4; j >= 4; j--) {
				if (fstOutput.startsWith("[Bc]", j)) {
					return true;
				}
			}
		}
	}
	return false;
}

function valuesFromMap(map: Map<string, string>): string[] {
	const result: string[] = [];
	let prev: string | undefined;
	for (const val of map.values()) {
		if (val !== prev) {
			result.push(val);
			prev = val;
		}
	}
	return result;
}

export class FinnishVfstAnalyzer {
	readonly transducer: UnweightedTransducer;
	readonly configuration: Configuration;
	private readonly structureBuf: Uint16Array;

	constructor(transducer: UnweightedTransducer) {
		this.transducer = transducer;
		this.configuration = new Configuration(transducer.flagDiacriticFeatureCount, BUFFER_SIZE);
		this.structureBuf = new Uint16Array(BUFFER_SIZE);
	}

	/**
	 * Streaming speller fast path: evaluates FST outputs directly without building
	 * Analysis objects and short-circuits immediately on the first SpellResult.OK.
	 */
	spellFast(word: string): SpellResultValue {
		const wlen = word.length;
		if (wlen > LIBVOIKKO_MAX_WORD_CHARS) {
			return SpellResult.FAILED;
		}

		const transducer = this.transducer;
		const configuration = this.configuration;
		const wordLower = voikkoSetCase(CaseType.ALL_LOWER, word);
		if (!transducer.prepare(configuration, wordLower)) {
			return SpellResult.FAILED;
		}

		const buf = this.structureBuf;
		let bestResult: SpellResultValue = SpellResult.FAILED;
		let analysisCount = 0;
		let fstOutput: string | null;

		while (
			++analysisCount < MAX_ANALYSIS_COUNT &&
			(fstOutput = transducer.next(configuration, BUFFER_SIZE)) !== null
		) {
			if (!isValidAnalysis(fstOutput)) {
				continue;
			}
			const structLen = parseStructureInto(fstOutput, wlen, buf);
			fixStructureInPlace(buf, structLen, fstOutput);

			const res = matchWordAndStructureBuf(word, buf, structLen);
			if (res === SpellResult.OK) {
				return SpellResult.OK;
			}
			if (bestResult === SpellResult.FAILED || bestResult > res) {
				bestResult = res;
			}

			// Rare duplicateOrgName case ([Ion] after [Bc] on a nimisana)
			if (structLen >= 2 && hasOrgNameIonRule(fstOutput)) {
				const tmp: Analysis = {};
				parseBasicAttributes(tmp, fstOutput);
				if (tmp.CLASS === "nimisana" && tmp.PARTICIPLE !== "past_passive") {
					buf[1] = 0x69; // 'i'
					const dupRes = matchWordAndStructureBuf(word, buf, structLen);
					if (dupRes === SpellResult.OK) {
						return SpellResult.OK;
					}
					if (bestResult === SpellResult.FAILED || bestResult > dupRes) {
						bestResult = dupRes;
					}
				}
			}
		}

		return bestResult;
	}

	analyze(word: string, fullMorphology = true): Analysis[] {
		return this.analyzeOrNull(word, fullMorphology) ?? [];
	}

	/**
	 * Internal zero-allocation miss variant of `analyze()`: returns `null` when
	 * the word has no valid analyses (common path during suggestion generation).
	 */
	analyzeOrNull(word: string, fullMorphology = true): Analysis[] | null {
		const wlen = word.length;
		if (wlen > LIBVOIKKO_MAX_WORD_CHARS) {
			return null;
		}

		const transducer = this.transducer;
		const configuration = this.configuration;
		const wordLower = voikkoSetCase(CaseType.ALL_LOWER, word);
		if (!transducer.prepare(configuration, wordLower)) {
			return null;
		}

		const buf = this.structureBuf;
		let analysisList: Analysis[] | null = null;
		let analysisCount = 0;
		let fstOutput: string | null;
		while (
			++analysisCount < MAX_ANALYSIS_COUNT &&
			(fstOutput = transducer.next(configuration, BUFFER_SIZE)) !== null
		) {
			if (!isValidAnalysis(fstOutput)) {
				continue;
			}
			const analysis: Analysis = {};
			const structLen = parseStructureInto(fstOutput, wlen, buf);
			parseBasicAttributes(analysis, fstOutput);
			fixStructureInPlace(buf, structLen, fstOutput);
			const structure = codesToString(buf, structLen);
			addAnalysisAttribute(analysis, "STRUCTURE", structure);

			if (analysisList === null) {
				analysisList = [analysis];
			} else {
				analysisList.push(analysis);
			}
			duplicateOrgName(analysis, fstOutput, analysisList);

			if (fullMorphology) {
				addAnalysisAttribute(analysis, "FSTOUTPUT", fstOutput);
				const baseform = parseBaseform(fstOutput, structure);
				if (baseform !== null) {
					addAnalysisAttribute(analysis, "BASEFORM", baseform);
				}
				parseDebugAttributes(analysis, fstOutput);
			}
		}

		return analysisList;
	}

	getAttributeValues(attributeName: string): string[] | null {
		switch (attributeName) {
			case "CLASS":
				return valuesFromMap(CLASS_MAP);
			case "NUMBER":
				return valuesFromMap(NUMBER_MAP);
			case "COMPARISON":
				return valuesFromMap(COMPARISON_MAP);
			case "FOCUS":
				return valuesFromMap(FOCUS_MAP);
			case "TENSE":
				return valuesFromMap(TENSE_MAP);
			case "SIJAMUOTO":
				return valuesFromMap(SIJAMUOTO_MAP);
			case "MOOD":
				return valuesFromMap(MOOD_MAP);
			case "PERSON":
				return valuesFromMap(PERSON_MAP);
			case "PARTICIPLE":
				return valuesFromMap(PARTICIPLE_MAP);
			case "NEGATIVE":
				return valuesFromMap(NEGATIVE_MAP);
			case "POSSESSIVE":
				return valuesFromMap(POSSESSIVE_MAP);
			case "KYSYMYSLIITE":
			case "MALAGA_VAPAA_JALKIOSA":
			case "POSSIBLE_GEOGRAPHICAL_NAME":
				return ["true"];
			case "REQUIRE_FOLLOWING_VERB":
				return ["A-infinitive", "MA-infinitive"];
			default:
				return null;
		}
	}
}
