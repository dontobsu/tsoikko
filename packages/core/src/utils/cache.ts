/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Minimal cache interface compatible with `Map<string, V>`, `lru-cache`'s `LRUCache`,
 * and `BoundedCache<V>`.
 */
export interface CacheStore<V> {
	get(key: string): V | undefined;
	set(key: string, value: V): unknown;
	clear(): void;
}

/**
 * Optional caches passed to a `Voikko` instance via `VoikkoOptions.caches`.
 * All caches default to disabled (`undefined`).
 */
export interface VoikkoCaches {
	/** Cache for `voikko.spell(word)`. Cleared automatically when spelling options change. */
	readonly spell?: CacheStore<boolean>;
	/** Cache for `voikko.suggest(word)`. Cleared automatically when spelling or strategy options change. */
	readonly suggest?: CacheStore<readonly string[]>;
	/** Cache for 14-bit packed word-level grammar flags inside `voikko.grammarErrors()`. */
	readonly grammarToken?: CacheStore<number>;
	/** Cache for abbreviation dot checks (`"word." -> boolean`) during `grammarErrors()` sentence splitting. */
	readonly dotWord?: CacheStore<boolean>;
}

/**
 * Lightweight two-generation bounded `CacheStore<V>` with O(1) lookup and
 * strictly bounded memory (`<= 2 * maxEntriesPerGen` entries).
 */
export class BoundedCache<V> implements CacheStore<V> {
	private current = new Map<string, V>();
	private previous = new Map<string, V>();
	private readonly maxEntriesPerGen: number;

	constructor(maxEntriesPerGen: number = 8192) {
		this.maxEntriesPerGen = maxEntriesPerGen > 0 ? maxEntriesPerGen : 1;
	}

	get(key: string): V | undefined {
		const hit = this.current.get(key);
		if (hit !== undefined) {
			return hit;
		}
		const prevHit = this.previous.get(key);
		if (prevHit !== undefined) {
			this.set(key, prevHit);
			return prevHit;
		}
		return undefined;
	}

	has(key: string): boolean {
		return this.current.has(key) || this.previous.has(key);
	}

	set(key: string, value: V): this {
		if (this.current.size >= this.maxEntriesPerGen && !this.current.has(key)) {
			this.previous = this.current;
			this.current = new Map<string, V>();
		}
		this.current.set(key, value);
		return this;
	}

	clear(): void {
		this.current.clear();
		this.previous.clear();
	}
}
