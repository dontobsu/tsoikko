/* Copyright 2007 - 2015 Harri Pitkänen (hatapitk@iki.fi)
 * Wire protocol schema for the `tsoikko-fi serve` NDJSON stdio worker.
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

import type { CompiledDictionary, WordMatchRule } from "./compiler.ts";
import type { WordlistWarning } from "./generate-lex.ts";
import type { InflectionSuggestion } from "./inflections.ts";
import type { AutocorrectEntry } from "./xml-wordlist.ts";

/**
 * Wire protocol version spoken by `tsoikko-fi serve`.
 * Incremented on breaking changes to the NDJSON request/response schema.
 */
export const SERVE_PROTOCOL_VERSION = 1;

/** Package version reported by `tsoikko-fi serve` `ping` responses. */
export const TSOIKKO_FI_VERSION = "0.2.0";

export type ServeRequestId = string | number;
export type ServeVowelType = "a" | "ä" | "aä";

/** Health-check and version handshake request. */
export interface ServePingRequest {
    id?: ServeRequestId;
    cmd: "ping";
}

/** Compile Finnish VFST dictionary artifacts (`mor.vfst`, `autocorr.vfst`, `index.txt`) into `outDir`. */
export interface ServeBuildRequest {
    id?: ServeRequestId;
    cmd: "build";
    outDir: string;
    dataDir?: string;
    extraWordlistPaths?: string[];
    extraWordlistXmls?: string[];
    overrideWordlistPaths?: string[];
    overrideWordlistXmls?: string[];
    excludeWordIds?: string[];
    excludeWords?: WordMatchRule[];
    autocorrectXmlPath?: string;
    autocorrectXml?: string;
    extraAutocorrectPaths?: string[];
    extraAutocorrectXmls?: string[];
    extraAutocorrectEntries?: AutocorrectEntry[];
    extraUsage?: string[];
    style?: string[];
    sourceid?: boolean;
    includeAutocorrect?: boolean;
    variant?: string;
    description?: string;
}

/** Suggest Joukahainen inflection classes and preview forms for a word. */
export interface ServeInflectRequest {
    id?: ServeRequestId;
    cmd: "inflect";
    word: string;
    wordClasses: string[];
    dataDir?: string;
    vowelType?: ServeVowelType;
    characteristicOnly?: boolean;
}

/** Union of all NDJSON requests accepted by `tsoikko-fi serve` on stdin. */
export type ServeRequest =
    | ServePingRequest
    | ServeBuildRequest
    | ServeInflectRequest;

/** Response to a `ping` request. */
export interface ServePingResponse {
    id?: ServeRequestId;
    ok: true;
    pong: true;
    version: string;
    protocolVersion: number;
}

/** Response to a `build` request. */
export interface ServeBuildResponse {
    id?: ServeRequestId;
    ok: true;
    morPath: string;
    autocorrPath: string | null;
    indexPath: string;
    morBytes: number;
    stats: CompiledDictionary["morStats"];
    warnings: readonly WordlistWarning[];
    elapsedMs: number;
}

/** Response to an `inflect` request. */
export interface ServeInflectResponse {
    id?: ServeRequestId;
    ok: true;
    word: string;
    suggestions: InflectionSuggestion[];
}

/** Error response returned when a request is malformed or fails. */
export interface ServeErrorResponse {
    id?: ServeRequestId;
    ok: false;
    error: string;
}

/** Union of all NDJSON responses emitted by `tsoikko-fi serve` on stdout. */
export type ServeResponse =
    | ServePingResponse
    | ServeBuildResponse
    | ServeInflectResponse
    | ServeErrorResponse;
