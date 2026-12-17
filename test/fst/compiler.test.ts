/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    compileLexcToVfst,
    Configuration,
    UnweightedTransducer,
} from "../../packages/core/src/fst/index.ts";

function analyzeAll(transducer: UnweightedTransducer, input: string): string[] {
    const config = new Configuration(
        transducer.getFlagDiacriticFeatureCount(),
        2000,
    );
    const out: string[] = [];
    if (transducer.prepare(config, input)) {
        for (;;) {
            const next = transducer.next(config, 2000);
            if (next === null) break;
            out.push(next);
        }
    }
    return out;
}

describe("LEXC-to-VFST compiler", () => {
    it("compiles basic lexicon with flag diacritics, escapes, and inversion", () => {
        const lexc = `
Multichar_Symbols
[Ln] [Sn] [Ny] [Nm]
@P.EI_YKS.ON@ @D.EI_YKS@ @C.EI_YKS@

LEXICON Root
[Ln]talo@P.EI_YKS.ON@:talo@P.EI_YKS.ON@ Suffix ;
[Ln]kissa:kissa Suffix ;
[Ln]nolla%0:nolla%0 # ;

Lexicon Suffix
@D.EI_YKS@[Sn][Ny]:@D.EI_YKS@ # ; ! trailing comment
@C.EI_YKS@[Sn][Nm]t:@C.EI_YKS@t # ;,
`;
        const { bytes, symbolCount, finalStateCount } = compileLexcToVfst(lexc, {
            invert: true,
            applyRewriteRules: true,
        });
        assert.ok(symbolCount > 0);
        assert.equal(finalStateCount, 1);

        const transducer = new UnweightedTransducer(bytes);
        assert.deepEqual(analyzeAll(transducer, "talo"), []);
        assert.deepEqual(analyzeAll(transducer, "talot"), ["[Ln]talo[Sn][Nm]t"]);
        assert.deepEqual(analyzeAll(transducer, "kissa"), ["[Ln]kissa[Sn][Ny]"]);
        assert.deepEqual(analyzeAll(transducer, "kissat"), ["[Ln]kissa[Sn][Nm]t"]);
        assert.deepEqual(analyzeAll(transducer, "nolla0"), ["[Ln]nolla0"]);
    });

    it("composes [[IE]], [[L]], [[HV]], and chained [[IE]][[L]] with flag-is-epsilon ON", () => {
        const lexc = `
Multichar_Symbols
[Ln] [Sill] [O3]
[[IE]] [[L]] [[HV]]
@P.YS_EI_JATKOA.ON@

LEXICON Root
[Ln]talo@P.YS_EI_JATKOA.ON@:talo@P.YS_EI_JATKOA.ON@ Ill ;
[Ln]kivi:kivi OlI ;
[Ln]bogotá:bogotá HV ;
[Ln]rosé:rosé HV ;

LEXICON Ill
[[L]][Sill]n:[[L]]n # ;

LEXICON OlI
[[IE]][[L]][O3]n:[[IE]][[L]]n # ;

LEXICON HV
[[HV]][Sill]n:[[HV]]n # ;
`;
        const { bytes, fst } = compileLexcToVfst(lexc, {
            invert: true,
            applyRewriteRules: true,
        });
        assert.equal(
            fst.symbols.some((s) => s.includes("]]")),
            false,
        );

        const transducer = new UnweightedTransducer(bytes);
        assert.deepEqual(analyzeAll(transducer, "taloon"), ["[Ln]taloo[Sill]n"]);
        assert.deepEqual(analyzeAll(transducer, "kiveen"), ["[Ln]kivee[O3]n"]);
        assert.deepEqual(analyzeAll(transducer, "bogotáhan"), [
            "[Ln]bogotáha[Sill]n",
        ]);
        assert.deepEqual(analyzeAll(transducer, "roséhen"), [
            "[Ln]roséhe[Sill]n",
        ]);
    });

    it("round-trips non-inverted autocorrect transducer and big-endian format", () => {
        const lexc = `
Multichar_Symbols
@_SPACE_@

LEXICON Root
aiemin:aiemmin # ;
aika@_SPACE_@lailla:aikalailla # ;
`;
        for (const littleEndian of [true, false]) {
            const { bytes } = compileLexcToVfst(lexc, {
                invert: false,
                applyRewriteRules: false,
                littleEndian,
            });
            const transducer = new UnweightedTransducer(bytes);
            assert.deepEqual(analyzeAll(transducer, "aiemin"), ["aiemmin"]);
            assert.deepEqual(analyzeAll(transducer, "aika lailla"), ["aikalailla"]);
        }
    });
});
