/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/spellchecker/SpellUtils.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2006 - 2009
 * the Initial Developer. All Rights Reserved.
 */

import { isLowerCode, isUpperCode } from "../character/simple-char.ts";
import { SpellResult, type SpellResultValue } from "./types.ts";

export function matchWordAndStructureBuf(
	word: string,
	structure: Uint16Array,
	structLen: number,
): SpellResultValue {
	let result: SpellResultValue = SpellResult.OK;
	const len = word.length;
	let j = 0;

	for (let i = 0; i < len; i++) {
		while (j < structLen && structure[j] === 0x3d /* '=' */) {
			j++;
		}
		if (j >= structLen) {
			break;
		}

		const c = word.charCodeAt(i);
		let captype: number; // 1 = upper ('i'), 2 = lower ('p'), 0 = other ('v')
		if (isUpperCode(c)) {
			captype = 1;
		} else if (isLowerCode(c)) {
			captype = 2;
		} else {
			captype = 0;
		}

		const sc = structure[j]!;
		if (captype === 2 && (sc === 0x69 /* 'i' */ || sc === 0x6a /* 'j' */)) {
			if (i === 0) {
				result = SpellResult.CAP_FIRST;
			} else {
				result = SpellResult.CAP_ERROR;
			}
		}
		if (captype === 1 && (sc === 0x70 /* 'p' */ || sc === 0x71 /* 'q' */)) {
			result = SpellResult.CAP_ERROR;
		}
		if (result === SpellResult.CAP_ERROR) {
			break;
		}
		j++;
	}

	return result;
}

export function matchWordAndAnalysis(word: string, structure: string): SpellResultValue {
	let result: SpellResultValue = SpellResult.OK;
	const len = word.length;
	const structLen = structure.length;
	let j = 0;

	for (let i = 0; i < len; i++) {
		while (j < structLen && structure.charCodeAt(j) === 0x3d /* '=' */) {
			j++;
		}
		if (j >= structLen) {
			break;
		}

		const c = word.charCodeAt(i);
		let captype: number; // 1 = upper ('i'), 2 = lower ('p'), 0 = other ('v')
		if (isUpperCode(c)) {
			captype = 1;
		} else if (isLowerCode(c)) {
			captype = 2;
		} else {
			captype = 0;
		}

		const sc = structure.charCodeAt(j);
		if (captype === 2 && (sc === 0x69 /* 'i' */ || sc === 0x6a /* 'j' */)) {
			if (i === 0) {
				result = SpellResult.CAP_FIRST;
			} else {
				result = SpellResult.CAP_ERROR;
			}
		}
		if (captype === 1 && (sc === 0x70 /* 'p' */ || sc === 0x71 /* 'q' */)) {
			result = SpellResult.CAP_ERROR;
		}
		if (result === SpellResult.CAP_ERROR) {
			break;
		}
		j++;
	}

	return result;
}
