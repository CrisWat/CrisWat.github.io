"use strict";

/* =====================================================================
   Rete cosmica (v5, discreta ma visibile): sfondo dell'apertura, delle testate e del
   pie' di pagina. Le galassie stanno su pareti e filamenti attorno a grandi
   vuoti, come nelle simulazioni cosmologiche; il volume ruota lentamente.
   I collegamenti fra galassie vicine formano una rete su cui ogni tanto
   si propaga un segnale a cascata, come in una rete neurale.

   Si applica a ogni <canvas class="rete-cosmica">. Attributi:
     data-densita="1"        quante galassie (0.4 - 1.6)
     data-rosso="false"      niente segnali rossi
     data-interattiva="true" clic/tocco = segnale, trascinamento = rotazione,
                             mouse = luce intorno al cursore. Gli eventi si
                             ascoltano sull'elemento che contiene il canvas.
   Con "riduci movimento" attivo il disegno resta fermo.
   ===================================================================== */

(function () {

    const canvases = document.querySelectorAll("canvas.rete-cosmica");
    if (!canvases.length) return;

    const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    function sprite(rgb) {
        const c = document.createElement("canvas");
        c.width = c.height = 64;
        const g = c.getContext("2d");
        const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grd.addColorStop(0, "rgba(" + rgb + ",1)");
        grd.addColorStop(0.18, "rgba(" + rgb + ",0.55)");
        grd.addColorStop(0.45, "rgba(" + rgb + ",0.12)");
        grd.addColorStop(1, "rgba(" + rgb + ",0)");
        g.fillStyle = grd;
        g.fillRect(0, 0, 64, 64);
        return c;
    }
    const SW = sprite("255,255,255");
    const SR = sprite("200,54,60");

    canvases.forEach((canvas, index) => {
        const opt = {
            dens: parseFloat(canvas.dataset.densita || "1"),
            rosso: canvas.dataset.rosso !== "false",
            interattiva: canvas.dataset.interattiva === "true"
        };
        const st = {
            w: 0, h: 0, N: 0, ctx: null, visible: true, drawn: false,
            clock: 0, last: null, angle: 0.6 + index * 1.7, spinV: 0,
            cascades: [], rings: [], nextCascade: 1.2, hover: null, drag: null
        };

        function setup() {
            const r = canvas.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            st.w = r.width;
            st.h = r.height;
            canvas.width = Math.max(1, Math.round(r.width * dpr));
            canvas.height = Math.max(1, Math.round(r.height * dpr));
            const ctx = canvas.getContext("2d");
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            st.ctx = ctx;

            let s = 20261203 + index * 7919;
            const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
            const gauss = () => { let u = 0; for (let i = 0; i < 4; i++) u += rnd(); return (u - 2) / 0.577; };

            /* volume della simulazione e "semi" delle celle (i vuoti) */
            const BX = 1.9, BY = 1.15, BZ = 1.9;
            const M = 24;
            const seeds = [];
            for (let i = 0; i < M; i++) seeds.push([(rnd() * 2 - 1) * BX * 1.15, (rnd() * 2 - 1) * BY * 1.3, (rnd() * 2 - 1) * BZ * 1.15]);

            const scale = Math.min(1.3, Math.max(0.35, st.w / 1440));
            const N = Math.round(3400 * opt.dens * scale);
            const P = new Float32Array(N * 3);
            const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
            const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
            const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

            for (let i = 0; i < N; i++) {
                let p = [(rnd() * 2 - 1) * BX, (rnd() * 2 - 1) * BY, (rnd() * 2 - 1) * BZ];
                let i1 = -1, i2 = -1, i3 = -1, d1 = 1e9, d2 = 1e9, d3 = 1e9;
                for (let k = 0; k < M; k++) {
                    const q = seeds[k];
                    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
                    if (d < d1) { d3 = d2; i3 = i2; d2 = d1; i2 = i1; d1 = d; i1 = k; }
                    else if (d < d2) { d3 = d2; i3 = i2; d2 = d; i2 = k; }
                    else if (d < d3) { d3 = d; i3 = k; }
                }
                const a = seeds[i1], b = seeds[i2], c3 = seeds[i3];
                const n1 = norm(sub(b, a)), m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
                const n2 = norm(sub(c3, a)), m2 = [(a[0] + c3[0]) / 2, (a[1] + c3[1]) / 2, (a[2] + c3[2]) / 2];
                /* le galassie scivolano sulle pareti fra le celle, e quasi tutte sui filamenti */
                const filament = rnd() < 0.84;
                for (let it = 0; it < 5; it++) {
                    const e1 = dot(sub(p, m1), n1);
                    p = [p[0] - n1[0] * e1, p[1] - n1[1] * e1, p[2] - n1[2] * e1];
                    if (filament) {
                        const e2 = dot(sub(p, m2), n2);
                        p = [p[0] - n2[0] * e2, p[1] - n2[1] * e2, p[2] - n2[2] * e2];
                    }
                }
                const sc = filament ? 0.022 : 0.06;
                P[i * 3] = p[0] + gauss() * sc;
                P[i * 3 + 1] = p[1] + gauss() * sc;
                P[i * 3 + 2] = p[2] + gauss() * sc;
            }

            /* collegamenti fra galassie vicine, calcolati una volta sola */
            const R = 0.12, R2 = R * R;
            const grid = new Map();
            const key = (x, y, z) => x + "," + y + "," + z;
            for (let i = 0; i < N; i++) {
                const k = key(Math.floor(P[i * 3] / R), Math.floor(P[i * 3 + 1] / R), Math.floor(P[i * 3 + 2] / R));
                if (!grid.has(k)) grid.set(k, []);
                grid.get(k).push(i);
            }
            const adj = Array.from({ length: N }, () => []);
            const edges = [];
            const deg = new Uint8Array(N);
            const cnt = new Uint16Array(N);
            for (let i = 0; i < N; i++) {
                const gx = Math.floor(P[i * 3] / R), gy = Math.floor(P[i * 3 + 1] / R), gz = Math.floor(P[i * 3 + 2] / R);
                const cand = [];
                for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
                    const cell = grid.get(key(gx + dx, gy + dy, gz + dz));
                    if (!cell) continue;
                    for (const j of cell) {
                        if (j <= i) continue;
                        const d = (P[i * 3] - P[j * 3]) ** 2 + (P[i * 3 + 1] - P[j * 3 + 1]) ** 2 + (P[i * 3 + 2] - P[j * 3 + 2]) ** 2;
                        if (d < R2) { cand.push([d, j]); cnt[i]++; cnt[j]++; }
                    }
                }
                cand.sort((p, q) => p[0] - q[0]);
                for (const [, j] of cand.slice(0, 2)) {
                    if (deg[i] >= 4 || deg[j] >= 4) continue;
                    edges.push(i, j);
                    adj[i].push(j);
                    adj[j].push(i);
                    deg[i]++; deg[j]++;
                }
            }
            const bright = new Float32Array(N);
            for (let i = 0; i < N; i++) bright[i] = Math.min(1, cnt[i] / 22);

            st.N = N;
            st.P = P;
            st.E = new Uint32Array(edges);
            st.adj = adj;
            st.bright = bright;
            st.px = new Float32Array(N);
            st.py = new Float32Array(N);
            st.pd = new Float32Array(N);
            st.flash = new Float32Array(N);
            st.flashRed = new Uint8Array(N);
            st.cascades = [];
            st.rings = [];
            st.drawn = false;
        }

        function spawnCascade(now, forced, forceRed, big) {
            let start = forced == null ? -1 : forced;
            /* i segnali spontanei partono dove si vedono: nel mezzo, non sotto testo o foto */
            const lo = opt.interattiva ? 0.3 : 0.15, hi = opt.interattiva ? 0.64 : 0.95;
            for (let tries = 0; start < 0 && tries < 40; tries++) {
                const i = (Math.random() * st.N) | 0;
                if (st.adj[i].length >= 2 && st.pd[i] > 0.55 && st.px[i] > st.w * lo && st.px[i] < st.w * hi && st.py[i] > 0 && st.py[i] < st.h) start = i;
            }
            if (start < 0) return;
            const red = forceRed != null ? forceRed : (opt.rosso && Math.random() < 0.5);
            const hop = 0.24;
            const H = big ? 14 : 10, MAXA = big ? 60 : 30;
            const acts = [];
            const seen = new Set([start]);
            let front = [start];
            for (let h = 0; h < H && front.length && acts.length < MAXA; h++) {
                const next = [];
                for (const i of front) {
                    const nb = st.adj[i].filter((j) => !seen.has(j));
                    nb.sort(() => Math.random() - 0.5);
                    for (const j of nb.slice(0, h < 1 ? 2 : (big && Math.random() < 0.5 ? 2 : 1))) {
                        seen.add(j);
                        acts.push({ i, j, t0: now + h * hop });
                        next.push(j);
                    }
                }
                front = next;
            }
            st.flash[start] = 1;
            st.flashRed[start] = red ? 1 : 0;
            st.cascades.push({ acts, red, end: now + H * hop + 2.4 });
            if (st.cascades.length > 6) st.cascades.shift();
        }

        function frame(t) {
            const r = canvas.getBoundingClientRect();
            if (!st.ctx || Math.abs(r.width - st.w) > 1 || Math.abs(r.height - st.h) > 1) setup();
            if ((reduce && st.drawn) || !st.visible) { st.last = null; return; }

            const dt = st.last == null ? 0 : Math.min(0.05, (t - st.last) / 1000);
            st.last = t;
            if (!reduce) st.clock += dt;
            const now = st.clock;
            const ctx = st.ctx, w = st.w, h = st.h, N = st.N, P = st.P;
            ctx.globalCompositeOperation = "source-over";
            ctx.clearRect(0, 0, w, h);

            /* rotazione lenta, piu' l'eventuale spinta data trascinando */
            st.spinV *= Math.pow(0.08, dt);
            st.angle += dt * 0.014 + st.spinV * dt;
            const A = st.angle;
            const T = 0.38 + Math.sin(now * 0.025) * 0.04;
            const ca = Math.cos(A), sa = Math.sin(A), ct = Math.cos(T), stt = Math.sin(T);
            const cx = w * 0.58, cy = h * 0.5;
            const S = Math.max(w * 0.34, h * 0.55);
            const CAM = 3.4;
            const px = st.px, py = st.py, pd = st.pd;
            for (let i = 0; i < N; i++) {
                const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
                const x1 = x * ca + z * sa;
                const z1 = -x * sa + z * ca;
                const y2 = y * ct - z1 * stt;
                const z2 = y * stt + z1 * ct;
                const k = CAM / (CAM + z2);
                px[i] = cx + x1 * S * k / CAM * 2.2;
                py[i] = cy + y2 * S * k / CAM * 2.2;
                pd[i] = Math.max(0.12, Math.min(1, (1.9 - z2) / 3.6));
            }

            /* nessuna linea: la rete resta invisibile, si vedono solo le galassie */
            const hv = st.hover;
            const HR = 150;

            /* galassie */
            ctx.globalCompositeOperation = "lighter";
            for (let i = 0; i < N; i++) {
                const x = px[i], y = py[i];
                if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
                const b = st.bright[i], d = pd[i];
                let boost = 1;
                if (hv) {
                    const dx = x - hv.x, dy = y - hv.y, dd = dx * dx + dy * dy;
                    if (dd < HR * HR) boost = 1 + 0.9 * (1 - Math.sqrt(dd) / HR);
                }
                const rad = (0.35 + 0.7 * b) * (0.5 + 0.6 * d);
                const al = Math.min(0.9, (0.28 + 0.62 * b) * d * boost);
                const sz = rad * 5;
                ctx.globalAlpha = al;
                ctx.drawImage(SW, x - sz / 2, y - sz / 2, sz, sz);
                ctx.globalAlpha = 1;
            }

            /* segnali a cascata */
            if (!reduce) {
                if (now > st.nextCascade && st.cascades.length < 2) {
                    spawnCascade(now);
                    st.nextCascade = now + 6 + Math.random() * 4;
                }
                const flash = st.flash, fred = st.flashRed;
                for (const cas of st.cascades) {
                    const spr = cas.red ? SR : SW;
                    for (const a of cas.acts) {
                        const p = (now - a.t0) / 0.6;
                        if (p <= 0 || p >= 1) {
                            if (p >= 1 && !a.done) { a.done = true; flash[a.j] = 1; fred[a.j] = cas.red ? 1 : 0; }
                            continue;
                        }
                        const x = px[a.i] + (px[a.j] - px[a.i]) * p;
                        const y = py[a.i] + (py[a.j] - py[a.i]) * p;
                        ctx.globalAlpha = 0.7 * Math.sin(Math.PI * p) + 0.2;
                        ctx.drawImage(spr, x - 6, y - 6, 12, 12);
                        ctx.globalAlpha = 1;
                    }
                }
                st.cascades = st.cascades.filter((cas) => now < cas.end);
                for (let i = 0; i < N; i++) {
                    if (flash[i] < 0.02) continue;
                    const g = 6 + 8 * flash[i];
                    ctx.globalAlpha = 0.4 * flash[i];
                    ctx.drawImage(fred[i] ? SR : SW, px[i] - g / 2, py[i] - g / 2, g, g);
                    ctx.globalAlpha = 1;
                    flash[i] *= Math.pow(0.4, dt);
                }
            }
            ctx.globalCompositeOperation = "source-over";

            /* onde dei clic */
            if (st.rings.length) {
                ctx.lineWidth = 1;
                for (const rg of st.rings) {
                    const p = (now - rg.t0) / 1.8;
                    if (p >= 1) continue;
                    ctx.strokeStyle = "rgba(" + (rg.red ? "200,54,60" : "255,255,255") + "," + (0.35 * (1 - p)).toFixed(3) + ")";
                    ctx.beginPath();
                    ctx.arc(rg.x, rg.y, 6 + 90 * (1 - Math.pow(1 - p, 2)), 0, 6.283);
                    ctx.stroke();
                }
                st.rings = st.rings.filter((rg) => now - rg.t0 < 1.8);
            }
            st.drawn = true;
        }

        /* ---- interazione (solo dove richiesta) ---- */
        if (opt.interattiva && !reduce && canvas.parentElement) {
            const host = canvas.parentElement;
            const local = (e) => {
                const r = canvas.getBoundingClientRect();
                return { x: e.clientX - r.left, y: e.clientY - r.top };
            };
            const skip = (e) => !st.N || (e.target && e.target.closest && e.target.closest("a, button, img, input, textarea, select"));
            const tap = (x, y) => {
                let best = -1, bd = 1e12;
                for (let i = 0; i < st.N; i++) {
                    if (st.pd[i] < 0.3 || st.adj[i].length < 2) continue;
                    const d = Math.sqrt((st.px[i] - x) ** 2 + (st.py[i] - y) ** 2) - 90 * st.bright[i];
                    if (d < bd) { bd = d; best = i; }
                }
                if (best < 0) return;
                st.rings.push({ x, y, t0: st.clock, red: opt.rosso });
                spawnCascade(st.clock, best, opt.rosso, true);
            };
            host.addEventListener("pointerdown", (e) => {
                if (skip(e)) return;
                st.drag = { x0: e.clientX, y0: e.clientY, last: e.clientX, moved: false, p: local(e) };
            });
            host.addEventListener("pointermove", (e) => {
                if (e.pointerType === "mouse") st.hover = local(e);
                const d = st.drag;
                if (!d) return;
                const dx = e.clientX - d.last;
                d.last = e.clientX;
                if (Math.abs(e.clientX - d.x0) > 6) d.moved = true;
                if (d.moved) {
                    st.angle += dx * 0.004;
                    st.spinV = dx * 0.004 * 20;
                }
            });
            host.addEventListener("pointerup", (e) => {
                const d = st.drag;
                st.drag = null;
                if (!d || d.moved || Math.abs(e.clientY - d.y0) > 10) return;
                tap(d.p.x, d.p.y);
            });
            const leave = () => { st.hover = null; st.drag = null; };
            host.addEventListener("pointerleave", leave);
            host.addEventListener("pointercancel", leave);
        }

        /* si ferma quando non e' sullo schermo */
        if ("IntersectionObserver" in window) {
            new IntersectionObserver((entries) => {
                entries.forEach((e) => { st.visible = e.isIntersecting; });
            }).observe(canvas);
        }

        const loop = (t) => {
            frame(t || 0);
            if (!reduce) requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
        if (reduce) window.addEventListener("resize", () => requestAnimationFrame(loop));
    });

})();
