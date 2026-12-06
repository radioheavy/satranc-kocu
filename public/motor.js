// Stockfish 19 lite (tek iş parçacığı, ~2 MB) tarayıcıda, Web Worker içinde.
export class Motor {
  constructor() {
    this.w = new Worker('/vendor/sf/stockfish-19-lite-single.js');
    this.dinle = null;
    this.sira = Promise.resolve();
    this.w.onmessage = (e) => this.dinle && this.dinle(String(e.data));
    this.hazir = this.#kur();
  }

  #bekle(kosul) {
    return new Promise((coz) => { this.dinle = (l) => { if (kosul(l)) { this.dinle = null; coz(l); } }; });
  }

  async #kur() {
    const a = this.#bekle((l) => l === 'uciok'); this.w.postMessage('uci'); await a;
    this.w.postMessage('setoption name Hash value 16');
    const b = this.#bekle((l) => l === 'readyok'); this.w.postMessage('isready'); await b;
  }

  /** Puanlar hamle sırası kimdeyse onun gözünden. */
  analiz(fen, { derinlik = 12, cokluHat = 1, beceri = 20 } = {}) {
    const is = this.sira.then(async () => {
      await this.hazir;
      const hatlar = {};
      let enIyi = null;
      const bitti = new Promise((coz) => {
        this.dinle = (l) => {
          if (l.startsWith('info') && l.includes(' pv ')) {
            const no = Number(l.match(/ multipv (\d+)/)?.[1] || 1);
            const cp = l.match(/score cp (-?\d+)/);
            const mat = l.match(/score mate (-?\d+)/);
            hatlar[no] = { cp: cp ? Number(cp[1]) : null, mat: mat ? Number(mat[1]) : null, pv: l.split(' pv ')[1].trim().split(' ') };
          } else if (l.startsWith('bestmove')) {
            enIyi = l.split(' ')[1];
            this.dinle = null;
            coz();
          }
        };
      });
      this.w.postMessage(`setoption name Skill Level value ${beceri}`);
      this.w.postMessage(`setoption name MultiPV value ${cokluHat}`);
      this.w.postMessage(`position fen ${fen}`);
      this.w.postMessage(`go depth ${derinlik}`);
      await bitti;
      return { enIyi, hatlar: Object.keys(hatlar).sort((x, y) => x - y).map((k) => hatlar[k]) };
    });
    this.sira = is.catch(() => {});
    return is;
  }
}

/** Hat puanını santipiyona çevirir (mat = çok büyük). */
export function cp(hat) {
  if (!hat) return 0;
  if (hat.mat != null) return hat.mat > 0 ? 10000 - hat.mat * 10 : -10000 - hat.mat * 10;
  return hat.cp ?? 0;
}

/** Lichess'in kazanma yüzdesi formülü. */
export function kazanma(santipiyon) {
  const c = Math.max(-1500, Math.min(1500, santipiyon));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}
