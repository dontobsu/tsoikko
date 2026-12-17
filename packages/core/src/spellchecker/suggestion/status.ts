/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/spellchecker/suggestion/SuggestionStatus.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2009 - 2010
 * the Initial Developer. All Rights Reserved.
 */

export interface Suggestion {
	word: string;
	priority: number;
}

export class SuggestionStatus {
	private readonly word: string;
	private readonly maxSuggestions: number;
	private maxCost = 0;
	private currentCost = 0;
	private readonly suggestions: Suggestion[] = [];

	constructor(word: string, maxSuggestions: number) {
		this.word = word;
		this.maxSuggestions = maxSuggestions;
	}

	shouldAbort(): boolean {
		if (this.suggestions.length === this.maxSuggestions) {
			return true;
		}
		if (this.currentCost < this.maxCost) {
			return false;
		}
		if (this.suggestions.length === 0 && this.currentCost < 2 * this.maxCost) {
			return false;
		}
		return true;
	}

	charge(): void {
		this.currentCost++;
	}

	setMaxCost(maxCost: number): void {
		this.maxCost = maxCost;
	}

	addSuggestion(newSuggestion: string, priority: number): void {
		if (this.suggestions.length < this.maxSuggestions) {
			const finalPriority = priority * (this.suggestions.length + 5);
			this.suggestions.push({
				word: newSuggestion,
				priority: finalPriority,
			});
		}
	}

	getSuggestions(): readonly Suggestion[] {
		return this.suggestions;
	}

	sortSuggestions(): void {
		// Stable insertion sort matching upstream C++
		for (let i = 0; i < this.suggestions.length; i++) {
			const current = this.suggestions[i]!;
			let j = i - 1;
			while (j >= 0 && this.suggestions[j]!.priority > current.priority) {
				this.suggestions[j + 1] = this.suggestions[j]!;
				j--;
			}
			this.suggestions[j + 1] = current;
		}
	}

	getSuggestionCount(): number {
		return this.suggestions.length;
	}

	getMaxSuggestionCount(): number {
		return this.maxSuggestions;
	}

	getWord(): string {
		return this.word;
	}

	getWordLength(): number {
		return this.word.length;
	}
}
