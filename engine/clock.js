// Runs inside the filmed page. Time only moves when the camera asks for the
// next frame, so a slow machine still films perfectly smooth motion.
module.exports = () => {
    let now = 0, q = [], id = 0, rec = false, glide = null;
    const real = window.requestAnimationFrame.bind(window), seen = new Map(), jump = window.scrollTo.bind(window);
    const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    performance.now = () => now;
    window.requestAnimationFrame = f => { q.push([++id, f]); return id; };
    window.cancelAnimationFrame = i => { q = q.filter(x => x[0] !== i); };
    const to = y => jump({ top: y, left: 0, behavior: 'instant' });
    window.__glide = (y, ms = 700, el = null) => {
        const box = el || document.documentElement, max = box.scrollHeight - (el ? el.clientHeight : innerHeight);
        glide = { el, a: el ? el.scrollTop : scrollY, b: Math.max(0, Math.min(max, y)), t: 0, ms };
    };
    window.scrollTo = (a, b) => {
        const y = typeof a === 'object' ? (a.top ?? scrollY) : b;
        rec && a?.behavior === 'smooth' ? window.__glide(y) : to(y);
    };
    Element.prototype.scrollIntoView = function (o = {}) {
        const r = this.getBoundingClientRect(), b = o.block || 'start';
        const y = scrollY + (b === 'center' ? r.top - (innerHeight - r.height) / 2
            : b === 'nearest' ? (r.top < 0 ? r.top : r.bottom > innerHeight ? r.bottom - innerHeight : 0)
            : r.top - (parseFloat(getComputedStyle(this).scrollMarginTop) || 0));
        rec ? window.__glide(y) : to(y);
    };
    window.__tick = dt => {
        now += dt;
        const run = q; q = [];
        run.forEach(([, f]) => { try { f(now); } catch (e) { /* the page's own business */ } });
        if (glide) {
            glide.t += dt;
            const k = Math.min(1, glide.t / glide.ms), y = glide.a + (glide.b - glide.a) * ease(k);
            glide.el ? (glide.el.scrollTop = y) : to(y);
            if (k === 1) glide = null;
        }
        for (const a of document.getAnimations()) {
            if (!seen.has(a)) { a.pause(); seen.set(a, 0); }
            const t = seen.get(a) + dt, end = a.effect.getComputedTiming().endTime;
            seen.set(a, t);
            if (t >= end) { try { a.finish(); } catch { /* endless */ } } else a.currentTime = t;
        }
    };
    window.__rec = v => { rec = v; };
    // A page that scrolls itself smoothly would still be moving when the hand arrives.
    for (const f of ['scrollTo', 'scrollIntoView']) { const o = f === 'scrollTo' ? window : Element.prototype, was = o[f]; o[f] = function (...a) { if (a[0]?.behavior === 'smooth') a[0] = { ...a[0], behavior: 'instant' }; return was.apply(this, a); }; }
    window.__watch = {};
    window.__rects = () => {
        const o = {};
        for (const k in window.__watch) {
            const e = window.__watch[k];
            if (!e?.isConnected || !e.getClientRects().length) continue;
            const r = e.getBoundingClientRect();
            o[k] = [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10) / 10);
        }
        return o;
    };
    real(function loop() { if (!rec) window.__tick(16); real(loop); });
};
