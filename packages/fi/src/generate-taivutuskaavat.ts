/* Copyright 2012 - 2015 Harri Pitkänen (hatapitk@iki.fi)
 * Ported to TypeScript from voikko-fi/vvfst/generate_taivutuskaavat.py.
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
    filterVfstInput,
    type GenLexOptions,
    resolveGenLexOptions,
} from "./generate-lex-common.ts";

const NOUN_EXTRA_LEXICONS = new Set([
    "Vieras",
    "Vieras_s",
    "Vieras_w",
    "YhteisetMonikonPaikallissijat",
    "YhteisetYksikönPaikallissijat",
    "LiOlN",
    "YhteisetMonikonSijat2",
    "LiOlI",
    "YksikönGenetiivinJatko",
    "LiOlV",
    "LiOlAA",
    "MonikonGenetiiviEnJatko",
    "NormaaliYsJatko",
    "Nainen",
    "NainenYhteiset",
    "NainenYsJatko",
    "Autio",
    "NormaaliYsJatkoOl",
    "Luku",
    "Valo_w",
    "Valo_s",
    "Valo_sl",
    "Koira",
    "Koira_w",
    "Koira_s",
    "MonikonGenetiiviInJatko",
    "Koira_w_monikko",
    "Koira_w_yksikkö",
    "Puu",
    "Maa_l",
    "Maa_s",
    "OlVLoppu",
    "MonikonNominatiivinJatko",
    "YksikönGenetiivinJatkoEiYs",
]);

const SUKIJA_ASEMOSANA_LEXICONS = new Set([
    "Kala_s",
    "Kala_w",
    "Kala_w_ei_yliaste",
    "Pata",
]);

const MULTI: Readonly<Record<string, readonly string[]>> = {
    SnNy: ["kymmenen", "sata", "tuhat", "miljoona", "miljardi", "biljoona", "triljoona", "kvadriljoona", "kvintiljoona", "sekstiljoona", "septiljoona", "sentiljoona"],
    SgNy: ["kymmenen", "sadan", "tuhannen", "miljoonan", "miljardin", "biljoonan", "triljoonan", "kvadriljoonan", "kvintiljoonan", "sekstiljoonan", "septiljoonan", "sentiljoonan"],
    SpNy: ["kymmentä", "sataa", "tuhatta", "miljoonaa", "miljardia", "biljoonaa", "triljoonaa", "kvadriljoonaa", "kvintiljoonaa", "sekstiljoonaa", "septiljoonaa", "sentiljoonaa"],
    StrNy: ["kymmeneksi", "sadaksi", "tuhanneksi", "miljoonaksi", "miljardiksi", "biljoonaksi", "triljoonaksi", "kvadriljoonaksi", "kvintiljoonaksi", "sekstiljoonaksi", "septiljoonaksi", "sentiljoonaksi"],
    SesNy: ["kymmenenä", "satana", "tuhantena", "miljoonana", "miljardina", "biljoonana", "triljoonana", "kvadriljoonana", "kvintiljoonana", "sekstiljoonana", "septiljoonana", "sentiljoonana"],
    SineNy: ["kymmenessä", "sadassa", "tuhannessa", "miljoonassa", "miljardissa", "biljoonassa", "triljoonassa", "kvadriljoonassa", "kvintiljoonassa", "sekstiljoonassa", "septiljoonassa", "sentiljoonassa"],
    SelaNy: ["kymmenestä", "sadasta", "tuhannesta", "miljoonasta", "miljardista", "biljoonasta", "triljoonasta", "kvadriljoonasta", "kvintiljoonasta", "sekstiljoonasta", "septiljoonasta", "sentiljoonasta"],
    SillNy: ["kymmeneen", "sataan", "tuhanteen", "miljoonaan", "miljardiin", "biljoonaan", "triljoonaan", "kvadriljoonaan", "kvintiljoonaan", "sekstiljoonaan", "septiljoonaan", "sentiljoonaan"],
    SadeNy: ["kymmenellä", "sadalla", "tuhannella", "miljoonalla", "miljardilla", "biljoonalla", "triljoonalla", "kvadriljoonalla", "kvintiljoonalla", "sekstiljoonalla", "septiljoonalla", "sentiljoonalla"],
    SablNy: ["kymmeneltä", "sadalta", "tuhannelta", "miljoonalta", "miljardilta", "biljoonalta", "triljoonalta", "kvadriljoonalta", "kvintiljoonalta", "sekstiljoonalta", "septiljoonalta", "sentiljoonalta"],
    SallNy: ["kymmenelle", "sadalle", "tuhannelle", "miljoonalle", "miljardille", "biljoonalle", "triljoonalle", "kvadriljoonalle", "kvintiljoonalle", "sekstiljoonalle", "septiljoonalle", "sentiljoonalle"],
    SabNy: ["kymmenettä", "sadatta", "tuhannetta", "miljoonatta", "miljarditta", "biljoonatta", "triljoonatta", "kvadriljoonatta", "kvintiljoonatta", "sekstiljoonatta", "septiljoonatta", "sentiljoonatta"],
    SgNm: ["kymmenien", "satojen", "tuhansien", "miljoonien", "miljardien", "biljoonien", "triljoonien", "kvadriljoonien", "kvintiljoonien", "sekstiljoonien", "septiljoonien", "sentiljoonien"],
    SpNm: ["kymmeniä", "satoja", "tuhansia", "miljoonia", "miljardeja", "biljoonia", "triljoonia", "kvadriljoonia", "kvintiljoonia", "sekstiljoonia", "septiljoonia", "sentiljoonia"],
    StrNm: ["kymmeniksi", "sadoiksi", "tuhansiksi", "miljooniksi", "miljardeiksi", "biljooniksi", "triljooniksi", "kvadriljooniksi", "kvintiljooniksi", "sekstiljooniksi", "septiljooniksi", "sentiljooniksi"],
    SesNm: ["kymmeninä", "satoina", "tuhansina", "miljoonina", "miljardeina", "biljoonina", "triljoonina", "kvadriljoonina", "kvintiljoonina", "sekstiljoonina", "septiljoonina", "sentiljoonina"],
    SineNm: ["kymmenissä", "sadoissa", "tuhansissa", "miljoonissa", "miljardeissa", "biljoonissa", "triljoonissa", "kvadriljoonissa", "kvintiljoonissa", "sekstiljoonissa", "septiljoonissa", "sentiljoonissa"],
    SelaNm: ["kymmenistä", "sadoista", "tuhansista", "miljoonista", "miljardeista", "biljoonista", "triljoonista", "kvadriljoonista", "kvintiljoonista", "sekstiljoonista", "septiljoonista", "sentiljoonista"],
    SillNm: ["kymmeniin", "satoihin", "tuhansiin", "miljooniin", "miljardeihin", "biljooniin", "triljooniin", "kvadriljooniin", "kvintiljooniin", "sekstiljooniin", "septiljooniin", "sentiljooniin"],
    SadeNm: ["kymmenillä", "sadoilla", "tuhansilla", "miljoonilla", "miljardeilla", "biljoonilla", "triljoonilla", "kvadriljoonilla", "kvintiljoonilla", "sekstiljoonilla", "septiljoonilla", "sentiljoonilla"],
    SablNm: ["kymmeniltä", "sadoilta", "tuhansilta", "miljoonilta", "miljardeilta", "biljoonilta", "triljoonilta", "kvadriljoonilta", "kvintiljoonilta", "sekstiljoonilta", "septiljoonilta", "sentiljoonilta"],
    SallNm: ["kymmenille", "sadoille", "tuhansille", "miljoonille", "miljardeille", "biljoonille", "triljoonille", "kvadriljoonille", "kvintiljoonille", "sekstiljoonille", "septiljoonille", "sentiljoonille"],
    SabNm: ["kymmenittä", "sadoitta", "tuhansitta", "miljoonitta", "miljardeitta", "biljoonitta", "triljoonitta", "kvadriljoonitta", "kvintiljoonitta", "sekstiljoonitta", "septiljoonitta", "sentiljoonitta"],
    SinNm: ["kymmenin", "sadoin", "tuhansin", "miljoonin", "miljardein", "biljoonin", "triljoonin", "kvadriljoonin", "kvintiljoonin", "sekstiljoonin", "septiljoonin", "sentiljoonin"],
    SkoNm: ["kymmenine", "satoine", "tuhansine", "miljoonine", "miljardeine", "biljoonine", "triljoonine", "kvadriljoonine", "kvintiljoonine", "sekstiljoonine", "septiljoonine", "sentiljoonine"],
    SstiNy: ["kymmenesti", "sadasti", "tuhannesti", "miljoonasti", "miljardisti", "biljoonasti", "triljoonasti", "kvadriljoonasti", "kvintiljoonasti", "sekstiljoonasti", "septiljoonasti", "sentiljoonasti"],
};

const MULTI_VOWELS = ["_ä", "_a", "_a", "_a", "_a", "_a", "_a", "_a", "_a", "_a", "_a", "_a"];

const MULTI_ORDINAL_BASES = ["kymmenes", "sadas", "tuhannes", "miljoonas", "miljardis"];

const MULTI_ORDINALS: Readonly<Record<string, readonly string[]>> = {
    SgNy: ["kymmenennen", "sadannen", "tuhannennen", "miljoonannen", "miljardinnen"],
    SpNy: ["kymmenettä", "sadannetta", "tuhannetta", "miljoonannetta", "miljardinnetta"],
    StrNy: ["kymmenenneksi", "sadanneksi", "tuhannenneksi", "miljoonanneksi", "miljardinneksi"],
    SesNy: ["kymmenentenä", "sadantena", "tuhannentena", "miljoonantena", "miljardintena"],
    SineNy: ["kymmenennessä", "sadannessa", "tuhannennessa", "miljoonannessa", "miljardinnessa"],
    SelaNy: ["kymmenennestä", "sadannesta", "tuhannennesta", "miljoonannesta", "miljardinnesta"],
    SillNy: ["kymmenenteen", "sadanteen", "tuhannenteen", "miljoonanteen", "miljardinteen"],
    SadeNy: ["kymmenennellä", "sadannella", "tuhannennella", "miljoonannella", "miljardinnella"],
    SablNy: ["kymmenenneltä", "sadannelta", "tuhannennelta", "miljoonannelta", "miljardinnelta"],
    SallNy: ["kymmenennelle", "sadannelle", "tuhannennelle", "miljoonannelle", "miljardinnelle"],
    SabNy: ["kymmenennettä", "sadannetta", "tuhannennetta", "miljoonannetta", "miljardinnetta"],
    SgNm: ["kymmenensien", "sadansien", "tuhannensien", "miljoonansien", "miljardinsien"],
    SpNm: ["kymmenensiä", "sadansia", "tuhannensia", "miljoonansia", "miljardinsia"],
    StrNm: ["kymmenensiksi", "sadansiksi", "tuhannensiksi", "miljoonansiksi", "miljardinsiksi"],
    SesNm: ["kymmenensinä", "sadansina", "tuhannensina", "miljoonansina", "miljardinsina"],
    SineNm: ["kymmenensissä", "sadansissa", "tuhannensissa", "miljoonansissa", "miljardinsissa"],
    SelaNm: ["kymmenensistä", "sadansista", "tuhannensista", "miljoonansista", "miljardinsista"],
    SillNm: ["kymmenensiin", "sadansiin", "tuhannensiin", "miljoonansiin", "miljardinsiin"],
    SadeNm: ["kymmenensillä", "sadansilla", "tuhannensilla", "miljoonansilla", "miljardinsilla"],
    SablNm: ["kymmenensiltä", "sadansilta", "tuhannensilta", "miljoonansilta", "miljardinsilta"],
    SallNm: ["kymmenensille", "sadansille", "tuhannensille", "miljoonansille", "miljardinsille"],
    SabNm: ["kymmenensittä", "sadansitta", "tuhannensitta", "miljoonansitta", "miljardinsitta"],
    SinNm: ["kymmenensin", "sadansin", "tuhannensin", "miljoonansin", "miljardinsin"],
    SkoNm: ["kymmenensine", "sadansine", "tuhannensine", "miljoonansine", "miljardinsine"],
};

function addDiacritics(line: string): string {
    if (
        line.includes("[Nm]") ||
        (line.includes("[Sn][Ny]") && line.includes("Omistusliite"))
    ) {
        const middle = line.indexOf(":");
        return (
            "@C.EI_YKS@" +
            line.slice(0, middle + 1) +
            "@C.EI_YKS@" +
            line.slice(middle + 1)
        );
    }
    return line;
}

function replacementsFront(line: string): string {
    return addDiacritics(
        line.replaceAll("<A>", "ä").replaceAll("<O>", "ö").replaceAll("<U>", "y"),
    );
}

function replacementsBack(line: string): string {
    return addDiacritics(
        line.replaceAll("<A>", "a").replaceAll("<O>", "o").replaceAll("<U>", "u"),
    );
}

function filterLines(lines: readonly string[], lexiconPrefix: string): string[] {
    const out: string[] = [];
    for (const line of lines) {
        if (line.startsWith("?Laatusana")) {
            if (lexiconPrefix === "Laatusana" || lexiconPrefix === "NimiLaatusana") {
                out.push(line.slice(10).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?NimiLaatusana")) {
            if (lexiconPrefix === "NimiLaatusana") {
                out.push(line.slice(14).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?NimisanaOnly")) {
            if (lexiconPrefix === "Nimisana") {
                out.push(line.slice(13).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?Nimisana")) {
            if (lexiconPrefix === "Nimisana" || lexiconPrefix === "NimiLaatusana") {
                out.push(line.slice(9).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?NotLaatusana")) {
            if (lexiconPrefix !== "Laatusana" && lexiconPrefix !== "Asemosana") {
                out.push(line.slice(13).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?Paikannimi")) {
            if (lexiconPrefix === "Paikannimi") {
                out.push(line.slice(11).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?Sukunimi")) {
            if (lexiconPrefix === "Sukunimi") {
                out.push(line.slice(9).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?Etunimi")) {
            if (lexiconPrefix === "Etunimi") {
                out.push(line.slice(8).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?Nimi")) {
            if (lexiconPrefix === "Nimi") {
                out.push(line.slice(5).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?Erisnimi")) {
            if (
                lexiconPrefix === "Sukunimi" ||
                lexiconPrefix === "Etunimi" ||
                lexiconPrefix === "Paikannimi" ||
                lexiconPrefix === "Nimi"
            ) {
                out.push(line.slice(9).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?Yleisnimi")) {
            if (
                lexiconPrefix === "Nimisana" ||
                lexiconPrefix === "Laatusana" ||
                lexiconPrefix === "NimiLaatusana"
            ) {
                out.push(line.slice(10).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?ErisYleisOnly")) {
            if (
                lexiconPrefix === "Nimisana" ||
                lexiconPrefix === "Sukunimi" ||
                lexiconPrefix === "Etunimi" ||
                lexiconPrefix === "Paikannimi" ||
                lexiconPrefix === "Nimi"
            ) {
                out.push(line.slice(14).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?Asemosana")) {
            if (lexiconPrefix === "Asemosana") {
                out.push(line.slice(10).replaceAll("<WC>", lexiconPrefix));
            }
        } else if (line.startsWith("?NotAsemosana")) {
            if (lexiconPrefix !== "Asemosana") {
                out.push(line.slice(13).replaceAll("<WC>", lexiconPrefix));
            }
        } else {
            out.push(line.replaceAll("<WC>", lexiconPrefix));
        }
    }
    return out;
}

function appendLines(
    lexiconPrefix: string,
    lexiconName: string,
    lines: readonly string[],
    out: string[],
): void {
    const filtered = filterLines(lines, lexiconPrefix);

    out.push(`LEXICON ${lexiconPrefix}${lexiconName}_a`);
    for (const line of filtered) {
        out.push(replacementsBack(line));
    }

    out.push(`LEXICON ${lexiconPrefix}${lexiconName}_ä`);
    for (const line of filtered) {
        out.push(replacementsFront(line));
    }

    out.push(`LEXICON ${lexiconPrefix}${lexiconName}_aä`);
    for (const line of filtered) {
        out.push(replacementsBack(line));
        if (line.includes("<A>")) {
            out.push(replacementsFront(line));
        }
    }
}

function appendLexicon(
    lexiconName: string,
    lines: readonly string[],
    options: GenLexOptions,
    out: string[],
): void {
    if (lexiconName.startsWith("NOUN ")) {
        const realName = lexiconName.slice(5);
        appendLines("Nimisana", realName, lines, out);
        appendLines("Laatusana", realName, lines, out);
        appendLines("Etunimi", realName, lines, out);
        appendLines("Sukunimi", realName, lines, out);
        appendLines("Paikannimi", realName, lines, out);
        appendLines("Nimi", realName, lines, out);
        appendLines("NimiLaatusana", realName, lines, out);
        if (NOUN_EXTRA_LEXICONS.has(realName)) {
            appendLines("LukusananJälkiliite", realName, lines, out);
            appendLines("Asemosana", realName, lines, out);
        }
        if (
            (options.sukija || options.vanhat) &&
            realName === "YhteisetHTaivutusmuodot"
        ) {
            appendLines("LukusananJälkiliite", realName, lines, out);
            appendLines("Asemosana", realName, lines, out);
        }
        if (options.sukija && SUKIJA_ASEMOSANA_LEXICONS.has(realName)) {
            appendLines("Asemosana", realName, lines, out);
        }
    } else {
        appendLines("", lexiconName, lines, out);
    }
}

export function generateTaivutuskaavatLexc(
    templateContent: string,
    rawOptions?: Partial<GenLexOptions>,
): string {
    const options = resolveGenLexOptions(rawOptions);
    const out: string[] = [];

    let lexicon = "";
    let lexcLines: string[] = [];

    const rawLines = templateContent.split(/\r?\n/);
    for (const lineOrig of rawLines) {
        const line = filterVfstInput(lineOrig, options);
        if (line === null) continue;
        if (line.startsWith("LEXICON ")) {
            if (lexicon !== "") {
                appendLexicon(lexicon, lexcLines, options, out);
            }
            lexicon = line.slice(8);
            lexcLines = [];
            continue;
        }
        lexcLines.push(line);
    }
    if (lexicon !== "") {
        appendLexicon(lexicon, lexcLines, options, out);
    }

    // Generate lexicons for cardinal numerals
    for (const sija of Object.keys(MULTI)) {
        if (sija === "SnNy") continue;
        const diacritic = `@U.LS.${sija.toUpperCase()}@`;
        const lexiconName = `Lukusana${sija}29`;
        const tagName = `[${sija.replace("N", "][N")}]`;
        const sijaForms = MULTI[sija]!;
        const spNyForms = MULTI["SpNy"]!;
        const snNyForms = MULTI["SnNy"]!;

        out.push(`LEXICON ${lexiconName}Kertoimet`);
        for (let i = 0; i < MULTI_VOWELS.length; i++) {
            const form = sijaForms[i]!;
            out.push(
                `${diacritic}[Xp]${spNyForms[i]!}[X]${tagName}${form}:${diacritic}${form}\t${lexiconName}${MULTI_VOWELS[i]!}\t;`,
            );
            if (form.endsWith("joonien")) {
                const altSija = form.replace("joonien", "joonain");
                out.push(
                    `${diacritic}${tagName}${altSija}:${diacritic}${altSija}\t${lexiconName}${MULTI_VOWELS[i]!}\t;`,
                );
            }
        }

        out.push(`LEXICON ${lexiconName}Alut`);
        for (let i = 0; i < MULTI_VOWELS.length; i++) {
            const form = sijaForms[i]!;
            out.push(
                `${diacritic}[Xp]${snNyForms[i]!}[X]${tagName}${form}:${diacritic}${form}\t${lexiconName}${MULTI_VOWELS[i]!}\t;`,
            );
            if (form.endsWith("joonien")) {
                const altSija = form.replace("joonien", "joonain");
                out.push(
                    `${diacritic}${tagName}${altSija}:${diacritic}${altSija}\t${lexiconName}${MULTI_VOWELS[i]!}\t;`,
                );
            }
        }

        const numeralLines29: string[] = [
            `${diacritic}:${diacritic}\tLukusanaLiitesana_<A>\t;`,
            `${diacritic}:${diacritic}\tLukusanaToista\t;`,
        ];
        if (options.sukija) {
            numeralLines29.push(
                `${diacritic}:${diacritic}\tSukijaLukusanaKolmattaYhdeksättä\t;`,
            );
        }
        if (sija === "SelaNy" || sija === "SelaNm") {
            numeralLines29.push(`${diacritic}:${diacritic}\tOlV_<A>\t;`);
        }
        appendLines("Lukusana", `${sija}29`, numeralLines29, out);

        const numeralLines1: string[] = [
            `${diacritic}:${diacritic}\tLiitesana_<A>\t;`,
            `${diacritic}:${diacritic}\tLukusanaToista\t;`,
        ];
        if (options.sukija) {
            numeralLines1.push(
                `${diacritic}:${diacritic}\tSukijaLukusanaKolmattaYhdeksättä\t;`,
            );
        }
        numeralLines1.push(`${diacritic}:${diacritic}\tLukusananJälkiliite\t;`);
        if (sija === "SelaNm") {
            numeralLines1.push(`${diacritic}:${diacritic}\tOlV_<A>\t;`);
        }
        if (sija === "StrNm") {
            numeralLines1.push(`${diacritic}:${diacritic}\tOlI_<A>\t;`);
        }
        appendLines("Lukusana", `${sija}1`, numeralLines1, out);
    }

    // Generate lexicons for ordinal numerals
    for (const sija of Object.keys(MULTI_ORDINALS)) {
        const diacritic = `@U.LS.${sija.toUpperCase()}@`;
        const lexiconName = `Järjestysluku${sija}39`;
        const tagName = `[${sija.replace("N", "][N")}]`;
        const ordForms = MULTI_ORDINALS[sija]!;

        out.push(`LEXICON ${lexiconName}Kertoimet`);
        for (let i = 0; i < 5; i++) {
            const vowel = i === 0 ? "_ä" : "_a";
            out.push(
                `[Bc]${diacritic}[Xp]${MULTI_ORDINAL_BASES[i]!}[X]${tagName}${ordForms[i]!}:${diacritic}${ordForms[i]!}\t${lexiconName}${vowel}\t;`,
            );
        }

        const ordLines39: string[] = [
            sija === "SgNy" || sija === "SgNm"
                ? `${diacritic}:${diacritic}\tJärjestyslukuLiitesanaJl_<A>\t;`
                : `${diacritic}:${diacritic}\tJärjestyslukuLiitesana_<A>\t;`,
            `${diacritic}:${diacritic}\tJärjestyslukuToista\t;`,
        ];
        if (options.sukija) {
            ordLines39.push(
                `${diacritic}:${diacritic}\tSukijaJärjestyslukuKolmattaYhdeksättä\t;`,
            );
        }
        ordLines39.push(`${lexiconName}Kertoimet\t;`);
        appendLines("Järjestysluku", `${sija}39`, ordLines39, out);

        const ordLines1: string[] = [
            `${diacritic}:${diacritic}\tLiitesana_<A>\t;`,
            `${diacritic}:${diacritic}\tJärjestyslukuToista\t;`,
        ];
        if (options.sukija) {
            ordLines1.push(
                `${diacritic}:${diacritic}\tSukijaJärjestyslukuKolmattaYhdeksättä\t;`,
            );
        }
        ordLines1.push(`${diacritic}:${diacritic}\tLukusananJälkiliiteJl\t;`);
        appendLines("Järjestysluku", `${sija}1`, ordLines1, out);
    }

    return out.join("\n") + "\n";
}
