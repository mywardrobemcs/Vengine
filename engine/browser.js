// One place that opens Chromium, and the two fonts the videos use.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const exe = '/opt/pw-browsers/chromium';
const font = (name, file, weight) => {
    const f = path.join(__dirname, '..', 'node_modules', file);
    return fs.existsSync(f) ? `@font-face{font-family:'${name}';font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')})}` : '';
};
exports.fonts = () => font('Geist', '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', '100 900')
    + font('Caveat', '@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2', '400 700');
exports.launch = (args = []) => chromium.launch({
    args, ...(!fs.existsSync(chromium.executablePath()) && fs.existsSync(exe) ? { executablePath: exe } : {}),
    ...(process.env.FILM_PROXY ? { proxy: { server: process.env.FILM_PROXY } } : {}),
});
