import { PlanBuilder } from "./builder.js";
import { buildShelf } from "./shelf.js";
import { buildDrawers } from "./drawers.js";
import { buildTable } from "./table.js";
import { buildBed } from "./bed.js";
import { buildCabinet } from "./cabinet.js";
import { buildSeat } from "./seat.js";
import { buildSofa } from "./sofa.js";
import { buildCustom } from "./custom.js";
import { buildRow } from "./row.js";
import { buildUnits } from "./units.js";
import { FAMILIES } from "./families/index.js";
import { familyOf } from "./families/family.js";
const cache = new Map();
export function buildPlan(spec) {
    const key = JSON.stringify(spec);
    const hit = cache.get(key);
    if (hit) return hit;
    const b = new PlanBuilder(spec);
    if (spec.row && familyRow(b, spec)) {} else if (spec.row?.units) buildUnits(b, spec, buildOne);
    else if (spec.row) buildRow(b, spec, buildOne);
    else buildOne(b, spec);
    const plan = b.build();
    cache.set(key, plan);
    return plan;
}
const byName = new Map();
for (const f of FAMILIES)if (f?.names) for (const n of f.names)byName.set(n, [
    ...byName.get(n) ?? [],
    f
]);
function familyRow(b, spec) {
    for (const f of byName.get(familyOf(spec)) ?? [])if (f.row?.(b, spec)) return true;
    return false;
}
function buildFamily(b, spec) {
    if (spec.archetype === "custom") return false;
    for (const f of byName.get(familyOf(spec)) ?? []){
        if (f.build?.(b, spec)) return true;
        const custom = f.recipe?.(spec);
        if (custom) {
            buildCustom(b, {
                ...spec,
                custom
            });
            return true;
        }
    }
    return false;
}
function buildOne(b, spec) {
    if (buildFamily(b, spec)) return;
    switch(spec.archetype){
        case "shelf":
            return buildShelf(b, spec);
        case "drawers":
            return buildDrawers(b, spec);
        case "table":
            return buildTable(b, spec);
        case "bed":
            return buildBed(b, spec);
        case "cabinet":
            return buildCabinet(b, spec);
        case "seat":
            return buildSeat(b, spec);
        case "sofa":
            return buildSofa(b, spec);
        case "custom":
            return buildCustom(b, spec);
    }
}


//# sourceURL=lib/plan/index.ts