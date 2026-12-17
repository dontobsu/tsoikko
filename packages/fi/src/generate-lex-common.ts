/* Copyright 2007 - 2011 Harri Pitkänen (hatapitk@iki.fi)
 *           2007        Hannu Väisänen (Etunimi.Sukunimi@joensuu.fi)
 * Ported to TypeScript from voikko-fi/common/generate_lex_common.py.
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

import {
    ADJ,
    type CompiledClassEntry,
    GRADS,
    matchRe,
    SUBST,
    VERB,
} from "./hfconv.ts";
import { VowelType, type VowelTypeValue } from "./voikkoutils.ts";

export interface GenLexOptions {
    frequency: number;
    extraUsage: readonly string[];
    style: readonly string[];
    sourceid: boolean;
    vanhat: boolean;
    noBaseform: boolean;
    sukija: boolean;
    sukijaYs: boolean;
    fullMorpho: boolean;
}

export const DEFAULT_GENLEX_OPTIONS: GenLexOptions = {
    frequency: 9,
    extraUsage: [],
    style: ["old", "international", "inappropriate"],
    sourceid: false,
    vanhat: false,
    noBaseform: false,
    sukija: false,
    sukijaYs: false,
    fullMorpho: false,
};

export function resolveGenLexOptions(
    partial?: Partial<GenLexOptions>,
): GenLexOptions {
    return {
        ...DEFAULT_GENLEX_OPTIONS,
        ...partial,
    };
}

export function parseVowelTypeAttr(vtype: string | null): VowelTypeValue {
    if (vtype === null) return VowelType.DEFAULT;
    if (vtype === "a") return VowelType.BACK;
    if (vtype === "ä") return VowelType.FRONT;
    return VowelType.BOTH;
}

const GRADTYPES_BY_CLASS = new Map<string, readonly (string | null)[]>();
for (const grad of GRADS) {
    const key = grad[2];
    let list = GRADTYPES_BY_CLASS.get(key) as Array<string | null> | undefined;
    if (list === undefined) {
        list = [];
        GRADTYPES_BY_CLASS.set(key, list);
    }
    list.push(grad[1]);
}
const NULL_GRADTYPES: readonly (string | null)[] = [null];
const EMPTY_GRADTYPES: readonly (string | null)[] = [];

const CLASSMAP_INDEX_CACHE = new WeakMap<
    readonly CompiledClassEntry[],
    Map<string, CompiledClassEntry[]>
>();

function getClassmapIndex(
    jClassmap: readonly CompiledClassEntry[],
): Map<string, CompiledClassEntry[]> {
    let idx = CLASSMAP_INDEX_CACHE.get(jClassmap);
    if (idx === undefined) {
        idx = new Map<string, CompiledClassEntry[]>();
        for (let i = 0; i < jClassmap.length; i++) {
            const entry = jClassmap[i]!;
            let list = idx.get(entry.infclass);
            if (list === undefined) {
                list = [];
                idx.set(entry.infclass, list);
            }
            list.push(entry);
        }
        CLASSMAP_INDEX_CACHE.set(jClassmap, idx);
    }
    return idx;
}

export function getMalagaInflectionClass(
    wordform: string,
    jInfclass: string | null,
    jWordclasses: readonly string[],
    jClassmap: readonly CompiledClassEntry[],
): { alku: string | null; jatko: string | null } {
    if (jInfclass === null) {
        return { alku: wordform, jatko: "loppu" };
    }
    const dashIdx = jInfclass.indexOf("-");
    const infclass = dashIdx === -1 ? jInfclass : jInfclass.slice(0, dashIdx);
    const gradclass = dashIdx === -1 ? null : jInfclass.slice(dashIdx + 1);

    const gradtypes =
        gradclass === null
            ? NULL_GRADTYPES
            : (GRADTYPES_BY_CLASS.get(gradclass) ?? EMPTY_GRADTYPES);

    let wclass: number;
    if (jWordclasses.includes("adjective")) {
        wclass = ADJ;
    } else if (
        jWordclasses.includes("noun") ||
        jWordclasses.includes("pnoun_firstname") ||
        jWordclasses.includes("pnoun_lastname") ||
        jWordclasses.includes("pnoun_place") ||
        jWordclasses.includes("pnoun_misc")
    ) {
        wclass = SUBST;
    } else if (jWordclasses.includes("verb")) {
        wclass = VERB;
    } else {
        return { alku: null, jatko: null };
    }

    const entries = getClassmapIndex(jClassmap).get(infclass);
    if (entries === undefined) {
        return { alku: null, jatko: null };
    }

    for (let ei = 0; ei < entries.length; ei++) {
        const rules = entries[ei]!.rules;
        for (let ri = 0; ri < rules.length; ri++) {
            const rule = rules[ri]!;
            if (rule.wclasses !== null && !rule.wclasses.includes(wclass)) {
                continue;
            }
            if (!gradtypes.includes(rule.gradType)) continue;
            const alku = matchRe(wordform, rule.pattern);
            if (alku !== null) {
                return { alku, jatko: rule.jatko };
            }
        }
    }

    return { alku: null, jatko: null };
}

export function stripWhitespaceAndComments(line: string): string {
    const bang = line.indexOf("!");
    if (bang !== -1) {
        line = line.slice(0, bang);
    }
    return line.trim();
}

export function filterVfstInput(
    lineOrig: string,
    options: GenLexOptions,
): string | null {
    let line = lineOrig;
    if (line.startsWith("?FullMorpho")) {
        if (options.fullMorpho) {
            line = line.slice(11);
        } else {
            return null;
        }
    }
    if (line.startsWith("?Sukija")) {
        if (options.sukija) {
            line = line.slice(7);
        } else {
            return null;
        }
    }
    if (line.startsWith("?Murre")) {
        if (options.style.includes("dialect") || options.sukija) {
            line = line.slice(6);
        } else {
            return null;
        }
    }
    if (line.startsWith("?Vanha")) {
        if (options.vanhat || options.sukija) {
            line = line.slice(6);
        } else {
            return null;
        }
    }
    return stripWhitespaceAndComments(line);
}
