/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * End-to-end LEXC -> VFST compiler pipeline.
 */

import type { CsrFst } from "./csr-fst.ts";
import { buildLexcFst, parseLexc } from "./lexc-parser.ts";
import {
    compactSymbols,
    determinizePairFst,
    minimizePairFst,
    removePureEpsilons,
    trimFst,
} from "./minimize.ts";
import { applyVoikkoRewriteRules } from "./rewrite-rules.ts";
import { writeVfst, type WriteVfstResult } from "./vfst-writer.ts";

export interface CompileLexcOptions {
    /**
     * Swap upper/lower tapes so lower (surface) is symIn and upper (analysis) is symOut.
     * Set `true` for morphological transducers (`mor.vfst`), `false` for autocorrect (`autocorr.vfst`).
     * Default: `true`.
     */
    invert?: boolean;
    /**
     * Apply Voikko phonological rewrite rules (`[[IE]]`, `[[L]]`, `[[HV]]`) to both tapes.
     * Default: `true`.
     */
    applyRewriteRules?: boolean;
    /**
     * Strip flag diacritics from `symOut` (which `UnweightedTransducer` ignores).
     * Default: `false`.
     */
    stripOutputFlags?: boolean;
    /**
     * Verify that no unresolved `[[...]]` rewrite triggers remain in the compiled FST.
     * Default: `true` when `applyRewriteRules` is enabled.
     */
    assertNoUnresolvedTriggers?: boolean;
    /**
     * Output byte order for binary `.vfst`. Default: `true` (little-endian).
     */
    littleEndian?: boolean;
}

export interface CompileLexcResult extends WriteVfstResult {
    readonly fst: CsrFst;
}

export function compileLexcToFst(
    lexcSource: string,
    options: CompileLexcOptions = {},
): CsrFst {
    const invert = options.invert ?? true;
    const rewrite = options.applyRewriteRules ?? true;
    const stripOutputFlags = options.stripOutputFlags ?? false;
    const assertTriggers = options.assertNoUnresolvedTriggers ?? rewrite;

    const grammar = parseLexc(lexcSource);
    let fst = buildLexcFst(grammar, { invert, stripOutputFlags });

    if (rewrite) {
        // Apply rules to lower (now symIn when inverted) and upper (now symOut when inverted)
        fst = applyVoikkoRewriteRules(fst, "in");
        fst = applyVoikkoRewriteRules(fst, "out");
    }

    fst = removePureEpsilons(fst);
    fst = trimFst(fst);
    fst = determinizePairFst(fst);
    fst = minimizePairFst(fst);
    fst = compactSymbols(fst);

    if (assertTriggers) {
        for (const sym of fst.symbols) {
            if (sym.includes("]]")) {
                throw new Error(`Unresolved rewrite trigger symbol remained in FST: ${sym}`);
            }
        }
    }

    return fst;
}

export function compileLexcToVfst(
    lexcSource: string,
    options: CompileLexcOptions = {},
): CompileLexcResult {
    const fst = compileLexcToFst(lexcSource, options);
    const vfst = writeVfst(fst, { littleEndian: options.littleEndian });
    return { ...vfst, fst };
}
