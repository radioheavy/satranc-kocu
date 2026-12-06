// Lichess açılış kitabını (github.com/lichess-org/chess-openings, CC0) public/acilislar.json'a çevirir.
// Kullanım: node scripts/acilislar.mjs a.tsv b.tsv c.tsv d.tsv e.tsv
// Çıktı: { "<FEN'in ilk 4 alanı>": ["ECO", "Ad"] }
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const kitap = {};
for (const dosya of process.argv.slice(2)) {
  for (const satir of readFileSync(dosya, 'utf8').split('\n').slice(1)) {
    const [eco, ad, pgn] = satir.split('\t');
    if (!pgn) continue;
    const c = new Chess();
    try {
      for (const h of pgn.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/)) c.move(h);
    } catch { continue; }
    kitap[c.fen().split(' ').slice(0, 4).join(' ')] = [eco, ad];
  }
}
writeFileSync(new URL('../public/acilislar.json', import.meta.url), JSON.stringify(kitap));
console.log(Object.keys(kitap).length, 'pozisyon');
