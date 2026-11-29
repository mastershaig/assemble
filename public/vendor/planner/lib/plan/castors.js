import { HW, PlanBuilder } from "./builder.js";
export const CASTOR_H = HW.castor.len;
export function castorStep(b, o) {
    const xs = [
        -o.W / 2 + 50,
        o.W / 2 - 50
    ], zs = [
        -o.D / 2 + 50,
        o.D / 2 - 50
    ];
    b.step({
        title: "Fit a castor under each corner",
        detail: "Turn it upside down on the flattened box. Push each castor into its hole until it clicks.",
        pose: "-y",
        kind: "legs",
        people: o.big ? 2 : 1,
        warnings: o.big ? [
            "two",
            "floor"
        ] : [
            "floor"
        ]
    }, ()=>{
        const list = [];
        for (const x of xs)for (const z of zs)list.push({
            on: o.bottom,
            at: [
                x,
                o.y,
                z
            ],
            dir: [
                0,
                1,
                0
            ],
            travel: 70,
            hole: false
        });
        b.fits(HW.castor, list, 0.12);
    });
}
export function liftOntoCastors(b) {
    const U = CASTOR_H;
    for (const it of b.items){
        if (it.kind === "part") {
            const old = it.final.pos;
            it.final = {
                pos: [
                    old[0],
                    old[1] + U,
                    old[2]
                ],
                rot: it.final.rot
            };
            for (const st of it.states)if (st.scene === "main") st.pos = st.pos === old ? it.final.pos : [
                st.pos[0],
                st.pos[1] + U,
                st.pos[2]
            ];
        } else if (!it.parent && it.scene === "main") it.pos = [
            it.pos[0],
            it.pos[1] + U,
            it.pos[2]
        ];
    }
}


//# sourceURL=lib/plan/castors.ts