# Teknik Mimari

> Ana doküman: [01-PROJE-DOKUMANI.md](01-PROJE-DOKUMANI.md) · Formüller: [02-HESAPLAMA-MOTORU.md](02-HESAPLAMA-MOTORU.md)

## İçindekiler

1. [Platform Seçimi](#1-platform-seçimi)
2. [Kütüphaneler](#2-kütüphaneler)
3. [Katmanlı Mimari](#3-katmanlı-mimari)
4. [Klasör Yapısı](#4-klasör-yapısı)
5. [Veri Modeli (SQLite)](#5-veri-modeli-sqlite)
6. [Piyasa Veri Kaynakları](#6-piyasa-veri-kaynakları)
7. [Canlı Güncelleme Mekanizması](#7-canlı-güncelleme-mekanizması)
8. [Performans Stratejisi](#8-performans-stratejisi)
9. [Güvenlik](#9-güvenlik)
10. [Test Stratejisi](#10-test-stratejisi)
11. [Geliştirme, Önizleme ve Dağıtım](#11-geliştirme-önizleme-ve-dağıtım)
12. [Kod Standartları](#12-kod-standartları)

---

## 1. Platform Seçimi

| Seçenek | Artıları | Eksileri | Karar |
|---|---|---|---|
| **Expo (React Native) + TypeScript** | Tek kodla iOS ve Android. Telefonda QR kodla anında test (Expo Go). Skia ile GPU grafik. Mağazaya girmeden güncelleme (OTA). Geniş ekosistem | Widget gibi bazı yerel özellikler için ayrı derleme gerekir | ✅ **Seçildi** |
| Flutter | Çok iyi performans, güçlü grafik | Dart ekosistemi daha dar. Web önizlemeyle ekran doğrulaması daha zahmetli | Alternatif |
| PWA (web uygulaması) | Kurulumsuz | Face ID, titreşim ve arka plan yetenekleri zayıf. "Gerçek uygulama" hissi vermez | ✗ |
| Yerel (Swift + Kotlin) | En iyi platform uyumu | İki ayrı kod tabanı, iki kat süre | ✗ |

**Sürüm:** Expo SDK 58 (React Native 0.88, Yeni Mimari varsayılan). Kasım 2026 itibarıyla en
güncel kararlı sürüm.

**Expo Go uyumluluğu:** Mümkün olduğunca uzun süre yalnızca Expo Go'da çalışan modüller
kullanılacak. Böylece uygulamayı telefonunuzda QR kodla, derleme beklemeden deneyebilirsiniz.
Widget ve veritabanı şifrelemesi gibi özellikler yayın hazırlığı fazında "geliştirme derlemesi"ne
geçilince eklenecek.

## 2. Kütüphaneler

Sürümler 8 Kasım 2026'da npm'den kontrol edilmiştir. Yerel modüller `npx expo install` ile SDK
58'e uygun sürümlere sabitlenir. ✅ işaretliler Faz 1'de kuruldu, diğerleri ilgili fazda eklenecek.

| Amaç | Kütüphane | Sürüm |
|---|---|---|
| Çatı ✅ | `expo` (React Native 0.88, React 19.3) | 58.0.x |
| Gezinme (dosya tabanlı, alt bar) ✅ | `expo-router` | 58.x |
| GPU çizim: kendi grafik motorumuz ✅ (bkz. §2.1) | `@shopify/react-native-skia` | 2.14.0 |
| Statik grafikler ve simgeler ✅ | `react-native-svg` | 15.16 |
| Grafik ölçek ve eğri hesapları | Kendi `monotonePath` yardımcımız ✅, gerekirse `d3-scale` | — |
| Animasyon (UI iş parçacığında) ✅ | `react-native-reanimated` + `react-native-worklets` | 4.7 / 0.13 |
| Dokunma hareketleri, kaydırmalı satır ✅ | `react-native-gesture-handler` (v3 kanca API'si) | 3.3 |
| Yüksek performanslı liste | `@shopify/flash-list` | 2.3 |
| Alt sayfa (bottom sheet) ✅ | Kendi `Sheet` bileşenimiz (Reanimated + Gesture Handler v3) | — |
| Klavye yazı alanını kapatmasın ✅ | `react-native-keyboard-controller`: `Screen` kaydırması odaktaki alanı klavyenin üstüne getirir, alt düğme klavyeyle birlikte yükselir; `Sheet` (kendi penceresi, edge-to-edge'de pencere yeniden boyutlanmaz) klavye yüksekliği kadar yukarı itilir | 1.22 |
| Degrade ✅ | `expo-linear-gradient` | SDK 58 |
| Yerel veritabanı ✅ | `expo-sqlite` (ayarlar için `kv-store`), ince SQL katmanı (bkz. §5) | SDK 58 |
| Uygulama durumu ✅ | `zustand` (kalıcı ayarlar) | 5.1 |
| Ağ verisi önbelleği | `@tanstack/react-query` | 5.x |
| Hassas ondalık hesap ✅ | `decimal.js` | 10.6 |
| Tarih | `date-fns` (tr yerel ayarı) | 4.4 |
| Titreşim ✅ | `expo-haptics` | SDK 58 |
| Face ID / parmak izi | `expo-local-authentication` | SDK 58 |
| Güvenli anahtar deposu ✅ | `expo-secure-store` (veritabanı anahtarı); rastgele anahtar `expo-crypto` | 58.0 |
| Şifreli veritabanı ✅ | `expo-sqlite` SQLCipher derlemesi (`useSQLCipher`, Android) | SDK 58 |
| Ekran görüntüsü engeli | `expo-screen-capture` | SDK 58 |
| Bulanıklaştırma | `expo-blur` | SDK 58 |
| Bildirimler ✅ | `expo-notifications` (kanallar: alarm, özet, KAP; bildirim simgesi `assets/images/notification-icon.png`) | 58.1 |
| Arka plan denetimi ✅ | `expo-background-task` + `expo-task-manager` (Android WorkManager, en az 15 dk aralık) | 58.0 |
| Dosya, paylaşma, belge seçici ✅ | `expo-file-system`, `expo-sharing`, `expo-document-picker` (yedekleme) | SDK 58 |
| Yazı tipi ✅ | `@expo-google-fonts/inter` (Inter 400–800, eşit genişlikli rakamlar) | 0.4 |
| Simgeler ✅ | `lucide-react-native` | 1.70 |
| Test ✅ | `jest`, `jest-expo`, `@testing-library/react-native` | 30 / 58 |
| Kod kalitesi ✅ | `eslint` + `eslint-config-expo`, `prettier` | 9 / 3 |

**Grafik kararı (20 Aralık 2026):** Ana ekran grafiği uygulamanın imza öğesi. Hazır bir grafik
kütüphanesi (TradingView Lightweight Charts vb.) yerine **kendi grafik motorumuz** yazıldı
(`src/chart`). Nedenleri:
- Dışarıdaki bir kütüphanenin lisansı, sürümü ya da varlığı bizi bağlamaz.
- Portföye özgü çizimler tam denetimde kalır: net yatırılan çizgisi, işlem işaretleri, iki parmakla
  ölçüm, şekil dönüşümü, ölçütler.
- Çizim Skia ile GPU'da, UI iş parçacığında yapılır; parmak hareket ederken JavaScript beklenmez.

Motorun ayrıntıları §2.1'de. Eski SVG tabanlı `FinChart` kaldırıldı.

**Önizleme grafikleri:** Mini trend, halka ve küçük alan grafikleri (`src/ui/charts`)
`react-native-svg` ile çizilmeye devam ediyor; bunlar etkileşimsiz ve küçük.

**Karşılaştırma grafiği (Faz 1.1):** Analiz ekranındaki `ComparisonChart` `react-native-svg` +
Gesture Handler v3 ile yazıldı. Özellikleri: dokun-kaydır imleç, sıralı bilgi kutusu, sıkı değer
ekseni, tarih ekseni, ızgara, referans çizgisi. Çizgiler en fazla 140 noktaya seyreltilir.
İmleç yalnızca tarih değiştiğinde yeniden çizilir. Android'de akıcılık telefonda doğrulanacak.
Gerekirse aynı arayüzle Skia'ya taşınır.

**Alt sayfa kararı:** `@gorhom/bottom-sheet`'in Gesture Handler v3 ile uyumu belirsiz olduğu için
alt sayfa kendi bileşenimiz olarak yazıldı. Özellikleri: yay animasyonu, aşağı çekerek kapatma,
Android geri tuşu desteği.

### 2.1 Grafik Motoru (`src/chart`)

Katmanlar, bağımlılık yönü yukarıdan aşağıya:

| Katman | Dosyalar | Görevi |
|---|---|---|
| Çekirdek (saf TypeScript, test edilir) | `core/types.ts` | Grafiğin tarifi: `ChartModel` → bölmeler (`Pane`) → seriler, yatay çizgiler, işaretler |
| | `core/scale.ts` | "Güzel" eksen adımları, log ölçek, Türkçe sayı ve para etiketleri (`₺1,2 Mn`, `+%12`) |
| | `core/viewport.ts` | Görünen pencere (`from`–`to`, kesirli indeks): yakınlaştırma, kaydırma, sınırlar |
| | `core/geometry.ts` | Değer→piksel, yol çizicileri (çizgi, alan, taban çizgisi bandı, mum, sütun); geniş veride M4 seyreltme |
| | `core/timeAxis.ts` | İstanbul saatine göre zaman etiketleri; yıl > ay > hafta > gün > saat önceliğiyle çakışmasız seçim |
| | `core/ta.ts` | Pine'ın `ta.*` işlevleri, bütün seri üstünde: `sma`, `ema`, `rma`, `wma`, `highest`, `stdev`, `tr`, `atr`, `rsi`, `valuewhen`, `fixnan`… (`na` kuralları Pine'daki gibi) |
| | `core/studies.ts` | Göstergelerin hesapları (MavilimW, OTT, SuperTrend, Ichimoku, MACD…), Pine kaynaklarından satır satır |
| | `core/indicators.ts` | Gösterge kaydı: ad, grup, yer (fiyat / alt panel), parametreler ve sınırları, çıktılar (renk, ton, nokta, histogram), dolgular, ısınma gizleme, açıklama (yenisi tek kayıtla eklenir) |
| | `core/stats.ts`, `core/markers.ts` | En yüksek/düşük, en derin düşüş, yıllık hız; işaretlerin çakışmadan yerleşmesi |
| | `core/candles.ts` | Noktaları 1 sa / 4 sa / gün / hafta / ay mumlarına gruplar; her mum hangi noktalardan yapıldığını bilir |
| | `core/drawings.ts` | Kullanıcı çizimleri: zaman/fiyat çapası, mıknatıs, tutamaçlar, isabet, taşıma, pozisyon ölçüleri ve sonucu, saklananın denetimi |
| Modeller | `models/portfolio.ts` | Portföy verisini (`HomeChart`) seçilen moda göre `ChartModel`'e çevirir (ana kart) |
| | `models/full.ts` | Tam ekran: portföy ve varlık için tür (çizgi/alan/mum), ölçek, göstergeler, karşılaştırma, hedef ve maliyet çizgisi, açıklama listesi |
| | `models/fullReading.ts` | Görünen pencereyi, imleci ve cetveli kaynak günlere çevirir (üst bilgi) |
| Çizim | `render/layout.ts`, `render/draw.ts`, `render/theme.ts` | Yerleşim (değer ekseni genişliği en uzun etikete göre), tek worklet'te tüm çizim (Skia `Picture`) |
| | `render/paint.ts`, `render/drawLayer.ts` | Ortak boya yardımcıları; kullanıcı çizimleri katmanı (seriden sonra, imleçten önce) |
| Bileşen | `render/ChartView.tsx` | Skia tuvali + Gesture Handler v3; iki etkileşim biçimi (aşağıda) |

**Seri türleri:** çizgi (basamaklı olabilir; `tones` ile her parçası yükselen / düşen / yatay
rengini alır; `dots` ile nokta), alan, taban çizgisi (TradingView "Baseline": bir
seviyenin ya da serinin üstü yeşil, altı kırmızı), mum, sütun (histogramda `upSoft` /
`downSoft` ile zayıflayan çubuk açık renk), bulut (`CloudSeries`: iki seri arası, üstteyken
bir renk, alttayken öbürü; kesişme noktası tam hesaplanır). `ChartModel.ahead` son mumun
ötesine taşan seri sayısıdır (Ichimoku); pencere o kadar sağa kaydırılabilir. Ölçek doğrusal, log ya da yüzde
olabilir. Bir grafik birden çok bölmeden oluşabilir (ör. altta zirveden düşüş, RSI).

**Göreli bölme ve karşılaştırma (Aşama 3):**
- `Pane.relative`: etiketler pencerenin ilk görünen noktasından % değişimdir; doğrusal ve log
  ölçekte çalışır. Getiri modu bunu kullanır.
- `LineSeries.compare`: çizgi, pencerenin sol kenarında bölmenin ilk serisiyle aynı yerden
  başlayacak bir katsayıyla çizilir. Katsayı her karede UI iş parçacığında yeniden hesaplanır;
  pencere kaydıkça karşılaştırma da kayar.
- Mum serisinde penceredeki en yüksek ve en düşük fitillerden okunur.

**Tam ekran ekranı (`src/app/grafik.tsx`):** `?varlik=<id>` ile varlık, yoksa portföy (₺/$
gösterimine uyar). Ekran yönü `expo-screen-orientation` ile açılır: ekranda kilit kalkar,
çıkarken dikeye döner; döndür düğmesi yataya ya da dikeye kilitler. Yatayda modlar başlık
satırına, aralıklar ve araçlar tek satıra geçer; yükseklik grafiğe kalır. Grafik türü, mum
süresi, ölçek, göstergeler, karşılaştırmalar ve hedef çizgisi ayarlarda saklanır
(`portfolioChart`, `assetChart`).

**Alt panel ve göstergeler (§01 6.17.2):** `src/components/chart/ChartDock.tsx` aralıklar ve
büyük düğmeler; Görünüm, Ölçek, Favoriler kartları düğmelerin üstünde açılır; katlanma durumu
`chartDockOpen` ayarındadır. `src/components/chart/IndicatorUi.tsx` gösterge sayfası (arama,
gruplar), ayar sayfası, lejant. Favoriler `chartFavorites` ayarında parametreleriyle durur
(portföy ve varlık ortak, yedeğe girmez). `fullPortfolioModel` / `fullAssetModel` göstergeleri
mumlardan (A/Y/D/K) hesaplar; her seçim `id:parametreler` anahtarıyla bir kez eklenir.

**Çizim araçları (§01 6.17.1):** `ChartView`'in `drawings`, `tool`, `magnet`,
`selectedDrawing` girdileri yalnızca `navigate` modunda çalışır. Parmak hareket ederken çizim
UI iş parçacığındaki paylaşılan değerde değişir (her kare yeniden çizilir), parmak kalkınca
`onDrawingCommit` ile ekrana bildirilir; ekran ayarlara yazar (`chartDrawings`, yedeğe girer).
Araç seçiliyken dokunma ve sürükleme çizer, değilse dokunma seçer; seçili çizimin tutamacı ya
da gövdesi tutulursa kaydırma yerine düzenleme olur. Araç satırı, seçili çizim paneli ve adet
sayfası `src/components/chart/DrawingBar.tsx`'tedir.

**Saatlik mumlar:** `src/data/service/assetBars.ts` son 30 günün saatlik çubuklarını
`router.bars(…, 'week', şimdi − 30 gün)` ile okur (5 dakika önbellek); örnek portföyde
`syntheticBars` temsili çubuk üretir. `fullAssetModel` saatlik dönem seçiliyse ve çubuk varsa
onları çizer (`interval: 'intraday'`), yoksa günlük mumlara düşer.

**Pencerenin güncellenmesi (21 Aralık 2026):** Telefonda JS'ten yazılan paylaşılan değer UI iş
parçacığına sonra ulaşır ve hemen geri okunursa eski değeri verir (web'de her şey aynı iş
parçacığında olduğu için görülmez). Bu yüzden model değişince pencere UI iş parçacığında
hesaplanır (`scheduleOnUI`): yeni `dataKey` pencereyi sıfırlar, aynı seride pencere korunur.
Önceden tür ya da mum süresi değişince telefonda eski pencere kalıyordu.

**Görünen pencere bildirimi:** `onViewport` en çok 100 ms'de bir çağrılır, ama son pencere hep
iletilir (JS tarafında gecikmeli son çağrı). Veri hızlı değiştiğinde üst bilginin eski pencereyi
okuması böyle önlenir.

**Alt sayfa kaydırma:** `Sheet`'in `scroll` seçeneği uzun içeriği (ör. 12 karşılaştırma) kaydırır;
sayfa durum çubuğunun altında durur ve tutamaçtan aşağı çekilerek kapanır.

**Etkileşim:**
- `inspect` (kartlar): tek parmak o noktayı okur (artı imleç), iki parmak iki nokta arasını
  ölçer, dokunma o noktayı okur, ikinci dokunuş temizler. Okuma parmak kalkınca kalır.
- `navigate` (tam ekran, Aşama 3): tek parmak kaydırır (atalet ile), iki parmak parmakların
  çevresinde yakınlaştırır, basılı tutmak imleci açar, cetvel ölçer, çift dokunma hepsini gösterir.

JavaScript'e yalnızca parmağın altındaki nokta değişince haber verilir. Veri değişince (aralık ya
da mod) eski çizgi yenisine 420 ms'de dönüşür.

**Web:** Skia'nın web sürümü CanvasKit (wasm) ister; kök `index.js` önce CanvasKit'i yükler,
sonra uygulamayı başlatır. Yazı tipleri `useFont` ile Inter TTF'den okunur (web'de `matchFont`
yok).

**Gizlilik modu:** para biçiminde `masked` işareti tutarları `₺•••••` yapar; grafiğin şekli
görünür kalır.

## 3. Katmanlı Mimari

```
┌──────────────────────────────────────────┐
│ ARAYÜZ   app/ (ekranlar) · src/ui/       │
├──────────────────────────────────────────┤
│ DURUM    hooks · Zustand · React Query   │
├──────────────────────────────────────────┤
│ ALAN (DOMAIN): saf TypeScript            │
│ pozisyon · K/Z · nakit · TWR · XIRR ·    │
│ risk · ya-olsaydı · seri üretimi         │
├────────────────────┬─────────────────────┤
│ KALICILIK          │ PİYASA VERİSİ       │
│ SQLite + Drizzle   │ Sağlayıcı adaptörü  │
│ Repository'ler     │ + önbellek + akış   │
└────────────────────┴─────────────────────┘
```

- **Alan katmanının** React Native'e hiçbir bağımlılığı yoktur. Girdi olarak işlem listesi ve fiyat serisi alır, sonuç döndürür. Bu sayede binlerce test saniyeler içinde çalışır ve hesaplar arayüzden bağımsız doğrulanır.
- **Piyasa verisi** tek bir arayüz (`MarketDataProvider`) üzerinden alınır. Kaynak değişirse yalnızca adaptör değişir.
- **Ekranlar** hesap yapmaz. Hazır sonuçları gösterir.

## 4. Klasör Yapısı

✅ = oluşturuldu (Faz 1–3).

```
src/
  app/                       expo-router ekranları
    _layout.tsx              yazı tipleri, tema, sağlayıcılar ✅
    (tabs)/_layout.tsx       yüzen alt bar, orta ＋ tuşu ✅
    (tabs)/index.tsx         Portföy ✅
    (tabs)/analiz.tsx        Analiz ✅
    (tabs)/gecmis.tsx        Geçmiş ✅
    ayarlar/index.tsx        Ayarlar ✅
    ayarlar/gorunum.tsx      Tema seçimi ✅
    ayarlar/veri.tsx         Veri ve Yedekleme ✅
    ayarlar/kaynaklar.tsx    Veri Kaynakları ✅
    piyasalar.tsx            Piyasalar (izleme listesi, arama) ✅
    varlik/[id].tsx          Varlık detay ✅
    islem/nakit.tsx          Para Yatır / Para Çek formu ✅
    islem/al-sat.tsx         Al / Sat formu ✅
    islem/temettu.tsx        Temettü formu ✅
    islem/bolunme.tsx        Bölünme / bedelsiz formu ✅
    kilit.tsx                Kilit ekranı (Faz 10)
    baslangic/               İlk açılış akışı (Faz 10)
  components/                uygulamaya özel parçalar ✅
                             (TabBar, QuickActionSheet, HoldingRow, PreviewNote,
                             PortfolioSheet, TxnDetailSheet, EmptyPortfolio, MarketTicker,
                             form/: AssetPicker, DateChoice)
  ui/                        tasarım sistemi bileşenleri ✅
  ui/charts/                 AreaChart, LineChart, Sparkline, Donut, path ✅
  theme/                     types, themes, tokens, ThemeProvider, contrast ✅
  state/                     Zustand store'ları (settings ✅, portfolio ✅: aktif portföy görünümü,
                             useDisplayView: ana ekranın ₺/$ görünümü (dolar görünümü görünüm
                             başına bir kez hesaplanır, WeakMap),
                             market ✅: canlı döngü, izleme listesi, çevrimdışı durumu)
  lib/                       storage (kalıcı ayarlar), haptics, backupFile (paylaş/seç) ✅
  i18n/tr.ts                 arayüz metinleri ✅ (rejections.ts: reddedilen değişikliklerin açıklaması)
  utils/format.ts            Türkçe biçimlendiriciler ✅
  domain/                    hesaplama motoru + testler ✅ (Faz 2)
                             ledger · valuation · autoRecords · series · twr · metrics
                             whatIf · inflation · splits · validate · lttb · decimal
  data/                      veri katmanı ✅ (Faz 3)
    db/                      SQL sürücüsü (expo-sqlite; testte Node SQLite), migration'lar
    repo/                    portfolios · assets · transactions · prices · snapshots
    service/                 kayıt kaydet/sil (kontrollü) · değer önbelleği · yükleme ·
                             yedek · bakım (istatistik, tümünü sil; hız testi yalnız testlerde)
    demo/                    örnek portföy: kurgusal piyasa, geçmiş, ölçütler, yazma
    view/                    ekran modeli (saf): özet, varlıklar, geçmiş, grafik, analiz,
                             dollarView (aynı görünüm dolarla, 02 §20)
    trade.ts                 işlem formu: komisyon, saat, ön izleme (geçmişi yeniden oynatarak)
  data/market/               piyasa verisi ✅ (Faz 4): providers/ (yahoo · binance · coingecko ·
                             isyatirim · tcmb · mock) · instruments · router · session ·
                             search + catalog/ (BIST, kripto, ABD) · http
  hooks/                     useQuotes (Faz 4–5)
docs/                        dokümanlar ve önizleme görselleri
```

## 5. Veri Modeli (SQLite)

> **Durum (23 Aralık 2026):** Şema sürüm 9 (`src/data/db/migrations.ts`). Her geçiş, mevcut
> veriye dokunmadan otomatik yapılır (testle doğrulandı). İşaretsiz tablolar ilgili fazda yeni
> migration'la eklenecek.

**Saklama kuralları:**

- Kullanıcının girdiği tutar ve adetler (adet, fiyat, komisyon, kur, tutar, stopaj) **TEXT** olarak, tam ondalık hassasiyetle saklanır (bkz. Hesaplama Motoru §14).
- Fiyat geçmişi ve günlük değer önbelleği **türetilmiş veridir** ve REAL (ondalıklı sayı) olarak tutulur. Kaybolsa yeniden indirilir veya hesaplanır.
- Zaman damgaları UTC ISO-8601'dir. Gün sınırları İstanbul saatine göredir.
- **Otomatik kayıtlar saklanmaz.** Otomatik para yatırma ve satış tutarını çekme kayıtları, her okumada elle girilen kayıtlardan türetilir. Böylece hiçbir zaman bağlı oldukları kayıtla çelişemezler.

| Tablo | Sütunlar | Not |
|---|---|---|
| `portfolio` ✅ | id, name, kind (`user`/`demo`), color, sort_order, meta_json, series_dirty_from, created_at | `series_dirty_from`: değer önbelleğinin yeniden hesaplanacağı ilk gün |
| `asset` ✅ | id, market, symbol, provider_symbol, name, currency, meta_json, created_at | Döviz kurları da varlıktır (`FX:USDTRY`). Örnek portföyün varlıkları `demo:` ile başlar. `CUSTOM:` varlıklarda (mevduat, bono, tahvil) `meta_json` fiyatın türetildiği koşulları tutar (aşağıya bkz.) |
| `txn` ✅ | id, portfolio_id, asset_id, type, ts, quantity, price, fee, fx_rate, amount, tax, split_ratio, withdraw_proceeds, note, created_at, updated_at | Yalnızca elle girilen kayıtlar. İndeks: (portfolio_id, ts), (asset_id, ts). Portföy silinince kayıtları da silinir |
| `price_daily` ✅ | asset_id, date, close, open, high, low | Günlük kapanış (varlıklar, kurlar, ölçütler). Açılış, en yüksek ve en düşük kaynak verdiyse dolu, yoksa boş (şema 3; aşağıya bkz.) |
| `portfolio_snapshot` ✅ | portfolio_id, date, value, cash, net_invested, flow | Günlük değer önbelleği. TWR'nin iç birim değerleri buradan anında hesaplanır, ayrıca saklanmaz |
| `quote` ✅ | asset_id, price, prev_close, time, source, delay_minutes, end_of_day, fetched_at | Son canlı fiyat ve nereden/ne zaman geldiği (şema 2) |
| `price_sync` ✅ | asset_id, first_date, last_date, source, synced_at, error | Hangi tarih aralığının indirildiği; sadece eksik kısım istenir (şema 2) |
| `watchlist` ✅ | asset_id, sort_order, group_id, added_at, added_price | İzleme listesi (şema 2, varsayılan 10 enstrüman). Şema 7: grubu, listeye eklendiği an (epoch ms) ve o anki fiyatı (grafikteki izleme işareti; sürüklenince güncellenir). Başlangıç listesinde boştur |
| `watch_group` ✅ | id, name, sort_order, collapsed | İzleme listesinin başlıkları (şema 7). Grup silinince sembolleri grupsuz kalır |
| `compare_asset` ✅ | asset_id, sort_order | Analiz › Karşılaştır'a eklenen enstrümanlar (şema 7). Ölçüt gibi ilk kayıt gününden indirilir, dövizlisi günlük kurla TL'ye çevrilir |
| ~~`price_intraday`~~ | | Gerek kalmadı: 1G/1H çubukları bellekte kısa süre tutulur (§6.8) |
| `corporate_action` ✅ | asset_id, date, type, value, source | Kaynağın bildirdiği bölünmeler (şema 2) |
| `news` ✅ | id, source, title, link, published_at, label, disclosure, routine, also_in, read, fetched_at | Portföy haberleri: yalnızca başlık, kaynak, saat, bağlantı; 30 gün tutulur (şema 6, §6.10) |
| `news_asset` ✅ | news_id, asset_id, strength | Haberin hangi varlıkla, nasıl eşleştiği (`source`/`title`/`summary`) (şema 6) |
| `inflation_monthly` | yyyymm, index | TÜFE (Faz 9) |
| `alert` ✅ | id, kind (`price`/`move`/`portfolio`), asset_id, portfolio_id, direction (`up`/`down`/`both`), value, repeat, enabled, created_at, fired_at, fired_day | Alarmlar (şema 9). `value`: fiyat seviyesi ya da oran (0,03 = %3). `fired_day`: son çaldığı Türkiye günü (günde bir kez) |
| `notify_state` ✅ | key, value | Bildirim durumu (şema 9): günün özetinin gönderildiği gün, KAP taramasının son zamanı ve hangi andan sonraki KAP bildirimlerinin bildirileceği |
| `wealth_item` ✅ | id, kind (`property`/`vehicle`/`receivable`/`debt`/`other`), name, value (metin ondalık), currency, note, sort_order, updated_at, created_at | Toplam servet için portföy dışı varlık ve borçlar (şema 10, docs/01 §6.25). Hiçbir getiri hesabına girmez; `service/wealth.ts` portföylerin bugünkü değeriyle toplar |

- **Şema değişiklikleri:** Numaralı migration'larla yapılır. Veritabanı son uygulananı `PRAGMA user_version` ile bilir; açılışta eksik olanlar sırayla, her biri kendi işleminde (transaction) uygulanır. Yarıda kalan bir migration tamamen geri alınır. Uygulamanın daha yeni bir sürümüyle yazılmış veritabanı açılmaz (veri bozulmasın diye).
- **Günün aralığı (şema 3):**
  - Kaynak geçmişi (`upsertDays`) günü bütünüyle yazar: kapanış ile birlikte açılış, en yüksek
    ve en düşük ya da (kaynak vermiyorsa) boş.
  - Canlı fiyat (`upsertCloses`) yalnızca kapanışı değiştirir: açılış kalır, en yüksek ve en
    düşük yeni fiyatı kapsayacak kadar genişler. Aralığı bilinmeyen gün için bir şey uydurulmaz.
  - Kaynakların verdiği: Yahoo ve Binance üçünü de; İş Yatırım hisselerde en yüksek ve en düşüğü
    (açılış yok); CoinGecko, TCMB ve TEFAS yalnızca kapanış. Yahoo'nun bölünmeye göre düzeltilmiş
    değerleri kapanış gibi geri çevrilir.
- **Aralığı yeniden indirme (şema 4, 21 Aralık 2026):** Şema 3'ten önce indirilen günlerin
  en yüksek ve en düşüğü yoktu ve her eşitleme yalnızca son günleri yenilediği için hiç
  dolmuyordu (mumlarda fitil çıkmıyordu). Migration, en yüksek değeri boş 3'ten fazla günü olan
  varlıkların `price_sync` aralığını siler; sonraki eşitleme geçmişi bir kez baştan okur.
- **Temsili aralık:** Örnek portföyün kendi varlıkları ve web önizlemesi için günün açılışı
  önceki kapanış, aralığı gövdenin %0,2–1,6 ötesidir (`illustrativeDays`, tohumlu). Gerçek
  varlıklarda kullanılmaz.
  - Birbiriyle çelişen değerler (kapanışın altında bir en yüksek gibi) saklanmaz (`dayRange`).
  - Ölçeklenen enstrümanda (ons → gram) aralık da ölçeklenir; çarpımla bulunan enstrümanda
    (EUR/USDT × USD/TRY) gerçek aralık bilinmediği için yazılmaz.
- **Mevduat, bono, tahvil (23 Aralık 2026, `domain/customAssets.ts`):** Fiyat kaynağı yoktur;
  koşullar `asset.meta_json`'da durur (`CustomTerms`):
  - `deposit`: başlangıç, vade sonu, yıllık brüt faiz, stopaj. Birim = 1 TL (adet = anapara,
    alış fiyatı 1). Birim fiyat = 1 + faiz × gün / 36500 × (1 − stopaj), vadede sabitlenir.
  - `bill`: başlangıç, vade, 100 nominal için alış fiyatı, stopaj. Birim = 1 nominal. Değer
    P × (100/P)^(geçen/vade gün) ile vadede 100'e yürür; stopaj o ana kadarki kazançtan düşülür.
  - `bond`: kullanıcının girdiği değerler `[gün, birim fiyat]` (isteğe bağlı vade). Döviz
    cinsinden olabilir (eurobond); TL'ye günlük kurla çevrilir.
  - `syncCustomPrices` her portföy okumasında (`loadPortfolioData`, ağ gerekmez) koşulların
    verdiği kapanışları `price_daily`'ye yazar: yalnızca farklı olanları; koşulların artık
    vermediği günleri siler; değer önbelleğini ilk değişen günden eskitir (`markDirty`).
  - Fiyatlar koşullardan türediği için yedek dosyası koşulları (`assets[].terms`) taşır, fiyatı
    taşımaz; geri yüklenince fiyatlar yeniden oluşur. Bozuk koşullu dosya reddedilir.
  - `upsertAssets` artık `INSERT OR REPLACE` değil `ON CONFLICT DO UPDATE`: koşulsuz yazılan
    bir kayıt (ör. satış) saklı koşulları silmez.
  - Haber taraması ve fiyat kaynakları bu varlıkları atlar.
- **Ayarlar:** Görünüm ayarları ve aktif portföy `kv-store`'da (küçük anahtar-değer deposu) kalır.
- **Kayıt kontrolleri:** Her ekleme, düzenleme ve silme yazılmadan önce tüm geçmiş yeniden oynatılarak denetlenir: alan kuralları, fazla satış (geçmişe dönük dahil) ve nakdin eksiye düşmesi. Sorun varsa hiçbir şey yazılmaz ve Türkçe açıklama gösterilir.
- **Değer önbelleği:** Bir değişiklik, önbelleği değişen ilk günden itibaren "eski" olarak işaretler. Bir sonraki okumada yalnızca o günden bugüne hesaplanır.
- **Örnek portföy:** Kendi kurgusal fiyatlarıyla (`demo:` varlıkları) veritabanına yazılır, gerçek piyasa verisiyle karışmaz. Geçmişi oluşturulduğu gün biter; Ayarlar › Veri'den bugüne taşınabilir veya kaldırılabilir.
- **Yedek dosyası:** `{ format, schemaVersion, exportedAt, portfolios, assets, transactions, settings, watchGroups, watchlist, alerts, compare }` biçiminde tek JSON dosyası.
  - 23 Aralık 2026'dan beri izleme listesi (grupları ve işaretleriyle), alarmlar ve Karşılaştır'a
    eklenen enstrümanlar da yedektedir; bunların varlık bilgisi de dosyaya girer. Eski bir dosyada
    bu alanlar yoktur; geri yüklenince telefondakiler olduğu gibi kalır.
  - Fiyat geçmişi yedeğe girmez, yeniden indirilir. Örnek portföyün fiyatları, bitiş gününden birebir aynı üretilir.
  - Geri yüklemeden önce dosya baştan sona denetlenir (biçim, sürüm, alanlar, kayıt tutarlılığı). Sorun varsa hiçbir şey değişmez.
  - Geri yükleme tek işlemde yapılır: ya tamamı ya hiçbiri.
- **Neden Drizzle değil:** Plan `drizzle-orm` kullanmaktı. Sorgular küçük ve elle yazılmış SQL ile yazıldı. Böylece aynı kod testlerde Node'un yerleşik SQLite'ı ile **gerçek SQLite üzerinde** çalışıyor; derleme sırasında SQL paketleme ve ek bağımlılık gerekmiyor.
- **Web önizleme:** `expo-sqlite` web'de WebAssembly ile çalışır. Metro'ya `wasm` uzantısı eklendi. Sunucunun `Cross-Origin-Opener-Policy: same-origin` ve `Cross-Origin-Embedder-Policy: require-corp` başlıklarını göndermesi gerekir.

## 6. Piyasa Veri Kaynakları

> **Durum (Faz 4 ✅, 9 Kasım 2026):** Tüm kaynaklar gerçek isteklerle denendi. Testlerdeki
> örnek yanıtların hepsi bu kaynaklardan kaydedildi (`src/data/market/__tests__/fixtures`).

### 6.1 Sağlayıcı Arayüzü

```ts
interface MarketSource {
  id: 'yahoo' | 'binance' | 'coingecko' | 'isyatirim' | 'tcmb' | 'mock';
  quotes(refs: string[], http: Http): Promise<Map<string, SourceQuote>>;
  history(ref: string, from: string, to: string, http: Http): Promise<SourceHistory>;
  bars?(ref: string, span: 'day' | 'week', from: number, http: Http): Promise<Bar[]>; // §6.8
}
// SourceQuote: fiyat, önceki kapanış, zaman, gecikme (dk), gün sonu mu
// SourceHistory: günlük kapanışlar (İstanbul günleri; varsa açılış/en yüksek/en düşük), bölünmeler, temettüler
```

- **Enstrüman tanımı** (`instruments.ts`): her varlık için kaynaklar tercih sırasıyla listelenir. Bir kaynak değeri ölçeklenebilir (ons → gram) veya başka bir enstrümanın fiyatıyla çarpılabilir (EUR/USDT × USD/TRY).
- **Yönlendirici** (`router.ts`):
  - İstekleri kaynağa göre toplu yapar.
  - Hata veren veya sembolü bilmeyen kaynakta sıradakine geçer.
  - Hata veren kaynağı **dinlendirir**: 30 sn, her hatada iki katı, en çok 15 dk.
  - Bütün istekler bağlantı hatasıyla düşerse durumu "çevrimdışı" olarak bildirir.
- **Aynı tür kapanış:** Yahoo'nun bölünmeye göre düzeltilmiş kapanışları, işlem gören fiyatlara geri çevrilir (NVDA 10:1 bölünmesiyle doğrulandı). İş Yatırım'ın düzeltilmemiş kapanışı kullanılır. Böylece her kaynak aynı tür fiyat yazar; kullanıcının kendi bölünme kayıtları defteri doğru tutar.

### 6.2 Kaynak Tablosu

| Veri | Birincil | Yedekler | Canlılık | Doğrulama |
|---|---|---|---|---|
| **BIST hisseleri** | Yahoo (`THYAO.IS`) | İş Yatırım günlük kapanış | 15 dk gecikmeli / gün sonu | ✅ İkisi de |
| **BIST 100** | Yahoo (`XU100.IS`) | İş Yatırım (her hisse satırındaki endeks değeri) | 15 dk / gün sonu | ✅ |
| **BIST 30** | Yahoo (`XU030.IS`) | — | 15 dk | ✅ |
| **ABD hisse, ETF, endeks** | Yahoo (`AAPL`, `^GSPC`, `^NDX`, `^RUT`) | — | Anlık | ✅ |
| **Kripto** | Binance (`BTCUSDT`, İstanbul gününe göre `timeZone=3`) | CoinGecko | Anlık, 7/24 | ✅ İkisi de |
| **Binance'te olmayan coin** | En çok işlem gördüğü borsa: KuCoin, Gate veya MEXC (§6.9) | Öteki borsalar → CoinGecko | Anlık, 7/24 | ✅ Hepsi |
| **Dolar/TL** | Yahoo (`USDTRY=X`) | Binance `USDTTRY` → İş Yatırım → TCMB | Anlık / gün sonu | ✅ Hepsi |
| **Euro/TL** | Yahoo (`EURTRY=X`) | Binance `EURUSDT` × Dolar/TL → TCMB | Anlık | ✅ |
| **Gram altın** | Binance `PAXGTRY` ÷ 31,1035 | Yahoo `GC=F` × Dolar/TL ÷ 31,1035 | Anlık, 7/24 | ✅ |
| **Darphane altınları** (çeyrek, yarım, tam, gremse, Ata) | Gram altın × ağırlık × 22/24 (`GOLD_COINS`) | Aynı yedek | Anlık, 7/24 | ✅ |
| **Gram gümüş** | Yahoo `SI=F` × Dolar/TL ÷ 31,1035 | — | Anlık | ✅ (biçim) |
| **TÜFE, mevduat** | Gömülü aylık tablo *(Faz 9)* | — | Aylık | — |
| **Sembol arama** | Telefondaki katalog: 629 BIST şirketi (İş Yatırım listesi), 248 kripto (CoinGecko + Binance), 88 popüler ABD hisse/fonu | Katalogda olmayan sembol de eklenebilir; kripto için Binance ve CoinGecko'da çevrimiçi arama (§6.4) | — | ✅ |
| **Bölünmeler** | Yahoo olayları | İş Yatırım düzeltilmiş/düzeltilmemiş fiyat oranı (öneri) | — | ✅ |

**Denemede çıkan önemli bulgular:**

- `api.binance.com` bazı bölgelerde **451** (yasal engel) döndürüyor. Bu yüzden birincil adres, Binance'in yalnız piyasa verisi sunan ve her yerden çalışan `data-api.binance.vision` adresi; diğeri yedek.
- **Stooq** artık tarayıcı doğrulaması (JavaScript bulmacası) istiyor. Bu tür bir korumayı aşmak doğru olmadığı için kaynak listesinden çıkarıldı.
- **İş Yatırım** bir istekte en fazla yaklaşık bir yıllık veriyi eksiksiz veriyor. Uzun geçmiş takvim yılı yılı istenir.
- **Yahoo**, uygulamanın normal istemcisine yanıt veriyor; komut satırı araçlarına zaman zaman "çok fazla istek" (429) diyor. Uygulama hiçbir kimlik taklidi yapmaz. Yahoo yanıt vermezse yedekler devreye girer.
- **Anahtar gerekmez:** Hiçbir kaynak kullanıcı anahtarı istemez. İstekler doğrudan telefondan gider; araya sunucu girmez.

### 6.3 Riskler ve Önlemler

| Risk | Önlem |
|---|---|
| Yahoo resmi bir API sunmuyor. Uç nokta değişebilir veya sınırlanabilir | Yedek kaynaklar (BIST için İş Yatırım, kripto ve kurlar için Binance, TCMB), kaynak dinlendirme, yerel fiyat deposu. İstekler her kullanıcının kendi telefonundan gider, hacim düşük kalır |
| ABD hisseleri ve BIST 30 için doğrulanmış ikinci kaynak yok | Fiyat gelmezse son kaydedilen fiyat gösterilir ve "çevrimdışı/son güncelleme" belirtilir. Anahtarlı yedekler (Finnhub, Twelve Data) ileride eklenebilir |
| Ücretsiz BIST verisi 15 dk gecikmeli | Gecikme her satırda yazılır ("15 dk gecikme"). Gerçek zamanlı veri için lisanslı bir dağıtıcı ileride adaptör olarak eklenebilir |
| Uygulama mağazada ticari olarak dağıtılırsa veri lisansı gerekir | Kişisel kullanım için sorun yok. Ticari yayında lisanslı sağlayıcıya geçilir *(P2)* |
| Bedelli ve bedelsiz düzeltmelerinin kaynakta farklı işlenmesi | Tüm kaynaklar düzeltilmemiş fiyat yazar. Bölünmeler ayrı saklanır ve kayıt dışı bölünme önerisinde kullanılır (Hesaplama Motoru §13) |
| Web önizlemede tarayıcı CORS engeli | Web önizlemesi kurgusal fiyatlarla çalışır ve bunu ekranda açıkça yazar. Telefonda CORS engeli yoktur |
| Seans takvimi hatası (tatil listesi) | Takvim yalnızca yenileme sıklığını ve "Açık/Kapalı" yazısını etkiler; fiyatın kendisini değil. 2026–2027 BIST ve NYSE tatilleri gömülü, yıllık güncellenir |

**Canlı deneme:** `npm run test:live`, internete erişimi olan bir bilgisayardan tüm kaynakları
gerçek isteklerle dener (CI'da çalışmaz; kaynakların sınırlarına takılmamak için).

### 6.4 Katalogda Olmayan Coinler

Telefondaki kripto kataloğu 248 coin içerir. Listede olmayan bir sembol yazılınca (yazmayı
bıraktıktan 0,6 sn sonra) iki kaynağa sorulur:

| Kaynak | İstek | Sonuç |
|---|---|---|
| Binance | `GET /api/v3/ticker/price?symbol=<SEMBOL>USDT` | Parite varsa coin katalogdakiler gibi fiyatlanır: canlı akış, sorgu, geçmiş |
| CoinGecko | `GET /api/v3/search?query=…`, ardından tek istekte `simple/price` | Sembolü veya adı eşleşen en fazla 8 coin; önce sembolü tam tutanlar (piyasa değeri sırasına göre). Katalogdakiler tekrar gösterilmez |

- **Aynı sembol, farklı coin:** Örneğin "BOB" sembolünü 8 ayrı coin kullanıyor (9 Kasım 2026). Liste ad, CoinGecko sırası ve fiyatla gösterilir; doğru olanı kişi seçer.
- **Seçimin saklanması:** CoinGecko'dan seçilen coin varlık kaydında `provider_symbol = "coingecko:<id>"` olarak tutulur. Böylece yedeğe girer, uygulama açılınca okunur. Bu varlık Binance'ten fiyatlanmaz: onu işleyen KuCoin, Gate veya MEXC varsa önce onlardan (§6.9), yoksa CoinGecko'dan fiyatlanır (15 sn'de bir sorgu, en fazla 1 yıllık geçmiş).
- **Çakışma:** Bir sembol kayıtlı bir coine aitse, aynı sembollü başka bir coin seçilemez. İstisna: kayıtlı varlığın hiç fiyat kaynağı yoksa (Binance'te paritesi olmayan eski bir kayıt) yeni seçimle eşleştirilebilir.
- **Kaynak değişince:** Eski kaynaktan gelen fiyatlar, canlı fiyat ve indirme durumu silinir; geçmiş yeni kaynaktan baştan indirilir, portföyün değer önbelleği ilk kayıt gününden yenilenir.
- **Hiçbir kaynakta yoksa:** "Fiyatsız ekle" ile eklenebilir. Fiyat elle girilir, varlık son işlem fiyatıyla değerlenir. Satırda "fiyat yok" etiketi, detayda uyarı ve "Coini eşleştir" düğmesi görünür.
- **İnternet yoksa:** Arama yapılamadığı söylenir. Sembol yine eklenebilir, fiyatı internet gelince Binance'te aranır.
- **İstek sınırı:** CoinGecko'nun ücretsiz sürümü dakikada yaklaşık 5–15 istek kabul ediyor. Sınır aşılırsa kaynak kısa süre dinlendirilir, fiyat bir sonraki turda gelir.

### 6.5 TÜFE ve Mevduat (Faz 9)

- **TÜFE:** Kaynak `www.tcmb.gov.tr` "Tüketici Fiyatları" sayfası. Sayfadaki tabloda TÜİK'in aylık ve yıllık
  değişimleri Ocak 2005'ten beri yer alır. Aylık değişimler zincirlenerek bir endeks kurulur (Ocak 2005 başı = 100).
  Her ayın değişimi o ayın günlerine geometrik olarak yayılır. Henüz yayımlanmamış ayın günleri son seviyede
  sabit tutulur. Bu enstrümanın (`MACRO:CPI`) son 62 günü her yenilemede yeniden indirilir: ay başındaki yeni
  yayın, sabit tutulan günlerin yerine geçer. Tablo yoksa veya bir ay eksikse veri kabul edilmez.
- **Mevduat:** Fiyat kaynağı yok. Kişinin Analiz › Karşılaştır'da girdiği yıllık net faizle (varsayılan %40)
  günlük bileşik seri olarak, portföy yüklenirken hesaplanır. Faiz değişince yeniden hesaplanır.

### 6.6 Bilim Verisi (11 Kasım 2026; 23 Aralık 2026'da sadeleşti)

- **Fama–French faktörleri kaldırıldı:** `providers/french.ts`, `service/factors.ts` ve faktör
  ekranı silindi; `mba.tuck.dartmouth.edu` artık çağrılmıyor. Şema 8 göçü `price_daily` ve
  `price_sync` tablolarındaki `FACTOR:%` satırlarını siler.
- **Varlık geçmişi:** Risk ve davranış ölçüleri için fiyatlar ilk kayıttan geriye de indirilir:
  her varlıkta bugünden 400 gün (`RISK_LOOKBACK_DAYS`, `marketNeeds`; ABD hisselerindeki 1100
  günlük faktör penceresi kalktı). Ekranlar bu fiyatları
  `useAssetHistory` ile bir kez yükler (portföy görünümü başına önbellek).
- **Plan ve hedefler:** Ayarlar deposunda portföy başına (`plans`, `goals`); yedek dosyasına
  hesaplama ayarlarıyla birlikte girer.

### 6.7 TEFAS: Yatırım ve Emeklilik Fonları (20 Aralık 2026)

- **Uç noktalar** (`providers/tefas.ts`, POST, JSON gövde, düz istek):
  - `www.tefas.gov.tr/api/funds/fonGetiriBazliBilgiGetir`: `fonTipi` YAT/EMK ile bütün fonlar,
    kategori, risk değeri ve dönem getirileri.
  - `…/fonFiyatBilgiGetir`: `{ fonKodu, dil, periyod }`; günlük fiyatlar ve kategori sırası.
    `periyod` yalnızca 1, 3, 6, 12, 36, 60 ay olabilir (başkası “Sistem Hatası!!”); istenen
    güne yeten en kısa dönem seçilir. 5 yıldan eski fiyat yoktur.
- **Fon kataloğu** (`market/funds.ts`): iki liste günde bir indirilir, telefonda saklanır
  (`fund-catalog-v1`); çevrimdışıyken eski kopya, o da yoksa hata. Arama: kod, kod başı, ad
  sözcükleri (Türkçe harf duyarsız).
- **Enstrüman:** `FUND:<KOD>`, TL, kaynak `tefas`. Ayrı bir “TEFAS” seansı: fiyat günde bir
  belirlendiği için saatte bir yoklanır.
- **HTTP istemcisi** artık `json` gövdeli POST da yapar.
- **Web önizleme:** CORS yüzünden kurgusal fonlar ve fiyatlar.

### 6.8 Gün İçi Çubuklar (20 Aralık 2026)

1G ve 1H grafikleri için açılış/en yüksek/en düşük/kapanış çubukları. Hesap: [02 §18.8](02-HESAPLAMA-MOTORU.md#188-gün-içi-1g-ve-1h).

| Kaynak | 1G (5 dk) | 1H (1 sa) |
|---|---|---|
| **Yahoo** | `v8/finance/chart/<sembol>?range=2d&interval=5m&includePrePost=false` | `range=7d&interval=60m` |
| **Binance** | `api/v3/klines?symbol=<P>&interval=5m&startTime=<t0>&limit=…` | `interval=1h` |
| **TEFAS** | — (günde bir fiyat; günlük kapanışlar kullanılır) | — |
| **KuCoin, Gate, MEXC** (Binance'te olmayan coinler, §6.9) | 5 dk gerçek mum | 1 sa gerçek mum |
| **CoinGecko** (borsası da bulunamayan coinler) | `coins/<id>/market_chart?vs_currency=usd&days=1` (5 dk fiyat) | `days=31` (saatlik fiyat); 4 saatlik gerçek mumlar `coins/<id>/ohlc?vs_currency=usd&days=30` |

- **Yönlendirici** (`MarketRouter.bars`): kaynakları sırayla dener. Yanıt veren bir kaynağın
  boş cevabı geçerlidir (seans dışı). Ölçek ve çarpan aynı uygulanır: EUR/USDT × USD/TRY gibi
  çarpılan bir enstrümanda her çubuk, o andaki ya da hemen önceki çarpan çubuğuyla çarpılır.
- **Ayrıştırma:** Yahoo'nun boş (null) kapanışlı çubukları ve `t0`'dan önceki çubuklar atılır.
- **CoinGecko (21 Aralık 2026):** Fiyattan yapılan çubuk bir fiyattan sonrakine uzanır; aralığı
  bilinmediği için fitili yoktur (`parsePriceBars`). `/ohlc` satırının zamanı mumun **kapanış**
  anıdır; mum açılış anıyla tutulur (`t − 4 sa`). Ücretsiz sürüm 4 saatlik mumu en çok 30 gün
  verir. Yönlendirici bu mumları `four` olarak saatlik çubukların yanına koyar ve henüz
  bitmemiş son 4 saati saatlik çubuklardan ekler (`withTail`); 4 sa mumu bunlarla çizilir.
  Günlük geçmişte son 90 günün aralığı saatlik fiyatlardan gelir (`dayRangesFromHourly`: açılış
  günden önceki son fiyat, en yüksek ve en düşük gün içindeki saatlik fiyatlardan; en az 18 saati
  olan günler). İkinci istek başarısız olursa yalnızca kapanışlar yazılır. Şema 5 bu coinlerin
  geçmişini bir kez yeniden indirir.
- **Önbellek** (`BarCache`, bellek içi): 1G 60 sn, 1H 5 dk. Çubuklar yalnızca 1G ya da 1H
  seçiliyken istenir; açılıştaki 1A grafiği günlük kapanışlarla çizilir.
- **Kurgusal çubuklar** (`market/synthetic.ts`): yalnızca örnek portföy ve web önizleme için,
  seans saatlerine (`session.ts`) uyar.
- **Dolar bazında** (02 §20): `loadIntraday(…, { dollars })` Dolar/TL çubuklarını da ister
  (portföyde dolar varlığı olmasa bile) ve noktaları o anın kuruyla çevirir
  (`pointsInDollars`). Kur çubuğu yoksa hata verir; grafik günlük dolar görünümünde kalır.
- **Tutarın para birimi:** `ui/AmountCurrency` bağlamı. Ana ekranın portföy tutarları
  (`Money`, para türündeki `ChangeBadge`) para birimi verilmediğinde bağlamdan alır;
  kayıt satırları ve ayrıntıları açıkça TL bağlamında çizilir.
- **Kayıtlı örnekler:** `binance-klines-5m-BTCUSDT.json`, `binance-klines-1h-BTCUSDT.json` gerçek
  yanıtlardır. Yahoo komut satırına 429 döndüğü için `yahoo-chart-THYAO-5m.json` Yahoo'nun
  biçiminde elle kuruldu.

### 6.9 Binance'te Olmayan Coinler İçin Borsalar: KuCoin, Gate, MEXC (21 Aralık 2026)

Binance'te paritesi olmayan bir coin (CoinGecko ile eşleştirilmiş ya da katalogda Binance
paritesi boş olan) önceden yalnız CoinGecko'dan fiyatlanıyordu. CoinGecko böyle bir coin için
gün içinde yalnız fiyat noktası verir; saatlik mumların fitili olmaz. Artık o coini işleyen
büyük borsalar bulunur ve fiyat, mum ve geçmiş önce onlardan alınır. Bu borsalar da anahtar
istemez.

**Borsanın bulunması** (`venues.ts`, `service/cryptoVenues.ts`):

- CoinGecko'ya `coins/<id>/tickers?exchange_ids=kucoin,gate,mxc` sorulur (MEXC'in CoinGecko
  adı `mxc`). Yanıttaki USDT pariteleri süzülür:
  - CoinGecko'nun "eski" (`is_stale`) ya da "aykırı" (`is_anomaly`) dediği parite alınmaz.
  - Son işlemi 12 saatten eski olan parite alınmaz.
  - Günlük hacmi 100 doların altında olan parite alınmaz.
- Kalan pariteler günlük dolar hacmine göre sıralanır: en çok işlem gören borsa fiyatı verir,
  diğerleri ve en sonda CoinGecko yedek olarak arkasında durur.
- Sonuç telefonda saklanır ve haftada bir yenilenir. Başarısız sorgu 6 saat sonra yeniden
  denenir; bu arada bilinen borsalar geçerli kalır.
- Bir coinin ilk borsası değişince (ilk bulunuşta da) o coinin indirme aralığı silinir. Geçmiş,
  borsanın gerçek açılış/en yüksek/en düşük değerleriyle baştan indirilir.
- Varlık kaydındaki `provider_symbol` değişmez (`coingecko:<id>` ya da CoinGecko kimliği).
  Borsalar her telefonda yeniden bulunur, yedeğe girmez.
- Web önizlemesinde sorgu yapılmaz.

**Örnek (LOFI, 21 Aralık 2026):** KuCoin 28,3 bin $, Gate 3,9 bin $, MEXC 3,1 bin $ günlük
hacim. MEXC'in saatlik mumları o gün hacimsiz ve donmuş bir fiyat gösteriyordu. Bu yüzden
sıralama hacme göre yapılır ve donmuş aralık "yanıt yok" sayılır (aşağıda).

| Borsa | Parite | Mumlar | Sorgu (24 saat) | Bilinmeyen parite |
|---|---|---|---|---|
| **KuCoin** | `LOFI-USDT` | `api/v1/market/candles?type=5min\|1hour\|1day&symbol=…&startAt=<sn>&endAt=<sn>`; en yeni önce, `[t, açılış, kapanış, yüksek, düşük, hacim, tutar]`, istekte en çok 1 500 | `api/v1/market/stats` (`last`, `changeRate`) | HTTP 200 ve `code: "400100"` |
| **Gate** | `LOFI_USDT` | `api/v4/spot/candlesticks?currency_pair=…&interval=5m\|1h\|1d&from=<sn>&to=<sn>`; eskiden yeniye, `[t, tutar, kapanış, yüksek, düşük, açılış, hacim, bitti]`, en çok 1 000 | `api/v4/spot/tickers` (`last`, `change_percentage`) | HTTP 400 |
| **MEXC** | `LOFIUSDT` | `api/v3/klines?symbol=…&interval=5m\|60m\|1d&startTime=<ms>&endTime=<ms>`; Binance biçimi, `limit=1000` yazılsa da en çok **500** | `api/v3/ticker/24hr` (`lastPrice`, `priceChange`) | HTTP 400 |

- **Aralığın sonu:** KuCoin ve MEXC verilen bitiş anından önce durur, Gate o anı da verir.
  Uygulama her isteği bir sonraki mumun hemen öncesine kadar uzatır ve fazlasını atar. Böylece
  son mum (oluşmakta olan saat) ve sayfa sınırındaki günler kaybolmaz.
- **Sayfalama:** Uzun bir aralık borsanın sınırına göre parçalara bölünür, en çok 8 istek.
- **Günler:** Borsaların günlük mumu UTC gece yarısında (İstanbul 03:00) kesilir. Son 40 gün
  saatlik mumlardan İstanbul günlerine toplanır: ilk açılış, en yüksek, en düşük, son kapanış.
  Böylece yenilemenin yeniden yazdığı yakın günler Binance coinleriyle aynı kesimdedir. Daha
  eski günler borsanın kendi günlük mumudur, kendi tarihine yazılır.
- **Gün içi:** 1G için 5 dakikalık, 1H ve 4 saatlik görünüm için saatlik gerçek mumlar
  kullanılır. Saatlik mumların fitili gerçektir; 4 saatlik mumlar bunlardan doğru toplanır.
  CoinGecko'nun `/ohlc` yolu gerekmez.
- **Önceki kapanış:** Borsalar İstanbul günü açılışı vermez. Önceki kapanış 24 saat önceki
  fiyattır (CoinGecko'daki gibi).
- **Donmuş parite:** İstenen aralıkta tek bir işlem yoksa (bütün mumların hacmi 0) borsa yalnız
  eski bir fiyatı tekrarlıyordur. Bu "yanıt yok" sayılır, sıradaki kaynağa geçilir.
- **Bilinmeyen parite** "bu borsada yok" demektir (`not_found`). Borsa dinlendirilmez, sıradaki
  kaynağa geçilir.
- **Eksik eski günler:** Borsa coini CoinGecko'dan sonra listelemişse, borsanın ilk mumundan
  önceki günler sıradaki kaynaktan (CoinGecko) tamamlanır.
- **Tüm geçmiş (`history(…, { whole: true })`, `syncWholeHistory`, 22 Aralık 2026):** Grafik
  açılınca varlık `1971-01-01`'den istenir. Her kaynak kendi en eski gününden sorulur
  (`MarketSource.earliest`: CoinGecko son 365 gün, TEFAS 5 yıl, İş Yatırım 20 yıl — yılda bir
  istek; Yahoo ve Binance sınırsız, ilk günlerinden cevap verir). İlk kaynağın ilk günü istenenden
  sonraysa arkasındaki kaynaklar ve enstrümanın `olderSources`'ı (coinlerde Yahoo `SEMBOL-USD`)
  tek tek denenir; o güne kadar ulaşamayacak kaynak sorulmaz. Birleşme kontrolü (`joins`): eski
  kaynağın aynı gün ya da en çok 7 gün önceki kapanışı ilk kaynağın ilk kapanışından en fazla %8
  farklı olmalı; değilse (aynı sembolün arkasında başka coin) eski kısım atılır. Geçenlerden en
  eskiye ulaşan seçilir. Senkron durumu `firstDate = 1971-01-01` olur, böylece bir daha istenmez;
  eklenen eski günler portföy değerlerini etkilemediği için değer önbelleği bozulmaz.
- **Canlı deneme (21 Aralık 2026):**
  - LOFI üç borsada bulundu, fiyat KuCoin'den geldi.
  - 168 saatlik mumun 112'sinde fitil var.
  - 120 günün hepsi açılış/yüksek/düşük değerleriyle geldi; üç borsada da eksik gün yok.

### 6.10 Haber Kaynakları (21 Aralık 2026)

Portföy haberleri telefonda toplanır (`src/data/news`, `src/data/service/news.ts`,
`src/state/news.ts`). Arayüz için bkz. [01 §6.18](01-PROJE-DOKUMANI.md#618-portföy-haberleri-21-aralık-2026).

| Kaynak | Adres | Biçim | Eşleşme |
|---|---|---|---|
| KAP (şirketler) | `POST www.kap.org.tr/tr/api/disclosure/members/byCriteria` | JSON; `stockCodes`, `publishDate` İstanbul saati | Hisse kodu (kesin) |
| KAP (fonlar) | `POST www.kap.org.tr/tr/api/disclosure/funds/byCriteria` | JSON; `fundCode` | Fon kodu (kesin) |
| Bloomberg HT | `www.bloomberght.com/rss` | RSS, GMT | Ad, kısa ad, BIST sembolü, kur ve altın sözcükleri |
| AA Ekonomi | `www.aa.com.tr/tr/rss/default?cat=ekonomi` | RSS, +0300 | Aynı |
| Yahoo Finance | `query2.finance.yahoo.com/v1/finance/search?q=SYM&newsCount=10` | JSON; `relatedTickers` | ABD sembolü (kaynak bildirir); en fazla 12 sembol, sırayla |
| Cointelegraph Türkçe | `tr.cointelegraph.com/rss` (`cointelegraph-tr.com`'a yönlenir) | RSS | Coin adı ve sembolü, Türkçe sözcükler |
| CoinDesk | `www.coindesk.com/arc/outboundfeeds/rss/` | RSS | Coin adı ve sembolü, ABD şirket adı |
| Cointelegraph | `cointelegraph.com/rss` | RSS | Aynı |
| Decrypt | `decrypt.co/feed` | RSS | Aynı |

- **Dil (2 Ocak 2027):** Yalnız Türkçe kaynaklar okunur. İngilizce olanlar (Yahoo, CoinDesk,
  Cointelegraph, Decrypt) Ayarlar › Haberler › **İngilizce haberler** açılınca eklenir; kapatılınca
  saklanmış İngilizce başlıklar da gizlenir. Başlıklar çevrilmez.
- **Bildirim bağlantısı:** `https://www.kap.org.tr/tr/Bildirim/{disclosureIndex}`. Başlık,
  bildirimin özetidir; konu özetten farklıysa altında küçük yazıyla gösterilir.
- **Rutin bildirimler** konu başlığına göre ayrılır (haftalık rapor, likidite sağlayıcılık,
  varant, ihraç tavanı, repo, portföy dağılım raporu, fon fiyat…). Varsayılan olarak gizlidir.
  Aynı başlıkla 30 dakika içinde iki kez gelen bildirim tek gösterilir.
- **Ayrıştırıcı:** Kütüphanesiz RSS/Atom okuyucu: CDATA, HTML kaçışları, sayısal ve adlı
  karakterler; RFC 822 (saat dilimi kısaltmaları ve ofsetler) ve ISO 8601 tarihleri.
- **Eşleştirici (`match.ts`):**
  - Terim türleri: sembol (büyük-küçük harfe duyarlı, en az 3 harf, sık sözcük değil), ad
    (büyük harfle başlamalı) ve Türkçe sözcük (kur ve altın için; Türkçe ek alabilir).
  - Kaynağa göre: BIST sembolü Türkçe kaynakta, coin ve ABD sembolü kripto kaynağında sayılır.
    Tek sözcüklü coin adı yalnız kripto kaynağında sayılır (Bitcoin, Ethereum, Solana gibi
    bilinenler dışında).
  - Engelleyici: elde olmayan daha uzun bir ad aynı yeri kaplıyorsa eşleşme düşer (Bitcoin Cash,
    Ethereum Classic, Tether Gold).
  - "altında / altına / altından" yalnız cümle başında ya da "gram, ons…" ardından altın sayılır
    ("kontrol altında", "altını çizdi" sayılmaz); "dijital altın" da sayılmaz.
  - Güç: `source` (KAP, Yahoo), `title`, `summary`. Döviz ve altın yalnızca başlıkta sayılır.
- **Birleştirme:** Farklı sitelerdeki aynı haber, 36 saat içinde ve başlık sözcüklerinin %70'i
  ortaksa tek kayıt olur (`also_in`). Önceki taramalarda saklanan haberlerle de karşılaştırılır.
- **Tarama:** Kaynaklar `Promise.allSettled` ile birlikte okunur; biri düşerse diğerleri
  saklanır ve düşen kaynak listede belirtilir. Kripto siteleri yalnızca kripto ya da ABD hissesi
  varsa, KAP yalnızca BIST hissesi ya da fon varsa okunur. KAP en fazla 7 gün geriye okunur (bir
  günlük yanıt yaklaşık 240 kB). Tarama aralığı 3 saattir; 30 günden eski haberler silinir.
  Okundu işareti yeniden taramada korunur.
- **Denenip alınmayanlar:**
  - Yahoo'nun sembol başına RSS'i kapanmış (404).
  - Nasdaq RSS zaman aşımına uğruyor, SEC EDGAR bot isteklerini reddediyor (403).
  - SPK ve TCMB duyuruları portföye göre eşleşmiyor.
- **Canlı deneme (21 Aralık 2026):**
  - Test portföyü THYAO, ASELS, GARAN, BTC, ETH, NVDA ve gram altından oluşuyordu; 55 başlık bulundu.
  - Başlıkların dağılımı: KAP 8, Decrypt 23, Cointelegraph 11, CoinDesk 7, Bloomberg HT 6.
  - Yahoo bu sunucudan 429 döndü; telefonda ayrıca denenmeli.
- **Testler:** Kaydedilmiş gerçek yanıtlar `src/data/news/__tests__/fixtures` altında. Testler
  ayrıştırma, eşleştirme kuralları, birleştirme ve uçtan uca taramayı kapsıyor (28 test).

## 7. Canlı Güncelleme Mekanizması (Faz 4 ✅)

| Pazar | Seans içinde | Seans dışında |
|---|---|---|
| Kripto | Anlık akış (WebSocket, 3 sn'de bir yazılır); akış yokken 15 sn'de bir toplu sorgu | — (7/24) |
| ABD | 15 sn | 5 dk |
| BIST | 60 sn (veri zaten 15 dk gecikmeli) | Kapanıştan 20 dk sonra bir kez (son kapanış için), sonra sorgu yok |
| Döviz ve emtia | 30 sn | 5 dk (hafta sonu) |

- **Açılış:** Ekran önce telefonda kayıtlı son fiyatlarla çizilir. Ardından eksik geçmiş indirilir ve canlı fiyatlar alınır.
- **Arka plan:** Uygulama arka plana geçince sorgular durur, öne gelince vadesi gelenler hemen yenilenir.
- **Yalnızca gerekenler:** Sorgulananlar şunlar: kendi portföylerindeki varlıklar, onların para birimleri ve izleme listesi. Ölçütlerin yalnızca geçmişi indirilir. Örnek portföy hiçbir zaman piyasa verisine dokunmaz.
- **Tek fiyat kaynağı:** Canlı fiyat aynı zamanda o günün kapanışı olarak saklanır. Grafik, günlük değer önbelleği ve "bugün" aynı fiyatları okur. Fiyat değişince etkilenen portföylerin önbelleği o günden itibaren yeniden hesaplanır.
- **Geçmiş:** Sadece eksik kısım indirilir. Son birkaç gün 6 saatte bir tazelenir; hata olursa 10 dk sonra yeniden denenir.
- **Seans takvimi:**
  - BIST hafta içi 10:00–18:00 (arife günleri 12:30'a kadar). NYSE 09:30–16:00 New York saati; yaz saati geçişleri hesaplanır.
  - 2026–2027 tatilleri gömülü.
- **Hata durumunda:** Kaynak dinlendirilir, yedek kaynağa geçilir. İnternet yoksa "ÇEVRİMDIŞI" rozeti ve son güncelleme saati gösterilir.
- **Mobil veri ayarı:** Ayarlar › Veri ve bağlantı'da (Faz 10).

### 7.3 Kripto Canlı Akışı (Faz 5 ✅)

- **Bağlantı:** Tek WebSocket, birleşik akış: `wss://data-stream.binance.vision/stream?streams=btcusdt@miniTicker/…`
  (yalnız piyasa verisi sunan, her bölgede açık adres; yedek `stream.binance.com:9443`).
- **Kapsam:** Fiyatı doğrudan bir Binance paritesinden gelen kriptolar (portföydekiler ve izleme listesi).
  Gram altın gibi türetilmiş fiyatlar sorguyla güncellenir.
- **Kullanılan alan:** Yalnız son fiyat (`c`). Akışın açılış fiyatı kayan 24 saatlik olduğu için
  "bugün" karşılaştırması sorgudaki İstanbul gece yarısı fiyatıyla yapılır. Gece yarısı geçince,
  ilk sorguya kadar dünün son fiyatı başlangıç sayılır.
- **Yazma:** Gelen fiyatlar toplanır, 3 saniyede bir tek seferde kaydedilir (canlı fiyat + günün
  kapanışı + önbellek işareti); ana ekran en fazla 4 saniyede bir yeniden hesaplanır.
- **Sorguyla birlikte:** Akış açıkken bu kriptolar 5 dakikada bir sorgulanır (günün başlangıç
  fiyatı için). Akış kesilirse sorgu 15 saniyelik aralığa kendiliğinden döner.
- **Kopma:** 1 sn'den başlayıp iki katına çıkan, en fazla 1 dk bekleme ile yeniden bağlanma,
  adresler sırayla denenir. 30 sn mesaj gelmezse bağlantı ölü sayılıp yenilenir. Arka planda kapanır.
- **Durum:** Ayarlar › Veri kaynakları'nda "Kripto canlı akış: Bağlı (anlık) · N coin".

### 7.4 Alarm ve Bildirim Denetimi (23 Aralık 2026)

- **Kurallar** saf işlevlerdir (`src/domain/alerts.ts`, Hesaplama Motoru §21); denetim
  `checkNotifications` (`src/data/service/alerts.ts`): alarmları okur, gereken portföyleri
  değerler, çalanları bildirir, işaretler; özet ve KAP sırası ondan sonra gelir. Gönderme işi
  dışarıdan verilir; testler gerçek SQLite üzerinde gönderilen bildirimleri karşılaştırır.
- **Uygulama açıkken** (`src/state/alerts.ts`): her dakika ve uygulama öne her geldiğinde,
  ağdan bir şey indirmeden, eldeki son fiyatlarla denetlenir (canlı fiyatlar zaten §7'ye göre
  yenileniyor).
- **Uygulama kapalıyken** (`src/notify/notifier.ts`): `TaskManager.defineTask` modül yüklenirken
  tanımlanır; `index.js` bu dosyayı `expo-router/entry`'den önce yükler, böylece Android görevi
  arayüz açılmadan başlatınca tanım hazırdır. Görev: KAP taraması (açıksa, en çok 30 dk'da bir,
  07:00–23:00), alarm varlıklarının, portföydeki varlıkların ve kurların fiyatlarını bir kez
  yenileme (aynı kaynak kuralları, en çok 3 eşzamanlı istek), sonra denetim. Ayarlar `kv-store`
  zaman uyumlu olduğu için görevde de okunur. Görev yalnız açık bir alarm, KAP ya da özet varken
  kayıtlıdır (`registerTaskAsync`, en az 15 dk).
- **Aynı anda iki denetim olmaz:** denetimler tek bir söz zinciriyle sıraya girer.
- **Web önizlemesi:** bildirim gönderilmez; alarmlar bellekte tutulur, ekranlar denenebilir.

### 7.5 Temettü Verisi (23 Aralık 2026)

- **BIST:** İş Yatırım şirket kartındaki "Sermaye artırımları / temettü" tablosu
  (`CompanyInfoAjax.aspx/GetSermayeArttirimlari`, POST, anahtarsız;
  `src/data/market/providers/isyatirimDividends.ts`). Yalnız nakit temettü satırları okunur
  (`SHHE_NAKIT_TM_ORAN` > 0): oran 1 TL nominal üzerindendir, %778,49 → hisse başı 7,7849 TL brüt;
  `…_ORAN_NET` şirketin stopajından sonraki nettir. Tarih hak kullanım günüdür. Doğrulama:
  TUPRS 28.03.2025 için tablodaki 7,7849 TL, aynı günkü düzeltilmiş/düzeltilmemiş kapanış
  basamağından hesaplanan değerle aynı çıktı.
  - **Takvim:** yılın bütün şirketleri tek istekte (yaklaşık 370 KB), 12 saatte bir; Aralık'ta
    gelecek yıl, Ocak'ta geçen yıl da okunur (istekler arası 1 sn). Liste `notify_state`
    tablosunda (`dividend.calendar`) bütün olarak saklanır.
  - **Geçmiş:** kendi portföylerinde hiç tutulmuş her BIST hissesinin bütün temettüleri, ayda bir,
    bir çalışmada en çok 3 hisse, istekler arası 1 sn. Başarısız hisse ertesi gün yeniden denenir.
  - Hisse temettüleri `corporate_action` tablosuna `DIVIDEND` türüyle yazılır (değer
    `{"gross","net"}` JSON; şema değişmedi). Piyasa döngüsü saatte bir sorar, çalışma fiyatları
    bekletmez; web önizlemesi ağa çıkmaz.
- **ABD:** Yahoo grafik yanıtındaki `events.dividends` fiyat geçmişiyle gelir. Tutarlar
  kapanışlar gibi bölünmeye göre düzeltilmiştir; aynı katsayıyla o günkü hisse başına çevrilir.
  Net verilmez (kişinin stopajı uygulanır).
- **Öneri** saf işlevdir (`suggestMissingDividends`, `src/domain/dividends.ts`): hak kullanım
  gününün İstanbul gece yarısından önceki adet (`buildLedger` `before`), −5/+45 gün içinde
  DIVIDEND kaydı yoksa, yoksayılanlar (`dividendDismissed` ayarı) hariç. Testler:
  `src/data/__tests__/dividends.test.ts` (gerçek yanıtlardan kırpılmış fikstürler).

## 8. Performans Stratejisi

- **Anında açılış:** Ekran önce SQLite'taki son değer ve fiyatlarla anında çizilir. Canlı veri arkadan gelir.
- **Satır bazlı güncelleme:** Her fiyat değişikliği yalnızca ilgili satırı yeniden çizer. Bunu Zustand'ın sembol bazlı seçicileri ve hafızaya alınmış (memoized) satırlar sağlar.
- **Grafik:** Grafik etkileşimi (sürükleme, imleç, animasyon) Reanimated paylaşılan değerleriyle UI iş parçacığında çalışır. JavaScript meşgul olsa bile takılmaz.
- **Ağır hesaplar:** Değer serisi ve Ya Olsaydı gibi hesaplar artımlı yapılır, sonuçları önbelleğe alınır ve etkileşimi bloklamayacak şekilde parçalanır.
- **Listeler:** FlashList ile 10.000+ satırda bile akıcı kaydırma.

## 9. Güvenlik

- **Kilit:** Face ID / parmak izi (`expo-local-authentication`), cihaz şifresi yedeği.
- **Uygulama değiştirici:** Uygulama arka plana geçerken içerik bulanıklaştırılır.
- **Ekran görüntüsü:** İsteğe bağlı olarak engellenir (`expo-screen-capture`).
- **API anahtarları:** Keychain/Keystore'da saklanır (`expo-secure-store`), yedek dosyasına girmez.
- **Veritabanı şifrelemesi (23 Aralık 2026):** §9.1.
- **Telemetri yok:** Hiçbir kullanım verisi veya portföy bilgisi dışarı gönderilmez.

### 9.1 Şifreli Veritabanı ve Otomatik Yedek (23 Aralık 2026)

**Şifreleme** (`src/data/db/secureOpen.ts`, yalnız telefonda; web önizlemesi düz kalır):

- `expo-sqlite`, SQLCipher 4.17 ile derlenir (`app.json`: `useSQLCipher`). Bütün dosya AES-256 ile
  şifrelenir.
- Anahtar 32 rastgele bayttır (`expo-crypto`). Telefonun güvenli kasasında (`expo-secure-store`,
  Android Keystore) tutulur; telefondan çıkmaz, Google yedeğine girmez. Bağlantı açılınca ilk komut
  `PRAGMA key = "x'…'"` olur.
- **Eski (düz) veritabanı** ilk açılışta bir kez şifrelenir: WAL dosyası ana dosyaya yazılır,
  `ATTACH … KEY` ile şifreli kopya açılır, `sqlcipher_export` her tabloyu taşır, şema sürümü
  (`user_version`) elle aktarılır. Kopya yalnız anahtarla açılıp tablo tablo satır sayıları ve şema
  sürümü tutunca düz dosyanın yerine geçer. Bir şey tutmazsa düz dosya yerinde kalır, uygulama onunla
  açılır ve bir sonraki açılışta yeniden dener. Bu adımlar expo-sqlite'ın gömdüğü SQLCipher
  kaynağından derlenen bir kabukla denendi; karar yolları `secureOpen.test.ts`'de.
- Güvenli kasa okunamazsa hata verilir; kayıp bir anahtarın üzerine asla yenisi yazılmaz.
- Anahtarla da anahtarsız da açılmayan dosya (anahtarı yok) silinmez,
  `yatirim.db.okunamadi-<tarih>` adıyla bırakılır; boş bir veritabanı açılır ve uygulama
  telefondaki yedekleri önerir.
- Ayarlar (`kv-store`: tema, planlar, çizimler) ayrı ve şifresiz küçük bir dosyadır; işlem ve
  tutar içermez.

**Otomatik yedek** (`src/data/service/autoBackup.ts`, `src/state/backup.ts`):

- Haftada bir, uygulama açılınca ya da öne gelince, dışa aktarımla aynı JSON dosyası uygulamanın
  kendi klasörüne (`files/yedek/otomatik-YYYY-AA-GG.json`) yazılır; son 4 tanesi kalır. Kendi
  portföylerinde kayıt yoksa hiçbir şey yazılmaz (boş bir veritabanı gerçek yedekleri itmesin).
- **Android Auto Backup** (`plugins/withBackupRules.js`): `fullBackupContent` (Android 11 ve
  öncesi) ve `dataExtractionRules` (12 ve sonrası) yalnız `files/yedek/` klasörünü içerir.
  Veritabanı, ayarlar ve güvenli kasa Google yedeğine girmez: şifreli veritabanı başka telefonda
  anahtarsız açılamazdı. Google yedeği telefonun ekran kilidiyle şifrelenir; Android günde en
  çok bir kez, telefon boştayken, şarjda ve Wi-Fi'deyken yedekler.
- Yeni telefonda dosyalar uygulamayla birlikte gelir; hoş geldin ekranı en yenisini önerir.
  Uygulama Play Store dışından kurulduğu için bu geri gelişin her durumda olacağı garanti
  değildir: bu yüzden ayda bir telefon dışına yedek hatırlatması vardır.
- **Hatırlatma:** Kendi kaydı olan biri son 30 günde yedeği paylaşmadıysa (hiç paylaşmadıysa ilk
  kaydından 30 gün sonra) Portföy ekranında kart çıkar; "Bir ay sonra" 30 gün erteler.
- Kayıtları silmek ya da her şeyi sıfırlamak telefondaki yedek dosyalarını silmez (geri dönüş yolu).

**İçe aktarma** (`src/data/import`, `src/data/service/importTxns.ts`, `src/app/ice-aktar.tsx`):
`table.ts` baytları hücre tablosuna çevirir (.xlsx: `fflate` ile zip açılır, yalnız çalışma
kitabı, paylaşılan metinler ve sayfalar okunur; metin dosyası: kodlama ve ayraç tanınır),
`rows.ts` başlıklara göre satırları kayıda hazırlar, `assets.ts` sembolü varlığa bağlar.
`planImport` hiçbir kayıt yazmaz; `selectRows` defterin kabul etmeyeceği satırları ayıklar;
`runImport` kalanları tek işlemde yazar (`restoreTransactions`: hep ya hiç).

## 10. Test Stratejisi

| Katman | Araç | Hedef |
|---|---|---|
| Hesaplama motoru | Jest | Hesaplama Motoru §15'teki tüm senaryolar. `src/domain` için ≥ %95 kod kapsamı ✅ |
| Piyasa verisi | Jest + kaydedilmiş gerçek yanıtlar; `npm run test:live` ile canlı deneme | Her kaynağın ayrıştırıcısı, yedeğe geçiş, dinlendirme, seans takvimi, eşitleme ✅ |
| Veri katmanı | Jest + Node'un yerleşik SQLite'ı | Migration, kayıt kuralları, artımlı önbellek = baştan hesap, yedek → geri yükleme = birebir aynı. `src/data` için ≥ %90 satır kapsamı ✅ |
| Biçimlendiriciler | Jest | `tr-TR` para, yüzde, tarih ve kısaltma çıktıları |
| Bileşenler | Testing Library | Form doğrulamaları, kaydırma eylemleri |
| Tema erişilebilirliği | Jest | Her temada tüm metin/zemin çiftleri ≥ 4,5:1 kontrast (WCAG AA) ✅ |
| Görsel kontrol | Expo web + Playwright | Her ekranın 4 temada ekran görüntüsü (her faz sonunda paylaşılır) |
| Cihaz testi | Expo Go | Sizin telefonunuzda gerçek veriyle deneme |
| Sürekli entegrasyon | GitHub Actions | Her gönderimde tip kontrolü, lint ve testler |

## 11. Geliştirme, Önizleme ve Dağıtım

**Komutlar:**

| Komut | İş |
|---|---|
| `npm start` | Geliştirme sunucusu (Expo Go ile QR) |
| `npm run android` | Bağlı Android cihaz veya emülatörde aç |
| `npm run web` | Tarayıcıda önizleme |
| `npm run check` | Tip kontrolü + lint + testler |
| `npm run format` | Kodu Prettier ile biçimlendir |

**Telefonda deneme (önerilen): GitHub'dan APK.**

`.github/workflows/android-apk.yml` iş akışı uygulama kodu her değiştiğinde çalışır:

1. Kontroller (tip, lint, test)
2. `expo prebuild` ile yerel Android projesi
3. `gradlew assembleRelease` (arm64)
4. APK, iş akışı çıktısı olarak ve **"android-latest"** sürüm sayfasında yayınlanır

Özellikler:

- `versionCode` derleme numarasından gelir, böylece yeni APK eskisinin üzerine güncelleme olarak kurulur.
- İmza: `ANDROID_KEYSTORE_BASE64` ve `ANDROID_KEYSTORE_PASSWORD` Actions gizli değerleri varsa APK projenin kendi anahtarıyla `apksigner` ile yeniden imzalanır; yoksa şablonun herkese açık hata ayıklama anahtarı kalır.

**Diğer seçenekler:**

1. **Expo Go (bilgisayarla geliştirme):**
   - Bilgisayarınızda depoyu açıp `npx expo start` çalıştırırsınız.
   - Telefondaki Expo Go uygulamasıyla QR kodu okutursunuz.
2. **EAS (Expo bulut derlemesi):**
   - Expo hesabınızla bulutta derleme yapılır.
   - Android için doğrudan kurulabilir APK, iOS için TestFlight (Apple Developer hesabı gerekir) üretilir.
   - Bilgisayar gerekmez.

**Ekran önizlemeleri:** Her fazın sonunda ekranların tüm temalardaki görüntüleri sizinle
paylaşılır. Böylece kod yazılırken tasarımı adım adım onaylayabilirsiniz.

**Güncellemeler:** Mağaza onayı beklemeden küçük güncellemeler uygulamaya doğrudan gönderilebilir (`expo-updates`).

## 12. Kod Standartları

- **TypeScript:** `strict` mod. `any` kullanılmaz.
- **Dil:** Kod, değişken ve dosya adları İngilizce (sektör standardı). Arayüz metinleri Türkçe ve tek dosyada (`src/i18n/tr.ts`). İleride İngilizce dil desteği eklemek kolay olur.
- **Biçim:** ESLint + Prettier. Her commit tip kontrolünden ve testlerden geçer.
- **Commit:** Her faz anlamlı, küçük commit'lerle ilerler. Commit mesajları ne yapıldığını açıkça anlatır.
