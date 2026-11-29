export function fold(s) {
    return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/×/g, "x").replace(/[^a-z0-9x]+/g, " ").trim();
}


//# sourceURL=lib/fold.ts