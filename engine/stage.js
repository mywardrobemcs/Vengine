// Draws any moment of the finished video: render(t). Everything is a function
// of t, so frames can be made in any order and on several pages at once.
const $ = i => document.getElementById(i), cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, k) => a + (b - a) * k;
const io = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, out = t => 1 - Math.pow(1 - t, 3);
const back = t => { t = cl(t); return t === 0 ? 0 : 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2); }, P = (t, a, d) => cl((t - a) / d);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;'), rich = s => esc(s).replace(/\*(.+?)\*/g, '<em>$1</em>');
const FPS = 30, arr = x => x == null ? [] : [].concat(x);
let D, J, B, W, H, tall, S, end, sfx, TONE;

window.setup = d => {
    D = d; J = d.job; B = J.brand || {}; toys = B.pictures || []; W = d.W; H = d.H; tall = H > W;
    const c = { paper: '#FAFAFA', ink: '#20242A', accent: '#E0612F', accent2: '#B4582E', dark: '#24425E', shade: 'rgba(30,30,40,.26)', hair: 'rgba(30,30,40,.12)', ...B.colors }, r = document.documentElement.style;
    TONE = B.tones?.length ? B.tones : ['#D7E3EE'];
    for (const [k, v] of Object.entries({ W: W + 'px', H: H + 'px', t0: TONE[0], ...c })) r.setProperty('--' + k, v);
    B.c = c; if (tall) document.body.classList.add('tall');
    $('addr').textContent = B.site || '';
    sfx = []; let t = 0, first = true;
    S = J.scenes.filter(s => !s.only || s.only === D.variant).map((s, i) => {
        const o = { ...s, type: s.type || 'film', a: t, i, tone: TONE[(s.tone ?? i) % TONE.length] }, m = D.meta[s.id], V = k => D.voice[`${s.id}.${k}`];
        if (o.type === 'film') {
            o.w = m.w; o.h = m.h; o.phone = m.w < m.h; o.s = o.phone ? (tall ? 1.82 : 1.16) : (tall ? .82 : 1.14); o.cx = W / 2; o.cy = tall ? 1130 : o.phone ? 470 : 505; o.top = o.phone ? (o.bar ? 58 : 0) : 44; o.edge = o.phone ? 11 : 0;
            if (o.full) { o.s = Math.max(W / m.w, H / m.h); o.top = o.edge = 0; o.cy = H / 2 + (tall ? 110 : 0); if (i) sfx.push(['pop', t]); }
            o.beats = s.beats.map((b, k) => ({ ...b, a: t + m.beats[k][0] / FPS, z: t + m.beats[k][1] / FPS, v: V(k) }));
            o.b = t + m.n / FPS; o.enter = first; first = false;
            o.downs = m.frames.flatMap((f, k) => f[2] && !m.frames[k - 1]?.[2] ? [k / FPS] : []);
            for (const k of o.downs) sfx.push([o.phone ? 'soft' : 'click', t + k]);
            o.cam = camera(o);
        } else {
            let q = t + (i ? .25 : .1);
            o.beats = (s.beats || []).map((b, k) => { const v = V(k), x = { ...b, a: q, v }; q += v.len + (b.gap ?? .35); x.z = q; return x; });
            o.b = Math.max(q, t + (s.hold || 0)); if (i) sfx.push(['whoosh', t - .12]);
            if (o.type === 'dm') { const w0 = o.beats[0], s = o.sentAt != null ? at(w0, o.sentAt) : w0.a + .85 + .16 * o.word.length, g = Math.max(s + .7, o.beats[1] ? at(o.beats[1], o.gotAt) : 0); for (let q = 0; q < o.word.length; q++) sfx.push(['soft', w0.a + .35 + q * .16]); sfx.push(['whoosh', s], ['pop', g], ['click', g + 1.5]); o.b = Math.max(o.b, g + 2.6); }
            if (o.type === 'story') o.beats.forEach(b => sfx.push(['pop', b.a]));
            if (o.type === 'steps') o.beats.forEach(b => sfx.push(['pop', b.a]));
        }
        o.notes = o.beats.flatMap(b => arr(b.note).map(n => ({ ...n, a: at(b, n.at) + .15, b: n.to ? at(b, n.to) : b.z - .1 })));
        for (const n of o.notes) if (n.text) sfx.push(['pop', n.a + .12]);
        if (o.chapter) { o.no = J.scenes.filter(x => x.chapter && (!x.only || x.only === D.variant)).findIndex(x => x.id === s.id) + 1; if (o.type === 'film') sfx.push(['whoosh', t]); }
        t = o.b; return o;
    });
    end = t;
    return { end, sfx: sfx.sort((a, b) => a[1] - b[1]), says: S.flatMap(s => s.beats.filter(b => b.say).map(b => [`${s.id}.${s.beats.indexOf(b)}`, b.a + .04])), chapters: S.filter(s => s.chapter).map(s => [s.a, s.chapter]) };
};
const words = b => (b.show || b.say || '').split(/\s+/).filter(Boolean), bare = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
// "at" is seconds into the beat, or a word of its line.
const at = (b, x) => { if (x == null) return b.a; if (typeof x === 'number') return b.a + x; const i = words(b).findIndex(w => bare(w) === bare(x)); return b.a + (i < 0 ? 0 : b.v.words[i]); };
const camera = o => {
    const mid = [o.w / 2, o.h / 2], K = [[o.a - 1, mid, 1]];
    for (const b of o.beats) for (const l of [...(b.look || b.zoom ? [{ on: b.look, zoom: b.zoom, at: 0 }] : []), ...(b.looks || [])]) {
        const a = Math.max(at(b, l.at), K.at(-1)[0] + .05), last = K.at(-1), z = l.zoom || (l.on ? 1.5 : 1);
        K.push([a, last[1], last[2]], [a + (l.sec || .85), l.on || mid, z]);
    }
    return K;
};
const metaOf = id => D.meta[id], frameAt = (id, s) => cl(Math.round(s * FPS), 0, metaOf(id).n - 1);
const src = (id, i) => `${D.dir}/clips/${id}/${String(i - i % metaOf(id).stride).padStart(5, '0')}.jpg`;
const rect = (id, k, i) => { const f = metaOf(id).frames; for (let d = 0; d < 90; d++) { if (f[i - d]?.[3][k]) return f[i - d][3][k]; if (f[i + d]?.[3][k]) return f[i + d][3][k]; } return null; };
const load = async (im, u) => { if (im.dataset.u !== u) { im.dataset.u = u; im.src = u; await im.decode(); } };

// ---- cards -----------------------------------------------------------------
let made = ''; const card = (id, html) => { if (made !== id) { $('card').innerHTML = html(); made = id; return true; } };
let toys = [];
const logo = n => (B.logo || '').replace('<svg', `<svg width="${n}" height="${n}"`), toy = i => toys[i % toys.length];
// A live crop of something filmed elsewhere in the video.
async function crop(el, pic, t, w, maxH) {
    const m = metaOf(pic.scene), bt = m.beats[pic.beat || 0], f = cl(Math.round(lerp(bt[0], bt[1] - 1, pic.at ?? .7) + (pic.live === false ? 0 : t * FPS * .8)), 0, m.n - 1);
    let r = rect(pic.scene, pic.look, f); if (!r) return 0; r = [...r];
    const pad = pic.pad ?? 0; r = [r[0] + r[2] * pad, r[1] + r[3] * pad, r[2] * (1 - 2 * pad), r[3] * (1 - 2 * pad)];
    if (maxH && r[3] / r[2] * w > maxH) { const h = r[2] * maxH / w; r[1] += (r[3] - h) * (pic.y ?? .5); r[3] = h; }
    const im = el.querySelector('img'), k = w / r[2];
    el.style.width = w + 'px'; el.style.height = r[3] * k + 'px'; im.style.width = m.w * k + 'px'; im.style.left = -r[0] * k + 'px'; im.style.top = -r[1] * k + 'px';
    await load(im, src(pic.scene, f)); return r[3] * k;
}
const CARDS = {
    // Big words over one to three real pictures: a cold open, a before and after.
    async peek(o, t) {
        const n = o.pics.length, L = t - o.a, open = o.i === 0;
        card(o.id, () => `${o.title ? `<h1 id=pt class=abs style="width:${W}px;padding:0 ${tall ? 70 : 160}px;top:${tall ? 250 : 70}px;font-size:${o.size || (tall ? 118 : 104)}px">${rich(o.title)}</h1>` : ''}${o.pics.map((p, i) => `<div id=pc${i} class=crop><img></div>${p.label ? `<div id=pl${i} class="tag abs" style="font-size:${tall ? 72 : 54}px">${esc(p.label)}</div>` : ''}`).join('')}<svg class="abs fill"><path id=pa pathLength=1 fill=none stroke=${B.c.accent2} stroke-width=${tall ? 15 : 11} stroke-linecap=round stroke-linejoin=round stroke-dasharray=1 /></svg>`);
        if (o.title) $('pt').style.transform = `scale(${open ? lerp(1.06, 1, out(P(L, 0, .35))) : back(P(L, .05, .45))})`;
        const top = o.title ? (tall ? 640 : 330) : (tall ? 300 : 90), room = (tall ? 1720 : 850) - top, w0 = tall ? (n === 1 ? 880 : 600) : (n === 1 ? 760 : n === 2 ? 640 : 520);
        for (let i = 0; i < n; i++) {
            const e = $('pc' + i), a = o.pics[i].on != null ? at(o.beats[0], o.pics[i].on) - o.a : i * .3, k = open && i === 0 ? 1 : back(P(L, a, .45));
            const h = await crop(e, o.pics[i], Math.max(0, L - a), w0, tall && n > 1 ? room / n * 1.12 : room), rot = n === 1 ? 0 : i % 2 ? 2.5 : -3;
            const x = n === 1 ? (W - w0) / 2 : tall ? (i % 2 ? W - w0 - 50 : 50) : (W - n * w0 - (n - 1) * 70) / 2 + i * (w0 + 70), y = tall && n > 1 ? top + i * (room - h) / (n - 1) : top + (room - h) / 2;
            e.style.left = x + 'px'; e.style.top = y + 'px'; e.style.opacity = cl(k * 4); e.style.transform = `rotate(${rot}deg) scale(${(.35 + .65 * k) * (1 + L * .006)})`; e.style.zIndex = i;
            const l = $('pl' + i); if (l) { l.style.zIndex = 9; l.style.left = x + w0 / 2 + 'px'; l.style.top = y + h - 30 + 'px'; l.style.transform = `translateX(-50%) rotate(-2deg) scale(${back(P(L, a + .25, .4))})`; }
        }
        if (n === 2 && o.arrow !== false) $('pa').setAttribute('d', tall ? `M150 ${top + room * .52}c-20 130 50 220 190 235m-58-60l62 62-74 50` : `M${W / 2 - 60} ${top - 34}c40-34 90-34 124 0m-6-46l10 52-52 0`), $('pa').style.strokeDashoffset = 1 - out(P(L, Math.max(.55, o.pics[1].on != null ? at(o.beats[0], o.pics[1].on) - o.a - .3 : 0), .45)); else $('pa').style.display = 'none';
    },
    // One big statement, a new one per beat if the beat brings its own.
    async words(o, t) {
        const b = o.beats.findLast(b => t >= b.a - .1) || o.beats[0], k = o.beats.indexOf(b), txt = b.big || o.big;
        card(o.id + k, () => `<div class="abs fill" style="display:grid;place-content:center;justify-items:center;gap:36px;padding:0 ${tall ? 80 : 180}px ${tall ? 120 : 110}px"><h1 id=wt style="font-size:${o.size || (tall ? 150 : 150)}px">${rich(txt)}</h1>${b.small || o.small ? `<div id=ws class=hand style="font-size:${tall ? 84 : 76}px;text-align:center">${esc(b.small || o.small)}</div>` : ''}</div>`);
        const s = o.i === 0 && k === 0 ? lerp(1.07, 1, out(P(t, 0, .4))) : back(P(t, b.a - .1, .42)); $('wt').style.transform = `scale(${s * (1 + (t - b.a) * .008)})`; if ($('ws')) $('ws').style.transform = `scale(${back(P(t, b.a + .5, .4))}) rotate(-2deg)`;
    },
    // A numbered recap: one line lands per beat.
    async steps(o, t) {
        card(o.id, () => `<div class="abs fill" style="display:grid;place-content:center;justify-items:center;gap:${tall ? 34 : 24}px;padding-bottom:${tall ? 0 : 90}px">${o.title ? `<h1 style="font-size:${tall ? 104 : 84}px;margin-bottom:20px;max-width:${W - 140}px">${rich(o.title)}</h1>` : ''}${o.items.map((x, i) => `<div class=step id=st${i} style="font-size:${tall ? 54 : 46}px;width:${tall ? 920 : 1180}px"><b style="width:${tall ? 88 : 76}px;height:${tall ? 88 : 76}px">${i + 1}</b>${esc(x)}</div>`).join('')}</div>`);
        o.items.forEach((_, i) => { const b = o.beats[Math.min(i, o.beats.length - 1)], a = o.beats.length >= o.items.length ? b.a - .05 : o.a + .4 + i * Math.max(.4, (o.b - o.a - 1) / o.items.length), k = back(P(t, a, .42)); $('st' + i).style.transform = `translateX(${(1 - k) * (i % 2 ? 300 : -300)}px)`; $('st' + i).style.opacity = cl(k * 3); });
    },
    // The name, ringed by pictures.
    async brand(o, t) {
        const N = Math.min(12, toys.length), L = t - o.a;
        card(o.id, () => `<div class=abs id=tt style="width:${W}px;top:${tall ? 820 : 320}px;display:grid;justify-items:center;gap:26px"><div style="display:flex;align-items:center;gap:26px;font-size:84px;font-weight:750;letter-spacing:-.035em">${logo(104)}${esc(o.title || B.name)}</div><div class=hand style="font-size:74px;text-align:center;max-width:${W - 120}px">${esc(o.sub || '')}</div></div>${Array.from({ length: N }, (_, i) => `<img class=toy id=ty${i} src="${toy(i + (o.shift || 0))}" width=250>`).join('')}`);
        $('tt').style.transform = `scale(${.7 + .3 * back(P(L, 0, .5))})`; $('tt').style.opacity = P(L, 0, .2);
        for (let i = 0; i < N; i++) { const g = i / N * Math.PI * 2 - Math.PI / 2 + .26, k = back(P(L, .2 + i * .06, .5)), e = $('ty' + i), x = W / 2 + Math.cos(g) * (tall ? 380 : 770) - 125, y = (tall ? 950 : 435) + Math.sin(g) * (tall ? 660 : 325) - 125; e.style.left = x + 'px'; e.style.top = y + Math.sin(t * 2.2 + i) * 9 + 'px'; e.style.transform = `scale(${k}) rotate(${Math.sin(t * 1.7 + i * 2) * 5}deg)`; }
    },
    // A true story, a screen at a time, on the dark: huge lines that land on their words (`lines`), or the source's own words with the part that matters marked (`proof`).
    async story(o, t) {
        const b = o.beats.findLast(b => t >= b.a - .06) || o.beats[0], k = o.beats.indexOf(b), L = arr(b.lines).map(x => typeof x === 'string' ? { t: x } : x), q = b.proof, mark = s => esc(s).replace(/\*(.+?)\*/, '<mark id=pm>$1</mark>');
        card(o.id + k, () => `<div class="abs fill dark"></div><div class="abs fill" id=sg style="display:grid;place-content:center;justify-items:center;gap:${tall ? 22 : 12}px;padding:${tall ? '260px 60px 160px' : '40px 140px 150px'}">${q ? `<div class=proof><small>${esc(q.source)}</small><p>${mark(q.quote)}</p></div>` : L.map((x, i) => `<h1 id=sl${i} style="font-size:${x.size || (tall ? 200 : 170)}px">${rich(x.t)}</h1>`).join('')}</div>`);
        const s = t - b.a; $('sg').style.transform = `scale(${1 + .1 * (1 - out(P(s, 0, .22))) + .03 * cl(s / Math.max(.5, b.z - b.a))})`;
        L.forEach((x, i) => { const p = x.at == null ? (i ? P(s, i * .25, .25) : 1) : P(t, at(b, x.at) - .05, .25); $('sl' + i).style.transform = `scale(${back(p)})`; });
        if (q) $('pm').style.backgroundSize = `${io(P(t, (q.at != null ? at(b, q.at) : b.a + .5), .7)) * 100}% 100%`;
    },
    // Comment a word, get a message: typed, sent, answered. Drawn plainly, it is nobody's app.
    async dm(o, t) {
        const w = 900, b = o.beats, a1 = b[0].a + .35, word = o.word, sent = o.sentAt != null ? at(b[0], o.sentAt) : a1 + .16 * word.length + .5, got = Math.max(sent + .7, b[1] ? at(b[1], o.gotAt) : 0), tap = got + 1.5;
        card(o.id, () => `<h1 class=abs id=dt style="width:${W}px;padding:0 70px;top:${tall ? 230 : 60}px;font-size:${o.size || 118}px">${rich(o.title)}</h1>
            <div class="abs chat" id=dc style="width:${w}px;left:${(W - w) / 2}px;top:${tall ? 560 : 250}px"><small>Comments</small><div class=row id=dy><i>You</i><div class=say>${esc(word)}</div></div><div class=write><span id=dw></span><b id=ds>Post</b></div></div>
            <div class="abs chat" id=dm style="width:${w}px;left:${(W - w) / 2}px;top:${tall ? 1010 : 560}px"><small>Messages</small><div class=row><i class=me>${logo(74)}</i><div class=say><strong>${esc(B.name)}</strong>${esc(o.reply)}<div class=lnk id=dl>${esc(o.link || B.site)}</div></div></div></div>
            ${o.sub ? `<div class="abs hand" id=dz style="width:${W}px;text-align:center;top:${tall ? 1480 : 940}px;font-size:76px">${esc(o.sub)}</div>` : ''}<svg class="abs fill"><circle id=dh r=36 fill=${B.c.ink} fill-opacity=.22 stroke=#fff stroke-width=5 /></svg>`);
        const L = t - o.a, n = t < sent ? Math.floor(cl((t - a1) / (.16 * word.length)) * word.length + .001) : 0, y0 = tall ? 560 : 250;
        $('dt').style.transform = `scale(${back(P(L, 0, .45))})`; $('dc').style.transform = `scale(${back(P(L, .12, .45))})`;
        $('dw').textContent = n ? word.slice(0, n) + '|' : 'Add a comment'; $('dw').style.opacity = n ? 1 : .45; $('ds').style.transform = `scale(${1 - .12 * Math.max(0, 1 - Math.abs(t - sent) / .12)})`;
        $('dy').style.opacity = P(t, sent, .12); $('dy').style.transform = `scale(${back(P(t, sent, .4))})`;
        const k = back(P(t, got, .5)); $('dm').style.opacity = P(t, got, .12); $('dm').style.transform = `translateY(${(1 - k) * 260}px) scale(${.8 + .2 * k})`;
        const hit = P(t, tap, .35); $('dl').style.transform = `scale(${1 - .07 * Math.sin(Math.PI * hit)})`; if ($('dz')) $('dz').style.transform = `rotate(-2deg) scale(${back(P(t, tap + .2, .45))})`;
        const A = [W - 175, y0 + 308], box = $('dl').getBoundingClientRect(), Z = [box.left + box.width * .6, box.top + box.height * .55], m = io(P(t, got + .45, .8)), s0 = io(P(t, a1 - .3, .6));
        $('dh').setAttribute('cx', lerp(lerp(W * .7, A[0], s0), Z[0], m)); $('dh').setAttribute('cy', lerp(lerp(H * .8, A[1], s0), Z[1], m));
    },
    // The ending: a wall of pictures behind one ask.
    async outro(o, t) {
        const cols = tall ? 5 : 9, rows = tall ? 10 : 7, s = tall ? 270 : 250, L = t - o.a, w = tall ? 920 : 1160;
        card(o.id, () => `<div id=wall class=abs>${toys.length ? Array.from({ length: cols * rows }, (_, i) => `<img class=toy src="${toy(i * 7 + Math.floor(i / cols) * 3)}" width=${s - 50} style="left:${(i % cols) * s + (Math.floor(i / cols) % 2) * s / 2}px;top:${Math.floor(i / cols) * (s - 10)}px">`).join('') : ''}</div><div class="abs fill" style="display:grid;place-items:center;padding-bottom:${tall ? 60 : 130}px"><div id=ob class=box style="gap:${tall ? 40 : 30}px;padding:${tall ? '76px 50px 70px' : '58px 80px 54px'};width:${w}px">${logo(tall ? 130 : 110)}<h1 style="font-size:${o.size || 104}px">${rich(o.title)}</h1><div id=ou class=pill style="font-size:${Math.min(tall ? 66 : 62, 1500 / String(o.pill || B.site).length)}px;padding:26px 56px 30px">${esc(o.pill || B.site)}</div>${o.sub ? `<div class=hand style="font-size:${tall ? 66 : 58}px">${esc(o.sub)}</div>` : ''}</div></div>`);
        $('wall').style.transform = `translate(${-s * .7 - L * 22}px,${-s * .4 - L * 14}px)`; $('wall').style.opacity = P(L, 0, .3) * .95; $('ob').style.transform = `scale(${back(P(L, .1, .5))})`;
        const u = o.beats.at(-1)?.a ?? o.a; $('ou').style.transform = `scale(${1 + (t > u ? .05 * Math.abs(Math.sin((t - u) * 3)) : 0)})`;
    },
};

// ---- captions: a few words at a time, lit as they are said -------------------
const chunks = b => {
    if (b.ch) return b.ch; const w = words(b), max = tall ? 44 : 78, C = []; let c = [], n = 0;
    w.forEach((x, i) => { c.push([x, b.v.words[i]]); n += x.length + 1; const stop = /[.!?]$/.test(x) || (/[,:;…]$/.test(x) && n > max * .55); if (i === w.length - 1 || (stop && n > max * .4) || n + (w[i + 1]?.length || 0) > max) { C.push(c); c = []; n = 0; } });
    // never leave one lonely word on screen
    if (C.length > 1 && C.at(-1).length === 1) C.at(-2).push(...C.pop());
    return b.ch = C;
};
const caption = (o, t) => {
    const b = o.beats.findLast(b => t >= b.a - .02), c = $('cap'), hide = !b || !b.say || t > b.a + b.v.len + .4 || o.captions === false || (o.full && o.title) || (tall && o.type !== 'film' && o.type !== 'brand' && o.type !== 'story' && !o.captions);
    c.style.display = hide ? 'none' : 'flex'; if (hide) return;
    const s = t - b.a, C = chunks(b), g = C.findLast(g => s >= g[0][1] - .08) || C[0], N = b.v.len;
    c.innerHTML = '<div>' + g.map(([x, a], i) => { const z = g[i + 1]?.[1] ?? C[C.indexOf(g) + 1]?.[0][1] ?? N; return `<span class="${s >= a - .04 ? (s < z - .04 ? 'now' : 'on') : ''}">${esc(x)}</span>`; }).join(' ') + '</div>';
    if (tall) Object.assign(c.style, { top: o.full || o.type === 'story' ? '250px' : '150px', height: '250px' }); else Object.assign(c.style, { top: 'auto', bottom: '58px' });
};

window.render = async t => {
    const o = S.findLast(s => t >= s.a) || S[0], prev = S[o.i - 1], hex = x => [1, 3, 5].map(j => parseInt(x.slice(j, j + 2), 16)), A = hex(prev?.tone || o.tone), Z = hex(o.tone), k0 = P(t, o.a, .5);
    document.body.style.background = `rgb(${A.map((v, j) => Math.round(lerp(v, Z[j], k0)))})`;
    if (B.pattern) $('bg').style.background = `url("data:image/svg+xml,${encodeURIComponent(B.pattern)}") ${-t * 9}px ${-t * 6}px`;
    const isFilm = o.type === 'film'; $('scene').style.display = isFilm ? '' : 'none'; $('card').style.display = isFilm ? 'none' : ''; document.body.classList.toggle('phone', !!o.phone && !o.full); document.body.classList.toggle('full', !!o.full || o.type === 'story'); document.body.classList.toggle('night', o.type === 'story');
    let ink = '', tags = '', dim = null;
    if (!isFilm) await CARDS[o.type](o, t);
    else {
        const i = frameAt(o.id, t - o.a); await load($('im'), src(o.id, i));
        $('view').style.width = o.w + 'px'; $('view').style.height = o.h + 'px'; $('win').style.width = o.w + o.edge * 2 + 'px'; document.body.classList.toggle('barred', !!o.bar);
        // bar: "type" writes the address first, and the page appears once it is there.
        const site = B.site || '', typed = o.bar === 'type' ? cl((t - o.a - .25) / .9) : 1; $('addr').textContent = site.slice(0, Math.round(site.length * typed)) + (typed < 1 ? '|' : ''); $('im').style.opacity = o.bar === 'type' ? P(t, o.a + 1.2, .18) : 1;
        const pos = q => typeof q === 'string' ? (r => r ? [r[0] + r[2] / 2, r[1] + r[3] / 2] : [o.w / 2, o.h / 2])(rect(o.id, q, i)) : q;
        let j = 0; while (j < o.cam.length - 1 && t >= o.cam[j + 1][0]) j++;
        const a = o.cam[j], b = o.cam[Math.min(j + 1, o.cam.length - 1)], k = a === b ? 1 : io(P(t, a[0], b[0] - a[0])), pa = pos(a[1]), pb = pos(b[1]);
        const z = lerp(a[2], b[2], k) + Math.sin(t * .6) * .004, x = lerp(pa[0], pb[0], k), y = lerp(pa[1], pb[1], k), s = o.s * z, ww = o.w * s, hh = o.h * s;
        let x0 = o.cx - x * s, y0 = o.cy - y * s;
        if (o.full) { x0 = cl(x0, W - ww, 0); y0 = cl(y0, H - hh, 0); }
        // Tall: the words own the top, so the window starts below them, and slides up behind a soft edge to show something low down.
        else if (tall) { y0 += o.top * s; const y1 = 430 + o.top * o.s; y0 = cl(y0, Math.min(y1, H - 60 - hh), y1); x0 = ww > W - 80 ? cl(x0, W - 40 - ww, 40) : (W - ww) / 2; }
        else if (o.phone) { x0 = ww > W - 80 ? cl(x0, W - 40 - ww, 40) : (W - ww) / 2; y0 = hh > H - 170 ? cl(y0, Math.min(40, H - 150 - hh), 40) : (H - 130 - hh) / 2; }
        else { x0 = ww > W - 80 ? cl(x0, W - 40 - ww, 40) : (W - ww) / 2; if (hh > H - 250) y0 = cl(y0, H - 190 - hh, 62); }
        const inn = o.full ? 1 : back(P(t, o.a, o.enter ? .55 : .45)), X = q => x0 + q * s, Y = q => y0 + q * s + (1 - inn) * H * (o.i ? .8 : .12);
        $('clip').style.maskImage = tall && !o.full && y0 - o.top * s < 425 ? 'linear-gradient(transparent 408px,#000 440px)' : '';
        $('win').style.transform = `translate(${X(0) - o.edge * s}px,${Y(0) - (o.top + o.edge) * s}px) scale(${s})`;
        for (const n of o.notes) {
            if (t < n.a || t > n.b) continue; const r = n.on ? rect(o.id, n.on, i) : [o.w / 2, o.h / 2, 0, 0]; if (!r) continue;
            const st = n.style || (n.text ? 'none' : 'circle'), pad = st === 'circle' ? 14 : 9, rx = X(r[0]) - pad, ry = Y(r[1]) - pad, rw = r[2] * s + pad * 2, rh = r[3] * s + pad * 2, kk = out(P(t, n.a, .45)), op = P(-t, -n.b, .18);
            if (st === 'box') dim = [rx, ry, rw, rh, P(t, n.a, .3) * op];
            if (st === 'circle') { const cx = rx + rw / 2, cy = ry + rh / 2, u = rw / 2 * 1.1, v = rh / 2 * 1.22; let d = ''; for (let q = 0; q <= 44; q++) { const g = -2.2 + q / 44 * 6.9, w = 1 + .035 * Math.sin(g * 2) + q * .0016; d += (q ? 'L' : 'M') + (cx + Math.cos(g) * u * w).toFixed(1) + ' ' + (cy + Math.sin(g) * v * w).toFixed(1); } ink += `<path d="${d}" pathLength=1 fill=none stroke=${B.c.accent} stroke-width=${tall ? 11 : 8} stroke-linecap=round stroke-dasharray=1 stroke-dashoffset=${1 - kk} opacity=${op} />`; }
            if (n.text) {
                const f = tall ? 76 : 58, tw = n.text.length * f * .4 + 52, side = n.side || 'top', tx = cl(side === 'right' ? rx + rw + tw / 2 + 34 : side === 'left' ? rx - tw / 2 - 34 : rx + rw / 2, tw / 2 + 20, W - tw / 2 - 20), raw = side === 'right' || side === 'left' ? ry + rh / 2 + f * .7 : side === 'top' ? ry + (st === 'none' ? 40 : -30) : ry + rh + 34 + f * 1.3;
                const ty = cl(raw, tall ? 500 : f * 1.6 + 14, tall ? H - 240 : 890);
                tags += `<div class="tag abs" style="font-size:${f}px;left:${tx}px;top:${ty}px;opacity:${op};transform:translate(-50%,-100%) scale(${back(P(t, n.a + .12, .4))}) rotate(${-2 + Math.sin(t * 3) * .8}deg)">${esc(n.text)}</div>`;
            }
        }
        const F = metaOf(o.id).frames, fr = F[i], ux = X(fr[0]), uy = Y(fr[1]);
        for (const c of o.downs) { const q = (t - o.a - c) / .5; if (q >= 0 && q < 1) { const f = F[Math.round(c * FPS)]; ink += `<circle cx=${X(f[0])} cy=${Y(f[1])} r=${14 + out(q) * 64} fill=none stroke=${B.c.accent} stroke-width=${9 * (1 - q)} opacity=${1 - q} />`; } }
        if (!o.full) ink += o.phone ? `<circle cx=${ux} cy=${uy} r=${fr[2] ? 34 : 42} fill="${B.c.ink}" fill-opacity=${fr[2] ? .34 : .18} stroke=#fff stroke-width=5 />`
            : `<g transform="translate(${ux} ${uy}) scale(${2.1 * (fr[2] ? .86 : 1)})"><path d="M0 0v21.500l5.300-4.900 3.500 8.200 4-1.700-3.500-8h7.200z" fill="${B.c.ink}" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></g>`;
    }
    if (o.full && o.title) tags += `<h1 class=abs style="width:${W}px;padding:0 70px;top:${tall ? 262 : 70}px;font-size:${o.size || Math.min(124, Math.floor((W - 140) / (o.title.replace(/\*/g, '').length * .66)))}px;transform:scale(${back(P(t, o.a + .05, .4))})">${rich(o.title)}</h1>${o.pill ? `<div class=abs style="width:${W}px;top:${tall ? 420 : 860}px;display:grid;place-items:center;transform:scale(${back(P(t, o.a + .3, .4))})"><div class=pill style="font-size:50px;padding:20px 52px 26px">${esc(o.pill)}</div></div>` : ''}`;
    if (o.tag) tags += `<div class="abs hand" style="width:${W}px;text-align:center;top:${tall ? 165 : 20}px;font-size:${tall ? 56 : 44}px">${esc(o.tag)}</div>`;
    // Where we are in a how-to: "Step 1", above the words.
    const st = $('stepno'); st.style.display = o.step ? '' : 'none';
    if (o.step) { st.textContent = o.step; st.style.top = (tall ? 78 : 40) + 'px'; st.style.transform = `translateX(-50%) scale(${prev?.step === o.step ? 1 : back(P(t, o.a, .45))})`; }
    $('ink').innerHTML = ink; $('tags').innerHTML = tags;
    $('dim').style.cssText = dim?.[4] > 0 ? `border-radius:20px;left:${dim[0]}px;top:${dim[1]}px;width:${dim[2]}px;height:${dim[3]}px;box-shadow:0 0 0 6px ${B.c.accent},0 0 0 3000px rgba(29,42,36,.3);opacity:${dim[4]}` : 'display:none';
    const showChap = o.chapter && t < o.a + 2.3 && isFilm; $('chap').style.display = showChap ? 'flex' : 'none';
    if (showChap) { $('chap').innerHTML = `<b>${o.no}</b>${esc(o.chapter)}`; const k = back(P(t, o.a, .45)), q = io(P(t, o.a + 1.95, .35)); Object.assign($('chap').style, { left: '60px', top: tall ? '160px' : '46px', transform: `translateX(${(k - 1) * 900 - q * 900}px)` }); }
    caption(o, t); if (showChap && tall) $('cap').style.display = 'none';
    if (!tall) { const x = 30 + t / end * (W - 80); $('line').innerHTML = `<path d="M0 1061 ${Array.from({ length: Math.ceil(x / 16) }, (_, i) => `L${Math.min(x, i * 16)} ${1061 + Math.sin(i * .55) * 3.2}`).join(' ')}" fill=none stroke=${B.c.accent2} stroke-width=7 stroke-linecap=round /><g transform="translate(${x} 1052) rotate(${t / end * 5200})">${B.marker || `<circle r=16 fill=${B.c.accent} />`}</g>`; }
};

// The cover or thumbnail: a few huge words and one real picture.
window.thumb = async () => {
    document.body.classList.remove('full', 'night');
    const T = J.thumb || {}, pics = T.pics || []; for (const i of ['scene', 'stepno', 'dim', 'chap', 'cap', 'line', 'ink', 'tags']) $(i).style.display = 'none';
    document.body.style.background = T.tone || TONE[(T.toneNo ?? 0) % TONE.length]; if (B.pattern) $('bg').style.background = `url("data:image/svg+xml,${encodeURIComponent(B.pattern)}")`;
    $('card').style.display = ''; made = '';
    $('card').innerHTML = `<h1 class=abs id=th style="${tall ? `width:${W}px;padding:0 60px;top:300px;font-size:${T.size || 150}px` : `width:${pics.length ? 960 : W - 120}px;left:60px;font-size:${T.size || 158}px;text-align:${pics.length ? 'left' : 'center'}`};font-weight:800">${rich(T.text)}</h1>${pics.map((p, i) => `<div id=q${i} class=crop style="border:14px solid #fff"><img></div>`).join('')}<div class=abs style="${tall ? `left:0;width:${W}px;justify-content:center;top:${H - 330}px;font-size:54px` : `left:64px;top:${H - 130}px;font-size:46px`};display:flex;align-items:center;gap:18px;font-weight:750;letter-spacing:-.02em">${logo(tall ? 76 : 66)}${esc(B.name)}</div>`;
    const th = $('th'); if (!tall) { for (let f = T.size || 158; th.offsetHeight > 720 && f > 60; f -= 6) th.style.fontSize = f + 'px'; th.style.top = (H - 90 - th.offsetHeight) / 2 + 'px'; }
    const base = tall ? 340 + th.offsetHeight : 0, room = tall ? H - 400 - base : 900;
    for (const [i, p] of pics.entries()) { const w = tall ? (pics.length > 1 ? 560 : 820) : (pics.length > 1 ? 520 : 780), e = $('q' + i), h = await crop(e, { ...p, live: false }, 0, w, room - (pics.length - 1) * 120); e.style.left = tall ? (pics.length > 1 ? (i ? W - w - 40 : 40) : (W - w) / 2) + 'px' : W - w - 70 - (pics.length > 1 && !i ? 270 : 0) + 'px'; e.style.top = (tall ? base + (pics.length > 1 ? i * (room - h) : (room - h) / 2) : pics.length > 1 ? (i ? H - h - 60 : 60) : (H - h) / 2) + 'px'; e.style.transform = `rotate(${i ? 3 : pics.length > 1 ? -3 : 3}deg)`; }
};
