// node render.js <work dir> <variant> [sheet] : clips + voice timings -> out/<variant>.silent.mp4, or a contact sheet.
const fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process'), { launch, fonts } = require('./browser');
const work = path.resolve(process.argv[2]), variant = process.argv[3], sheet = process.argv[4] === 'sheet', job = JSON.parse(fs.readFileSync(`${work}/job.json`));
const W = job.kind === 'reel' ? 1080 : 1920, H = job.kind === 'reel' ? 1920 : 1080, LANES = +(process.env.FILM_RENDERS || 4), FPS = 30;
(async () => {
    const voice = JSON.parse(fs.readFileSync(`${work}/voice.json`)), meta = {};
    for (const s of job.scenes) if ((s.type || 'film') === 'film') meta[s.id] = JSON.parse(fs.readFileSync(`${work}/clips/${s.id}/meta.json`));
    fs.mkdirSync(`${work}/out`, { recursive: true });
    fs.writeFileSync(`${work}/stage.html`, fs.readFileSync(`${__dirname}/stage.html`, 'utf8').replace('/*FONTS*/', () => fonts()).replace('src="stage.js"', `src="file://${__dirname}/stage.js"`));
    const b = await launch(['--allow-file-access-from-files']), errs = [];
    const open = async () => {
        const p = await b.newPage({ viewport: { width: W, height: H } }); p.on('pageerror', e => errs.push(e.message));
        await p.goto(`file://${work}/stage.html`); const info = await p.evaluate(d => setup(d), { job, voice, meta, variant, W, H, dir: `file://${work}` });
        await p.evaluate(() => Promise.all([...document.fonts].map(f => f.load()))); return [p, info];
    };
    const [p0, info] = await open(), n = Math.ceil(info.end * FPS);
    fs.writeFileSync(`${work}/out/${variant}.json`, JSON.stringify(info));
    if (job.thumb) { const [p] = await open(); await p.evaluate(() => thumb()); await p.waitForTimeout(150); await p.screenshot({ path: `${work}/out/${variant}.jpg`, type: 'jpeg', quality: 88 }); await p.close(); }
    if (sheet) {
        const pts = info.says.map(([k, a]) => a + voice[k].len * .75), all = [0, ...pts];
        for (const [i, t] of all.entries()) { await p0.evaluate(t => render(t), Math.min(t, info.end - .05)); await p0.waitForTimeout(40); await p0.screenshot({ path: `${work}/out/s${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 80 }); }
        console.log(`stills ${all.length}`); if (errs.length) throw new Error(errs[0]); return b.close();
    }
    const pages = [[p0, info], ...await Promise.all(Array.from({ length: LANES - 1 }, open))]; let done = 0;
    await Promise.all(pages.map(async ([p], w) => {
        const a = Math.floor(n * w / LANES), z = Math.floor(n * (w + 1) / LANES), cdp = await p.context().newCDPSession(p);
        const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-threads', '2', `${work}/out/${variant}_${w}.mp4`], { stdio: ['pipe', 'ignore', 'pipe'] });
        let said = ''; ff.stderr.on('data', d => said += d);
        for (let f = a; f < z; f++) {
            await p.evaluate(t => render(t), f / FPS);
            const s = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94, optimizeForSpeed: true });
            if (!ff.stdin.write(Buffer.from(s.data, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
            if (++done % 900 === 0) console.log(`frames ${done}/${n}`);
        }
        ff.stdin.end(); if (await new Promise(r => ff.on('close', r))) throw new Error(said.slice(0, 200));
    }));
    if (errs.length) throw new Error(errs[0]);
    fs.writeFileSync(`${work}/out/${variant}.txt`, pages.map((_, w) => `file ${variant}_${w}.mp4`).join('\n'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-i', `${work}/out/${variant}.txt`, '-c', 'copy', `${work}/out/${variant}.silent.mp4`]);
    await b.close();
})().catch(e => { fs.writeFileSync(`${work}/error.txt`, `drawing: ${e.message.split('\n')[0]}`); process.exit(1); });
