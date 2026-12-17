/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/spellchecker/SpellerCache.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2010
 * the Initial Developer. All Rights Reserved.
 */

import { BoundedCache } from "../utils/cache.ts";
import { SpellResult, type SpellResultValue } from "./types.ts";

/**
 * Bounded two-generation spell-result cache covering all word lengths and all
 * SpellResult outcomes (including FAILED and CAP_ERROR).
 *
 * `sizeParam` scales capacity as `16384 << min(sizeParam, 6)` entries total
 * (two generations of `8192 << min(sizeParam, 6)` each).
 */
export class SpellerCache {
	readonly sizeParam: number;
	private readonly store: BoundedCache<SpellResultValue>;

	constructor(sizeParam: number) {
		this.sizeParam = sizeParam;
		const shift = sizeParam <= 0 ? 0 : sizeParam > 6 ? 6 : sizeParam;
		this.store = new BoundedCache<SpellResultValue>(8192 << shift);
	}

	getSizeParam(): number {
		return this.sizeParam;
	}

	clear(): void {
		this.store.clear();
	}

	get(word: string): SpellResultValue | undefined {
		return this.store.get(word);
	}

	isInCache(word: string): boolean {
		return this.store.has(word);
	}

	getSpellResult(word: string): SpellResultValue {
		return this.store.get(word) ?? SpellResult.FAILED;
	}

	setSpellResult(word: string, result: SpellResultValue): void {
		if (word.length === 0) {
			return;
		}
		this.store.set(word, result);
	}
}
