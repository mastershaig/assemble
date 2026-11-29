import { HW, PlanBuilder, defOf } from "./builder.js";
import { clamp, rotate, toWorld } from "./math.js";
import { slidingDoors } from "./sliding.js";
const UNIT = {
    bookcase: [
        "bookcase",
        "bookcases"
    ],
    tv: [
        "TV bench",
        "TV benches"
    ],
    wardrobe: [
        "wardrobe",
        "wardrobes"
    ],
    wallcab: [
        "wall cabinet",
        "wall cabinets"
    ],
    cabinet: [
        "cabinet",
        "cabinets"
    ]
};
const COUNT = [
    "",
    "",
    "two",
    "three",
    "four"
];
export function jointFits(j, a, c, at, dir, thick) {
    return j.fits.map(({ def, far })=>{
        const o = far ? {
            on: c,
            at: [
                at[0] + dir[0] * thick,
                at[1],
                at[2] + dir[2] * thick
            ],
            dir: [
                -dir[0],
                -dir[1],
                -dir[2]
            ],
            hole: false
        } : {
            on: a,
            at,
            dir,
            mate: c
        };
        return {
            def,
            o
        };
    });
}
export function buildRow(b, s, one, opts = {}) {
    const n = clamp(Math.round(s.row?.n ?? 2), 2, 4);
    const join = !!s.row?.join;
    const W = s.size.w * 10, H = s.size.h * 10;
    const uw = W / n;
    const { row, ...rest } = s;
    void row;
    const slide = s.row?.slide;
    const unit = {
        ...rest,
        size: {
            w: s.size.w / n,
            h: s.size.h,
            d: slide ? s.size.d - 8 : s.size.d
        }
    };
    one(b, unit);
    const [what, whats] = UNIT[s.row?.of ?? (s.archetype === "shelf" ? "bookcase" : "cabinet")] ?? [
        "one",
        "others"
    ];
    let anchor;
    const lastStep = b.steps[b.steps.length - 1];
    if (lastStep && (lastStep.kind === "anchor" || lastStep.wall) && !b.items.some((it)=>it.kind === "part" && it.states.some((x)=>x.step === lastStep.n))) {
        const items = b.items.filter((it)=>it.kind === "hw" && it.step === lastStep.n);
        b.items = b.items.filter((it)=>!(it.kind === "hw" && it.step === lastStep.n));
        for (const it of items)b.map.delete(it.key);
        b.steps.pop();
        anchor = {
            def: lastStep,
            items
        };
    }
    const dx0 = -W / 2 + uw / 2;
    const shift = (p, dx)=>[
            p[0] + dx,
            p[1],
            p[2]
        ];
    const parts = b.items.filter((it)=>it.kind === "part");
    for (const it of parts){
        const old = it.final.pos;
        it.final = {
            pos: shift(old, dx0),
            rot: it.final.rot
        };
        for (const st of it.states)if (st.scene === "main") st.pos = st.pos === old ? it.final.pos : shift(st.pos, dx0);
    }
    for (const it of b.items)if (it.kind === "hw" && !it.parent && it.scene === "main") it.pos = shift(it.pos, dx0);
    const fitted = b.items.filter((it)=>it.kind === "hw" && !!it.parent);
    const own = b.steps.reduce((sum, st)=>sum + weightOf(b, st), 0);
    const copies = new Map(parts.map((it)=>[
            it.key,
            []
        ]));
    const gap = 160;
    b.step({
        title: n > 2 ? `Build the other ${COUNT[n - 1]} ${whats} the same way` : `Build the second ${what} the same way`,
        detail: n > 2 ? "Every step as for the first one. Stand each one next to the last." : "Every step as for the first one. Stand it next to the first.",
        kind: "general",
        people: s.people,
        weight: own * (n - 1) * 0.85
    }, ()=>{
        for(let k = 1; k < n; k++){
            b.stagger(0);
            for (const it of parts){
                const pos = shift(it.final.pos, k * uw);
                const key = b.place(it.ref, pos, it.final.rot);
                b.partItem(key).holes = it.holes.map((h)=>({
                        p: [
                            ...h.p
                        ],
                        n: [
                            ...h.n
                        ],
                        r: h.r
                    }));
                copies.get(it.key).push(key);
                b.stage(key, shift(pos, k * gap), it.final.rot, [
                    520,
                    0,
                    0
                ]);
            }
            for (const h of fitted){
                const ht = b.hw.get(h.ref);
                const key = copies.get(h.parent)[k - 1];
                const f = b.partItem(key).final;
                const k2 = b.preset(defOf(ht), {
                    on: key,
                    at: toWorld(h.pos, f.pos, f.rot),
                    dir: rotate(h.dir, f.rot),
                    twist: h.twist,
                    scale: h.scale,
                    hole: false
                });
                const c = b.map.get(k2);
                c.spin = h.spin;
                c.turn = h.turn;
            }
            b.wait(0.35);
        }
    });
    const frameOf = (orig, k)=>k === 0 ? orig : copies.get(orig)[k - 1];
    const sides = parts.filter((it)=>b.parts.find((p)=>p.id === it.ref)?.name === "Side panel");
    const left = sides.reduce((a, it)=>!a || it.final.pos[0] < a.final.pos[0] ? it : a, undefined);
    const right = sides.reduce((a, it)=>!a || it.final.pos[0] > a.final.pos[0] ? it : a, undefined);
    const screws = join && left && right && left !== right;
    const joint = screws ? opts.joint : undefined;
    b.step({
        title: joint ? joint.title : screws ? "Push them together and screw them to each other" : "Push them together",
        detail: joint ? joint.detail : screws ? "Line up the fronts and the tops, then screw through the sides." : "Line up the fronts and the tops, side by side against the wall.",
        tools: joint ? joint.tools : screws ? [
            "screwdriver"
        ] : [],
        people: 2,
        kind: "join",
        warnings: [
            "two"
        ],
        weight: screws ? 1.2 + 0.4 * (n - 1) : 1
    }, ()=>{
        b.stagger(0);
        for (const list of copies.values())for (const key of list)b.add(key);
        if (!screws) return;
        b.then(0.15);
        const t = b.parts.find((p)=>p.id === right.ref).size[0];
        if (joint) {
            const depth = b.parts.find((p)=>p.id === right.ref).size[2];
            const zf = right.final.pos[2] + depth / 2 - joint.back;
            const each = Array.from({
                length: n - 1
            }, (_, k)=>k).flatMap((k)=>joint.ys(H).map((y)=>jointFits(joint, frameOf(right.key, k), frameOf(left.key, k + 1), [
                        -W / 2 + (k + 1) * uw - t,
                        y,
                        zf
                    ], [
                        1,
                        0,
                        0
                    ], 2 * t)));
            joint.fits.forEach(({ def }, i)=>{
                if (i) b.then(0.05);
                b.fits(def, each.map((f)=>f[i].o), 0.08);
            });
            return;
        }
        const ys = (H > 1500 ? [
            0.12,
            0.38,
            0.62,
            0.88
        ] : H > 700 ? [
            0.2,
            0.5,
            0.8
        ] : [
            0.3,
            0.7
        ]).map((f)=>Math.round(H * f));
        const list = [];
        for(let k = 0; k < n - 1; k++){
            const x = -W / 2 + (k + 1) * uw - t;
            for (const y of ys)list.push({
                on: frameOf(right.key, k),
                at: [
                    x,
                    y,
                    unit.size.d * 10 / 2 - 60
                ],
                dir: [
                    1,
                    0,
                    0
                ],
                mate: frameOf(left.key, k + 1)
            });
        }
        b.fits(HW.screwM, list, 0.08);
    });
    if (slide) slidingDoors(b, {
        span: W,
        n: slide,
        topY: H,
        botY: 0,
        zFront: unit.size.d * 10 / 2,
        front: true
    });
    if (anchor) {
        const a = anchor;
        b.step({
            title: a.def.title.replace(/\bit\b/, "them"),
            detail: a.def.detail,
            tools: a.def.tools,
            people: a.def.people,
            kind: a.def.kind,
            warnings: a.def.warnings,
            wall: a.def.wall
        }, ()=>{
            b.stagger(0.12);
            for (const h of a.items){
                const ht = b.hw.get(h.ref);
                const def = defOf(ht);
                for(let k = 0; k < n; k++){
                    if (h.parent) {
                        const key = frameOf(h.parent, k);
                        const f = b.partItem(key).final;
                        b.fit(def, {
                            on: key,
                            at: toWorld(h.pos, f.pos, f.rot),
                            dir: rotate(h.dir, f.rot),
                            travel: h.travel,
                            spin: h.spin,
                            twist: h.twist,
                            hole: false
                        });
                    } else b.fit(def, {
                        at: shift(h.pos, dx0 + k * uw),
                        dir: h.dir,
                        travel: h.travel,
                        spin: h.spin,
                        twist: h.twist
                    });
                }
            }
        });
    }
}
function weightOf(b, s) {
    if (s.minutes) return s.minutes;
    if (s.quiet) return 1.6;
    const parts = b.items.filter((i)=>i.kind === "part" && i.states[0]?.step === s.n).length + b.items.filter((i)=>i.kind === "part" && i.states.length > 1 && i.states.some((x, k)=>k > 0 && x.step === s.n)).length * 0.5;
    const hws = b.items.filter((i)=>i.kind === "hw" && i.step === s.n && !i.preset).length;
    return (0.8 + parts * 0.6 + hws * 0.12) * (s.repeat ?? 1);
}


//# sourceURL=lib/plan/row.ts