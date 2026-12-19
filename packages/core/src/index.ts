/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export {
	UnweightedTransducer,
	type UnweightedTransducerData,
} from "./fst/unweighted-transducer.ts";
export {
	getGrammarErrorDescription,
	type GrammarError,
	type GrammarErrorCode,
} from "./grammar/error.ts";
export { type GrammarCheckOptions } from "./grammar/grammar-checker.ts";
export { type Analysis, type AnalysisKey } from "./morphology/analysis.ts";
export { type Sentence, type SentenceType } from "./sentence/sentence.ts";
export { type SuggestionStrategy } from "./spellchecker/suggestion/strategies.ts";
export {
	DEFAULT_OPAQUE_CODE_POINT,
	type Token,
	type TokenType,
} from "./tokenizer/tokenizer.ts";
export {
	BoundedCache,
	type CacheStore,
	type VoikkoCaches,
} from "./utils/cache.ts";
export {
	Voikko,
	type VoikkoDictionaryInput,
	type VoikkoOptions,
} from "./voikko.ts";
