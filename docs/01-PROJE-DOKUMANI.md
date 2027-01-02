# Yatırım Takip: Proje Dokümanı

> **Sürüm:** 1.1 (onaylandı)
> **Tarih:** 8 Kasım 2026
> **Platform:** Android telefon (kod iOS ile de uyumlu), tamamen cihaz üzerinde çalışır
> **Durum:** Kararlar onaylandı ([Bölüm 13](#13-onaylanan-kararlar)). Geliştirme [Yol Haritası](04-YOL-HARITASI.md) sırasıyla ilerliyor.
> **Tasarım tonu:** Profesyonel ve sade yazı tipi; renkler ve şekiller biraz neşeli, biraz yumuşak.

Diğer dokümanlar:

| Dosya | İçerik |
|---|---|
| **01-PROJE-DOKUMANI.md** (bu dosya) | Vizyon, rakip analizi, özellikler, ekranlar, tasarım, temalar |
| [02-HESAPLAMA-MOTORU.md](02-HESAPLAMA-MOTORU.md) | Maliyet, kâr/zarar, getiri, risk ve "Ya Olsaydı?" formülleri, örnek hesaplar |
| [03-TEKNIK-MIMARI.md](03-TEKNIK-MIMARI.md) | Teknoloji seçimi, veri modeli, piyasa veri kaynakları, klasör yapısı |
| [04-YOL-HARITASI.md](04-YOL-HARITASI.md) | Fazlar, her fazın teslimatı ve bitiş kriteri |

---

## İçindekiler

1. [Vizyon](#1-vizyon)
2. [Dünyadaki En Başarılı Uygulamaların Analizi](#2-dünyadaki-en-başarılı-uygulamaların-analizi)
3. [Taleplerinizin Karşılığı](#3-taleplerinizin-karşılığı)
4. [Tamamlanan Eksikler: Eklenen Özellikler](#4-tamamlanan-eksikler-eklenen-özellikler)
5. [Navigasyon ve Ekran Haritası](#5-navigasyon-ve-ekran-haritası)
6. [Ekranlar (Tel Kafes Çizimleriyle)](#6-ekranlar)
7. [Grafik Tasarımı](#7-grafik-tasarımı)
8. [Tema Sistemi (4 Tema)](#8-tema-sistemi)
9. [Tasarım Dili](#9-tasarım-dili)
10. [Varlık Kapsamı ve Canlı Veri](#10-varlık-kapsamı-ve-canlı-veri)
11. [Gizlilik ve Güvenlik](#11-gizlilik-ve-güvenlik)
12. [Kalite Hedefleri](#12-kalite-hedefleri)
13. [Onaylanan Kararlar](#13-onaylanan-kararlar)
14. [Yasal Uyarı](#14-yasal-uyarı)

---

## 1. Vizyon

**Tek cümleyle:** Türk yatırımcı için BIST, ABD borsaları ve kripto paraları tek yerde
toplayan, **profesyonel yatırım ölçülerini (TWR, XIRR, Alpha, risk) kişisel portföye uygulayan**,
tamamen telefonda çalışan ve verisi cihazda kalan bir portföy takip uygulaması.

### Temel İlkeler

1. **Önce doğruluk.** Maliyet, kâr/zarar ve getiri hesapları kurumsal standartlara (TWR, XIRR) göre yapılır ve otomatik testlerle doğrulanır. Yanlış rakam gösteren güzel bir ekran işe yaramaz.
2. **Akıcılık.** Grafikler ve listeler GPU ile çizilir, 60/120 fps hedeflenir. Her dokunuşa anında ve titreşimli (haptic) geri bildirim verilir.
3. **Türk yatırımcıya özel.** TL ve USD bazında çift bakış, kur etkisi ayrıştırması, enflasyona (TÜFE) göre reel getiri, bedelsiz sermaye artırımı desteği ve `1.234.567,89 ₺` sayı biçimi.
4. **Gizlilik.** Hesap açma ve sunucu gerekmez. Bütün veri telefonda kalır ve telefonun kendi şifrelemesiyle korunur. Yayın sürümünde veritabanı ayrıca şifrelenir. Yedekleme tamamen kullanıcının kontrolündedir.
5. **Profesyonel ölçüler, kişisel portföy.** Bu bir fon değil, kişisel portföydür. Fon raporlarındaki işe yarar ölçüler (TWR, XIRR, Alpha, Beta, risk seviyesi, dönemsel getiri tablosu) kişisel portföye uygulanır. Pay değeri, pay sayısı gibi fon kavramları gösterilmez.

### Kapsam Dışı (v1)

- Alım-satım emri iletme. Bu bir aracı kurum uygulaması değildir, işlemler **manuel** girilir.
- Aracı kurum hesaplarıyla otomatik senkronizasyon. İleride CSV içe aktarma ile kolaylaştırılacak.
- Sosyal özellikler (portföy paylaşma, topluluk).

---

## 2. Dünyadaki En Başarılı Uygulamaların Analizi

İncelenen uygulamalar ve her birinden alınacak en iyi fikir:

| Uygulama | Öne çıktığı alan | Bizim alacağımız fikir |
|---|---|---|
| **Delta (eToro)** | Hisse, kripto ve emtia tek uygulamada. Temiz arayüz | Satırdaki değişim rozetine dokununca % / ₺ / toplam K/Z arasında geçiş. Piyasa durumu göstergesi |
| **getquin** | TTWROR ve IRR getiri, bölge/sektör/varlık sınıfı dağılımı, endeks karşılaştırması | Portföyü endekslerle kıyaslama, dağılım analizleri, ısı haritası (heatmap) |
| **Snowball Analytics** | Zaman ağırlıklı (TWR) ve para ağırlıklı (IRR) getiri, birden çok endeksle aynı anda kıyas, çoklu para birimi | Aynı anda 10 ölçütle karşılaştırma, çift getiri metriği |
| **Sharesight** | Vergi raporlama, döviz kazancını ayrıştırma | Kâr/zararı **fiyat etkisi** ve **kur etkisi** olarak ikiye ayırma. İleride yurt dışı hisse beyan raporu |
| **Kubera** | Tüm net varlığın tek ekranda görünmesi, sade ve premium his | Kraliyet teması. İleride nakit, altın ve mevduat gibi diğer varlık türleri |
| **Robinhood / Revolut** | Grafikte parmakla gezinme, iki parmakla aralık ölçme, titreşim | Grafik etkileşim modeli (bkz. [Bölüm 7](#7-grafik-tasarımı)) |
| **Stock Events** | Temettü takvimi, olay akışı | Faz 2'de temettü takvimi ve bildirimleri |
| **Portfolio Performance / Ghostfolio** (açık kaynak) | Fon mantığıyla performans hesabı, FIFO ve ortalama maliyet seçimi | Para akışından arındırılmış getiri (TWR) hesabı, maliyet yöntemi ayarı |
| **CoinStats / CoinGecko** | 7/24 canlı kripto fiyatları, çok sayıda coin | Gerçek zamanlı kripto akışı (WebSocket) |
| **Midas** | Türk kullanıcıya uygun sade "Hesabım" ekranı | "Fon" sekmesinde hesap özeti mantığı |
| **Fintables** | BIST ve fon karşılaştırma, haftalık, aylık, 3 aylık ve yıllık getiri karşılaştırması | Getiri tablosu dönemleri, Türk piyasasına özgü veri sunumu |

### Analizden Çıkan Dersler

1. **En iyi uygulamalar iki ayrı getiri gösterir.** *Zaman ağırlıklı getiri (TWR)* yatırım becerisini, *para ağırlıklı getiri (XIRR)* kullanıcının gerçekte ne kazandığını ölçer. Biz ikisini de göstereceğiz.
2. **Karşılaştırma, para akışlarına göre yapılmalı.** "Aynı tutarı aynı tarihlerde yatırsaydım" sorusunun doğru cevabı, her para girişini ve çıkışını o tarihteki ölçüt fiyatından simüle etmekle bulunur. Basit "başlangıçtan bugüne endeks % değişimi" bu soruyu yanıltıcı biçimde cevaplar.
3. **Gizlilik modu standarttır.** Göz simgesine dokununca tüm tutarlar `••••` olur.
4. **Ana ekran sade olmalı.** Büyük bakiye, tek grafik, kısa özet ve liste yeterlidir. Detay analiz ayrı sekmede durur.
5. **Grafikte "yatırılan para" çizgisi gösterilmeli.** Kullanıcı, değerin ne kadarının kendi koyduğu para, ne kadarının kazanç olduğunu bir bakışta görür.
6. **Türk yatırımcıya özgü boşluk:** İncelenen yabancı uygulamaların hiçbiri TL/USD çift bakış, enflasyon karşılaştırması, bedelsiz ve gram altın kıyasını birlikte sunmuyor. Bu bizim farkımız olacak.

---

## 3. Taleplerinizin Karşılığı

| # | Sizin isteğiniz | Karşılığı | Ekran / Bölüm |
|---|---|---|---|
| 1 | Alış ve satışları manuel ekleme | Profesyonel işlem formu: tarih, adet, fiyat, komisyon, kur, not | [6.4](#64-al--sat-formu) |
| 2 | TR borsa, ABD borsa, kripto | BIST hisseleri, ABD hisse ve ETF'leri, kripto paralar. Hepsi tek portföyde | [10](#10-varlık-kapsamı-ve-canlı-veri) |
| 3 | Varlığı sağa/sola çekip düzenle, sil ve diğer ayrıntılar | Sağa çek: Düzenle + Al. Sola çek: Sat + Sil. Uzun bas: tam menü. Silmede geri al | [6.2](#62-varlık-satırı-kaydırma-hareketleri) |
| 4 | Üstüne tıklayınca alış ve satış ekranları | Varlık detayı açılır: o varlığın alış/satış kayıtları listelenir, altta büyük **AL** ve **SAT** butonları bulunur | [6.3](#63-varlık-detay-ekranı) |
| 5 | Geçmiş ekranları | Geçmiş sekmesi: İşlemler, Gerçekleşen K/Z, Nakit Hareketleri, Aylık Ekstre | [6.5](#65-geçmiş-sekmesi) |
| 6 | 3-4 tema, biri mavi tonlarında | 4 tema: **Okyanus (mavi)**, Gece, Gün, Kraliyet. Bunlara ek olarak sistem ayarına uyan otomatik mod | [8](#8-tema-sistemi) |
| 7 | Ekranda portföy ve üstte canlı bakiye | Her temada üstte sabit canlı bakiye, altında portföy listesi | [6.1](#61-portföy-ana-ekran) |
| 8 | Alt barda fon ekranı, hesabım + varlık/maliyet, iki ayrı tuş | **Fon** sekmesi: kişisel portföyün "Hesabım" özeti. **Varlık** ve **Maliyet** iki ayrı tuş | [6.6](#66-fon-sekmesi-hesabım) |
| 9 | Aynı tutarı aynı tarihlerde BIST100, BIST30, altın, gümüş, S&P500, Russell, BTC, Dolar/TL, NASDAQ'a yatırsaydım | **Ya Olsaydı?** ekranı: para akışlarınız bire bir simüle edilir. Lig tablosu, çoklu grafik ve fon düzeyinde metrikler sunulur | [6.7](#67-analiz-sekmesi) |
| 10 | Ayarlar ekranı | Görünüm, para birimi, hesaplama, veri, güvenlik, bildirim ve yedekleme ayarları | [6.8](#68-ayarlar) |
| 11 | Ana ekranda canlı bütçe: yatırılan ve çekilen para | **Canlı Bütçe** kartı: Yatırılan, Çekilen, Net Yatırılan, Nakit ve Net K/Z | [6.1](#61-portföy-ana-ekran) |
| 12 | 1G, 1H, 1A, 3A, 6A, 1Y ve özel tarih aralığında bakiye grafiği | Parmakla gezinilen kendi grafiğimiz (FinChart). Ek olarak YB (yılbaşından beri) ve Tümü seçenekleri | [7](#7-grafik-tasarımı) |
| 13 | Tamamen telefonda çalışma | Expo / React Native ile iOS ve Android. Sunucu yok, veri cihazda | [03-TEKNIK-MIMARI](03-TEKNIK-MIMARI.md) |

---

## 4. Tamamlanan Eksikler: Eklenen Özellikler

Profesyonel uygulamalarda olan ama isteklerinizde geçmeyen özellikler aşağıda. Öncelik:
**P0** = ilk sürümde mutlaka, **P1** = ilk sürümde olması iyi, **P2** = sonraki sürümler.

### Hesaplama ve Doğruluk

| Özellik | Neden gerekli | Öncelik |
|---|---|---|
| **Nakit / para yatırma-çekme kayıtları** | "Yatırılan ve çekilen para" bilgisinin doğru olması için gerekli. Alım yaparken nakit yetmezse **otomatik para yatırma kaydı** oluşur, ekstra iş çıkmaz | P0 |
| **Komisyon desteği** | BIST, ABD ve kripto için varsayılan komisyon oranları. Maliyete otomatik eklenir | P0 |
| **Ağırlıklı ortalama ve FIFO maliyet** | Türk aracı kurumları ortalama maliyet gösterir, vergi hesabı FIFO kullanır. İkisi de ayarlanabilir | P0 |
| **TWR ve XIRR getiri** | Profesyonel performans ölçümü (bkz. Bölüm 2, ders 1) | P0 |
| **Alpha, Beta, Sharpe, Sortino, maks. düşüş** | Riske göre performans ve ölçüte (BIST 100) göre fazla getiri. Analiz > Performans Karnesi | P0 |
| **Kur etkisi ayrıştırması** | ABD hissesinde kazancın ne kadarı hisseden, ne kadarı dolardan geldi? | P1 |
| **Bedelsiz / bölünme işlemi** | BIST'te çok sık görülür. Desteklenmezse adet ve maliyet yanlış çıkar. Veri kaynağından tespit edilip uygulama önerilir | P0 |
| **Temettü kaydı** | Getiriyi doğru hesaplamak için gerekli. İlk sürümde manuel girilir | P1 |
| **Reel getiri (TÜFE)** | Türkiye'de nominal getiri tek başına yanıltıcıdır | P1 |
| **Ondalık hassasiyetli hesap** | Kripto adetleri 8+ basamaklı olabilir. Kayan nokta hatası olmaması için ondalık kütüphanesi kullanılır | P0 |

### Arayüz ve Deneyim

| Özellik | Açıklama | Öncelik |
|---|---|---|
| **Gizlilik modu** | Göz simgesine dokununca tüm tutarlar `••••` olur. İsteğe bağlı olarak uygulama hep gizli açılır | P0 |
| **Çoklu portföy** | Örneğin "Ana Portföy", "Kripto", "Emeklilik" ve hepsini birleştiren "Tümü" görünümü | P0 |
| **Piyasa durumu göstergesi** | BIST açık/kapalı, ABD seans öncesi/sonrası, kripto 7/24, veri gecikmesi rozeti | P0 |
| **Geri alma (Undo)** | Silme sonrası 5 saniye "Geri Al" çubuğu | P0 |
| **Sıralama ve filtre** | Değer, günlük %, toplam K/Z, ada göre sıralama. Piyasaya göre filtreleme | P0 |
| **Satırda mini grafik (sparkline)** | Son 7 günün eğilimi | P1 |
| **Yatay tam ekran grafik** | Telefonu yan çevirince eksenli, detaylı grafik ve mum grafik (yapıldı: §6.17) | P1 |
| **İzleme listesi** | Sahip olunmayan ama takip edilen varlıklar | P1 |
| **Hedef dağılım ve dengeleme** | "BIST %50 / ABD %30 / Kripto %20" hedefi koyup sapmayı görme | P2 |
| **Fiyat alarmları ve günlük özet bildirimi** | Yapıldı (23 Aralık 2026, §6.20). Uygulama kapalıyken yaklaşık 15 dakikada bir denetlenir | ✓ |
| **Ana ekran widget'ı** | Android widget (§6.28, yapıldı); iOS yok | P2 |
| **Temettü takvimi** | Yapıldı (23 Aralık 2026, §6.22): BIST kâr payı takvimi ve kaydedilmemiş temettü önerisi | ✓ |
| **Ek varlık türleri** | Gram altın, döviz, TEFAS fonları, mevduat, manuel fiyatlı özel varlık | P2 |
| **Yurt dışı hisse vergi raporu** | FIFO + Yİ-ÜFE endekslemesi ile beyan yardımcısı (§6.27, yapıldı) | P2 |

### Güvenlik ve Veri

| Özellik | Açıklama | Öncelik |
|---|---|---|
| **Face ID / parmak izi kilidi** | Açılışta ve arka plandan dönüşte | P0 |
| **Yedekle / geri yükle** | Tek dosya (JSON) dışa ve içe aktarma, telefonun paylaş menüsüyle | P0 |
| **CSV dışa aktarma** | İşlem listesini Excel'de açmak için | P1 |
| **CSV içe aktarma** | Aracı kurum ekstresinden toplu işlem girme | P2 |
| **Bulut senkronizasyonu** | İsteğe bağlı, uçtan uca şifreli | P2 |

---

## 5. Navigasyon ve Ekran Haritası

### Alt Bar (Tab Bar)

```
┌──────────────────────────────────────┐
│ Portföy  İzleme  (＋)  Analiz Geçmiş │
└──────────────────────────────────────┘
```

| Sekme | Görev |
|---|---|
| **Portföy** | Canlı bakiye, grafik, canlı bütçe, varlık listesi |
| **İzleme** | İzleme listesi: gruplar, sembol arama, canlı fiyatlar, izlenenlerin haberleri ([6.19](#619-izleme-listesi-22-aralık-2026)) |
| **＋ (orta tuş)** | Hızlı işlem: Al, Sat, Para Yatır, Para Çek, Temettü |
| **Analiz** | Performans Karnesi ve dört bölüm: **Karşılaştır**, **Performans**, **Dağılım**, **Davranış** (23 Aralık 2026 sadeleştirmesi, §6.7) |
| **Geçmiş** | İşlemler, Gerçekleşen K/Z, Nakit Hareketleri, Aylık Ekstre |

> 22 Aralık 2026: Fon alt bardan Analiz'in ikinci sayfasına taşındı; Analiz onun yerine,
> İzleme listesi de Analiz'in eski yerine geldi. Eski "Piyasalar" ekranı İzleme sekmesine
> yönlenir.

**Ayarlar**, Portföy ekranının sağ üst köşesindeki ⚙ simgesinden açılır. Bu, Revolut ve
getquin'deki yerleşimle aynıdır ve alt barda yer kazandırır. Bu yerleşim onaylandı (bkz. [Bölüm 13](#13-onaylanan-kararlar)).

### Ekran Ağacı

```
Kilit Ekranı (Face ID)
└── Ana Gezinme (Tab Bar)
    ├── Portföy
    │   ├── Portföy Seçici (alt sayfa)
    │   ├── Varlık Detay
    │   │   ├── Al / Sat Formu
    │   │   ├── İşlem Düzenle
    │   │   └── Varlık Ayarları (not, alarm, etiket)
    │   ├── Sıralama ve Filtre (alt sayfa)
    │   ├── Tam Ekran Grafik (yatay)
    │   └── Ayarlar
    │       ├── Görünüm (Tema)
    │       ├── Para Birimi ve Biçim
    │       ├── Portföyleri Yönet
    │       ├── Hesaplama
    │       ├── Veri ve Bağlantı
    │       ├── Güvenlik ve Gizlilik
    │       ├── Bildirimler
    │       ├── Yedekleme
    │       └── Hakkında ve Yasal
    ├── İzleme
    │   ├── Gruplar (başlık ekle, adlandır, sırala, aç/kapat, sil)
    │   ├── Sembol Ara (alt sayfa)
    │   ├── Varlık Detay / Tam Ekran Grafik (izleme işaretiyle)
    │   └── İzlenenlerin Haberleri → Haberler
    ├── ＋ Hızlı İşlem (alt sayfa)
    │   ├── Al / Sat Formu
    │   ├── Para Yatır / Çek Formu
    │   └── Temettü Formu
    ├── Analiz
    │   ├── Karşılaştır → Ölçüt Detayı, Lig Tablosu, Enstrüman Ekle
    │   ├── Performans (risk, düşüş, kazandıran/kaybettiren, aylık harita)
    │   ├── Dağılım (yatırım planı, ısı haritası, piyasa, para birimi, sektör, yoğunlaşma)
    │   └── Davranış
    └── Geçmiş
        ├── İşlemler → İşlem Detay / Düzenle
        ├── Gerçekleşen K/Z
        ├── Nakit Hareketleri
        └── Aylık Ekstre → Ay Detayı
```

---

## 6. Ekranlar

> Aşağıdaki çizimler yerleşimi gösteren **tel kafes (wireframe)** taslaklardır. Renk ve stil,
> seçili temaya göre değişir. Tutarlar örnektir.

### 6.1 Portföy (Ana Ekran)

```
┌──────────────────────────────────────┐
│ Ana Portföy ▾              👁  🔔  ⚙ │
│                                      │
│ TOPLAM DEĞER               ● CANLI   │
│ ₺1.284.562,40                        │
│ ▲ ₺12.430  %0,98  bugün              │
│ ▲ ₺214.880 %20,09 toplam             │
│                                      │
│ ╭──────────────────────────────────╮ │
│ │                 ╱╲      ╱‾‾╲╱    │ │
│ │     ╱╲   ╱‾‾‾‾‾╯  ╲╱╲╱╱          │ │
│ │ ╱‾‾╯  ╲╱  - - - - - - - - - - -  │ │
│ │░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░│ │
│ ╰──────────────────────────────────╯ │
│ 1G 1H [1A] 3A 6A 1Y YB Tümü  📅      │
│                                      │
│ ┌──────────────────────────────────┐ │
│ │ CANLI BÜTÇE        +₺214.880   ⌄ │ │
│ │ Net K/Z              %20,09      │ │
│ └──────────────────────────────────┘ │
│ ┌──────────────────────────────────┐ │
│ │ ████████████▓▓▓▓▓▓▓▓░░░░░      › │ │
│ │ BIST %48 · ABD %34 · Kripto %18  │ │
│ └──────────────────────────────────┘ │
│                                      │
│ [Tümü] BIST  ABD  Kripto   ⇅ Değer   │
│ ──────────────────────────────────── │
│ (TH) THYAO       ⌇⌇⌇    ₺312.400,00  │
│      1.000 ad · ₺312,40 ▲%1,20 ▲%8,8 │
│ (AP) AAPL        ⌇⌇⌇    ₺198.230,00  │
│      25 ad · $241,30    ▼%0,40 ▲%31  │
│ (₿)  BTC         ⌇⌇⌇    ₺142.800,00  │
│      0,042 · $98.410    ▲%2,10 ▲%54  │
├──────────────────────────────────────┤
│ Portföy  Analiz   (＋)   Fon  Geçmiş │
└──────────────────────────────────────┘
```

**Davranışlar:**

- **Canlı bakiye:** Fiyatlar güncellendikçe rakamlar kayan sayaç animasyonuyla değişir. Yanındaki nokta durumu gösterir:
  - 🟢 **yeşil:** canlı
  - 🟡 **sarı:** gecikmeli veri var (ör. BIST 15 dk)
  - ⚪ **gri:** piyasalar kapalı veya çevrimdışı
  - Noktaya dokununca son güncelleme saati ve kaynak bilgisi görünür.
- **Başlık sabitlenir:** Liste kaydırıldığında büyük bakiye küçülüp üst bara yapışır, böylece canlı bakiye **her zaman görünür** kalır.
- **Grafiğe dokunup sürükleyince** üstteki bakiye o anın değerini, o tarihi ve dönem başına göre değişimi gösterir (bkz. [Bölüm 7](#7-grafik-tasarımı)).
- **Sıra (2 Ocak 2027):** grafik, Canlı Bütçe, dağılım şeridi, varlıklar. Piyasalar şeridi
  kaldırıldı; izlenen fiyatlar İzleme sekmesindedir.
- **Dönem özeti** (grafiğin altında) kapalı gelir; dokununca açılır. Grafikte bir güne dokununca
  o günün dökümü her zaman görünür.
- **Canlı Bütçe kartı** tek satırdır (Net K/Z); dokununca açılır ve şunları gösterir:
  - Yatırılan, Çekilen, Nakit
  - Net K/Z'nin parçaları: açık ve gerçekleşen kâr/zarar, temettü, hesap masrafı (sıfır olan
    yazılmaz)
- **Dağılım şeridi:** Dokununca Analiz > Dağılım ekranına gider.
- **Varlık satırı:**
  - Sol: logo, sembol, adet ve anlık fiyat.
  - Sağ: piyasa değeri, günlük % ve toplam %.
  - Rozete dokununca % → ₺ → toplam K/Z arasında geçiş yapar. Seçim hatırlanır.
- **Aşağı çekince** fiyatlar yenilenir.
- **Portföy seçici** (başlıktaki ▾): Portföyler arasında geçiş, "Tümü" birleşik görünümü ve yeni portföy ekleme.

### 6.2 Varlık Satırı: Kaydırma Hareketleri

```
 Sağa çek (soldan sağa) →
┌──────────┬──────────┬────────────────┐
│ ✏ DÜZENLE│  ＋ AL   │ (TH) THYAO ... │
└──────────┴──────────┴────────────────┘

 ← Sola çek (sağdan sola)
┌────────────────┬──────────┬──────────┐
│ ... THYAO (TH) │   SAT    │  🗑 SİL  │
└────────────────┴──────────┴──────────┘
```

| Hareket | Sonuç |
|---|---|
| **Sağa çek** | Düzenle (mavi) + Al (yeşil) tuşları çıkar. Sonuna kadar çekilirse doğrudan **Düzenle** açılır |
| **Sola çek** | Sat (turuncu) + Sil (kırmızı) tuşları çıkar. Sonuna kadar çekilirse **Sil** onayı açılır |
| **Dokun** | Varlık Detay ekranı açılır (alış/satış kayıtları + AL/SAT butonları) |
| **Uzun bas** | Menü: Al, Sat, Düzenle, Fiyat Alarmı Kur, En Üste Sabitle, Listeden Gizle, Sil |

- **Düzenle**, varlığın işlem listesini ve varlık ayarlarını açar: görünen ad, not, etiket, hedef oran.
  Pozisyon, işlemlerden hesaplandığı için adet ve maliyet doğrudan değil, işlemler üzerinden düzenlenir.
  Bu, kayıtların her zaman tutarlı kalmasını sağlar.
- **Sil**, varlığa ait tüm işlemleri silmeden önce şu onayı ister:
  *"THYAO ve 5 işlemi silinecek. Gerçekleşen K/Z ve geçmiş grafik değişecek."*
  Silme sonrası ekranın altında 5 saniyelik **Geri Al** çubuğu çıkar.
- Her eşik geçişinde hafif titreşim verilir (haptic).
- Aynı kaydırma hareketleri Geçmiş ekranındaki işlem satırlarında da geçerlidir.

**Görünüm ve geçiş (1 Ocak 2027):**

- Basınca satır yerinden oynamaz ve opak kalır; üstünde köşeleri yuvarlak yumuşak bir vurgu
  belirip söner. Aynı davranış bütün liste satırları ve dokunulabilir kartlar için geçerlidir;
  küçük düğme ve çipler hafifçe yaylanır.
- Kaydırırken tuşlar ayrı, yuvarlak köşeli düğmeler olarak belirip büyür (dıştaki önce); satır
  da aynı köşelerle ayrı bir karta dönüşür. Dururken tuşlar tamamen görünmezdir.
- Açık satıra dokunmak yalnız kapatır; başka bir satır açılınca önceki kapanır.
- Sayfa kaydırılınca üst çubukta portföy düğmesi yalnız noktasına küçülür, bakiye tek satırda
  görünür.

### 6.3 Varlık Detay Ekranı

```
┌──────────────────────────────────────┐
│ ‹  THYAO                       ★  ⋯  │
│    Türk Hava Yolları                 │
│    BIST · 15 dk gecikmeli · ● Açık   │
│                                      │
│ ₺312,40   ▲ ₺3,70  %1,20             │
│ ╭──────────────────────────────────╮ │
│ │   ▲alış            ╱╲    ╱‾╲     │ │
│ │ ╱‾‾╲   ╱‾‾╲  ▼satış  ╲╱╱   ╲╱    │ │
│ │╱    ╲╱     ╲╱                    │ │
│ ╰──────────────────────────────────╯ │
│ 1G 1H 1A 3A 6A [1Y] 5Y Tümü  〰/🕯   │
│                                      │
│ POZİSYONUM                           │
│ Adet           1.000                 │
│ Ort. Maliyet   ₺287,10               │
│ Piyasa Değeri  ₺312.400,00           │
│ Toplam Maliyet ₺287.100,00           │
│ K/Z            ▲ ₺25.300  %8,81      │
│ Bugün          ▲ ₺3.700   %1,20      │
│ Gerçekleşen    ▲ ₺4.120              │
│ Portföy Payı   %24,3                 │
│ Başa Baş Fiyat ₺287,10               │
│                                      │
│ [Alışlar (4)] Satışlar (1)   Tümü    │
│ 12.03.2026  Alış  500 × ₺270,00      │
│ 02.05.2026  Alış  500 × ₺304,20      │
│ ...                                  │
│                                      │
│ ┌────────────────┐┌────────────────┐ │
│ │       AL       ││      SAT       │ │
│ └────────────────┘└────────────────┘ │
└──────────────────────────────────────┘
```

- **Fiyat grafiği:**
  - Alış noktaları ▲ yeşil, satış noktaları ▼ kırmızı işaretlenir. İşarete dokununca işlem detayı açılır.
  - Ortalama maliyet kesikli yatay çizgiyle gösterilir. Fiyatın maliyetin üstünde mi altında mı olduğu bir bakışta görülür.
  - Çizgi ve mum grafik arasında geçiş yapılabilir (tam ekranda, §6.17).
- **ABD hisselerinde** ek satırlar bulunur:
  - Kur etkisi ve fiyat etkisi ayrımı. Örnek: *"Kazancın ₺18.200'ü hisseden, ₺9.400'ü dolardan."*
  - Bunlara ek olarak USD bazında K/Z.
- **Alt butonlar sabittir:** **AL** (yeşil) ve **SAT** (kırmızı). Sahip olunmayan varlıkta **SAT** pasif görünür.
- **Sağ üst ⋯ menüsü:** Fiyat alarmı, not ekle, izleme listesine ekle, varlığı sil.

### 6.4 Al / Sat Formu

```
┌──────────────────────────────────────┐
│ ✕            İşlem Ekle              │
│ ┌─────────[  AL  ]────┬──── SAT ───┐ │
│                                      │
│ Varlık    (TH) THYAO · BIST       ›  │
│ Tarih     08.11.2026 · 14:32      📅 │
│ Adet      [ 100                    ] │
│ Fiyat     [ 312,40              ₺  ] │
│           Seçilen gün kapanışı:      │
│           ₺311,90  [Kullan]          │
│ Komisyon  [ 62,48               ₺  ] │
│           ‰2 otomatik · değiştir     │
│ ──────────────────────────────────── │
│ Toplam Tutar             ₺31.302,48  │
│ Yeni Ort. Maliyet           ₺289,46  │
│ Yeni Adet                     1.100  │
│ Ödeme   Portföy nakdinden (₺24.150)▾ │
│         ⚠ Nakit yetersiz: ₺7.152,48  │
│         otomatik para yatırma eklenir│
│ Not     [                          ] │
│                                      │
│ ┌──────────────────────────────────┐ │
│ │          ALIŞI KAYDET            │ │
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```

**Alanlar ve kurallar:**

- **Al / Sat anahtarı:** Üst kısımdadır. Ekranın vurgu rengi AL'da yeşil, SAT'ta kırmızıdır.
- **Varlık seçimi:**
  - Arama ekranında BIST / ABD / Kripto sekmeleri ve son kullanılanlar bulunur.
  - Sembol ya da şirket adı yazılabilir.
  - Varlık detayından açılırsa bu alan önceden doludur.
- **Tarih ve saat:**
  - Varsayılan "şimdi"dir, geçmiş tarih seçilebilir, gelecek tarih seçilemez.
  - Tarih seçilince o günün kapanış fiyatı getirilir ve **Kullan** ile fiyat alanına aktarılır.
- **Adet:**
  - Kripto için 8+ ondalık basamak girilebilir.
  - Türkçe virgül ve nokta otomatik algılanır.
  - "Tutar ile gir" seçeneği vardır: ₺10.000'lik BTC al → adet otomatik hesaplanır.
- **Fiyat:**
  - Para birimi varlığa göre otomatik seçilir: BIST ₺, ABD $, kripto $ veya ₺.
  - **ABD ve kripto işlemlerinde** ek bir **Kur (USD/TRY)** alanı çıkar. Bu alan işlem tarihinin kuruyla dolar, düzenlenebilir.
- **Komisyon:** Ayarlardaki varsayılan orana göre otomatik hesaplanır, elle değiştirilebilir.
- **Özet:** Toplam tutar, yeni ortalama maliyet ve yeni adet canlı hesaplanır.
- **Ödeme kaynağı:**
  - Seçenekler: "Portföy nakdinden" veya "Dışarıdan yeni para".
  - Nakit yetmezse aradaki fark için otomatik **para yatırma** kaydı oluşur.

**SAT moduna özel:**

- **Eldeki adet:** "1.000 adet [Tümünü Sat]" gösterilir. Seçilen tarihte eldekinden fazla satış engellenir.
- **K/Z önizlemesi:** "Tahmini gerçekleşen K/Z: ▲ ₺2.530 (%8,8)".
- **Satış tutarı:** "Nakitte tut" (varsayılan) veya "Hesaptan çek".
  - "Hesaptan çek" seçilirse otomatik **para çekme** kaydı da oluşur ve Canlı Bütçe'de "Çekilen" artar.

**Kaydetme:** Başarı titreşimi verilir ve kısa bir onay animasyonu oynar. Ardından detay
ekranına dönülür ve yeni işlem listede vurgulanır.

### 6.5 Geçmiş Sekmesi

```
┌──────────────────────────────────────┐
│ Geçmiş                        🔍  ⚲  │
│ [İşlemler] Gerç.K/Z  Nakit  Ekstre   │
│ Tümü · Alış · Satış · Para · Temettü │
│                                      │
│ ── KASIM 2026 ──────── Net -₺31.302 ─│
│ 08.11  ▲ Alış  THYAO                 │
│        100 × ₺312,40     -₺31.302,48 │
│ 05.11  ▼ Satış BTC                   │
│        0,01 × $98.100    +₺42.110,00 │
│                          K/Z ▲ %12,4 │
│ 01.11  ↓ Para Yatırma    +₺50.000,00 │
│                                      │
│ ── EKİM 2026 ──────── Net +₺120.000 ─│
│ 28.10  ◆ Temettü TUPRS   +₺4.850,00  │
│ ...                                  │
└──────────────────────────────────────┘
```

Geçmiş sekmesi dört alt sekmeden oluşur:

1. **İşlemler:**
   - Tüm kayıtlar zaman tüneli halinde ve aylara göre gruplanmış olarak listelenir.
   - Filtreler: işlem türü, piyasa, varlık, portföy, tarih aralığı. Arama da yapılabilir.
   - Kaydırma hareketleri: sağa → düzenle, sola → sil (geri al ile).
2. **Gerçekleşen K/Z:**
   - Kapanan satışların listesi.
   - Her satır: alış maliyeti, satış tutarı, K/Z, % ve elde tutma süresi.
   - Üstte yıllık toplam ve kazanan/kaybeden işlem oranı.
3. **Nakit Hareketleri:** Para yatırma ve çekme kayıtları, temettüler, komisyon toplamları ve kümülatif net yatırılan grafiği.
4. **Aylık Ekstre:** Banka ve fon ekstresi formatında her ay için:
   - Ay başı değer
   - Giren para / çıkan para
   - Piyasa K/Z
   - Ay sonu değer
   - Aylık getiri %

   Bir aya dokununca o ayın detayı açılır. Ekstre PDF olarak paylaşılabilir (P2).

### 6.6 Varlıklar: Değer · Maliyet (eski Fon / Hesabım)

> 23 Aralık 2026: Ayrı **Fon (Hesabım)** sayfası kaldırıldı; içeriği zaten başka yerlerde
> tekrarlanıyordu. Analiz başlığındaki **Analiz · Fon** düğmesi de kalktı. Taşınanlar:
>
> | Eski yeri | Yeni yeri |
> |---|---|
> | Maliyet görünümü | Portföy › Varlıklarım başlığının yanındaki **Değer · Maliyet** düğmesi |
> | Risk seviyesi (1–7) | Analiz › Performans › Risk ve getiri |
> | Yatırım planı kartı | Analiz › Dağılım'ın en üstü |
> | Yoğunlaşma | Analiz › Dağılım'ın en altı |
> | Dönemsel getiri | Analiz › Karşılaştır (dönem düğmeleri ve % Getiri) |

Portföy ekranındaki varlık listesi iki biçimde okunur:

| | **Değer** (varsayılan) | **Maliyet** |
|---|---|---|
| Satır | Güncel değer, bugünkü ve toplam değişim | Toplam maliyet, maliyet payı %, ortalama maliyet ve **başa baş fiyatı** |
| Özet | Portföy kartı | Toplam maliyet ve maliyete göre değer farkı (₺ ve %) |
| Çubuk | — | Her varlık için maliyet (gri) ve bugünkü değer (kârda yeşil, zararda kırmızı) yan yana, aynı ölçekte |

- **Başa baş fiyatı** = maliyet ÷ (adet × bugünkü kur). ABD hissesinde dolar cinsinden,
  bugünkü Dolar/TL kuruyla hesaplanır; kur yükseldikçe başa baş fiyatı düşer.
- Satıra dokununca varlık detayı açılır. Tutarları gizle açıkken tutarlar ••••• olur, yüzdeler görünür.

### 6.7 Analiz Sekmesi

> 23 Aralık 2026 sadeleştirmesi: Ya Olsaydı? ile Performans'taki karşılaştırma grafiği tek
> bölümde birleşti (**Karşılaştır**). Alpha, Beta, Sharpe, Sortino, fazla getiri, "Beceri mi
> şans mı?", portföy sağlığı, korelasyon ve faktör analizi **kaldırıldı** (gelişmiş bölüme de
> taşınmadı): kişisel portföyde güvenilir okunmaları için gereken yıllarca veri çoğu kişide yok,
> okunuşları da karar vermeye yardım etmiyordu. Ayarlar › Hesaplama'daki risksiz faiz alanı da
> bu yüzden kalktı.

En üstte her zaman görünen bir **Performans Karnesi**, altında dört bölüm vardır:
**Karşılaştır**, **Performans**, **Dağılım** ve **Davranış**.

#### Performans Karnesi

Üç temel ölçü tek bakışta görünür. Her birine dokununca sade Türkçe bir açıklama, güncel
değer ve hesap formülü açılır.

| Ölçü | Ne anlatır |
|---|---|
| **Bugün** | Dünkü kapanışa göre bugünkü değişim (₺ ve %) |
| **TWR** (zaman ağırlıklı getiri) | Para yatırıp çekmenin etkisi çıkarılmış getiri. Seçimlerinizin başarısını ölçer, fon ve endekslerle adil karşılaştırma sağlar |
| **XIRR** (yıllık para ağırlıklı getiri) | Paranızın ne zaman girip çıktığını hesaba katan, cebinize giren gerçek yıllık getiri. Excel XIRR ile aynı |

BIST 100 gibi ölçütlerle karşılaştırma karnede değil, Karşılaştır bölümündedir.

#### Karşılaştır (eski Ya Olsaydı? + Performans karşılaştırması)

Cevapladığı soru: **"Portföyüme yatırdığım her parayı, aynı tarihlerde ve aynı tutarlarda
başka bir yatırım aracına yatırsaydım bugün ne kadarım olurdu?"**

```
┌──────────────────────────────────────┐
│ PERFORMANS KARNESİ                   │
│ Bugün +%0,87  TWR +%28,2  XIRR +%16,8│
│                                      │
│ [Karşılaştır] Performans Dağılım Dav.│
│                                      │
│ Aynı parayı başka yere yatırsaydın?  │
│ Para birimi  [₺ TL]  $ Dolar         │
│ Karşılaştır  [Giriş/çıkış] Alım/satım│
│ Mevduat      yıllık net %40          │
│                                      │
│ GRAFİKTE ●●● 3 seçili   12 seçenek ▾ │
│ 1H 1A 3A 6A YB 1Y [Tümü] 📅          │
│ [₺ Değer]  % Getiri                  │
│ ╭──────────────────────────╮         │
│ │  ╱‾‾╲   ╱‾‾ Portföy      │ 1,5 Mn  │
│ │ ╱    ╲_╱  ‾ Altın        │ 1 Mn    │
│ │╱─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ │ 500 B   │
│ ╰──────────────────────────╯         │
│ - - Net yatırılan · dokun ve kaydır  │
│                                      │
│ ▾ LİG TABLOSU  Başlangıçtan beri ·   │
│                bugünkü değer         │
│ 🥇 Bitcoin      ₺1.588.709 ▲₺153.424 │
│ 🥈 Gram Altın   ₺1.519.078  ▲₺83.793 │
│ ...                                  │
│ ✦ 12 seçenekten 9'unu geride bıraktın│
└──────────────────────────────────────┘
```

- **Tek dönem:** Dönem düğmeleri (1H, 1A, 3A, 6A, YB, 1Y, Tümü ve takvimle tarih seç) grafiği,
  lig tablosunu ve özeti birlikte değiştirir.
- **₺ Değer:** aynı para akışlarıyla her seçeneğin değeri ve net yatırılan para çizgisi.
- **% Getiri:** aynı başlangıçtan yüzde trend. Portföy zaman ağırlıklı getiriyle (TWR, para
  giriş-çıkışlarından arındırılmış), ölçütler fiyat değişimiyle çizilir. Altında dönemin
  getirisi ve portföye göre **fark** (puan) tablosu, büyükten küçüğe.
- **Grafikte** paneli açılır kapanır; en fazla 6 seri seçilir, seçim saklanır.
  **Enstrüman ekle** ile herhangi bir hisse, coin, fon veya döviz eklenir.

**Grafik (profesyonel karşılaştırma grafiği):**

| Özellik | Açıklama |
|---|---|
| **Dokun ve kaydır** | Dikey imleç çıkar. Bilgi kutusunda o tarih ve görünen her serinin değeri büyükten küçüğe sıralı listelenir. Her tarih geçişinde hafif titreşim verilir |
| **₺ Değer / % Getiri** | Değer modunda tutarlar ve net yatırılan para çizgisi gösterilir. Getiri modunda seriler 0 çizgisine göre yüzde olarak karşılaştırılır. Seçilen dönemin başına göre yeniden hesaplanır, para girişleri dikkate alınır |
| **Dönem** | 1G, 1H, 1A, 3A, 6A, YB, 1Y, Tümü |
| **Seri seçimi** | 13 seçenek (ve kullanıcının eklediği enstrümanlar) içinden en fazla 6'sı aynı anda gösterilir. Portföyüm her zaman görünür ve kalın çizgiyle, altında yumuşak dolguyla çizilir |
| **Eksenler** | Sağda yuvarlak değerli fiyat ekseni (veriye sıkı oturan aralık), altta tarih ekseni, ince kesikli ızgara |
| **Renkler** | Her ölçütün sabit bir rengi vardır. Örneğin Gram Altın her grafikte aynı altın rengindedir. Açık temada daha koyu tonlar kullanılır |

**Ölçütler (13 seçenek):**

| Ölçüt | Açıklama |
|---|---|
| BIST 100 / BIST 30 | XU100 / XU030 endeksleri |
| Gram Altın / Gram Gümüş | Ons fiyatı × USD/TRY ÷ 31,1035 |
| S&P 500, Nasdaq 100, Russell 2000 | ABD endeksleri (₺'ye çevrilmiş) |
| Bitcoin | BTC (₺'ye çevrilmiş) |
| Dolar/TL, Euro/TL | Parayı dövize çevirip bekletmek |
| TÜFE | Paranın alım gücünü koruması için gereken değer |
| Mevduat | Kullanıcının girdiği yıllık faiz oranıyla |

**Lig tablosu (22 Aralık 2026):**

| Özellik | Açıklama |
|---|---|
| **Aç / kapat** | Başlığa dokununca kart kapanır; kapalıyken tek satırda dönem ve sıran görünür ("Son 1 ay · 13 seçenekte 4. sıradasın · 🥇 Gram Altın") |
| **Dönem** | 23 Aralık 2026'dan beri kartın kendi dönem seçicisi yok; Karşılaştır'ın dönem düğmelerini izler (tarih seç dahil). Seçilen tarih ilk kayıttan önceyse ilk kayıt kullanılır |
| **Sıralama** | Tümü (ve ilk kayıttan önceki tarih) için bugünkü değer; diğer dönemlerde dönem içinde kazanılan tutar (dönemdeki para giriş-çıkışları çıkarılarak) |
| **Enstrüman ekle (＋)** | Herhangi bir hisse, coin, fon veya döviz aranıp eklenir. Eklenen enstrüman 12 ölçüt gibi işler: aynı tarihlerde aynı tutarlar ona yatırılmış sayılır, dövizli olanlar her günün kuruyla TL'ye çevrilir. Grafik seçiminde ve lig tablosunda görünür; aynı panelden çıkarılır. Geçmiş fiyatı ilk kayıt gününden indirilir |
| **Özet** | Özet cümleleri lig tablosunun dönemini izler |

**Ayarlar (Karşılaştır kartının başında):**

- **Para birimi:** TL veya USD. USD seçilince tüm akışlar dolar bazında simüle edilir.
- **Karşılaştırma bazı:** *Para giriş/çıkışları* (varsayılan) veya *alım/satım tutarları*.
- **Temettü dahil:** Mümkün olan ölçütlerde temettü dahil (toplam getiri) seri kullanılır.

#### Performans

| Bölüm | İçerik |
|---|---|
| **Risk ve getiri** | Volatilite (yıllık), maksimum düşüş, en iyi ay, en kötü ay ve **risk seviyesi 1–7** (renkli ölçek; UCITS SRRI bantları). Hepsi dokununca açıklanır |
| **Düşüş grafiği** | Zirveden uzaklık (%) zaman içinde |
| **En çok kazandıran ve kaybettiren** | Varlık başına toplam K/Z (gerçekleşmemiş + gerçekleşen + net temettü) ve net K/Z'nin nereden geldiği |
| **Aylık getiri haritası** | Yıl × ay ızgarası. Yeşil kazanç, kırmızı kayıp, renk koyuluğu hareketin büyüklüğü; aya dokununca o ayın dökümü |

#### Dağılım

Sırasıyla: **Yatırım planı** kartı (planına göre dağılım ve sapma; plan yoksa plana giden
kart), **ısı haritası** (kutu = ağırlık, renk = bugünkü veya toplam değişim), **piyasa**,
**para birimi**, **sektör** ve **yoğunlaşma** (en büyük, ilk 3, ilk 5, etkin pozisyon sayısı).

### 6.8 Ayarlar

| Grup | Ayarlar |
|---|---|
| **Görünüm** | Tema: Okyanus, Gece, Gün, Kraliyet veya Sistem (otomatik açık/koyu). Yükseliş/düşüş renkleri: yeşil/kırmızı veya renk körü dostu mavi/turuncu. Sparkline göster. Kompakt liste. Varsayılan grafik aralığı |
| **Para Birimi ve Biçim** | Ana para birimi (₺ veya $; yapıldı: Görünüm › Para birimi, §6.16). İkincil para birimini satırlarda göster. Kripto fiyat birimi ($ veya ₺). Büyük sayıları kısalt (₺1,28 Mn) |
| **Portföyler** | Ekle, yeniden adlandır, renk ve simge seç, sırala, arşivle, sil. Varsayılan portföy |
| **Hesaplama** | Maliyet yöntemi: Ağırlıklı Ortalama / FIFO. Varsayılan komisyonlar (BIST ‰, ABD $ veya %, Kripto %). Otomatik para yatırma kaydı (açık/kapalı). Ana getiri göstergesi: Basit / TWR / XIRR. Mevduat faizi oranı (Analiz › Karşılaştır'daki Mevduat seçeneği). Risksiz faiz alanı 23 Aralık 2026'da kalktı |
| **Veri ve Bağlantı** | Fiyat yenileme: Canlı / 15 sn / 30 sn / 1 dk / Elle. Mobil veride canlı akış. Gelişmiş: veri kaynağı ve API anahtarları (EVDS, CoinGecko vb.). Önbelleği temizle |
| **Güvenlik ve Gizlilik** | Face ID / parmak izi kilidi. Otomatik kilit süresi (hemen / 1 dk / 5 dk). Uygulamayı tutarlar gizli aç. Ekran görüntüsünü engelle. Uygulama değiştiricide içeriği bulanıklaştır |
| **Haberler** | Portföy haberleri açık/kapalı. İngilizce haberler açık/kapalı (kapalı gelir). Kaynak başına anahtar (KAP, KAP fon, Bloomberg HT, AA, Cointelegraph Türkçe; İngilizce açıksa Yahoo Finance, CoinDesk, Cointelegraph, Decrypt). Rutin KAP bildirimlerini göster (§6.18) |
| **Bildirimler** | Bildirim izni. Varlık alarmları listesi (aç/kapat, sil). Portföy hareketi alarmı (%X, yön). Yeni KAP bildirimleri. Günün özeti ve saati (18:15 / 18:45 / 20:00 / 22:00). Deneme bildirimi (§6.20) |
| **Yedekleme** | Yedeği dışa aktar (JSON). Yedekten geri yükle. İşlemleri CSV olarak dışa aktar. Excel/CSV'den içe aktar (§6.26). Haftalık otomatik yedek (aç/kapat, şimdi yedekle, telefondaki yedekler: paylaş, geri yükle; §6.21). Kayıtları sil (çift onaylı; ayarlar ve planlar kalır) |
| **Sıfırlama** | **Her şeyi sıfırla:** uygulama ilk yüklendiği hale döner. Bütün portföyler ve kayıtlar, planlar ve hedefler, tüm ayarlar (tema, kilit, gizlilik, hesaplama), fiyat geçmişi ve izleme listesi silinir; hoş geldin ekranı açılır, boş Ana Portföy ve örnek portföy gelir. Önce yedek alma düğmesi, “SIFIRLA” yazarak onay, kilit açıksa parmak izi / ekran kilidi |
| **Hakkında** | Sürüm. Veri kaynakları ve gecikme bilgileri. Yasal uyarı. Gizlilik politikası. Lisanslar |

### 6.9 Para Yatır / Çek, Temettü Formları

- **Para Yatır / Çek:**
  - Alanlar: tutar, para birimi, tarih, hedef portföy, not.
  - Çekilen tutar nakitten düşer. Nakit yetersizse uyarı verilir.
- **Temettü:**
  - Alanlar: varlık, tarih, brüt tutar, stopaj (vergi kesintisi), net tutar (otomatik), para birimi ve kur.
  - Temettü portföy nakdine eklenir.
- **Bölünme / Bedelsiz:**
  - Alanlar: varlık, tarih, oran (ör. %100 bedelsiz = 1 hisseye 1 yeni hisse).
  - Adet artar, ortalama maliyet orantılı düşer, toplam maliyet değişmez.
  - Veri kaynağı bölünme tespit ederse uygulama şu öneriyi gösterir: *"THYAO için 15.06.2026 tarihli %100 bedelsiz tespit edildi. Uygulansın mı?"*

### 6.10 İlk Açılış ve Boş Durumlar

- **İlk açılış akışı** (3 adım):
  1. Hoş geldin
  2. Tema seçimi (canlı önizlemeyle)
  3. Ana para birimi ve ilk portföy adı

  Son adımda iki seçenek sunulur: **"İlk işlemimi ekle"** veya **"Örnek portföyle keşfet"**.
  Örnek veri tek dokunuşla silinebilir.
- **Boş durumlar:** Her ekranda açıklayıcı bir çizim ve tek bir ana eylem butonu bulunur.
  Örnek: Ya Olsaydı ekranında *"Karşılaştırma için en az bir para girişi gerekli."*
- **Yükleniyor durumları:** Boş ekran yerine iskelet (skeleton) parıltı animasyonu.
  Ekran her zaman önce cihazdaki önbellekten anında açılır, canlı veri arkadan gelir.

### 6.11 Kilit Ekranı

- Uygulama logosu, Face ID / parmak izi istemi ve yedek olarak cihaz şifresi.
- Arka plana alındığında uygulama içeriği bulanıklaştırılır. Bu sayede uygulama değiştiricide tutarlar görünmez.

### 6.12 Bilim Paketi: Davranış Aynası ve Bilim Rehberi

Amaç: dünyada bilimsel olarak test edilmiş yatırım bilgisini, kişinin **kendi portföyü üzerinde
ölçerek** göstermek. Hiçbir yerde al/sat önerisi yoktur. Formüller:
[02-HESAPLAMA-MOTORU.md §16](02-HESAPLAMA-MOTORU.md#16-bilim-paketi-11-kasım-2026).

> 23 Aralık 2026: "Beceri mi şans mı?" (PSR, MinTRL, alpha t), portföy sağlığı (risk katkısı,
> çeşitlendirme oranı), korelasyon matrisi ve Fama–French faktör analizi kaldırıldı; faktör
> verisi artık indirilmiyor, telefonda saklanan eski faktör satırları şema 8 ile silinir.
>
> 1 Ocak 2027: Davranış, beş uzun kart yerine **tek kartta dört soru** oldu; Bilim Rehberi 24
> bulgudan 14'e indi.

- **Analiz › Davranış:** dört soru, her biri tek satırda cevaplanır. Satıra dokununca kısa
  açıklama, rakamlar ve araştırma bağlantısı açılır; aynı anda tek soru açık kalır.

  | Soru | Kısa cevap örneği |
  |---|---|
  | Kârı erken mi satıyorsun? | Hayır · Evet · Belli değil, şans da olabilir |
  | Sattıkların sonra ne yaptı? | Bugün ₺4.200 daha ederdi · Satışın ₺900 korudu |
  | Zamanlaman işe yaradı mı? | Evet, +1,8 puan · Hayır, −2,0 puan · Pek fark etmedi |
  | Çok mu işlem yapıyorsun? | Az · Orta · Çok, masraf toplamıyla |

  Ölçülecek veri yoksa cevap “Henüz veri yetmiyor” olur. Tutarlar gizliyken cevaplarda para
  yazmaz. Sattıklarınla aldıklarının karşılaştırması ve son satışların listesi ikinci sorunun
  ayrıntısındadır. PGR, PLR, t ve XIRR gibi terimler ekranda geçmez.
- **Bilim Rehberi** (`/rehber`; Ayarlar › Yatırım Bilimi): yalnızca uygulamadaki bir ölçüme ya
  da kişinin planına bağlı **14 bulgu**. Her birinde bulgu, “Ne anlama geliyor?”, kanıt düzeyi
  (güçlü / orta / tartışmalı), tam kaynakça ve varsa “Portföyünde ölç” düğmesi bulunur.

### 6.13 Yatırım Planı ve Hedefler

- **Plan** (`/plan`; Analiz › Dağılım'daki “Yatırım planı” kartı ve Ayarlar):
  - Kişinin kendi yazdığı hedef dağılım (BIST / ABD / Kripto / Nakit), sapma bandı, tek pozisyon
    sınırı, risk profili, vade ve gözden geçirme takvimi.
  - Ekran şunları gösterir: plana uyum yüzdesi, bant dışı sınıflar, sınıf başına “plana göre fark”,
    yeni paranın satış yapmadan plana yaklaştıran dağılımı, sınırı aşan pozisyonlar ve gözden
    geçirme zamanı (“Yaptım” ile kapatılır).
  - Uygulama hedef ve varlık önermez; “Bugünkü dağılım” düğmesi başlangıç için mevcut dağılımı
    doldurur.
- **Hedefler** (`/plan/hedef`): ad, hedef tutar ve aylık ekleme bugünün lirasıyla, süre, varsayım
  profili (Temkinli / Dengeli / Büyüme / Özel). Sonuçlar:
  - Hedefe ulaşma olasılığı (4.000 senaryo).
  - Yelpaze grafiği: %10–%90 aralığı, orta senaryo ve hedef çizgisi.
  - Yatırılanın altında bitme olasılığı ve %80 olasılık için gereken aylık tutar.

### 6.14 BES ve TEFAS Fonları

- **Fonlar:** Varlık seçicide yeni **Fon** sekmesi. TEFAS'taki yaklaşık 1.080 yatırım fonu ve
  310 emeklilik fonu kod veya adla aranır. Her satırda tür, kategori, risk değeri ve 1 yıllık
  getiri yazar. Fon sayfasında **fon kartı** var: kategori, kategorideki sıra, 1–7 risk ölçeği,
  1 ay / 3 ay / 6 ay / yılbaşı / 1 / 3 / 5 yıl getiriler. Pay ve fiyat 6 ondalık.
- **BES portföyü:** Ayarlar › Portföyler › *BES portföyü ekle*.
  - **Sözleşme:** şirket, başlangıç, doğum tarihi, aylık katkı, fon dağılımı (TEFAS emeklilik fonları).
  - **Bakiyeyle başla:** fon başına pay adedi, ödenen toplam katkı, devlet katkısı bakiyesi.
- **BES ekranı** (`/bes`; ana ekrandaki BES kartından):
  - Toplam birikim; katkı payı birikimi (ödenen ve getiri); devlet katkısı (bugün hak edilen %);
    bu yılki fon değişimi (x/12).
  - Katkı payı ekle (dağılıma göre fonlara bölünür, önizlemeli), devlet katkısı bakiyesi, fon değiştir.
  - **Emekliliğe yol:** 3., 6., 10. yıl ve emeklilik günü; kalan süre; sonraki hak ediş.
  - **Fonlarım:** pay, değer, kâr, hedef dağılıma göre pay.
  - **Çıkarsam ne alırım?** Bugün, 10. yıl dolunca, emeklilikte: birikim, stopaj, hak edilen
    devlet katkısı, geri ödenecek kısım, eline geçen.

### 6.15 Döviz: Dolar ve Euro (20 Aralık 2026)

Döviz, bir hisse gibi alınıp satılan bir varlıktır. Miktar elindeki döviz, fiyatı TL kurudur.

- **Ekleme:** Al formunda varlık seçicinin **Döviz** sekmesi (ya da "dolar", "usd", "euro"
  araması). Form "Miktar (USD)" ve "Kur (1 USD kaç ₺)" sorar; seçilen günün kapanış kuru
  hazır gelir (4 ondalık). Miktar kuruşa kadar (2 ondalık). Otomatik komisyon yok.
- **Ana ekran:** Döviz kendi rengiyle (pembe) ayrı bir sınıf: dağılım çubuğunda, filtre
  çipinde ("Döviz"), portföy sekmesinin piyasa dökümünde. Satırda "$600 · ₺42,51"; varlık sayfasında kurlar 4 ondalık.
- **Varlık sayfası:** Miktar ($600,00), ortalama alış kuru, başa baş kur; kâr/zarar ve
  gerçekleşen kâr diğer varlıklardaki gibi.
- **Dağılım › Para birimi:** Elindeki dolar **ABD doları** diliminde, euro ayrı **Euro**
  diliminde sayılır (değeri kurla birlikte hareket eder).
- **Yatırım planı:** Yeni **Döviz** sınıfı. Önceden yazılmış planlarda hedefi 0 sayılır.
- **Temettü ve bölünme** formları dövizi listelemez.
- **Örnek portföy:** Kendi kurgusal dolarını (USD/TL) alıp satabilir.

### 6.16 Dolar Bazında Gösterim (20 Aralık 2026)

Ana kartta "TOPLAM DEĞER" satırının sağında **₺ / $** anahtarı (Ayarlar › Görünüm › Para
birimi ile aynı ayar; son seçim hatırlanır).

- **$ seçilince** toplam değer, bugünkü değişim, grafik (Değer, K/Z, Getiri %; 1G ve 1H
  dahil), dönem özeti, canlı bütçe ve varlık satırlarının tutarları dolar olur. Her gün kendi
  kuruyla çevrilir; maliyetler alış günündeki kurla. Böylece "TL'de kârdayım ama dolarda?"
  sorusu doğrudan cevaplanır.
- **Bütçe dökümü** bir satır kazanır: **Nakitte kur etkisi** (TL nakdin dolara karşı kaybı
  ya da kazancı). Kalemler toplamı yine Net K/Z'dir.
- Satırın alt yazısındaki birim fiyat varlığın kendi para biriminde kalır (THYAO ₺, AAPL $).
- **TL kalanlar:** BES portföyü, işlem geçmişi ve kayıt ayrıntıları, varlık sayfası, Analiz
  (orada "Ya Olsaydı?" kendi TL/USD seçimini taşır).
- Dolar kuru olmayan bir gün varsa anahtar görünmez.
- Hesap: [02 §20](02-HESAPLAMA-MOTORU.md#20-dolar-bazında-gösterim-20-aralık-2026).

### 6.17 Tam Ekran Grafik (20 Aralık 2026)

Ana karttaki ve varlık sayfasındaki **genişlet** düğmesiyle açılır. Önizleme:
[onizleme/grafik](onizleme/grafik/) (12–20; çizim ve saatlik mumlar 21–27; alt panel ve
göstergeler 28–35; eksenler, imleç ayarları, alışlar ve çizim paneli 36–42; MATEA 43–44; oynak hareket, panel ayırıcısı ve çizim kalınlığı 45–48; lejant düğmeleri 49–50; yana açılan lejant menüsü ve yatay çizgiler 54–56).

- **Hareketler:** Tek parmakla geçmişe kaydır, iki parmakla yakınlaştır, basılı tutarak oku,
  çift dokunarak hepsini gör. **Cetvel** açıkken tek parmak iki nokta arasını ölçer.
- **Eksenleri sürükleme (22 Aralık 2026):** Sağdaki değer eksenini **yukarı** sürüklemek
  ölçeği açar (hareketler daha uzun görünür), **aşağı** sürüklemek sıkıştırır; gösterge
  panellerinin eksenleri de ayrı ayrı sürüklenir. Alttaki zaman eksenini **sağa** sürüklemek
  daha çok mum sığdırır, **sola** sürüklemek mumları açar (sağ kenar yerinde kalır; yön 1 Ocak
  2027'de kullanıcının isteğiyle ters çevrildi). Eksene
  **çift dokunmak** o panelin otomatik ölçeğine döner; grafiğin içine çift dokunmak her şeyi
  sıfırlar. Açılmış ölçek pencereyle birlikte kaymaya devam eder.
- **Grafik hareketi: Sabit / Oynak (22 Aralık 2026):** Grafik ayarlarından seçilir, bütün
  panellere birlikte uygulanır ve hatırlanır. **Sabit** (varsayılan): tek parmak yalnızca sağa
  sola kaydırır, her panel dikeyde kendi verisine oturur. **Oynak**: tek parmak mumları sağa
  sola **ve yukarı aşağı** taşır; parmağın altındaki panel (ana grafik ya da alttaki bir
  gösterge) ayrı kayar ve bırakıldığı yerde kalır. Panele çift dokunmak (ya da değer eksenine
  çift dokunmak) onu yeniden ortalar. Sabit'e dönmek bütün kaydırmaları sıfırlar.
- **Panel ayırıcısı:** Ana grafikle alttaki gösterge arasındaki (ya da iki gösterge arasındaki)
  kısa çizgili boşluk tutulup **yukarı aşağı** çekilince iki panelin yüksekliği değişir; her
  panel en az 36 piksel kalır. Yükseklikler gösterge türüne göre hatırlanır; Grafik
  ayarlarındaki **Panel yüksekliklerini sıfırla** varsayılana döner.
- **Üst bilgi:** Seçim yokken görünen dönemin değişimi (gün sayısı, en derin düşüş). Basılı
  tutunca o noktanın değeri, pencere başından değişimi; mumda açılış, en yüksek, en düşük,
  kapanış. Üst bilgiye ya da sağdaki ⌃ düğmesine dokunmak onu **tek satıra indirir**: yalnızca
  ad, fiyat ve değişim rozetleri kalır, tarih, açıklama satırı ve lejant gizlenir; ⌄ geri açar
  (hatırlanır).
- **Grafik ayarları (⚙ başlıkta):** Grafik hareketi (Sabit / Oynak), panel yüksekliklerini
  sıfırlama ve artı imlecinin çizgisi (kısa kesik, uzun kesik, noktalı,
  düz), kalınlığı (ince, orta, kalın), kesişim noktası (yok, küçük, orta, büyük; varsayılan
  küçük) ve rengi (otomatik ya da 5 renk); canlı önizlemeli. Bütün tam ekran grafiklerde
  geçerlidir ve hatırlanır.
- **Tüm geçmiş (22 Aralık 2026):** Bir varlığın tam ekran grafiği ilk açıldığında geçmişi,
  kaynakların verebildiği **en eski güne kadar** bir kez indirilir (dolar varlıklarında Dolar/TL
  kuru da), sonra yalnızca son günler yenilenir. İlk kaynak daha eskiye gitmiyorsa önceki günler
  daha eskiye ulaşan kaynaktan tamamlanır; iki kaynağın fiyatı birleştikleri günde %8'den fazla
  ayrışırsa eski kısım eklenmez. Beklenen (kaynakların bilinen başlangıçları, canlı denenmedi):
  BTC Binance'ten Ağustos 2017'den, öncesi Yahoo'dan (Eylül 2014'ten); BIST hisseleri ve ABD hisseleri Yahoo'dan (borsadaki ilk günlerine kadar);
  TEFAS fonları 5 yıl (TEFAS'ın verdiği kadar). **BIST 100 ve Dolar/TL (23 Aralık 2026):**
  Yahoo daha geç başlıyorsa önceki günler İş Yatırım'dan **Ocak 1997'ye kadar** tamamlanır
  (canlı denendi: 1997'de satır var, 1995'te yok). Yahoo bir TL endeksini 27 Temmuz 2020'deki
  iki sıfır atılmasından önce eski puanla verirse o günler 100'e bölünür. Daha önce tüm geçmişi
  indirilmiş varlıklar bir kez daha istenir; yalnızca eldekinden eski günler eklenir.
- **TL / USD (23 Aralık 2026):** Türk hisseleri, BIST 100 ve BIST 30'un tam ekran grafiğinin
  üstünde **TL · USD** seçimi. USD'de her günün fiyatları (açılış, yüksek, düşük, kapanış) o
  günün Dolar/TL kapanışına (tatilde bir önceki güne) bölünür; bugün canlı kurla. Saatlik mumlar
  kendi günlerinin kuruyla. Göstergeler dolar serisinden hesaplanır. Alış ve satış işaretleri
  kendi günlerinin kuruyla dolara çevrilir; ortalama maliyet çizgisi (TL'dir) ve çizimler (TL
  fiyatlarına bağlıdır) dolar görünümünde gösterilmez. Seçim hatırlanır. Ucuzluk her iki
  görünümde de aynıdır (BIST'i zaten dolarla okur).
- **Portföy:** Değer / K/Z / Getiri % ve ₺ / $ ana kartla aynı ayardır. Aralıklar 1G…Tümü;
  pencere seçilen aralıkta açılır, daha eskiye kaydırılabilir (1H dahil). 1A, ve kayıtlar 45
  günden yeniyken uzun aralıklar da, saatlik noktalarla çizilir. Ana karttaki 1H'de ‹ › ile
  önceki haftalara bakılır. Hesap: [02 §18.8](02-HESAPLAMA-MOTORU.md#188-gün-içi-1g-ve-1h).
- **Son fiyat:** Eksende renkli kutu ve grafik boyunca soluk, kısa kesik bir çizgi (nokta yok).
  Varlık grafiğinde **kutuya dokunmak** mumun kapanışına kalan süreyi altında gösterir, tekrar
  dokunmak gizler (25 Aralık 2026).
- **Alt panel (21 Aralık 2026):** Üstte aralıklar, altında büyük düğmeler: **Görünüm** (Çizgi /
  Alan / Mum ve mum süresi), **Ölçek** (Doğrusal / Log / %), **Gösterge** (açık olanların
  sayısıyla), **Favoriler**, **Cetvel**, **Çiz** (varlıkta). Görünüm, Ölçek ve Favoriler
  seçeneklerini düğmelerin üstünde açılan bir kartta gösterir; aynı düğme kapatır. Sağdaki ⌄
  düğmesi paneli yalnızca aralık satırına indirir, grafik büyür; ⌃ geri açar (hatırlanır).
  Değer modunda mum yoktur (para girişi yükseliş gibi görünürdü). Gün içinde mum yoktur.
- **Göstergeler** (§6.17.2): 29 gösterge, gruplu sayfa, arama, favoriler, ayarlar. Getiri
  modunda **karşılaştır**: BIST 100, altın, enflasyon, döviz… (aynı gün %0'dan). Değer modunda
  **hedef çizgisi** (ilk hedef). Bunlar gösterge sayfasının altındadır.
- **Varlık:** Fiyat mumları (1 sa / 4 sa / Gün / Hafta / Ay), ortalama maliyet çizgisi,
  alış/satış/temettü rozetleri. **Maliyete dokunmak** (eksendeki *Maliyet* etiketi, çizginin
  kendisi ya da lejanttaki *Ortalama maliyet*) her alış ve satışı **tarihinde ve işlem
  fiyatında** grafikte gösterir: zaman eksenine inen soluk kesik çizgi, fiyatta nokta ve
  adetli etiket (*A 100*, *S 40*; gizli modda yalnızca *A* / *S*). Tekrar dokunmak gizler; fiyat varlığın kendi para biriminde (BTC → BTC/USDT, $).
  Saatlik ve 4 saatlik mumlar son 30 günü gösterir (aralıklar 1G / 1H / 1A); fonların gün içi
  fiyatı yoktur, günlük mumlar gösterilir. Varlık grafiğinde **çizim araçları** vardır (§6.17.1).
- **Döndürme:** Ekran telefonun yönünü izler; döndür düğmesi elle çevirir. Yatayda modlar
  başlığa, aralıklar ve düğmeler tek satıra geçer.
- Seçimler hatırlanır (portföy ve varlık için ayrı). Göstergeler ve karşılaştırmalar geçmişi
  anlatır; al-sat önerisi değildir.
- Hesap: [02 §18.9](02-HESAPLAMA-MOTORU.md#189-tam-ekran-grafik).

#### 6.17.1 Çizim Araçları (20 Aralık 2026)

Varlık grafiğinde alt paneldeki **Çiz** ile açılır. Önizleme: 21–27, 42.

**Çizim paneli (22 Aralık 2026):** Alt panelin yerine gelir. Beş araç alt panel düğmeleri
büyüklüğünde, simgeli ve adlı düğmelerdir (seçili olan renkli çerçeveli); üstteki satırda
**Mıknatıs**, **Sil (n)** ve **Bitti** tam boy haplardır. Yatay ekranda hepsi tek satırdır.
Seçili çizimin panelinde renklerin yanında **kalınlık** seçilir: ince, orta (varsayılan), kalın;
yatay, trend, kanal ve pozisyon çizgilerinin hepsine uygulanır, çizimle birlikte saklanır ve
yedeğe girer.

| Araç | Ne yapar | Okunanlar |
|---|---|---|
| **Yatay** | Bir fiyat seviyesi | Eksende fiyat; son fiyata uzaklık (%) |
| **Trend** | İki nokta arası çizgi; istenirse sağa uzar | Seçiliyken iki ucun fiyatı, değişim % ve mum sayısı |
| **Kanal** | Paralel iki çizgi, arası dolgulu, ortası kesik | Genişlik (% olarak) |
| **Uzun / Kısa** | Kullanıcının koyduğu giriş, hedef ve stop | R/K oranı, hedef ve stopun %'si ve tutarı (adetle), fiyatın önce hangisine ulaştığı ve kaç mumda |

- **Yerleştirme:** Araç seçilince grafiğe **dokunmak** çizimi okunaklı bir boyutta koyar;
  **sürüklemek** başlangıçtan bitişe çizer. Araç tek çizimden sonra bırakılır.
- **Mıknatıs** (varsayılan açık): parmak bir mumun açılış, en yüksek, en düşük ya da kapanışına
  yakınsa o fiyata yapışır.
- **Düzenleme:** Dokunmak çizimi seçer. Seçili çizimin tutamaçları sürüklenir, gövdesi
  sürüklenince bütün çizim taşınır. Sürüklerken tutamacın tarihi ve fiyatı eksende görünür.
- **Seçili çizim paneli:** Ad ve ölçüler; 5 renk; trend ve kanalda **sağa uzat**; pozisyonda
  **yönü çevir** (hedef ve stop girişe göre yansır, R/K aynı kalır) ve **adet** (ilk değer
  eldeki adet). Sil düğmesi; **GERİ AL** ile geri gelir. **Tümünü sil** de geri alınabilir.
- Çizimler **zamana ve fiyata** bağlıdır: yakınlaştırınca, kaydırınca, mum süresi değişince ya da
  ekran döndürülünce aynı yerde kalır. Her varlık için ayrı saklanır ve **yedeğe girer**.
- **Uzun / Kısa** pozisyonun ilk hedef ve stopu yalnızca tutup taşınabilsin diye görünen
  aralığın 2:1 oranında konur. Seviyeleri kullanıcı belirler; uygulama seviye önermez, yalnızca
  ölçer. Bu bir hesaplayıcıdır, al-sat tavsiyesi değildir.
- Hesap: [02 §18.10](02-HESAPLAMA-MOTORU.md#1810-çizim-araçları).


### 6.18 Portföy Haberleri (21 Aralık 2026)

Elindeki hisse, fon, coin, döviz ve altınla ilgili başlıklar uygulamaya kendiliğinden gelir.

- **Nerede:**
  - Ana ekranda varlıkların altında **Portföyünle ilgili haberler** kartı yer alır. Kartta son üç
    günün en fazla dört başlığı görünür; önce başlıkta adı geçenler, sonra özette geçenler.
  - Zil simgesi **Haberler** ekranını açar ve okunmamış haber varsa üzerinde nokta görünür. Bu
    ekranda son iki haftanın başlıkları güne göre sıralanır. Tümü, KAP bildirimleri ve varlık
    başına filtre çipleri vardır. Tümünü okundu say düğmesi ve aşağı çekerek yenileme de buradadır.
  - Varlık detayında **Haberler** bölümü o varlığın son üç başlığını gösterir.
  - Ayarlar › Haberler: haberleri açıp kapatma, kaynak başına anahtar ve rutin KAP bildirimleri.
- **Kaynaklar (varlık sınıfı başına 2–3):**
  - BIST hisseleri: KAP (resmi bildirimler), Bloomberg HT, AA Ekonomi.
  - Fonlar ve BES: KAP fon bildirimleri.
  - ABD hisseleri ve ETF'ler: Yahoo Finance (sembol başına), Bloomberg HT, AA.
  - Kripto: CoinDesk, Cointelegraph, Decrypt.
  - Döviz ve altın: Bloomberg HT, AA.
- **Ne zaman:** Uygulama açılınca, ekrana geri dönülünce ve açık kaldıkça 3 saatte bir taranır.
  Yeni bir varlık eklenince hemen taranır. İlk taramada KAP'ın son bir haftası okunur.
- **Nasıl eşleşir:**
  - KAP bildirimi hisse ya da fon koduyla gelir; eşleşmesi kesindir.
  - Haber sitelerinde varlık sembolüyle (THYAO), adıyla (Türk Hava Yolları) ve bilinen kısa
    adıyla (THY, Garanti BBVA, Ether) aranır. Türkçe ekler tanınır (Aselsan'dan, Altında).
  - Başka anlamı olan kısa semboller (ONE, SOL gibi) yalnızca uygun kaynakta sayılır. Daha
    uzun başka bir ad kazanır: "Bitcoin Cash" Bitcoin sayılmaz.
  - Dolar ve altın yalnızca başlıkta kur ya da fiyat olarak geçince sayılır; "26 milyar dolara"
    gibi tutarlar sayılmaz.
  - Aynı haber birden fazla sitede çıkmışsa tek satırda gösterilir: "CoinDesk +1".
- **İlkeler:**
  - Yalnızca başlık, kaynak, saat ve bağlantı saklanır; haber metni kopyalanmaz. Habere
    dokununca kaynağında açılır.
  - Haberlere olumlu ya da olumsuz etiket konmaz, yorum yapılmaz, al-sat önerisi verilmez.
    Her listede şu not yer alır: "Başlıklar kaynak sitelerden otomatik olarak varlıklarınla
    eşleştirilir; yorum içermez ve yatırım tavsiyesi değildir."
  - Telefon kaynakları kendisi okur; araya sunucu girmez ve portföy bilgisi hiçbir yere
    gönderilmez. Yahoo'ya yalnızca ABD sembolü sorulur.
  - Rutin KAP bildirimleri (haftalık rapor, repo, portföy dağılım raporu vb.) varsayılan olarak
    gizlidir.
- **Sınırlar:**
  - Uygulama kapalıyken yalnız KAP taranır, o da "Yeni KAP bildirimleri" açıksa (§6.20).
  - Web önizlemesinde tarayıcı bu sitelere bağlanamaz (CORS). Orada "Örnek" etiketli örnek
    başlıklar görünür.
- Önizleme: [onizleme/haberler](onizleme/haberler/). Teknik ayrıntı: [03 §6.10](03-TEKNIK-MIMARI.md#610-haber-kaynakları-21-aralık-2026).

---


### 6.19 İzleme Listesi (22 Aralık 2026)

Elde tutulmayan ama takip edilen enstrümanlar. Alt barın ikinci sekmesidir, tek dokunuşla açılır.

```
┌──────────────────────────────────────┐
│ İzleme                     [⊞] [🔍]  │
│ ● Son güncelleme 11:02 · BIST 15 dk  │
│ ┌──────────────────────────────────┐ │
│ │ XU  BIST 100     ╱╲╱  11.480,00  │ │
│ │     Açık · 11:02        ▲%0,68   │ │
│ │ $   Dolar/TL     ╲╱╲   50,1000   │ │
│ │ ⌄ KRİPTO · 2              [+] [⋯]│ │
│ │ SO  Solana       ╲╱╲   $239,00   │ │
│ │     +%4,1 · eklendi 3 Ara ▲%0,89 │ │
│ │ › BANKALAR · 3            [+] [⋯]│ │
│ │   (basılı tut, sürükle: sırala)  │ │
│ └──────────────────────────────────┘ │
│ [+ Sembol ekle]  [⊞ Grup başlığı]    │
│                                      │
│ İZLEDİKLERİNLE İLGİLİ HABERLER  Tümü │
│ ...                                  │
└──────────────────────────────────────┘
```

| Özellik | Açıklama |
|---|**Klavye (23 Aralık 2026):** Yazı alanına dokununca açılan klavye alanı kapatmaz. Formlarda
sayfa, odaktaki alan klavyenin üstünde kalacak kadar kayar ve alttaki kaydet düğmesi klavyeyle
birlikte yükselir. Alt sayfalar (İzleme'de sembol arama, hızlı işlem vb.) klavye yüksekliği
kadar yukarı itilir.

---|
| **Arama** | Sağ üstteki 🔍 ya da bir grubun **+** düğmesi: BIST, ABD hisseleri, kripto, fonlar, döviz, altın ve endeksler (internetsiz çalışan katalog). Gruptan açılınca sembol o gruba eklenir |
| **Gruplar** | TradingView'deki bölümler gibi başlıklar: ekle, yeniden adlandır, yukarı/aşağı taşı, sil (içindekiler listenin başına geçer). Başlığa dokununca grup açılır/kapanır, kapalı durum saklanır. Grupsuz semboller listenin başında durur |
| **Satır** | Ad, eklendiğinden beri değişim (ya da piyasa durumu), 30 günlük mini grafik, fiyat ve günün değişimi |
| **Basılı tut ve sürükle** | Satır kalkar ve parmağı izler; diğerleri kayarak yer açar, her yer değişiminde hafif titreşim. Başka bir grubun başlığının altına bırakılınca o gruba geçer (boş gruba da). **Grup başlığı** sürüklenince grup, içindeki sembollerle birlikte taşınır; gruplar grupsuz sembollerin üstüne çıkmaz. Ekranın üst/alt kenarına doğru sürüklenince liste kendiliğinden kayar (yalnızca sürüklenen yöne; 23 Aralık 2026). Sürükleme sırasında listenin kendi kaydırması (parmak kalkarken Android'in başlattığı savrulma) geri alınır; satır parmağın olduğu yere yerleşir, en üste ya da en alta kaçmaz. Satır başka bir satırın üstünden geçer geçmez o satır 0,14 saniyede kayıp aralık açar (23 Aralık 2026: önceden her parmak hareketinde animasyon baştan başladığından aralık ancak parmak durunca açılıyordu). Sürüklenen satır hafif saydamdır, altında açılan yer görünür; kendiliğinden kayma listenin başı ya da sonu görününce durur, altındaki haberlere geçmez (2 Ocak 2027: satır yükseklikleri telefonda kayboluyor, hiç yer açılmıyordu; web önizlemesinde görünmüyordu). Bırakınca yeni sıra hemen görünür ve kaydedilir |
| **Basılı tut ve bırak** (oynatmadan) | Sembolde: grafiği aç, gruba taşı, yukarı/aşağı taşı, Al, listeden çıkar. Grup başlığında: yeniden adlandır, yukarı/aşağı taşı, sil |
| **Dokun** | Varlık detayı açılır. Grafikte **izleme işareti** görünür |
| **Haberler** | Listenin altında izlenen enstrümanlarla ilgili başlıklar (Portföy'deki haber kartının aynısı; [6.18](#618-portföy-haberleri-21-aralık-2026)). İzlenen semboller de günlük haber taramasına girer. Haberler ekranında **Portföy** ve **İzleme** süzgeçleri vardır |

**İzleme işareti.** Bir sembol listeye eklendiği an, o anki fiyatıyla kaydedilir (fiyat henüz
yoksa ilk fiyat gelince doldurulur). Grafikte bu nokta **soluk bir artı (+)** ve yanında küçük
"İzleme" yazısıyla, zamanına ve fiyatına oturur:

- Varlık detayındaki grafikte işaret sabittir ("+ izlemeye alındı" açıklamasıyla).
- Tam ekran grafikte artıya dokununca seçilir: belirginleşir, fiyatından kesikli bir çizgi
  geçer, "İzlemeye alındı · %x" etiketi ve fiyat ekseninde fiyatı çıkar; altta tarih, fiyat ve
  o günden beri değişim yazar. Artı sürüklenerek **tarihi ve fiyatı değiştirilebilir**
  (mıknatıs açıksa mumun açılış/yüksek/düşük/kapanışına yapışır). Yeni yer kaydedilir;
  listedeki "eklendi" yüzdesi de buna göre hesaplanır.
- İşaret çizimlerden ayrı tutulur: "Tümünü sil" onu silmez.

İzlenen sembollerin bir yıllık günlük geçmişi (işaret daha eskiyse ondan bir ay öncesinden
başlayarak) indirilir.

### 6.20 Alarm ve Bildirimler (23 Aralık 2026)

Önizleme: `docs/onizleme/alarm/` (alarm kurma, grafikte alarm çizgisi, sürükleme, ayar ekranı).

**Ne bildirir?**

| Tür | Nerede kurulur | Ne zaman çalar |
|---|---|---|
| **Fiyat seviyesi** | Varlık sayfasındaki zil, tam ekran grafikteki "Alarm" düğmesi | Fiyat seviyeye gelince. Seviye şu anki fiyatın üstündeyse yükselişte, altındaysa düşüşte |
| **Günlük hareket (varlık)** | Aynı yer, "Günlük hareket" sekmesi | Bugünkü değişim dünkü kapanışa göre %X'i geçince (yükseliş / düşüş / ikisi de) |
| **Portföy hareketi** | Ayarlar › Bildirimler | Portföyün bugünkü değişimi %X'i geçince |
| **Yeni KAP bildirimi** | Ayarlar › Bildirimler | Sahip olunan ya da izlenen hisse ve fonlar için yeni KAP bildirimi gelince (rutinler, Haberler ayarı açıksa) |
| **Günün özeti** | Ayarlar › Bildirimler, saat seçimi | Hafta içi seçilen saatten sonraki ilk denetimde: portföyün günlük değişimi, en iyi ve en zayıf varlık |

- Bir alarm bir günde en çok bir kez çalar. "Her gün tekrarla" kapalıysa çaldıktan sonra kapanır;
  açıksa ertesi gün yeniden bekler. Günlük hareket alarmları her gün tekrarlar.
- Bildirime dokununca ilgili ekran açılır (varlık, Portföy, Haberler).
- Tutarları gizle açıksa bildirimlerde tutar yazmaz, yalnız yüzde yazar.
- Örnek portföyün varlıklarına alarm kurulmaz (fiyatları gerçek değildir).

**Grafikte alarm çizgisi**

- Tam ekran grafikte her açık fiyat alarmı kesikli turuncu yatay çizgi olarak görünür; solda
  "Alarm · %x" (şu anki fiyata uzaklık), fiyat ekseninde seviyesi yazar.
- Çizgiye dokununca seçilir; altta "Fiyat alarmı · seviye", hangi yönde çalacağı ve uzaklık,
  Sil düğmesi çıkar. Tutamaç yukarı aşağı sürüklenince seviye değişir ve kaydedilir; alarm
  yeniden kurulur. Çizgi çizimlerden ayrı tutulur: "Tümünü sil" alarmları silmez.
- Dolar görünümünde (TL / USD) alarm çizgileri gösterilmez; alarmlar varlığın kendi para
  birimindedir.

**Ne kadar sık denetlenir?**

- Uygulama açıkken her dakika ve uygulamaya her dönüşte, eldeki son fiyatlarla.
- Uygulama kapalıyken Android'in izin verdiği aralıklarla, yaklaşık **15 dakikada bir**: fiyatlar
  yenilenir, sonra alarmlar denetlenir. Pil tasarrufu ve Android'in kendi kuralları bu süreyi
  uzatabilir; bu yüzden alarm yaklaşıktır ve **emir yerine geçmez**. KAP en çok yarım saatte bir,
  07:00–23:00 arasında taranır.
- Arka plan görevi yalnız açık bir alarm, KAP ya da özet varken kayıtlıdır; hepsi kapanınca
  kaldırılır.
- Bildirim izni ilk alarm kurulurken istenir. İzin reddedildiyse Ayarlar › Bildirimler'de
  "Telefon ayarlarını aç" düğmesi çıkar.

### 6.21 Otomatik Yedek ve Şifreli Veritabanı (23 Aralık 2026)

Önizleme: `docs/onizleme/yedek/` (Veri ekranı, Portföy'deki hatırlatma, hoş geldin ekranında
bulunan yedek).

- **Şifreli kayıtlar:** Bütün kayıtlar AES-256 ile şifreli tutulur; anahtar telefonun güvenli
  kasasındadır ve telefondan çıkmaz. Önceki sürümden gelen kayıtlar ilk açılışta bir kez,
  satır satır doğrulanarak şifreli dosyaya taşınır. Ayarlar › Veri'nin üstündeki kart durumu yazar.
- **Haftalık yedek:** Haftada bir, yedek dosyasının aynısı telefona kaydedilir; son 4 hafta kalır.
  Ayarlar › Veri › Otomatik yedek: aç/kapat, "Şimdi telefona yedekle", telefondaki yedeklerin
  listesi (tarih, kayıt sayısı; Paylaş, Geri yükle). Kendi kaydı olmayan (yalnız örnek portföy)
  telefonda yedek yazılmaz.
- **Google yedeği:** Telefonun Google yedeği açıksa bu dosyalar da yedeklenir; veritabanı ve
  anahtarı yedeklenmez. Yeni telefonda uygulama kurulunca dosyalar geri gelirse hoş geldin ekranı
  "Önceki yedeğin bulundu · tarih · N portföy, M kayıt" kartıyla **Yedekten devam et** önerir.
- **Hatırlatma:** Telefon kaybolur ya da bozulursa telefondaki yedek de gider. Son 30 günde yedek
  telefon dışına alınmadıysa Portföy ekranında "Yedeğini telefon dışına al" kartı çıkar:
  **Yedekle** paylaşım menüsünü açar (Drive, e-posta), **Bir ay sonra** erteler.
- **Yedekte ne var:** portföyler, kayıtlar, varlıklar, ayarlar (tema, planlar, hedefler, çizimler),
  izleme listesi (grupları ve işaretleri), alarmlar ve Karşılaştır listesi. Fiyat geçmişi yok;
  yeniden indirilir.
- **Anahtar kaybolursa** (çok nadir): okunamayan dosya silinmez, kenara alınır; uygulama boş açılır
  ve "Önceki kayıtlar okunamadı" uyarısıyla telefondaki yedeklere götürür.

### 6.22 Temettü Önerisi ve Kâr Payı Takvimi (23 Aralık 2026)

Önizleme: `docs/onizleme/temettu/`.

- **Kaydedilmemiş temettü:** Kaynak bir hissede temettü bildiriyorsa, hak kullanım gününün
  başında (o gün açılıştan önce) elinde o hisse varsa ve kayıtlarında o tarihin 5 gün öncesi ile
  45 gün sonrası arasında temettü yoksa öneri çıkar: "TUPRS · 30.09.2026 temettüsü kayıtlarında
  yok · 750 adet × ₺6,7470 brüt = ₺5.060,21 · stopaj %15 ile net ≈ ₺4.301,18".
  - **Kaydet…** temettü formunu doldurulmuş açar: tarih (hak kullanım günü), brüt toplam ve
    stopaj. Kullanıcı kontrol edip **Temettüyü Kaydet**'e basmadıkça hiçbir şey yazılmaz. ABD
    hisselerinde ödeme günü genelde 2–5 hafta sonradır; tarih formda değiştirilebilir.
  - **Yoksay** öneriyi kalıcı gizler (yedekte de saklanır).
  - **Stopaj:** BIST'te kaynağın net tutarından çıkan oran (genelde %15, GYO'larda %0); ABD
    hisselerinde varsayılan %20 (Ayarlar'daki gibi formda değiştirilebilir).
- **Nerede görünür:** Portföy ekranında "N temettü kaydedilmemiş" kartı; varlık detayında o
  hissenin önerileri; Geçmiş › Nakit › **Temettü takvimi**.
- **Temettüler ekranı:** önce kaydedilmeyi bekleyenler (Tümünü yoksay), sonra **BIST kâr payı
  takvimi** ("Portföy ve izleme" / "Tüm BIST"): yaklaşan tarihler ve son 30 gün; her satırda
  gün, kod, şirket, hisse başı brüt ve net, son fiyata göre yaklaşık verim. Satıra dokununca
  varlık detayı açılır.
- **Dürüst sınırlar** (ekranda yazar): takvimde yalnızca tarihi kesinleşmiş dağıtımlar var;
  genel kurulun henüz onaylamadığı teklifler görünmez, onlar KAP'tan izlenir. ABD hisseleri için
  ileri tarihli takvim yok (kaynak yalnız geçmişi veriyor). Liste yatırım tavsiyesi değildir.
- Örnek portföyde öneri çıkmaz.

### 6.23 Fiziki Altın (23 Aralık 2026)

Elde tutulan gram altın ve Darphane altınları portföye eklenebilir; yeni **Altın** varlık sınıfı.

- **Nasıl eklenir:** İşlem Ekle › Varlık seç › **Altın** sekmesi: Gram Altın, Çeyrek, Yarım,
  Tam (Ziynet), Gremse, Ata Lira (Cumhuriyet) ve Gram Gümüş. Gram altın ve gümüş gramla,
  sikkeler adetle sayılır.
- **Fiyat:** Sikkeler gram altın fiyatından **has altın içeriğiyle** hesaplanır:
  gram fiyatı × brüt ağırlık × 22/24 (22 ayar, binde 916,6). Ağırlıklar: çeyrek 1,754 g,
  yarım 3,508 g, tam 7,016 g, gremse 17,54 g, Ata lira 7,216 g. Gram altının kaynağı
  Binance `PAXGTRY`, yedeği Yahoo `GC=F` × Dolar/TL (§6.8 tablosu).
- **Dürüst sınır** (formda yazar): kuyumcunun alış-satış farkı ve işçilik bu değere dahil
  değildir. Kuyumcu sikkeyi bu değerin biraz altında alır, üstünde satar. Bu yüzden formda
  önerilen fiyat yalnızca bir başlangıçtır; kullanıcı ödediği ya da aldığı tutarı yazar.
- **Sınıf:** Dağılımda, işlem filtresinde ve sektör kırılımında "Altın" (sektörde "Altın ve
  gümüş"). Yatırım planında da ayrı bir sınıftır (eski planlarda hedefi %0).

### 6.24 Vadeli Mevduat, Bono, Tahvil ve Eurobond (23 Aralık 2026)

"+" › **Mevduat / tahvil** ile eklenir; yeni **Sabit getiri** sınıfı (petrol rengi). Ödeme
alıştaki gibi portföy nakdinden ya da dışarıdan yeni parayla.

- **Vadeli mevduat:** ad, başlangıç günü, anapara, yıllık brüt faiz, vade (gün; 32/92/181/365
  kısayolu) ve stopaj (dekonttaki oran; oranlar vadeye göre değişip dönem dönem güncellendiği için
  uygulama oran uydurmaz). Faiz bankaların formülüyle her gün işler: anapara × faiz × gün / 36500,
  stopaj faizden düşülür, kuruşa yuvarlanır. Örnek: 100.000 TL, %45, 32 gün, %17,5 stopaj →
  brüt 3.945,21, stopaj 690,41, net 3.254,80. Günlük değişim bir günlük net faizdir.
- **Bono (iskontolu):** nominal, 100 nominal için alış fiyatı, vade günü, stopaj. Değer alış
  fiyatından vadede 100'e, alış fiyatının verdiği sabit getiriyle yürür:
  P × (100/P)^(geçen gün / vade gün). Formda yıllık getiri bileşik ve basit olarak yazar
  (82,15 ile 203 gün → %42,41 bileşik, %39,07 basit).
- **Tahvil / eurobond:** TL, USD ya da EUR; nominal, ödenen toplam (işlemiş faiz dahil, dekonttaki
  tutar), dövizliyse kur, isteğe bağlı vade. Fiyat kaynağı olmadığı için değer **elle
  güncellenir**: varlık detayında **Değeri güncelle** › gün ve bankanın gösterdiği pozisyon
  değeri. Kuponlar **Temettü / kupon** olarak kaydedilir (stopaj varsayılanı %0). Dövizlide
  kur etkisi hisselerdeki gibi ayrı gösterilir.
- **Varlık detayı:** sınıfa göre kart: mevduatta faiz, stopaj, dönem, bugüne kadar ve vadede net
  faiz, vadede toplam; bonoda alış fiyatı, getiri, bugünkü değer; tahvilde son değer ve vade.
  Vade dolunca **Nakde aktar** satış formunu tüm anaparayla açar (yeniden bağlanan mevduat yeni
  kayıt olarak eklenir). Alarm, izleme ve tam ekran grafik bu varlıklarda yoktur.
- **Listede** adıyla görünür: "₺100.000 anapara" ya da "2.000 nominal · 98,00".
- **Dürüst sınırlar** (ekranda yazar): mevduatı vadeden önce bozmak faizi kaybettirebilir; bono
  değeri vadeden önce satılırsa piyasa fiyatından farklı olabilir; tahvilin değeri kullanıcının
  girdiği kadar günceldir.
- Koşullar yedek dosyasına girer, fiyatlar onlardan yeniden hesaplanır.

### 6.25 Toplam Servet: Diğer Varlıklar ve Borçlar (23 Aralık 2026)

Portföyde izlenmeyen ama servete dahil olanlar için (ev, araba, borç verilen para, kredi):

- **Ayarlar › Toplam servet** (`/servet`): kalem eklenir, değiştirilir, silinir (silmek için ikinci
  dokunuş). Türler: Gayrimenkul, Araç, Alacak, Borç, Diğer. Her kalem: ad, değer (borçta kalan
  borç), para birimi (TL/USD/EUR), isteğe bağlı not.
- **Toplam servet = kendi portföylerin bugünkü değeri + diğer varlıklar − borçlar.** Örnek
  portföy sayılmaz. Dövizli kalemler son USD/TRY, EUR/TRY kapanışıyla TL'ye çevrilir; kur henüz
  yoksa kalem toplama girmez ve ekranda adıyla yazılır.
- **Portföy ekranında** "TOPLAM SERVET" kartı yalnız en az bir kalem girildiğinde görünür:
  toplam, portföyler, diğer varlıklar, borçlar. Gizlilik modunda tutarlar gizlenir.
- **Bilerek ayrı tutulur:** bu kalemler getiri, K/Z, dağılım, plan, alarm ve analizlere girmez;
  değerleri kullanıcının tahminidir ve fiyat kaynağı yoktur. Değeri 180 günden eski kalemin
  yanında "güncellemeyi düşün" yazar.
- Kalemler yedek dosyasına girer (`wealth`).

Önizleme: `docs/onizleme/servet/`.

### 6.26 İşlemleri İçe Aktarma (23 Aralık 2026)

Geçmişi elle tek tek girmemek için: **Ayarlar › Veri ve Yedekleme › İşlemleri içe aktar** (boş
portföy ekranında da "Excel / CSV'den aktar").

- **Dosya:** Excel (.xlsx) ya da CSV (`;`, `,` veya sekme; UTF-8, Türkçe Excel'in Windows-1254
  kodlaması, UTF-16). Eski `.xls` okunmaz (ekran .xlsx/CSV kaydetmeyi söyler). En çok 5 MB.
- **Sütunlar başlık adıyla bulunur**, sırası serbest; en az `Tarih` ve `İşlem`. Şablon
  ("Şablonu kaydet"): Tarih, Saat, İşlem, Varlık, Piyasa, Adet, Fiyat, Para birimi, Kur (TL),
  Komisyon, Tutar, Stopaj, Oran, Not. Örnek satırları içe alınmaz.
- **İşlem:** Alış, Satış, Para Yatırma, Para Çekme, Temettü, Hesap Ücreti, Bedelsiz/Bölünme.
  **Piyasa:** BIST, ABD, Kripto, Fon, Döviz, Altın; boşsa sembol tek bir piyasada bulunmalıdır.
  Sabit getiri içe aktarılmaz.
- **Kur:** dolar/euro varlıkta `Kur (TL)` boşsa o günün (en çok bir hafta önceki) kapanışı
  indirilir; bulunamazsa satır eklenmez. Para birimi TL yazılırsa fiyat ve komisyon o kurla
  varlığın parasına çevrilir. Komisyon boşsa 0 sayılır (oran uydurulmaz).
- **Uygulamanın kendi CSV dışa aktarımı** aynen geri okunur (otomatik kayıtlar atlanır, "nakdi
  çek" satışları korunur). Bunun için dışa aktarıma "Bölünme oranı" sütunu eklendi.
- **Eklemeden önce önizleme:** kaç kayıt, tarih aralığı, her satır yazılacağı rakamlarla.
  Okunamayan ya da defterle çelişen satırlar (eldekinden fazla satış, olmayan nakit) satır
  numarası ve nedeniyle listelenir, **eklenmez**. Portföyde zaten olan kayıtlar varsayılan olarak
  atlanır. Ekledikten sonra aynı ekrandan tümü **Geri al**ınabilir.
- BES ve örnek portföye içe aktarılmaz.

Önizleme: `docs/onizleme/ice-aktar/`.


### 6.27 Vergi Raporu (25 Aralık 2026)

Ayarlar › Veri ve Geçmiş › K/Z sekmesinden açılır. Yılın **ABD borsasındaki** hisse/ETF
satışları ve temettüleri için beyan hazırlığıdır; beyanname değildir, mali müşavire teyit
ettirilmesi ekranda yazar.

- Üstte beyan edilecek tutar, satış kazancı, brüt temettü, yurt dışında kesilen vergi ve
  (2025, 2026) resmî dilimlerle **tahmini** vergi, mahsup ve ödenecek tutar. Tahmin, başka
  beyan geliri olmadığını varsayar.
- Her eşleşen satış: alış/satış günü ve kuru, TL maliyet ve bedel, endeksleme, kazanç.
- Temettüler: brüt, kesilen vergi, kur; vergisi yazılmamışsa uyarı.
- **CSV olarak paylaş** (mali müşavir için).
- Tüm kendi portföyleri girer (her biri ayrı hesap gibi); örnek portföy ve BES girmez.
- Girmeyenler: BİST satışları, yatırım fonları, kripto, altın, döviz, sabit getiri.
- Kurlar ilk açılışta Merkez Bankası'ndan gün gün alınır (saniyede bir istek) ve saklanır.
  Bağlantı yoksa toplam gösterilmez, **Tekrar dene** çıkar.

Hesap ve kaynaklar: `docs/02-HESAPLAMA-MOTORU.md` §22.


### 6.28 Android Ana Ekran Widget'ı (25 Aralık 2026)

Ekleme: ana ekranda boş yere uzun bas › **Widget'lar** › Yatırım Takip. İki seçenek:

- **Portföy toplamı** (2×2): portföy adı, toplam değer, bugünkü değişim (tutar ve yüzde),
  son fiyatın saati.
- **Portföy ve varlıklar** (4×2): ek olarak en büyük 4 varlık ve günlük yüzdeleri (yeterince
  genişse değerleri de).

İkisi de elle büyütülüp küçültülebilir, **tek sıra yüksekliğine kadar** (1 Ocak 2027). Alçak
boyda yalnız rakamlar kalır (ad ve saat gizlenir); büyük boyda yazılar büyür; sığmadığında
değişim hapında yalnız yüzde yazar.

Kurallar:

- Portföy ekranında seçili portföy ve para birimi (₺/$) gösterilir.
- **Tutarları gizle** açıksa, "tutarlar gizli başlasın" seçiliyse ya da **uygulama kilidi**
  açıksa yalnız yüzdeler gösterilir; tutarlar çizime hiç girmez (ana ekran kilidin arkasında
  değildir).
- Görünüm uygulamanın ana kartıyla aynıdır: seçili temanın geçişli rengi, beyaz rakamlar,
  yön için ▲▼ (1 Ocak 2027'de beyaz zemin kaldırıldı). "Sistem" seçiliyse telefonun
  gece/gündüzünü izler.
- Uygulama açıkken rakamlar değiştikçe güncellenir. Kapalıyken Android yaklaşık 30 dakikada
  bir uyandırır (pil tasarrufunda gecikebilir): önce kayıtlı fiyatlarla çizer, sonra güncel
  fiyatı çeker. Bu yüzden fiyatın saati widget'ta yazar.
- Dokununca uygulama açılır.

Kod: `src/widget/`, `src/data/service/widget.ts`, `src/data/view/widgetView.ts`; kitaplık
`react-native-android-widget`. Önizleme görselleri (`assets/images/widget-*.png`) örnek
rakamlıdır.


## 7. Grafik Tasarımı

Uygulamanın imza öğesi, bakiye grafiğidir. Hedef: Robinhood ve Revolut akıcılığında,
profesyonel bir yatırım uygulaması ciddiyetinde bir grafik.


#### 6.17.2 Göstergeler ve Favoriler (21 Aralık 2026)

Alt paneldeki **Gösterge** düğmesiyle açılır. Önizleme: 28–35. Hesaplar:
[02 §18.11](02-HESAPLAMA-MOTORU.md#1811-göstergeler).

| Grup | Göstergeler |
|---|---|
| **MavilimW ailesi** (fikir @mavilim0732, Pine: Kıvanç Özbilgiç) | MavilimW, MavW Ortalamaları (UBYZ / MavW / ABYZ), A2MK (alt panel), TrendStop |
| **Kıvanç Özbilgiç · Anıl Özekşi** | OTT, MOST, HOTT · LOTT, AlphaTrend, SuperTrend, Tillson T3, İzleyen stop |
| **Hareketli ortalamalar** | Basit (HO 20 / 50 / 200), Üssel (ÜO 20 / 50), Ağırlıklı (WMA), Hull (HMA) |
| **Bantlar ve bulutlar** | Bollinger, Keltner, Donchian, Ichimoku bulutu, Parabolik SAR |
| **Osilatörler** (alt panel, varlıkta) | RSI, MACD, MATEA (RicardoSantos), Stokastik, Stokastik RSI, ADX · DMI, CCI, Williams %R, ATR |
| **Risk** | Zirveden düşüş |

- **Orijinal görünüm:** MavilimW yükselirken mavi, düşerken kırmızı, yatayken sarı; T3 yeşil /
  kırmızı; SuperTrend yükselişte alttan yeşil, düşüşte üstten kırmızı; AlphaTrend ile iki mum
  öncesi arası ve Ichimoku bulutu yeşil / kırmızı dolgulu (bulut son mumun 25 mum ilerisine
  taşar, oraya kaydırılabilir); SAR noktalı; MACD çubukları büyürken koyu, küçülürken açık; MATEA'da trend geniş sütun, hızlı
  hareket ince çubuk: 0'ın üstünde yükselen yeşil, düşen turuncu; altında düşen bordo, yükselen
  zeytin yeşili. Ayarlarındaki **Sinyal işaretleri** anahtarı (varsayılan kapalı, kaynaktaki
  gibi) çizgiler sıfırı kestiğinde artı işaretlerini gösterir.
- **Lejant:** Grafikteki her gösterge, değerleriyle başlığın altında durur. Basılı tutunca o
  noktanın, değilse görünen son noktanın değerleri okunur (örn. `AlphaTrend 14 ₺303,97 ₺303,08`).
  Lejanttaki göstergenin adına (yanındaki › işaretli hap) dokunmak, adın yanında **yana kayarak**
  yazılı düğmeler açar (23 Aralık 2026) ve hapı lejantın soluna getirir: **Ayarlar**,
  **Çizgiler** (alt paneldeki göstergelerde), **İsmi gizle / göster** (lejantta yalnızca renk ve
  değerler kalır, panelin sol üstündeki ad da kalkar; hatırlanır) ve **Kaldır**. Ucuzluk'ta
  Ayarlar yerine **Neden?** çıkar. Ada tekrar dokunmak kapatır.
- **Yatay çizgiler (23 Aralık 2026):** Alt paneldeki her göstergenin seviye çizgileri (RSI 70/30,
  MATEA 1/0/−1, CCI ±100…) değiştirilebilir: her çizginin değeri − / + ile ya da yazarak,
  **Çizgi ekle**, ✕ ile kaldır (hiç çizgi kalmayabilir). Görünüm: **Kesik / Noktalı / Düz**,
  **İnce / Orta / Kalın**, renk (Soluk, Belirgin, Kırmızı, Yeşil, Mavi, Sarı), **Değerleri
  eksende yaz** (her çizginin değeri eksende kutu içinde) ve **Izgara çizgileri** (eksendeki
  yuvarlak sayıların, örn. 20 / 0 / −20, soluk çizgileri; kapatınca sayılar kalır, çizgiler
  gider). Kullanıcının koyduğu çizgiler panelin değer aralığına girer (20'ye kadar çıkan bir
  panelde 30 da görünür). Ayarlar o göstergeyle saklanır; **Çizgileri varsayılana döndür**
  göstergenin kendi çizgilerine geri getirir. Lejanttaki *Çizgiler* düğmesiyle ya da göstergenin
  ayar sayfasından açılır.
- **Ayarlar:** Açıklama, kaynak, parametreler (− / + düğmeleri, sınırlar ve varsayılan yazılı),
  favori, varsayılana dön, grafikten kaldır.
- **Gösterge sayfası:** Arama kutusu (`ott`, `mavilim`, `kıvanç`…); **Grafikte** (ayar ve kaldır
  düğmeleriyle), **Favoriler**, sonra gruplar. Her satırda ⓘ açıklama, ☆ favori, açma anahtarı.
- **Favoriler:** ☆ ile işaretlenir, parametreleriyle saklanır (örn. HO 200), portföy ve
  varlık grafiğinde ortaktır. Alt paneldeki **Favoriler** kartında tek dokunuşla açılıp kapanır.
  İlk kurulumda MavilimW, HO 50, HO 200, RSI 14, MACD favoridir.
- **Portföy grafiği:** Fiyatın üstündeki göstergeler ve zirveden düşüş sunulur; osilatörler
  sunulmaz (para girişi yükseliş gibi görünürdü). Portföyde gün içi tepe ve dip olmadığı için
  yüksek / düşük okuyan göstergeler mum kapanışlarıyla hesaplanır; ayarlarında yazılır.
- **Sınırlar:** Uygulama hacim verisi tutmaz: VWAP, MFI, OBV yoktur; TrendStop orijinalin
  "normal" modunda, AlphaTrend "hacim verisi yok" modunda (RSI) çalışır.
- Göstergeler ölçer ve anlatır; al-sat önerisi değildir.

### Görsel Yapı

| Katman | Açıklama |
|---|---|
| **Ana çizgi** | Portföy değeri. 2,5 pt kalınlık, yumuşatılmış eğri. Rengi temanın vurgu rengidir. İsteğe bağlı olarak dönem kazançtaysa yeşil, kayıptaysa kırmızı olur |
| **Alan dolgusu** | Çizginin altında, vurgu renginden şeffafa doğru dikey gradyan |
| **Net yatırılan çizgisi** | Kesikli, ince, basamaklı çizgi. Ana çizgiyle arasındaki alan **kazancı** gösterir. Fikir getiri ile yatırımı görsel olarak ayırmaktır |
| **Önceki kapanış çizgisi** | Yalnızca 1G görünümünde, noktalı yatay referans çizgisi |
| **Para giriş/çıkış işaretleri** | Para girişinde küçük ↓ nokta, çekişte ↑ nokta. Dokununca tutar görünür |
| **En yüksek / en düşük etiketleri** | Dönemin zirvesi ve dibi, ilgili noktalarda küçük etiketle. Izgara çizgisi kullanılmaz, sade görünüm korunur |
| **Ölçüt katmanı** *(isteğe bağlı)* | Seçilen bir ölçüt (ör. BIST 100) ince ikinci çizgi olarak üst üste bindirilir. Bu modda eksen % getiriye döner |

### Zaman Aralıkları

`1G` · `1H` · `1A` · `3A` · `6A` · `1Y` · `YB` (yılbaşından beri) · `Tümü` · `📅 Özel`

| Aralık | Veri sıklığı |
|---|---|
| 1G | 5 dakikalık |
| 1H | 30 dakikalık |
| 1A | Saatlik / günlük |
| 3A, 6A, 1Y, YB | Günlük |
| Tümü (2 yıldan uzun) | Günlük veri, ekranda ~300 noktaya akıllı seyreltme (LTTB algoritması) |

- **Özel aralık:** Takvimden başlangıç-bitiş seçimi. Hazır kısayollar da bulunur: "Geçen ay", "Geçen yıl", "İlk işlemden beri".
- **Aralık değişiminde** eski çizgi yeni çizgiye 300 ms'lik akıcı bir **şekil dönüşümüyle** (morph) geçer. Rakamlar kayan sayaçla güncellenir.

### Etkileşim

1. **Dokun ve sürükle:**
   - Dikey imleç çizgisi ve parlayan nokta çıkar.
   - Üstteki büyük bakiye o noktanın değerine, tarih/saatine ve dönem başına göre değişimine döner.
   - Her veri noktasında hafif seçim titreşimi verilir.
2. **İki parmakla dokun:** İki nokta arası ölçüm yapılır. Aradaki alan renklenir ve iki tarih arası değişim (₺ ve %) gösterilir.
3. **Parmağı kaldır:** Değerler yumuşak animasyonla canlı duruma döner.
4. **Mod anahtarı:** `Değer ₺` · `Getiri %` · `K/Z ₺`.
5. **Tam ekran:** Karttaki genişlet düğmesi tam ekran grafiği açar; telefon yan çevrilince yatay olur. Bu modda eksenler, ızgara, mum grafik, göstergeler ve karşılaştırma bulunur, yakınlaştırma ve kaydırma yapılabilir (§6.17).

### Teknik

- **Çizim:** Kendi grafik motorumuz (`src/chart`, 20 Aralık 2026): Skia ile GPU'da, UI iş parçacığında çizilir. Faz 5'teki SVG çizimi bunun yerini aldı (Teknik Mimari §2.1). JavaScript meşgulken bile 60/120 fps korunur.
- **Ekran okuyucu:** Grafik için "Son 1 ayda %3,1 yükseliş, en yüksek ₺1.301.200" gibi bir özet metin sağlanır.

---

## 8. Tema Sistemi

4 tema ve sistem ayarına uyan otomatik mod sunulur. **Tüm temalarda yerleşim aynıdır:** üstte
canlı bakiye, altında portföy. Temalar yalnızca renk, gölge ve vurgu karakterini değiştirir.
Varsayılan tema **Okyanus**'tur.

**Tasarım tonu:** Profesyonel. Yazı tipi sade (Inter), renk ve şekiller **biraz neşeli, biraz yumuşak**:

- Bakiye kartı canlı bir degrade ile öne çıkar.
- Köşeler cömert yuvarlaklıktadır, gölgeler dağınık ve yumuşaktır.
- Simgeler renkli, yumuşak zeminler üzerinde durur.
- Dokunuşlara hafif yaylanan animasyonlar eşlik eder.

| Renk | 🌊 **Okyanus** (Mavi) | 🌑 **Gece** (OLED) | ☀️ **Gün** (Açık) | 👑 **Kraliyet** |
|---|---|---|---|---|
| Karakter | Derin lacivert, canlı mavi bakiye kartı | Saf siyah, nane yeşili ve lavanta vurgular | Ferah, aydınlık, gündüz okunaklı | Sıcak antrasit ve yumuşak altın |
| Arka plan | `#0B1830` | `#000000` | `#F3F6FC` | `#13110E` |
| Yüzey (kart) | `#132544` | `#111214` | `#FFFFFF` | `#1E1B16` |
| Yükseltilmiş yüzey | `#1A3056` | `#1A1B1F` | `#EEF2FB` | `#27231D` |
| Ana metin | `#F3F7FF` | `#FFFFFF` | `#15203A` | `#F7F0E3` |
| İkincil metin | `#A6B8DA` | `#A3A3AE` | `#536180` | `#C2B6A0` |
| Vurgu | `#6AA6FF` | `#3EE0A1` | `#2F5BE0` | `#E6C15A` |
| Vurgu 2 | `#7BD8F9` | `#B49CFF` | `#0A719B` | `#F2D995` |
| Yükseliş | `#4BE0A6` | `#3EE0A1` | `#08794F` | `#72D99C` |
| Düşüş | `#FF8097` | `#FF6F86` | `#C92A47` | `#F28A7E` |
| Bakiye kartı | Mavi degrade `#2453E0 → #1A68C2` | Grafit, nane çizgili | Mavi degrade `#2B5BE3 → #1F6BC4` | Altın-kahve degrade |

- **Piyasa renkleri** her temada aynı anlamı taşır: BIST mercan, ABD mavi, Kripto kehribar, Fon
  mor, Döviz pembe, Altın antik altın, Nakit nane. Döviz rengi her temada diğer beş renge karşı
  renk körlüğü benzetimiyle ölçülerek seçildi (OKLab ΔE ≥ 11, normal görüşte ≥ 16). Altın rengi
  de aynı yolla diğer altı renge karşı seçildi: okyanus `#AB9A0A`, gece `#B09803`, gün
  `#7F5D08`, kraliyet `#9E9F1E` (normal görüşte ΔE ≥ 15, renk körlüğünde ≥ 7). Sabit getiri
  petrol: okyanus ve kraliyet `#2E8C9E`, gece `#2A8296`, gün `#2A6B88` (normal görüşte
  ΔE ≥ 15,8, renk körlüğünde ≥ 6,5). Her yerde adıyla birlikte yazıldığı için renk tek başına
  anlam taşımaz.
- **Renk körü dostu mod** her temada çalışır: yükseliş mavi, düşüş turuncu olur.
- **Kontrast:** Tüm metin/zemin çiftleri WCAG AA kontrast oranını (4,5:1) sağlar. Bu, her temada otomatik testle doğrulanır (`src/theme/__tests__/themes.test.ts`). Renk körü modu da teste dahildir. Bakiye kartı üzerindeki beyaz yazılar da bu teste girer.
- **Tema geçişi** anında uygulanır. Ayarlar > Tema ekranında 4 temanın gerçek renkli mini önizlemesi gösterilir.
- **Teknik:** Renkler tek bir "tasarım jetonu" (design token) dosyasından gelir (`src/theme/themes.ts`). Yeni tema eklemek tek bir dosyaya renk listesi eklemek kadar kolaydır.

---

## 9. Tasarım Dili

### Tipografi

- **Yazı tipi:** **Inter**. Sade, nötr ve finans uygulamalarında standart bir yazı tipidir.
  Türkçe karakterler ve ₺ işareti tamdır. *(İlk denemedeki yuvarlak hatlı Nunito "fazla
  yumuşak" bulunduğu için 9 Kasım 2026'da değiştirildi.)*
- **Rakamlar:** Tüm yazı stillerinde **eşit genişlikli rakam** (tabular figures, `tnum`) açıktır. Canlı değişen fiyatlarda rakamlar titremez, sütunlar hizalı kalır. Android bunu yazı tipi özelliği olarak uygular.

| Ölçek | Boyut / Kalınlık | Kullanım |
|---|---|---|
| Büyük bakiye | 36 / Inter Bold, sıkı harf aralığı | Toplam değer |
| Başlık 1 | 28 / Inter Bold | Ekran başlıkları |
| Başlık 2–3 | 22–17 / Inter Bold–SemiBold | Bölüm ve kart başlıkları |
| Gövde | 15 / Inter Regular | Liste satırları |
| Tutar | 20–12,5 / Inter SemiBold | Değerler, rozetler |
| Alt bilgi | 13–12 / Inter Regular–Medium | Adet, fiyat, açıklamalar |
| Etiket | 11 / Inter SemiBold, BÜYÜK HARF, geniş aralık | "TOPLAM DEĞER", "CANLI BÜTÇE" |

### Düzen ve Ritim

- **Boşluk sistemi:** 4 pt tabanlı (4, 8, 12, 16, 24, 32).
- **Kenar boşluğu:** Ekran kenarlarında 16 pt.
- **Köşe yuvarlaklığı:** Bakiye kartı 28, kartlar 22, butonlar 12–22, seçiciler ve rozetler tam yuvarlak (hap biçimi).
- **Dokunma alanı:** En az 44×44 pt.

### Hareket ve Geri Bildirim

- **Animasyon süreleri:** 150 ms (mikro), 250 ms (geçiş), 350 ms (sayfa). Yay (spring) eğrisi kullanılır.
- **Titreşim (haptic):**
  - Seçim değişimi: hafif
  - Kaydırma eşiği: orta
  - Kayıt başarılı: başarı titreşimi
  - Silme: uyarı titreşimi
- **Sayılar:** Değişen rakamlar kayan sayaç efektiyle güncellenir. Fiyat değişince satırın arka planı 600 ms boyunca soluk yeşil veya kırmızı yanıp söner. Bu, borsa ekranlarındaki "tik" efektidir.

### Sayı ve Tarih Biçimi

| Tür | Biçim |
|---|---|
| Para | `₺1.284.562,40` · `$241,30` |
| Kısaltma | `₺1,28 Mn` · `₺12,4 B` (bin) · `₺2,1 Mr` (milyar) |
| Yüzde | `%8,81` · yükselişte ▲, düşüşte ▼ işareti ve renk |
| Tarih | `08.11.2026` · göreli: "Bugün 14:32", "Dün" |
| Kripto adet | Gerektiği kadar ondalık (`0,04215` BTC), sondaki sıfırlar atılır |

Renk tek başına anlam taşımaz. Yön her zaman ▲/▼ işaretiyle de gösterilir (erişilebilirlik).

---

## 10. Varlık Kapsamı ve Canlı Veri

| Piyasa | Kapsam | Fiyat birimi | Canlılık | Seans (TR saati) |
|---|---|---|---|---|
| **BIST** | Tüm BIST hisseleri, endeksler (XU100, XU030), BIST'te işlem gören ETF ve varantlar *(P2)* | ₺ | **15 dk gecikmeli** (ücretsiz kaynak). Lisanslı gerçek zamanlı kaynak ileride eklenebilir | 10:00 – 18:00 |
| **ABD** | NYSE ve Nasdaq hisseleri, ETF'ler | $ | Neredeyse gerçek zamanlı (15–30 sn yenileme) | Kışın 17:30 – 00:00, yazın 16:30 – 23:00. Seans öncesi ve sonrası ayrıca belirtilir |
| **Kripto** | Popüler 500+ coin | $ veya ₺ | **Gerçek zamanlı** (WebSocket akışı) | 7/24 |
| **Döviz** (varlık ve ölçüt) | Dolar, Euro: tutulabilir (§6.15) | ₺ (kur) | 15–60 sn | Neredeyse 7/24 |
| **Emtia** (ölçüt olarak) | Gram altın, gram gümüş, ons altın, ons gümüş | ₺ / $ | 15–60 sn | Neredeyse 7/24 |

- **Varlık logoları:** Kripto logoları kaynaktan gelir. Hisseler için renkli harf rozeti (monogram) kullanılır. Ücretsiz ve lisans uygun bir logo kaynağı bulunursa eklenir.
- **Çevrimdışı mod:** Son bilinen fiyatlar "eski veri" rozetiyle gösterilir ve işlem girişi her zaman çalışır.
- **Veri kaynakları, yedek kaynaklar ve riskler:** Detaylar [03-TEKNIK-MIMARI](03-TEKNIK-MIMARI.md) dokümanında.

---

## 11. Gizlilik ve Güvenlik

- **Veri depolama:** Tüm veri cihazdaki yerel veritabanında tutulur. Kayıt veya hesap gerekmez, sunucu yoktur.
- **Ağ trafiği:** Uygulama internete yalnızca **piyasa fiyatı** çekmek için çıkar. Portföy bilgileriniz (adet, tutar) hiçbir sunucuya gönderilmez. Fiyat isteklerinde yalnızca sembol adı gider.
- **Kilit:** Face ID / parmak izi kilidi, otomatik kilit süresi.
- **API anahtarları:** Varsa, cihazın güvenli anahtar deposunda (Keychain / Keystore) saklanır.
- **Veritabanı şifreli:** Kayıtlar AES-256 (SQLCipher) ile şifrelenir; anahtar telefonun güvenli kasasındadır (§6.21).
- **Yedek dosyası:** Kullanıcının kontrolündedir. Haftalık otomatik yedek telefonda kalır; Google yedeğine yalnız bu dosyalar girer (§6.21).
- **Tüm verileri silme:** Çift onay ister ve geri alınamaz.

---

## 12. Kalite Hedefleri

| Alan | Hedef |
|---|---|
| Açılış | Soğuk açılışta 1,5 sn içinde önbellekten dolu ana ekran |
| Akıcılık | Liste ve grafiklerde 60 fps (destekleyen cihazda 120 fps). 200+ varlık ve 10.000+ işlemde takılma yok |
| Doğruluk | Hesaplama motorunda kapsamlı birim testleri ve el hesabıyla doğrulanmış örnek senaryolar |
| Dayanıklılık | Veri kaynağı çökerse yedek kaynağa geçiş. Hiçbir durumda veri kaybı yok |
| Erişilebilirlik | Dinamik yazı boyutu, ekran okuyucu etiketleri, AA kontrast |
| Platform | iOS ve Android, Expo SDK 58'in desteklediği minimum sürümler |

---

## 13. Onaylanan Kararlar

8 Kasım 2026'da tüm öneriler onaylandı. Ek olarak telefonun **Android** olduğu ve tasarımın
**profesyonel, biraz neşeli, biraz yumuşak** olması istendi.

| # | Karar | Sonuç |
|---|---|---|
| 1 | **Telefon** | Android. Testler ve kurulum (APK) Android'e göre yapılır. Kod iOS ile de uyumlu kalır |
| 2 | **Teknoloji** | Expo (React Native) + TypeScript |
| 3 | **Alt bar düzeni** | Portföy · İzleme · ＋ · Analiz · Geçmiş (22 Aralık 2026; önce Portföy · Analiz · ＋ · Fon · Geçmiş). Fon, Analiz'in ikinci sayfası. Ayarlar sağ üstte ⚙ |
| 4 | **"Fon" ekranı** | Kişisel portföyün Hesabım özeti (Varlık/Maliyet tuşları). Fon kavramları (pay değeri vb.) gösterilmez, bkz. 9 Kasım revizyonu |
| 5 | **Varsayılan tema** | Okyanus (mavi) |
| 6 | **Maliyet yöntemi** | Ağırlıklı ortalama varsayılan, FIFO ayardan seçilebilir |
| 7 | **Nakit takibi** | Otomatik para yatırma açık |
| 8 | **BIST verisi** | Ücretsiz kaynakla 15 dk gecikmeli başlanır, lisanslı canlı kaynak sonra eklenebilir |
| 9 | **Ek ölçütler** | TÜFE, Euro/TL ve Mevduat eklendi |
| 10 | **Uygulama adı** | Çalışma adı "Yatırım Takip". Kesin ad yayın öncesi seçilecek |

### 9 Kasım 2026 revizyonu (Faz 1 geri bildirimi)

| # | İstek | Karar |
|---|---|---|
| 11 | APK'yı GitHub'dan indirmek | GitHub Actions her uygulama değişikliğinde APK derler ve "Android · son sürüm" sayfasında yayınlar ([README](../README.md#android-telefonda-kurulum)) |
| 12 | Yazı stili daha normal olsun | Nunito → **Inter** |
| 13 | Analiz grafiği daha profesyonel olsun | Dokun-kaydır imleç ve bilgi kutusu, eksenler, ₺/% modu, dönem seçimi, seri seçimi, net yatırılan çizgisi ([6.7](#67-analiz-sekmesi)) |
| 14 | Pay adedi, pay tutarı olmasın, bu bir fon değil | Hesabım ekranında pay değeri ve pay sayısı kaldırıldı. Yerine Maliyet, Kâr/Zarar ve Bugün gösterilir. TWR hesabı arka planda aynı yöntemle yapılır ama pay kavramı ekranda görünmez |
| 15 | Alpha, TWR, XIRR, Bugün | Analiz'in en üstüne **Performans Karnesi** eklendi. Performans sekmesine Beta, Sharpe, Sortino, volatilite, maks. düşüş, en iyi/kötü ay, dönemsel tablo ve aylık harita eklendi. Hesap fonksiyonları yazıldı ve test edildi |

### 9 Kasım 2026: Faz 3'te verilen kararlar

| # | Konu | Karar |
|---|---|---|
| 16 | **İlk açılış** | Boş bir "Ana Portföy" (kendi kayıtların) ve ayrı bir "Örnek Portföy" (kurgusal fiyatlar) oluşturulur. İkisi asla karışmaz. Örnek, Ayarlar › Veri ve Yedekleme'den kaldırılabilir veya bugüne taşınabilir. İlk açılış akışı Faz 10'da gelecek |
| 17 | **Geçmişe dönük tutarsız değişiklik** | Uyarıyla bırakılmaz, **yapılmaz**. Kullanıcıya hangi satışın veya çekişin etkilendiği söylenir. Böylece kayıtlar her zaman tutarlı kalır (T8) |
| 18 | **Otomatik kayıtlar** | Saklanmaz, her seferinde türetilir. Elle silinemez ve düzenlenemez. Bağlı olduğu alış veya satış değişince kendiliğinden güncellenir |
| 19 | **Silme** | Onay penceresi yerine anında silme ve 5 saniye **GERİ AL**. Toplu ve geri dönüşsüz işlemlerde (tüm verileri silme, yedekten geri yükleme) ise açık onay istenir |

### 9 Kasım 2026: Faz 4'te verilen kararlar

| # | Konu | Karar |
|---|---|---|
| 20 | **Veri kaynakları** | Anahtarsız, gerçek isteklerle denenmiş kaynaklar: Yahoo, Binance, CoinGecko, İş Yatırım, TCMB. Bot korumalı kaynaklar (Stooq) kullanılmaz; uygulama kimlik taklidi yapmaz |
| 21 | **Gram altın** | 7/24 ve anlık olduğu için birincil kaynak Binance PAXG/TRY ÷ 31,1035; yedek Yahoo vadeli altın × Dolar/TL |
| 22 | **"Ya Olsaydı?" ölçütleri** | Kendi portföyün için ilk kayıttan bugüne gerçek günlük fiyatlar indirilir. ABD endeksleri her günün kuruyla TL'ye çevrilir (Türkiye'den yatıran birinin göreceği değer). TÜFE ve mevduat Faz 9'da |
| 23 | **Piyasalar ekranı** | İzleme listesi (varsayılan: BIST 100, Dolar/TL, Euro/TL, gram altın, Bitcoin, S&P 500, Nasdaq 100, gram gümüş, BIST 30, Ethereum), arama ile ekleme |
| 24 | **TWR kuralı** | Para girişi günün başında, çıkışı günün sonunda sayılır. Büyük girişlerde sonucu bozabilen eski "gün sonu" kuralının yerine geçti |
| 25 | **Web önizlemesi** | Tarayıcılar bu kaynakları engellediği için web önizlemesi kurgusal fiyat kullanır ve bunu ekranda açıkça yazar |

### 9 Kasım 2026: Faz 6'da verilen kararlar

| # | Konu | Karar |
|---|---|---|
| 26 | **Sıra** | Fiyatlar geldiği için işlem ekranları (Faz 6), ana ekrandan (Faz 5) önce yapıldı |
| 27 | **Varsayılan komisyon** | BIST ‰2, ABD işlem başına $1, kripto %0,1. Formda değiştirilebilir; ayarı Faz 10'da |
| 28 | **Geçmiş tarihli işlem saati** | Saat yazılmazsa piyasanın seans içi bir saati: BIST 11:00, ABD 18:00, diğerleri 12:00 (İstanbul) |
| 29 | **Önizleme** | Formdaki her rakam, kaydedilecek kayıtla tüm geçmiş yeniden oynatılarak hesaplanır; kaydedilen ile gösterilen aynıdır |
| 30 | **Stopaj önerisi** | BIST temettülerinde %15, ABD'de %20; değiştirilebilir |

### 9 Kasım 2026: Faz 5'te verilen kararlar

| # | Konu | Karar |
|---|---|---|
| 31 | **Grafik çizimi** | SVG + Reanimated; şekil UI iş parçacığında, 96 noktaya örneklenerek dönüşür. Skia gerekirse aynı arayüzle eklenir |
| 32 | **Satırdan silme** | Varlığın tüm kayıtları tek değişiklik olarak silinir, onay sorulmaz; 5 saniye içinde "GERİ AL" hepsini geri getirir |
| 33 | **Net K/Z ayrıntısı** | Gerçekleşmemiş + gerçekleşen + temettü − hesap ücretleri. Komisyonlar zaten maliyette ve satış gelirinde olduğu için ayrıca düşülmez, bilgi olarak gösterilir |
| 34 | **Kripto canlı akışı** | Binance WebSocket'ten yalnız son fiyat; "bugün" yine İstanbul gece yarısına göre |
| 35 | **Sıralama** | Değer · Bugün % · Toplam % · Ad, tek düğmeyle sırayla; seçim saklanır |
| 36 | **Katalog dışı coin** | Önce Binance paritesi, yoksa CoinGecko'da arama; aynı sembollü coinler ad, sıra ve fiyatla listelenir, kişi seçer. Seçim varlık kaydında saklanır |
| 37 | **Fiyatı olmayan varlık** | Sessizce son işlem fiyatıyla değerlenmez: satırda "fiyat yok", detayda uyarı ve sonradan "Coini eşleştir" |

### 9 Kasım 2026: Faz 7'de verilen kararlar

| # | Konu | Karar |
|---|---|---|
| 38 | **Aylık getiri** | Zaman ağırlıklı (ay içindeki para giriş/çıkışı getiriyi bozmaz); yıl getirisi ayların bileşiği |
| 39 | **Piyasa K/Z (ekstre)** | Ay sonu − ay başı − (giren − çıkan). Temettü ve hesap ücretleri bunun içinde; ay detayında ayrıca gösterilir |
| 40 | **Elde tutma süresi** | Satılan adetlerin, maliyet ağırlıklı ortalama süresi (önce en eski alışlar) |
| 41 | **Otomatik kayıtlar** | Geçmişte kaydırılamaz; bağlı oldukları kayıtla birlikte değişir |

### 9 Kasım 2026: Faz 9'da verilen kararlar

| # | Konu | Karar |
|---|---|---|
| 42 | **TÜFE kaynağı** | TCMB sayfasındaki resmi TÜİK aylık değişimleri; uydurma veya tahmini rakam kullanılmaz. Yayımlanmamış ay sabit tutulur |
| 43 | **Mevduat** | Kişinin girdiği yıllık net faiz, günlük bileşik; varsayılan %40, Ya Olsaydı'dan değiştirilir |
| 44 | **Dolar ile karşılaştırma** | Her tutar o günün Dolar/TL kuruyla çevrilir; reel (TÜFE) getiri cümlesi yalnız TL'de gösterilir |
| 45 | **Yoğunlaşma uyarısı** | Tek varlık hesabın %25'ini veya en büyük 3 varlık %60'ını geçince |
| 46 | **Sektör** | BIST: İş Yatırım listesi; ABD: GICS sektörleri (katalogdaki hisseler), ETF'ler türüne göre |

### 10 Kasım 2026: Faz 10'da verilen kararlar

| # | Konu | Karar |
|---|---|---|
| 47 | **Otomatik para girişi** | Kapatılamaz: geçmiş alışların nakit tutarlılığı buna dayanıyor |
| 48 | **Kilit** | Açmak için önce doğrulama; her açılış kilitli; yedek olarak telefon şifresi. Ekran kilidi olmayan telefonda açılmaz |
| 49 | **Ekran koruması** | Android'de tek ayar: ekran görüntüsü engeli ve uygulama değiştiricide boş kart birlikte (FLAG_SECURE) |
| 50 | **CSV biçimi** | Türkçe Excel için ";" ayraç, ondalık virgül, UTF-8 BOM; otomatik kayıtlar işaretli |
| 51 | **Portföy silme** | Kayıtlarıyla birlikte, onaylı; son kendi portföyü silinemez |

### 11 Kasım 2026: Bilim paketi

Kullanıcının isteği: “Dünyada bilimsel olarak test edilmiş ve doğru kabul edilmiş yatırım
bilgilerini uygulamaya üst düzey profesyonel ekleyelim.” Seçenekler A–G'nin tamamı istendi.

| # | Karar | Sonuç |
|---|---|---|
| 52 | **Bilgi biçimi** | Ölçüm + okunuş + kaynak. Öneri yok (SPK). Sayılar yalnızca kaynağıyla doğrulandıysa yazılır |
| 53 | **Kanıt düzeyi** | Her bulguda güçlü / orta / tartışmalı etiketi |
| 54 | **Davranış Aynası** | Analiz'de ayrı bölüm. Yatkınlık için en az 5 kâr ve 5 zarar gözlemi gerekir |
| 55 | **Beceri sınaması** | PSR + MinTRL + alpha t istatistiği. En az 20 günlük getiri |
| 56 | **Risk geçmişi** | Fiyatlar ilk kayıttan önceye de indirilir: 400 gün (ABD 1100 gün) |
| 57 | **Faktör verisi** | Kenneth French kütüphanesinden haftalık kontrol, son 5 yıl, telefonda saklanır |
| 58 | **Plan** | Hedefleri kişi yazar; uygulama yalnızca sapmayı ve yeni paranın dağılımını hesaplar |
| 59 | **Hedef planlama** | Reel (bugünün lirası), aylık lognormal, 4.000 senaryo, sabit tohum |
| 60 | **Plan ve hedeflerin saklanması** | Ayarlarda, portföy başına; yedek dosyasına dahil |

### 14 Aralık 2026: Her şeyi sıfırla

| # | Karar | Sonuç |
|---|---|---|
| 61 | **Fabrika ayarlarına dönüş** | Ayarlar'da “Her şeyi sıfırla”. Veritabanı tabloları silinip şema ilk sürümden yeniden kurulur (yeni kurulumla birebir aynı, testli); ayarlar varsayılana döner; fiyat güncellemeleri sıfırlama boyunca durur |
| 62 | **Onay** | “SIFIRLA” yazmak zorunlu; uygulama kilidi açıksa cihaz doğrulaması da istenir. Önce yedek alma düğmesi aynı pencerede |
| 63 | **“Tüm verileri sil”in adı** | Veri ekranındaki düğme “Kayıtları sil” oldu (ayarlar, tema ve planlar kalır); farkı açıkça yazılı |

### 20 Aralık 2026: BES ve TEFAS fonları

| # | Karar | Sonuç |
|---|---|---|
| 64 | **Kapsam** | BES modülü ve TEFAS yatırım fonları birlikte (aynı veri kaynağı) |
| 65 | **Veri kaynağı** | TEFAS'ın kendi JSON API'si, düz isteklerle (tarayıcı taklidi yok); fon listesi günde bir indirilir ve telefonda tutulur; fiyatlar saatte bir yoklanır |
| 66 | **BES modeli** | Sözleşme portföy kaydında; katkı payı = dağılıma göre fon alımları; fon değişimi = aynı gün satış + alış |
| 67 | **Bakiyeyle başlama** | Fonlar o günün fiyatıyla kaydedilir (getiriler temiz başlar); ödenen katkı sözleşmede tutulur ve ömür boyu getiri BES ekranında doğru hesaplanır |
| 68 | **Devlet katkısı** | Ayrı kese; şirketin bildirdiği bakiye girilir; portföy değerine ve getirisine katılmaz; hak edişiyle gösterilir |
| 69 | **Kurallar** | DK %20 (2026'dan), hak ediş %15/%35/%60/%100, stopaj %15/%10/%5, yılda 12 fon değişikliği; çıkış hesabı tahmin olarak işaretli |
| 70 | **Fon sınıfı** | Dağılımda “Fon” piyasası, yatırım planında “Fon” sınıfı (eski planlarda hedef 0) |

---

## 14. Yasal Uyarı

Uygulama, kullanıcının kendi girdiği verilerle kişisel takip amacıyla çalışır. Gösterilen
fiyatlar gecikmeli olabilir ve hata içerebilir. Hiçbir ekran yatırım tavsiyesi niteliği
taşımaz. "Ya Olsaydı?" karşılaştırmaları geçmiş verilere dayanan varsayımsal hesaplardır ve
gelecekteki getirilerin göstergesi değildir. Bu uyarı Hakkında ekranında ve ilk açılışta
gösterilir.
