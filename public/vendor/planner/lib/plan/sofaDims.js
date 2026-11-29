import { clamp } from "./math.js";
export function sofaDims(s, W, D) {
    const p = s.sofa ?? {};
    const H = s.size.h * 10;
    const arms = p.arms ?? "wide";
    const a = arms === "none" ? 0 : p.armW ? clamp(p.armW * 10, 50, Math.min(400, W * 0.3)) : arms === "slim" ? 80 : Math.min(170, W * 0.12);
    const legH = p.legH !== undefined ? clamp(p.legH * 10, 25, 350) : p.legs === "block" ? 70 : 110;
    const seatTop = clamp(p.seatH ? p.seatH * 10 : Math.max(420, legH + 330), legH + 200, Math.min(620, H - 150));
    const seatT = clamp(Math.round(seatTop * 0.3), 100, 170);
    const baseTop = Math.max(legH + 90, seatTop - seatT);
    const armH = clamp(p.armH ? p.armH * 10 : Math.min(H - 60, Math.max(seatTop + 180, 620)), seatTop + 80, H);
    const backH = clamp(p.backH ? p.backH * 10 : H - 110, seatTop + 150, H);
    const backT = Math.min(200, D * 0.22);
    const seatD = clamp(p.seatD ? p.seatD * 10 : D - backT - 190, 350, D - backT - 60);
    const cushT = clamp(D - backT - seatD - 10, 90, 260);
    const cushH = clamp(H - seatTop - 10, 220, 700);
    return {
        a,
        legH,
        seatTop,
        seatT,
        baseTop,
        armH,
        backH,
        backT,
        seatD,
        cushT,
        cushH,
        H
    };
}


//# sourceURL=lib/plan/sofaDims.ts