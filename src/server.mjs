// Satranç Koçu: bu bilgisayarda çalışan küçük sunucu. İnternete açılmaz.
// Sayfayı ve kütüphaneleri sunar, koç yorumlarını yerel Claude Code (`claude -p`) ile üretir.
// SATRANC_AG=1: ev ağından (telefon) da girilir; yalnız özel ağ adresleri ve anahtarlı çerezle.
// SATRANC_BOSTA=0: boşta kendini kapatmaz (servis olarak çalışırken). Bağımlılık yok.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { kocKimligi, ayar, KIMLIK_SURUM } from './kimlik.mjs';
import * as hafiza from './hafiza.mjs';

const KOK = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.SATRANC_PORT || 4848);
const AG = process.env.SATRANC_AG === '1';
const HOST = AG ? '0.0.0.0' : '127.0.0.1';
const ANAHTAR = (() => { try { return readFileSync(join(homedir(), '.config', 'satranc-kocu', 'anahtar'), 'utf8').trim(); } catch { return ''; } })();
const MODEL = process.env.SATRANC_MODEL || 'claude-sonnet-5-5';
const BOSTA_KAPAN = process.env.SATRANC_BOSTA === '0' ? Infinity : 15 * 60 * 1000;
const CLAUDE_SURE = 90 * 1000;
const DURUM = join(homedir(), '.cache', 'satranc-kocu');
mkdirSync(DURUM, { recursive: true });
const PIDF = join(DURUM, 'sunucu.pid');

const YOLLAR = {
  '/vendor/cg/': join(KOK, 'node_modules/@lichess-org/chessground/dist/'),
  '/vendor/cg-css/': join(KOK, 'node_modules/@lichess-org/chessground/assets/'),
  '/vendor/chess/': join(KOK, 'node_modules/chess.js/dist/esm/'),
  '/vendor/sf/': join(KOK, 'node_modules/stockfish/bin/'),
  '/': join(KOK, 'public/'),
};
const TUR = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.map': 'application/json' };

let sonNabiz = Date.now();
const OTURUM_DOSYA = join(DURUM, 'oturumlar.json');
const oturumlar = new Map(Object.entries((() => { try { return JSON.parse(readFileSync(OTURUM_DOSYA, 'utf8')); } catch { return {}; } })()));
const oturumKaydet = () => { try { writeFileSync(OTURUM_DOSYA, JSON.stringify(Object.fromEntries([...oturumlar].slice(-50)))); } catch {} };
let kuyruk = Promise.resolve();

function dosyaSun(res, url) {
  for (const [onek, klasor] of Object.entries(YOLLAR)) {
    if (!url.startsWith(onek)) continue;
    let yol = normalize(join(klasor, decodeURIComponent(url.slice(onek.length)) || 'index.html'));
    if (!yol.startsWith(klasor)) break;
    if (existsSync(yol) && statSync(yol).isDirectory()) yol = join(yol, 'index.html');
    if (!existsSync(yol)) break;
    res.writeHead(200, { 'content-type': TUR[extname(yol)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(readFileSync(yol));
    return;
  }
  res.writeHead(404); res.end('yok');
}

function claude(istem, oyunId) {
  // Aynı anda tek Claude süreci (RAM dostu). Her oyun kendi oturumunu sürdürür, koç oyunu hatırlar.
  const is = kuyruk.then(() => new Promise((coz) => {
    const kayit = oturumlar.get(oyunId);
    const var_ = kayit && kayit.surum === KIMLIK_SURUM ? kayit.id : null;
    const id = var_ || randomUUID();
    const arg = ['-p', istem, '--model', MODEL, '--tools', '', '--strict-mcp-config', '--setting-sources', '',
      ...(var_ ? ['--resume', id] : ['--session-id', id, '--system-prompt', kocKimligi(hafiza.profilOzeti())])];
    const bas = Date.now();
    const p = spawn('claude', arg, { cwd: DURUM, env: process.env });
    let out = '', err = '';
    const zaman = setTimeout(() => p.kill('SIGTERM'), CLAUDE_SURE);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (kod) => {
      clearTimeout(zaman);
      console.log(`koç ${var_ ? 'devam' : 'yeni'} ${((Date.now() - bas) / 1000).toFixed(1)} sn, çıkış ${kod}`);
      if (kod === 0 && out.trim()) { if (!var_) { oturumlar.set(oyunId, { id, surum: KIMLIK_SURUM }); oturumKaydet(); } coz({ metin: out.trim() }); }
      else coz({ hata: (err.split('\n').find((l) => l && !l.startsWith('Warning')) || `claude çıkış ${kod}`).slice(0, 200) });
    });
    p.on('error', (e) => { clearTimeout(zaman); coz({ hata: e.message }); });
  }));
  kuyruk = is.catch(() => {});
  return is;
}

function govde(req) {
  return new Promise((coz) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { try { coz(JSON.parse(b || '{}')); } catch { coz({}); } }); });
}

function izinli(req) {
  const ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (ip === '127.0.0.1' || ip === '::1') return true;
  if (!AG || !ANAHTAR) return false;
  const ozel = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  const cerez = (req.headers.cookie || '').split(/;\s*/).includes(`anahtar=${ANAHTAR}`);
  return ozel && cerez;
}

const sunucu = createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  const sorgu = new URLSearchParams(req.url.split('?')[1] || '');
  if (AG && ANAHTAR && sorgu.get('anahtar') === ANAHTAR) {
    res.writeHead(302, { 'set-cookie': `anahtar=${ANAHTAR}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict`, location: '/' });
    return res.end();
  }
  if (!izinli(req)) { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Erişim yok. Bağlantıyı anahtarlı adresle aç.'); }
  sonNabiz = Date.now();
  if (req.method === 'POST' && url === '/api/koc') {
    const { oyunId = 'x', istem = '' } = await govde(req);
    const sonuc = await claude(String(istem).slice(0, 6000), String(oyunId));
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(sonuc));
    return;
  }
  if (url === '/api/nabiz') { res.writeHead(204); return res.end(); }
  const json = (v) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
  if (req.method === 'POST' && url === '/api/hamle') return json({ notlar: hafiza.hamleKaydet(await govde(req)) });
  if (req.method === 'POST' && url === '/api/oyun') {
    const o = await govde(req);
    const n = hafiza.oyunKaydet(o);
    if (o.sonuc !== 'yarim') { const a = ayar(); hafiza.kasayaYaz(a.notlar, a.oyuncu, n.filter((x) => /İLK|İlk kez/.test(x))); }
    return json({ notlar: n, profil: hafiza.profilOzeti() });
  }
  if (url === '/api/profil') return json({ profil: hafiza.profilOzeti() });
  if (url === '/api/sohbet') { if (req.method === 'POST') { hafiza.sohbetEkle(await govde(req)); return json({ ok: true }); } return json(hafiza.sohbetGetir()); }
  if (url === '/api/durum') { if (req.method === 'PUT') { hafiza.durumYaz(await govde(req)); return json({ ok: true }); } return json(hafiza.durumOku()); }
  if (url === '/api/bilgi') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ model: MODEL, oyuncu: ayar().oyuncu })); }
  if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
  dosyaSun(res, url);
});

sunucu.listen(PORT, HOST, () => {
  writeFileSync(PIDF, String(process.pid));
  console.log(`Satranç Koçu: http://${HOST}:${PORT}  (model ${MODEL})`);
});
setInterval(() => {
  if (Date.now() - sonNabiz > BOSTA_KAPAN) { console.log('sekme kapalı, kapanıyorum'); kapan(); }
}, 60 * 1000).unref();
function kapan() { try { rmSync(PIDF); } catch {} process.exit(0); }
process.on('SIGTERM', kapan); process.on('SIGINT', kapan);
