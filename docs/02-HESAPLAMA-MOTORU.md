# Hesaplama Motoru

> Uygulamadaki her rakamın nasıl hesaplandığını tanımlar. Kod bu dokümana göre yazılır ve
> buradaki örnek hesaplar otomatik test olarak koda eklenir.
>
> **Durum (9 Kasım 2026):** Bu dokümanın tamamı `src/domain/` altında kodlandı ve test edildi
> (Faz 2). T1–T14 senaryoları ve 5 değişmez kural otomatik testlerde. Sonuçlar:
> [test raporu](test-raporu/faz2-hesaplama-motoru.md).
> Ana doküman: [01-PROJE-DOKUMANI.md](01-PROJE-DOKUMANI.md)

## İçindekiler

1. [Temel Kavramlar](#1-temel-kavramlar)
2. [Hareket Türleri](#2-hareket-türleri)
3. [Para Birimi Kuralları](#3-para-birimi-kuralları)
4. [Pozisyon ve Maliyet](#4-pozisyon-ve-maliyet)
5. [Kâr / Zarar](#5-kâr--zarar)
6. [Nakit ve Canlı Bütçe](#6-nakit-ve-canlı-bütçe)
7. [Portföy Değer Serisi (Grafik Verisi)](#7-portföy-değer-serisi)
8. [Zaman Ağırlıklı Getiri (TWR)](#8-zaman-ağırlıklı-getiri-twr)
9. [Para Ağırlıklı Getiri (XIRR)](#9-para-ağırlıklı-getiri-xirr)
10. [Risk Metrikleri](#10-risk-metrikleri)
11. [Reel Getiri (Enflasyon)](#11-reel-getiri)
12. ["Ya Olsaydı?" Simülasyonu](#12-ya-olsaydı-simülasyonu)
13. [Bölünme, Bedelsiz ve Temettü](#13-bölünme-bedelsiz-ve-temettü)
14. [Hassasiyet ve Yuvarlama](#14-hassasiyet-ve-yuvarlama)
15. [Doğrulama Kuralları ve Test Senaryoları](#15-doğrulama-kuralları-ve-test-senaryoları)
16. [Bilim Paketi](#16-bilim-paketi-11-kasım-2026)
17. [BES ve TEFAS Fonları](#17-bes-ve-tefas-fonları-20-aralık-2026)
18. [Ana Ekran Grafiği](#18-ana-ekran-grafiği-20-aralık-2026)
19. [Döviz Varlığı](#19-döviz-varlığı-20-aralık-2026)
20. [Dolar Bazında Gösterim](#20-dolar-bazında-gösterim-20-aralık-2026)
21. [Alarm Kuralları](#21-alarm-kuralları-23-aralık-2026)

---

## 1. Temel Kavramlar

| Kavram | Tanım |
|---|---|
| **Ana para birimi** | Raporlamanın yapıldığı para birimi. Varsayılan ₺ (TRY), isteğe bağlı $ (USD) |
| **Varlık para birimi** | Varlığın fiyatlandığı para birimi: BIST → TRY, ABD → USD, kripto → USD (USDT) |
| **Dış para akışı** | Portföye dışarıdan giren (para yatırma) veya dışarı çıkan (para çekme) para. Alış ve satış dış akış **değildir**, portföy içi dönüşümdür |
| **Pozisyon** | Bir varlıktaki adet ve kalan maliyet. Her zaman işlemlerden **türetilir**, ayrıca saklanmaz |
| **Piyasa değeri** | Adet × güncel fiyat × kur |
| **Toplam değer** | Tüm pozisyonların piyasa değeri + nakit |

## 2. Hareket Türleri

| Tür | Kod | Adet | Maliyet | Nakit | Dış akış |
|---|---|---|---|---|---|
| Alış | `BUY` | + | + (adet × fiyat + komisyon) | − toplam tutar | — |
| Satış | `SELL` | − | − (satılan adedin maliyeti) | + (adet × fiyat − komisyon) | — |
| Para yatırma | `DEPOSIT` | — | — | + | **+ giriş** |
| Para çekme | `WITHDRAW` | — | — | − | **− çıkış** |
| Temettü | `DIVIDEND` | — | — | + net tutar | — (getiri sayılır) |
| Hesap ücreti | `FEE` | — | — | − | — (gider sayılır) |
| Bölünme / bedelsiz | `SPLIT` | × oran | değişmez | — | — |
| Portföyler arası transfer *(P2)* | `TRANSFER` | ± | taşınır | — | Tek portföy görünümünde ± |

**Bağlı (otomatik) kayıtlar:**

- **Alışta nakit yetmezse:** *Otomatik para yatırma* ayarı açıksa, eksik tutar kadar bir `DEPOSIT` kaydı alışla **aynı zaman damgasıyla** oluşturulur ve alışa bağlanır (`linkedTo`). Tutar **bir üst kuruşa yuvarlanır**; böylece gerçek bir para hareketine benzer ve nakit eksiye düşmez. Alış silinir veya düzenlenirse bağlı kayıt da güncellenir.
- **Yeniden üretim:** Otomatik kayıtlar elle düzenlenmez. Her değişiklikten sonra hepsi elle girilen işlemlerden baştan üretilir (`reconcileAutoRecords`). Veritabanında yalnızca elle girilen kayıtlar saklanır; otomatik kayıtlar her okumada türetilir, böylece hiçbir zaman bağlı oldukları kayıtla çelişemez (Faz 3).
- **Satışta "Hesaptan çek" seçilirse:** Satış tutarı kadar bir `WITHDRAW` kaydı oluşur ve satışa bağlanır.

## 3. Para Birimi Kuralları

- Her işlem kendi para biriminde ve **işlem anındaki kur** ile saklanır: `fxRate` = 1 birim varlık para birimi kaç ₺.
- **Nakit (v1):** Nakit, ana para biriminde tek bir hesap olarak tutulur.
  - ABD hissesi alışında `adet × fiyat × kur + komisyon × kur` kadar ₺ nakitten düşer.
  - Satışta da aynı mantıkla ₺ nakde eklenir.
  - Ayrı bir USD nakit hesabı P2'de gelir.
- **Dolar bazlı raporlama:** Ana birim $ seçilirse tüm ₺ akışlar kendi tarihlerindeki USD/TRY kuruyla dolara çevrilir. Böylece TL'nin değer kaybı getiriden ayrıştırılmış olur. Ayrıntılar: [§20](#20-dolar-bazında-gösterim-20-aralık-2026).
- **Kur kaynağı:**
  - Geçmiş tarihli işlemlerde o günün kapanış kuru önerilir, kullanıcı düzenleyebilir.
  - Canlı değerlemede anlık kur kullanılır.

## 4. Pozisyon ve Maliyet

İki yöntem desteklenir. Varsayılan **ağırlıklı ortalama**dır.

### 4.1 Ağırlıklı Ortalama Maliyet

```
Alış (q adet, p fiyat, f komisyon):
  adet'   = adet + q
  maliyet' = maliyet + q·p + f
  ortalama = maliyet / adet

Satış (q adet, p fiyat, f komisyon):
  satılanMaliyet = q · ortalama
  gerçekleşenKZ  = q·p − f − satılanMaliyet
  maliyet' = maliyet − satılanMaliyet
  adet'    = adet − q          (ortalama değişmez)
```

### 4.2 FIFO (İlk Giren İlk Çıkar)

- Her alış bir **lot** oluşturur. Lotun birim maliyeti `(q·p + f) / q` olur.
- Satış en eski lottan başlayarak lotları tüketir.
- Gerçekleşen K/Z, tüketilen lotların maliyetine göre hesaplanır.

### 4.3 Örnek (iki yöntem karşılaştırmalı)

| # | İşlem | Adet | Fiyat | Komisyon |
|---|---|---|---|---|
| 1 | Alış | 100 | 10,00 | 2,00 |
| 2 | Alış | 50 | 16,00 | 1,00 |
| 3 | Satış | 80 | 20,00 | 1,60 |

Güncel fiyat 18,00 kabul edilmiştir.

| Sonuç | Ağırlıklı Ortalama | FIFO |
|---|---|---|
| Alışlar sonrası toplam maliyet | 1.803,00 (ort. 12,02) | Lot1: 100 × 10,02 · Lot2: 50 × 16,02 |
| Satışın gerçekleşen K/Z'si | 1.598,40 − 80 × 12,02 = **636,80** | 1.598,40 − 80 × 10,02 = **796,80** |
| Kalan adet / kalan maliyet | 70 / 841,40 (ort. 12,02) | 70 / 1.001,40 (ort. 14,31) |
| Gerçekleşmemiş K/Z (70 × 18 = 1.260) | **418,60** | **258,60** |
| **Toplam K/Z** | **1.055,40** | **1.055,40** |

> Yöntem yalnızca K/Z'nin gerçekleşen ve gerçekleşmemiş arasındaki **dağılımını** değiştirir.
> Toplam K/Z her iki yöntemde de aynıdır. Bu eşitlik bir test kuralıdır.

### 4.4 Kurallar

- **Fazla satış engeli:** Bir tarihte, o tarihteki adetten fazla satış yapılamaz. Geçmişe dönük düzenlemelerde de kontrol edilir: geçmişteki bir alışı silmek veya küçültmek sonraki bir satışı geçersiz kılıyorsa değişiklik **yapılmaz** ve kullanıcıya hangi satışın etkilendiği söylenir ("05.09.2025 tarihli ASELS satışı eldekinden fazla olurdu…"). Aynı kontrol nakit için de yapılır: bir para çekme veya ücret, o andaki nakitten büyük olamaz. Her kayıt yazılmadan önce tüm geçmiş yeniden oynatılarak denetlenir (Faz 3, `saveTransaction` / `deleteTransaction`).
- **Pozisyon kapanışı:** Adet sıfırlanınca pozisyon "kapalı" olur. Kapalı pozisyonlar listede gizlenir, geçmişte ve gerçekleşen K/Z'de görünür.
- **Hesaplama sırası:** İşlemler zaman damgasına göre sıralanarak hesaplanır. Aynı saniyede birden fazla işlem varsa sıra şöyledir: `SPLIT` → `DEPOSIT` → `BUY` → `SELL` → `DIVIDEND` → `FEE` → `WITHDRAW`. Bölünme önce uygulanır, para gelir, alınır, satılır, gelir ve giderler işlenir, en son para çıkar. Eşitlikte işlem kimliği belirleyicidir.

## 5. Kâr / Zarar

### 5.1 Pozisyon Düzeyinde (₺ bazında)

```
piyasaDeğeri₺    = adet × fiyat × kur_şimdi
maliyet₺         = Σ (alış tutarı × alış kuru) − satılan maliyet₺
gerçekleşmemiş₺  = piyasaDeğeri₺ − maliyet₺
gerçekleşmemiş%  = gerçekleşmemiş₺ / maliyet₺
başaBaşFiyatı    = maliyet / adet   (varlık para biriminde)
portföyPayı      = piyasaDeğeri₺ / toplamDeğer₺
```

### 5.2 Kur Etkisi Ayrıştırması (USD varlıklar)

Ortalama USD maliyeti `P₀`, etkin ortalama alış kuru `K₀ = maliyet₺ / maliyet$`,
güncel fiyat `P₁`, güncel kur `K₁`, adet `Q` olsun:

```
toplamKZ₺   = P₁·Q·K₁ − P₀·Q·K₀
fiyatEtkisi = (P₁ − P₀) · Q · K₀     → hissenin kendi kazancı
kurEtkisi   = P₁ · Q · (K₁ − K₀)     → doların TL karşısındaki kazancı
fiyatEtkisi + kurEtkisi = toplamKZ₺  (tam ayrışır, artık kalmaz)
```

**Örnek** (kurlar örnek amaçlıdır):

- Pozisyon: 10 adet AAPL, ort. maliyet $200, etkin alış kuru 32.
- Güncel: fiyat $240, kur 40.

| Kalem | Hesap | Tutar |
|---|---|---|
| Toplam K/Z | 96.000 − 64.000 | ₺32.000 |
| Fiyat etkisi | 40 × 10 × 32 | ₺12.800 |
| Kur etkisi | 240 × 10 × 8 | ₺19.200 |

### 5.3 Günlük Değişim

- **"Gün başı" tanımı:**
  - Hisseler için kendi piyasasının **önceki kapanışı**.
  - Kripto için TR saatiyle **00:00**. Ayarlardan "son 24 saat" seçilebilir.
- **Varlık günlük K/Z:**

  ```
  varlıkGünlükKZ₺ = adet_gün_başı × (fiyat_şimdi × kur_şimdi − öncekiKapanış × kur_önceki)
                    + bugünkü alışların (şimdiki değer − alış tutarı)
                    + bugünkü satışların (satış tutarı − gün başı değeri)
  ```
- **Portföy günlük K/Z:**

  ```
  portföyGünlükKZ₺ = Σ varlıkGünlükKZ₺
  günlük%          = portföyGünlükKZ₺ / gün başı toplam değer
  ```

## 6. Nakit ve Canlı Bütçe

```
Yatırılan       = Σ DEPOSIT              (otomatik oluşanlar dahil)
Çekilen         = Σ WITHDRAW
Net Yatırılan   = Yatırılan − Çekilen
Nakit           = Net Yatırılan − Σ alış tutarları + Σ satış tutarları
                  + Σ temettü (net) − Σ hesap ücretleri
Toplam Değer    = Σ piyasaDeğeri₺ + Nakit
Net K/Z         = Toplam Değer − Net Yatırılan
Basit Getiri %  = Net K/Z / Net Yatırılan   (Net Yatırılan ≤ 0 ise "—" gösterilir)
```

**Temel eşitlik.** Bu eşitlik bir test kuralıdır ve her hesaplamada doğrulanır:

```
Net K/Z = Σ gerçekleşmemiş + Σ gerçekleşen + Σ temettü − Σ hesap ücretleri
```

Canlı Bütçe kartında bu kalemler ayrı ayrı gösterilir.

## 7. Portföy Değer Serisi

Grafiğin ve tüm performans metriklerinin kaynağıdır.

```
Her gün d için (ilk işlemden bugüne):
  adet_i(d) = d gününün sonuna kadarki işlemlerden hesaplanan adet
  değer(d)  = Σ adet_i(d) × kapanış_i(d) × kur_i(d) + nakit(d)
  netYatırılan(d) = d'ye kadarki Σ DEPOSIT − Σ WITHDRAW
```

- **Tatil ve hafta sonu:** Fiyatı olmayan günlerde **son geçerli kapanış** kullanılır. Örneğin bayramda BIST fiyatı sabit kalır, kripto değişmeye devam eder.
- **Gün içi aralıklar (1G, 1H):** 1G 5 dakikalık, 1H saatlik fiyatlarla çizilir. Varlıkların
  fiyatları ortak bir zaman ızgarasına hizalanır; eksik noktalarda son fiyat taşınır. Ayrıntı:
  §18.8.
- **Fiyatı hiç olmayan varlık:** Veri kaynağında henüz kapanış yoksa varlık **en son işlem fiyatıyla** değerlenir; ilk kapanış gelince o kullanılır.
- **Önbellek (Faz 3 ✅):**
  - Günlük değerler cihazda saklanır (`portfolio_snapshot`).
  - Geçmiş tarihli bir işlem eklenir veya düzenlenirse yalnızca **o tarihten sonraki** günler yeniden hesaplanır (artımlı hesap). O güne kadarki kayıtlar sessizce yeniden oynatılır, son kapanış ve kur önceki günlerden taşınır.
  - Son kayıtlı gün her açılışta yeniden hesaplanır (o gün "bugün" iken fiyat değişmiş olabilir).
  - Testle doğrulanan kural: herhangi bir günden başlayan artımlı hesap, baştan hesapla **birebir aynı** sonucu verir.
- **Görselleştirme:** Grafiğe gönderilmeden önce seri, LTTB algoritmasıyla şekli bozulmadan ~300 noktaya indirilir.

## 8. Zaman Ağırlıklı Getiri (TWR)

Yatırım fonlarının kullandığı **birimleştirme (unitization)** yöntemidir. Para giriş ve
çıkışlarının getiriyi bozmasını engeller.

> **Not:** Aşağıdaki "pay değeri" ve "pay sayısı" yalnızca **iç hesap** değişkenleridir.
> Uygulama bir fon değil, kişisel portföydür. Bu kavramlar hiçbir ekranda gösterilmez.
> Kullanıcı yalnızca sonuçları görür: TWR, dönemsel getiri tablosu, risk ölçüleri.

```
Başlangıç: ilk para girişi F₁ → payDeğeri = 1,000000 ; paySayısı = F₁

Her d günü için (giriş_d ≥ 0, çıkış_d ≥ 0):
  paySayısı'  = paySayısı_(d−1) + giriş_d / payDeğeri_(d−1)     ← giriş günün başında katılır
  payDeğeri_d = (değer_d + çıkış_d) / paySayısı'                 ← çıkış günün sonunda ayrılır
  paySayısı_d = paySayısı' − çıkış_d / payDeğeri_d

Akış olmayan günlerde:
  payDeğeri_d = değer_d / paySayısı_(d−1)

TWR[a, b] = payDeğeri_b / payDeğeri_a − 1
```

- **Giriş günün başında, çıkış günün sonunda:** Günlük veride paranın gün içinde ne zaman geldiği görünmez, bir varsayım gerekir.
  - Giren para genelde o gün alım yapmak için yatırılır; çıkan para genelde o günkü satıştan gelir.
  - Bu kuralla, alım/satım fiyatının kapanıştan farklı olması sonucu en fazla mevcut paranın o günkü hareketi kadar etkiler.
  - İlk kuralda (giriş de gün sonunda) hata, yatırılan paranın portföye oranıyla büyüyordu. Faz 4'te gerçek fiyatlarla yapılan denemede bulundu. Örnekte büyük bir girişle kapanıştan pahalı yapılan alım, TWR'yi −%47 gösteriyordu; doğrusu +%16,5'ti.
- **Portföy tamamen boşalırsa** (pay sayısı 0): Sonraki ilk para girişi, son bilinen pay değerinden pay alır. Pay değeri serisi kesintisiz devam eder.

**Örnek:**

| Gün | Olay | Değer | Pay Değeri | Pay Sayısı |
|---|---|---|---|---|
| 0 | ₺1.000 yatırıldı | 1.000 | 1,000000 | 1.000,00 |
| 1 | Piyasa %10 yükseldi | 1.100 | 1.100 / 1.000 = 1,100000 | 1.000,00 |
| 2 | Sabah ₺500 yatırıldı, sonra piyasa %6,25 düştü | 1.500 | 1.500 / (1.000 + 500/1,1) = 1,031250 | 1.454,55 |

- **TWR** = 1,03125 / 1 − 1 = **%3,13**. Yatırımın kendisi önce %10 kazandı, sonra %6,25 kaybetti.
- **Basit getiri** = (1.500 − 1.500) / 1.500 = **%0**. Para girişinin zamanlaması kullanıcının aleyhine oldu.

> Her iki rakam da doğrudur, ama farklı sorulara cevap verir.
> TWR "yatırımlarım ne kadar iyi?", basit getiri ve XIRR "ben ne kazandım?" sorusunu yanıtlar.

**Dönemsel getiri tablosu** (1A, 3A, 6A, YB, 1Y, Tümü) TWR ile hesaplanır.
YB = geçen yılın son günündeki pay değerine göre.

## 9. Para Ağırlıklı Getiri (XIRR)

Kullanıcının para giriş-çıkış zamanlarını hesaba katan, yıllıklandırılmış iç verim oranıdır.

```
Σ  CF_i / (1 + r)^((t_i − t_0) / 365) = 0

CF: para yatırma → negatif (yatırımcının cebinden çıkar)
    para çekme   → pozitif
    dönem sonu   → toplam değer, pozitif
```

- **Çözüm yöntemi:** Newton-Raphson. Yakınsamazsa [−%99,99, +%10.000] aralığında ikiye bölme (bisection) yöntemine geçilir. Sonuçlar Excel'in `XIRR` fonksiyonuyla birebir aynı olmalıdır.
- **1 yıldan kısa dönemlerde:** Getiri **yıllıklandırılmaz**, dönemsel getiri gösterilir. Bu, GIPS performans standardının kuralıdır: kısa dönem getirisini yıllığa çevirmek yanıltıcı rakamlar üretir.
- **Örnek:**
  - 01.01.2025: −1.000
  - 01.07.2025: −500
  - 01.01.2026: +1.700 (değer)
  - Sonuç: **XIRR ≈ %16,09**

## 10. Risk Metrikleri

Tüm risk metrikleri **(iç) pay değeri serisinden** hesaplanır. Böylece para giriş/çıkışları riski
olduğundan yüksek göstermez.

```
günlükGetiri_d   = payDeğeri_d / payDeğeri_(d−1) − 1
volatilite       = std(günlükGetiri) × √k
                   k = 365 (portföyde kripto varsa), aksi halde 252
                   (yalnız hisse portföyünde piyasaların kapalı olduğu günler seriden çıkarılır)
maksimumDüşüş    = max_t ( 1 − payDeğeri_t / max_{s≤t} payDeğeri_s )
yıllıkGetiri     = (1 + TWR)^(365 / gün) − 1
```

- **23 Aralık 2026:** Sharpe, Sortino, Beta, korelasyon, Jensen alfası ve ölçüte göre fazla
  getiri uygulamadan kaldırıldı (ekran, hesap ve testleriyle). Kişisel portföyün kısa ve
  düzensiz geçmişinde güvenilir okunmuyorlardı; ölçütle karşılaştırma Analiz › Karşılaştır'da
  aynı para akışlarıyla yapılır (§12). Risksiz faiz ayarı da bu yüzden kalktı.
- **Risk Değeri (1–7):** Yıllık volatiliteye göre Avrupa UCITS fon standardındaki (SRRI) bantlarla hesaplanır.

| Değer | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| Yıllık volatilite | < %0,5 | %0,5–2 | %2–5 | %5–10 | %10–15 | %15–25 | ≥ %25 |

- **Yetersiz veri:** 90 günden kısa geçmişte risk metrikleri "Yetersiz veri" olarak gösterilir.

## 11. Reel Getiri

```
enflasyon[a, b] = TÜFE_b / TÜFE_a − 1
reelGetiri      = (1 + nominalGetiri) / (1 + enflasyon) − 1
```

- **Veri sıklığı:** TÜFE aylık açıklanır. Ay içi günler için iki ay arasında geometrik ara değer kullanılır.
- **Eksik ay:** Henüz açıklanmamış ay için son açıklanan aylık oran sabit varsayılır. Bu durum ekranda *"tahmini"* olarak belirtilir.

## 12. "Ya Olsaydı?" Simülasyonu

**Soru:** Portföye yaptığım her para girişini ve çıkışını, aynı tarihte ve aynı tutarda
ölçüt varlığa (ör. BIST 100) yapsaydım bugün ne olurdu?

### 12.1 Girdiler

- **Akışlar `F_i`** (tarih `t_i`, ₺ tutar), seçilen bazda:
  - **Para giriş/çıkışları** (varsayılan): `DEPOSIT` +, `WITHDRAW` −.
  - **Alım/satım tutarları:** `BUY` toplamı +, `SELL` tutarı −.
- **Dönem filtresi** (ör. 1Y): Dönem başındaki portföy değeri, dönemin ilk günü yapılmış bir para girişi gibi kabul edilir. Ardından dönem içindeki akışlar eklenir.
- **Ölçüt fiyat serisi `B(t)`**, ana para biriminde:

| Ölçüt | Seri |
|---|---|
| BIST 100 / BIST 30 | XU100 / XU030 kapanışı (₺) |
| Gram altın | Ons altın ($) × USD/TRY ÷ 31,1034768 |
| Gram gümüş | Ons gümüş ($) × USD/TRY ÷ 31,1034768 |
| S&P 500, Nasdaq 100, Russell 2000 | Endeks ($) × USD/TRY (aynı gün) |
| Bitcoin | BTC/USD × USD/TRY |
| Dolar/TL | USD/TRY |
| Euro/TL | EUR/TRY |
| TÜFE | TÜFE endeksi (günlük ara değerli) |
| Mevduat | Kullanıcının girdiği yıllık faizle günlük bileşik büyüyen sanal seri. Stopaj ayarlanabilir |

- **USD modunda:** Akışlar kendi tarihlerindeki kurla dolara çevrilir. Ölçütler de USD serisiyle çalışır.

### 12.2 Algoritma

```
pay = 0 ; gerçekleşenÇekiş = 0 ; karşılanamayan = 0
Akışları tarihe göre sırala. Her F_i için:
  fiyat = B(t_i)                         ← t_i gününün kapanışı; yoksa son geçerli kapanış
  F_i > 0 ise: pay += F_i / fiyat
  F_i < 0 ise:
      istenenPay = |F_i| / fiyat
      istenenPay > pay ise:
          karşılanamayan += (istenenPay − pay) × fiyat
          gerçekleşenÇekiş += pay × fiyat
          pay = 0
      değilse:
          pay -= istenenPay
          gerçekleşenÇekiş += |F_i|

değer(t)   = pay(t) × B(t)            ← grafik serisi
netKZ      = değer(bugün) + gerçekleşenÇekiş − Σ girişler
```

**Lig tablosu** ölçütleri **Net K/Z**'ye göre sıralar. Ölçüt, kullanıcının çektiği parayı
karşılayamadıysa (ölçüt çok değer kaybettiyse) değer sütunu tek başına yanıltıcı olur.
Net K/Z ise bu durumda da adil karşılaştırma sağlar.

### 12.3 Her Ölçüt için Hesaplanan Metrikler

| Metrik | Hesap |
|---|---|
| Bugünkü değer | `pay × B(bugün)` |
| Net K/Z ve toplam getiri | Bölüm 6 ile aynı formül |
| Yıllık getiri | Ölçütün akışlarıyla XIRR (Bölüm 9) |
| TWR | `B(son) / B(ilk akış) − 1` |
| Maksimum düşüş, volatilite, Sharpe | Ölçüt serisi üzerinden (Bölüm 10) |
| En iyi ve en kötü ay | Aylık getiriler |
| Portföye fark | Değer farkı (₺) ve yıllık getiri farkı (puan) |

### 12.4 Örnek

| Tarih | Akış | Ölçüt Fiyatı | İşlem | Ölçüt Payı |
|---|---|---|---|---|
| 01.01.2025 | +₺10.000 | 100 | 10.000 / 100 = 100 pay al | 100,0 |
| 01.04.2025 | +₺5.000 | 125 | 5.000 / 125 = 40 pay al | 140,0 |
| 01.07.2025 | −₺3.000 | 80 | 3.000 / 80 = 37,5 pay sat | 102,5 |
| 01.01.2026 (bugün) | — | 110 | — | 102,5 |

| Sonuç | Değer |
|---|---|
| Bugünkü değer | 102,5 × 110 = **₺11.275** |
| Net K/Z | 11.275 + 3.000 − 15.000 = **−₺725** |
| Ölçütün kendi getirisi (TWR) | 110 / 100 − 1 = **+%10,0** |
| Bu akışlarla yatırımcının yıllık getirisi (XIRR) | **≈ −%5,9** |

> Bu örnek, "BIST 100 bu dönemde %10 arttı" bilgisinin "aynı tarihlerde yatırsaydım kazanırdım"
> anlamına gelmediğini gösterir. Bu yüzden uygulama, basit endeks yüzdesi yerine para akışlarını
> bire bir simüle eder.

### 12.5 Bilinen Yaklaşımlar

- **Günlük kapanış:** Akışlar gün içi saatine bakılmaksızın o günün kapanışından işlenir. Piyasanın kapalı olduğu günlerde (hafta sonu, bayram) son kapanış kullanılır.
- **Kur zamanlaması:** ABD endeksleri ve USD/TRY aynı takvim gününün kapanışıyla çarpılır. Kapanış saatleri farklı olduğu için küçük bir zamanlama farkı oluşur. Bu yaklaşım ekranda bilgi notuyla belirtilir.
- **Masraflar:** Ölçütlere komisyon ve vergi uygulanmaz.
- **Temettü:** Endeksler fiyat endeksidir, temettü içermez. "Temettü dahil" ayarı açıksa, mümkün olan ölçütlerde temettüyle düzeltilmiş seri kullanılır (ör. S&P 500 için SPY düzeltilmiş kapanışı).

## 13. Bölünme, Bedelsiz ve Temettü

### 13.1 Bölünme / Bedelsiz (`SPLIT`)

`çarpan` = işlem sonrası adet / işlem öncesi adet. Örneğin %100 bedelsiz → çarpan = 2.

```
adet'      = adet × çarpan
ortalama'  = ortalama / çarpan
toplamMaliyet değişmez
FIFO'da her lotun adedi × çarpan, birim maliyeti ÷ çarpan
```

**Geçmiş değerleme tutarlılığı:** Veri kaynakları geçmiş fiyatları bölünmeye göre
**düzeltilmiş** verir. Bu yüzden geçmiş bir gündeki değer şöyle hesaplanır:

```
değer(d) = adet_ham(d) × kapanış_düzeltilmiş(d) × Π(d'den sonraki bölünme çarpanları)
```

**Otomatik tespit:** Veri kaynağındaki bölünme olayları kullanıcının işlemleriyle karşılaştırılır.
Kullanıcının elinde bulunduğu bir dönemde bölünme olmuş ama `SPLIT` kaydı yoksa şu öneri gösterilir:

> *"THYAO için 15.06.2026 tarihli %100 bedelsiz tespit edildi. Uygulansın mı?"*

Öneri **Portföy ekranının en üstünde** ve varlığın kendi sayfasında görünür (23 Aralık 2026):
**Uygula** kaydı hemen ekler (bildirimdeki "Geri al" ile silinir), **Düzenle** formu dolu açar,
**Yoksay** gizler (yedeğe girer). İki kaynağın birkaç gün arayla bildirdiği bölünme tek öneridir.
Kayıt kendiliğinden eklenmez: İş Yatırım'dan gelen oran fiyatlardan tahmindir, yanlış olabilir;
bedelli sermaye artırımı ise ayrıca alım kaydı ister.

Bu olmadan adet ve değer yanlış çıkar. BIST'te sık görüldüğü için **P0** önceliklidir.

### 13.2 Bedelli Sermaye Artırımı

Rüçhan fiyatından bir `BUY` işlemi olarak girilir. Veri kaynağının fiyat düzeltmesiyle
uyumsuzluk görülürse varlık detayında uyarı gösterilir.

### 13.3 Temettü (`DIVIDEND`)

- **Hesap:** Net tutar = brüt − stopaj. Net tutar nakde eklenir ve getiriye dahil olur.
- **Maliyet etkisi:** Maliyeti düşürmez. Temettü ayrı bir gelir kalemi olarak izlenir.
- **Varlık detayı:** Ek olarak "temettü dahil toplam getiri" gösterilir.

## 14. Hassasiyet ve Yuvarlama

- **Hesaplama:** Tüm para ve adet hesapları **ondalık sayı kütüphanesi** (decimal.js) ile yapılır, JavaScript'in kayan noktalı sayıları kullanılmaz. Örneğin `0,1 + 0,2 = 0,30000000000000004` hatası oluşmaz.
- **Saklama:** Veritabanında tutar ve adetler metin (TEXT) olarak, tam hassasiyetle saklanır.
- **Yuvarlama:** Yalnızca **ekranda gösterirken** yapılır. Yuvarlama kuralı: yarım yukarı (`ROUND_HALF_UP`).

| Değer | Gösterim hassasiyeti |
|---|---|
| ₺ tutarlar | 2 basamak |
| Hisse fiyatı | 2 basamak (₺1'in altındaysa 4) |
| Kripto fiyatı | Fiyata göre 2–8 basamak |
| Kripto adet | En fazla 10 basamak, sondaki sıfırlar atılır |
| Yüzdeler | 2 basamak |

## 15. Doğrulama Kuralları ve Test Senaryoları

### Değişmez Kurallar (her hesaplamada otomatik kontrol)

1. `Net K/Z = Σ gerçekleşmemiş + Σ gerçekleşen + Σ temettü − Σ ücretler`
2. Toplam K/Z, maliyet yönteminden (ortalama / FIFO) bağımsızdır.
3. Bölünme toplam maliyeti değiştirmez.
4. Otomatik para yatırma açıkken nakit hiçbir zaman negatif olmaz.
5. **Tek varlıklı portföy kuralı:** Portföy her an %100 tek bir ölçütten oluşuyorsa (ör. yalnız XU100 fonu, komisyonsuz) iki şey geçerlidir:
   - Portföyün TWR'si ölçütün getirisine eşittir (girişler günün açılışında, yani önceki kapanıştan alıma dönüşüyorsa; çıkışlar kapanıştan satıştan geliyorsa).
   - "Ya Olsaydı?" o ölçüt için portföyle aynı değeri verir (alımlar o günün kapanışından yapılıyorsa).

   Bu, iki motorun birbirini doğruladığı en güçlü testtir.

### Test Senaryoları

| # | Senaryo | Beklenen |
|---|---|---|
| T1 | Bölüm 4.3 örneği | Değerler tablo ile birebir |
| T2 | Bölüm 8 TWR örneği | TWR %3,125 (iç pay değeri 1,03125) |
| T3 | Bölüm 9 XIRR örneği | %16,09 (Excel ile aynı) |
| T4 | Bölüm 12.4 Ya Olsaydı örneği | Değer 11.275, Net K/Z −725 |
| T5 | Bölüm 5.2 kur ayrıştırması | 12.800 + 19.200 = 32.000 |
| T6 | Aynı gün al-sat | Gerçekleşen K/Z doğru, günlük K/Z doğru |
| T7 | Eldekinden fazla satış | Kayıt reddedilir |
| T8 | Geçmiş alışı silmek sonraki satışı geçersiz kılıyor | Uyarı, kayıt tutarlılığı korunur |
| T9 | %100 bedelsiz öncesi ve sonrası değerleme | Grafikte sıçrama yok |
| T10 | Tüm parayı çekip yıllar sonra yeniden yatırma | TWR serisi kesintisiz |
| T11 | Ölçütün karşılayamadığı çekiş | `karşılanamayan` doğru, Net K/Z adil |
| T12 | 8 ondalıklı kripto adetleri, 10.000 işlem | Kuruş hatası yok, hesap < 200 ms |
| T13 | Bayram tatili ve hafta sonu | Son geçerli kapanış kullanılır |
| T14 | USD bazlı raporlama | Akışlar tarihli kurla çevrilir |

## 16. Bilim Paketi (11 Kasım 2026)

Kişinin kendi işlemlerini ve portföyünü, finans araştırmalarında kullanılan yöntemlerle ölçer.
Hiçbiri öneri değildir: ölçüm, okunuşu ve dayandığı kaynak gösterilir (SPK kuralları gereği
kişiye özel al/sat yönlendirmesi yapılmaz). Kaynakların listesi Bilim Rehberi'ndedir
(`src/science/guide.ts`), sayıların doğrulaması [bilim-paketi.md](test-raporu/bilim-paketi.md)
raporundadır.

### 16.1 Varlık Fiyat Geçmişi

Portföyün tuttuğu her varlığın günlük kapanışları tek bir takvim ızgarasına dizilir
(`loadAssetHistory`): hafta sonu ve tatillerde son kapanış taşınır, bölünmeler bugünkü adede göre
düzeltilir (`adjusted`), döviz varlıklar o günün kuru ile TL'ye çevrilir. Izgara, ilk kayıt ile
bugünden 1100 gün öncesinin erken olanından başlar. Risk ve faktör analizleri için fiyat geçmişi
ilk kayıttan önceye de indirilir: her varlık için 400 gün, ABD hisseleri için 1100 gün
(`RISK_LOOKBACK_DAYS`, `FACTOR_LOOKBACK_DAYS`).

### 16.2 Davranış Aynası

**Yatkınlık etkisi (Odean 1998).** Satış yapılan her gün, o sabah elde olan her pozisyon ortalama
maliyetine göre sınıflanır: o gün satılanlar *gerçekleşen kâr (RK) / zarar (RZ)*, tutulanlar o
günün kapanışına göre *kâğıt üzerinde kâr (KK) / zarar (KZ)*.

```
PGR = RK ÷ (RK + KK)        PLR = RZ ÷ (RZ + KZ)        Fark = PGR − PLR
t = Fark ÷ √( PGR(1−PGR)/(RK+KK) + PLR(1−PLR)/(RZ+KZ) )
```

Okuma için en az 5 kâr ve 5 zarar gözlemi gerekir. Fark > 0 ve t ≥ 2: “kârdakileri belirgin
biçimde daha kolay satıyorsun”.

**Aldıkların ve sattıkların (Odean 1999).** Her alış ve satıştan 30, 91, 182 ve 365 gün sonra
varlığın TL fiyatının işlem fiyatına göre değişimi (sonraki bölünmeler dahil) ölçülür; alışların
ve satışların ortalaması karşılaştırılır.

**Sattıktan sonra.** Satılan adetlerin bugünkü TL değeri − satıştan gelen tutar; ayrıca 3 ay
sonraki ortalama fiyat değişimi ile portföyün aynı pencerelerdeki zaman ağırlıklı getirisi.

**Zamanlama farkı (Morningstar “Mind the Gap”).** Para ağırlıklı getiri − zaman ağırlıklı getiri.
Bir yıldan uzun geçmişte yıllık XIRR − yıllık TWR; daha kısada dönem getirileri.

**İşlem sıklığı ve maliyet (Barber ve Odean 2000).**

```
Devir hızı (yıllık)   = min(Σ alış, Σ satış) ÷ ortalama portföy değeri ÷ yıl
Yıllık maliyet oranı  = (komisyonlar + hesap ücretleri) ÷ ortalama değer ÷ yıl
20 yıllık maliyet payı = 1 − (1 − yıllık maliyet oranı)^20
```

Devir: %30 altı düşük, %30–%100 orta, üstü yüksek (kaba ölçek).

**Dört sorunun kısa cevapları.** Ekranda bu ölçümler tek cümleyle söylenir:

| Soru | Cevap kuralı | Veri yetmiyor |
|---|---|---|
| Kârı erken mi satıyorsun? | Fark ≤ 0: Hayır · Fark > 0 ve t ≥ 2: Evet · diğer: Belli değil | 5 kâr ve 5 zarar gözlemi yok |
| Sattıkların sonra ne yaptı? | Bugünkü değer − satış tutarı (1 ₺ altı: aynı) | Satış yok |
| Zamanlaman işe yaradı mı? | Zamanlama farkı × 100 puan (±0,5 puan altı: fark etmedi) | Fark hesaplanamıyor |
| Çok mu işlem yapıyorsun? | Devir düzeyi + komisyon ve ücret toplamı | Alış ya da satış yok |

### 16.3–16.4 Beceri mi Şans mı?, Portföy Sağlığı (kaldırıldı)

23 Aralık 2026'da kaldırıldı: olasılıksal Sharpe (PSR), MinTRL, alpha t istatistiği, riske
katkı, çeşitlendirme oranı ve korelasyon matrisi. Bölüm numaraları eski bağlantılar
bozulmasın diye korunuyor.

### 16.5 Yatırım Planı ve Yeniden Dengeleme

Plan: sınıf hedefleri (BIST, ABD, Kripto, Fon, Döviz, Nakit; toplam %100), sapma bandı
(±3/5/10 puan), tek pozisyon sınırı, risk profili, vade, gözden geçirme sıklığı (6/12 ay). Bir
sınıf eklenmeden önce yazılmış planda o sınıfın hedefi 0'dır.

```
sapmaᵢ        = ağırlıkᵢ − hedefᵢ        (bant dışı: |sapma| > bant)
plana göre farkᵢ = hedefᵢ × toplam − değerᵢ
Plana uyum    = 1 − Σ |sapmaᵢ| ÷ 2
```

**Yeni parayla dengeleme:** yeni para C ile toplam T' = T + C; açıkᵢ = max(0, hedefᵢ·T' − değerᵢ).
C, açıklarla orantılı dağıtılır (açıklar C'den küçükse önce açıklar kapanır, kalan hedeflere
göre). Satış yapılmaz.

### 16.6 Hedef Planlama (Monte Carlo)

Her şey bugünün lirasıyla (reel): aylık ekleme enflasyonla artar. Yıllık beklenen reel getiri μ
ve oynaklık σ ile aylık lognormal getiri:

```
s_yıl = √ln(1 + σ²/(1+μ)²)     m_yıl = ln(1+μ) − s_yıl²/2      (E[1+R] = 1+μ)
gₖ = exp(m_yıl/12 + s_yıl/√12 · Zₖ),   Zₖ ~ N(0,1)
```

Her senaryoda bitiş değeri doğrusal yazılır: `a = başlangıç · Πgₖ`, `b = Σ (katkı başına büyüme)`
(ödeme ay başında), `bitiş = a + C·b`. Böylece %80 olasılık için gereken aylık tutar tam bulunur:
`C₈₀ = (hedef − a)/b` dağılımının %80'lik dilimi. Varsayılan 4.000 senaryo, sabit tohum
(aynı girdi aynı sonuç). Profiller: Temkinli %2 / %6, Dengeli %4 / %11, Büyüme %5 / %17
(karşılaştırma: dünya hisseleri 1900–2024 reel %5,2, tahviller %1,7; Dimson, Marsh, Staunton).
Vergi, komisyon ve kur farkı dahil değildir.

### 16.7 Faktör Analizi (kaldırıldı)

23 Aralık 2026'da kaldırıldı. Kenneth French kütüphanesinden faktör indirme de durdu;
telefonda kalan `FACTOR:*` satırları şema 8 göçüyle silinir.

## 17. BES ve TEFAS Fonları (20 Aralık 2026)

### 17.1 Fonlar

TEFAS'taki yatırım fonları (YAT) ve emeklilik fonları (EMK) `FUND:<KOD>` varlıklarıdır: TL
cinsinden, günde bir fiyat (fonun birim pay değeri). Pay adedi ve fiyat 6 ondalıkla tutulur.
Komisyon önerilmez (TEFAS'ta alım-satım komisyonu yoktur; fon giderleri birim fiyata yansır).
Dağılımda “Fon” ayrı bir piyasa, yatırım planında ayrı bir sınıftır.

### 17.2 BES portföyü

Bir BES sözleşmesi bir portföydür. Sözleşme bilgisi portföyün kaydında durur ve yedeğe girer:
şirket, başlangıç, doğum tarihi, aylık katkı, fon dağılımı, devlet katkısı bakiyeleri, isteğe
bağlı olarak yatan devlet katkısı toplamı.

| Olay | Kayıt |
|---|---|
| **Katkı payı** (tutar T, gün G) | Dağılımdaki her fon için `ALIŞ`: pay = ⌊T × oran ÷ fiyat(G)⌋₆, fiyat = G günü TEFAS fiyatı. Para otomatik “yatırma” olarak girer; böylece *yatırılan = ödenen katkı* |
| **Bakiyeyle başlama** (pay adetleri, ödenen toplam P) | Fonlar başlangıç günü **o günün fiyatıyla** alınmış sayılır (değer V). Sözleşmede `opening = {gün, V, P}` tutulur. Portföyün getirisi ve grafiği bu günden başlar; ömür boyu rakamlar aşağıdaki gibi düzeltilir |
| **Fon değişimi** | Aynı gün `SATIŞ` (eski fon) ve `ALIŞ` (yeni fon), o günün fiyatlarıyla. Takvim yılında satış yapılan gün sayısı = kullanılan değişiklik hakkı (12) |
| **Devlet katkısı** | Fiyatı TEFAS'ta olmayan ayrı bir kese: şirketin bildirdiği bakiye gün gün sözleşmeye yazılır. Kişinin parası olmadığı için portföy değerine ve getirisine **katılmaz**; BES ekranında hak edişiyle gösterilir |

```
Ödenen katkı (ömür boyu) = net yatırılan − V(açılış) + P(açılış)
Getiri                   = fon birikimi + nakit − ödenen katkı
Toplam birikim           = fon birikimi + nakit + devlet katkısı bakiyesi
```

### 17.3 Kurallar (Aralık 2026)

| Kural | Değer | Kaynak |
|---|---|---|
| Devlet katkısı oranı | Katkı payının %20'si (1 Ocak 2026'dan; önce %30), yıllık üst sınır asgari ücretin yıllık tutarının %20'si | Cumhurbaşkanı Kararı, RG 7 Ocak 2026 |
| Hak ediş | 3–6 yıl %15 · 6–10 yıl %35 · 10 yıl ve üstü %60 · 10 yıl + 56 yaş %100 | 4632 sayılı Kanun ek 1. madde |
| Stopaj (yalnız getiriden) | 10 yıldan az %15 · 10 yıl, 56 yaş değil %10 · emeklilik, vefat, maluliyet %5 | GVK geçici 94. madde |
| Fon dağılımı değişikliği | Yılda 12 | BES Yönetmeliği md. 10 |

Süreler sözleşme başlangıcından, yaş doğum tarihinden sayılır (29 Şubat → 28 Şubat).
Emeklilik günü = max(başlangıç + 10 yıl, doğum + 56 yıl).

### 17.4 “Çıkarsam ne alırım?”

Bugünkü değerlerle üç senaryo: bugün, 10. yıl dolunca, emeklilikte.

```
Getiri vergisi       = max(0, getiri) × stopaj oranı(senaryo günü)
Hak edilen DK        = DK bakiyesi × hak ediş oranı(senaryo günü)
DK getirisi vergisi  = max(0, DK bakiyesi − yatan DK) × hak ediş × stopaj   (yatan DK biliniyorsa)
Eline geçen          = fon birikimi + nakit − getiri vergisi + hak edilen DK − DK getirisi vergisi
```

Birikimin büyümesi senaryolara katılmaz (fark yalnızca hak ediş ve vergiden). Şirketin çıkış
kesintileri ve kesin hesabı esastır; ekranda tahmin olduğu yazılıdır.

## 18. Ana Ekran Grafiği (20 Aralık 2026)

Kod: `src/data/view/chart.ts` (hesap), `src/chart/models/portfolio.ts` (çizim modeli). Araştırma:
[arastirma/01-ana-ekran-grafigi.md](arastirma/01-ana-ekran-grafigi.md).

### 18.1 Aralığın Başlangıcı

Bir aralık, başlangıç gününün **kapanışından** ölçülür (gün sonu kuralı). Taban:
`taban = { değer: V(a), net yatırılan: N(a), birim: U(a) }`. Aralık ilk kaydın öncesine
uzanıyorsa ("Tümü" ya da geçmişten uzun aralık) taban `{0, 0, 1}` olur; böylece ilk günün kendi
hareketi de sayılır.

### 18.2 Üç Okuma (Mod)

| Mod | Çizilen çizgi | Neye göre renklenir |
|---|---|---|
| **Değer** | `V(t)` | Net yatırılan `N(t)` (üstü yeşil = kârda); "Bugün"de dünkü kapanış |
| **K/Z** | `V(t) − N(t) − (V(a) − N(a))` | 0 |
| **Getiri %** | `U(t) / U(a) − 1` (zaman ağırlıklı) | 0 |

- K/Z'de para yatırma ve çekme hiçbir zaman kâr ya da zarar gibi görünmez.
- Getiri, Analiz ekranındaki zaman ağırlıklı getiriyle aynı sayıdır. Aralığın üst
  bilgisindeki yüzde de budur (`changeRatio`).
- Net yatırılan çizgisi değer çizgisini ezecek kadar uzaksa (aralığı, verinin aralığının 3
  katından büyükse) eksene sığdırılmaz; band yine doğru renklenir.

### 18.3 Dönem Özeti (seçim yokken)

- Dönem başı, en yüksek ve en düşük (tarihleriyle): seçilen modun çizgisinden okunur.
- En derin düşüş: birim değerin aralık içindeki en büyük zirveden düşüşü.
- Yükselen ve düşen gün: birim değerin bir önceki güne göre arttığı ve azaldığı günler.
  Para girişi ve çıkışı bu sayımı etkilemez.

### 18.4 Bir Noktayı Okumak (tek parmak)

| Alan | Formül |
|---|---|
| Değer, net yatırılan | `V(i)`, `N(i)` |
| O gün | `V(i) − V(i−1) − akış(i)`; yüzde `U(i)/U(i−1) − 1` |
| Dönem K/Z | `V(i) − N(i) − (V(a) − N(a))` |
| Dönem getirisi | `U(i) / U(a) − 1` |
| Zirveden uzaklık | `U(i) / max(U(0..i)) − 1` (ilk kayıttan beri en yüksek düzey) |

O günün kayıtları da listelenir; dokununca kayıt ayrıntısı açılır.

### 18.5 İki Nokta Arasını Ölçmek (iki parmak)

- Getiri `U(b)/U(a) − 1` ve K/Z `(V(b) − N(b)) − (V(a) − N(a))`: aradaki para hareketleri
  hesaba katılmaz.
- Aradaki en yüksek, en düşük ve en derin düşüş.
- **Yıllık hız** `(1 + getiri)^(365/gün) − 1` yalnızca **90 gün ve üzerinde** gösterilir.
  Kısa sürelerin yıllığa çevrilmesi yanıltıcı büyük sayılar verir. Bu sayı geçmişin hızıdır,
  gelecek için tahmin değildir.

### 18.6 İşaretler

Günlük grafiklerde her gün ve her tür için bir rozet çizilir: `+` yatırma, `−` çekme, `A` alış,
`S` satış, `T` temettü, `Ü` hesap ücreti. Bir alış için otomatik oluşan yatırma, alışın parçası
sayılır. Aynı yere düşen rozetlerden en önemlisi görünür: satış > alış > temettü > çekme >
yatırma > ücret. Halka, orada birden çok kayıt olduğunu gösterir. Dokununca kayıtlar açılır.

### 18.7 Karşılaştırma

Getiri modunda aynı günlerin BIST 100 değişimi yazılır: `P(son) / P(ilk) − 1`. Bu bir
karşılaştırmadır, tavsiye değildir.

### 18.8 Gün İçi (1G ve 1H)

Kod: `src/domain/intraday.ts` (hesap), `src/data/service/intraday.ts` (fiyatlar). Testler:
`src/data/__tests__/intraday.test.ts`.

| Aralık | Fiyat adımı | Başlangıç (`t0`) | Taban |
|---|---|---|---|
| **1G** | 5 dakika | Dünün kapanışı (İstanbul 24:00) | Dünkü kapanış değeri, "Dün" çizgisi |
| **1H** | 1 saat | 7 gün önceki günün kapanışı | O günün değeri |

**Saatlik seri ve geriye kaydırma (25 Aralık 2026).** Saatlik seri yalnızca son haftayı değil,
**ilk kayıttan bir önceki güne** kadar (küçük kartta en çok 45, tam ekranda en çok 90 gün)
yüklenir. 1H'de küçük kartta ‹ › ile hafta hafta geri gidilir; tam ekranda parmakla kaydırılır.
Aynı seriden şunlar da saatlik çizilir:

- **1A** her zaman.
- **Kayıtlar 45 günden yeniyse** 3A, 6A, 1Y, YB ve Tümü de (10 – 20 günlük nokta bir şey
  anlatmaz). Kayıtlar eskidikçe bu aralıklar yine günlük noktalarla çizilir.

Mum ve karşılaştırma günlerden yapılır: Mum seçiliyken (K/Z, Getiri %) ya da karşılaştırma
açıkken günlük seri çizilir. İlk kayıttan önceki sıfır değerli saatler atılır; aralık ilk
kayda uzanıyorsa getiri günlük grafikteki gibi **yatırılan paradan** ölçülür (taban: değer 0,
birim 1). Kayıt işaretleri, kendisinden sonraki ilk saat noktasına konur. Saatlik grafikte
göstergeler gün değil **saat** sayar (ekranda yazılır).

- **Fiyat yolu:** Her varlık için `t0`'daki fiyat, ardından her çubuğun **bitişinde** kapanışı,
  en sonda da güncel fiyat. Başlangıç fiyatı 1G'de kaynağın "önceki kapanışı", 1H'de o günün
  kayıtlı kapanışıdır; yoksa ilk çubuğun açılışı.
- **Adetler o anın adetleri:** Her noktada `t` anına kadarki işlemler defterden yeniden
  oynatılır. Öğlen alınan hisse öğlene kadar değere girmez; yatırılan para o andan itibaren
  nakittir. İlk noktada `t0` anındaki işlem sayılmaz (önceki günün kapanışına aittir).
- **Değer:** `V(t) = Σ adet_i(t) × fiyat_i(t) × kur_i(t) + nakit(t)`. Kur da aynı yolla (Dolar/TL
  çubukları) izlenir.
- **Getiri sürekliliği:** Birim değer, günlük serinin `t0` günündeki birim değerinden devam eder
  (`unitize(noktalar, başlangıç)`). Böylece 1G getirisi, ana ekrandaki "bugün" getirisiyle ve
  1A grafiğinin son gününün hareketiyle aynı hesaptır; zirveden uzaklık da ilk kayıttan beri
  en yüksek düzeye göre ölçülür.
- **Çubuğu olmayan varlık:**
  - Fonlar günde bir fiyatlanır: `t0`'dan sonraki her kapanış o günün 18:00'inde (İstanbul)
    yola eklenir.
  - Kaynağı yanıt vermeyen varlık son fiyatıyla sabit kalır, grafiğin altında
    "… için gün içi fiyat alınamadı" yazılır. Grafik uydurulmaz.
  - Seans dışında çubuk gelmez; fiyat son kapanışta düz kalır.
- **Önbellek:** Çubuklar telefonda kısa süre tutulur: 1G 60 sn, 1H 5 dk.
- **Okuma:** Nokta dökümünde saat yazılır ("O saat", 1H'de "18 Ara 14:35"); ölçümde süre
  ("2 sa 15 dk"); dönem özetinde yükselen ve düşen **saat** sayılır. Yıllık hız gün içinde
  gösterilmez.
- **Örnek portföy ve web önizleme:** Fiyatlar kurgusaldır. Her gün, önceki kapanıştan o günün
  kapanışına (bugün: güncel fiyata) seans saatleri içinde tohumlu rastgele bir köprü çizilir.
  Saatlik çubuklar 5 dakikalıklardan türetilir; aynı gün 1G'de ve 1H'de aynı görünür. Piyasa
  kapalıyken bile kurgusal fiyat değişmişse bu hareket bütün güne yayılır. Gerçek varlıklar
  için kurgusal çubuk asla kullanılmaz.

### 18.9 Tam Ekran Grafik

Kod: `src/chart/core/candles.ts` (mumlar), `src/chart/models/full.ts` (çizim modeli),
`src/chart/models/fullReading.ts` (üst bilgi), `src/app/grafik.tsx` (ekran),
`src/components/chart/ChartDock.tsx` (alt panel), `src/components/chart/IndicatorUi.tsx`
(gösterge sayfası, ayarlar, lejant). Testler: `src/chart/__tests__/full.test.ts`.

Ana karttaki ve varlık sayfasındaki genişlet düğmesiyle açılır. Tek parmak pencereyi kaydırır,
iki parmak yakınlaştırır, basılı tutmak noktayı okur, çift dokunmak hepsini gösterir. Cetvel
açıkken tek parmak iki nokta arasını ölçer. Grafik türü, mum süresi, ölçek ve göstergeler
hatırlanır (portföy ve varlık için ayrı).

**Geri sayım (25 Aralık 2026).** Varlık grafiğinde eksendeki son fiyat etiketine dokunmak,
altında oluşmakta olan mumun kapanışına kalan süreyi açar ya da kapatır (hatırlanır). Çizgi ve
alan grafiğinde günlük mum sayılır. Kurallar (`barClosesAt`, `src/data/market/session.ts`):

| Piyasa | 1 sa | 4 sa | Gün | Hafta / Ay |
|---|---|---|---|---|
| Kripto | saat başı | UTC 4 saatlik dilim | İstanbul 24:00 | Pazartesi 00:00 / ayın 1'i 00:00 |
| Döviz, emtia | saat başı | UTC dilimi | İstanbul 24:00 | Cuma 22:00 UTC / ayın son iş günü |
| BIST | saat başı | UTC dilimi | seans kapanışı (18:00; yarım gün 12:30) | son seansın kapanışı |
| ABD | buçuklar | UTC dilimi + 30 dk | New York 16:00 | son seansın kapanışı |

Hiçbiri seans kapanışını aşmaz. Piyasa kapalıysa (ya da haftanın, ayın son seansı bittiyse)
"kapalı" yazar. Tatiller uygulamadaki takvimden (2026 – 2027) gelir; ABD'nin erken kapanış
günleri hesaba katılmaz. Fonlarda sayaç yoktur (günde bir fiyat). Süre telefonun saatine göre
hesaplanır; kaynağın gecikmesini göstermez.

**Grafik türü ve ölçek**

| Mod | Çizgi / Alan | Mum | Ölçek |
|---|---|---|---|
| Değer | Çizgi net yatırılana göre renklenir; alan tek renk. Net yatırılan kesik çizgi | Yok | Doğrusal, log, % |
| K/Z | Çizgi 0'a göre renklenir | K/Z serisinin mumları | Doğrusal |
| Getiri % | Birim değer `U` tek renk; eksen penceredeki ilk noktadan % | `U` mumları | Doğrusal, log |

- Değer modunda mum çizilmez: para girişi ve çıkışı mumu yükseliş ya da düşüş gibi gösterirdi.
- **% ölçek:** Etiketler pencerenin ilk görünen noktasından değişimdir: `v / v(ilk) − 1`.
  Pencere kaydıkça 0 noktası da kayar. Getiri modunda bu hep açıktır; log ölçekte de çalışır.

**Mumlar (1 saat, 4 saat, gün, hafta, ay)**

Günlük noktalar döneme göre gruplanır. Hafta ISO haftasıdır (pazartesi başlar), ay takvim
ayıdır. Varlıkta saatlik mumlar kaynakların saatlik çubuklarından gelir
(`src/data/service/assetBars.ts`). Grafik önce son 30 günü çizer, ardından **tüm geçmişi**
arkadan ekler (ekrandaki pencere aynı anda kalır): 1 sa için **1 yıl**, 4 sa için **4 yıl**.
Binance `1h` / `4h`, bir istekte 1 000 mum verdiğinden sayfa sayfa; hisse ve endekste Yahoo
`60m` (`range` 7 güne kadar `7d`, 31 güne kadar `1mo`, 92 güne kadar `3mo`; daha uzunsa
`period1`/`period2` ile en çok 2 yıl, kabul etmezse `3mo`). Kaynağın verebildiği kadar gider:
Yahoo saatlikleri 2 yıl, CoinGecko 90 gün saklar. Beş dakikada bir yalnız son 30 gün yeniden
okunur ve eldekine eklenir. Temsili (örnek portföy, web) veride geçmiş 90 / 180 gündür.
Göstergeler elde ne kadar mum varsa onlardan hesaplanır: MA200 4 saatlikte 33 gün ister, bu
yüzden geçmiş yüklenmeden görünmez. Bir saatlik mum bir
çubuktur. **4 saatlik** mum, çubukları UTC'ye göre 4 saatlik dilimlere (`⌊t / 4 sa⌋`) toplar;
borsalar da 4 saatlik mumu böyle keser. Saatlik veri okunamazsa (bağlantı yok, fon) günlük
mumlar çizilir ve bu yazılır. Örnek portföy ve web önizlemesi temsili çubuk kullanır.
Binance'te olmayan bir coini KuCoin, Gate veya MEXC işliyorsa saatlik ve 5 dakikalık çubuklar
o borsanın gerçek mumlarıdır ([03 §6.9](03-TEKNIK-MIMARI.md#69-binancete-olmayan-coinler-için-borsalar-kucoin-gate-mexc-21-aralık-2026)):
fitilleri gerçektir, 4 saatlik mumlar onlardan toplanır. Son 40 günün günlük mumu saatlik
mumlardan İstanbul gününe göre toplanır (ilk açılış, en yüksek, en düşük, son kapanış).
Hiçbir borsada olmayan, yalnız CoinGecko'da olan coinlerde saatlik çubuk saatlik fiyattan yapılır,
fitili yoktur; **4 saatlik** mum ise CoinGecko'nun gerçek 4 saatlik mumudur (son 30 gün), son
dilim saatlik fiyatlardan tamamlanır. Bu coinlerde günlük mumun açılış, en yüksek ve en düşüğü
son 90 gün için saatlik fiyatlardan çıkar; saat arasındaki iğneyi görmediği için gerçek
aralıktan biraz dar olabilir.

**Fiyat yazımı:** Üst bilgide fiyat ve değişim 1'in üstünde 2, 0,01'e kadar 4 ondalıkla,
daha küçük fiyatta dört anlamlı basamakla yazılır (`$0,004615`).

- **Kapanış** dönemin son kapanışıdır.
- **Açılış** ilk günün kendi açılışıdır. Kaynak vermediyse önceki kapanış, o da yoksa ilk
  kapanış kullanılır. Portföy serisinin açılışı yoktur; mumlar birbirine bağlanır.
- **En yüksek / en düşük** günlerin kendi en yüksek ve en düşükleridir; bilinmiyorsa kapanışlar
  kullanılır. Gövdenin içine düşmez.
- Bir mum, çizildiği **kapanış** noktasını temsil eder. Okuma, cetvel ve % ekseninin 0'ı bu
  noktadan ölçülür; üst bilgi ile eksen her zaman aynı değişimi okur.
- Penceredeki **en yüksek ve en düşük** etiketleri mumda fitillerden okunur.
- Mumun okumasında açılış (A), en yüksek (Y), en düşük (D), kapanış (K) ve mumun değişimi
  yazılır. K/Z mumunda değişim tutardır (`K − A`), Getiri mumunda yüzdedir (`K / A − 1`).
- Aynı mumun farklı günlerindeki aynı tür kayıtlar tek rozette birleşir; dokununca hepsi
  listelenir.
- **Çizim:** Mumun genişliği aralığa göre değişir; ölçüler cihaz pikseline oturtulur. Fitil 1
  piksel, gövde iki yanında birer piksel boşlukla fitilden geniştir. Bu sığmayacak kadar sık
  mumda (örn. Tümü) her mum en düşükten en yükseğe tek bir çubuktur.

**Üst bilgi**

| Durum | Ölçülen aralık | Yazılanlar |
|---|---|---|
| Seçim yok | Görünen pencerenin ilk ve son noktası | Değer / K/Z / getiri, gün sayısı, en derin düşüş |
| Basılı tutma | Pencerenin ilk noktasından o noktaya | O noktanın değeri ("pencere başından"), mumda A/Y/D/K |
| Cetvel | İki nokta arası | §18.5'teki ölçüm, 90 gün ve üzerinde yıllık hız |

Hesap §18.4 ve §18.5'tekiyle aynıdır: K/Z'ye para hareketi girmez, getiri zaman ağırlıklıdır.
Varlıkta fiyattan okunur: `fiyat(b) − fiyat(a)`, `fiyat(b) / fiyat(a) − 1`.

**Göstergeler:** 29 gösterge; formüller ve doğrulama §18.11'dedir. Ucuzluk paneli §18.12.

**Karşılaştırma (Getiri modu)**

Seçilen göstergeler (BIST 100, altın, enflasyon, döviz…) aynı günlerin fiyatlarıyla çizilir.
Her çizgi, pencerenin ilk görünen noktasında portföyle aynı yerden başlar:
`çizgi(t) = P(t) × U(ilk) / P(ilk)`. Böylece eksendeki % ikisi için de aynı günden ölçülür.
Dolar bazında gösterimde karşılaştırmalar da dolara çevrilir (§20). Bu bir karşılaştırmadır,
tavsiye değildir.

**Hedef çizgisi (Değer modu)**

Plan › Hedefler'deki ilk hedefin tutarı yatay çizgi olarak çizilir. Hedef lira cinsindendir;
dolar bazında gösterimde çizilmez.

**Varlık grafiği**

Kayıtlı günlük fiyatlar (açılış, en yüksek, en düşük biliniyorsa onlarla) çizilir. Pozisyon
varsa ortalama maliyet kesik çizgidir; çizgi türünde renk bu maliyetin üstünde yeşil, altında
kırmızıdır. Fiyat varlığın kendi para birimindedir.

**Eksen ölçeği (22 Aralık 2026)**

Kod: `src/chart/core/geometry.ts` (`paneScale`'in `zoom`'u), `src/chart/render/ChartView.tsx`.
Testler: `src/chart/__tests__/axes.test.ts`.

- Her panelin otomatik aralığı `[min, max]` (etiket payıyla) önce hesaplanır; değer ekseni
  sürüklenince bir çarpan `z` uygulanır: orta `m = (min + max) / 2`, yarı genişlik
  `(max − min) / 2 · z`. Log ölçekte aynı işlem logaritmalar üzerinde yapılır.
- `z = z₀ · e^(Δy / 160)` (Δy piksel, yukarı eksi): 160 piksel yukarı aralığı ≈ %37'sine indirir.
  `z` 0,08 ile 12 arasında tutulur. Çarpan panel kimliğine göre saklanır; pencere kaydıkça
  otomatik aralık yeniden hesaplanır, çarpan korunur. Yeni veri ya da çift dokunuş sıfırlar.
- Zaman ekseni: pencere, sağ kenar sabit kalacak şekilde `e^(Δx / 160)` oranında yakınlaşır
  (sağa = daha az mum).
- **Oynak hareket:** çarpandan sonra aralık kendi genişliğinin `k` katı kadar kaydırılır:
  `[min + k·(max − min), max + k·(max − min)]` (log ölçekte logaritmalar üzerinde). Parmak `Δy`
  piksel inince `k = k₀ + Δy / panel yüksekliği`; yani çizgi parmakla aynı mesafeyi iner.
  `k` panel kimliğine göre saklanır; çift dokunuş, Sabit'e dönüş ya da yeni veri sıfırlar.
- **Panel yükseklikleri:** kullanılabilir yükseklik panellerin ağırlıkları oranında paylaşılır
  (ana grafik 1, gösterge 0,3). Ayırıcı `Δy` piksel çekilince yalnızca iki komşu panel değişir:
  `w_üst += Δy · w_üst / h_üst`, `w_alt −= aynı miktar`; `Δy`, iki panel de en az 36 piksel
  kalacak şekilde sınırlanır (`dragGap`, `src/chart/render/layout.ts`).

**İşlem işaretleri:** Maliyete dokununca her alış ve satış, kaydın zamanının düştüğü mumda
(gün, hafta, ay ya da saatlik çubuk; rozetlerle aynı kural) ve **işlem fiyatında** çizilir.
Fiyatı ya da adedi olmayan kayıt atlanır.

**İmleç görünümü:** Kesik desenler kalınlıkla büyür (kısa `3k, 4k`, uzun `8k, 5k`, noktalı
`0, 3,5k`; `k = max(1, kalınlık)`). Kalınlık ince 0,75, orta 1, kalın 1,6 piksel; nokta
yarıçapı küçük 2,5, orta 4, büyük 5,5 piksel (çevresinde zemin renginde halka).

- **Yatay çizgiler (23 Aralık 2026):** `IndicatorChoice.look` (`LevelLook`) bir alt panel
  göstergesinin seviyelerini ve görünümünü taşır: `values` (göstergenin kendi `levels`'ı yerine;
  boş liste: hiç), `dash` (`dashed` [3, 4] · `dotted` [0,1, 3,5] yuvarlak uçla nokta · `solid`),
  `width` (1 · 1,6 · 2,4), `color` (`soft` = soluk eksen rengi, ya da gösterge renk adı),
  `labels` (değeri eksende kutuda yazar) ve `grid: false` (panelin değer ızgarası çizilmez,
  etiketler kalır; `Pane.grid`). `levelsOf(choice)` çizilecek değerleri verir. Kullanıcının
  `values`'ı `Pane.include`'a eklenir, böylece görünür kalır. `choiceKey` parametrelere bakar;
  çizgi ayarı göstergenin kimliğini değiştirmez.

### 18.10 Çizim Araçları

Kod: `src/chart/core/drawings.ts` (geometri, isabet, mıknatıs, pozisyon hesabı),
`src/chart/render/drawLayer.ts` (çizim), `src/chart/render/ChartView.tsx` (hareketler),
`src/components/chart/DrawingBar.tsx` (araç satırı, panel). Testler:
`src/chart/__tests__/drawings.test.ts`.

**Çapa.** Her nokta bir **an** (`t`, epoch ms) ve bir **fiyat**tır (`p`); ekrandaki piksel
saklanmaz. An, grafiğin noktaları arasında kesirli bir sıraya çevrilir: iki nokta arasındaki
an doğrusal olarak araya düşer, son noktadan sonrası son adımların (en çok 20) ortalama
aralığıyla uzatılır. Bu yüzden çizim yakınlaştırma, kaydırma, mum süresi (1 sa → gün) ve
ekran yönü değişince aynı ana ve fiyata bağlı kalır. Log ölçekte çizgiler ekrandaki düz
çizgidir (TradingView gibi).

**Mıknatıs.** Parmağın altındaki an en yakın noktaya yuvarlanır (son noktadan sonra tam adım).
Mıknatıs açıksa o mumun A/Y/D/K fiyatlarından ekranda 26 px içinde en yakını seçilir, yoksa
parmağın fiyatı kalır.

**İsabet.** Seçili çizimin tutamaçları önce denenir (24 px), sonra çizimlerin gövdeleri (çizgiye
14 px; kanal ve pozisyon kutusunun içi), en son çizilen en üsttedir. Gövdeyi sürüklemek
çizimi tam mum ve ekrandaki fiyat farkı kadar taşır.

**Ölçüler.**

| Çizim | Hesap |
|---|---|
| Yatay | Son fiyata uzaklık: `seviye / son − 1` |
| Trend | `p(sağ) / p(sol) − 1`, mum sayısı = iki ucun sıra farkı |
| Kanal | Sağ uçta iki çizginin fiyatı: `üst / alt − 1` |

**Pozisyon (Uzun / Kısa).** Giriş `E`, hedef `H`, stop `S`, adet `q` (isteğe bağlı):

- Kazanç mesafesi `|H − E|`, risk `|E − S|`, **R/K** `= |H − E| / |E − S|` (risk 0 ise yok).
- Hedef % `= |H − E| / E`, stop % `= −|E − S| / E`; tutarlar `q × |H − E|` ve `−q × |E − S|`.
- Uzunda hedef girişin üstünde, stop altında kalır; kısada tersi. Tutamaçlar bunu bozamaz.
  Giriş tutamacı hedef ve stopu aynı fark kadar taşır. **Yönü çevir:** `H' = 2E − H`,
  `S' = 2E − S` (R/K değişmez).
- **Sonuç:** Giriş mumunun kendisi sayılmaz (işlem kapanışında başlar). Sonraki mumlardan kutunun
  bitiş anına kadar ilk olarak uzunda `Y ≥ H` (kısada `D ≤ H`) olan mum **hedef**, `D ≤ S`
  (kısada `Y ≥ S`) olan **stop** sayılır. Bir mum ikisine de ulaştıysa sıra mumdan
  anlaşılamaz: "aynı mumda ikisi de" yazılır. Hiçbiri yoksa **açık**tır; değişim son okunan
  kapanışla `±(K − E) / E`. Giriş son noktadan sonraysa "başlamadı".
- İlk hedef ve stop görünen fiyat aralığının %12 ve %6'sına konur (2:1). Bu yalnızca
  tutamaçların tutulabilmesi içindir; seviyeyi kullanıcı belirler, uygulama önermez.

**Saklama.** Çizimler ayarlarda varlık kimliğine göre durur (`chartDrawings`) ve yedeğe girer.
Geri yüklemede her çizim denetlenir (`cleanDrawings`): türü, nokta sayısı, sonlu ve pozitif
fiyatlar; bozuk olan atlanır. Her şeyi sıfırla çizimleri de siler.

### 18.11 Göstergeler

Kod: `src/chart/core/ta.ts` (Pine'ın `ta.*` işlevleri), `src/chart/core/studies.ts` (göstergeler),
`src/chart/core/indicators.ts` (liste, parametreler, gösterim), `src/chart/models/full.ts`
(grafiğe ekleme). Testler: `src/chart/__tests__/studies.test.ts`. Bağımsız kontrol:
`scripts/pine/emulator.py`.

**Kural:** Her gösterge yayımlanmış Pine Script kaynağından (ya da TradingView'in aynı adlı
yerleşik göstergesinden) satır satır yazılmıştır. Grafikteki çizgi bu hesabın kendisidir;
görsel bir yaklaşık değil.

**Girdi.** Mumlar (A/Y/D/K). Varlıkta günlük veya saatlik çubuklar; portföyde mum yoksa her
noktanın A = Y = D = K = değerdir (gün içi tepe ve dip bilinmez). Hacim tutulmadığı için hacim
isteyen gösterge ya da mod yoktur.

**Pine kuralları** (`ta.ts`):

- `na` içeren bir pencere `na` verir (`sma`, `wma`, `highest`, `stdev`…).
- `ema` ve `rma` ilk `n` sonlu değerin basit ortalamasıyla başlar; `ema` için `α = 2/(n+1)`,
  `rma` (Wilder) için `α = 1/n`.
- Sıfıra bölme `na`; `na` ile karşılaştırma yanlış; `nz(x)` `na` yerine 0.
- `ta.tr` değişkeni ilk mumda `na`dır; `ta.atr` ilk mumda `Y − D` kullanır.
- `stdev` nüfus standart sapmasıdır (`n`'e bölünür). `valuewhen(koşul, x, k)`: koşulun doğru
  olduğu sondan `k`'ncı mumdaki `x`. `fixnan`: `na` yerine son geçerli değer.

**MavilimW ailesi** (fikir @mavilim0732; Pine: Kıvanç Özbilgiç)

| Gösterge | Hesap |
|---|---|
| MavilimW (3, 5) | `M1 = wma(K, 3)`, `M2 = wma(M1, 5)`, `M3 = wma(M2, 8)`, `M4 = wma(M3, 13)`, `M5 = wma(M4, 21)`, `MAVW = wma(M5, 34)`. Uzunluklar Fibonacci gibi büyür. Renk: önceki değerden büyükse mavi, küçükse kırmızı, eşitse sarı |
| MavW Ortalamaları | MavilimW'nin üç kopyası: `max(K[1], Y)` üstünde UBYZ, `K` üstünde MAVW, `min(K[1], D)` üstünde ABYZ |
| A2MK (10, 6) | `orta = (max(K[1], Y) + min(K[1], D)) / 2`, `SR1 = ema(orta, 10)`; `k4 = ema(highest(SR1, 3), 6)`, `k5 = ema(lowest(SR1, 3), 6)`; sarı çizgi `SR1 > k4` ise `k5`, değilse `k4`. Alt panelde, fiyatın biriminde |
| TrendStop (14) | `MACD = ema(K, 12) − ema(K, 26)`; +DI / −DI `rma(…, 14)` ile. `MACD > 0` ve `+DI > −DI` olan son mumun kapanışı yeşil çizgi; kırmızı çizgi bunun %2,5 altı. Orijinalin "normal" modu (VWAP modu hacim ister) |

MavilimW ilk 78 mumda çizilmez: altı ortalamanın ısınması `3 + 5 + 8 + 13 + 21 + 34 − 6`.

**Anıl Özekşi ve Kıvanç Özbilgiç**

| Gösterge | Hesap |
|---|---|
| OTT (2, %1,4) | Destek: VAR ortalaması, `VAR = α·|CMO9|·K + (1 − α·|CMO9|)·VAR[1]`, `α = 2/(n+1)`, CMO9 son 9 mumun artış ve azalış toplamından. İzleyen stop: yükselişte `VAR × (1 − %/100)` (aşağı inmez), düşüşte `VAR × (1 + %/100)` (yukarı çıkmaz); VAR karşı stopu geçince yön döner. `OTT = stop × (200 ± %) / 200` (VAR stopun üstündeyse +). Orijinal gibi iki mum kaydırılarak (`OTT[2]`) çizilir |
| MOST (3, %2) | `ema(K, 3)` ve aynı izleyen stop (kaydırma yok) |
| HOTT · LOTT (2, %0,6, 10, 10) | OTT'nin `highest(Y, 10)` ve `lowest(D, 10)` üstünde hesaplanmışı |
| AlphaTrend (1, 14) | `ATR = sma(tr, 14)`; `RSI(14) ≥ 50` ise `max(D − ATR, AT[1])`, değilse `min(Y + ATR, AT[1])` (ilk değer `nz` ile 0). AT ile iki mum öncesi `AT[2]` arası yeşil / kırmızı dolgu. Orijinalin "hacim yok" modu (varsayılan mod MFI ister) |
| SuperTrend (10, 3) | `orta = (Y + D) / 2`; alt bant `orta − 3·ATR10` (önceki kapanış üstündeyse yükselir, inmez), üst bant `orta + 3·ATR10` (inmez gibi tersine). Kapanış karşı bandı geçince yön döner; yükselişte yalnız alt bant (yeşil), düşüşte yalnız üst bant (kırmızı) çizilir |
| Tillson T3 (8, 0,7) | Kaynak `(Y + D + 2K) / 4`; altı kez arka arkaya `ema(·, 8)`; `T3 = c1·e6 + c2·e5 + c3·e4 + c4·e3`, `c1 = −a³`, `c2 = 3a² + 3a³`, `c3 = −6a² − 3a − 3a³`, `c4 = 1 + 3a + a³ + 3a²`. Yükselirken yeşil, düşerken kırmızı |
| İzleyen stop | `valuewhen(D > D[1], D[1], 1)`: dibi yükselen sondan ikinci mumun önceki dibi |

**Ortalamalar, bantlar, bulut** (TradingView yerleşikleri)

| Gösterge | Hesap |
|---|---|
| HO n / ÜO n / WMA n | `sma`, `ema`, `wma` (ağırlıklar 1…n) |
| Hull (HMA n) | `wma(2·wma(K, n/2) − wma(K, n), √n)` (yarım ve kök aşağı yuvarlanır) |
| Bollinger (20, 2) | `sma(K, 20) ± 2·stdev(K, 20)` |
| Keltner (20, 2) | `ema(K, 20) ± 2·atr(10)` |
| Donchian (20) | `highest(Y, 20)`, `lowest(D, 20)`, ortası |
| Ichimoku (9, 26, 52, 26) | Dönüşüm ve taban: dönemin `(en yüksek + en düşük) / 2`'si. Öncü A = `(dönüşüm + taban) / 2`, öncü B = 52 mumun ortası; ikisi 25 mum ileri çizilir (son mumun ötesine taşar). Gecikmeli = kapanış 25 mum geri. A > B yeşil, A < B kırmızı bulut; kesişme noktası tam hesaplanır |
| Parabolik SAR (0,02, 0,02, 0,2) | Pine `ta.sar` adım adım; noktalarla |

**Osilatörler** (alt panel, yalnız varlıkta)

| Gösterge | Hesap |
|---|---|
| RSI 14 | `rma` ile ortalama artış `u` ve azalış `d`; `d = 0` ise 100, `u = 0` ise 0, değilse `100 − 100 / (1 + u/d)`. 70 / 30 çizgili |
| MACD (12, 26, 9) | `ema12 − ema26`, sinyal `ema(MACD, 9)`, çubuk `MACD − sinyal`. Çubuk 0'ın üstünde büyürken koyu yeşil, küçülürken açık; altında büyürken koyu kırmızı, küçülürken açık |
| MATEA (1, 24, 120; 2, 24) | Moving Average Trend Expansion Analysis (RicardoSantos, Pine v5, MPL-2.0). `osc1 = (sma(K, 1) − sma(K, 24)) / K · 100`, `osc2 = (sma(K, 1) − sma(K, 120)) / K · 100`; hızlı `sma(osc1, 2)` ince çubuk, trend `sma(osc2, 24)` geniş sütun, ikisinin de çizgisi. Renk kaynaktaki `switch`: bir önceki mumdan yüksek ve 0'ın üstünde yeşil, yüksek ve altında zeytin, düşük ve altında bordo, düşük ve üstünde turuncu, aksi hâlde (eşit, 0 ya da önceki yok) siyah. 0 ve ±1 çizgileri. **Sinyal işaretleri** (ayar, varsayılan kapalı; kaynakta `hidesignals = true`): `upper` trendin 0'dan başlayan en yüksek değeri, `lower` en düşüğü (`nz(upper[1])`); `ta.cross(trend, 0)` olan mumda `upper`'da, `ta.cross(hızlı, 0)` olan mumda `lower`'da bir artı; kesen çizgi 0'ın üstündeyse yeşil, değilse bordo. `ta.cross` = `crossover` (x > 0, x[1] ≤ 0) ya da `crossunder` (x < 0, x[1] ≥ 0). Siyah çizgiler koyu temada okunsun diye ikincil metin renginde |
| Stokastik (14, 1, 3) | `%K = sma(100·(K − lowest(D, 14)) / (highest(Y, 14) − lowest(D, 14)), 1)`, `%D = sma(%K, 3)`. 80 / 20 |
| Stokastik RSI (3, 3, 14, 14) | Stokastik formülü RSI 14'ün üstünde; `%K = sma(·, 3)`, `%D = sma(%K, 3)` |
| ADX · DMI (14, 14) | +DM / −DM ilk mumda `na`; `+DI = 100·rma(+DM)/rma(TR)`; `ADX = 100·rma(|+DI − −DI| / (+DI + −DI), 14)`. 25 çizgili |
| CCI 20 | `(t − sma(t)) / (0,015 · ortalama mutlak sapma)`, `t = (Y + D + K) / 3`. ±100 |
| Williams %R 14 | `100·(K − highest(Y)) / (highest(Y) − lowest(D))`, 0 ile −100 arası. −20 / −80 |
| ATR 14 | `rma(tr, 14)` |

**Risk:** Zirveden düşüş `v(t) / max(v(0..t)) − 1`. Portföyde birim değer (`U`) ile ölçülür;
para girişi yükseliş, çıkışı düşüş sayılmaz.

**Gösterim (değerler değişmez, yalnızca gizlenir):**

- Isınmamış mumlar (`na`) çizilmez; lejantta değer yazılmaz.
- OTT, HOTT · LOTT: VAR, Pine'daki `nz` yüzünden 0'dan başlar. İlk değerin VAR'daki payı
  (`Π(1 − α·|CMO|)`) %0,1'in altına inene kadar çizgi gizlenir.
- AlphaTrend: `nz` kaynaklı baştaki 0'lar gizlenir.
- Parametreler sınırlar içine kırpılır (örn. HO en çok 400 mum); aynı gösterge aynı parametrelerle
  iki kez eklenemez.

**Doğrulama.** `scripts/pine/emulator.py` Pine'ın çalışma modelini (her mumda bir kez, `x[1]`
geçmişi, `var` ve `nz`) Python'da ayrıca kurar ve göstergeleri orijinal kaynakların yapısıyla,
TypeScript koduna bakmadan yeniden hesaplar. `scripts/pine/fixture.py` 300 mumluk sabit bir
seriden 57 çıktının (MATEA'nın renk sınıfları, sınırları ve kesişimleri dahil) örneklerini `src/chart/__tests__/fixtures/pine-studies.json`'a yazar; test
her örneği 10⁻⁹ göreli farkla karşılaştırır. Ayrıca elle hesaplanmış küçük örnekler (HO, ÜO,
RSI, ATR, `valuewhen`, `fixnan`, Stokastik) ve davranış testleri (MavilimW 78. mumda başlar,
SuperTrend tek taraflı, Ichimoku 25 mum ileride) vardır.

Göstergeler geçmişi ölçer ve anlatır; al-sat önerisi değildir.

### 18.12 Ucuzluk (bu uygulamanın araştırması, 22 Aralık 2026)

Ayrı panelde haftalık **kademe**: Düşük, Orta, Yüksek, Çok yüksek. Araştırma ve sınavlar
`docs/arastirma/ucuzluk/` (01–05); tasarım kararları `05-tasarim.md`, uygulamaya giden havuzun
doğrulaması `05-gosterge.md`.

- **Hangi varlıkta:** BIST hisseleri, BIST 100/30 → sistem A (ham dört ölçü), **dolar bazında**
  (her kapanış o günkü ya da önceki son USD/TRY ile bölünür). ABD hisseleri, S&P 500, Nasdaq 100,
  Russell 2000 → sistem C (oynaklığa bölünmüş dört ölçü + 4 yıllık ortalama); tek hissede
  "sektör portföylerinde sınandı" notu. Kripto, altın, gümüş, fon, döviz, TÜFE: "yeterli bilgi
  yok" ve nedeni.
- **Ölçüler (yalnızca o güne kadarki kapanışlar):** `rank1y` son 365 takvim gününün önceki
  kapanışlarından düşük olanların payı; `ma2y = ln(K / 730 günlük ortalama)`; `ddath = ln(K /
  o güne kadarki en yüksek)`; `r12m = ln(K / 365 gün önceki son kapanış)`; `ma4y` 1460 günle (1460
  günlük geçmişten sonra); `vol` = 730 günlük günlük log değişim std'si × √(son 365 gündeki değişim
  sayısı). İlk 730 gün hesap yok.
- **Model:** her haftanın son işlem günü, havuzdaki geçmiş haftalardan sonucu o ayın başından önce
  belli olanlarla (havuz günü + 730 gün) karşılaştırılır. Sayılar bilinen satırların ortalama ve
  (kitle) std'siyle ölçeklenir; öklid uzaklığında en yakın 20 durum, birbirinden en az 60 gün uzak
  seçilir. `p = (dip sayısı + 4 · taban) / (20 + 4)`, taban bilinen satırların dip payı. Bilinen
  satırlar 40'tan az ayrı 60 günlük döneme ya da 6'dan az dipli döneme yayılıyorsa cevap yok.
- **Kademe:** `p < 0,10` Düşük, `< 0,30` Orta, `< 0,50` Yüksek, üstü Çok yüksek (sınırlar sonuçlara
  bakmadan sabitlendi). Ekranda yüzde gösterilmez: 4b'de yüzdeler ABD'de fazla temkinli, BIST'in
  üstünde abartılıydı; sıralama iyiydi. Bir haftanın kademesi sonraki haftanın cevabına kadar
  (en çok 7 gün) sürer; mumda mumun son günü okunur.
- **Dip tanımı:** haftanın önceki ve sonraki 730 günündeki kapanışların en çok %20'si ondan düşük.
- **Havuz:** geliştirme varlıklarının haftalık satırları, yuvarlanmış (sıra 1/10000, log ölçüler
  1/4000, oynaklık 1/10000): BIST 25.590, ABD 32.514 satır. İnceltme 4b sonucunu değiştirmedi
  (AUC 0,70 → 0,70 ve 0,81 → 0,82; kademe uyuşması %91 ve %96).
- **Telefonda hesap:** k-d ağacında en yakından uzağa arama (tüm satırları taramadan aynı komşular),
  aylık ortalama/sapma birikimli toplamlardan; haftalar en yeniden geriye, ekranı dondurmadan
  dilim dilim; oturum boyunca saklanır.
- **Neden? sayfası:** haftanın kademesi, o kademenin sınavda dip çıkma oranı (hafta ve dönem
  sayısıyla), haftanın ölçüleri, 20 benzer geçmiş durum (varlık, ay, ölçüler, dip çıktı mı), sınav
  özeti (AUC, Brier ve yalnızca sıraya bakan kural), uyarılar.
- **Doğrulama:** `scripts/research/ucuzluk/export.py` XU100 ve KCHOL (TL + USD/TRY) ile ABD
  imalat sektörünün kapanışlarını ve Python'un haftalık cevaplarını yazar; test her haftada
  ölçüleri 1e-9 içinde, 20 komşuyu ve p'yi birebir karşılaştırır.

Yatırım tavsiyesi ya da al-sat sinyali değildir.

## 19. Döviz Varlığı (20 Aralık 2026)

Kod: `src/data/view/assetKind.ts`. Testler: `src/data/__tests__/currency.test.ts`.

Dolar ve euro, TL fiyatlı birer varlık olarak tutulur: varlık `FX:USDTRY` / `FX:EURTRY`, para
birimi TL, **miktar = döviz tutarı**, **fiyat = kur**. Böylece motor hiçbir özel kural
gerektirmez; hisse için geçerli her hesap dövize de aynen uygulanır.

```
değer         = miktar × kur
ort. maliyet  = ödenen TL ÷ alınan döviz       (ortalama alış kuru, komisyon dahil)
gerçekleşen   = satılan × (satış kuru − ort. alış kuru) − komisyon
```

- **Para birimi dağılımı:** Bir varlığın değeri, tuttuğu dövizle hareket eder: döviz varlığı
  o dövizin, ABD hissesi dolarının diliminde sayılır (`exposureOf`). TL dilimi = toplam −
  dolar − euro.
- **Kur etkisi ayrımı** (fiyat etkisi / kur etkisi) yalnızca yabancı para birimli varlıklar
  içindir; döviz varlığının bütün kârı zaten kur hareketidir.
- **Örnek:** 100.000 ₺ yatır; 40'tan 1.000 $ al; 46'dan 500 € al; 43'ten 400 $ sat; bugün
  dolar 42, euro 48. Dolar: 600 $ × 42 = 25.200 ₺, maliyet 24.000 ₺, açık kâr 1.200 ₺,
  gerçekleşen 400 × 3 = 1.200 ₺. Nakit 54.200 ₺. Para birimi dağılımı: TL 54.200, dolar
  25.200, euro 24.000.

---

## 20. Dolar Bazında Gösterim (20 Aralık 2026)

Kod: `src/data/view/dollarView.ts` (`inDollars`, `dollarRates`), gün içi:
`src/data/service/intraday.ts` (`pointsInDollars`). Testler: `src/data/__tests__/dollarView.test.ts`,
`src/data/__tests__/intraday.test.ts`.

Ana ekran TL ya da dolar gösterir (kartın üstündeki **₺ / $** ya da Ayarlar › Görünüm ›
Para birimi). Dolar, defterin **dolarla tutulmuş hâlidir**; bugünkü kurla bölünmüş TL değildir.

**Kurlar.** Her günün Dolar/TL kapanışı (`usd` ölçüt serisi, portföyün günlerine hizalı).
Son gün, TL değerin hesaplandığı canlı kurla değiştirilir (tutulan dolar ya da bir dolar
varlığının kuru); önceki kapanış kuru da oradan gelir. Bir gün bile kursuz ise dolar görünümü
sunulmaz. **BES** sözleşmesi TL'dir; dolar seçilse de TL kalır.

```
r(g)              = g gününün kuru (1 $ kaç ₺)
para girişi $     = tutar ÷ r(giriş günü)           (yatırma, çekme, hesap ücreti)
TL varlık maliyeti $  = ödenen TL ÷ r(alış günü)     (işlem kuru: fxRate ÷ r)
dolar varlığı     = kendi dolar fiyatıyla (kur 1)
değer $           = değer ₺ ÷ r(bugün)
net yatırılan $   = Σ para girişi $ − Σ para çıkışı $
net K/Z $         = değer $ − net yatırılan $
```

Kayıtlar dolarla yeniden işlenir (aynı defter motoru): gerçekleşmemiş ve gerçekleşen kâr,
temettü, komisyon ve hesap ücretleri dolar karşılıklarıyla çıkar. Varlıkta kur etkisi ayrımı
yoktur (her şey zaten dolarla ölçülür).

**Nakitte kur etkisi.** TL nakit, dolara karşı değer kaybeder ya da kazanır. Bu, hiçbir
pozisyonun açıklamadığı kısımdır ve dökümde ayrı satırdır:

```
nakitte kur etkisi = net K/Z $ − (gerçekleşmemiş + gerçekleşen + temettü − hesap ücretleri)
```

**Bugün.** Önceki kapanıştaki değer önceki kurla, şimdiki değer şimdiki kurla:
`değişim $ = değer ₺ ÷ r(şimdi) − başlangıç ₺ ÷ r(önceki) − bugünkü para girişi ₺ ÷ r(şimdi)`.
Varlık başına: `değer $ − önceki kapanış değeri ₺ ÷ r(önceki)` (alış/satış düzeltmesiyle).

**Seri ve getiri.** Günlük değerler ve nakit o günün kuruyla, akışlar kendi günlerinin kuruyla
çevrilir; zaman ağırlıklı endeks (§8) dolar değerlerinden yeniden kurulur, dönem getirileri ve
risk düzeyi buradan çıkar. Karşılaştırma ölçütleri de dolara çevrilir (BIST 100 dolar bazında;
Dolar/TL düz çizgi olur). İşlem geçmişi TL kalır.

**Gün içi (1G, 1H).** Her an o anın Dolar/TL kuruyla (5 dakikalık / saatlik kur çubukları);
gün içindeki para girişi o anın kuruyla. Net yatırılan, dolar görünümünün başlangıç günündeki
değerinden devam eder. Kur çubuğu alınamazsa grafik günlük (dolar) görünüme döner. Günlük
özet bugünkü girişi bugünkü kurla saydığından, gün içi grafikle arada girişin kur farkı kadar
küçük bir fark olabilir.

**Örnek.** 2 Kasım: 100.000 ₺ yatır (kur 40 → 2.500 $). 500 THYAO 100'den (50.000 ₺ =
1.250 $), 10 AAPL 100 $'dan (kur 40). 5 Kasım: kur 45, 200 THYAO 110'dan sat: **TL'de
+2.000 ₺ kâr, dolarda 22.000 ÷ 45 − 500 = −11,11 $ zarar.** Bugün kur 50, THYAO 120, AAPL
110 $.

| | TL | Dolar |
|---|---:|---:|
| Değer | 123.000 ₺ | 2.460 $ |
| Net yatırılan | 100.000 ₺ | 2.500 $ |
| Net K/Z | +23.000 ₺ | −40 $ |
| THYAO açık K/Z (300 ad.) | +6.000 ₺ | 720 − 750 = −30 $ |
| AAPL açık K/Z | +15.000 ₺ | +100 $ |
| Gerçekleşen | +2.000 ₺ | −11,11 $ |
| Nakitte kur etkisi | — | 640 − 738,89 = −98,89 $ |

## 21. Alarm Kuralları (23 Aralık 2026)

Kod: `src/domain/alerts.ts` (saf kurallar), `src/data/service/alerts.ts` (denetim ve metinler).
Gün, Türkiye günüdür (UTC+3).

**Yön.** Fiyat seviyesi kurulurken şu anki fiyatla karşılaştırılır: `seviye ≥ fiyat` ise
yükselişte çalar (`fiyat ≥ seviye`), değilse düşüşte (`fiyat ≤ seviye`). Fiyat bilinmiyorsa
yükseliş varsayılır. Grafikte çizgi sürüklenince yön yeni seviyeye göre yeniden belirlenir.

**Günlük hareket.** `değişim = fiyat ÷ önceki kapanış − 1`; yalnız fiyatın zamanı bugünse
denetlenir (dünkü fiyatla bugün çalmaz). Yükseliş: `değişim ≥ %X`; düşüş: `değişim ≤ −%X`;
ikisi de: `|değişim| ≥ %X`.

**Portföy hareketi.** Portföyün bugünkü değişim oranı (§6 günlük K/Z ÷ önceki kapanış değeri,
bugünkü para girişleri düşülmüş) aynı eşiklerle karşılaştırılır.

**Bir günde bir kez.** Çalan alarmın günü kaydedilir; aynı gün yeniden çalmaz. Tekrarlamayan
alarm çaldıktan sonra kapanır. Değeri 0 ya da negatif olan alarm hiç denetlenmez.

**Günün özeti.** Hafta içi, seçilen saatten sonraki ilk denetimde, günde bir kez: portföyün
bugünkü değişim yüzdesi ve tutarı, bugün en çok artan ve en çok düşen varlık (bugün fiyatı
olanlar arasından).

**Örnek.** THYAO 312,40; seviye 331,14 → yükselişte çalar, uzaklık `331,14 ÷ 312,40 − 1 =
+%6,00`. Fiyat 331,20 olunca çalar ve (tekrar kapalıysa) kapanır.

## 22. Vergi Raporu (25 Aralık 2026)

Kod: `src/domain/tax.ts`, `src/domain/ppi.ts`, `src/data/service/tax.ts`. Türkiye'de yerleşik
gerçek kişinin yabancı hisse gelirleri içindir.

**Kaynaklar** (25 Aralık 2026'da okundu):

- GİB, *Diğer Kazanç ve İratların Vergilendirilmesi Rehberi* (Şubat 2026): yurt dışı borsa
  kazancı beyana tabi, istisna yok; aynı yıl zarar mahsubu; endeksleme (Örnek 14); Yİ-ÜFE
  tablosu 2007–2025.
- GİB, *Menkul Sermaye İradı Rehberi* (2026) ve "Menkul Sermaye İradı" sayfası: beyan
  sınırı 2025 18.000 TL, 2026 22.000 TL (aşılırsa tamamı); vergisi kesilmiş gelirlerde
  330.000 / 400.000 TL; yabancı parayla tahsil edilen irat tahsil günü kuruyla çevrilir.
- GİB özelgesi E-34566971-120-41183 (19.12.2025): ABD temettüsü beyanı, satış kazancı
  beyanı, GVK 123 mahsubu, apostilli 1042-S yeterliliği, anlaşma oranı en çok %20.
- GİB, *GVK Geçici 67 Rehberi* (2026): BİST hisselerinde stopaj %0 ve beyanname yok; FIFO
  (stopaj matrahı için).
- GİB, 2026 gelir vergisi tarifesi (332 Seri No.lu Tebliğ): 190.000 / 400.000 / 1.000.000 /
  5.300.000 TL. 2025: 158.000 / 330.000 / 800.000 / 4.300.000 TL.

**Eşleştirme.** Her portföyde satış, en eski alıştan düşülür (bölünme adedi çarpar, maliyet ve
alış günü aynı kalır). Alış komisyonu maliyete girer; satış komisyonu satılan adetlere
oranlanır. Beyan için FIFO'yu zorunlu kılan ayrı bir metin bulunamadı; uygulama bunu
ekranda söyler.

**Kur.** İşlem günü (İstanbul) için TCMB arşiv dosyasındaki **döviz alış**
(`kurlar/YYYYAA/GGAAYYYY.xml`); dosya yoksa önceki yayımlanan gün. İşlemde kayıtlı kur
(piyasa kaynağından) vergide kullanılmaz. Döviz alış, GİB sayfasında yurt dışı faiz geliri için açıkça
yazılıdır (genel kural: tahsil günü borsa rayici); hisse satışı için ayrı bir metin
bulunamadı.

**Endeksleme.** `artış = Yİ-ÜFE(satıştan önceki ay) ÷ Yİ-ÜFE(alıştan önceki ay) − 1`.
`artış ≥ %10` ise `endeksli maliyet = TL maliyet × (1 + artış)`. 2026 ayları, Aralık 2025
seviyesine TCMB'nin aylık değişimleri zincirlenerek bulunur; yuvarlama yüzünden %10'a
0,1 puandan yakın artış uyarılır. Endeksleme kazancı zarara çeviriyorsa satır uyarılır.

**Toplamlar.**

```
satış kazancı   = Σ (satış bedeli TL − satış komisyonu TL − (endeksli) maliyet TL)
beyan satış     = max(0, satış kazancı)
beyan temettü   = brüt temettü TL > sınır ? brüt temettü TL : 0
beyan           = beyan satış + beyan temettü
vergi           = tarife(beyan)
mahsup          = min(yurt dışında kesilen vergi, vergi × beyan temettü ÷ beyan)
ödenecek        = vergi − mahsup
```

**Örnek** (2026). Alış 15.01.2025, 6 adet, maliyet 38.132,64 TL; satış 11.06.2026, bedel
81.035,28 TL. Yİ-ÜFE Mayıs 2026 ÷ Aralık 2024 − 1 = %45,6 → endeksli maliyet 55.520,64 TL;
kazanç 25.514,64 TL.

