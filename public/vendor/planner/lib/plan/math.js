export const add = (a, b)=>[
        a[0] + b[0],
        a[1] + b[1],
        a[2] + b[2]
    ];
export const sub = (a, b)=>[
        a[0] - b[0],
        a[1] - b[1],
        a[2] - b[2]
    ];
export const mul = (a, k)=>[
        a[0] * k,
        a[1] * k,
        a[2] * k
    ];
export const neg = (a)=>[
        -a[0],
        -a[1],
        -a[2]
    ];
function rx(v, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [
        v[0],
        v[1] * c - v[2] * s,
        v[1] * s + v[2] * c
    ];
}
function ry(v, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [
        v[0] * c + v[2] * s,
        v[1],
        -v[0] * s + v[2] * c
    ];
}
function rz(v, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [
        v[0] * c - v[1] * s,
        v[0] * s + v[1] * c,
        v[2]
    ];
}
export function rotate(v, e) {
    return rx(ry(rz(v, e[2]), e[1]), e[0]);
}
export function unrotate(v, e) {
    return rz(ry(rx(v, -e[0]), -e[1]), -e[2]);
}
export function toLocal(p, pos, rot) {
    return unrotate(sub(p, pos), rot);
}
export function toWorld(p, pos, rot) {
    return add(rotate(p, rot), pos);
}
export const POSE_EULER = {
    "+y": [
        0,
        0,
        0
    ],
    "-y": [
        Math.PI,
        0,
        0
    ],
    "+z": [
        -Math.PI / 2,
        0,
        0
    ],
    "-z": [
        Math.PI / 2,
        0,
        0
    ],
    "+x": [
        0,
        0,
        Math.PI / 2
    ],
    "-x": [
        0,
        0,
        -Math.PI / 2
    ]
};
export const round = (n)=>Math.round(n * 10) / 10;
export const clamp = (n, a, b)=>Math.min(b, Math.max(a, n));


//# sourceURL=lib/plan/math.ts