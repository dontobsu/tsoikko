/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/spellchecker/Speller.hpp, src/setup/setup.hpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2006 - 2010
 * the Initial Developer. All Rights Reserved.
 */

export const SpellResult = {
	FAILED: 0,
	OK: 1,
	CAP_FIRST: 2,
	CAP_ERROR: 3,
} as const;

export type SpellResultValue = (typeof SpellResult)[keyof typeof SpellResult];

export interface Speller {
	spell(word: string): SpellResultValue;
}

export interface VoikkoRuntimeOptions {
	ignoreDot: boolean;
	ignoreNumbers: boolean;
	ignoreUppercase: boolean;
	ignoreNonwords: boolean;
	acceptFirstUppercase: boolean;
	acceptAllUppercase: boolean;
	acceptExtraHyphens: boolean;
	acceptMissingHyphens: boolean;
	acceptTitlesInGc: boolean;
	acceptUnfinishedParagraphsInGc: boolean;
	acceptBulletedListsInGc: boolean;
	acceptDottedListMarkersInGc?: boolean;
	attachTrailingHyphenBeforePunctuation?: boolean;
	recognizeOpaqueTokens?: boolean;
	opaqueCodePoint?: number;
}
