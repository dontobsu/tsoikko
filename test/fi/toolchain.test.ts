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

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
    copyFileSync,
    cpSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { Voikko } from "../../packages/core/src/index.ts";
import {
    compileFinnishDictionary,
    inflectWord,
    loadAutocorrectEntries,
    loadDefaultInflectionTypes,
    loadWords,
    normalizeWordForm,
    SERVE_PROTOCOL_VERSION,
    type ServeBuildResponse,
    type ServeInflectResponse,
    type ServePingResponse,
    type ServeResponse,
    suggestInflections,
    TSOIKKO_FI_VERSION,
} from "../../packages/fi/src/index.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FI_PKG_DIR = resolve(__dirname, "..", "..", "packages", "fi");
const BIN_PATH = resolve(FI_PKG_DIR, "src", "bin.ts");
const BUNDLED_BIN_PATH = resolve(FI_PKG_DIR, "dist", "tsoikko-fi.mjs");
const FI_DATA_DIR = resolve(FI_PKG_DIR, "data");

describe("@tsoikko/fi inflection previewer", () => {
    const tables = loadDefaultInflectionTypes();

    it("inflects nouns and verbs across gradation classes accurately", () => {
        const kukka = inflectWord("kukka", "kala-av1", tables.subst);
        const byName = new Map(kukka.map((w) => [w.formName, w.inflectedWord]));
        assert.equal(byName.get("nominatiivi"), "kukka");
        assert.equal(byName.get("genetiivi"), "kukan");
        assert.equal(byName.get("partitiivi"), "kukkaa");
        assert.equal(byName.get("illatiivi"), "kukkaan");

        const vaaka = inflectWord("vaaka", "kala-av5", tables.subst);
        const vaakaMap = new Map(vaaka.map((w) => [w.formName, w.inflectedWord]));
        assert.equal(vaakaMap.get("genetiivi"), "vaa'an");

        const antaa = inflectWord("antaa", "kaivaa-av1", tables.verb);
        const antaaMap = new Map(antaa.map((w) => [w.formName, w.inflectedWord]));
        assert.equal(antaaMap.get("preesens_yks_1"), "annan");
        assert.equal(antaaMap.get("imperfekti_yks_3"), "antoi");
    });

    it("suggests matching inflection classes for nouns and verbs", () => {
        const taloSuggs = suggestInflections("talo", ["noun"], {
            tables,
            characteristicOnly: true,
        });
        assert.ok(taloSuggs.some((s) => s.infclass === "valo"));
        const valo = taloSuggs.find((s) => s.infclass === "valo")!;
        assert.ok(valo.forms.some((f) => f.formName === "illatiivi" && f.inflectedWord === "taloon"));

        const antaaSuggs = suggestInflections("antaa", ["verb"], {
            tables,
            characteristicOnly: true,
        });
        assert.ok(antaaSuggs.some((s) => s.infclass === "kaivaa-av1"));
        assert.ok(antaaSuggs.every((s) => s.wordClass === "verbi"));

        // Non-inflecting word classes return no inflection suggestions
        assert.deepEqual(suggestInflections("hyvin", ["adverb"], { tables }), []);
        assert.deepEqual(suggestInflections("esim", ["abbreviation"], { tables }), []);
    });
});

describe("@tsoikko/fi dictionary compiler", () => {
    it("compiles custom words alongside stock vocabulary with full inflection and compounding", () => {
        const customXml = `<?xml version="1.0" encoding="UTF-8"?>
<wordlist xml:lang="fi">
<word id="w9999901">
  <forms><form>zorbla=taide</form></forms>
  <classes><wclass>noun</wclass></classes>
  <inflection><infclass>hame-av2</infclass></inflection>
</word>
<word id="w9999902">
  <forms><form>zorblakko</form></forms>
  <classes><wclass>noun</wclass></classes>
  <inflection><infclass>arvelu-av1</infclass></inflection>
</word>
</wordlist>`;

        const compiled = compileFinnishDictionary({
            extraWordlistXmls: [customXml],
            includeAutocorrect: true,
            variant: "custom",
        });

        assert.ok(compiled.morVfst.byteLength > 1_000_000);
        assert.ok(compiled.autocorrVfst !== null && compiled.autocorrVfst.byteLength > 1000);
        assert.ok(compiled.indexTxt.includes("Language: fi-x-custom"));

        const voikko = new Voikko(compiled.morVfst, {
            autocorrVfst: compiled.autocorrVfst,
        });
        // Stock words work
        assert.equal(voikko.spell("kissa"), true);
        assert.equal(voikko.spell("taloon"), true);
        assert.equal(voikko.spell("kisssa"), false);

        // Grammar checking works with compiled mor.vfst + autocorr.vfst
        const gcErrs = voikko.grammarErrors("Se oli joten kuten, ja en juoksen.");
        assert.equal(gcErrs.length, 2);
        assert.equal(gcErrs[0]!.code, "invalid_spelling");
        assert.deepEqual(gcErrs[0]!.suggestions, ["jotenkuten"]);
        assert.equal(gcErrs[1]!.code, "negative_verb_mismatch");

        // Custom word inflections work (av1 gradation kk -> k, av2 gradation d -> t)
        assert.equal(voikko.spell("zorblakko"), true);
        assert.equal(voikko.spell("zorblakon"), true);
        assert.equal(voikko.spell("zorblakkoon"), true);
        assert.equal(voikko.spell("zorblataide"), true);
        assert.equal(voikko.spell("zorblataiteen"), true);

        // Compounding custom words with stock Finnish words works both ways
        assert.equal(voikko.spell("zorblakkotalo"), true);
        assert.equal(voikko.spell("talozorblakko"), true);
        assert.deepEqual(compiled.warnings, []);
    });

    it("surfaces structured warnings for skipped or incomplete custom wordlist entries", () => {
        const badCustomXml = `<?xml version="1.0" encoding="UTF-8"?>
<wordlist xml:lang="fi">
<word id="w9999951">
  <forms><form>Esimerkkinimi</form></forms>
  <classes><wclass>pnoun_place</wclass></classes>
</word>
<word id="w9999952">
  <forms><form>outoluokka</form></forms>
  <classes><wclass>invalid_class</wclass></classes>
  <inflection><infclass>valo</infclass></inflection>
</word>
<word id="w9999953">
  <forms><form>luokaton</form></forms>
</word>
<word id="w9999954">
  <classes><wclass>adverb</wclass></classes>
</word>
</wordlist>`;

        const compiled = compileFinnishDictionary({
            extraWordlistXmls: [badCustomXml],
            includeAutocorrect: false,
        });

        assert.equal(compiled.warnings.length, 4);
        assert.equal(compiled.warnings[0]!.code, "missing_infclass");
        assert.equal(compiled.warnings[0]!.word, "Esimerkkinimi");
        assert.equal(compiled.warnings[0]!.wordId, "w9999951");
        assert.equal(compiled.warnings[1]!.code, "unknown_wclass");
        assert.equal(compiled.warnings[1]!.word, "outoluokka");
        assert.equal(compiled.warnings[2]!.code, "missing_wclass");
        assert.equal(compiled.warnings[2]!.word, "luokaton");
        assert.equal(compiled.warnings[3]!.code, "missing_forms");
        assert.equal(compiled.warnings[3]!.wordId, "w9999954");
    });

    it("supports vocabulary exclusions and overlays by normalized form, class, and id", () => {
        // Unit-level verification of loadWords() normalization & scoping
        assert.equal(normalizeWordForm("kotti=kärry"), "kottikärry");
        assert.equal(normalizeWordForm("aika|raja"), "aikaraja");

        const filteredWords = loadWords({
            excludeWords: [
                "kottikärry", // matches stock <form>kotti=kärry</form>
                { form: "panna", classes: ["noun"] }, // keeps verb panna (w510534)
            ],
            excludeWordIds: ["w517751"], // keeps homonym vuori w517752 (huuli)
        });
        assert.equal(
            filteredWords.some((w) =>
                w.forms.some((f) => normalizeWordForm(f) === "kottikärry"),
            ),
            false,
        );
        assert.equal(
            filteredWords.some(
                (w) => w.forms.includes("panna") && w.classes.includes("noun"),
            ),
            false,
        );
        assert.equal(
            filteredWords.some(
                (w) => w.forms.includes("panna") && w.classes.includes("verb"),
            ),
            true,
        );
        assert.equal(
            filteredWords.some((w) => w.id === "w517751"),
            false,
        );
        assert.equal(
            filteredWords.some((w) => w.id === "w517752"),
            true,
        );

        // Full compiled dictionary test combining exclusions, form+class override,
        // id-targeted homonym override, upsert, and warning collection on overrides.
        const overrideXml = `<?xml version="1.0" encoding="UTF-8"?>
<wordlist xml:lang="fi">
<word>
  <forms><form>kukka</form></forms>
  <classes><wclass>noun</wclass></classes>
  <inflection><infclass>kala</infclass></inflection>
</word>
<word id="w517751">
  <forms><form>vuori</form></forms>
  <classes><wclass>adverb</wclass></classes>
</word>
<word id="custom-upsert">
  <forms><form>zorblaatti</form></forms>
  <classes><wclass>noun</wclass></classes>
  <inflection><infclass>risti-av1</infclass></inflection>
</word>
<word id="custom-bad-override">
  <forms><form>rikkinäinen</form></forms>
  <classes><wclass>noun</wclass></classes>
</word>
</wordlist>`;

        const compiled = compileFinnishDictionary({
            excludeWords: [
                "kissa",
                { form: "panna", classes: ["noun"] },
            ],
            overrideWordlistXmls: [overrideXml],
            includeAutocorrect: false,
        });

        // Malformed override entry surfaces a structured warning
        assert.equal(compiled.warnings.length, 1);
        assert.equal(compiled.warnings[0]!.code, "missing_infclass");
        assert.equal(compiled.warnings[0]!.wordId, "custom-bad-override");

        const voikko = new Voikko(compiled.morVfst);

        // Excluded by normalized form (any class)
        assert.equal(voikko.spell("kissa"), false);
        assert.equal(voikko.spell("kissan"), false);
        assert.equal(voikko.spell("talo"), true);

        // Excluded by (form, classes): noun panna removed (no nimisana / pannaa), verb panna preserved
        assert.equal(voikko.spell("pannaa"), false);
        assert.equal(
            voikko.analyze("panna").some((a) => a.CLASS === "nimisana"),
            false,
        );
        assert.equal(
            voikko.analyze("panna").some((a) => a.CLASS === "teonsana"),
            true,
        );
        assert.equal(voikko.spell("panen"), true);

        // Overridden by (form, classes) without ID: kukka now inflects as kala (no av1 gradation)
        assert.equal(voikko.spell("kukka"), true);
        assert.equal(voikko.spell("kukkan"), true);
        assert.equal(voikko.spell("kukan"), false);

        // Overridden by ID (w517751 -> adverb): old risti plural vuorit is gone,
        // override adverb analysis is present, and homonym w517752 (huuli -> vuoren/vuoret) stays intact
        assert.equal(voikko.spell("vuorit"), false);
        assert.equal(voikko.spell("vuoren"), true);
        assert.equal(voikko.spell("vuoret"), true);
        const vuoriAnalyses = voikko.analyze("vuori");
        assert.ok(vuoriAnalyses.some((a) => a.CLASS === "seikkasana"));
        assert.ok(vuoriAnalyses.some((a) => a.CLASS === "nimisana"));

        // Upsert via overrideWordlistXmls (not in stock) inflects normally (tt -> t)
        assert.equal(voikko.spell("zorblaatti"), true);
        assert.equal(voikko.spell("zorblaatin"), true);
    });

    it("supports additive extraAutocorrectXmls and extraAutocorrectEntries with last-wins override", () => {
        const extraAcXml = `<?xml version="1.0" encoding="UTF-8"?>
<autocorrect xml:lang="fi">
  <replacement>
    <incorrect>zorbla virhe</incorrect>
    <correct>zorblavirhe</correct>
  </replacement>
  <replacement>
    <incorrect>aikalailla</incorrect>
    <correct>aika tavalla</correct>
  </replacement>
</autocorrect>`;

        const entries = loadAutocorrectEntries({
            extraAutocorrectXmls: [extraAcXml],
            extraAutocorrectEntries: [
                { incorrect: "klo 10:00", correct: "kello 10.00" },
            ],
        });
        assert.ok(entries.length > 200);
        // Stock "aika=lailla" was deduplicated and overridden by "aikalailla"
        const aikaRules = entries.filter(
            (e) => e.incorrect.replaceAll("=", "") === "aikalailla",
        );
        assert.equal(aikaRules.length, 1);
        assert.equal(aikaRules[0]!.correct, "aika tavalla");

        const compiled = compileFinnishDictionary({
            extraAutocorrectXmls: [extraAcXml],
            extraAutocorrectEntries: [
                { incorrect: "zorblavirhe2", correct: "zorbla virhe 2" },
            ],
            includeAutocorrect: true,
        });

        const voikko = new Voikko(compiled.morVfst, {
            autocorrVfst: compiled.autocorrVfst,
        });

        // Stock rule still fires
        const stockErrs = voikko.grammarErrors("Se oli joten kuten.");
        assert.equal(stockErrs.length, 1);
        assert.equal(stockErrs[0]!.code, "invalid_spelling");
        assert.deepEqual(stockErrs[0]!.suggestions, ["jotenkuten"]);

        // New custom XML rule fires
        const customErrs = voikko.grammarErrors("Tämä on zorbla virhe.");
        assert.equal(customErrs.length, 1);
        assert.equal(customErrs[0]!.code, "invalid_spelling");
        assert.deepEqual(customErrs[0]!.suggestions, ["zorblavirhe"]);

        // Custom rule overrides stock "aika=lailla" -> "aika lailla"
        const overrideErrs = voikko.grammarErrors("Se on aikalailla valmis.");
        assert.equal(overrideErrs.length, 1);
        assert.equal(overrideErrs[0]!.code, "invalid_spelling");
        assert.deepEqual(overrideErrs[0]!.suggestions, ["aika tavalla"]);

        // Structured extraAutocorrectEntries rule fires
        const entryErrs = voikko.grammarErrors("Tämä on zorblavirhe2.");
        assert.equal(entryErrs.length, 1);
        assert.deepEqual(entryErrs[0]!.suggestions, ["zorbla virhe 2"]);
    });
});

describe("@tsoikko/fi stdio worker", () => {
    it("responds to ping and inflect over NDJSON stdio", async () => {
        const child = spawn(process.execPath, [BIN_PATH, "serve"], {
            stdio: ["pipe", "pipe", "pipe"],
        });

        const responses: Record<string, unknown>[] = [];
        let stderr = "";
        child.stderr.on("data", (chunk: Buffer) => {
            stderr += chunk.toString("utf8");
        });

        const done = new Promise<void>((resolveDone, rejectDone) => {
            let buf = "";
            child.stdout.on("data", (chunk: Buffer) => {
                buf += chunk.toString("utf8");
                const lines = buf.split("\n");
                buf = lines.pop() ?? "";
                for (const line of lines) {
                    if (line.trim().length > 0) {
                        responses.push(JSON.parse(line) as Record<string, unknown>);
                    }
                }
                if (responses.length >= 2) {
                    child.stdin.end();
                }
            });
            child.on("error", rejectDone);
            child.on("close", (code) => {
                if (code === 0) resolveDone();
                else rejectDone(new Error(`Worker exited ${code}: ${stderr}`));
            });
        });

        child.stdin.write(JSON.stringify({ id: 1, cmd: "ping" }) + "\n");
        child.stdin.write(
            JSON.stringify({
                id: 2,
                cmd: "inflect",
                word: "kukka",
                wordClasses: ["noun"],
                characteristicOnly: true,
            }) + "\n",
        );

        await done;
        assert.equal(responses.length, 2);
        const pingRes = responses[0] as unknown as ServePingResponse;
        const inflectRes = responses[1] as unknown as ServeInflectResponse;
        assert.equal(pingRes.ok, true);
        assert.equal(pingRes.pong, true);
        assert.equal(pingRes.version, TSOIKKO_FI_VERSION);
        assert.equal(pingRes.protocolVersion, SERVE_PROTOCOL_VERSION);
        assert.equal(inflectRes.ok, true);
        assert.ok(Array.isArray(inflectRes.suggestions));
        assert.ok(inflectRes.suggestions.some((s) => s.infclass === "kala-av1"));
    });

    it("caches inflection tables per custom dataDir across serve requests", async () => {
        const tempDataDir = mkdtempSync(join(tmpdir(), "tsoikko-fi-datadir-"));
        try {
            cpSync(join(FI_DATA_DIR, "aff"), join(tempDataDir, "aff"), {
                recursive: true,
            });

            const child = spawn(process.execPath, [BIN_PATH, "serve"], {
                stdio: ["pipe", "pipe", "pipe"],
            });

            const responses: ServeResponse[] = [];
            let stderr = "";
            child.stderr.on("data", (chunk: Buffer) => {
                stderr += chunk.toString("utf8");
            });

            const done = new Promise<void>((resolveDone, rejectDone) => {
                let buf = "";
                child.stdout.on("data", (chunk: Buffer) => {
                    buf += chunk.toString("utf8");
                    const lines = buf.split("\n");
                    buf = lines.pop() ?? "";
                    for (const line of lines) {
                        if (line.trim().length > 0) {
                            const res = JSON.parse(line) as ServeResponse;
                            responses.push(res);
                            if (responses.length === 1) {
                                // Remove aff files after first inflect to prove second hits cache
                                rmSync(join(tempDataDir, "aff"), {
                                    recursive: true,
                                    force: true,
                                });
                                child.stdin.write(
                                    JSON.stringify({
                                        id: 2,
                                        cmd: "inflect",
                                        dataDir: tempDataDir,
                                        word: "talo",
                                        wordClasses: ["noun"],
                                        characteristicOnly: true,
                                    }) + "\n",
                                );
                            } else if (responses.length >= 2) {
                                child.stdin.end();
                            }
                        }
                    }
                });
                child.on("error", rejectDone);
                child.on("close", (code) => {
                    if (code === 0) resolveDone();
                    else rejectDone(new Error(`Worker exited ${code}: ${stderr}`));
                });
            });

            child.stdin.write(
                JSON.stringify({
                    id: 1,
                    cmd: "inflect",
                    dataDir: tempDataDir,
                    word: "kukka",
                    wordClasses: ["noun"],
                    characteristicOnly: true,
                }) + "\n",
            );

            await done;
            assert.equal(responses.length, 2);
            const first = responses[0] as ServeInflectResponse;
            const second = responses[1] as ServeInflectResponse;
            assert.equal(first.ok, true);
            assert.ok(first.suggestions.some((s) => s.infclass === "kala-av1"));
            assert.equal(second.ok, true);
            assert.ok(second.suggestions.some((s) => s.infclass === "valo"));
        } finally {
            rmSync(tempDataDir, { recursive: true, force: true });
        }
    });

    it("resolves ./package.json and ./bundle subpath exports and matches package version", () => {
        const fiRequire = createRequire(resolve(FI_PKG_DIR, "package.json"));
        const pkgPath = fiRequire.resolve("@tsoikko/fi/package.json");
        const bundlePath = fiRequire.resolve("@tsoikko/fi/bundle");
        assert.equal(pkgPath, resolve(FI_PKG_DIR, "package.json"));
        assert.equal(bundlePath, BUNDLED_BIN_PATH);
        const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string };
        assert.equal(TSOIKKO_FI_VERSION, pkg.version);
    });

    it("runs standalone dist/tsoikko-fi.mjs bundle with adjacent data/ and no node_modules", async () => {
        const tempDir = mkdtempSync(join(tmpdir(), "tsoikko-fi-bundle-"));
        try {
            const flatBundle = join(tempDir, "tsoikko-fi.mjs");
            copyFileSync(BUNDLED_BIN_PATH, flatBundle);
            symlinkSync(FI_DATA_DIR, join(tempDir, "data"));

            const child = spawn(
                process.execPath,
                ["--no-experimental-strip-types", flatBundle, "serve"],
                {
                    cwd: tempDir,
                    stdio: ["pipe", "pipe", "pipe"],
                },
            );

            const responses: Record<string, unknown>[] = [];
            let stderr = "";
            child.stderr.on("data", (chunk: Buffer) => {
                stderr += chunk.toString("utf8");
            });

            const done = new Promise<void>((resolveDone, rejectDone) => {
                let buf = "";
                child.stdout.on("data", (chunk: Buffer) => {
                    buf += chunk.toString("utf8");
                    const lines = buf.split("\n");
                    buf = lines.pop() ?? "";
                    for (const line of lines) {
                        if (line.trim().length > 0) {
                            responses.push(JSON.parse(line) as Record<string, unknown>);
                        }
                    }
                    if (responses.length >= 2) {
                        child.stdin.end();
                    }
                });
                child.on("error", rejectDone);
                child.on("close", (code) => {
                    if (code === 0) resolveDone();
                    else rejectDone(new Error(`Bundled worker exited ${code}: ${stderr}`));
                });
            });

            child.stdin.write(JSON.stringify({ id: 1, cmd: "ping" }) + "\n");
            child.stdin.write(
                JSON.stringify({
                    id: 2,
                    cmd: "inflect",
                    word: "talo",
                    wordClasses: ["noun"],
                    characteristicOnly: true,
                }) + "\n",
            );

            await done;
            assert.equal(responses.length, 2);
            assert.equal(responses[0]!.ok, true);
            assert.equal(responses[0]!.pong, true);
            assert.equal(responses[0]!.version, TSOIKKO_FI_VERSION);
            assert.equal(responses[0]!.protocolVersion, SERVE_PROTOCOL_VERSION);
            assert.equal(responses[1]!.ok, true);
            const suggs = responses[1]!.suggestions as Array<{ infclass: string }>;
            assert.ok(suggs.some((s) => s.infclass === "valo"));
        } finally {
            rmSync(tempDir, { recursive: true, force: true });
        }
    });

    it("supports build with overlays, exclusions, and extra autocorrect over serve", async () => {
        const outDir = mkdtempSync(join(tmpdir(), "tsoikko-fi-serve-build-"));
        try {
            const child = spawn(process.execPath, [BIN_PATH, "serve"], {
                stdio: ["pipe", "pipe", "pipe"],
            });

            const responses: ServeResponse[] = [];
            let stderr = "";
            child.stderr.on("data", (chunk: Buffer) => {
                stderr += chunk.toString("utf8");
            });

            const done = new Promise<void>((resolveDone, rejectDone) => {
                let buf = "";
                child.stdout.on("data", (chunk: Buffer) => {
                    buf += chunk.toString("utf8");
                    const lines = buf.split("\n");
                    buf = lines.pop() ?? "";
                    for (const line of lines) {
                        if (line.trim().length > 0) {
                            responses.push(JSON.parse(line) as ServeResponse);
                        }
                    }
                    if (responses.length >= 1) {
                        child.stdin.end();
                    }
                });
                child.on("error", rejectDone);
                child.on("close", (code) => {
                    if (code === 0) resolveDone();
                    else rejectDone(new Error(`Worker exited ${code}: ${stderr}`));
                });
            });

            const overrideXml = `<?xml version="1.0" encoding="UTF-8"?>
<wordlist xml:lang="fi">
<word>
  <forms><form>kukka</form></forms>
  <classes><wclass>noun</wclass></classes>
  <inflection><infclass>kala</infclass></inflection>
</word>
</wordlist>`;

            child.stdin.write(
                JSON.stringify({
                    id: "b1",
                    cmd: "build",
                    outDir,
                    overrideWordlistXmls: [overrideXml],
                    excludeWordIds: ["w517751"],
                    excludeWords: ["kissa"],
                    extraAutocorrectEntries: [
                        { incorrect: "zorblatypo", correct: "zorblaoikein" },
                    ],
                }) + "\n",
            );

            await done;
            assert.equal(responses.length, 1);
            const buildRes = responses[0] as ServeBuildResponse;
            assert.equal(buildRes.ok, true);
            assert.equal(buildRes.id, "b1");
            assert.ok(buildRes.autocorrPath !== null);

            const voikko = new Voikko(readFileSync(buildRes.morPath), {
                autocorrVfst: readFileSync(buildRes.autocorrPath!),
            });
            assert.equal(voikko.spell("kissa"), false);
            assert.equal(voikko.spell("vuorit"), false);
            assert.equal(voikko.spell("vuoren"), true);
            assert.equal(voikko.spell("kukkan"), true);
            assert.equal(voikko.spell("kukan"), false);

            const errs = voikko.grammarErrors("Tämä on zorblatypo.");
            assert.equal(errs.length, 1);
            assert.deepEqual(errs[0]!.suggestions, ["zorblaoikein"]);
        } finally {
            rmSync(outDir, { recursive: true, force: true });
        }
    });

    it("supports CLI build with --override-xml, --exclude-word, --exclude-word-id, and --extra-autocorrect-xml", async () => {
        const tempDir = mkdtempSync(join(tmpdir(), "tsoikko-fi-cli-build-"));
        try {
            const outDir = join(tempDir, "out");
            const overridePath = join(tempDir, "override.xml");
            const extraAcPath = join(tempDir, "extra-ac.xml");
            writeFileSync(
                overridePath,
                `<?xml version="1.0" encoding="UTF-8"?>
<wordlist xml:lang="fi">
<word>
  <forms><form>kukka</form></forms>
  <classes><wclass>noun</wclass></classes>
  <inflection><infclass>kala</infclass></inflection>
</word>
</wordlist>`,
                "utf8",
            );
            writeFileSync(
                extraAcPath,
                `<?xml version="1.0" encoding="UTF-8"?>
<autocorrect xml:lang="fi">
  <replacement>
    <incorrect>clizorbla</incorrect>
    <correct>clioikein</correct>
  </replacement>
</autocorrect>`,
                "utf8",
            );

            const child = spawn(
                process.execPath,
                [
                    BIN_PATH,
                    "build",
                    "--out",
                    outDir,
                    "--override-xml",
                    overridePath,
                    "--exclude-word",
                    "kissa,panna:noun",
                    "--exclude-word-id",
                    "w517751",
                    "--extra-autocorrect-xml",
                    extraAcPath,
                ],
                { stdio: ["ignore", "pipe", "pipe"] },
            );

            let stdout = "";
            let stderr = "";
            child.stdout.on("data", (chunk: Buffer) => {
                stdout += chunk.toString("utf8");
            });
            child.stderr.on("data", (chunk: Buffer) => {
                stderr += chunk.toString("utf8");
            });

            const code = await new Promise<number | null>((resolveDone, rejectDone) => {
                child.on("error", rejectDone);
                child.on("close", resolveDone);
            });
            assert.equal(code, 0, `CLI build failed: ${stderr}`);

            const res = JSON.parse(stdout) as ServeBuildResponse;
            assert.equal(res.ok, true);
            assert.ok(res.autocorrPath !== null);

            const voikko = new Voikko(readFileSync(res.morPath), {
                autocorrVfst: readFileSync(res.autocorrPath!),
            });
            assert.equal(voikko.spell("kissa"), false);
            assert.equal(voikko.spell("pannaa"), false);
            assert.equal(voikko.spell("panen"), true);
            assert.equal(voikko.spell("vuorit"), false);
            assert.equal(voikko.spell("vuoren"), true);
            assert.equal(voikko.spell("kukkan"), true);
            assert.equal(voikko.spell("kukan"), false);

            const errs = voikko.grammarErrors("Tämä on clizorbla.");
            assert.equal(errs.length, 1);
            assert.deepEqual(errs[0]!.suggestions, ["clioikein"]);
        } finally {
            rmSync(tempDir, { recursive: true, force: true });
        }
    });
});
