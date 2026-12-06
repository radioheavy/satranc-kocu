import { Chessground } from '/vendor/cg/chessground.js';
import { Chess } from '/vendor/chess/chess.js';
import { Motor, cp, kazanma } from '/motor.js';

// ── seviyeler: düşük seviyede bot bilerek hata yapar (300'lük rakip gibi) ──
const SEVIYE = {
  300: { rastgele: 0.35, derinlik: 2, beceri: 0, hat: 4 },
  600: { rastgele: 0.18, derinlik: 3, beceri: 0, hat: 3 },
  1000: { rastgele: 0.07, derinlik: 6, beceri: 3, hat: 3 },
  1400: { rastgele: 0.02, derinlik: 10, beceri: 8, hat: 2 },
  1800: { rastgele: 0, derinlik: 14, beceri: 15, hat: 1 },
};
const DEGER = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const AD = { p: 'piyon', n: 'at', b: 'fil', r: 'kale', q: 'vezir', k: 'şah' };
// Türkçe gösterim: N→A(t), B→F(il), R→K(ale), Q→V(ezir), K→Ş(ah); piyon hamlesi yalnız kare (e4)
const HARF = { N: 'A', B: 'F', R: 'K', Q: 'V', K: 'Ş' };
const trSan = (san) => (san || '').replace(/^[NBRQK]/, (x) => HARF[x]).replace(/=([NBRQ])/, (_, x) => `=${HARF[x]}`);
function tarif(m) {
  if (m.san.startsWith('O-O-O')) return 'uzun rok (şah c kanadına, kale yanına)';
  if (m.san.startsWith('O-O')) return 'kısa rok (şah g kanadına, kale yanına)';
  let t = `${AD[m.piece]}, ${m.from} → ${m.to}`;
  if (m.captured) t += `, ${AD[m.captured]} aldı`;
  if (m.promotion) t += `, terfi: ${AD[m.promotion]}`;
  if (m.san.endsWith('#')) t += ', mat';
  else if (m.san.endsWith('+')) t += ', şah çekti';
  return t;
}
let kitap = {}, acilis = null, duyurulacakAcilis = null;
const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');
function acilisBak(bildir = true) {
  const k = kitap[epd(oyun.fen())];
  if (k && (!acilis || k[1] !== acilis[1])) { acilis = k; if (bildir) duyurulacakAcilis = k; }
  $('#acilis').textContent = acilis ? `${acilis[0]} · ${acilis[1]}` : '';
}
function acilisiBul() {   // yüklenen oyunda kitaptaki en derin pozisyonu bul
  acilis = null;
  const c = new Chess();
  for (const h of oyun.history()) { c.move(h); const k = kitap[epd(c.fen())]; if (k) acilis = k; }
  $('#acilis').textContent = acilis ? `${acilis[0]} · ${acilis[1]}` : '';
}
const SINIF = [
  { ad: 'en iyi', renk: 'iyi', esik: 0 },
  { ad: 'iyi', renk: 'iyi', esik: 4 },
  { ad: 'idare eder', renk: 'eh', esik: 9 },
  { ad: 'hata', renk: 'hata', esik: 18 },
  { ad: 'büyük hata', renk: 'blunder', esik: 100 },
];

const yeniId = () => Date.now().toString(36) + Math.random().toString(36).slice(2); // crypto.randomUUID http'de (telefon) yok
const $ = (s) => document.querySelector(s);
const motor = new Motor();
let OYUNCU = 'Oyuncu';
let oyun, cg, benim = 'w', seviye = Number(localStorage.getItem('seviye') || 300), oyunId;
let onAnaliz = null;          // sıra bende iken pozisyonun analizi (Promise)
let notlar = [];              // her yarım hamle için {san, sinif?}
let mesgul = false;
let ders = null;              // tahtada ders: { plan, c: Chess, i, kayit }
const sohbetId = 'ana';         // tek Claude oturumu: telefon ve bilgisayar aynı Hoca'yla konuşur
const api = (yol, govde, yontem = 'POST') => fetch(yol, { method: yontem, headers: { 'content-type': 'application/json' }, body: JSON.stringify(govde) }).then((r) => r.json()).catch(() => ({}));
const GECMIS_AZAMI = 300;

// ── tahta ──
function hedefler() {
  const m = new Map();
  for (const h of oyun.moves({ verbose: true })) {
    if (!m.has(h.from)) m.set(h.from, []);
    m.get(h.from).push(h.to);
  }
  return m;
}

function tahtayiGuncelle(oklar = []) {
  const son = oyun.history({ verbose: true }).at(-1);
  const sirabende = oyun.turn() === benim && !oyun.isGameOver() && !mesgul;
  cg.set({
    fen: oyun.fen(),
    turnColor: oyun.turn() === 'w' ? 'white' : 'black',
    lastMove: son ? [son.from, son.to] : undefined,
    check: oyun.inCheck(),
    movable: { color: sirabende ? (benim === 'w' ? 'white' : 'black') : undefined, dests: sirabende ? hedefler() : new Map() },
    drawable: { autoShapes: oklar },
  });
  hamleListesi();
}

function koordinatlar(yon) {
  const harf = 'abcdefgh'.split(''), sayi = '87654321'.split('');
  const ters = yon === 'black';
  $('#sira-no').innerHTML = (ters ? [...sayi].reverse() : sayi).map((x) => `<span>${x}</span>`).join('');
  $('#harfler').innerHTML = (ters ? [...harf].reverse() : harf).map((x) => `<span>${x}</span>`).join('');
}
function yonelim(yon) { cg.set({ orientation: yon }); koordinatlar(yon); }

function kur() {
  cg = Chessground($('#tahta'), {
    coordinates: false,
    animation: { duration: 180 },
    highlight: { lastMove: true, check: true },
    movable: { free: false, showDests: true, events: { after: (f, t) => (ders ? dersHamlesi(f, t) : benimHamlem(f, t)) } },
    premovable: { enabled: false },
    drawable: { enabled: true, visible: true },
  });
}

// ── oyun akışı ──
async function yeniOyun(renk = benim) {
  if (oyun && oyunId && oyun.history().length && !oyun.isGameOver()) api('/api/oyun', { oyunId, renk: benim, seviye, sonuc: 'yarim', hamle: Math.ceil(oyun.history().length / 2), acilis: acilis?.[1] || '' });
  benim = renk;
  oyun = new Chess();
  notlar = [];
  acilis = null; duyurulacakAcilis = null; $('#acilis').textContent = '';
  oyunId = yeniId();
  if (ders) dersBitir(false);
  mesajYaz('ayrac', `Yeni oyun · ${benim === 'w' ? 'beyaz' : 'siyah'} · rakip ~${seviye}`);
  yonelim(benim === 'w' ? 'white' : 'black');
  degerCubugu(50);
  tahtayiGuncelle();
  kaydet();
  const { profil = '' } = await fetch('/api/profil').then((r) => r.json()).catch(() => ({}));
  koc.ekle(`Yeni oyun başladı. ${OYUNCU} ${benim === 'w' ? 'beyaz' : 'siyah'} oynuyor, rakip bilgisayar ~${seviye} puan seviyesinde.\nGüncel profili:\n${profil}\nKısaca selam ver; geçmişine bakarak bu maç için tek bir kişisel tavsiye ver (ör. en sık yaptığı hatayı hatırlat).`);
  if (benim === 'b') botOynasin(); else onAnaliz = analizEt(oyun.fen());
}

function analizEt(fen) { return motor.analiz(fen, { derinlik: 13, cokluHat: 1, beceri: 20 }); }

async function benimHamlem(from, to) {
  const once = new Chess(oyun.fen());
  const hamle = oyun.move({ from, to, promotion: 'q' });
  if (!hamle) return tahtayiGuncelle();
  mesgul = true;
  notlar.push({ san: hamle.san, tarif: tarif(hamle) });
  acilisBak();
  tahtayiGuncelle();
  kaydet();

  const a = await (onAnaliz || analizEt(once.fen()));
  const b = await analizEt(oyun.fen());
  const oncekiPuan = cp(a.hatlar[0]);                 // benim gözümden
  const sonrakiPuan = -cp(b.hatlar[0]);               // rakibin gözünden geldi, çevir
  if (oyun.isCheckmate()) Object.assign(b, { mat: true });
  const kayip = Math.max(0, kazanma(oncekiPuan) - kazanma(oyun.isCheckmate() ? 10000 : sonrakiPuan));
  const enIyiUci = a.enIyi;
  const enIyiMi = enIyiUci === from + to + (hamle.promotion && hamle.promotion !== 'q' ? hamle.promotion : '') || enIyiUci?.slice(0, 4) === from + to;
  const sinif = enIyiMi ? SINIF[0] : SINIF.find((s, i) => i > 0 && kayip <= s.esik) || SINIF.at(-1);
  notlar.at(-1).sinif = sinif.renk;
  degerCubugu(kazanma(benim === 'w' ? sonrakiPuan : -sonrakiPuan));

  const oklar = [];
  if (!enIyiMi && kayip > 9 && enIyiUci) {
    oklar.push({ orig: enIyiUci.slice(0, 2), dest: enIyiUci.slice(2, 4), brush: 'green' });
    const tehdit = b.hatlar[0]?.pv?.[0];
    if (tehdit && kayip > 18) oklar.push({ orig: tehdit.slice(0, 2), dest: tehdit.slice(2, 4), brush: 'red' });
  }
  const rakipRenk = benim === 'w' ? 'b' : 'w';
  const oncedenAsili = new Set(asililar(once, benim));
  const motifler = [];
  if (kayip > 18 && asililar(oyun, benim).some((x) => !oncedenAsili.has(x))) motifler.push('tas-verdi');
  if (kayip > 9 && !hamle.captured && asililar(once, rakipRenk).length) motifler.push('bedava-kacti');
  if (a.hatlar[0]?.mat === 1 && !oyun.isCheckmate()) motifler.push('mat-kacti');
  if (sinif.renk === 'blunder') motifler.push('buyuk-hata');
  const { notlar: hafizaNotu = [] } = await api('/api/hamle', {
    oyunId, no: Math.ceil(oyun.history().length / 2), epd: epd(once.fen()), san: hamle.san,
    sinif: enIyiMi ? 'en iyi' : sinif.renk, kayip: Math.round(kayip), motifler, acilis: acilis?.[1] || '', renk: benim, seviye,
  });
  koc.ekle(hamleRaporu(once, hamle, a, b, sinif, kayip, oncekiPuan, sonrakiPuan) + (hafizaNotu.length ? `\nHafıza (gerçek kayıtlardan; yerindeyse kullan):\n- ${hafizaNotu.join('\n- ')}` : ''));

  mesgul = false;
  tahtayiGuncelle(oklar);
  if (oyun.isGameOver()) return oyunBitti();
  botOynasin(oklar);
}

async function botOynasin(oklar = []) {
  mesgul = true;
  tahtayiGuncelle(oklar);
  const ay = SEVIYE[seviye];
  const bekle = new Promise((r) => setTimeout(r, 350 + Math.random() * 600));
  let uci;
  const yasal = oyun.moves({ verbose: true });
  if (Math.random() < ay.rastgele) {
    const h = yasal[Math.floor(Math.random() * yasal.length)];
    uci = h.from + h.to + (h.promotion || '');
  } else {
    const r = await motor.analiz(oyun.fen(), { derinlik: ay.derinlik, cokluHat: ay.hat, beceri: ay.beceri });
    const secenek = r.hatlar.map((h) => h.pv[0]).filter(Boolean);
    uci = secenek[Math.floor(Math.random() * secenek.length)] || r.enIyi;
  }
  await bekle;
  const hamle = oyun.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
  notlar.push({ san: hamle.san, tarif: tarif(hamle) });
  acilisBak();
  mesgul = false;
  tahtayiGuncelle(oklar);
  kaydet();
  if (oyun.isGameOver()) return oyunBitti();
  onAnaliz = analizEt(oyun.fen());
}

function oyunBitti() {
  let sonuc;
  if (oyun.isCheckmate()) sonuc = oyun.turn() === benim ? `${OYUNCU} mat oldu, kaybetti.` : `${OYUNCU} rakibi mat etti, kazandı!`;
  else if (oyun.isStalemate()) sonuc = 'Pat oldu, berabere.';
  else sonuc = 'Oyun berabere bitti (tekrar, yetersiz taş ya da 50 hamle).';
  tahtayiGuncelle();
  const sonucKod = oyun.isCheckmate() ? (oyun.turn() === benim ? 'kaybetti' : 'kazandi') : 'berabere';
  api('/api/oyun', { oyunId, renk: benim, seviye, sonuc: sonucKod, hamle: Math.ceil(oyun.history().length / 2), acilis: acilis?.[1] || '' }).then(({ notlar: n = [], profil = '' }) => {
    koc.ekle(`OYUN BİTTİ. ${sonuc} Hamleler (PGN): ${oyun.pgn()}.${n.length ? `\nHafıza: ${n.join(' ')}` : ''}\nGüncel profili:\n${profil}\nMaçı 2-4 cümleyle değerlendir: en kritik an hangisiydi, önceki oyunlara göre ne değişti, bir sonraki maç için tek ders ne.`);
  });
}

// ── koça giden gerçekler ──
function asililar(c, renk) {
  const rakip = renk === 'w' ? 'b' : 'w';
  const liste = [];
  for (const kare of c.board().flat().filter(Boolean)) {
    if (kare.color !== renk || kare.type === 'k') continue;
    const saldiran = c.attackers(kare.square, rakip);
    if (!saldiran.length) continue;
    const koruyan = c.attackers(kare.square, renk);
    const enUcuz = Math.min(...saldiran.map((s) => DEGER[c.get(s).type]));
    if (!koruyan.length || enUcuz < DEGER[kare.type]) liste.push(`${kare.square}'deki ${AD[kare.type]}`);
  }
  return liste;
}

function sanYap(fen, uciler, adet = 4) {
  const c = new Chess(fen); const out = [];
  for (const u of (uciler || []).slice(0, adet)) {
    try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' }); out.push(out.length ? trSan(m.san) : `${trSan(m.san)} (${tarif(m)})`); } catch { break; }
  }
  return out;
}

function puanYazi(p) {
  if (Math.abs(p) >= 9000) return p > 0 ? 'oyuncu için zorunlu mat var' : 'rakip için zorunlu mat var';
  const v = (p / 100).toFixed(1);
  return `${p >= 0 ? '+' : ''}${v} (oyuncunun gözünden, piyon cinsinden)`;
}

function hamleRaporu(once, hamle, a, b, sinif, kayip, oncekiPuan, sonrakiPuan) {
  const no = Math.ceil(oyun.history().length / 2);
  const enIyiSan = sanYap(once.fen(), [a.enIyi], 1)[0];
  const satir = [
    `Oyuncunun ${no}. hamlesi: ${trSan(hamle.san)} (${tarif(hamle)}).`,
    `Değerlendirme: ${sinif.ad} (kazanma şansından ${kayip.toFixed(0)} puan kayıp).`,
    `Durum hamleden önce ${puanYazi(oncekiPuan)}, sonra ${puanYazi(oyun.isCheckmate() ? 10000 : sonrakiPuan)}.`,
  ];
  if (sinif.ad === 'en iyi') satir.push('Bu Stockfish\'e göre en iyi hamleydi.');
  else if (enIyiSan) satir.push(`Stockfish'in en iyi hamlesi: ${enIyiSan} (devamı: ${sanYap(once.fen(), a.hatlar[0]?.pv).join(' ')}).`);
  if (a.hatlar[0]?.mat === 1 && !oyun.isCheckmate()) satir.push(`Tek hamlede mat vardı ve kaçırdı: ${enIyiSan}.`);
  const bedava = asililar(once, once.turn() === 'w' ? 'b' : 'w');
  if (bedava.length && !hamle.captured) satir.push(`Hamleden önce rakibin korumasız/ucuz alınabilir taşları vardı: ${bedava.join(', ')}.`);
  const benimAsili = asililar(oyun, benim);
  if (benimAsili.length) satir.push(`Şu an oyuncunun tehlikedeki taşları: ${benimAsili.join(', ')}.`);
  const cevap = sanYap(oyun.fen(), b.hatlar[0]?.pv, 3);
  if (cevap.length && kayip > 9) satir.push(`Rakibin en iyi cevabı: ${cevap.join(' ')}.`);
  if (oyun.inCheck()) satir.push('Hamle şah çekti.');
  if (duyurulacakAcilis) {
    satir.push(`Açılış kitabına göre oyun şu an: ${duyurulacakAcilis[1]} (ECO ${duyurulacakAcilis[0]}). Bu adı oyuncuya Türkçe karşılığıyla söyle ve tek cümleyle ne olduğunu, fikrini anlat (ilk kez geçiyorsa).`);
    duyurulacakAcilis = null;
  }
  satir.push(`FEN: ${oyun.fen()}`);
  satir.push(kayip <= 4 ? 'Kısa geç (1 cümle), gerekirse öv.' : 'Neden kötü olduğunu ve daha iyisini kısaca anlat (en fazla 3 cümle).');
  return satir.join('\n');
}

// ── koç sohbeti ──
const koc = {
  bekleyen: [], calisiyor: false,
  ekle(istem) { this.bekleyen.push(istem); this.calis(); },
  async sor(soru) {
    mesajYaz('ben', soru);
    let motorNotu = '';
    if (oyun.turn() === benim && !oyun.isGameOver()) {
      const a = await (onAnaliz || analizEt(oyun.fen()));
      motorNotu = `\nStockfish'e göre bu pozisyonda en iyi hamle ${sanYap(oyun.fen(), [a.enIyi], 1)[0]} (devamı: ${sanYap(oyun.fen(), a.hatlar[0]?.pv, 5).join(' ')}), durum ${puanYazi(cp(a.hatlar[0]))}. Tehlikedeki taşları: ${asililar(oyun, benim).join(', ') || 'yok'}. Cevabını buna dayandır; ${OYUNCU} hamle sormadıysa en iyi hamleyi direkt söyleme, yönlendir.`;
    }
    this.ekle(`${OYUNCU} soruyor: "${soru}"\nŞu anki pozisyon FEN: ${oyun.fen()}\nHamleler: ${oyun.pgn() || '(henüz yok)'}\nSıra: ${oyun.turn() === benim ? OYUNCU : 'bilgisayar'}.${motorNotu}\nKısa ve net cevap ver. Bir açılışı, planı ya da taktiği tahtada göstermek gerekiyorsa ders bloğunu ekle.`);
  },
  async calis() {
    if (this.calisiyor || !this.bekleyen.length) return;
    this.calisiyor = true;
    const istem = this.bekleyen.length > 1 ? 'Bu arada birkaç şey oldu, hepsine tek mesajla kısaca cevap ver:\n\n' + this.bekleyen.join('\n\n---\n\n') : this.bekleyen[0];
    this.bekleyen = [];
    const yaziyor = mesajYaz('hoca', '', true);
    try {
      const r = await fetch('/api/koc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ oyunId: sohbetId, istem }) }).then((x) => x.json());
      yaziyor.remove();
      if (r.hata) mesajYaz('hoca hatali', `Hoca'ya ulaşamadım: ${r.hata}`);
      else hocaCevabi(r.metin || '');
    } catch {
      yaziyor.remove(); mesajYaz('hoca hatali', 'Sunucu kapalı görünüyor. Bilgisayarda "satranc" yaz.');
    }
    this.calisiyor = false;
    $('#sohbet').scrollTop = 1e9;
    this.calis();
  },
};

function mesajYaz(kim, metin, yaziyor = false, kalici = true) {
  const d = document.createElement('div');
  d.className = `mesaj ${kim}${yaziyor ? ' yaziyor' : ''}`;
  d.textContent = metin;
  $('#sohbet').append(d);
  $('#sohbet').scrollTop = 1e9;
  if (!yaziyor && kalici) api('/api/sohbet', { kim, metin });
  return d;
}

function dugmeler(secenekler) {
  const k = document.createElement('div');
  k.className = 'secenekler';
  for (const [yazi, is] of secenekler) {
    const b = document.createElement('button');
    b.textContent = yazi;
    b.onclick = () => { k.remove(); is(); };
    k.append(b);
  }
  $('#sohbet').append(k);
  $('#sohbet').scrollTop = 1e9;
}

function hocaCevabi(metin) {
  const m = metin.match(/<ders>([\s\S]*?)<\/ders>/);
  const yazi = metin.replace(/<ders>[\s\S]*?<\/ders>/, '').trim();
  if (yazi) mesajYaz('hoca', yazi);
  if (!m) return;
  let plan;
  try { plan = JSON.parse(m[1]); } catch { return; }
  plan = dersDogrula(plan);
  if (!plan) return;
  dugmeler([[`Tahtayı boz, öğret (${plan.baslik})`, () => dersBaslat(plan)], ['Şimdi değil', () => mesajYaz('ben', 'Şimdi değil, sonra.')]]);
}

// ── tahtada ders ──
function dersDogrula(plan) {
  if (!plan || !Array.isArray(plan.hamleler)) return null;
  const c = new Chess(plan.fen || undefined);
  const adimlar = [];
  for (const h of plan.hamleler.slice(0, 24)) {
    try { const m = c.move(h.san); adimlar.push({ san: m.san, from: m.from, to: m.to, not: h.not || '' }); } catch { break; }
  }
  if (!adimlar.length) return null;
  return { baslik: String(plan.baslik || 'Ders').slice(0, 60), renk: plan.renk === 'b' ? 'b' : 'w', fen: plan.fen || undefined, adimlar };
}

function dersBaslat(plan) {
  ders = { plan, c: new Chess(plan.fen), i: 0 };
  document.body.classList.add('ders-modu');
  $('#ders-baslik').textContent = plan.baslik;
  mesajYaz('ayrac', `Ders: ${plan.baslik} · oyun kenarda bekliyor`);
  yonelim(plan.renk === 'w' ? 'white' : 'black');
  dersIlerle();
}

function dersTahtasi(oklar = []) {
  const c = ders.c, son = c.history({ verbose: true }).at(-1), sira = ders.plan.adimlar[ders.i];
  const benimSiram = sira && c.turn() === ders.plan.renk;
  cg.set({
    fen: c.fen(), turnColor: c.turn() === 'w' ? 'white' : 'black',
    lastMove: son ? [son.from, son.to] : undefined, check: c.inCheck(),
    movable: { color: benimSiram ? (ders.plan.renk === 'w' ? 'white' : 'black') : undefined, dests: benimSiram ? (() => { const m = new Map(); for (const h of c.moves({ verbose: true })) { if (!m.has(h.from)) m.set(h.from, []); m.get(h.from).push(h.to); } return m; })() : new Map() },
    drawable: { autoShapes: oklar },
  });
  $('#ders-adim').textContent = `${Math.min(ders.i, ders.plan.adimlar.length)}/${ders.plan.adimlar.length}`;
}

function dersIlerle() {
  if (!ders) return;
  const adim = ders.plan.adimlar[ders.i];
  if (!adim) {
    dersTahtasi();
    mesajYaz('hoca', `${ders.plan.baslik} bu kadar. Tekrar bakmak istersen baştan alırız.`);
    dugmeler([['Oyuna dön', () => dersBitir(true)], ['Baştan al', () => { const p = ders.plan; ders = null; dersBaslat(p); }]]);
    return;
  }
  if (ders.c.turn() !== ders.plan.renk) {           // rakibin hamlesi: kendisi oynar
    dersTahtasi();
    setTimeout(() => {
      if (!ders) return;
      ders.c.move(adim.san); ders.i++;
      if (adim.not) mesajYaz('hoca ders-notu', `${trSan(adim.san)}: ${adim.not}`);
      dersIlerle();
    }, 900);
    return;
  }
  dersTahtasi([{ orig: adim.from, dest: adim.to, brush: 'green' }]);   // sıra sende: oku göster, sen oyna
}

function dersHamlesi(from, to) {
  const adim = ders.plan.adimlar[ders.i];
  if (!adim || from !== adim.from || to !== adim.to) {
    if (adim) mesajYaz('hoca ders-notu', `Bu değil, oktaki hamleyi oyna: ${trSan(adim.san)}.`, false, false);
    return dersTahtasi(adim ? [{ orig: adim.from, dest: adim.to, brush: 'green' }] : []);
  }
  ders.c.move(adim.san); ders.i++;
  if (adim.not) mesajYaz('hoca ders-notu', `${trSan(adim.san)}: ${adim.not}`);
  dersIlerle();
}

function dersBitir(oyunaDon) {
  const baslik = ders?.plan.baslik;
  ders = null;
  document.body.classList.remove('ders-modu');
  if (!oyunaDon) return;
  yonelim(benim === 'w' ? 'white' : 'black');
  mesajYaz('ayrac', 'Oyuna dönüldü');
  tahtayiGuncelle();
  if (!oyun.isGameOver() && oyun.turn() === benim) onAnaliz = analizEt(oyun.fen());
  koc.ekle(`${OYUNCU} tahtada "${baslik}" dersini bitirdi ve oyuna döndü. Oyun kaldığı yerden devam ediyor (FEN: ${oyun.fen()}). Tek kısa cümle.`);
}

// ── yan bilgiler ──
function hamleListesi() {
  const el = $('#hamleler');
  el.innerHTML = '';
  notlar.forEach((n, i) => {
    if (i % 2 === 0) { const s = document.createElement('span'); s.className = 'no'; s.textContent = `${i / 2 + 1}.`; el.append(s); }
    const h = document.createElement('span');
    h.className = `hamle ${n.sinif || ''}`;
    h.textContent = trSan(n.san);
    h.onclick = () => aciklamaGoster(n);
    el.append(h);
  });
  el.scrollLeft = 1e9;
  aciklamaGoster(notlar.at(-1));
}

function aciklamaGoster(n) {
  $('#hamle-aciklama').textContent = n ? `${trSan(n.san)} = ${n.tarif || ''}` : 'Hamleler Türkçe gösterimle yazılır: A at, F fil, K kale, V vezir, Ş şah; piyonda yalnız kare (e4). Bir hamleye dokun, ne olduğunu burada gör.';
}

function degerCubugu(beyazYuzde) {
  const benimYuzde = benim === 'w' ? beyazYuzde : 100 - beyazYuzde;
  $('#deger i').style.height = `${benimYuzde}%`;
}

function kaydet() {
  const d = { pgn: oyun.pgn(), benim, notlar, oyunId, seviye };
  localStorage.setItem('oyun', JSON.stringify(d));
  api('/api/durum', d, 'PUT');
}

function geriAl() {
  if (ders) return;
  if (mesgul || !oyun.history().length) return;
  const geri = oyun.turn() === benim ? 2 : 1;
  for (let i = 0; i < geri && oyun.history().length; i++) { oyun.undo(); notlar.pop(); }
  acilisiBul();
  if (oyun.turn() !== benim) { botOynasin(); return; }
  onAnaliz = analizEt(oyun.fen());
  tahtayiGuncelle();
  kaydet();
  koc.ekle(`${OYUNCU} son hamlesini geri aldı, tekrar deneyecek. Tek kısa cümle (ya da hiçbir şey demeye değmezse "Hadi bakalım" gibi kısa bir şey).`);
}

async function ipucu() {
  if (ders) { const a = ders.plan.adimlar[ders.i]; if (a) dersTahtasi([{ orig: a.from, dest: a.to, brush: 'green' }]); return; }
  if (mesgul || oyun.turn() !== benim || oyun.isGameOver()) return;
  const a = await (onAnaliz || analizEt(oyun.fen()));
  const u = a.enIyi; if (!u) return;
  tahtayiGuncelle([{ orig: u.slice(0, 2), brush: 'yellow' }]);
  koc.ekle(`${OYUNCU} ipucu istedi. Pozisyon FEN: ${oyun.fen()}. En iyi hamle ${sanYap(oyun.fen(), [u], 1)[0]} ama hamleyi SÖYLEME; sadece hangi taşa bakması gerektiğini ve neye dikkat etmesi gerektiğini tek cümleyle ima et (tahtada o taşı sarıyla işaretledim).`);
}

// ── başlat ──
kur();
document.querySelectorAll('#seviye button').forEach((b) => {
  b.classList.toggle('secili', Number(b.dataset.s) === seviye);
  b.onclick = () => {
    seviye = Number(b.dataset.s); localStorage.setItem('seviye', seviye);
    document.querySelectorAll('#seviye button').forEach((x) => x.classList.toggle('secili', x === b));
  };
});
$('#yeni-beyaz').onclick = () => yeniOyun('w');
$('#yeni-siyah').onclick = () => yeniOyun('b');
$('#geri').onclick = geriAl;
$('#ipucu').onclick = ipucu;
$('#cevir').onclick = () => yonelim(cg.state.orientation === 'white' ? 'black' : 'white');
$('#ders-cik').onclick = () => dersBitir(true);
$('#soru').onsubmit = (e) => { e.preventDefault(); const t = $('#soru input').value.trim(); if (t && oyun) { koc.sor(t); $('#soru input').value = ''; } };
document.addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'z' || e.key === 'Backspace') geriAl(); if (e.key === 'i') ipucu(); });
try {
  const b = await fetch('/api/bilgi').then((r) => r.json());
  $('#model').textContent = b.model.replace('claude-', '').replace(/-(\d)-(\d)$/, ' $1.$2');
  OYUNCU = b.oyuncu || OYUNCU;
} catch {}
setInterval(() => fetch('/api/nabiz').catch(() => {}), 60 * 1000);
try { kitap = await fetch('/acilislar.json').then((r) => r.json()); } catch {}

const gecmisSohbet = await fetch('/api/sohbet').then((r) => r.json()).catch(() => null);
for (const m of gecmisSohbet || JSON.parse(localStorage.getItem('sohbet') || '[]')) mesajYaz(m.kim, m.metin, false, false);
const eski = (await fetch('/api/durum').then((r) => r.json()).catch(() => null)) || JSON.parse(localStorage.getItem('oyun') || 'null');
if (eski && eski.pgn) {
  benim = eski.benim; oyun = new Chess(); oyun.loadPgn(eski.pgn); notlar = eski.notlar || []; oyunId = eski.oyunId || yeniId();
  const gecmis = oyun.history({ verbose: true });
  notlar.forEach((n, i) => { if (!n.tarif && gecmis[i]) n.tarif = tarif(gecmis[i]); });
  acilisiBul();
  yonelim(benim === 'w' ? 'white' : 'black');
  tahtayiGuncelle();
  if (!oyun.isGameOver()) { if (oyun.turn() === benim) onAnaliz = analizEt(oyun.fen()); else botOynasin(); }
} else {
  yeniOyun('w');
}
