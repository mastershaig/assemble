import { rotate, toLocal, unrotate } from "./math.js";
const LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ";
export const HW = {
    dowel: {
        kind: "dowel",
        len: 30,
        dia: 8
    },
    camScrew: {
        kind: "camScrew",
        len: 34,
        dia: 7
    },
    cam: {
        kind: "cam",
        len: 13,
        dia: 15
    },
    screwS: {
        kind: "screw",
        len: 14,
        dia: 3.5
    },
    screwM: {
        kind: "screw",
        len: 30,
        dia: 4
    },
    screwL: {
        kind: "screw",
        len: 50,
        dia: 5
    },
    nail: {
        kind: "nail",
        len: 20,
        dia: 1.6
    },
    pin: {
        kind: "pin",
        len: 16,
        dia: 5
    },
    legScrew: {
        kind: "legScrew",
        len: 70,
        dia: 8
    },
    boltS: {
        kind: "bolt",
        len: 40,
        dia: 6
    },
    boltL: {
        kind: "bolt",
        len: 70,
        dia: 6
    },
    plate: {
        kind: "plate",
        len: 80,
        dia: 80
    },
    bracket: {
        kind: "bracket",
        len: 60,
        dia: 40
    },
    knob: {
        kind: "knob",
        len: 25,
        dia: 30
    },
    handle: {
        kind: "handle",
        len: 128,
        dia: 12
    },
    hinge: {
        kind: "hinge",
        len: 50,
        dia: 35
    },
    glide: {
        kind: "glide",
        len: 4,
        dia: 20
    },
    wallScrew: {
        kind: "screw",
        len: 50,
        dia: 5,
        notIncluded: true
    },
    plug: {
        kind: "plug",
        len: 35,
        dia: 8,
        notIncluded: true
    },
    castor: {
        kind: "castor",
        len: 58,
        dia: 50
    },
    gasLift: {
        kind: "gasLift",
        len: 200,
        dia: 50
    },
    connector: {
        kind: "connector",
        len: 120,
        dia: 30
    },
    roller: {
        kind: "roller",
        len: 44,
        dia: 26
    },
    flatHinge: {
        kind: "flatHinge",
        len: 60,
        dia: 34
    },
    hook: {
        kind: "hook",
        len: 55,
        dia: 22
    },
    runner: {
        kind: "runner",
        len: 400,
        dia: 40
    },
    clip: {
        kind: "clip",
        len: 12,
        dia: 10
    },
    strap: {
        kind: "strap",
        len: 110,
        dia: 20
    },
    nut: {
        kind: "nut",
        len: 5,
        dia: 6
    },
    washer: {
        kind: "washer",
        len: 1.5,
        dia: 16
    },
    stud: {
        kind: "stud",
        len: 22,
        dia: 8
    },
    clamp: {
        kind: "clamp",
        len: 44,
        dia: 18
    },
    angle: {
        kind: "angle",
        len: 30,
        dia: 24
    },
    foot: {
        kind: "foot",
        len: 30,
        dia: 32
    },
    cap: {
        kind: "cap",
        len: 2,
        dia: 14
    },
    spacer: {
        kind: "spacer",
        len: 20,
        dia: 16
    }
};
const HW_NAMES = {
    dowel: "Wooden dowel",
    camScrew: "Cam bolt",
    cam: "Cam lock",
    screw: "Screw",
    nail: "Nail",
    pin: "Shelf pin",
    legScrew: "Leg bolt",
    bolt: "Allen bolt",
    plate: "Leg plate",
    bracket: "Wall bracket",
    runner: "Drawer runner",
    knob: "Knob",
    handle: "Handle",
    hinge: "Hinge",
    glide: "Felt pad",
    plug: "Wall plug",
    castor: "Castor",
    gasLift: "Gas lift",
    connector: "Connector",
    roller: "Door roller",
    flatHinge: "Flat hinge",
    hook: "Hook",
    clip: "Plastic clip",
    strap: "Wall strap",
    nut: "Nut",
    washer: "Washer",
    stud: "Stud",
    clamp: "Clamp",
    angle: "Angle bracket",
    foot: "Foot",
    cap: "Cover cap",
    spacer: "Wall spacer"
};
export function defOf(ht) {
    return {
        kind: ht.kind,
        len: ht.len,
        dia: ht.dia,
        notIncluded: ht.notIncluded,
        ...ht.name !== HW_NAMES[ht.kind] ? {
            name: ht.name
        } : {}
    };
}
export function hwSpecText(kind, len, dia) {
    switch(kind){
        case "dowel":
        case "screw":
        case "nail":
        case "legScrew":
        case "bolt":
        case "plug":
            return `${dia} × ${len} mm`;
        case "camScrew":
            return `${len} mm`;
        case "cam":
            return `${dia} mm`;
        case "pin":
            return `${dia} mm`;
        case "runner":
            return `${len} mm`;
        case "handle":
            return `${len} mm`;
        case "nut":
        case "washer":
            return `${dia} mm`;
        case "stud":
            return `${dia} × ${len} mm`;
        default:
            return "";
    }
}
const DUR = {
    part: 0.95,
    hw: 0.6
};
export class PlanBuilder {
    spec;
    parts = [];
    hw = new Map();
    items = [];
    map = new Map();
    steps = [];
    n = 0;
    t = 0;
    end = 0;
    gap = 0;
    cur = null;
    constructor(spec){
        this.spec = spec;
    }
    part(name, size, o = {}) {
        const id = "p" + this.parts.length;
        this.parts.push({
            id,
            label: o.label ?? "",
            name,
            size,
            shape: o.shape ?? "box",
            material: o.material ?? "board",
            qty: 0,
            extra: o.extra
        });
        return id;
    }
    compound(name, pieces, o = {}) {
        const lo = [
            Infinity,
            Infinity,
            Infinity
        ], hi = [
            -Infinity,
            -Infinity,
            -Infinity
        ];
        for (const p of pieces){
            const [sx, sy, sz] = p.size;
            for (const a of [
                -1,
                1
            ])for (const b of [
                -1,
                1
            ])for (const c of [
                -1,
                1
            ]){
                const v = rotate([
                    a * sx / 2,
                    b * sy / 2,
                    c * sz / 2
                ], p.rot ?? [
                    0,
                    0,
                    0
                ]);
                for(let i = 0; i < 3; i++){
                    lo[i] = Math.min(lo[i], p.pos[i] + v[i]);
                    hi[i] = Math.max(hi[i], p.pos[i] + v[i]);
                }
            }
        }
        const r = (n)=>Math.round(n * 10) / 10;
        const mid = [
            r((lo[0] + hi[0]) / 2),
            r((lo[1] + hi[1]) / 2),
            r((lo[2] + hi[2]) / 2)
        ];
        const type = this.part(name, [
            r(hi[0] - lo[0]),
            r(hi[1] - lo[1]),
            r(hi[2] - lo[2])
        ], {
            material: o.material,
            extra: o.extra
        });
        this.parts[this.parts.length - 1].pieces = pieces.map((p)=>({
                ...p,
                pos: [
                    r(p.pos[0] - mid[0]),
                    r(p.pos[1] - mid[1]),
                    r(p.pos[2] - mid[2])
                ]
            }));
        return {
            type,
            mid
        };
    }
    place(ref, pos, rot = [
        0,
        0,
        0
    ]) {
        const key = "i" + this.n++;
        const it = {
            key,
            kind: "part",
            ref,
            final: {
                pos,
                rot
            },
            states: [],
            holes: []
        };
        this.items.push(it);
        this.map.set(key, it);
        return key;
    }
    partItem(key) {
        const it = this.map.get(key);
        if (!it || it.kind !== "part") throw new Error("not a part " + key);
        return it;
    }
    hole(key, at, n, r) {
        const it = this.partItem(key);
        it.holes.push({
            p: toLocal(at, it.final.pos, it.final.rot),
            n: unrotate(n, it.final.rot),
            r
        });
    }
    hwType(def) {
        const id = `${def.kind}-${def.len}-${def.dia}${def.notIncluded ? "-x" : ""}${def.name ? "-" + def.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") : ""}`;
        if (!this.hw.has(id)) {
            this.hw.set(id, {
                id,
                kind: def.kind,
                name: def.name ?? HW_NAMES[def.kind],
                spec: hwSpecText(def.kind, def.len, def.dia),
                len: def.len,
                dia: def.dia,
                qty: 0,
                notIncluded: def.notIncluded
            });
        }
        return id;
    }
    step(def, body) {
        const s = {
            n: this.steps.length,
            title: def.title,
            detail: def.detail,
            tools: def.tools ?? [],
            people: def.people ?? 1,
            repeat: def.repeat,
            scene: def.scene ?? "main",
            pose: def.pose ?? "+y",
            warnings: def.warnings ?? [],
            kind: def.kind,
            check: def.check,
            wall: def.wall,
            minutes: def.weight ?? 0
        };
        this.steps.push(s);
        this.cur = s;
        this.t = 0.15;
        this.end = 0.15;
        this.gap = 0.22;
        body();
        this.cur = null;
        return s;
    }
    get step_() {
        if (!this.cur) throw new Error("outside step");
        return this.cur;
    }
    stagger(gap) {
        this.gap = gap;
    }
    then(pause = 0.12) {
        this.t = this.end + pause;
    }
    wait(sec) {
        this.t += sec;
    }
    slot(dur) {
        const d = this.t;
        this.t += this.gap;
        this.end = Math.max(this.end, d + dur);
        return d;
    }
    add(key, from, o = {}) {
        const it = this.partItem(key);
        const s = this.step_;
        it.states.push({
            step: s.n,
            scene: s.scene,
            pos: it.final.pos,
            rot: it.final.rot,
            from,
            spin: o.spin,
            delay: this.slot(DUR.part + (o.spin ? 0.4 : 0))
        });
    }
    entry(key, at, dir, len) {
        const it = this.partItem(key);
        const size = this.parts.find((p)=>p.id === it.ref)?.size;
        if (!size) return at;
        const l = toLocal(at, it.final.pos, it.final.rot);
        const n = unrotate(dir, it.final.rot);
        const inside = (q)=>q.every((v, i)=>Math.abs(v) <= size[i] / 2 + 0.5);
        if (inside(l)) return at;
        for(let t = 1; t <= len + 2; t++){
            if (inside([
                l[0] + n[0] * t,
                l[1] + n[1] * t,
                l[2] + n[2] * t
            ])) return [
                at[0] + dir[0] * t,
                at[1] + dir[1] * t,
                at[2] + dir[2] * t
            ];
        }
        return at;
    }
    stage(key, pos, rot, from) {
        const it = this.partItem(key);
        const s = this.step_;
        it.states.push({
            step: s.n,
            scene: s.scene,
            pos,
            rot,
            from,
            delay: this.slot(DUR.part)
        });
    }
    fit(def, o) {
        const s = this.step_;
        const ref = this.hwType(def);
        const key = "h" + this.n++;
        let pos = o.at;
        let dir = o.dir;
        if (o.on) {
            const p = this.partItem(o.on);
            pos = toLocal(o.at, p.final.pos, p.final.rot);
            dir = unrotate(o.dir, p.final.rot);
            const r = o.hole === false ? 0 : o.hole ?? holeR(def);
            if (r > 0) p.holes.push({
                p: pos,
                n: [
                    -dir[0],
                    -dir[1],
                    -dir[2]
                ],
                r
            });
        }
        if (o.mate) this.hole(o.mate, this.entry(o.mate, o.at, o.dir, def.len), o.dir, o.mateHole ?? Math.max(holeR(def), 3));
        const travel = o.travel ?? defaultTravel(def);
        const extra = def.kind === "cam" ? 0.7 : o.spin ? 0.35 : 0;
        const it = {
            key,
            kind: "hw",
            ref,
            parent: o.on,
            scene: o.on ? undefined : s.scene,
            step: s.n,
            pos,
            dir,
            twist: o.twist,
            travel,
            spin: o.spin ?? defaultSpin(def),
            turn: o.turn ?? (def.kind === "cam" ? Math.PI * 0.75 : undefined),
            delay: this.slot(DUR.hw + extra),
            scale: o.scale
        };
        this.items.push(it);
        this.map.set(key, it);
        return key;
    }
    fits(def, list, gap = 0.06) {
        const g = this.gap;
        this.gap = gap;
        const keys = list.map((o)=>this.fit(def, o));
        this.gap = g;
        return keys;
    }
    preset(def, o) {
        const k = this.fit(def, {
            ...o,
            travel: 0,
            spin: 0,
            turn: 0
        });
        const it = this.map.get(k);
        it.delay = 0;
        it.preset = true;
        return k;
    }
    build() {
        const firstStep = new Map();
        const counts = new Map();
        for (const it of this.items){
            if (it.kind === "part") {
                if (!it.states.length) throw new Error(`part ${it.key} never added`);
                const s = Math.min(...it.states.map((x)=>x.step));
                firstStep.set(it.ref, Math.min(firstStep.get(it.ref) ?? 1e9, s));
                counts.set(it.ref, (counts.get(it.ref) ?? 0) + 1);
            } else {
                const t = this.hw.get(it.ref);
                t.qty++;
            }
        }
        const used = this.parts.filter((p)=>counts.has(p.id));
        used.sort((a, b)=>firstStep.get(a.id) - firstStep.get(b.id) || this.parts.indexOf(a) - this.parts.indexOf(b));
        let li = 0;
        const late = new Map();
        for (const p of used){
            p.qty = counts.get(p.id);
            if (!p.extra && !p.label && li >= LETTERS.length) late.set(p.id, li);
            p.label = p.extra ? "" : p.label || (li < LETTERS.length ? LETTERS[li++] : LETTERS[Math.floor(li / LETTERS.length) - 1] + LETTERS[li++ % LETTERS.length]);
        }
        const byLabel = (a, b)=>late.has(a.id) || late.has(b.id) ? (late.get(a.id) ?? -1) - (late.get(b.id) ?? -1) : a.label.localeCompare(b.label, undefined, {
                numeric: true
            });
        used.sort((a, b)=>(a.extra ? 1 : 0) - (b.extra ? 1 : 0) || byLabel(a, b));
        const weights = this.steps.map((s)=>{
            if (s.minutes) return s.minutes;
            if (s.quiet) return 1.6;
            const parts = this.items.filter((i)=>i.kind === "part" && i.states[0]?.step === s.n).length + this.items.filter((i)=>i.kind === "part" && i.states.length > 1 && i.states.some((x, k)=>k > 0 && x.step === s.n)).length * 0.5;
            const hws = this.items.filter((i)=>i.kind === "hw" && i.step === s.n && !i.preset).length;
            return (0.8 + parts * 0.6 + hws * 0.12) * (s.repeat ?? 1);
        });
        const total = weights.reduce((a, b)=>a + b, 0) || 1;
        this.steps.forEach((s, i)=>{
            s.minutes = Math.max(1, Math.round(weights[i] / total * this.spec.minutes));
        });
        const toolSet = new Set();
        this.steps.forEach((s)=>s.tools.forEach((t)=>toolSet.add(t)));
        const order = [
            "allen",
            "screwdriver",
            "flathead",
            "hammer",
            "wrench",
            "tape",
            "drill",
            "pencil",
            "level",
            "knife"
        ];
        const tools = order.filter((t)=>toolSet.has(t) || t === "knife").map((id)=>{
            const n = {
                id
            };
            if (id === "allen" || id === "wrench") n.included = true;
            if (id === "drill") {
                n.optional = true;
                n.why = "Only for fixing it to the wall";
            }
            if (id === "tape") {
                n.optional = true;
                n.why = "To check it is square";
            }
            if (id === "pencil" || id === "level") {
                n.optional = true;
                n.why = "Handy for marking the wall";
            }
            if (id === "knife") {
                n.optional = true;
                n.why = "To open the box. Cut the tape, not the panels";
            }
            return n;
        });
        const hardware = [
            ...this.hw.values()
        ].sort((a, b)=>(a.notIncluded ? 1 : 0) - (b.notIncluded ? 1 : 0));
        return {
            spec: this.spec,
            parts: used,
            hardware,
            items: this.items,
            steps: this.steps,
            tools
        };
    }
}
function holeR(def) {
    switch(def.kind){
        case "dowel":
            return 4;
        case "camScrew":
            return 2.5;
        case "cam":
            return 7.5;
        case "screw":
            return def.notIncluded ? 0 : 1.6;
        case "pin":
            return 2.5;
        case "legScrew":
            return 4;
        case "bolt":
        case "stud":
            return 3.5;
        default:
            return 0;
    }
}
function defaultTravel(def) {
    switch(def.kind){
        case "dowel":
            return 34;
        case "camScrew":
            return 30;
        case "cam":
            return 24;
        case "screw":
            return def.len + 14;
        case "nail":
            return 22;
        case "pin":
            return 18;
        case "legScrew":
            return 50;
        case "bolt":
            return def.len + 10;
        case "plug":
            return 40;
        case "knob":
        case "handle":
        case "foot":
            return 40;
        case "nut":
        case "washer":
        case "stud":
        case "clip":
            return 26;
        case "cap":
            return 18;
        default:
            return 50;
    }
}
function defaultSpin(def) {
    switch(def.kind){
        case "camScrew":
            return 3;
        case "screw":
            return 4;
        case "bolt":
            return 3;
        case "legScrew":
        case "foot":
            return 2;
        case "nut":
            return 3;
        default:
            return 0;
    }
}


//# sourceURL=lib/plan/builder.ts