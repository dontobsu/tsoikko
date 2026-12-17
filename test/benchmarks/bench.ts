/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Performance benchmark suite for @tsoikko/core and @tsoikko/fi.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
    BoundedCache,
    SuggestionStrategyType,
    Voikko,
} from "../../packages/core/src/index.ts";
import {
    compileFinnishDictionary,
    loadDefaultInflectionTypes,
    suggestInflections,
} from "../../packages/fi/src/index.ts";
import { loadTestDictionary } from "../helpers/dict.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SUITE_DIR = resolve(__dirname, "..", "voikkotest", "fi-x-vfst");

function loadWordsFromSpellTxt(): string[] {
    const words: string[] = [];
    for (const raw of readFileSync(resolve(SUITE_DIR, "spell.txt"), "utf8").split(/\r?\n/)) {
        const line = raw.split(" #")[0]!.trim();
        if (!line || line.startsWith("#") || line.startsWith("[")) continue;
        words.push(line.startsWith("!") ? line.slice(1) : line);
    }
    return words;
}

function loadWordsFromSuggestTxt(): string[] {
    const words: string[] = [];
    for (const raw of readFileSync(resolve(SUITE_DIR, "suggest.txt"), "utf8").split(/\r?\n/)) {
        const line = raw.split(" #")[0]!.trim();
        if (!line || line.startsWith("#") || line.startsWith("[")) continue;
        const parts = line.split("\t");
        if (parts.length >= 2) words.push(parts[0]!);
    }
    return words;
}

function loadWordsFromMorphoTxt(): string[] {
    const words: string[] = [];
    for (const raw of readFileSync(resolve(SUITE_DIR, "morpho.txt"), "utf8").split(/\r?\n/)) {
        const line = raw.split(" #")[0]!.trim();
        if (line.startsWith("word:")) words.push(line.slice(5));
    }
    return words;
}

function loadParagraphsFromGrammarTxt(): string[] {
    const paragraphs: string[] = [];
    for (const raw of readFileSync(resolve(SUITE_DIR, "grammar.txt"), "utf8").split(/\r?\n/)) {
        const line = raw.split(" #")[0]!.trim();
        if (!line || line.startsWith("#") || line.startsWith("{") || line.startsWith("[")) continue;
        paragraphs.push(line);
    }
    return paragraphs;
}

function main(): void {
    const runBuild = process.argv.includes("--build") || process.argv.includes("--all");

    let morBytes: Uint8Array;
    let autocorrBytes: Uint8Array | null = null;
    if (runBuild) {
        const t0 = performance.now();
        const compiled = compileFinnishDictionary({ includeAutocorrect: true });
        const buildMs = performance.now() - t0;
        morBytes = compiled.morVfst;
        autocorrBytes = compiled.autocorrVfst;
        console.log(
            `full_build:       ${buildMs.toFixed(1)} ms (${compiled.morStats.stateCount} states, ${compiled.morStats.transitionCount} transitions, ${(morBytes.byteLength / 1024 / 1024).toFixed(2)} MB)`,
        );
    } else {
        const loaded = loadTestDictionary();
        morBytes = loaded.morVfst;
        autocorrBytes = loaded.autocorrVfst;
    }

    const tLoad0 = performance.now();
    const voikko = new Voikko(morBytes, { autocorrVfst: autocorrBytes });
    const loadMs = performance.now() - tLoad0;
    console.log(`dict_load:        ${loadMs.toFixed(1)} ms`);

    const spellWords = loadWordsFromSpellTxt();
    const suggestWords = loadWordsFromSuggestTxt();
    const morphoWords = loadWordsFromMorphoTxt();
    const grammarParagraphs = loadParagraphsFromGrammarTxt();

    // Warm up V8 JIT
    for (let i = 0; i < 300; i++) {
        voikko.spell(spellWords[i % spellWords.length]!);
    }
    for (let i = 0; i < 10; i++) {
        voikko.suggest(suggestWords[i % suggestWords.length]!);
    }
    for (let i = 0; i < 50; i++) {
        voikko.analyze(morphoWords[i % morphoWords.length]!);
    }

    // 1. spell() uncached (3 rounds over all 3,700+ words)
    voikko.setSpellerCacheSize(-1);
    const spellRounds = 3;
    const tSpell0 = performance.now();
    let okCount = 0;
    for (let r = 0; r < spellRounds; r++) {
        for (let i = 0; i < spellWords.length; i++) {
            if (voikko.spell(spellWords[i]!)) okCount++;
        }
    }
    const spellUncachedMs = performance.now() - tSpell0;
    const spellTotal = spellWords.length * spellRounds;
    console.log(
        `spell_uncached:   ${spellUncachedMs.toFixed(1)} ms (${Math.round((spellTotal * 1000) / spellUncachedMs).toLocaleString()} words/s, ${spellTotal} checks, ok=${okCount})`,
    );

    // 2. spell() cached realistic document workload (consumer-provided BoundedCache over 40k checks)
    const voikkoCached = new Voikko(voikko.transducer, {
        autocorrVfst: autocorrBytes,
        caches: {
            spell: new BoundedCache<boolean>(8192),
            grammarToken: new BoundedCache<number>(8192),
            dotWord: new BoundedCache<boolean>(2048),
        },
    });
    const docWords: string[] = [];
    for (let i = 0; i < 40000; i++) {
        // 70% common words (first 500), 30% long tail across full wordlist
        const idx =
            i % 10 < 7
                ? (i * 31) % Math.min(500, spellWords.length)
                : (i * 997) % spellWords.length;
        docWords.push(spellWords[idx]!);
    }
    const tDoc0 = performance.now();
    let docOk = 0;
    for (let i = 0; i < docWords.length; i++) {
        if (voikkoCached.spell(docWords[i]!)) docOk++;
    }
    const spellCachedMs = performance.now() - tDoc0;
    console.log(
        `spell_cached_doc: ${spellCachedMs.toFixed(1)} ms (${Math.round((docWords.length * 1000) / spellCachedMs).toLocaleString()} words/s, ${docWords.length} checks, ok=${docOk})`,
    );

    // 3. suggest() over all suggest.txt words (TYPO strategy)
    voikko.setSuggestionStrategy(SuggestionStrategyType.TYPO);
    const tSug0 = performance.now();
    let totalSuggs = 0;
    for (let i = 0; i < suggestWords.length; i++) {
        totalSuggs += voikko.suggest(suggestWords[i]!).length;
    }
    const suggestMs = performance.now() - tSug0;
    console.log(
        `suggest_typo:     ${suggestMs.toFixed(1)} ms (${Math.round((suggestWords.length * 1000) / suggestMs).toLocaleString()} words/s, ${suggestWords.length} words, suggs=${totalSuggs})`,
    );

    // 4. analyze() full morphology (10 rounds over morpho.txt)
    const morphoRounds = 10;
    const tMor0 = performance.now();
    let totalAnalyses = 0;
    for (let r = 0; r < morphoRounds; r++) {
        for (let i = 0; i < morphoWords.length; i++) {
            totalAnalyses += voikko.analyze(morphoWords[i]!).length;
        }
    }
    const morphoMs = performance.now() - tMor0;
    const morphoTotal = morphoWords.length * morphoRounds;
    console.log(
        `analyze_full:     ${morphoMs.toFixed(1)} ms (${Math.round((morphoTotal * 1000) / morphoMs).toLocaleString()} words/s, ${morphoTotal} checks, analyses=${totalAnalyses})`,
    );

    // 5. tokens() throughput
    const samplePara =
        "Hänen Lappeen kihlakunnan mies oli paitsi komea myös muotitietoinen, sillä miehet liikkuivat työasioissa alueella. " +
        "Osoitteissa https://www.turku.fi ja sähköposti ha_ta-pi.tk@iki.fi sekä 20.3.1984 ja 52-vuotias nainen.\n";
    const bigText = samplePara.repeat(2000); // ~430 KB
    const tTok0 = performance.now();
    const toks = voikko.tokens(bigText);
    const tokMs = performance.now() - tTok0;
    console.log(
        `tokenize:         ${tokMs.toFixed(1)} ms (${((bigText.length / 1024 / 1024) / (tokMs / 1000)).toFixed(1)} MB/s, ${toks.length} tokens)`,
    );

    // 6. grammarErrors() throughput (50 rounds over grammar.txt paragraphs, with consumer grammarToken cache)
    for (let i = 0; i < 50; i++) {
        voikkoCached.grammarErrors(grammarParagraphs[i % grammarParagraphs.length]!);
    }
    const gcRounds = 50;
    const tGc0 = performance.now();
    let totalGcErrors = 0;
    for (let r = 0; r < gcRounds; r++) {
        for (let i = 0; i < grammarParagraphs.length; i++) {
            totalGcErrors += voikkoCached.grammarErrors(grammarParagraphs[i]!).length;
        }
    }
    const gcMs = performance.now() - tGc0;
    const gcTotal = grammarParagraphs.length * gcRounds;
    console.log(
        `grammar_errors:   ${gcMs.toFixed(1)} ms (${Math.round((gcTotal * 1000) / gcMs).toLocaleString()} paras/s, ${gcTotal} checks, errors=${totalGcErrors})`,
    );

    // 7. suggestInflections() latency
    const tables = loadDefaultInflectionTypes();
    const inflSamples: Array<readonly [string, readonly string[]]> = [
        ["talo", ["noun"]],
        ["kukka", ["noun"]],
        ["aika", ["noun"]],
        ["kalleus", ["noun"]],
        ["vieras", ["noun"]],
        ["hame", ["noun"]],
        ["kaunis", ["adjective"]],
        ["onneton", ["adjective"]],
        ["antaa", ["verb"]],
        ["katsella", ["verb"]],
        ["salata", ["verb"]],
        ["valita", ["verb"]],
        ["Helsinki", ["pnoun_place"]],
        ["koira", ["noun"]],
        ["paperi", ["noun"]],
        ["laskea", ["verb"]],
        ["sallia", ["verb"]],
        ["punoa", ["verb"]],
        ["juosta", ["verb"]],
        ["nainen", ["noun"]],
    ];
    // Warm up
    suggestInflections("talo", ["noun"], { tables });
    const tInfl0 = performance.now();
    let inflCount = 0;
    for (let r = 0; r < 5; r++) {
        for (const [w, cls] of inflSamples) {
            inflCount += suggestInflections(w, cls, { tables }).length;
        }
    }
    const inflMs = performance.now() - tInfl0;
    console.log(
        `inflect_suggest:  ${inflMs.toFixed(1)} ms (${(inflMs / (inflSamples.length * 5)).toFixed(2)} ms/word, ${inflCount} paradigms)`,
    );
}

main();
