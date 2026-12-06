# Hoca

Bilgisayara karşı satranç oynarken her hamlenden sonra yanında oturan bir arkadaş gibi Türkçe yorum yapan satranç koçu. Yorumları kendi bilgisayarındaki [Claude Code](https://docs.claude.com/en/docs/claude-code) yazar, hamleleri tarayıcıda çalışan Stockfish ölçer. Sunucu yok, hesap yok, internete açılmaz.

![Hoca: tahtada Bird açılışı dersi](docs/ekran.jpg)

*[English summary below](#english)*

## Ne yapar

- **Hamle hamle koçluk.** Her hamlenden sonra Stockfish pozisyonu ölçer: kaybın ne kadar, en iyi hamle neydi, hangi taşın korumasız kaldı, rakip ne tehdit ediyor. Hoca bunu kısa, samimi bir dille anlatır. Uydurmaz, sadece motorun bulduğuna dayanır.
- **Tahtada renkli işaretler.** Hamle listesinde iyi hamle yeşil, idare eder sarı, hata turuncu, büyük hata kırmızı. Kötü hamlede tahtada yeşil okla doğrusu, kırmızı okla rakibin cevabı çıkar.
- **Seviyeye göre rakip.** 300, 600, 1000, 1400, 1800. Düşük seviyelerde bilgisayar bilerek insan gibi hata yapar, böylece yeni başlayan biri de kazanabilir.
- **Tahtada ders.** "Bird açılışını öğret" gibi bir şey sorarsan Hoca tahtayı bozmak için izin ister. Onaylarsan açılışı adım adım gösterir. Kendi tarafının hamlelerini sen oynarsın, her hamlenin neden oynandığını anlatır. Ders bitince oyun kaldığı yerden devam eder.
- **Açılışın adı.** Oyun Lichess açılış kitabındaki ~3.900 pozisyondan birine girince tahtanın yanında adı ve ECO kodu çıkar (B10 · Caro-Kann Defense). Hoca da Türkçe adını ve fikrini anlatır.
- **Türkçe gösterim.** Hamleler A (at), F (fil), K (kale), V (vezir), Ş (şah) harfleriyle yazılır, piyon hamlesi yalnız kare (e4). Listede bir hamleye dokununca ne olduğu düz Türkçe çıkar ("Af3 = at, g1 → f3"). Hoca da hamle yazdığında yanına ne olduğunu söyler.
- **Soru sor.** "Neden kötüydü?", "Şimdi ne yapayım?" Cevap o anki pozisyonun motor analizine dayanır.
- **Geri al, ipucu.** İpucu hamleyi söylemez, sadece hangi taşa bakman gerektiğini gösterir.
- **Seni takip eder.** Her hamlen, her oyunun bilgisayarında saklanır. Aynı pozisyona tekrar gelince geçen sefer ne oynadığını bilir: "eskiden burada filini veriyordun, bu sefer doğrusunu buldun". Tekrar eden hatayı (taş vermek, bedava taşı kaçırmak, matı görmemek) yakalar. İlk kez oynadığın açılışı, ilk rokunu, ilk galibiyetini fark eder. Oyunlar arası gelişimi (hata sayısı, kayıp oranı) karşılaştırır, yeni oyuna senin zayıf noktana göre bir tavsiyeyle başlar. Hoca bu bilgileri uydurmaz, sadece kayıtlardan gelen satırları kullanır.
- **Not kasana yazar (isteğe bağlı).** Obsidian gibi bir not kasası verirsen her oyundan sonra bir "satranç gelişimi" notunu günceller, ilk galibiyet gibi kilometre taşlarını ayrı kısa notlar olarak bırakır.
- **Sohbet kesilmez.** Geri almada, yeni oyunda, sayfa yenilenince de Hoca kaldığı yerden konuşmaya devam eder. Yarım oyun da saklanır.
- **Hafif.** Motor tarayıcıda (~2 MB, tek iş parçacığı). Sunucu boşta ~40 MB. Claude yalnız yorum yazarken birkaç saniye çalışır.

## Gerekenler

- Node.js 20 ya da üstü
- Giriş yapılmış [Claude Code](https://docs.claude.com/en/docs/claude-code) (`claude` komutu çalışıyor olmalı). Yorumlar senin Claude aboneliğinden ya da hesabından kullanılır.

## Kurulum

```sh
git clone https://github.com/radioheavy/satranc-kocu.git
cd satranc-kocu
npm install
npm start          # http://127.0.0.1:4848
```

İstersen `scripts/satranc` betiğini PATH'e bağla. Sunucu çalışmıyorsa başlatır, tarayıcıda açar. Sekme kapanınca sunucu 15 dakika içinde kendini kapatır.

```sh
ln -s "$PWD/scripts/satranc" ~/.local/bin/satranc
satranc
```

## Telefondan oynamak (ev ağı)

Sunucu varsayılan olarak yalnız `127.0.0.1` adresini dinler. Aynı Wi-Fi'daki telefondan girmek için:

```sh
mkdir -p ~/.config/satranc-kocu
openssl rand -hex 12 > ~/.config/satranc-kocu/anahtar
SATRANC_AG=1 SATRANC_BOSTA=0 npm start
```

Telefonda bir kez `http://<bilgisayarın-yerel-ip'si>:4848/?anahtar=<anahtar>` adresini aç. Tarayıcı bir çerez saklar, sonra anahtarsız girersin. Yalnız özel ağ adresleri (192.168.x, 10.x, 172.16–31.x) ve doğru çerezle gelenler kabul edilir. İnternete açmak için tasarlanmadı, açma.

Sürekli açık kalsın istersen bir systemd kullanıcı servisi:

```ini
# ~/.config/systemd/user/satranc-kocu.service
[Service]
Environment=SATRANC_AG=1
Environment=SATRANC_BOSTA=0
ExecStart=/usr/bin/node /yol/satranc-kocu/src/server.mjs
Restart=on-failure
[Install]
WantedBy=default.target
```

## Kişiselleştirme

Hiçbir ayar yapmazsan Hoca genel, samimi bir koç olur. Sana özel olsun istersen `~/.config/satranc-kocu/ayar.json` dosyasını oluştur (örnek: [`ayar.ornek.json`](ayar.ornek.json)):

| Alan | Ne işe yarar |
|---|---|
| `oyuncu` | Hoca'nın sana hitap ettiği ad |
| `puan` | Yaklaşık puanın. Anlatım buna göre basitleşir. |
| `kisilik` | Hoca'nın konuşma tarzını anlatan bir Markdown dosyası ("argo serbest", "çok kısa konuş" gibi) |
| `notlar.hakkimda` | Kendin hakkında bir not. `## Kim` ve `## Nasıl konuşur` bölümleri varsa onlar okunur. |
| `notlar.ozet_klasoru` | İçindeki her `.md` dosyasının ilk satırı Hoca'ya "projelerin, ilgi alanların" diye verilir |
| `notlar.gunluk_klasoru` | `YYYY-AA-GG.md` biçimindeki son iki günlük notun |
| `notlar.yaz_dosyasi` | Hoca'nın her bitmiş oyundan sonra baştan yazdığı gelişim notu (profil + son 10 oyun). Elle düzenleme üzerine yazılır. |
| `notlar.gelen_klasoru` | İlk galibiyet gibi kilometre taşları buraya `TARİH-satranc-….md` olarak düşer |

Notlar verilirse Hoca arada bir hayatına göndermeler yapar ("bu fil de o rafa kaldırdığın proje gibi yarım kaldı"). Obsidian kasası gibi düz Markdown klasörleriyle çalışır. Notlar yalnız Claude'a gönderilen istemde kullanılır, başka hiçbir yere gitmez. Hafıza (hamleler, oyunlar, sohbet, yarım oyun) `~/.local/share/satranc-kocu/` altında düz JSON satırları olarak durur; silersen Hoca seni sıfırdan tanır.

### Ortam değişkenleri

| Değişken | Varsayılan | |
|---|---|---|
| `SATRANC_PORT` | `4848` | |
| `SATRANC_MODEL` | `claude-sonnet-5-5` | Yorumları yazan Claude modeli. Daha hızlı yorum için `claude-haiku-5-5`. |
| `SATRANC_AG` | kapalı | `1`: ev ağından erişim (anahtar gerekir) |
| `SATRANC_BOSTA` | 15 dk | `0`: boşta kendini kapatmaz |
| `SATRANC_AYAR` | `~/.config/satranc-kocu/ayar.json` | Ayar dosyasının yolu |
| `SATRANC_OYUNCU` | | Ayar dosyasındaki adı ezer |
| `SATRANC_VERI` | `~/.local/share/satranc-kocu` | Hafızanın tutulduğu klasör |

## Nasıl çalışır

```
tarayıcı                                   bilgisayarın
┌────────────────────────────┐            ┌──────────────────────────────┐
│ chessground (tahta)        │            │ src/server.mjs (127.0.0.1)   │
│ chess.js (kurallar)        │  /api/koc  │  └ claude -p --resume <id>   │
│ Stockfish 19 lite (Worker) │ ─────────► │     sistem istemi:           │
│ → kayıp, en iyi hamle,     │            │     src/kimlik.mjs           │
│   asılı taşlar, tehdit     │ ◄───────── │     (+ isteğe bağlı notlar)  │
└────────────────────────────┘   yorum    └──────────────────────────────┘
```

- Rakibin hamlesi ve bütün analiz tarayıcıda yapılır. Sunucu yalnız dosya sunar ve Claude Code'u çağırır.
- Her hamle için Claude'a sadece motorun bulduğu gerçekler gönderilir. Model tahtayı kendisi "görmeye" çalışmaz, böylece uydurma azalır.
- Aynı anda tek bir `claude` süreci çalışır. Sen hızlı oynarsan bekleyen hamleler tek mesajda toplanır.
- Sohbet tek bir Claude Code oturumunda (`--resume`) sürer, Hoca önceki oyunları hatırlar. Oturum kimlikleri `~/.cache/satranc-kocu/` altında tutulur.
- Hoca bir şey göstermek isterse cevabına bir `<ders>{…}</ders>` bloğu ekler. Tarayıcı hamleleri chess.js ile doğrular, ilk geçersiz hamlede dersi keser.

## Test

```sh
npm test
```

## Lisans ve teşekkür

[GPL-3.0-or-later](LICENSE).

- [chessground](https://github.com/lichess-org/chessground): Lichess'in tahta bileşeni, GPL-3.0
- [chess.js](https://github.com/jhlywa/chess.js): kurallar, BSD-2-Clause
- [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings): açılış adları, CC0 (`public/acilislar.json`, `node scripts/acilislar.mjs *.tsv` ile üretilir)
- [Stockfish.js](https://github.com/nmrugg/stockfish.js): Stockfish 19'un WebAssembly derlemesi, GPL-3.0
- Taş çizimleri: Colin M.L. Burnett'in "cburnett" seti (chessground ile birlikte gelir)

Bu proje Anthropic, Lichess ya da Chess.com ile bağlantılı değildir.

---

## English

**Hoca** ("teacher" in Turkish) is a local chess coach. You play against Stockfish in the browser. After every move, the engine measures what happened: how much you lost, the best move, hanging pieces, the opponent's threat. Your local **Claude Code** turns that into a short, friendly comment in Turkish. It can also teach openings on the board: ask for one, approve, and play the moves yourself while it explains each one. Then your game resumes.

- Runs entirely on your machine (`127.0.0.1`). Optional LAN mode with a key cookie for playing from your phone on home Wi-Fi.
- Requires Node 20+ and a logged-in Claude Code CLI (`claude`). Comments use your Claude account.
- Names the opening as you play (Lichess opening book, CC0). Moves are shown in Turkish notation (A/F/K/V/Ş); tap a move to see it in plain words.
- Remembers you: every move and game is stored locally. It notices repeated mistakes, positions you have seen before, first-time openings and wins, and progress across games. Optionally writes a progress note into your notes vault after each game.
- Opponent levels 300–1800. Low levels make deliberate human-like mistakes.
- Optional personalization: your name, rating, a speaking-style file, and a folder of Markdown notes (e.g. an Obsidian vault) for personal references. See the table above.
- The UI and coach speak Turkish. Contributions for other languages are welcome.

```sh
npm install && npm start   # http://127.0.0.1:4848
```

License: GPL-3.0-or-later.
