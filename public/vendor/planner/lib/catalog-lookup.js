import { fold } from "./fold.js";
import { CATALOG_GUARD } from "../data/catalog-guard.js";
const X_KEYS = [
    "rows",
    "cols",
    "knobs",
    "plinth",
    "doors",
    "shelves",
    "c",
    "m",
    "l",
    "f",
    "seats",
    "arms",
    "legs",
    "attach",
    "shelf",
    "min",
    "round",
    "seatH",
    "chaise",
    "corner",
    "open",
    "sd",
    "drawer",
    "leaves",
    "leaf",
    "under",
    "mats",
    "dtop",
    "rail",
    "slides",
    "n",
    "of",
    "hinge",
    "use",
    "z",
    "basin",
    "hung",
    "uf",
    "ins",
    "blind",
    "inner",
    "u",
    "v",
    "cu",
    "rock",
    "cat",
    "cast",
    "mods",
    "dr",
    "foot",
    "st",
    "low",
    "box",
    "t",
    "mirror",
    "up",
    "us",
    "ah",
    "aw",
    "bk",
    "lg",
    "sdp"
];
const FLAGS = new Set([
    "plinth",
    "shelf",
    "round",
    "open",
    "drawer",
    "dtop",
    "rail",
    "hinge",
    "hung",
    "rock",
    "cast",
    "foot",
    "mirror",
    "us"
]);
const WORDS = new Set([
    "knobs",
    "arms",
    "legs",
    "attach",
    "chaise",
    "corner",
    "under",
    "of",
    "use",
    "z",
    "inner",
    "u",
    "v",
    "cat"
]);
export function encodeX(x) {
    const out = [];
    for (const k of X_KEYS){
        const v = x[k];
        if (v === undefined) continue;
        out.push(`${k}=${typeof v === "boolean" ? v ? 1 : 0 : v}`);
    }
    return out.join(",");
}
export function decodeX(s) {
    const x = {};
    if (!s) return x;
    for (const pair of s.split(",")){
        const [k, v] = pair.split("=");
        x[k] = FLAGS.has(k) ? v === "1" : WORDS.has(k) ? v : Number(v);
    }
    return x;
}
export function encodeRow(r) {
    const cells = [
        r.name,
        r.kind,
        r.variant,
        r.w,
        r.h,
        r.d,
        encodeX(r.x),
        (r.keywords ?? []).join(" "),
        r.slug ?? ""
    ].map(String);
    for (const c of cells)if (/[|\n`\\]|\$\{/.test(c)) throw new Error(`can't store ${JSON.stringify(c)}`);
    while(cells.length && !cells[cells.length - 1])cells.pop();
    return cells.join("|");
}
export function decodeRows(text) {
    const out = [];
    for (const line of text.split("\n")){
        if (!line) continue;
        const [name, kind, variant, w, h, d, x = "", kw = "", slug = ""] = line.split("|");
        out.push({
            name,
            kind: kind,
            variant,
            w: Number(w),
            h: Number(h),
            d: Number(d),
            x: decodeX(x),
            keywords: kw ? kw.split(" ") : undefined,
            slug: slug || undefined
        });
    }
    return out;
}
const guard = new Set(CATALOG_GUARD.split(" "));
export function isGuardedName(word) {
    return guard.has(fold(word).replace(/\s+/g, ""));
}
let names = null;
function nameMap() {
    names ??= import("../data/catalog-names.js").then(({ CATALOG_NAMES })=>{
        const map = new Map();
        for (const line of CATALOG_NAMES.split("\n")){
            if (!line) continue;
            const [n, t = ""] = line.split("|");
            map.set(fold(n), t ? t.split(";") : []);
        }
        return map;
    });
    return names;
}
export async function isCatalogName(name) {
    return (await nameMap()).has(fold(name));
}
export async function catalogTypes(name) {
    return (await nameMap()).get(fold(name)) ?? [];
}
export async function catalogType(name) {
    const map = await nameMap();
    const f = fold(name);
    return (map.get(f) ?? map.get(f.split(" ")[0]) ?? [])[0] ?? null;
}
let items = null;
let loading = null;
export function articleNo(q) {
    const m = q.trim().match(/^s?\s*(\d{3})[\s.\-]*(\d{3})[\s.\-]*(\d{2})$/i);
    if (m) return m[1] + m[2] + m[3];
    const link = q.match(/ikea\.[a-z.]+\/.*\/p\/[^?#\s]*?-s?(\d{8})\b/i);
    return link ? link[1] : null;
}
export function loadArticles() {
    loading ??= import("../data/catalog-items.js").then(({ CATALOG_ITEMS })=>{
        const map = new Map();
        for (const line of CATALOG_ITEMS.split("\n")){
            const [slug, list] = line.split("|");
            if (list) {
                for (const no of list.split(" "))if (!map.has(no)) map.set(no, slug);
            }
        }
        items = map;
    });
    return loading;
}
export function articlesReady() {
    return items !== null;
}
export function articleSlug(no) {
    if (!items) return undefined;
    return items.get(no) ?? null;
}
export function articlesFor(slug) {
    if (!items) return [];
    const out = [];
    for (const [no, s] of items)if (s === slug) out.push(no);
    return out;
}


//# sourceURL=lib/catalog-lookup.ts