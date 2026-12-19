/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/spellchecker/SpellWithPriority.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2006 - 2009
 * the Initial Developer. All Rights Reserved.
 */

import type { Analysis } from "../morphology/analysis.ts";
import type { FinnishVfstAnalyzer } from "../morphology/finnish-vfst-analyzer.ts";
import { matchWordAndAnalysis } from "./spell-utils.ts";
import { SpellResult, type SpellResultValue } from "./types.ts";

function getPriorityFromNounInflection(analysis: Analysis): number {
	const sijamuoto = analysis.SIJAMUOTO;
	switch (sijamuoto) {
		case "nimento":
			return 2;
		case "omanto":
			return 3;
		case "osanto":
			return 5;
		case "sisaolento":
			return 8;
		case "sisaeronto":
			return 12;
		case "sisatulento":
			return 8;
		case "ulkoolento":
			return 12;
		case "ulkoeronto":
			return 30;
		case "ulkotulento":
			return 20;
		case "olento":
			return 20;
		case "tulento":
			return 20;
		case "vajanto":
			return 60;
		case "seuranto":
			return 60;
		case "keinonto":
			return 20;
		default:
			return 4;
	}
}

function getPriorityFromWordClassAndInflection(analysis: Analysis): number {
	const wordClass = analysis.CLASS;
	switch (wordClass) {
		case "nimisana":
		case "laatusana":
		case "nimisana_laatusana":
		case "asemosana":
		case "etunimi":
		case "sukunimi":
		case "paikannimi":
		case "nimi":
			return getPriorityFromNounInflection(analysis);
		default:
			return 4;
	}
}

function getPriorityFromStructure(structure: string): number {
	let countParts = 0;
	for (let j = 0; j < structure.length; j++) {
		if (structure.charCodeAt(j) === 0x3d /* '=' */) {
			countParts++;
			if (countParts === 5) {
				break;
			}
		}
	}
	if (countParts === 0) {
		return 1;
	}
	return 1 << (3 * (countParts - 1));
}

function getPriorityFromSpellResult(result: SpellResultValue): number {
	switch (result) {
		case SpellResult.OK:
			return 1;
		case SpellResult.CAP_FIRST:
			return 2;
		case SpellResult.CAP_ERROR:
			return 3;
		default:
			return 1;
	}
}

export interface SpellWithPriorityResult {
	readonly result: SpellResultValue;
	readonly priority: number;
}

const FAILED_PRIORITY_RESULT: SpellWithPriorityResult = {
	result: SpellResult.FAILED,
	priority: 0,
};

export function spellWithPriority(
	morAnalyzer: FinnishVfstAnalyzer,
	word: string,
): SpellWithPriorityResult {
	const analyses = morAnalyzer.analyzeOrNull(word, false);
	if (analyses === null) {
		return FAILED_PRIORITY_RESULT;
	}

	let bestResult: SpellResultValue = SpellResult.FAILED;
	let bestPrio = 0;

	for (let i = 0; i < analyses.length; i++) {
		const analysis = analyses[i]!;
		const structure = analysis.STRUCTURE ?? "";
		let currentPrio = getPriorityFromWordClassAndInflection(analysis);
		currentPrio *= getPriorityFromStructure(structure);
		const currentResult = matchWordAndAnalysis(word, structure);
		currentPrio *= getPriorityFromSpellResult(currentResult);

		if (bestResult === SpellResult.FAILED || bestResult > currentResult) {
			bestResult = currentResult;
			bestPrio = currentPrio;
		} else if (bestResult === currentResult && currentPrio < bestPrio) {
			bestPrio = currentPrio;
		}
	}

	return { result: bestResult, priority: bestPrio };
}
