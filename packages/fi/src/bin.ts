#!/usr/bin/env node
/* Copyright 2007 - 2015 Harri Pitkänen (hatapitk@iki.fi)
 * Standalone CLI and NDJSON stdio worker for @tsoikko/fi.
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

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";

import {
    compileFinnishDictionary,
    type CompileDictionaryOptions,
    DEFAULT_DATA_DIR,
    type WordMatchRule,
} from "./compiler.ts";
import {
    type DefaultInflectionTables,
    loadDefaultInflectionTypes,
    suggestInflections,
} from "./inflections.ts";
import {
    SERVE_PROTOCOL_VERSION,
    type ServeBuildRequest,
    type ServeBuildResponse,
    type ServeErrorResponse,
    type ServeInflectRequest,
    type ServeInflectResponse,
    type ServePingResponse,
    type ServeRequest,
    type ServeRequestId,
    type ServeResponse,
    type ServeVowelType,
    TSOIKKO_FI_VERSION,
} from "./serve-protocol.ts";
import { VowelType, type VowelTypeValue } from "./voikkoutils.ts";

function splitListArg(value: string): string[] {
    return value
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
}

function parseExcludeWordArg(spec: string): WordMatchRule {
    const colonIdx = spec.indexOf(":");
    if (colonIdx === -1) {
        return spec;
    }
    const form = spec.slice(0, colonIdx).trim();
    const classes = spec
        .slice(colonIdx + 1)
        .split("+")
        .map((c) => c.trim())
        .filter((c) => c.length > 0);
    return classes.length > 0 ? { form, classes } : form;
}

function parseVowelTypeOpt(v?: string): VowelTypeValue {
    if (v === "a") return VowelType.BACK;
    if (v === "ä") return VowelType.FRONT;
    if (v === "aä") return VowelType.BOTH;
    return VowelType.DEFAULT;
}

function printUsage(): void {
    process.stderr.write(
        [
            "Usage: tsoikko-fi <command> [options]",
            "",
            "Commands:",
            "  build   --out <dir> [--data-dir <dir>] [--extra-xml <path>]... [--override-xml <path>]... [--exclude-word-id <list>]... [--exclude-word <form[:class1+class2]>...] [--autocorrect-xml <path>] [--extra-autocorrect-xml <path>]... [--style <list>]... [--extra-usage <list>]... [--sourceid] [--no-autocorrect] [--variant <name>] [--description <text>]",
            "  inflect --word <word> --class <wclass> [--class <wclass>...] [--data-dir <dir>] [--characteristic-only] [--vtype a|ä|aä]",
            "  serve   Persistent NDJSON worker reading JSON commands from stdin and writing responses to stdout",
            "",
        ].join("\n"),
    );
}

function handleBuild(req: ServeBuildRequest): ServeBuildResponse {
    if (!req.outDir) {
        throw new Error("Missing outDir");
    }
    const extraWordlistXmls: string[] = [];
    if (req.extraWordlistPaths) {
        for (const p of req.extraWordlistPaths) {
            extraWordlistXmls.push(readFileSync(p, "utf8"));
        }
    }
    if (req.extraWordlistXmls) {
        for (const xml of req.extraWordlistXmls) {
            extraWordlistXmls.push(xml);
        }
    }

    const overrideWordlistXmls: string[] = [];
    if (req.overrideWordlistPaths) {
        for (const p of req.overrideWordlistPaths) {
            overrideWordlistXmls.push(readFileSync(p, "utf8"));
        }
    }
    if (req.overrideWordlistXmls) {
        for (const xml of req.overrideWordlistXmls) {
            overrideWordlistXmls.push(xml);
        }
    }

    if (
        req.autocorrectXmlPath !== undefined &&
        req.autocorrectXml !== undefined
    ) {
        throw new Error(
            "Cannot specify both autocorrectXmlPath and autocorrectXml",
        );
    }
    const autocorrectXml =
        req.autocorrectXml ??
        (req.autocorrectXmlPath !== undefined
            ? readFileSync(req.autocorrectXmlPath, "utf8")
            : undefined);

    const extraAutocorrectXmls: string[] = [];
    if (req.extraAutocorrectPaths) {
        for (const p of req.extraAutocorrectPaths) {
            extraAutocorrectXmls.push(readFileSync(p, "utf8"));
        }
    }
    if (req.extraAutocorrectXmls) {
        for (const xml of req.extraAutocorrectXmls) {
            extraAutocorrectXmls.push(xml);
        }
    }

    const t0 = performance.now();
    const opts: CompileDictionaryOptions = {
        dataDir: req.dataDir,
        extraWordlistXmls:
            extraWordlistXmls.length > 0 ? extraWordlistXmls : undefined,
        overrideWordlistXmls:
            overrideWordlistXmls.length > 0 ? overrideWordlistXmls : undefined,
        excludeWordIds:
            req.excludeWordIds && req.excludeWordIds.length > 0
                ? req.excludeWordIds
                : undefined,
        excludeWords:
            req.excludeWords && req.excludeWords.length > 0
                ? req.excludeWords
                : undefined,
        autocorrectXml,
        extraAutocorrectXmls:
            extraAutocorrectXmls.length > 0 ? extraAutocorrectXmls : undefined,
        extraAutocorrectEntries:
            req.extraAutocorrectEntries &&
            req.extraAutocorrectEntries.length > 0
                ? req.extraAutocorrectEntries
                : undefined,
        genLexOptions: {
            sourceid: req.sourceid ?? false,
            ...(req.extraUsage && req.extraUsage.length > 0
                ? { extraUsage: req.extraUsage }
                : {}),
            ...(req.style && req.style.length > 0
                ? { style: req.style }
                : {}),
        },
        includeAutocorrect: req.includeAutocorrect ?? true,
        variant: req.variant,
        description: req.description,
    };
    const compiled = compileFinnishDictionary(opts);

    const outDir = resolve(req.outDir);
    mkdirSync(outDir, { recursive: true });
    const morPath = resolve(outDir, "mor.vfst");
    writeFileSync(morPath, compiled.morVfst);
    const indexPath = resolve(outDir, "index.txt");
    writeFileSync(indexPath, compiled.indexTxt, "utf8");
    let autocorrPath: string | null = null;
    if (compiled.autocorrVfst !== null) {
        autocorrPath = resolve(outDir, "autocorr.vfst");
        writeFileSync(autocorrPath, compiled.autocorrVfst);
    }
    const elapsedMs = Math.round((performance.now() - t0) * 10) / 10;

    return {
        ok: true,
        morPath,
        autocorrPath,
        indexPath,
        morBytes: compiled.morVfst.byteLength,
        stats: compiled.morStats,
        warnings: compiled.warnings,
        elapsedMs,
    };
}

function handleInflect(
    req: ServeInflectRequest,
    tables?: DefaultInflectionTables,
): ServeInflectResponse {
    if (!req.word || !req.wordClasses || req.wordClasses.length === 0) {
        throw new Error("Missing word or wordClasses");
    }
    const resolvedTables =
        tables ?? loadDefaultInflectionTypes(req.dataDir);
    const suggestions = suggestInflections(req.word, req.wordClasses, {
        tables: resolvedTables,
        vowelType: parseVowelTypeOpt(req.vowelType),
        characteristicOnly: req.characteristicOnly ?? false,
    });
    return {
        ok: true,
        word: req.word,
        suggestions,
    };
}

async function runServe(): Promise<void> {
    const tablesByDataDir = new Map<string, DefaultInflectionTables>();
    const getTables = (dataDir?: string): DefaultInflectionTables => {
        const key = resolve(dataDir ?? DEFAULT_DATA_DIR);
        let cached = tablesByDataDir.get(key);
        if (cached === undefined) {
            cached = loadDefaultInflectionTypes(key);
            tablesByDataDir.set(key, cached);
        }
        return cached;
    };

    const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
    for await (const rawLine of rl) {
        const line = rawLine.trim();
        if (line.length === 0) continue;
        let reqId: ServeRequestId | undefined;
        try {
            const req = JSON.parse(line) as ServeRequest;
            reqId = req.id;
            let res: ServeResponse;
            if (req.cmd === "ping") {
                const pingRes: ServePingResponse = {
                    ok: true,
                    pong: true,
                    version: TSOIKKO_FI_VERSION,
                    protocolVersion: SERVE_PROTOCOL_VERSION,
                };
                res = pingRes;
            } else if (req.cmd === "build") {
                res = handleBuild(req);
            } else if (req.cmd === "inflect") {
                res = handleInflect(req, getTables(req.dataDir));
            } else {
                throw new Error(
                    `Unknown command: ${String((req as { cmd?: unknown }).cmd)}`,
                );
            }
            if (reqId !== undefined) res.id = reqId;
            process.stdout.write(JSON.stringify(res) + "\n");
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            const res: ServeErrorResponse = { ok: false, error: message };
            if (reqId !== undefined) res.id = reqId;
            process.stdout.write(JSON.stringify(res) + "\n");
        }
    }
}

async function main(): Promise<void> {
    const args = process.argv.slice(2);
    const cmd = args[0];

    if (!cmd || cmd === "-h" || cmd === "--help") {
        printUsage();
        process.exit(cmd ? 0 : 1);
    }

    if (cmd === "serve") {
        await runServe();
        return;
    }

    if (cmd === "build") {
        const req: ServeBuildRequest = {
            cmd: "build",
            outDir: "",
            extraWordlistPaths: [],
            overrideWordlistPaths: [],
            excludeWordIds: [],
            excludeWords: [],
            extraAutocorrectPaths: [],
            extraUsage: [],
            style: [],
        };
        for (let i = 1; i < args.length; i++) {
            const a = args[i]!;
            if (a === "--out" && i + 1 < args.length) {
                req.outDir = args[++i]!;
            } else if (a === "--data-dir" && i + 1 < args.length) {
                req.dataDir = args[++i]!;
            } else if (a === "--extra-xml" && i + 1 < args.length) {
                req.extraWordlistPaths!.push(args[++i]!);
            } else if (a === "--override-xml" && i + 1 < args.length) {
                req.overrideWordlistPaths!.push(args[++i]!);
            } else if (a === "--exclude-word-id" && i + 1 < args.length) {
                req.excludeWordIds!.push(...splitListArg(args[++i]!));
            } else if (a === "--exclude-word" && i + 1 < args.length) {
                for (const item of splitListArg(args[++i]!)) {
                    req.excludeWords!.push(parseExcludeWordArg(item));
                }
            } else if (a === "--autocorrect-xml" && i + 1 < args.length) {
                req.autocorrectXmlPath = args[++i]!;
            } else if (a === "--extra-autocorrect-xml" && i + 1 < args.length) {
                req.extraAutocorrectPaths!.push(args[++i]!);
            } else if (a === "--extra-usage" && i + 1 < args.length) {
                req.extraUsage!.push(...splitListArg(args[++i]!));
            } else if (a === "--style" && i + 1 < args.length) {
                req.style!.push(...splitListArg(args[++i]!));
            } else if (a === "--sourceid") {
                req.sourceid = true;
            } else if (a === "--no-autocorrect") {
                req.includeAutocorrect = false;
            } else if (a === "--variant" && i + 1 < args.length) {
                req.variant = args[++i]!;
            } else if (a === "--description" && i + 1 < args.length) {
                req.description = args[++i]!;
            } else {
                throw new Error(`Unknown build argument: ${a}`);
            }
        }
        const res = handleBuild(req);
        process.stdout.write(JSON.stringify(res, null, 2) + "\n");
        return;
    }

    if (cmd === "inflect") {
        const req: ServeInflectRequest = {
            cmd: "inflect",
            word: "",
            wordClasses: [],
        };
        for (let i = 1; i < args.length; i++) {
            const a = args[i]!;
            if (a === "--word" && i + 1 < args.length) {
                req.word = args[++i]!;
            } else if (a === "--class" && i + 1 < args.length) {
                req.wordClasses.push(args[++i]!);
            } else if (a === "--data-dir" && i + 1 < args.length) {
                req.dataDir = args[++i]!;
            } else if (a === "--vtype" && i + 1 < args.length) {
                req.vowelType = args[++i]! as ServeVowelType;
            } else if (a === "--characteristic-only") {
                req.characteristicOnly = true;
            } else {
                throw new Error(`Unknown inflect argument: ${a}`);
            }
        }
        const res = handleInflect(req);
        process.stdout.write(JSON.stringify(res, null, 2) + "\n");
        return;
    }

    throw new Error(`Unknown command: ${cmd}`);
}

main().catch((err) => {
    process.stderr.write(
        `${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
});
