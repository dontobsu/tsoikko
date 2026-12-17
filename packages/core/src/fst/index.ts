/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export {
    compileLexcToFst,
    type CompileLexcOptions,
    type CompileLexcResult,
    compileLexcToVfst,
} from "./compiler.ts";
export { Configuration } from "./configuration.ts";
export { type CsrFst, FstBuilder } from "./csr-fst.ts";
export {
    buildLexcFst,
    type BuildLexcFstOptions,
    type LexcEntry,
    type LexcGrammar,
    parseLexc,
} from "./lexc-parser.ts";
export {
    compactSymbols,
    determinizePairFst,
    minimizePairFst,
    removePureEpsilons,
    trimFst,
} from "./minimize.ts";
export { applyVoikkoRewriteRules } from "./rewrite-rules.ts";
export {
    FINAL_SYMBOL,
    FLAG_VALUE_ANY,
    FLAG_VALUE_NEUTRAL,
    FlagOperation,
    type FlagOperationValue,
    MAX_LOOP_COUNT,
    type OpFeatureValue,
    VFST_COOKIE1,
    VFST_COOKIE2,
} from "./types.ts";
export {
    UnweightedTransducer,
    type UnweightedTransducerData,
} from "./unweighted-transducer.ts";
export {
    toUnweightedTransducer,
    writeVfst,
    type WriteVfstOptions,
    type WriteVfstResult,
} from "./vfst-writer.ts";
