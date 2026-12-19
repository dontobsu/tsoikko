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

export type SuggestionStrategy = "typo" | "ocr";

export class BaseSuggestionStrategy implements SuggestionGenerator {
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

export class SuggestionStrategyTyping extends BaseSuggestionStrategy {
	private readonly caseChange: SuggestionGeneratorCaseChange;
	private readonly softHyphens: SuggestionGeneratorSoftHyphens;
	private readonly vowelChange: SuggestionGeneratorVowelChange;
	private readonly rep1: SuggestionGeneratorReplacement;
	private readonly deletion: SuggestionGeneratorDeletion;
	private readonly insertSpecial: SuggestionGeneratorInsertSpecial;
	private readonly splitWord: SuggestionGeneratorSplitWord;
	private readonly repTwo1: SuggestionGeneratorReplaceTwo;
	private readonly rep2: SuggestionGeneratorReplacement;
	private readonly ins1: SuggestionGeneratorInsertion;
	private readonly swap: SuggestionGeneratorSwap;
	private readonly rep3: SuggestionGeneratorReplacement;
	private readonly ins2: SuggestionGeneratorInsertion;
	private readonly rep4: SuggestionGeneratorReplacement;
	private readonly repTwo2: SuggestionGeneratorReplaceTwo;
	private readonly repTwo3: SuggestionGeneratorReplaceTwo;
	private readonly repTwo4: SuggestionGeneratorReplaceTwo;
	private readonly deleteTwo: SuggestionGeneratorDeleteTwo;
	private readonly rep5: SuggestionGeneratorReplacement;

	constructor(morAnalyzer: FinnishVfstAnalyzer, maxCost: number = 800) {
		super(maxCost);
		this.caseChange = new SuggestionGeneratorCaseChange(morAnalyzer);
		this.softHyphens = new SuggestionGeneratorSoftHyphens(morAnalyzer);
		this.vowelChange = new SuggestionGeneratorVowelChange(morAnalyzer);
		this.rep1 = new SuggestionGeneratorReplacement(TYPING_REPLACEMENTS_1, morAnalyzer);
		this.deletion = new SuggestionGeneratorDeletion(morAnalyzer);
		this.insertSpecial = new SuggestionGeneratorInsertSpecial(morAnalyzer);
		this.splitWord = new SuggestionGeneratorSplitWord(morAnalyzer);
		this.repTwo1 = new SuggestionGeneratorReplaceTwo(TYPING_REPLACEMENTS_1, morAnalyzer);
		this.rep2 = new SuggestionGeneratorReplacement(TYPING_REPLACEMENTS_2, morAnalyzer);
		this.ins1 = new SuggestionGeneratorInsertion("aitesn", morAnalyzer);
		this.swap = new SuggestionGeneratorSwap(morAnalyzer);
		this.rep3 = new SuggestionGeneratorReplacement(TYPING_REPLACEMENTS_3, morAnalyzer);
		this.ins2 = new SuggestionGeneratorInsertion(
			"ulko\u00e4mrvpyhjd\u00f6gfbcw:xzq\u00e5'.",
			morAnalyzer,
		);
		this.rep4 = new SuggestionGeneratorReplacement(TYPING_REPLACEMENTS_4, morAnalyzer);
		this.repTwo2 = new SuggestionGeneratorReplaceTwo(TYPING_REPLACEMENTS_2, morAnalyzer);
		this.repTwo3 = new SuggestionGeneratorReplaceTwo(TYPING_REPLACEMENTS_3, morAnalyzer);
		this.repTwo4 = new SuggestionGeneratorReplaceTwo(TYPING_REPLACEMENTS_4, morAnalyzer);
		this.deleteTwo = new SuggestionGeneratorDeleteTwo(morAnalyzer);
		this.rep5 = new SuggestionGeneratorReplacement(TYPING_REPLACEMENTS_5, morAnalyzer);
	}

	override generate(s: SuggestionStatus): void {
		s.setMaxCost(this.maxCost);

		if (!s.shouldAbort()) this.caseChange.generate(s);
		if (!s.shouldAbort()) this.softHyphens.generate(s);
		if (s.getSuggestionCount() > 0) {
			return;
		}

		if (!s.shouldAbort()) this.vowelChange.generate(s);
		if (!s.shouldAbort()) this.rep1.generate(s);
		if (!s.shouldAbort()) this.deletion.generate(s);
		if (!s.shouldAbort()) this.insertSpecial.generate(s);
		if (!s.shouldAbort()) this.splitWord.generate(s);
		if (!s.shouldAbort()) this.repTwo1.generate(s);
		if (!s.shouldAbort()) this.rep2.generate(s);
		if (!s.shouldAbort()) this.ins1.generate(s);
		if (!s.shouldAbort()) this.swap.generate(s);
		if (!s.shouldAbort()) this.rep3.generate(s);
		if (!s.shouldAbort()) this.ins2.generate(s);
		if (!s.shouldAbort()) this.rep4.generate(s);
		if (!s.shouldAbort()) this.repTwo2.generate(s);
		if (!s.shouldAbort()) this.repTwo3.generate(s);
		if (!s.shouldAbort()) this.repTwo4.generate(s);
		if (!s.shouldAbort()) this.deleteTwo.generate(s);
		if (!s.shouldAbort()) this.rep5.generate(s);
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

export class SuggestionStrategyOcr extends BaseSuggestionStrategy {
	private readonly caseChange: SuggestionGeneratorCaseChange;
	private readonly rep: SuggestionGeneratorReplacement;
	private readonly multiRep: SuggestionGeneratorMultiReplacement;

	constructor(morAnalyzer: FinnishVfstAnalyzer, maxCost: number = 2000) {
		super(maxCost);
		this.caseChange = new SuggestionGeneratorCaseChange(morAnalyzer);
		this.rep = new SuggestionGeneratorReplacement(OCR_REPLACEMENTS, morAnalyzer);
		this.multiRep = new SuggestionGeneratorMultiReplacement(
			OCR_REPLACEMENTS,
			2,
			morAnalyzer,
		);
	}

	override generate(s: SuggestionStatus): void {
		s.setMaxCost(this.maxCost);

		if (!s.shouldAbort()) this.caseChange.generate(s);
		if (s.getSuggestionCount() > 0) {
			return;
		}

		if (!s.shouldAbort()) this.rep.generate(s);
		if (!s.shouldAbort()) this.multiRep.generate(s);
	}
}
