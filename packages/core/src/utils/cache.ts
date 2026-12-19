/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Minimal cache interface compatible with `Map<string, V>` and `lru-cache`'s `LRUCache`.
 */
export interface CacheStore<V, R = V> {
	get(key: string): R | undefined;
	set(key: string, value: V): unknown;
	clear(): void;
}

/**
 * Optional caches passed to a `Voikko` instance via `VoikkoOptions.caches`.
 * All caches default to disabled (`undefined`).
 */
export interface VoikkoCaches {
	/** Cache for `voikko.spell(word)`. */
	readonly spell?: CacheStore<boolean>;
	/** Cache for `voikko.suggest(word)`. */
	readonly suggest?: CacheStore<readonly string[]>;
	/**
	 * Opaque cache for word-level grammar analysis inside `voikko.grammarErrors()`.
	 * Accepts both `LRUCache<string, {}>` (which requires non-nullish values) and `Map`.
	 */
	readonly grammarToken?: CacheStore<NonNullable<unknown>, unknown>;
	/** Cache for abbreviation dot checks (`"word." -> boolean`) during `grammarErrors()` sentence splitting. */
	readonly dotWord?: CacheStore<boolean>;
}
