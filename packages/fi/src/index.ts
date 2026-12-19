/* Copyright 2007 - 2015 Harri Pitkänen (hatapitk@iki.fi)
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program; if not, write to the Free Software
 * Foundation, Inc., 51 Franklin St, Fifth Floor, Boston, MA  02110-1301  USA
 */

export {
    generateAutocorrectLexc,
    generateAutocorrectLexcFromEntries,
} from "./autocorrect.ts";
export {
    type CompiledDictionary,
    type CompileDictionaryOptions,
    compileFinnishDictionary,
    DEFAULT_DATA_DIR,
    generateAllLexc,
    generateIndexTxt,
    loadAutocorrectEntries,
    loadStockVocabularyXml,
    loadWords,
    normalizeWordForm,
    type WordMatchRule,
} from "./compiler.ts";
export {
    formatVocabularyLexc,
    type GenerateLexResult,
    type GenerateVocabularyOptions,
    generateVocabularyEntries,
    getDefaultClassmap,
    getVfstWordClass,
    pyTitle,
    VOCABULARY_SUFFIXES,
    type VocabularySuffix,
    type WordlistWarning,
    type WordlistWarningCode,
} from "./generate-lex.ts";
export {
    DEFAULT_GENLEX_OPTIONS,
    filterVfstInput,
    type GenLexOptions,
    getMalagaInflectionClass,
    parseVowelTypeAttr,
    resolveGenLexOptions,
    stripWhitespaceAndComments,
} from "./generate-lex-common.ts";
export { generateTaivutuskaavatLexc } from "./generate-taivutuskaavat.ts";
export {
    ADJ,
    type CompiledClassEntry,
    type CompiledClassRule,
    compileClassmapREs,
    GRADS,
    matchRe,
    MODERN_CLASSMAP,
    type RawClassEntry,
    type RawClassRule,
    SUBST,
    VERB,
} from "./hfconv.ts";
export {
    type DefaultInflectionTables,
    type InflectedWord,
    type InflectionRule,
    type InflectionSuggestion,
    type InflectionType,
    type InflectionWordClass,
    inflectWord,
    inflectWordWithType,
    kotusGradClass,
    loadDefaultInflectionTypes,
    MAX_AFFIX_PRIORITY,
    parseInflectionTypes,
    removeSuffix,
    suggestInflections,
    type SuggestInflectionsOptions,
} from "./inflections.ts";
export {
    SERVE_PROTOCOL_VERSION,
    type ServeBuildRequest,
    type ServeBuildResponse,
    type ServeErrorResponse,
    type ServeInflectRequest,
    type ServeInflectResponse,
    type ServePingRequest,
    type ServePingResponse,
    type ServeRequest,
    type ServeRequestId,
    type ServeResponse,
    type ServeVowelType,
    TSOIKKO_FI_VERSION,
} from "./serve-protocol.ts";
export {
    capitalCharRegexp,
    type FlagAttribute,
    getWordformInflVowelType,
    GradationType,
    type GradationTypeValue,
    isConsonant,
    parseFlagAttributes,
    removeComments,
    simpleVowelType,
    VowelType,
    type VowelTypeValue,
    WordClass,
    type WordClassValue,
} from "./voikkoutils.ts";
export {
    type AutocorrectEntry,
    parseAutocorrectXml,
    parseWordlistXml,
    type WordEntry,
} from "./xml-wordlist.ts";
