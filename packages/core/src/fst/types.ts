/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/fst/Transducer.hpp, src/fst/Transition.hpp).
 * Original Code Copyright (C) 2012 Harri Pitkänen <hatapitk@iki.fi>.
 */

export const FlagOperation = {
    P: 0,
    C: 1,
    U: 2,
    R: 3,
    D: 4,
} as const;

export type FlagOperationValue = (typeof FlagOperation)[keyof typeof FlagOperation];

export interface OpFeatureValue {
    readonly op: FlagOperationValue;
    readonly feature: number;
    readonly value: number;
}

export const FLAG_VALUE_NEUTRAL = 0;
export const FLAG_VALUE_ANY = 1;
export const MAX_LOOP_COUNT = 100000;
export const FINAL_SYMBOL = 0xffff;

export const VFST_COOKIE1 = 0x00013a6e;
export const VFST_COOKIE2 = 0x000351fa;
