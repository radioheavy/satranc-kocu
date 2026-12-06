import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, kazanma } from '../public/motor.js';

process.env.SATRANC_AYAR = '/yok/ayar.json';
const { kocKimligi, ayar } = await import('../src/kimlik.mjs');

test('kazanma yüzdesi: eşitlik %50, üstünlük artınca artar', () => {
  assert.equal(Math.round(kazanma(0)), 50);
  assert.ok(kazanma(300) > 70 && kazanma(300) < 100);
  assert.ok(kazanma(-300) < 30);
});

test('mat puanı her santipiyondan büyük', () => {
  assert.ok(cp({ mat: 3 }) > cp({ cp: 1500 }));
  assert.ok(cp({ mat: -2 }) < cp({ cp: -1500 }));
  assert.equal(cp({ cp: 42 }), 42);
});

test('ayar dosyası yoksa genel bir koç kurulur', () => {
  assert.equal(ayar().oyuncu, 'Oyuncu');
  const k = kocKimligi();
  assert.match(k, /Hoca/);
  assert.doesNotMatch(k, /Göndermeler/);
});
