"use strict";

/* =====================================================================
   Rete cosmica (v6): sfondo dell'apertura, delle testate e del pie' di
   pagina, disegnato con la scheda grafica (WebGL).

   Come nasce: un campo di fluttuazioni casuali, come quelle dell'universo
   primordiale, sposta centinaia di migliaia di particelle con
   l'approssimazione di Zel'dovich. Le particelle si addensano da sole in
   filamenti, nodi e grandi vuoti, come nelle simulazioni cosmologiche.
   I nodi piu' densi sono collegati fra loro: lungo questi collegamenti
   ogni tanto corre un segnale, come in una rete neurale.

   Si applica a ogni <canvas class="rete-cosmica">. Attributi:
     data-rosso="false"      niente segnali rossi
     data-interattiva="true" clic/tocco = segnale dal nodo piu' vicino,
                             trascinamento = sposta la rete, mouse = luce.
                             Gli eventi si ascoltano sull'elemento che
                             contiene il canvas.
   Con "riduci movimento" attivo il disegno resta fermo. Senza WebGL il
   canvas resta vuoto (si vede lo sfondo nero).
   ===================================================================== */

(function () {

    const canvases = document.querySelectorAll("canvas.rete-cosmica");
    if (!canvases.length) return;

    const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    /* ---------- FFT (radix 2), per generare il campo iniziale ---------- */

    function makeFFT(n) {
        const rev = new Uint32Array(n);
        const bits = Math.log2(n);
        for (let i = 0; i < n; i++) {
            let r = 0;
            for (let b = 0; b < bits; b++) r = (r << 1) | ((i >> b) & 1);
            rev[i] = r;
        }
        const cosT = new Float64Array(n / 2), sinT = new Float64Array(n / 2);
        for (let k = 0; k < n / 2; k++) {
            cosT[k] = Math.cos(2 * Math.PI * k / n);
            sinT[k] = Math.sin(2 * Math.PI * k / n);
        }
        function fft1(re, im, inv) {
            for (let i = 0; i < n; i++) {
                const j = rev[i];
                if (j > i) {
                    let t = re[i]; re[i] = re[j]; re[j] = t;
                    t = im[i]; im[i] = im[j]; im[j] = t;
                }
            }
            for (let size = 2; size <= n; size <<= 1) {
                const half = size >> 1, step = n / size;
                for (let i = 0; i < n; i += size) {
                    for (let j = 0; j < half; j++) {
                        const k = j * step;
                        const wr = cosT[k], wi = inv ? sinT[k] : -sinT[k];
                        const a = i + j, b = a + half;
                        const xr = re[b] * wr - im[b] * wi;
                        const xi = re[b] * wi + im[b] * wr;
                        re[b] = re[a] - xr; im[b] = im[a] - xi;
                        re[a] += xr; im[a] += xi;
                    }
                }
            }
        }
        const tr = new Float64Array(n), ti = new Float64Array(n);
        return function fft2(re, im, inv) {
            for (let i = 0; i < n; i++) fft1(re.subarray(i * n, i * n + n), im.subarray(i * n, i * n + n), inv);
            for (let j = 0; j < n; j++) {
                for (let i = 0; i < n; i++) { tr[i] = re[i * n + j]; ti[i] = im[i * n + j]; }
                fft1(tr, ti, inv);
                for (let i = 0; i < n; i++) { re[i * n + j] = tr[i]; im[i * n + j] = ti[i]; }
            }
        };
    }

    /* ---------- la rete cosmica: particelle, densita', nodi ---------- */

    function buildWeb(n, seed) {
        let s = seed >>> 0;
        const rnd = () => {
            s = (s + 0x6D2B79F5) >>> 0;
            let t = s;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

        const N = n * n;
        const fft2 = makeFFT(n);
        const re = new Float64Array(N), im = new Float64Array(N);
        for (let i = 0; i < N; i++) re[i] = gauss();
        fft2(re, im, false);

        /* spettro: piu' potenza su scale grandi, taglio sulle piccole */
        const kc = 0.42;
        const dR = new Float64Array(N), dI = new Float64Array(N);
        const xR = new Float64Array(N), xI = new Float64Array(N);
        const yR = new Float64Array(N), yI = new Float64Array(N);
        const freq = (i) => (i <= n / 2 ? i : i - n) / n;
        for (let i = 0; i < n; i++) {
            const kx = freq(i);
            for (let j = 0; j < n; j++) {
                const idx = i * n + j;
                if (idx === 0) continue;
                const ky = freq(j);
                const k2 = kx * kx + ky * ky;
                const k = Math.sqrt(k2);
                const f = Math.pow(k, -0.5) * Math.exp(-0.5 * (k / kc) * (k / kc));
                const r = re[idx] * f, m = im[idx] * f;
                dR[idx] = r; dI[idx] = m;
                const c = 1 / (k2 * 2 * Math.PI);
                xR[idx] = -m * kx * c; xI[idx] = r * kx * c;
                yR[idx] = -m * ky * c; yI[idx] = r * ky * c;
            }
        }
        fft2(dR, dI, true);
        fft2(xR, xI, true);
        fft2(yR, yI, true);
        let sum2 = 0;
        for (let i = 0; i < N; i++) sum2 += dR[i] * dR[i];
        const D = 1.8 / Math.sqrt(sum2 / N);

        /* posizioni iniziali (q) e spostamenti (psi), in unita' della scatola */
        const q = new Float32Array(N * 2), psi = new Float32Array(N * 2);
        const grid = new Float32Array(N);
        const cell = new Uint32Array(N);
        for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) {
                const idx = i * n + j;
                const qx = (i + rnd()) / n, qy = (j + rnd()) / n;
                const px = D * xR[idx] / n, py = D * yR[idx] / n;
                q[idx * 2] = qx; q[idx * 2 + 1] = qy;
                psi[idx * 2] = px; psi[idx * 2 + 1] = py;
                let ex = qx + px, ey = qy + py;
                ex -= Math.floor(ex); ey -= Math.floor(ey);
                const c = (Math.floor(ex * n) % n) * n + (Math.floor(ey * n) % n);
                cell[idx] = c;
                grid[c] += 1;
            }
        }

        /* densita' liscia (due passate di media 3x3, periodica) */
        let a = grid, b = new Float32Array(N);
        for (let pass = 0; pass < 2; pass++) {
            for (let i = 0; i < n; i++) {
                const im1 = ((i - 1 + n) % n) * n, i0 = i * n, ip1 = ((i + 1) % n) * n;
                for (let j = 0; j < n; j++) {
                    const jm = (j - 1 + n) % n, jp = (j + 1) % n;
                    b[i0 + j] = (a[im1 + jm] + a[im1 + j] + a[im1 + jp] + a[i0 + jm] + a[i0 + j] + a[i0 + jp] + a[ip1 + jm] + a[ip1 + j] + a[ip1 + jp]) / 9;
                }
            }
            const t = a; a = b; b = t === grid ? new Float32Array(N) : t;
        }
        const smooth = a;

        /* t = 0 nei vuoti, 1 nei nodi */
        const lo = Math.log(0.7), hi = Math.log(9);
        const tt = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            const v = Math.log(smooth[cell[i]] + 1e-6);
            tt[i] = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
        }

        /* nodi: massimi locali della densita' */
        const cand = [];
        for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) {
                const v = smooth[i * n + j];
                if (v < 5) continue;
                let isMax = true;
                for (let di = -1; di <= 1 && isMax; di++) {
                    for (let dj = -1; dj <= 1; dj++) {
                        if (!di && !dj) continue;
                        if (smooth[((i + di + n) % n) * n + ((j + dj + n) % n)] > v) { isMax = false; break; }
                    }
                }
                if (isMax) cand.push([v, i, j]);
            }
        }
        cand.sort((p, r) => r[0] - p[0]);
        const peaks = [];
        const maxPeaks = n >= 512 ? 260 : 130;
        const minSep = 5 / n;
        const pdist = (ax, ay, bx, by) => {
            let dx = bx - ax, dy = by - ay;
            dx -= Math.round(dx); dy -= Math.round(dy);
            return [dx, dy, Math.hypot(dx, dy)];
        };
        for (const [v, i, j] of cand) {
            const x = (i + 0.5) / n, y = (j + 0.5) / n;
            if (peaks.some((p) => pdist(p.x, p.y, x, y)[2] < minSep)) continue;
            peaks.push({ x, y, v });
            if (peaks.length >= maxPeaks) break;
        }

        /* collegamenti fra nodi vicini (lungo i filamenti) */
        const adj = peaks.map(() => []);
        const maxD = n >= 512 ? 0.085 : 0.12;
        peaks.forEach((p, i) => {
            const near = [];
            peaks.forEach((r, j) => {
                if (i === j) return;
                const [dx, dy, d] = pdist(p.x, p.y, r.x, r.y);
                if (d < maxD) near.push({ j, dx, dy, d });
            });
            near.sort((u, w) => u.d - w.d);
            near.slice(0, 3).forEach((o) => {
                if (!adj[i].some((e) => e.j === o.j)) adj[i].push({ j: o.j, dx: o.dx, dy: o.dy });
                if (!adj[o.j].some((e) => e.j === i)) adj[o.j].push({ j: i, dx: -o.dx, dy: -o.dy });
            });
        });

        return { N, q, psi, t: tt, peaks, adj };
    }

    /* ---------- WebGL ---------- */

    const VS = [
        "attribute vec2 a_q;",
        "attribute vec2 a_psi;",
        "attribute float a_t;",
        "attribute float a_kind;",
        "attribute float a_size;",
        "uniform vec2 u_pan;",
        "uniform float u_s;",
        "uniform float u_scale;",
        "uniform vec2 u_res;",
        "uniform vec2 u_off;",
        "uniform float u_dpr;",
        "uniform vec2 u_mouse;",
        "varying float v_t;",
        "varying float v_kind;",
        "varying float v_hov;",
        "void main() {",
        "  vec2 p = fract(a_q + u_s * a_psi + u_pan);",
        "  vec2 sp = (p + u_off) * u_scale;",
        "  gl_Position = vec4(sp.x / u_res.x * 2.0 - 1.0, 1.0 - sp.y / u_res.y * 2.0, 0.0, 1.0);",
        "  float hov = 0.0;",
        "  if (u_mouse.x > -1000.0) { hov = 1.0 - smoothstep(0.0, 170.0, distance(sp, u_mouse)); }",
        "  v_t = a_t; v_kind = a_kind; v_hov = hov;",
        "  gl_PointSize = a_size * u_dpr * (1.0 + 0.35 * hov);",
        "}"
    ].join("\n");

    const FS = [
        "precision mediump float;",
        "uniform float u_gain;",
        "varying float v_t;",
        "varying float v_kind;",
        "varying float v_hov;",
        "void main() {",
        "  vec2 c = gl_PointCoord - 0.5;",
        "  float r2 = dot(c, c) * 4.0;",
        "  vec3 cool = vec3(0.55, 0.84, 0.88);",
        "  vec3 warm = vec3(1.00, 0.84, 0.62);",
        "  vec3 col; float a;",
        "  if (v_kind < 0.5) {",
        "    a = (1.0 - smoothstep(0.25, 1.0, r2)) * (0.14 + 0.86 * pow(v_t, 0.9)) * u_gain * (1.0 + 1.3 * v_hov);",
        "    col = mix(cool, warm, smoothstep(0.72, 1.0, v_t));",
        "  } else if (v_kind < 1.5) {",
        "    a = exp(-r2 * 3.5) * 1.1 * v_t * u_gain;",
        "    col = warm;",
        "  } else if (v_kind < 2.5) {",
        "    a = exp(-r2 * 4.0) * v_t;",
        "    col = vec3(1.0, 0.97, 0.92);",
        "  } else {",
        "    a = exp(-r2 * 4.0) * v_t;",
        "    col = vec3(0.86, 0.24, 0.27);",
        "  }",
        "  gl_FragColor = vec4(col * a, a);",
        "}"
    ].join("\n");

    function compile(gl, type, src) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        return sh;
    }

    canvases.forEach((canvas, index) => {
        const opt = {
            rosso: canvas.dataset.rosso !== "false",
            interattiva: canvas.dataset.interattiva === "true"
        };

        const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
        if (!gl) return;

        let prog;
        try {
            prog = gl.createProgram();
            gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
            gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
            gl.linkProgram(prog);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
        } catch (e) {
            return;
        }
        gl.useProgram(prog);

        const rect0 = canvas.getBoundingClientRect();
        const big = Math.max(rect0.width, rect0.height) > 900 && rect0.width > 700;
        const n = big ? 512 : 256;
        const web = buildWeb(n, 20261204 + index * 977);

        /* buffer statico: particelle + aloni dei nodi */
        const P = web.peaks.length;
        const total = web.N + P;
        const stride = 7;
        const data = new Float32Array(total * stride);
        for (let i = 0; i < web.N; i++) {
            const o = i * stride, t = web.t[i];
            data[o] = web.q[i * 2]; data[o + 1] = web.q[i * 2 + 1];
            data[o + 2] = web.psi[i * 2]; data[o + 3] = web.psi[i * 2 + 1];
            data[o + 4] = t; data[o + 5] = 0;
            data[o + 6] = (big ? 1.3 : 1.5) + 1.1 * t;
        }
        const vmax = web.peaks.length ? web.peaks[0].v : 1;
        web.peaks.forEach((p, k) => {
            const o = (web.N + k) * stride;
            data[o] = p.x; data[o + 1] = p.y;
            data[o + 4] = Math.min(1, 0.35 + 0.65 * p.v / vmax);
            data[o + 5] = 1;
            data[o + 6] = 14 + 26 * Math.min(1, p.v / vmax);
        });
        const sbuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, sbuf);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        const dbuf = gl.createBuffer();
        const dyn = new Float32Array(600 * stride);

        const loc = {
            q: gl.getAttribLocation(prog, "a_q"),
            psi: gl.getAttribLocation(prog, "a_psi"),
            t: gl.getAttribLocation(prog, "a_t"),
            kind: gl.getAttribLocation(prog, "a_kind"),
            size: gl.getAttribLocation(prog, "a_size"),
            pan: gl.getUniformLocation(prog, "u_pan"),
            s: gl.getUniformLocation(prog, "u_s"),
            scale: gl.getUniformLocation(prog, "u_scale"),
            res: gl.getUniformLocation(prog, "u_res"),
            off: gl.getUniformLocation(prog, "u_off"),
            dpr: gl.getUniformLocation(prog, "u_dpr"),
            mouse: gl.getUniformLocation(prog, "u_mouse"),
            gain: gl.getUniformLocation(prog, "u_gain")
        };
        function bindAttribs(buf) {
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            const B = stride * 4;
            gl.enableVertexAttribArray(loc.q); gl.vertexAttribPointer(loc.q, 2, gl.FLOAT, false, B, 0);
            gl.enableVertexAttribArray(loc.psi); gl.vertexAttribPointer(loc.psi, 2, gl.FLOAT, false, B, 8);
            gl.enableVertexAttribArray(loc.t); gl.vertexAttribPointer(loc.t, 1, gl.FLOAT, false, B, 16);
            gl.enableVertexAttribArray(loc.kind); gl.vertexAttribPointer(loc.kind, 1, gl.FLOAT, false, B, 20);
            gl.enableVertexAttribArray(loc.size); gl.vertexAttribPointer(loc.size, 1, gl.FLOAT, false, B, 24);
        }

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.clearColor(0, 0, 0, 0);

        const st = {
            w: 0, h: 0, dpr: 1, scale: 1,
            pan: [0.13 + index * 0.31, 0.27 + index * 0.17], vel: [0.0032, 0.0011], push: [0, 0],
            clock: 0, last: null, visible: true, drawn: false,
            mouse: null, drag: null, cascades: [], flashes: [], nextCascade: 2.5
        };

        function resize() {
            const r = canvas.getBoundingClientRect();
            st.dpr = Math.min(window.devicePixelRatio || 1, 2);
            st.w = r.width; st.h = r.height;
            canvas.width = Math.max(1, Math.round(r.width * st.dpr));
            canvas.height = Math.max(1, Math.round(r.height * st.dpr));
            gl.viewport(0, 0, canvas.width, canvas.height);
            /* la scatola copre sempre tutto il canvas; e' periodica, quindi non ha bordi */
            st.scale = Math.max(r.width, r.height) * 1.12;
            st.drawn = false;
        }

        /* ---- segnali fra i nodi ---- */
        function spawnCascade(now, start, forceRed, bigCascade) {
            const peaks = web.peaks, adj = web.adj;
            if (!peaks.length) return;
            if (start == null) {
                for (let tries = 0; tries < 40; tries++) {
                    const i = (Math.random() * peaks.length) | 0;
                    const sx = (((peaks[i].x + st.pan[0]) % 1) + 1) % 1 * st.scale;
                    const sy = (((peaks[i].y + st.pan[1]) % 1) + 1) % 1 * st.scale;
                    const lo = opt.interattiva ? 0.3 : 0.12, hi = opt.interattiva ? 0.64 : 0.95;
                    if (adj[i].length && sx > st.w * lo && sx < st.w * hi && sy > 0 && sy < st.h) { start = i; break; }
                }
                if (start == null) return;
            }
            const red = forceRed != null ? forceRed : (opt.rosso && Math.random() < 0.5);
            const hop = 0.85;
            const H = bigCascade ? 7 : 5, MAXA = bigCascade ? 26 : 12;
            const acts = [];
            const seen = new Set([start]);
            let front = [start];
            for (let h = 0; h < H && front.length && acts.length < MAXA; h++) {
                const next = [];
                for (const i of front) {
                    const nb = adj[i].filter((e) => !seen.has(e.j));
                    nb.sort(() => Math.random() - 0.5);
                    for (const e of nb.slice(0, h === 0 ? 3 : (bigCascade ? 2 : 1))) {
                        seen.add(e.j);
                        acts.push({ i, e, t0: now + h * hop, done: false });
                        next.push(e.j);
                    }
                }
                front = next;
            }
            st.flashes.push({ i: start, t0: now, red });
            st.cascades.push({ acts, red, end: now + H * hop + 2 });
        }

        function frame(t) {
            const r = canvas.getBoundingClientRect();
            if (Math.abs(r.width - st.w) > 1 || Math.abs(r.height - st.h) > 1) resize();
            if ((reduce && st.drawn) || !st.visible) { st.last = null; return; }

            const dt = st.last == null ? 0 : Math.min(0.05, (t - st.last) / 1000);
            st.last = t;
            if (!reduce) st.clock += dt;
            const now = st.clock;

            /* deriva lenta, piu' la spinta del trascinamento */
            const decay = Math.pow(0.1, dt);
            st.push[0] *= decay; st.push[1] *= decay;
            st.pan[0] += (st.vel[0] + st.push[0]) * dt;
            st.pan[1] += (st.vel[1] + st.push[1]) * dt;
            st.pan[0] -= Math.floor(st.pan[0]); st.pan[1] -= Math.floor(st.pan[1]);
            const breathe = 1 + 0.03 * Math.sin(now * 0.18);

            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform2f(loc.pan, st.pan[0], st.pan[1]);
            gl.uniform1f(loc.scale, st.scale);
            gl.uniform2f(loc.res, st.w, st.h);
            gl.uniform2f(loc.off, 0, 0);
            gl.uniform1f(loc.dpr, st.dpr);
            gl.uniform2f(loc.mouse, st.mouse ? st.mouse.x : -5000, st.mouse ? st.mouse.y : -5000);
            gl.uniform1f(loc.gain, big ? 0.3 : 0.36);

            /* particelle */
            bindAttribs(sbuf);
            gl.uniform1f(loc.s, breathe);
            gl.drawArrays(gl.POINTS, 0, web.N);
            /* aloni dei nodi */
            gl.uniform1f(loc.s, 1);
            gl.drawArrays(gl.POINTS, web.N, P);

            /* segnali */
            let m = 0;
            const put = (x, y, inten, red, size) => {
                if (m >= 600) return;
                const o = m * stride;
                dyn[o] = x; dyn[o + 1] = y; dyn[o + 2] = 0; dyn[o + 3] = 0;
                dyn[o + 4] = inten; dyn[o + 5] = red ? 3 : 2; dyn[o + 6] = size;
                m++;
            };
            if (!reduce) {
                if (now > st.nextCascade && st.cascades.length < 2) {
                    spawnCascade(now);
                    st.nextCascade = now + 5 + Math.random() * 4;
                }
                for (const cas of st.cascades) {
                    for (const a of cas.acts) {
                        const p = (now - a.t0) / 0.85;
                        if (p <= 0) continue;
                        const pk = web.peaks[a.i];
                        if (p < 1) {
                            /* una piccola luce con una breve scia */
                            for (let k = 0; k < 4; k++) {
                                const f = Math.max(0, p - k * 0.05);
                                put(pk.x + a.e.dx * f, pk.y + a.e.dy * f, (1 - k * 0.24) * Math.sin(Math.PI * Math.min(1, p * 1.1)) * 1.3, cas.red, 8 - k);
                            }
                        } else if (!a.done) {
                            a.done = true;
                            st.flashes.push({ i: a.e.j, t0: now, red: cas.red });
                        }
                    }
                }
                st.cascades = st.cascades.filter((cas) => now < cas.end);
                for (const f of st.flashes) {
                    const p = (now - f.t0) / 1.6;
                    if (p >= 1) continue;
                    const pk = web.peaks[f.i];
                    put(pk.x, pk.y, 1.1 * (1 - p), f.red, 16 + 22 * p);
                }
                st.flashes = st.flashes.filter((f) => now - f.t0 < 1.6);
            }
            if (m) {
                gl.bindBuffer(gl.ARRAY_BUFFER, dbuf);
                gl.bufferData(gl.ARRAY_BUFFER, dyn.subarray(0, m * stride), gl.DYNAMIC_DRAW);
                bindAttribs(dbuf);
                gl.uniform1f(loc.s, 1);
                gl.drawArrays(gl.POINTS, 0, m);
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
            const skip = (e) => e.target && e.target.closest && e.target.closest("a, button, img, input, textarea, select");
            const tap = (x, y) => {
                const bx = x / st.scale - st.pan[0], by = y / st.scale - st.pan[1];
                let best = -1, bd = 1e9;
                web.peaks.forEach((p, i) => {
                    if (!web.adj[i].length) return;
                    let dx = p.x - bx, dy = p.y - by;
                    dx -= Math.round(dx); dy -= Math.round(dy);
                    const d = dx * dx + dy * dy;
                    if (d < bd) { bd = d; best = i; }
                });
                if (best >= 0) spawnCascade(st.clock, best, opt.rosso, true);
            };
            host.addEventListener("pointerdown", (e) => {
                if (skip(e)) return;
                st.drag = { x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, p: local(e) };
            });
            host.addEventListener("pointermove", (e) => {
                if (e.pointerType === "mouse") st.mouse = local(e);
                const d = st.drag;
                if (!d) return;
                const dx = e.clientX - d.lx;
                d.lx = e.clientX;
                if (Math.abs(e.clientX - d.x0) > 6) d.moved = true;
                if (d.moved) {
                    st.pan[0] += dx / st.scale;
                    st.push[0] = dx / st.scale * 20;
                }
            });
            host.addEventListener("pointerup", (e) => {
                const d = st.drag;
                st.drag = null;
                if (!d || d.moved || Math.abs(e.clientY - d.y0) > 10) return;
                tap(d.p.x, d.p.y);
            });
            const leave = () => { st.mouse = null; st.drag = null; };
            host.addEventListener("pointerleave", leave);
            host.addEventListener("pointercancel", leave);
        }

        /* si ferma quando non e' sullo schermo */
        if ("IntersectionObserver" in window) {
            new IntersectionObserver((entries) => {
                entries.forEach((e) => { st.visible = e.isIntersecting; });
            }).observe(canvas);
        }

        resize();
        const loop = (t) => {
            frame(t || 0);
            if (!reduce) requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
        if (reduce) window.addEventListener("resize", () => { resize(); requestAnimationFrame(loop); });
    });

})();
