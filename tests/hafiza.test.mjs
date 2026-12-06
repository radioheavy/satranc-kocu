import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.SATRANC_VERI = mkdtempSync(join(tmpdir(), 'hoca-'));
const h = await import('../src/hafiza.mjs');
const EPD = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';
const hamle = (oyunId, ek) => h.hamleKaydet({ oyunId, no: 1, epd: EPD, san: 'Ba6', sinif: 'blunder', kayip: 40, motifler: ['tas-verdi'], acilis: 'Bird Opening', renk: 'w', seviye: 300, ...ek });

test('ilk açılış ve ilk kayıt', () => {
  const n = hamle('o1');
  assert.ok(n.some((x) => x.includes('ilk kez') || x.includes('İlk kez')));
  h.oyunKaydet({ oyunId: 'o1', renk: 'w', seviye: 300, sonuc: 'kaybetti', hamle: 1, acilis: 'Bird Opening' });
});

test('aynı pozisyonda aynı hata hatırlanır', () => {
  const n = hamle('o2');
  assert.ok(n.some((x) => x.includes('AYNI hatayı')), n.join(' | '));
  h.oyunKaydet({ oyunId: 'o2', renk: 'w', seviye: 300, sonuc: 'kaybetti', hamle: 1 });
});

test('aynı pozisyonda doğrusu bulunursa gelişim notu', () => {
  const n = hamle('o3', { san: 'Nf3', sinif: 'en iyi', motifler: [] });
  assert.ok(n.some((x) => x.includes('doğrusunu buldu')), n.join(' | '));
});

test('tekrar eden hata türü ve ilk galibiyet', () => {
  const n = hamle('o4', { epd: 'x', motifler: ['tas-verdi'] });
  assert.ok(n.some((x) => x.includes('Tekrar eden')), n.join(' | '));
  const g = h.oyunKaydet({ oyunId: 'o4', renk: 'w', seviye: 300, sonuc: 'kazandi', hamle: 1 });
  assert.ok(g.some((x) => x.includes('İLK GALİBİYETİ')));
  assert.match(h.profilOzeti(), /galibiyet/);
});
