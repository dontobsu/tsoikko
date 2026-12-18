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
} from "./compiler.ts";
import {
    type DefaultInflectionTables,
    loadDefaultInflectionTypes,
    suggestInflections,
} from "./inflections.ts";
import { VowelType, type VowelTypeValue } from "./voikkoutils.ts";

interface WorkerRequest {
    id?: string | number;
    cmd: "build" | "inflect" | "ping";
    dataDir?: string;
    outDir?: string;
    extraWordlistPaths?: string[];
    extraWordlistXmls?: string[];
    extraUsage?: string[];
    style?: string[];
    sourceid?: boolean;
    includeAutocorrect?: boolean;
    variant?: string;
    description?: string;
    word?: string;
    wordClasses?: string[];
    vowelType?: "a" | "ä" | "aä";
    characteristicOnly?: boolean;
}

function splitListArg(value: string): string[] {
    return value
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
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
            "  build   --out <dir> [--data-dir <dir>] [--extra-xml <path>]... [--style <list>]... [--extra-usage <list>]... [--sourceid] [--no-autocorrect] [--variant <name>] [--description <text>]",
            "  inflect --word <word> --class <wclass> [--class <wclass>...] [--data-dir <dir>] [--characteristic-only] [--vtype a|ä|aä]",
            "  serve   Persistent NDJSON worker reading JSON commands from stdin and writing responses to stdout",
            "",
        ].join("\n"),
    );
}

function handleBuild(req: WorkerRequest): Record<string, unknown> {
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

    const t0 = performance.now();
    const opts: CompileDictionaryOptions = {
        dataDir: req.dataDir,
        extraWordlistXmls:
            extraWordlistXmls.length > 0 ? extraWordlistXmls : undefined,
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
    req: WorkerRequest,
    tables?: DefaultInflectionTables,
): Record<string, unknown> {
    if (!req.word || !req.wordClasses || req.wordClasses.length === 0) {
        throw new Error("Missing word or wordClasses");
    }
    const resolvedTables =
        req.dataDir !== undefined
            ? loadDefaultInflectionTypes(req.dataDir)
            : tables;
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
    let tables: DefaultInflectionTables | undefined;
    const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
    for await (const rawLine of rl) {
        const line = rawLine.trim();
        if (line.length === 0) continue;
        let reqId: string | number | undefined;
        try {
            const req = JSON.parse(line) as WorkerRequest;
            reqId = req.id;
            let res: Record<string, unknown>;
            if (req.cmd === "ping") {
                res = { ok: true, pong: true };
            } else if (req.cmd === "build") {
                res = handleBuild(req);
            } else if (req.cmd === "inflect") {
                if (tables === undefined) {
                    tables = loadDefaultInflectionTypes();
                }
                res = handleInflect(req, tables);
            } else {
                throw new Error(`Unknown command: ${String((req as { cmd?: unknown }).cmd)}`);
            }
            if (reqId !== undefined) res.id = reqId;
            process.stdout.write(JSON.stringify(res) + "\n");
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            const res: Record<string, unknown> = { ok: false, error: message };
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
        const req: WorkerRequest = {
            cmd: "build",
            extraWordlistPaths: [],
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
        const req: WorkerRequest = {
            cmd: "inflect",
            wordClasses: [],
        };
        for (let i = 1; i < args.length; i++) {
            const a = args[i]!;
            if (a === "--word" && i + 1 < args.length) {
                req.word = args[++i]!;
            } else if (a === "--class" && i + 1 < args.length) {
                req.wordClasses!.push(args[++i]!);
            } else if (a === "--data-dir" && i + 1 < args.length) {
                req.dataDir = args[++i]!;
            } else if (a === "--vtype" && i + 1 < args.length) {
                req.vowelType = args[++i]! as "a" | "ä" | "aä";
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
