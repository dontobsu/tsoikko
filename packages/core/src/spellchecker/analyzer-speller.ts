/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/spellchecker/AnalyzerToSpellerAdapter.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2009
 * the Initial Developer. All Rights Reserved.
 */

import type { FinnishVfstAnalyzer } from "../morphology/finnish-vfst-analyzer.ts";
import { type SpellResultValue, type Speller } from "./types.ts";

export class AnalyzerToSpellerAdapter implements Speller {
	private readonly analyzer: FinnishVfstAnalyzer;

	constructor(analyzer: FinnishVfstAnalyzer) {
		this.analyzer = analyzer;
	}

	spell(word: string): SpellResultValue {
		return this.analyzer.spellFast(word);
	}
}
