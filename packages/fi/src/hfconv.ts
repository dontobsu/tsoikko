/* Copyright 2005 - 2015 Harri Pitkänen (hatapitk@iki.fi)
 * Hannu Väisänen has added some inflection types.
 * Ported to TypeScript from voikko-fi/common/hfconv.py.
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

export const GRADS: ReadonlyArray<readonly [string, string, string]> = [
    ["sw", "tt", "av1"],
    ["sw", "pp", "av1"],
    ["sw", "kk", "av1"],
    ["sw", "mp", "av1"],
    ["sw", "p", "av1"],
    ["sw", "nt", "av1"],
    ["sw", "lt", "av1"],
    ["sw", "rt", "av1"],
    ["sw", "t", "av1"],
    ["sw", "nk", "av1"],
    ["sw", "uku", "av1"],
    ["sw", "yky", "av1"],
    ["ws", "b", "av2"],
    ["ws", "g", "av2"],
    ["ws", "t", "av2"],
    ["ws", "p", "av2"],
    ["ws", "k", "av2"],
    ["ws", "mm", "av2"],
    ["ws", "v", "av2"],
    ["ws", "nn", "av2"],
    ["ws", "ll", "av2"],
    ["ws", "rr", "av2"],
    ["ws", "d", "av2"],
    ["ws", "ng", "av2"],
    ["sw", "k>j", "av3"],
    ["ws", "j>k", "av4"],
    ["sw", "k>", "av5"],
    ["ws", ">k", "av6"],
];

export const SUBST = 1;
export const ADJ = 2;
export const VERB = 3;

export type RawClassRule =
    | readonly [string | null, string, string]
    | readonly [string | null, string, string, readonly number[]];

export type RawClassEntry = readonly [
    string,
    string | null,
    readonly RawClassRule[],
];

export interface CompiledClassRule {
    readonly gradType: string | null;
    readonly pattern: RegExp;
    readonly jatko: string;
    readonly wclasses: readonly number[] | null;
}

export interface CompiledClassEntry {
    readonly infclass: string;
    readonly gradation: string | null;
    readonly rules: readonly CompiledClassRule[];
}

export const MODERN_CLASSMAP: readonly RawClassEntry[] = [
    [
        "valo",
        "sw",
        [
            [null, "(.*)", "valo"],
            ["k>", "(ko)ko", "koko"],
            ["k>", "(.*uo)ko", "ruoko"],
            ["kk", "(.*k)kU", "alku"],
            ["uku", "(.*U)kU", "luku"],
            ["k>", "(..U)kU", "tiuku"],
            ["k>", "(.*)kU", "alku"],
            ["lt", "(.*l)tO", "aalto"],
            ["nt", "(.*n)tO", "anto"],
            ["nt", "(.*n)tU", "lintu"],
            ["nk", "(.*n)kO", "hanko"],
            ["tt", "(.*t)tU", "hattu"],
            ["tt", "(.*t)tO", "liitto"],
            ["nk", "(.*n)kU", "hinku"],
            ["pp", "(.*p)pU", "hoppu"],
            ["rt", "(.*r)tO", "kaarto"],
            ["pp", "(.*p)pO", "kippo"],
            ["mp", "(.*m)pO", "sampo"],
            ["mp", "(.*m)pU", "kumpu"],
            ["t", "(.*)tU", "laatu"],
            ["p", "(.*)pU", "apu"],
            ["p", "(.*)pO", "lepo"],
            ["t", "(.*)tO", "leuto"],
            ["kk", "(.*k)kO", "verkko"],
            ["k>", "(.*h)kO", "vihko"],
            ["k>", "(.*)kO", "verkko"],
        ],
    ],
    [
        "arvelu",
        "sw",
        [
            [null, "(.*Ce[lr])O", "hontelo", [ADJ]],
            [null, "(.*)", "arvelu"],
            ["nk", "(.*n)kO", "alanko"],
            ["nt", "(.*n)tO", "avanto"],
            ["kk", "(.*k)kO", "laatikko"],
            ["tt", "(.*t)tO", "pihatto"],
            ["tt", "(.*t)tU", "raamattu"],
        ],
    ],
    ["autio", "-", [[null, "(.*)", "autio"]]],
    ["kiiski", "-", [[null, "(.*)i", "kiiski"]]],
    ["siisti", "-", [[null, "(.*)i", "siisti"]]],
    [
        "risti",
        "sw",
        [
            [null, "(.*)i", "risti"],
            ["pp", "(pop)pi", "pop"],
            ["pp", "(.*p)pi", "keppi"],
            ["lt", "(.*l)ti", "pelti"],
            ["nk", "(.*n)ki", "renki"],
            ["kk", "(punk)ki", "punk"],
            ["kk", "(.*k)ki", "takki"],
            ["tt", "(.*t)ti", "tatti"],
            ["nt", "(.*n)ti", "tunti"],
            ["p", "(.*)pi", "hupi"],
            ["t", "(.*)ti", "vati"],
            ["k>", "(.*)ki", "takki"],
        ],
    ],
    [
        "paperi",
        "sw",
        [
            [null, "(.*)i", "paperi"],
            ["nt", "(.*n)ti", "hollanti"],
            ["nk", "(.*n)ki", "killinki"],
            ["kk", "(.*k)ki", "kajakki"],
            ["tt", "(.*t)ti", "salaatti"],
            ["pp", "(.*p)pi", "sinappi"],
            ["t", "(.*)ti", "konvehti"],
        ],
    ],
    ["edam", "-", [[null, "(.*C)", "edam"]]],
    [
        "kalsium",
        "-",
        [
            [null, "(.*)i", "fan"],
            [null, "(.*)", "kalsium"],
        ],
    ],
    [
        "lovi",
        "sw",
        [
            [null, "(.*)i", "lovi"],
            ["nk", "(.*n)ki", "hanki"],
            ["pp", "(.*p)pi", "happi"],
            ["mp", "(.*lam)pi", "lampi"],
            ["mp", "(.*m)pi", "sampi"],
            ["kk", "(.*k)ki", "kaikki"],
            ["k>j", "(.*)ki", "kylki"],
            ["t", "(.*lah)ti", "lahti"],
            ["t", "(.*h)ti", "lehti"],
            ["p", "(.*)pi", "siipi"],
            ["k>", "(.*i)ki", "piki"],
            ["k>", "(.*)ki", "kaikki"],
        ],
    ],
    ["toholampi", "-", [[null, "(.*lam)pi", "toholampi"]]],
    ["suksi", "-", [[null, "(.*u)ksi", "suksi"]]],
    ["veli", "-", [[null, "(.*el)i", "veli"]]],
    [
        "nalle",
        "sw",
        [
            [null, "(.*Ce)", "nalle"],
            [null, "(.*Cé)", "nalle"],
            [null, "(.*[iu]e)", "nalle"],
            ["tt", "(.*t)te", "atte"],
            ["pp", "(.*p)pe", "hjerppe"],
            ["kk", "(.*k)ke", "nukke"],
        ],
    ],
    [
        "kala",
        "sw",
        [
            [null, "(.*)A", "kala"],
            ["tt", "(.*t)tA", "aitta"],
            ["nk", "(.*n)kA", "hanka"],
            ["mp", "(.*m)pA", "kampa"],
            ["nt", "(.*n)tA", "kanta"],
            ["pp", "(.*p)pA", "kappa"],
            ["rt", "(.*r)tA", "parta"],
            ["lt", "(.*l)tA", "valta"],
            ["kk", "(.*k)kA", "haka"],
            ["p", "(.*)pA", "napa"],
            ["t", "(.*)tA", "pata"],
            ["k>j", "(.*A)ikA", "aika"],
            ["k>", "(.*AA)kA", "raaka"],
            ["k>", "(.*V)kA", "liika"],
            ["k>", "(.*C)kA", "haka"],
        ],
    ],
    ["nahka", "-", [[null, "(.*)kA", "nahka"]]],
    ["jumala", "-", [[null, "(.*l)A", "jumala"]]],
    [
        "koira",
        "sw",
        [
            [null, "(.*)A", "koira"],
            ["tt", "(.*t)tA", "kenttä"],
            ["nk", "(.*n)kA", "honka"],
            ["mp", "(.*m)pA", "kompa"],
            ["nt", "(.*n)tA", "suunta"],
            ["pp", "(.*p)pA", "tolppa"],
            ["rt", "(.*r)tA", "turta"],
            ["lt", "(.*l)tA", "kulta"],
            ["kk", "(.*k)kA", "hoikka"],
            ["p", "(.*)pA", "huopa"],
            ["t", "(.*)tA", "juhta"],
            ["k>", "(.*i)kA", "ikä"],
            ["k>", "(.*)kA", "hoikka"],
        ],
    ],
    ["ylkä", "-", [[null, "(.*l)kA", "ylkä"]]],
    ["pitkä", "-", [[null, "(.*pi)tkA", "pitkä"]]],
    ["ruoka", "-", [[null, "(.*ru)oka", "ruoka"]]],
    ["poika", "-", [[null, "(.*po)ikA", "poika"]]],
    ["matala", "-", [[null, "(.*C)A", "matala"]]],
    [
        "asema",
        "sw",
        [
            [null, "(.*)A", "asema"],
            ["tt", "(.*t)tA", "opotta"],
            ["nt", "(.*n)tA", "emäntä"],
        ],
    ],
    [
        "kulkija",
        "-",
        [
            [null, "(.*i)jA", "kulkija"],
            [null, "(.*)A", "apila"],
        ],
    ],
    ["video", "-", [[null, "(.*deO)", "video"]]],
    [
        "karahka",
        "sw",
        [
            [null, "(.*)A", "karahka"],
            ["tt", "(.*t)tA", "savotta"],
            ["pp", "(.*p)pA", "ulappa"],
            ["kk", "(.*k)kA", "solakka"],
            ["nt", "(.*n)tA", "veranta"],
        ],
    ],
    ["apaja", "-", [[null, "(.*C)A", "apaja"]]],
    ["peruna", "-", [[null, "(.*C)A", "peruna"]]],
    [
        "korkea",
        "-",
        [
            [null, "(.*C)eA", "korkea"],
            [null, "(.*O)A", "ainoa"],
        ],
    ],
    ["suurempi", "sw", [["mp", "(.*V)mpi", "suurempi"]]],
    [
        "vapaa",
        "-",
        [
            [null, "(.*CA)A", "vapaa"],
            [null, "(.*CO)O", "tienoo"],
            [null, "(.*CU)U", "leikkuu"],
        ],
    ],
    [
        "kamee",
        "-",
        [
            [null, "(.*Ce)e", "kamee"],
            [null, "(.*CA)A", "nugaa"],
            [null, "(.*CO)O", "trikoo"],
            [null, "(.*CU)U", "revyy"],
        ],
    ],
    [
        "pii",
        "-",
        [
            [null, "(.*V)i", "pii"],
            [null, "(.*A)A", "maa"],
            [null, "(.*Ce)e", "tee"],
            [null, "(.*U)U", "puu"],
        ],
    ],
    ["suo", "-", [[null, "(.*C)UO", "suo"]]],
    [
        "askel",
        "ws",
        [
            [null, "(.*VC)", "askel"],
            ["nn", "(.*n)nel", "kannel"],
            ["nn", "(.*n)ner", "kinner"],
            ["nn", "(.*n)nAr", "piennar"],
            ["mm", "(.*m)mel", "ommel"],
            ["ng", "(.*n)ger", "penger"],
            ["d", "(.*)dAr", "udar"],
            ["v", "(.*)vAl", "taival"],
            [">k", "(.*)en", "säen"],
        ],
    ],
    ["rosé", "-", [[null, "(.*V)", "rosé"]]],
    ["spray", "-", [[null, "(.*[ao]y)", "spray"]]],
    ["parfait", "-", [[null, "(.*)", "parfait"]]],
    ["huuli", "-", [[null, "(.*C)i", "tuohi"]]],
    ["meri", "-", [[null, "(.*er)i", "meri"]]],
    ["tuohi", "-", [[null, "(.*C)i", "lohi"]]],
    ["niemi", "-", [[null, "(.*V)mi", "niemi"]]],
    ["pieni", "-", [[null, "(.*n)i", "pieni"]]],
    ["lumi", "-", [[null, "(.*V)mi", "lumi"]]],
    ["susi", "-", [[null, "(.*V)si", "susi"]]],
    ["tosi", "-", [[null, "(.*V)si", "tosi"]]],
    [
        "kansi",
        "-",
        [
            [null, "(.*n)si", "kansi"],
            [null, "(.*r)si", "hirsi"],
            [null, "(.*l)si", "jälsi"],
        ],
    ],
    [
        "sisar",
        "ws",
        [
            [null, "(.*CVC)", "sisar"],
            ["t", "(.*t)Ar", "tytär"],
            [">k", "(.*i)en", "ien"],
        ],
    ],
    ["hapan", "-", [[null, "(.*p)An", "hapan"]]],
    [
        "uistin",
        "ws",
        [
            [null, "(.*[iaä])n", "uistin"],
            ["nn", "(.*n)nin", "vaimennin"],
            ["ll", "(.*l)lin", "sivellin"],
            ["rr", "(.*r)rin", "kiharrin"],
            ["rr", "(.*r)rOin", "kerroin"],
            ["d", "(.*)din", "kaadin"],
            ["v", "(.*)vin", "kaavin"],
            ["t", "(.*t)in", "suodatin"],
            ["k", "(.*k)in", "puin"],
            ["j>k", "(.*l)jin", "poljin"],
            [">k", "(.*)in", "puin"],
        ],
    ],
    ["laidun", "-", [[null, "(.*)dUn", "laidun"]]],
    [
        "onneton",
        "ws",
        [
            [null, "(.*t)On", "alaston"],
            ["t", "(.*t)On", "onneton"],
        ],
    ],
    ["lämmin", "-", [[null, "(.*m)min", "lämmin"]]],
    ["vasen", "-", [[null, "(.*e)n", "vasen"]]],
    ["sisin", "", [[null, "(.*)in", "pahin"]]],
    ["nainen", "-", [[null, "(.*)nen", "nainen"]]],
    ["vastaus", "-", [[null, "(.*V)s", "vastaus"]]],
    [
        "kalleus",
        "-",
        [
            [null, "(.*VU)s", "kalleus"],
            [null, "(.*vU)s", "kalleus"],
        ],
    ],
    ["kaunis", "-", [[null, "(.*C)is", "kaunis"]]],
    ["autuas", "-", [[null, "(.*U)As", "autuas"]]],
    ["laupias", "-", [[null, "(.*p)iAs", "laupias"]]],
    [
        "vieras",
        "ws",
        [
            [null, "(.*[lmr]i[aä])s", "antelias"],
            [null, "(.*il[aä])s", "antelias"],
            [null, "(.*A)s", "vieras"],
            [null, "(.*)is", "kauris"],
            [null, "(.*e)s", "kirves"],
            ["nn", "(.*n)nAs", "kinnas"],
            ["ll", "(.*l)lAs", "allas"],
            ["rr", "(.*r)rAs", "harras"],
            ["mm", "(.*m)mAs", "hammas"],
            ["ng", "(.*n)gAs", "kangas"],
            ["k", "(.*k)As", "avokas", [SUBST]],
            ["k", "(.*k)As", "vilkas", [ADJ]],
            ["p", "(.*p)As", "saapas"],
            ["d", "(.*)dAs", "ahdas"],
            ["v", "(.*)vAs", "varvas"],
            ["t", "(.*t)As", "ratas"],
            ["t", "(.*t)is", "altis"],
            [">k", "(.*)As", "varas"],
            [">k", "(.*)is", "ruis"],
            [">k", "(.*)es", "ies"],
        ],
    ],
    [
        "iäkäs",
        "ws",
        [
            ["k", "(.*k)As", "iäkäs", [ADJ]],
            ["k", "(.*k)As", "asiakas", [SUBST]],
        ],
    ],
    ["ohut", "-", [[null, "(.*CU)t", "airut"]]],
    ["kevät", "-", [[null, "(.*A)t", "kevät"]]],
    ["mies", "-", [[null, "(.*mie)s", "mies"]]],
    ["kuollut", "-", [[null, "(.*C)Ut", "kuollut"]]],
    [
        "hame",
        "ws",
        [
            [null, "(.*e)", "hame"],
            ["nn", "(.*n)ne", "enne"],
            ["ll", "(.*l)le", "helle"],
            ["rr", "(.*r)re", "kierre"],
            ["mm", "(.*m)me", "lumme"],
            ["j>k", "(.*C)je", "lahje"],
            ["p", "(.*p)e", "lape"],
            ["d", "(.*)de", "sade"],
            ["v", "(.*)ve", "taive"],
            ["k", "(.*k)e", "tarvike"],
            [">k", "(.*V)e", "tarvike"],
            [">k", "(.*h)e", "tarvike"],
            ["t", "(.*Vt)e", "vaate"],
            ["t", "(.*lt)e", "vaate"],
            ["t", "(.*rt)e", "vaate"],
        ],
    ],
    ["alkeet", "-", [[null, "(.*ke)et", "alkeet"]]],
    ["tie", "-", [[null, "(.*t)ie", "tie"]]],
    ["lapsi", "-", [[null, "(.*)psi", "lapsi"]]],
    ["hapsi", "-", [[null, "(.*)psi", "hapsi"]]],
    ["loppu", "-", [[null, "(.*)", "loppu"]]],
    ["veitsi", "-", [[null, "(.*)tsi", "veitsi"]]],
    ["kantaja", "-", [[null, "(.*j)A", "kantaja"]]],
    ["koiras", "-", [[null, "(.*)s", "koiras"]]],
    // Verbs
    [
        "punoa",
        "sw",
        [
            [null, "(.*)A", "punoa"],
            ["mp", "(.*m)pUA", "ampua"],
            ["mp", "(.*m)pOA", "tempoa"],
            ["tt", "(.*t)tUA", "asettua"],
            ["tt", "(.*t)tOA", "viittoa"],
            ["kk", "(.*k)kOA", "aikoa"],
            ["kk", "(.*k)kUA", "kiekua"],
            ["pp", "(.*p)pOA", "harppoa"],
            ["pp", "(.*p)pUA", "kieppua"],
            ["nt", "(.*n)tUA", "jakaantua"],
            ["rt", "(.*r)tOA", "kertoa"],
            ["rt", "(.*r)tUA", "kumartua"],
            ["nk", "(.*n)kUA", "mankua"],
            ["nk", "(.*n)kOA", "penkoa"],
            ["lt", "(.*l)tUA", "paleltua"],
            ["t", "(.*)tUA", "kaatua"],
            ["t", "(.*)tOA", "tahtoa"],
            ["p", "(.*)pOA", "leipoa"],
            ["p", "(.*)pUA", "saapua"],
            ["k>", "(.*U)kUA", "liukua"],
            ["k>", "(.*)kOA", "aikoa"],
            ["k>", "(.*)kUA", "kiekua"],
        ],
    ],
    [
        "aavistaa",
        "sw",
        [
            [null, "(.*t)AA", "aavistaa"],
            ["rt", "(.*r)tAA", "longertaa"],
            ["tt", "(.*t)tAA", "alittaa"],
            ["t", "(.*h)tAA", "astahtaa"],
        ],
    ],
    ["hidastaa", "-", [[null, "(.*t)AA", "hidastaa"]]],
    ["heittää", "sw", [["tt", "(.*t)tAA", "heittää"]]],
    ["muistaa", "-", [[null, "(.*C)AA", "muistaa"]]],
    [
        "inttää",
        "sw",
        [
            ["tt", "(.*t)tAA", "inttää"],
            ["t", "(.*)tAA", "itää"],
        ],
    ],
    [
        "sulaa",
        "sw",
        [
            [null, "(.*C)AA", "sulaa"],
            ["nt", "(.*n)tAA", "kyntää1"],
            ["tt", "(.*t)tAA", "autioittaa"],
            ["t", "(.*)tAA", "kulahtaa"],
            ["k>", "(.*C)kAA", "purkaa"],
        ],
    ],
    [
        "hohtaa",
        "sw",
        [
            ["tt", "(.*t)tAA", "jättää"],
            ["nt", "(.*n)tAA", "kyntää2"],
            ["t", "(.*)tAA", "hohtaa"],
        ],
    ],
    ["hujahtaa", "sw", [["t", "(.*V)htAA", "hujahtaa"]]],
    [
        "kirjoittaa",
        "sw",
        [
            ["tt", "(.*V)ittAA", "kirjoittaa"],
            ["tt", "(.*V)ttAA", "ammottaa"],
        ],
    ],
    ["loistaa", "-", [[null, "(.*C)AA", "loistaa"]]],
    [
        "vuotaa",
        "sw",
        [
            ["lt", "(.*Vl)tAA", "puoltaa"],
            ["rt", "(.*Vr)tAA", "juurtaa"],
            ["nt", "(.*Vn)tAA", "saksantaa"],
            ["t", "(.*V)tAA", "vuotaa"],
        ],
    ],
    [
        "huutaa",
        "sw",
        [
            ["nt", "(.*Vn)tAA", "alentaa"],
            ["t", "(.*V)tAA", "huutaa"],
        ],
    ],
    [
        "sukeltaa",
        "sw",
        [
            ["lt", "(.*Vl)tAA", "sukeltaa"],
            ["rt", "(.*Vr)tAA", "musertaa"],
            ["nt", "(.*Vn)tAA", "jäykentää"],
        ],
    ],
    [
        "paleltaa",
        "sw",
        [
            ["lt", "(.*Vl)tAA", "paleltaa"],
            ["nt", "(.*Vn)tAA", "nuotintaa"],
        ],
    ],
    ["murtaa", "sw", [["rt", "(.*Vr)tAA", "murtaa"]]],
    [
        "juontaa",
        "sw",
        [
            ["nt", "(.*Vn)tAA", "juontaa"],
            ["rt", "(.*Vr)tAA", "pyörtää"],
        ],
    ],
    ["pahentaa", "sw", [["nt", "(.*Vn)tAA", "pahentaa"]]],
    [
        "kaivaa",
        "sw",
        [
            [null, "(.*C)AA", "kaivaa"],
            ["nt", "(.*n)tAA", "antaa"],
            ["pp", "(.*p)pAA", "lappaa"],
            ["tt", "(.*t)tAA", "saattaa"],
            ["kk", "(.*k)kAA", "jakaa"],
            ["k>", "(.*)kAA", "jakaa"],
            ["t", "(.*)tAA", "raataa"],
        ],
    ],
    ["kaikaa", "-", [[null, "(.*C)AA", "kapsaa"]]],
    [
        "soutaa",
        "sw",
        [
            ["lt", "(.*l)tAA", "yltää"],
            ["nt", "(.*n)tAA", "entää"],
            ["t", "(.*)tAA", "soutaa"],
        ],
    ],
    ["saartaa", "-", [[null, "(.*r)tAA", "saartaa"]]],
    [
        "laskea",
        "sw",
        [
            [null, "(.*C)eA", "laskea"],
            ["nk", "(.*n)keA", "tunkea"],
            ["t", "(.*)teA", "kutea"],
            ["kk", "(.*k)keA", "hakea"],
            ["p", "(.*)peA", "rypeä"],
            ["k>j", "(.*)keA", "polkea"],
            ["k>", "(.*)keA", "hakea"],
        ],
    ],
    ["tuntea", "sw", [["nt", "(.*tUn)teA", "tuntea"]]],
    ["lähteä", "sw", [["t", "(.*lA)hteA", "lähteä"]]],
    [
        "sallia",
        "sw",
        [
            [null, "(.*C)iA", "sallia"],
            ["nk", "(.*n)kiA", "onkia"],
            ["mp", "(.*m)piA", "empiä"],
            ["nt", "(.*n)tiA", "kontia"],
            ["pp", "(.*p)piA", "oppia"],
            ["kk", "(.*k)kiA", "loikkia"],
            ["tt", "(.*t)tiA", "sättiä"],
            ["t", "(.*)tiA", "laatia"],
            ["p", "(.*)piA", "kaapia"],
            ["k>j", "(.*)kiA", "hylkiä"],
            ["k>", "(.*i)kiA", "poikia"],
            ["k>", "(.*)kiA", "loikkia"],
        ],
    ],
    ["voida", "ws", [["t", "(.*)idA", "voida"]]],
    ["käydä", null, [[null, "(.*)UdA", "käydä"]]],
    ["kanavoida", "ws", [["t", "(.*O)idA", "kanavoida"]]],
    [
        "saada",
        "-",
        [
            [null, "(.*CA)AdA", "saada"],
            [null, "(.*CU)UdA", "myydä"],
        ],
    ],
    [
        "juoda",
        "-",
        [
            [null, "(.*C)UOdA", "juoda"],
            [null, "(.*C)iedA", "viedä"],
        ],
    ],
    [
        "nuolaista",
        "ws",
        [
            [null, "(CAis)tA", "nousta"],
            [null, "(.*CA)istA", "nuolaista"],
            [null, "(.*C)istA", "kalista"],
            [null, "(.*s)tA", "nousta"],
            ["v", "(.*)vistA", "vavista"],
            ["ng", "(.*n)gAistA", "rangaista"],
        ],
    ],
    ["mennä", "-", [[null, "(.*n)nA", "mennä"]]],
    ["purra", "-", [[null, "(.*r)rA", "purra"]]],
    [
        "katsella",
        "ws",
        [
            [null, "(.*Ael)lA", "arvailla"],
            [null, "(.*el)lA", "katsella"],
            [null, "(.*eil)lA", "katsella"],
            [null, "(.*Vil)lA", "arvailla"],
            [null, "(.*il)lA", "katsella"],
            [null, "(.*Ol)lA", "tulla"],
            [null, "(.*Ul)lA", "tulla"],
            ["mm", "(.*m)mellA", "ommella"],
            ["rr", "(.*r)rellA", "askarrella"],
            ["nn", "(.*n)nellA", "pienennellä"],
            ["ll", "(.*l)lellA", "takellella"],
            ["k", "(.*k)ellA", "nakella"],
            ["t", "(.*t)ellA", "aatella"],
            ["p", "(.*p)ellA", "tapella"],
            ["d", "(.*)dellA", "kohdella"],
            [">k", "(.*)ellA", "nakella"],
        ],
    ],
    ["haravoida", "ws", [["t", "(.*O)idA", "haravoida"]]],
    ["valita", "-", [[null, "(.*i)tA", "valita"]]],
    ["saneerata", "-", [[null, "(.*C)AtA", "saneerata"]]],
    [
        "aleta",
        "ws",
        [
            [null, "(.*CV)tA", "aleta"],
            ["mm", "(.*m)metA", "lämmetä"],
            ["t", "(.*t)OtA", "loitota"],
            ["p", "(.*p)AtA", "hapata"],
            ["p", "(.*p)etA", "suipeta"],
            ["k", "(.*k)etA", "vaieta"],
            ["d", "(.*)detA", "edetä"],
            ["d", "(.*)dOtA", "leudota"],
            ["d", "(.*)dAtA", "mädätä"],
            ["v", "(.*)vetA", "kaveta"],
            ["j>k", "(.*)jetA", "tarjeta"],
            [">k", "(.*)OtA", "ulota"],
            [">k", "(.*)AtA", "erata"],
            [">k", "(.*)etA", "vaieta"],
        ],
    ],
    [
        "haluta",
        "ws",
        [
            [null, "(.*V)tA", "haluta"],
            ["ll", "(.*l)litA", "hellitä"],
            ["mm", "(.*m)mitA", "lämmitä"],
            ["t", "(.*t)OtA", "peitota"],
            ["p", "(.*p)UtA", "silputa"],
            ["v", "(.*)vUtA", "vivuta"],
            [">k", "(.*)itA", "keritä"],
        ],
    ],
    [
        "juoruta",
        "ws",
        [
            [null, "(.*U)tA", "juoruta"],
            ["mm", "(.*m)mUtA", "kummuta"],
            ["t", "(.*t)UtA", "luututa"],
            ["p", "(.*p)UtA", "ryöpytä"],
            ["k", "(.*k)UtA", "takuta"],
            ["v", "(.*)vUtA", "kavuta"],
        ],
    ],
    [
        "salata",
        "ws",
        [
            [null, "(.*)AtA", "salata"],
            ["ng", "(.*n)gAtA", "hangata"],
            ["mm", "(.*m)mAtA", "kammata"],
            ["rr", "(.*r)rAtA", "kerrata"],
            ["nn", "(.*n)nAtA", "suunnata"],
            ["ll", "(.*l)lAtA", "vallata"],
            ["b", "(.*b)AtA", "lobata"],
            ["g", "(.*g)AtA", "digata"],
            ["v", "(.*)vAtA", "kelvata"],
            ["t", "(.*t)AtA", "kuitata"],
            ["d", "(.*)dAtA", "ladata"],
            ["j>k", "(.*)jAtA", "peljätä"],
            ["k", "(.*k)AtA", "pakata"],
            ["p", "(.*p)AtA", "pompata"],
            [">k", "(.*)AtA", "taata"],
        ],
    ],
    [
        "katketa",
        "ws",
        [
            [null, "(.*[oeU])tA", "katketa"],
            ["mm", "(.*m)metA", "kammeta"],
            ["ng", "(.*n)getA", "langeta"],
            ["t", "(.*t)OtA", "lotota"],
            ["k", "(.*k)etA", "poiketa"],
            ["v", "(.*)vetA", "ruveta"],
            ["d", "(.*)detA", "todeta"],
            ["j>k", "(.*)jetA", "lohjeta"],
            [">k", "(.*)OtA", "saota"],
            [">k", "(.*)etA", "poiketa"],
            ["ll", "(.*l)lOtA", "aallota"],
        ],
    ],
    [
        "kohota",
        "ws",
        [
            [null, "(.*[OU])tA", "kohota"],
            ["rr", "(.*r)rOtA", "irrota"],
            ["mm", "(.*m)mOtA", "kimmota"],
            ["ng", "(.*n)gOtA", "lingota"],
            ["t", "(.*t)OtA", "netota"],
            ["p", "(.*p)OtA", "upota"],
            ["v", "(.*r)vOtA", "turvota"],
            ["k", "(.*Vk)OtA", "laota"],
            ["k", "(.*Vk)UtA", "takuta"],
            ["d", "(.*)dOtA", "kadota"],
            [">k", "(.*)OtA", "laota"],
        ],
    ],
    ["kihistä", "-", [[null, "(.*C)istA", "kihistä"]]],
    ["kitistä", "-", [[null, "(.*C)istA", "kitistä"]]],
    ["taitaa", "-", [[null, "(.*)tAA", "taitaa"]]],
    ["juosta", "-", [[null, "(.*V)stA", "juosta"]]],
    ["nähdä", "-", [[null, "(.*)hdA", "nähdä"]]],
    ["kevetä", "-", [[null, "(.*)vetA", "kevetä"]]],
    ["haastaa", "-", [[null, "(.*C)AA", "haastaa"]]],
    ["antautua", "-", [[null, "(.*)tUA", "antautua"]]],
];

export function compileClassmapREs(
    inputClassmap: readonly RawClassEntry[] = MODERN_CLASSMAP,
): CompiledClassEntry[] {
    const outputClassmap: CompiledClassEntry[] = [];
    for (const [infclass, gradation, rawRules] of inputClassmap) {
        const rules: CompiledClassRule[] = [];
        for (const rawRule of rawRules) {
            const pattern = rawRule[1]
                .replaceAll("V", "(?:a|á|e|i|o|u|y|ä|ö|é)")
                .replaceAll("C", "(?:b|c|d|f|g|h|j|k|l|m|n|p|q|r|s|t|v|w|x|y|z|š|ž)")
                .replaceAll("A", "(?:a|ä)")
                .replaceAll("O", "(?:o|ö)")
                .replaceAll("U", "(?:u|y)");
            const regExp = new RegExp(`^${pattern}$`, "i");
            rules.push({
                gradType: rawRule[0],
                pattern: regExp,
                jatko: rawRule[2],
                wclasses: rawRule.length === 4 ? rawRule[3] : null,
            });
        }
        outputClassmap.push({ infclass, gradation, rules });
    }
    return outputClassmap;
}

export function matchRe(str: string, regExp: RegExp): string | null {
    const m = regExp.exec(str);
    return m === null ? null : (m[1] ?? null);
}
