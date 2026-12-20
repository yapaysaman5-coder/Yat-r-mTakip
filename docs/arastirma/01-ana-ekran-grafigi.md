# Ana Ekran Grafiği: Araştırma ve Öneriler

**Tarih:** 20 Aralık 2026 · **Durum:** Öneri, karar bekliyor

Kullanıcının geri bildirimi: *“Kart çok belirsiz. Yukarı çıkmış, bir yerden hafif düşmüş. Kaça
geldi de düştü, kaçta durakladı, nerede kaldı, nereden nereye yükseldi? TradingView mantığında
görmek, hesap yapmak istiyorum.”*

![Şimdi ve öneri](grafik/1-simdi-ve-oneri.jpg)

## 1. Bugünkü Grafiğin Sorunları

Kod ve ekran incelemesiyle (`src/ui/charts/FinChart.tsx`) tespit edilenler:

| # | Sorun | Sonuç |
|---|---|---|
| 1 | Çizgi **portföy değerini** gösteriyor; para yatırmak çizgiyi zıplatıyor | Şubat'taki büyük sıçrama kazanç değil para yatırma, ama kazanç gibi görünüyor |
| 2 | **Fiyat ölçeği ve tarih ekseni yok** | “Kaça geldi?” sorusunun cevabı grafikte yok |
| 3 | **En yüksek / en düşük nokta işaretli değil** | “Nereden nereye?” okunamıyor |
| 4 | Çizgi her dönemde **96 noktaya indirgeniyor** ve yumuşatılıyor | 1 yıllık grafikte 365 günün 96'sı çiziliyor; tepe ve dipler törpüleniyor |
| 5 | **Renk anlam taşımıyor** (mavi zemin, beyaz çizgi) | Kârda mı, zararda mı, bir bakışta görülmüyor |
| 6 | **1G gün içi veri değil**: dünkü ve bugünkü kapanıştan iki nokta | “Bugün” grafiği düz bir çizgi |
| 7 | Dokununca yalnızca o günün değeri | Dönem başına göre değişim, o günün değişimi, net yatırılan görünmüyor |
| 8 | İşlemler (alış, satış, yatırma, temettü) grafikte yok | Bir hareketin nedeni anlaşılmıyor |
| 9 | 140 px yükseklik; **tam ekran, yakınlaştırma, kaydırma yok** | Ayrıntılı inceleme yapılamıyor |

## 2. Dünyadaki Uygulamalar Ne Yapıyor?

| Uygulama | Ne çiziyor | Öne çıkanlar | Bizim için ders |
|---|---|---|---|
| **Robinhood** | Portföy değeri | Günlük getiri önceki kapanışa göre; 1G/1H grafikleri gün içi 5–10 dk aralıklı, uzatılmış seans dahil; çizgi ve mum; Legend'de dönem yükselişse yeşil, düşüşse kırmızı | Gerçek gün içi 1G; önceki kapanış referansı; renk = dönemin yönü |
| **Apple Borsa** | Fiyat | Tek parmak: o anın değeri; **iki parmak: iki tarih arası değişim**; seçilen aralığın başı, sonu, değişimi ve yüzdesi grafiğin üstünde; 1G'den 10Y'a ve Tümü | İki parmakla ölçüm (bizde var; zenginleştirilecek) |
| **TradingView** | Fiyat; portföyde değer ve performans | **Fiyat ölçeği**, son fiyat etiketi (fiyat ve %), **en yüksek/en düşük fiyat etiketleri**, uzun basınca **artı imleç** ve OHLC, **ölçüm aracı**, otomatik ölçek (A) ve **log ölçek** (L), % ölçek, *Baseline* (taban) seri tipi. Portföyde **Değer** ve **Performans (%)** modları, kıyas, ayrı kâr grafiği | Eksenler, en yüksek/düşük, artı imleç, ölçüm, log/%; değer ile performansı ayırmak |
| **stockanalysis.com** | Portföy performansı | Zaman ağırlıklı getiri: **yatırma ve çekme getiriye girmez**; **işaret menüsü**: temettü, yatırma, çekme, alış-satış; S&P 500 ve Nasdaq-100 aynı gün %0'dan başlar | İşlem işaretleri; aynı başlangıçlı kıyas |
| **getquin** | Portföy değeri | Düğmeyle **yatırılan sermaye** grafiğine geçiş; TTWROR yatırma/çekmeyi nötr sayar | Değer ile yatırılan birlikte; performans ayrı |
| **Parqet** | Performans | Bugün, 7G, 30G, 1Y, YB, Maks; yatırılan sermaye ile güncel değer karşılaştırması | Yatırılan sermaye çizgisi |
| **Sharesight** | Getiri | Getiriyi **sermaye kazancı, temettü ve kur kazancına** ayırır; kıyas grafikte | TL getirinin ne kadarının dolardan geldiğini ayırmak |
| **Trade Republic** | Performans | Performansta yatırma/çekme hariç; grafik alış (bid) fiyatlarından | Para hareketleri performansı bozmamalı |
| **Webull** | K/Z | **K/Z takvimi**, K/Z dağılımı; getiri oranı / kümülatif K/Z / net varlık eğrileri | Günlük K/Z takvimi |

**Ortak sonuç:** Ciddi uygulamaların hepsi şunları yapıyor:
- “Değer” ile “performans”ı ayırıyor; para yatırmayı kazanç gibi göstermiyor.
- Ölçek ve tarih veriyor.
- Dokununca ayrıntılı döküm gösteriyor.
- TradingView ve Robinhood gün içi grafiği gerçek gün içi veriden çiziyor.

## 3. Tasarım İlkeleri (Veri Görselleştirme Araştırmaları)

- **Sıfırdan başlamayan eksen çizgi grafikte kabul edilir.** Çizgi grafik konum ve eğimle okunur; borsa
  grafiklerinin yerleşik kuralı budur. Ama aralık **açıkça yazılmalıdır** (ölçek etiketleri). Morningstar'ın
  tasarım sistemi ve Tableau'nun çalışması: eksen bilinçli seçilmeli, varsayılana bırakılmamalı.
- **Yumuşatma gerçek tepe ve dipleri saklamamalı.** Ya gerçek noktalar çizilir ya da tepe ve dipleri koruyan
  seyreltme (LTTB, motorda zaten var) kullanılır.
- **Renk bir referansa göre anlam taşımalı:** net yatırılanın, dönem başının ya da sıfırın üstü/altı
  (TradingView *Baseline*).
- **Değer ve performans ayrı gösterilmeli:** zaman ağırlıklı getiri (TWR) para giriş-çıkışından bağımsızdır.

## 4. Öneriler (Önceliğe Göre)

### Aşama 1: Ana kart (en çok fark edilecek)

1. **Üç mod: Değer · K/Z ₺ · Getiri %**
   - *Değer:* çizgi ile net yatırılan arası **yeşil (kârda) / kırmızı (zararda)** dolar. Para yatırma artık
     kazanç gibi görünmez.
   - *K/Z:* yalnızca kazanç/kayıp; para hareketleri hiç görünmez.
   - *Getiri:* zaman ağırlıklı %, BIST 100 ile karşılaştırılabilir.
2. **Fiyat ölçeği** (sağda 3–4 yuvarlak değer, kesikli ızgara) ve **tarih ekseni** (dönemle uyumlu: saat, gün, ay).
3. **En yüksek ve en düşük nokta etiketli:** “▲ En yüksek ₺1,81 Mn · 14 Ara”.
4. **Son değer etiketi** sağ eksende, renkli kutucukla (TradingView).
5. **Gerçek noktalar:** 96 noktaya indirgeme ve yumuşatma kalkar. Uzun dönemlerde tepe ve dipleri koruyan
   seyreltme kullanılır; dönem değiştirirken akıcı geçiş kalır.
6. **Artı imleç (dokun-tut):**
   - Dikey ve yatay çizgi; eksenlerde değer ve tarih etiketi.
   - Üstte döküm: tarih, değer, net yatırılan, dönem başına göre %, o günün değişimi, zirveden uzaklık, o gün yapılan işlem.
7. **İki parmakla ölçüm:** tarih aralığı ve gün sayısı, ₺ ve % değişim, aradaki en yüksek/en düşük, en büyük
   düşüş, yıllık hıza çevrilmiş getiri.
8. **İşlem işaretleri:** + yatırma, − çekme, A alış, S satış, T temettü. İşarete dokununca işlem açılır.
9. **Dönem özeti şeridi:** Açılış · En yüksek · En düşük · Kapanış · En büyük düşüş · Yükselen/düşen gün sayısı.

![İmleç ve ölçüm](grafik/2-imlec-ve-olcum.jpg)

### Aşama 2: Veri

10. **Gerçek 1G grafiği:** portföyün gün içi değeri 5 dakikalık fiyatlardan çizilir. Kaynaklar: ABD ve BIST
    için Yahoo (5 dakikalık veri yaklaşık 60 gün geriye), kripto için Binance (5 dakikalık), kur için
    Yahoo USD/TRY (5 dakikalık). Önceki kapanış kesikli çizgiyle, seans dışı saatler gri gösterilir.
    1H grafiği saatlik veriden çizilir (Yahoo'da yaklaşık 2 yıl geriye).
11. **Günlük açılış / en yüksek / en düşük fiyatlar saklanır** (Yahoo ve Binance veriyor). Böylece varlık
    sayfasında gerçek mum grafiği olur.

### Aşama 3: Tam ekran (TradingView mantığı)

12. **Tam ekran:** genişlet düğmesiyle ya da telefonu yan çevirince açılır. İki parmakla yakınlaştırma ve
    kaydırma, çift dokunuşla sıfırlama.
13. **Çizgi · Alan · Mum:**
    - Portföyde haftalık/aylık mumlar getiri endeksinden üretilir; para yatırmalar mum olarak görünmez.
    - Varlıklarda gerçek günlük açılış/en yüksek/en düşük/kapanış kullanılır.
14. **Log ve % ölçek.**
15. **Kıyas çizgisi:** BIST 100, altın, S&P 500, TÜFE ve Dolar/TL, aynı gün %0'dan başlar.
16. **Göstergeler:** hareketli ortalama (20/50/200) ve zirveden düşüş paneli. Varlıklarda sonra RSI ve hacim.
17. **Yatay hedef çizgisi:** “₺2 Mn hedefim” gibi; Plan › Hedefler'e bağlı.

![Tam ekran](grafik/3-tam-ekran.jpg)

### Aşama 4: Ek

18. **K/Z takvimi (Webull):** her günün kazancı/kaybı renkli takvimde; bir güne dokununca o günün dökümü.
19. **Kur etkisi (Sharesight):** TL getirinin ne kadarının dolar kurundan geldiği. Varlık düzeyinde hesabı
    zaten var (`fxSplit`); portföy grafiğine taşınır.

## 5. Teknik Yol

| | Kendi motorumuz (react-native-svg + Reanimated, bugünkü) | TradingView Lightweight Charts (WebView içinde) |
|---|---|---|
| Görünüm | Uygulamanın temasıyla bire bir, akıcı geçişler | Gerçek TradingView davranışı |
| Özellikler | Hepsi yazılmalı (yakınlaştırma, mum, ölçek) | Çizgi, Alan, **Baseline**, Mum, Bar, Histogram; işaretler, fiyat çizgileri; **log ve % ölçek** hazır |
| Dokunma | Doğal; sayfa kaydırmasıyla uyumlu | WebView içinde; kaydırma çakışmasına dikkat |
| Lisans | — | Apache 2.0, ücretsiz; uygulamada **TradingView atfı ve tradingview.com bağlantısı** gerekir |
| İnternet | Gerekmez | Kütüphane uygulamaya gömülür; internet gerekmez |

**Önerim:**
- **Ana kart (Aşama 1–2):** kendi motorumuz. Kart her açılışta görünüyor; akıcılık ve temayla bütünlük önemli.
- **Tam ekran (Aşama 3):** Lightweight Charts, TradingView'in kendi açık kaynak grafik kütüphanesi. İstenen
  “TradingView mantığı” en doğru böyle elde edilir; Hakkında'ya atıf eklenir. Alternatif: tam ekranı da kendi
  motorumuzla yazmak (daha uzun sürer, aynı his).

## 6. Karar Bekleyen Sorular

1. Hangi aşamalar? Önerim: **1 + 2 + 3**, ardından 4.
2. Tam ekran motoru: **TradingView Lightweight Charts** (atıf gerekir) mı, kendi motorumuz mu?
3. Kart açılınca hangi mod gelsin: **Değer** mi, **K/Z** mi? Önerim: Değer; son seçim hatırlanır.

## Kaynaklar

- Robinhood: [Using charts](https://robinhood.com/us/en/support/articles/using-charts/), [Using advanced charts](https://robinhood.com/us/en/support/articles/using-advanced-charts)
- Apple: [iPhone Kullanma Kılavuzu – Borsa](https://support.apple.com/en-gb/guide/iphone/iph1ac0b1bc/14.0/ios), [Stocks on Mac – chart display](https://support.apple.com/guide/stocks/stc4cfc704df/mac)
- TradingView: [Supercharts ayarları](https://tradingview.com/support/solutions/43000748166-how-to-configure-your-supercharts), [Mobilde OHLC ve imleç](https://in.tradingview.com/support/solutions/43000502564), [Android: otomatik ve log ölçek](https://www.tradingview.com/blog/en/tradingview-product-update-october-2023-41180), [Son fiyat ve yüzde etiketi](https://tradingview.com/blog/en/show-last-price-and-percentage-value-9239), [Portfolio change](https://id.tradingview.com/support/solutions/43000756018/), [Analysis: Profit](https://in.tradingview.com/support/solutions/43000764913)
- Lightweight Charts: [Belgeler](https://tradingview.github.io/lightweight-charts/docs), [npm](https://www.npmjs.com/package/lightweight-charts), [iOS sarmalayıcı (atıf koşulu)](https://github.com/tradingview/LightweightChartsIOS)
- [stockanalysis.com – Portfolio performance chart](https://stockanalysis.com/help/accounts-and-billing/portfolio-performance-chart/)
- [getquin – Portfolio value chart](https://help.getquin.com/en/articles/8907718-portfolio-value-chart), [TTWROR ve IRR](https://help.getquin.com/en/articles/12556127-difference-between-the-internal-rate-of-return-irr-and-ttwror)
- Parqet: [Diefinanzarena incelemesi](https://www.diefinanzarena.de/blog/parqet-erfahrungen), [finanzwissen.de testi](https://finanzwissen.de/anbieter/parqet/test/)
- Sharesight: [Performance](https://sharesight.com/investment-portfolio-performance), [Grafik iyileştirmeleri](https://www.sharesight.com/blog/new-feature-charting-improvements/)
- [Trade Republic – Performans nasıl hesaplanır](https://support.traderepublic.com/en-nl/1639-How-is-the-performance-of-my-portfolio-calculated)
- Webull: [Profit and Loss Analysis](https://www.webull.com.sg/help/faq/1416-Profit-and-Loss-Analysis), [What does P&L analysis consist of](https://www.webull.hk/en/help/faq/1679-What-does-profit-and-loss-analysis-consist-of)
- Eksen tartışması: [FlowingData](https://flowingdata.com/2024/03/06/line-chart-baselines), [Observable](https://observablehq.com/blog/never-okay-crop-y-axis-except-when-it-is), [Tableau](https://www.tableau.com/blog/truncating-y-axis-threat-or-menace), [Morningstar Design System](https://design.morningstar.com/systems/data-visualization/common-charts/line), [Quartz](https://qz.com/418083/its-ok-not-to-start-your-y-axis-at-zero)
- Yahoo gün içi veri sınırları: [finance-query kaynak kodu](https://docs.rs/crate/finance-query/2.5.0/source/src/endpoints/chart.rs)
