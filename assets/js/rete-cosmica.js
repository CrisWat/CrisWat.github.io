"use strict";

/* =====================================================================
   Rete cosmica: sfondo decorativo dell'apertura e del pie' di pagina.
   Galassie raccolte in ammassi e filamenti, come in una simulazione
   cosmologica, collegate come i nodi di una rete neurale. Ogni tanto un
   impulso corre lungo un collegamento e accende il nodo d'arrivo.
   Si applica a ogni <canvas class="rete-cosmica">. Attributi opzionali:
   data-intensita (default 1), data-rosso ("false" per toglierlo).
   Con "riduci movimento" attivo il disegno resta fermo.
   ===================================================================== */

(function () {

    const canvases = document.querySelectorAll("canvas.rete-cosmica");
    if (!canvases.length) return;

    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    canvases.forEach((canvas, index) => {
        const intensita = parseFloat(canvas.dataset.intensita || "1");
        const rosso = canvas.dataset.rosso !== "false";
        const state = { w: 0, h: 0, W: 0, nodes: [], pulses: [], ctx: null, visible: true, drawn: false };

        function setup() {
            const r = canvas.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            state.w = r.width;
            state.h = r.height;
            canvas.width = Math.max(1, Math.round(r.width * dpr));
            canvas.height = Math.max(1, Math.round(r.height * dpr));
            const ctx = canvas.getContext("2d");
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            state.ctx = ctx;

            let s = 11 + index * 97;
            const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
            const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
            const W = state.w * 1.3;
            const H = state.h;
            state.W = W;

            /* meno nodi sugli schermi piccoli */
            const area = (W * H) / (1870 * 900);
            const centers = [];
            const nc = Math.max(5, Math.round(14 * Math.min(1.4, area)));
            for (let i = 0; i < nc; i++) centers.push({ x: rnd() * W, y: rnd() * H, m: 0.5 + rnd() });

            const nodes = [];
            centers.forEach((a, i) => {
                centers
                    .map((b, j) => ({ j, d: Math.hypot(a.x - b.x, a.y - b.y) }))
                    .filter((o) => o.j !== i)
                    .sort((p, q) => p.d - q.d)
                    .slice(0, 2)
                    .filter((o) => o.j > i)
                    .forEach((o) => {
                        const b = centers[o.j];
                        const n = Math.round(o.d / 26);
                        for (let k = 0; k < n; k++) {
                            const f = rnd();
                            nodes.push({ bx: a.x + (b.x - a.x) * f + gauss() * 12, by: a.y + (b.y - a.y) * f + gauss() * 12 });
                        }
                    });
                const nh = Math.round(12 * a.m);
                for (let k = 0; k < nh; k++) nodes.push({ bx: a.x + gauss() * 24, by: a.y + gauss() * 24, halo: true });
            });
            const field = Math.round(50 * Math.min(1.4, area));
            for (let k = 0; k < field; k++) nodes.push({ bx: rnd() * W, by: rnd() * H });
            nodes.forEach((n) => {
                n.ph = rnd() * 6.283;
                n.sp = 0.15 + rnd() * 0.35;
                n.r = n.halo ? 1.1 + rnd() * 1.1 : 0.6 + rnd() * 0.7;
                n.act = 0;
            });
            state.nodes = nodes;
            state.pulses = [];
            state.drawn = false;
        }

        function frame(t) {
            const r = canvas.getBoundingClientRect();
            if (!state.ctx || Math.abs(r.width - state.w) > 1 || Math.abs(r.height - state.h) > 1) setup();
            if ((reduce && state.drawn) || !state.visible) return;

            const ctx = state.ctx;
            const w = state.w;
            const h = state.h;
            const W = state.W;
            const time = reduce ? 0 : t / 1000;

            ctx.clearRect(0, 0, w, h);
            const shift = (time * 7) % W;
            const off = (W - w) / 2;
            const pts = state.nodes.map((n) => {
                let x = n.bx - shift + Math.sin(time * n.sp + n.ph) * 3;
                x = ((x % W) + W) % W - off;
                const y = n.by + Math.cos(time * n.sp * 0.8 + n.ph) * 3;
                return { x, y, n };
            });

            const D = 62;
            const D2 = D * D;
            ctx.lineWidth = 0.6;
            const edges = [];
            for (let i = 0; i < pts.length; i++) {
                const a = pts[i];
                if (a.x < -D || a.x > w + D) continue;
                for (let j = i + 1; j < pts.length; j++) {
                    const b = pts[j];
                    const dx = a.x - b.x;
                    if (dx > D || dx < -D) continue;
                    const dy = a.y - b.y;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < D2) {
                        const al = (1 - Math.sqrt(d2) / D) * 0.16 * intensita;
                        ctx.strokeStyle = "rgba(255,255,255," + al.toFixed(3) + ")";
                        ctx.beginPath();
                        ctx.moveTo(a.x, a.y);
                        ctx.lineTo(b.x, b.y);
                        ctx.stroke();
                        if (edges.length < 600) edges.push([i, j]);
                    }
                }
            }

            if (!reduce && edges.length && Math.random() < 0.08) {
                const e = edges[(Math.random() * edges.length) | 0];
                state.pulses.push({ i: e[0], j: e[1], t: 0, red: rosso && Math.random() < 0.35 });
            }
            state.pulses.forEach((p) => {
                p.t += 0.012;
                const a = pts[p.i];
                const b = pts[p.j];
                const f = Math.min(1, p.t);
                ctx.fillStyle = p.red ? "rgba(200,54,60,0.9)" : "rgba(255,255,255,0.75)";
                ctx.beginPath();
                ctx.arc(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, 1.6, 0, 6.283);
                ctx.fill();
                if (p.t >= 1) {
                    b.n.act = 1;
                    b.n.red = p.red;
                }
            });
            state.pulses = state.pulses.filter((p) => p.t < 1);

            pts.forEach((p) => {
                const n = p.n;
                if (p.x < -6 || p.x > w + 6) return;
                n.act *= 0.975;
                if (n.act > 0.05) {
                    const col = n.red ? "200,54,60" : "255,255,255";
                    ctx.fillStyle = "rgba(" + col + "," + (0.25 + 0.6 * n.act).toFixed(3) + ")";
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, n.r + 2.2 * n.act, 0, 6.283);
                    ctx.fill();
                } else {
                    const base = Math.min(1, (n.halo ? 0.5 : 0.32) * intensita);
                    ctx.fillStyle = "rgba(255,255,255," + base.toFixed(3) + ")";
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, n.r, 0, 6.283);
                    ctx.fill();
                }
            });
            state.drawn = true;
        }

        /* si ferma quando non e' sullo schermo */
        if ("IntersectionObserver" in window) {
            new IntersectionObserver((entries) => {
                entries.forEach((e) => { state.visible = e.isIntersecting; });
            }).observe(canvas);
        }

        const loop = (t) => {
            frame(t || 0);
            if (!reduce) requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);

        if (reduce) {
            window.addEventListener("resize", () => requestAnimationFrame(loop));
        }
    });

})();
