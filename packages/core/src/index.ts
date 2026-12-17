/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export {
    CharType,
    type CharTypeValue,
    getCharType,
    isFinnishQuotationMark,
    voikkoCsetReformat,
    voikkoNormalise,
} from "./character/charset.ts";
export {
    equalsIgnoreCase,
    isDigitCode,
    isLowerCode,
    isUpperCode,
    isWhitespaceCode,
    lowerChar,
    lowerCode,
    upperChar,
    upperCode,
} from "./character/simple-char.ts";
export { Configuration } from "./fst/configuration.ts";
export {
    UnweightedTransducer,
    type UnweightedTransducerData,
} from "./fst/unweighted-transducer.ts";
export {
    getGrammarErrorShortDescription,
    type GrammarError,
    GrammarErrorCode,
    type GrammarErrorCodeValue,
    type RawGrammarError,
} from "./grammar/error.ts";
export {
    FinnishGrammarChecker,
    type GrammarCheckerCaches,
    type GrammarCheckOptions,
} from "./grammar/grammar-checker.ts";
export {
    FollowingVerbType,
    type FollowingVerbTypeValue,
    type GrammarParagraph,
    type GrammarSentence,
    type GrammarToken,
} from "./grammar/types.ts";
export { VfstAutocorrectCheck } from "./grammar/vfst-autocorrect-check.ts";
export { FinnishHyphenator } from "./hyphenator/finnish-hyphenator.ts";
export { type Analysis, type AnalysisKey } from "./morphology/analysis.ts";
export { FinnishVfstAnalyzer } from "./morphology/finnish-vfst-analyzer.ts";
export {
    nextSentence,
    SENTENCE_TYPE_NAMES,
    type Sentence,
    type SentenceOptions,
    SentenceType,
    type SentenceTypeValue,
    splitSentences,
} from "./sentence/sentence.ts";
export { AnalyzerToSpellerAdapter } from "./spellchecker/analyzer-speller.ts";
export { FinnishSpellerTweaksWrapper } from "./spellchecker/finnish-speller-tweaks.ts";
export { voikkoSpell } from "./spellchecker/spell.ts";
export { SpellerCache } from "./spellchecker/speller-cache.ts";
export {
    SuggestionStrategyOcr,
    SuggestionStrategyType,
    type SuggestionStrategyTypeValue,
    SuggestionStrategyTyping,
} from "./spellchecker/suggestion/strategies.ts";
export { voikkoSuggest } from "./spellchecker/suggestion/suggest.ts";
export {
    type Speller,
    SpellResult,
    type SpellResultValue,
    type VoikkoRuntimeOptions,
} from "./spellchecker/types.ts";
export {
    DEFAULT_OPAQUE_CODE_POINT,
    nextToken,
    TOKEN_TYPE_NAMES,
    type Token,
    tokenize,
    type TokenizerOptions,
    TokenType,
    type TokenTypeValue,
} from "./tokenizer/tokenizer.ts";
export {
    BoundedCache,
    type CacheStore,
    type VoikkoCaches,
} from "./utils/cache.ts";
export {
    CaseType,
    type CaseTypeValue,
    isChapterNumber,
    isInteger,
    isIntegerChar,
    isPossibleListItem,
    isRomanNumeral,
    isVoikkoConsonant,
    isVoikkoVowel,
    LIBVOIKKO_MAX_WORD_CHARS,
    VOIKKO_CONSONANTS,
    VOIKKO_VOWELS,
    voikkoCasetype,
    voikkoIsNonword,
    voikkoSetCase,
} from "./utils/case.ts";
export { Voikko, type VoikkoInitOptions, type VoikkoOptions } from "./voikko.ts";
