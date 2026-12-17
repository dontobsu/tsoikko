/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from libvoikko (src/spellchecker/suggestion/SuggestionStrategy*.cpp).
 * Original Code: Libvoikko: Library of natural language processing tools.
 * Initial Developer: Harri Pitkänen <hatapitk@iki.fi>.
 * Portions created by the Initial Developer are Copyright (C) 2009 - 2012
 * the Initial Developer. All Rights Reserved.
 */

import type { FinnishVfstAnalyzer } from "../../morphology/finnish-vfst-analyzer.ts";
import {
	type SuggestionGenerator,
	SuggestionGeneratorCaseChange,
	SuggestionGeneratorDeleteTwo,
	SuggestionGeneratorDeletion,
	SuggestionGeneratorInsertSpecial,
	SuggestionGeneratorInsertion,
	SuggestionGeneratorMultiReplacement,
	SuggestionGeneratorReplaceTwo,
	SuggestionGeneratorReplacement,
	SuggestionGeneratorSoftHyphens,
	SuggestionGeneratorSplitWord,
	SuggestionGeneratorSwap,
	SuggestionGeneratorVowelChange,
} from "./generators.ts";
import type { SuggestionStatus } from "./status.ts";

export const SuggestionStrategyType = {
	TYPO: 0,
	OCR: 1,
} as const;

export type SuggestionStrategyTypeValue =
	(typeof SuggestionStrategyType)[keyof typeof SuggestionStrategyType];

export class SuggestionStrategy implements SuggestionGenerator {
	protected readonly maxCost: number;
	protected readonly primaryGenerators: SuggestionGenerator[] = [];
	protected readonly generators: SuggestionGenerator[] = [];

	constructor(maxCost: number) {
		this.maxCost = maxCost;
	}

	generate(s: SuggestionStatus): void {
		s.setMaxCost(this.maxCost);

		for (let i = 0; i < this.primaryGenerators.length && !s.shouldAbort(); i++) {
			this.primaryGenerators[i]!.generate(s);
		}
		if (s.getSuggestionCount() > 0) {
			return;
		}

		for (let i = 0; i < this.generators.length && !s.shouldAbort(); i++) {
			this.generators[i]!.generate(s);
		}
	}
}

const TYPING_REPLACEMENTS_1 =
	".,asiuiotr" +
	"tders\u0161sanm" +
	"uilkklkgoi" +
	"\u00e4\u00f6mnrertvb" +
	"pbpoythjjh" +
	"jkdtdsdf\u00f6\u00e4" +
	"gfghgkfgfd" +
	"bpbnCvcswe".replace("C", "c") +
	"wvxcZ\u017ezxqa".replace("Z", "z") +
	"\u00e5o\u00e5p\u00e5\u00e4\u00e5\u00f6ae" +
	"iktyea";

const TYPING_REPLACEMENTS_2 =
	"1q2q2w3w3e" +
	"4e4r5r5t6t" +
	"6y7y7u8u8i" +
	"9i9o0o0p+p" +
	"ie";

const TYPING_REPLACEMENTS_3 =
	"essdnhujl\u00f6" +
	"kjop\u00e4pmkrd" +
	"vgplyhhuji" +
	"de\u00f6lgtfvbv" +
	"ckwaxszA".replace("A", "a") + "qk" +
	"\u00e5aa\u00e5e\u00e9a\u00e2kc" +
	"scijxz";

const TYPING_REPLACEMENTS_4 =
	"qwqswqwswd" +
	"edefrfrgtf" +
	"tgthygyjuh" +
	"ukilokolp\u00f6" +
	"p\u00e4sesxdrbg" +
	"fefrftfcgy" +
	"gbgvhyhnhb" +
	"hgjujmjnki" +
	"kokmlolp\u00f6p" +
	"\u00f6\u00e5\u00e4\u00e5zsxdcd" +
	"cfcxvfbhnj" +
	"nbmjewp\u00e5aq" +
	"swszdwdcdx" +
	"vcawazsq";

const TYPING_REPLACEMENTS_5 =
	"aooaoutlsr" +
	"aie\u00e4\u00e4euvvu" +
	"oddokqpvvp" +
	"qeeqaddars" +
	"etteryyr" + "tu" +
	"utyiiyuoip" +
	"pio\u00e5hvvhhm" +
	"mh";

export class SuggestionStrategyTyping extends SuggestionStrategy {
	constructor(morAnalyzer: FinnishVfstAnalyzer, maxCost: number = 800) {
		super(maxCost);
		this.primaryGenerators.push(
			new SuggestionGeneratorCaseChange(morAnalyzer),
			new SuggestionGeneratorSoftHyphens(morAnalyzer),
		);
		this.generators.push(
			new SuggestionGeneratorVowelChange(morAnalyzer),
			new SuggestionGeneratorReplacement(TYPING_REPLACEMENTS_1, morAnalyzer),
			new SuggestionGeneratorDeletion(morAnalyzer),
			new SuggestionGeneratorInsertSpecial(morAnalyzer),
			new SuggestionGeneratorSplitWord(morAnalyzer),
			new SuggestionGeneratorReplaceTwo(TYPING_REPLACEMENTS_1, morAnalyzer),
			new SuggestionGeneratorReplacement(TYPING_REPLACEMENTS_2, morAnalyzer),
			new SuggestionGeneratorInsertion("aitesn", morAnalyzer),
			new SuggestionGeneratorSwap(morAnalyzer),
			new SuggestionGeneratorReplacement(TYPING_REPLACEMENTS_3, morAnalyzer),
			new SuggestionGeneratorInsertion("ulko\u00e4mrvpyhjd\u00f6gfbcw:xzq\u00e5'.", morAnalyzer),
			new SuggestionGeneratorReplacement(TYPING_REPLACEMENTS_4, morAnalyzer),
			new SuggestionGeneratorReplaceTwo(TYPING_REPLACEMENTS_2, morAnalyzer),
			new SuggestionGeneratorReplaceTwo(TYPING_REPLACEMENTS_3, morAnalyzer),
			new SuggestionGeneratorReplaceTwo(TYPING_REPLACEMENTS_4, morAnalyzer),
			new SuggestionGeneratorDeleteTwo(morAnalyzer),
			new SuggestionGeneratorReplacement(TYPING_REPLACEMENTS_5, morAnalyzer),
		);
	}
}

const OCR_REPLACEMENTS =
	"0oliiluoo" + "u" +
	"a\u00e4\u00e4ao\u00f6\u00f6os\u0161" +
	"\u0161sz\u017e\u017eze\u00e9\u00e9e" +
	"a\u00e2\u00e2apbbpef" +
	"feqooqnmmn" +
	"uvvuoccobh" +
	"hb_a_b_c_d" +
	"_e_f_g_h_i" +
	"_j_k_l_m_n" +
	"_o_p_q_r_s" +
	"_t_u_v_w_x" +
	"_y_z_\u00e4_\u00f6";

export class SuggestionStrategyOcr extends SuggestionStrategy {
	constructor(morAnalyzer: FinnishVfstAnalyzer, maxCost: number = 2000) {
		super(maxCost);
		this.primaryGenerators.push(new SuggestionGeneratorCaseChange(morAnalyzer));
		this.generators.push(
			new SuggestionGeneratorReplacement(OCR_REPLACEMENTS, morAnalyzer),
			new SuggestionGeneratorMultiReplacement(OCR_REPLACEMENTS, 2, morAnalyzer),
		);
	}
}
