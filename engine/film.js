// node film.js <work dir> : films every "film" scene of work/job.json.
// The voice is recorded first (work/voice.json), so each beat lasts exactly
// as long as its line, or as long as its moves need.
const fs = require('fs'), path = require('path');
const { launch } = require('./browser'), clock = require('./clock');
const work = path.resolve(process.argv[2]), job = JSON.parse(fs.readFileSync(`${work}/job.json`)), voice = JSON.parse(fs.readFileSync(`${work}/voice.json`));
const STRIDE = +(process.env.FILM_STRIDE || 1), LANES = +(process.env.FILM_LANES || 3), FPS = 30, TRIES = STRIDE > 1 ? 1 : 3;
const DEVICE = {
    desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
    phone: { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};
const abs = u => new URL(u, job.base_url).href;
const MARK = () => ({ name: 'film', value: '1', url: job.base_url });
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const letters = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');

async function film(browser, state, scene) {
    const dev = DEVICE[scene.device || (job.kind === 'reel' ? 'phone' : 'desktop')];
    const ctx = await browser.newContext({ ...dev, ...(scene.as === 'guest' ? {} : { storageState: state }) });
    // Being filmed must never count as a visit.
    if (job.base_url) await ctx.addCookies([MARK()]);
    await ctx.route(/\/(analytics\/track|track-click)|googletagmanager|google-analytics|clarity\.ms|connect\.facebook/, r => r.fulfill({ status: 204, body: '' }));
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    await p.addInitScript(clock);
    const cdp = await ctx.newCDPSession(p), dir = `${work}/clips/${scene.id}`;
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const W = dev.viewport.width, H = dev.viewport.height, hand = { x: W * .7, y: H * .75, down: 0 }, log = { w: W, h: H, frames: [], beats: [] };
    let filled = false, n = 0, watch = [], beat = null, since = 0;

    const settle = async () => {
        await p.waitForLoadState('load'); await p.waitForTimeout(700);
        await p.evaluate(css => { if (css) { const s = document.createElement('style'); s.textContent = css; document.head.append(s); } __rec(true); }, [job.hide, scene.hide].filter(Boolean).map(h => `${h}{display:none!important}`).join(''));
        await aim();
    };
    // full: one thing on the page, on its own, over the whole picture.
    const alone = scene.full ? `body *{visibility:hidden!important}${scene.full.split(',').map(x => x + ' *').join(',')}{visibility:visible!important}${scene.full}{visibility:visible!important;position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;margin:0!important;border-radius:0!important;z-index:99999!important;background:${(job.brand?.tones || ['#eee'])[(scene.tone || 0) % (job.brand?.tones?.length || 1)]}!important}` : '';
    const aim = async () => {
        for (const s of watch) {
            const h = await p.locator(s).filter({ visible: true }).first().elementHandle({ timeout: 250 }).catch(() => null);
            if (h) await p.evaluate(([k, e]) => { __watch[k] = e; }, [s, h]).catch(() => {});
        }
    };
    const shoot = async (k = 1) => {
        for (let i = 0; i < k; i++) {
            if (watch.length && n % 12 === 0) await aim();
            let r;
            try { r = await p.evaluate(dt => { __tick(dt); return __rects(); }, 1000 / FPS); }
            catch { await settle(); r = await p.evaluate(dt => { __tick(dt); return __rects(); }, 1000 / FPS); }
            if (n % STRIDE === 0) {
                const s = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, optimizeForSpeed: true });
                fs.writeFileSync(`${dir}/${String(n).padStart(5, '0')}.jpg`, Buffer.from(s.data, 'base64'));
            }
            log.frames.push([Math.round(hand.x * 10) / 10, Math.round(hand.y * 10) / 10, hand.down, r]);
            n++;
        }
    };
    const find = async s => { const l = p.locator(s).filter({ visible: true }).first(); await l.waitFor({ state: 'visible' }); return l; };
    // Brings an off-screen thing into view the way a person would: by scrolling.
    const box = async (s, live = true) => {
        const l = await find(s); let b = await l.boundingBox();
        if (b.y < 60 || b.y + Math.min(b.height, H * .6) > H - 60) {
            if (live) { await l.evaluate((e, h) => { const r = e.getBoundingClientRect(); __glide(scrollY + r.top - Math.max(90, (h - r.height) / 2), 600); }, H); await shoot(20); }
            else await l.scrollIntoViewIfNeeded();
            b = await l.boundingBox();
        }
        return b;
    };
    const glide = async (x, y, k = 16) => {
        const a = hand.x, c = hand.y, bend = hand.down ? 0 : Math.min(60, Math.hypot(x - a, y - c) * .12);
        for (let i = 1; i <= k; i++) {
            const e = ease(i / k);
            hand.x = a + (x - a) * e; hand.y = c + (y - c) * e - Math.sin(Math.PI * e) * bend;
            await p.mouse.move(hand.x, hand.y); await shoot();
        }
    };
    const down = async () => { hand.down = 1; await p.mouse.down(); }, up = async () => { hand.down = 0; await p.mouse.up(); };
    const wordAt = w => {
        const v = voice[`${scene.id}.${log.beats.length - 1}`], list = beat.show_words || (beat.show || beat.say).split(/\s+/), i = list.findIndex(x => letters(x) === letters(w));
        if (i < 0) throw new Error(`the line has no word "${w}"`);
        return v.words[i];
    };
    const moves = {
        async click(s, o = {}) {
            const b = await box(s); await glide(b.x + b.width * (o.x ?? .5), b.y + b.height * (o.y ?? .5), o.slow ? 24 : 15);
            await shoot(3); await down(); await shoot(3); await up(); await shoot(2);
        },
        async type(s, text) {
            await moves.click(s, { x: .3 });
            for (let i = 0; i < text.length; i++) { await p.keyboard.type(text[i]); await shoot(2 + (text[i] === ' ' ? 1 : 0) + (i % 7 === 3 ? 1 : 0)); }
        },
        // Typed where the caret already is.
        async keys(text) { for (const c of text) { await p.keyboard.type(c); await shoot(c === ' ' ? 3 : 2); } },
        // Clicks right after these words in a text box.
        async caret(s, words) {
            await box(s);
            const at = await (await find(s)).evaluate((e, w) => {
                const i = e.value.indexOf(w); if (i < 0) return null;
                const c = getComputedStyle(e), h = parseFloat(c.lineHeight) || 20, r = e.getBoundingClientRect(), y = parseFloat(c.paddingTop) + (e.value.slice(0, i).split('\n').length - .5) * h;
                if (y - e.scrollTop > r.height - h) e.scrollTop = y - r.height / 2;
                return { x: r.x + r.width * .45, y: r.y + y - e.scrollTop, end: i + w.length };
            }, words);
            if (!at) throw new Error('those words are not in the box');
            await glide(at.x, at.y); await shoot(2); await p.mouse.down(); await p.mouse.up();
            await (await find(s)).evaluate((e, i) => { e.focus(); e.setSelectionRange(i, i); }, at.end); await shoot(4);
        },
        // Chooses the first entry of a drop-down that has these words.
        async pick(s, words) { await moves.point(s); const l = await find(s), v = await l.evaluate((e, w) => [...e.options].find(o => o.text.includes(w))?.value, words); if (v === undefined) throw new Error('no such choice'); await l.selectOption(v); await shoot(8); },
        // A file of the site's own, given to a file box.
        async upload(s, u) { const r = await p.request.get(abs(u)); if (!r.ok()) throw new Error(`the file answered ${r.status()}`); await (await find(s)).setInputFiles({ name: u.split('/').pop(), mimeType: r.headers()['content-type'] || 'application/octet-stream', buffer: await r.body() }); await shoot(6); },
        async clear(s) { await (await find(s)).fill(''); await shoot(2); },
        async press(key) { await p.keyboard.press(key); await shoot(3); },
        async point(s, o = {}) { const b = await box(s); await glide(b.x + b.width * (o.x ?? .5), b.y + b.height * (o.y ?? .5), 18); },
        async scroll(to, sec = .8) {
            if (typeof to === 'number') await p.evaluate(([d, ms]) => __glide(scrollY + d, ms), [to, sec * 1000]);
            else await (await find(to)).evaluate((e, ms) => __glide(scrollY + e.getBoundingClientRect().top - 90, ms), sec * 1000);
            await shoot(Math.ceil(sec * FPS) + 2);
        },
        // Scrolls inside a panel or sheet rather than the page.
        async scrollin(s, by, sec = .8) { await (await find(s)).evaluate((e, [d, ms]) => __glide(e.scrollTop + d, ms, e), [by, sec * 1000]); await shoot(Math.ceil(sec * FPS) + 2); },
        // A range input dragged through each of the given shares (0-1).
        async slide(s, ...stops) {
            const b = await box(s), v = await (await find(s)).evaluate(e => (e.value - e.min) / ((e.max || 100) - e.min)), x = f => b.x + 8 + (b.width - 16) * f, y = b.y + b.height / 2;
            await glide(x(v), y, 16); await down(); await shoot(2);
            for (const f of stops) { await glide(x(f), y, 26); await shoot(6); }
            await up(); await shoot(4);
        },
        // Pressed at the first point and dragged through the rest; points are shares of the element.
        async drag(s, points, sec = 1.6) {
            const b = await box(s), P = points.map(([x, y]) => [b.x + b.width * x, b.y + b.height * y]);
            await glide(...P[0], 12); await down();
            const per = Math.max(4, Math.round(sec * FPS / Math.max(1, P.length - 1)));
            for (const q of P.slice(1)) await glide(...q, per);
            await up(); await shoot(4);
        },
        // Freehand: a shape name and where it goes, or a list of points. Shares of the element.
        async draw(s, shape, o = {}) {
            const b = await box(s, false), { x = .5, y = .5, w = .2, h = w, from = 0, to = 1 } = o, N = 40, sq = b.width / b.height;
            const L = Array.isArray(shape) ? shape.map(([u, v]) => [b.x + b.width * u, b.y + b.height * v]) : Array.from({ length: N + 1 }, (_, i) => {
                const a = (from + (to - from) * i / N) * Math.PI * 2 - Math.PI / 2, wob = 1 + .025 * Math.sin(a * 3);
                if (shape === 'line') return [b.x + b.width * (x + w * (i / N - .5)), b.y + b.height * (y + h * (i / N - .5))];
                return [b.x + b.width * (x + Math.cos(a) * w / 2 * wob), b.y + b.height * (y + Math.sin(a) * h * sq / 2 * wob)];
            });
            if (shape === 'dot') { await glide(...[b.x + b.width * x, b.y + b.height * y], 8); await down(); await shoot(3); await up(); return shoot(4); }
            await glide(...L[0], 9); await down();
            const k = Math.round((o.sec || .9) * FPS);
            for (let i = 1; i <= k; i++) {
                const t = i / k * (L.length - 1), a = Math.floor(t), c = Math.min(L.length - 1, a + 1), u = t - a;
                hand.x = L[a][0] + (L[c][0] - L[a][0]) * u; hand.y = L[a][1] + (L[c][1] - L[a][1]) * u;
                await p.mouse.move(hand.x, hand.y); await shoot();
            }
            await up(); await shoot(5);
        },
        async wait(sec) { await shoot(Math.round(sec * FPS)); },
        // Hold until the voice reaches this word of the line.
        async on(word) { const at = since + Math.round(wordAt(word) * FPS); if (at > n) await shoot(at - n); },
        async until(s) { for (let i = 0; i < 150; i++) { if (await p.locator(s).filter({ visible: true }).count()) return; await shoot(); } throw new Error(`never appeared: ${s}`); },
        // In "before": fill the picture now, so what is drawn next is drawn at that size.
        async full() { if (!alone || filled) return; filled = true; await p.evaluate(c => { const s = document.createElement('style'); s.textContent = c; document.head.append(s); dispatchEvent(new Event('resize')); }, alone); await shoot(4); },
        async open(u) { await p.goto(abs(u)); await settle(); },
    };
    const run = async list => {
        for (const m of list || []) {
            const [name, ...a] = m;
            if (!moves[name]) throw new Error(`no move called "${name}"`);
            try { await moves[name](...a); } catch (e) { throw new Error(`${JSON.stringify(m).slice(0, 160)}: ${e.message.split('\n')[0]}`); }
        }
    };
    try {
        await p.goto(abs(scene.open)); await settle();
        if (scene.before) await run(scene.before);
        await moves.full();
        if (scene.before || alone) { fs.readdirSync(dir).forEach(f => fs.unlinkSync(`${dir}/${f}`)); log.frames = []; n = 0; }
        for (const [i, b] of scene.beats.entries()) {
            beat = b; since = n;
            watch = [...new Set([...watch.slice(-6), ...looks(b)])]; await aim();
            const v = voice[`${scene.id}.${i}`]; log.beats.push([n, 0]);
            await run(b.do);
            const need = since + Math.ceil((v.len + (b.gap ?? .35)) * FPS);
            if (need > n) await shoot(need - n);
            log.beats[i][1] = n; await aim();
        }
        log.n = n; log.stride = STRIDE;
        fs.writeFileSync(`${dir}/meta.json`, JSON.stringify(log));
    } catch (e) {
        await p.screenshot({ path: `${work}/failed.jpg`, type: 'jpeg', quality: 70 }).catch(() => {});
        throw new Error(`scene "${scene.id}", beat ${log.beats.length}: ${e.message.split('\n')[0]}`);
    } finally { await ctx.close(); }
}
const looks = b => [b.look, ...(b.looks || []).map(l => l.on), ...[].concat(b.note || []).map(x => x.on), ...(b.keep || [])].filter(x => typeof x === 'string');

(async () => {
    const browser = await launch(); let state;
    // Shares of a picture used elsewhere (peek, thumbnail) have to be watched while that beat is filmed.
    const S = Object.fromEntries(job.scenes.map(s => [s.id, s]));
    for (const pic of [...job.scenes.flatMap(s => s.pics || []), ...(job.thumb?.pics || [])]) {
        const b = S[pic.scene]?.beats?.[pic.beat || 0];
        if (!b) throw new Error(`a picture points at "${pic.scene}" beat ${pic.beat || 0}, which is not there`);
        (b.keep ||= []).push(pic.look);
    }
    if (job.login_url) {
        const c = await browser.newContext(); if (job.base_url) await c.addCookies([MARK()]); const p = await c.newPage(); let r;
        for (let go = 1; go <= 3 && !(r?.status() < 400); go++) { if (go > 1) await p.waitForTimeout(5000 * go); r = await p.goto(job.login_url).catch(e => { if (go === 3) throw new Error(`the demo sign-in: ${e.message.split('\n')[0].slice(0, 90)}`); }); }
        if (!r || r.status() >= 400) throw new Error(`the demo sign-in answered ${r?.status()}`);
        state = await c.storageState(); await c.close();
    }
    const only = process.env.FILM_ONLY?.split(','), todo = job.scenes.filter(s => (s.type || 'film') === 'film' && (!only || only.includes(s.id))), total = todo.length; let done = 0;
    await Promise.all(Array.from({ length: Math.min(LANES, total) }, async () => {
        for (let s; (s = todo.shift());) {
            // A slow page or a dropped connection must not cost the whole video: a scene gets three goes.
            for (let go = 1; ; go++) {
                try { await film(browser, state, s); break; }
                catch (e) { if (go === TRIES) throw e; console.log(`scene again, try ${go + 1}`); await new Promise(r => setTimeout(r, 5000 * go)); }
            }
            console.log(`scene ${++done}/${total}`);
        }
    }));
    await browser.close();
})().catch(e => { fs.writeFileSync(`${work}/error.txt`, e.message); process.exit(1); });
