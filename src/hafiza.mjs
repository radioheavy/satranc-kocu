// Hoca'nın hafızası: her hamle, her oyun, sohbet ve yarım oyun sunucuda (bu bilgisayarda) saklanır.
// Telefon ve bilgisayar aynı hafızayı görür. Veri: ~/.local/share/satranc-kocu (SATRANC_VERI ile değişir).
//
// Her hamlede geçmişe bakıp koça kısa "hafıza notları" üretir:
//   - aynı pozisyon daha önce geldi mi, o zaman ne oynamıştı?
//   - bu hata türü tekrar ediyor mu?
//   - önceki oyunlara göre daha az hata yapıyor mu?
//   - ilk kez olan şeyler (açılış, rok, seviye galibiyeti)
import { readFileSync, appendFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const VERI = process.env.SATRANC_VERI || join(homedir(), '.local', 'share', 'satranc-kocu');
mkdirSync(VERI, { recursive: true });
const DOSYA = { hamle: join(VERI, 'hamleler.jsonl'), oyun: join(VERI, 'oyunlar.jsonl'), sohbet: join(VERI, 'sohbet.jsonl'), durum: join(VERI, 'durum.json') };

const satirlar = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []);
const hamleler = satirlar(DOSYA.hamle);
const oyunlar = satirlar(DOSYA.oyun);
const soylenen = new Map(); // oyunId -> Set(anahtar): aynı oyunda aynı notu iki kez söyleme

export const MOTIF = {
  'tas-verdi': 'taşı korumasız bırakıp vermek',
  'bedava-kacti': 'alınabilecek bedava taşı almamak',
  'mat-kacti': 'tek hamlede matı kaçırmak',
  'buyuk-hata': 'büyük hata (blunder)',
};
const KOTU = new Set(['hata', 'blunder']);
const IYI = new Set(['iyi']);
const tarihYaz = (t) => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
const trSan = (san) => (san || '').replace(/^[NBRQK]/, (x) => ({ N: 'A', B: 'F', R: 'K', Q: 'V', K: 'Ş' })[x]);

function birKez(oyunId, anahtar) {
  if (!soylenen.has(oyunId)) soylenen.set(oyunId, new Set());
  const s = soylenen.get(oyunId);
  if (s.has(anahtar)) return false;
  s.add(anahtar);
  return true;
}

function oncekiOyunIdleri(oyunId, adet) {
  const idler = [];
  for (let i = oyunlar.length - 1; i >= 0 && idler.length < adet; i--) if (oyunlar[i].oyunId !== oyunId && oyunlar[i].hamle > 0) idler.push(oyunlar[i].oyunId);
  return idler;
}

/** h: { oyunId, no, epd, san, sinif, kayip, motifler[], acilis, renk, seviye } → hafıza notları */
export function hamleKaydet(h) {
  const kayit = { t: Date.now(), ...h };
  const onceki = hamleler.filter((x) => x.oyunId !== h.oyunId);
  hamleler.push(kayit);
  appendFileSync(DOSYA.hamle, JSON.stringify(kayit) + '\n');
  const notlar = [];

  // 1) aynı pozisyon daha önce geldi mi
  const ayni = [...onceki].reverse().find((x) => x.epd === h.epd);
  if (ayni) {
    const ne = `${tarihYaz(ayni.t)} tarihli oyunda tam bu pozisyonda ${trSan(ayni.san)} oynamıştı (${ayni.sinif})`;
    if (KOTU.has(ayni.sinif) && ayni.san === h.san) notlar.push(`${ne}; şimdi AYNI hatayı tekrarladı.`);
    else if (KOTU.has(ayni.sinif) && IYI.has(h.sinif) || KOTU.has(ayni.sinif) && h.sinif === 'en iyi') notlar.push(`${ne}; bu sefer ${trSan(h.san)} ile doğrusunu buldu. Gelişimi fark et, öv.`);
    else if (!KOTU.has(ayni.sinif) && KOTU.has(h.sinif)) notlar.push(`${ne} ve doğruydu; bu sefer kötüsünü seçti.`);
  }

  // 2) tekrar eden hata türü (son 5 oyun)
  const son5 = new Set(oncekiOyunIdleri(h.oyunId, 5));
  for (const m of h.motifler || []) {
    const sayi = onceki.filter((x) => son5.has(x.oyunId) && x.motifler?.includes(m)).length;
    const buOyun = hamleler.filter((x) => x.oyunId === h.oyunId && x.motifler?.includes(m)).length;
    if (sayi >= 2 && birKez(h.oyunId, `motif:${m}`)) notlar.push(`Tekrar eden alışkanlık: "${MOTIF[m]}" son ${son5.size} oyunda ${sayi} kez oldu (bu oyunda ${buOyun}. kez).`);
    else if (buOyun >= 2 && birKez(h.oyunId, `motif2:${m}`)) notlar.push(`Bu oyunda "${MOTIF[m]}" ${buOyun}. kez oldu.`);
  }

  // 3) gelişim: bu noktaya kadar hata sayısı, önceki oyunların aynı noktasıyla
  for (const esik of [10, 15, 20, 30]) {
    if (h.no !== esik || !birKez(h.oyunId, `esik:${esik}`)) continue;
    const say = (id) => hamleler.filter((x) => x.oyunId === id && x.no <= esik && KOTU.has(x.sinif)).length;
    const gecmis = oncekiOyunIdleri(h.oyunId, 10).filter((id) => hamleler.some((x) => x.oyunId === id && x.no >= esik));
    if (gecmis.length < 2) continue;
    const ort = gecmis.reduce((a, id) => a + say(id), 0) / gecmis.length;
    const simdi = say(h.oyunId);
    if (ort >= 1 && simdi <= ort / 2) notlar.push(`Gelişim: ${esik} hamlede ${simdi} hata/büyük hata. Önceki ${gecmis.length} oyunda bu noktaya kadar ortalama ${ort.toFixed(1)} idi. Bunu söyle, öv.`);
    else if (simdi >= ort + 2) notlar.push(`Dikkat: ${esik} hamlede ${simdi} hata; önceki oyunlarda bu noktada ortalama ${ort.toFixed(1)}. Bugün dağınık oynuyor.`);
  }

  // 4) ilkler
  if (h.acilis && !onceki.some((x) => x.acilis === h.acilis) && birKez(h.oyunId, `acilis:${h.acilis}`)) notlar.push(`İlk kez: bu açılışa (${h.acilis}) ilk kez giriyor.`);
  if (/^O-O/.test(h.san) && !onceki.some((x) => /^O-O/.test(x.san))) notlar.push('İlk kez: hayatında ilk kez rok yaptı (bu uygulamada).');
  if (h.sinif === 'en iyi' && h.no >= 8) {
    const seri = hamleler.filter((x) => x.oyunId === h.oyunId).slice(-6);
    if (seri.length === 6 && seri.every((x) => !KOTU.has(x.sinif)) && birKez(h.oyunId, `seri:${Math.floor(h.no / 6)}`)) notlar.push('Son 6 hamlesinde hiç hata yok.');
  }
  return notlar;
}

/** o: { oyunId, renk, seviye, sonuc: kazandi|kaybetti|berabere|yarim, hamle, acilis } → notlar */
export function oyunKaydet(o) {
  if (oyunlar.some((x) => x.oyunId === o.oyunId)) return [];
  const onceki = [...oyunlar];
  const kayit = { t: Date.now(), ...o };
  oyunlar.push(kayit);
  appendFileSync(DOSYA.oyun, JSON.stringify(kayit) + '\n');
  if (o.sonuc === 'yarim') return [];
  const notlar = [];
  const bu = hamleler.filter((x) => x.oyunId === o.oyunId);
  const kotu = bu.filter((x) => KOTU.has(x.sinif)).length;
  const bitmis = onceki.filter((x) => x.sonuc !== 'yarim').slice(-5);
  if (bitmis.length >= 2) {
    const ort = bitmis.reduce((a, g) => a + hamleler.filter((x) => x.oyunId === g.oyunId && KOTU.has(x.sinif)).length, 0) / bitmis.length;
    notlar.push(`Bu oyunda ${kotu} hata/büyük hata; önceki ${bitmis.length} oyunun ortalaması ${ort.toFixed(1)}.`);
  }
  if (o.sonuc === 'kazandi' && !onceki.some((x) => x.sonuc === 'kazandi')) notlar.push('İLK GALİBİYETİ! Bu uygulamada ilk kez kazandı.');
  else if (o.sonuc === 'kazandi' && !onceki.some((x) => x.sonuc === 'kazandi' && x.seviye >= o.seviye)) notlar.push(`İlk kez ${o.seviye} seviyesindeki rakibi yendi.`);
  let seri = 0;
  for (let i = oyunlar.length - 1; i >= 0 && oyunlar[i].sonuc === o.sonuc; i--) if (oyunlar[i].sonuc !== 'yarim') seri++;
  if (seri >= 3) notlar.push(`Üst üste ${seri}. ${o.sonuc === 'kazandi' ? 'galibiyet' : o.sonuc === 'kaybetti' ? 'mağlubiyet' : 'beraberlik'}.`);
  return notlar;
}

/** Koça verilecek kısa oyuncu profili. */
export function profilOzeti() {
  const bitmis = oyunlar.filter((x) => x.sonuc !== 'yarim');
  if (!bitmis.length && !hamleler.length) return 'Henüz kayıtlı oyun yok; bu ilk oyunlarından biri.';
  const say = (s) => bitmis.filter((x) => x.sonuc === s).length;
  const satir = [`Toplam ${bitmis.length} bitmiş oyun: ${say('kazandi')} galibiyet, ${say('kaybetti')} mağlubiyet, ${say('berabere')} beraberlik. İlk oyun: ${tarihYaz((oyunlar[0] || hamleler[0]).t)}.`];
  const son = bitmis.slice(-5).map((x) => `${x.sonuc} (rakip ${x.seviye}, ${x.renk === 'w' ? 'beyaz' : 'siyah'}${x.acilis ? `, ${x.acilis}` : ''})`);
  if (son.length) satir.push(`Son oyunlar (eskiden yeniye): ${son.join('; ')}.`);
  const motifSay = (filtre) => Object.keys(MOTIF).map((m) => [m, hamleler.filter((x) => filtre(x) && x.motifler?.includes(m)).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const tum = motifSay(() => true);
  if (tum.length) satir.push(`En sık hataları (tüm zamanlar): ${tum.slice(0, 3).map(([m, n]) => `${MOTIF[m]} ${n} kez`).join(', ')}.`);
  const son5 = new Set(oncekiOyunIdleri('', 5));
  const yakin = motifSay((x) => son5.has(x.oyunId));
  if (yakin.length) satir.push(`Son 5 oyunda: ${yakin.slice(0, 3).map(([m, n]) => `${MOTIF[m]} ${n} kez`).join(', ')}.`);
  const kotuOrt = (idler) => (idler.length ? idler.reduce((a, id) => a + hamleler.filter((x) => x.oyunId === id && KOTU.has(x.sinif)).length, 0) / idler.length : null);
  const idler = bitmis.map((x) => x.oyunId);
  if (idler.length >= 6) satir.push(`Oyun başına hata: ilk 3 oyunda ${kotuOrt(idler.slice(0, 3)).toFixed(1)}, son 3 oyunda ${kotuOrt(idler.slice(-3)).toFixed(1)}.`);
  const acilis = {};
  for (const g of bitmis) if (g.acilis) acilis[g.acilis] = (acilis[g.acilis] || 0) + 1;
  const ac = Object.entries(acilis).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (ac.length) satir.push(`En çok girdiği açılışlar: ${ac.map(([a, n]) => `${a} (${n})`).join(', ')}.`);
  return satir.join('\n');
}

// ── sohbet ve yarım oyun (cihazlar arası ortak) ──
export function sohbetEkle(m) { appendFileSync(DOSYA.sohbet, JSON.stringify({ t: Date.now(), kim: String(m.kim).slice(0, 30), metin: String(m.metin).slice(0, 4000) }) + '\n'); }
export function sohbetGetir(adet = 300) { return satirlar(DOSYA.sohbet).slice(-adet); }
export function durumOku() { try { return JSON.parse(readFileSync(DOSYA.durum, 'utf8')); } catch { return null; } }
export function durumYaz(d) { writeFileSync(DOSYA.durum, JSON.stringify(d)); }

// ── not kasasına yazma (isteğe bağlı, ayar.json → notlar.yaz_dosyasi / notlar.gelen_klasoru) ──
const evYol = (p) => (p ? String(p).replace(/^~(?=\/|$)/, homedir()) : '');

/** Her bitmiş oyundan sonra tek bir gelişim notunu baştan yazar; kilometre taşlarını gelen kutusuna bırakır. */
export function kasayaYaz(notlar = {}, oyuncu = 'Oyuncu', kilometreTaslari = []) {
  const yaz = evYol(notlar.yaz_dosyasi);
  const bugun = new Date().toISOString().slice(0, 10);
  if (yaz) {
    try {
      const bitmis = oyunlar.filter((x) => x.sonuc !== 'yarim').slice(-10).reverse();
      const satir = bitmis.map((g) => {
        const k = hamleler.filter((x) => x.oyunId === g.oyunId && KOTU.has(x.sinif)).length;
        return `- ${new Date(g.t).toISOString().slice(0, 10)}: ${g.sonuc}, rakip ${g.seviye}, ${g.renk === 'w' ? 'beyaz' : 'siyah'}, ${g.hamle} hamle, ${k} hata${g.acilis ? `, ${g.acilis}` : ''}`;
      });
      mkdirSync(join(yaz, '..'), { recursive: true });
      writeFileSync(yaz, `---\ntur: bilgi\netiketler: [satranc, hoca]\nguncelleme: ${bugun}\n---\n# Satranç gelişimi (${oyuncu})\n\nHoca (satranç koçu) her oyundan sonra bu notu kendisi yeniden yazar; elle düzenleme üzerine yazılır.\n\n## Profil\n${profilOzeti()}\n\n## Son oyunlar\n${satir.join('\n') || '- henüz yok'}\n`);
    } catch {}
  }
  const gelen = evYol(notlar.gelen_klasoru);
  if (gelen && kilometreTaslari.length) {
    try {
      mkdirSync(gelen, { recursive: true });
      writeFileSync(join(gelen, `${bugun}-satranc-${Date.now().toString(36)}.md`), `# Satranç: kilometre taşı (${bugun})\n${kilometreTaslari.map((x) => `- ${x}`).join('\n')}\n- Kaynak: Hoca (satranç koçu), otomatik.\n`);
    } catch {}
  }
}
