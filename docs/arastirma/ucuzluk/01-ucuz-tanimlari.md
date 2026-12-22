# Ucuzluk araştırması — 1. adım: "ucuz" ne demek?

_Bu belge `scripts/research/ucuzluk/definitions.py` ile gerçek fiyatlardan üretildi._
_Yatırım tavsiyesi değildir; bir göstergenin neyi tahmin etmeye çalışacağını seçmek için_
_geçmişe bakan bir incelemedir._

## Amaç

Bir ucuzluk göstergesi bir şeyi tahmin edecekse, o şeyin ne olduğu önce tanımlanmalı.
Aşağıdaki dört tanım bir günü **ondan sonra olanlara** bakarak ucuz sayar; yani bunlar
geriye dönük birer etikettir, gösterge değildir. Sonraki adımlarda gösterge, bugünün
verisiyle bu etiketin ihtimalini tahmin etmeye çalışacak.

| Tanım | Bir gün ucuzdur, eğer… | Bakılan süre |
|---|---|---|
| **(a) Sınırlı düşüş, belirgin yükseliş** | Sonraki 365 günde fiyat o günün %20'sinden fazla altına hiç inmedi **ve** bir noktada en az %30 üstüne çıktı | 1 yıl |
| **(b) Sonraki yılın dibi** | Sonraki 365 günün işlem günlerinin en az %80'inde fiyat o günün üstündeydi | 1 yıl |
| **(c) 1 ve 2 yıl sonra kârda** | 365 gün sonraki **ve** 730 gün sonraki kapanış o günün üstünde | 2 yıl |
| **(d) Çevresine göre dip** _(a–c'ye bakınca eklendi)_ | Günün 1 yıl öncesi ve 1 yıl sonrasını kapsayan 2 yılda, işlem günlerinin en fazla %20'si ondan ucuz | 1 yıl önce + 1 yıl sonra |

Son 1 yılın (c'de 2 yılın) günleri için henüz sonuç yok; (d) ilk yıl için de bilinmez:
grafiklerde gri bölge.

## Veri

- **Kripto:** Binance herkese açık piyasa verisi (`data-api.binance.vision`), USDT paritesi,
  Ağustos 2017'den. Yahoo bu sunucudan istek kabul etmediği için 2014–2017 arası bu adımda yok.
- **BIST:** İş Yatırım (`HisseTekil`), 2001'den; aynı satırlarda BIST 100 ve Dolar/TL kuru
  gelir. Her BIST serisi hem **TL** hem **dolar** olarak incelendi.
- **ABD piyasası:** Kenneth R. French Veri Kütüphanesi, tüm NYSE/AMEX/NASDAQ hisselerinin
  günlük getirisi (piyasa primi + risksiz faiz), Temmuz 1963'ten (uygulamanın testlerindeki
  5 faktör dosyası; kütüphanenin sunucusu buradan erişilemeyen bir adrese yönlendiriyor);
  temettüler dahil bir toplam getiri endeksi. Yahoo erişilemediği için tek tek ABD hissesi
  bu adımda yok.

## Özet

Her hücre: ucuz gün oranı · ayrı ucuz dönem sayısı (30 günden yakın günler bir dönem sayılır).

| Seri | Yıllar | (a) | (b) | (c) | (d) |
|---|---|---|---|---|---|
| Bitcoin (USD) | 2017–2026 | %43 · 7 | %41 · 11 | %65 · 4 | %13 · 5 |
| Ethereum (USD) | 2017–2026 | %34 · 7 | %36 · 10 | %49 · 6 | %16 · 8 |
| ABD piyasası, temettüler dahil (USD) | 1963–2026 | %16 · 44 | %57 · 59 | %75 · 18 | %10 · 44 |
| BIST 100 (TL) | 2001–2026 | %52 · 19 | %50 · 27 | %69 · 19 | %12 · 29 |
| BIST 100 (USD) | 2001–2026 | %38 · 30 | %35 · 34 | %36 · 22 | %16 · 28 |
| THYAO (TL) | 2001–2026 | %47 · 22 | %41 · 29 | %51 · 15 | %15 · 32 |
| THYAO (USD) | 2001–2026 | %36 · 22 | %33 · 27 | %37 · 13 | %14 · 30 |
| ASELS (TL) | 2001–2026 | %63 · 18 | %55 · 26 | %73 · 11 | %11 · 15 |
| ASELS (USD) | 2001–2026 | %51 · 26 | %46 · 28 | %63 · 14 | %13 · 21 |
| GARAN (TL) | 2001–2026 | %53 · 24 | %48 · 30 | %62 · 21 | %13 · 24 |
| GARAN (USD) | 2001–2026 | %39 · 25 | %36 · 32 | %41 · 17 | %15 · 23 |

## Okuma (bu çalıştırmanın sayılarıyla)

1. **(a), (b) ve (c) çok cömert.** Günlerin %16–75'ini ucuz sayıyorlar. Kripto ve BIST'te
   ucuz dedikleri günlerin büyük kısmı bir yükselişin ortası: o gün fiyat zaten önceki yılın
   en düşüğünün %50+ üstündeydi (BTC ve ETH'de %63–74, BIST serilerinde %37–58). Bu tanımlar
   "ucuz muydu?" sorusunu değil, "buradan almak sonradan kazandırdı mı?" sorusunu
   cevaplıyor. Oranları da çoğunlukla varlığın genel eğilimine bağlı: sakin ve sürekli
   yükselen ABD piyasasında yükseliş ortası az (%3–4) ama (c) günlerin %75'ine ucuz diyor.
2. **TL yanıltıyor.** Enflasyon nominal TL fiyatını sürekli yukarı taşıdığı için BIST'in TL
   serilerinde tanımlar çok daha sık ucuz der (BIST 100'de (c): TL'de %69, dolarda %36).
   Ucuzluk BIST için **dolar** ya da enflasyondan arındırılmış TL üzerinden ölçülmeli.
3. **(d) sezgiye en yakın tanım.** Günlerin yalnızca %10–16'sını işaretliyor ve neredeyse
   hiçbiri bir yükselişin ortasında değil (%0–13). (d)'nin dip günlerinin büyük kısmını
   (%51–100) diğer tanımlar da ucuz sayıyor; yani (d) onların ortak çekirdeği. BTC'de
   işaretlediği dönemler Aralık 2018, Mart 2020 ve Haziran 2022 – Ocak 2023 dipleri.
4. **Bedeli: az sayıda ayrı dönem.** (d) daha seyrek olduğu için öğrenilecek bağımsız örnek
   azalıyor: BTC'de 5, ETH'de 8 dip dönemi var. Kripto geçmişi kısa; ileride birden çok
   varlığı birlikte kullanmak gerekecek. ABD piyasasında 63 yılda 44 dönem var.
5. **Veri notları.** En büyük günlük hareketler bilinen olaylar: Mart 2020, Ekim 1987,
   Şubat 2001, Ağustos 2018. İki şüpheli gün kontrol edildi, ikisi de gerçek: ASELS'in
   3 Mart 2003'teki −%22'si o gün BIST 100'ün de %12,5 düştüğü gün (1 Mart tezkeresinin
   reddinden sonraki ilk seans). THYAO'nun 9 Aralık 2004'teki −%18'i 3–8 Aralık arası işlem
   görmemesinin (fiyat sabit, ortalama fiyat 0) ardından geliyor; düzeltilmemiş fiyat da
   8,2'den 6,7'ye iniyor, yani bir düzeltme hatası değil.

## Karar için sorular

- Ana hedef **(d)** olsun mu? (a) ikinci bir bakış olarak ("riski sınırlı fırsat") tutulabilir.
- (d)'nin eşiği **%20** mi kalsın, yoksa daha seyrek ve sert dipler için **%10** mu olsun?
- Pencere **1 yıl önce + 1 yıl sonra** mı? Haftalık, uzun vadeli bakış için 2 + 2 yıl da denenebilir.
- BIST için **dolar** mı, **enflasyondan arındırılmış TL** mi? İkincisi için TÜFE serisi
  uygulamada zaten var.

## Seriler

### Bitcoin (USD)

![Bitcoin (USD)](img/01-btc.jpg)

Veri: 2017-08-17 → 2026-12-22 (3415 işlem günü). En büyük tek günlük hareket: −%40 (2020-03-12).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %43 | 7 | −%51 | −%44 | 2025-12-22 |
| (b) Sonraki yılın dibi | %41 | 11 | −%50 | −%44 | 2025-12-22 |
| (c) 1 ve 2 yıl sonra kârda | %65 | 4 | −%58 | −%49 | 2024-12-22 |
| (d) Çevresine göre dip | %13 | 5 | −%75 | −%44 | 2025-12-22 |

(a), (b), (c) üçünün de ucuz dediği günler: %36; en az birinin dediği: %71.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %87; (a)'nın ucuz günlerinden dip olan: %24.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %80; (b)'nin ucuz günlerinden dip olan: %23.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %100; (c)'nin ucuz günlerinden dip olan: %21.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %74, (b) %72, (c) %70, (d) %9.

(b)'nin en uzun ucuz dönemleri: Ağu 2017 – Kas 2017 (80 gün); Ara 2018 – May 2019 (157 gün); Kas 2019 – Şub 2021 (398 gün); Eyl 2022 – Mar 2023 (159 gün); Tem 2023 – Şub 2024 (216 gün); Haz 2024 – Kas 2024 (140 gün).


### Ethereum (USD)

![Ethereum (USD)](img/01-eth.jpg)

Veri: 2017-08-17 → 2026-12-22 (3415 işlem günü). En büyük tek günlük hareket: −%45 (2020-03-12).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %34 | 7 | −%67 | −%59 | 2025-12-22 |
| (b) Sonraki yılın dibi | %36 | 10 | −%69 | −%59 | 2025-12-22 |
| (c) 1 ve 2 yıl sonra kârda | %49 | 6 | −%73 | −%62 | 2024-12-22 |
| (d) Çevresine göre dip | %16 | 8 | −%76 | −%61 | 2025-12-22 |

(a), (b), (c) üçünün de ucuz dediği günler: %29; en az birinin dediği: %57.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %81; (a)'nın ucuz günlerinden dip olan: %32.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %90; (b)'nin ucuz günlerinden dip olan: %35.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %94; (c)'nin ucuz günlerinden dip olan: %25.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %67, (b) %63, (c) %73, (d) %13.

(b)'nin en uzun ucuz dönemleri: Kas 2018 – Nis 2019 (115 gün); Kas 2019 – Şub 2020 (75 gün); Mar 2020 – Tem 2021 (443 gün); Eyl 2022 – Mar 2023 (145 gün); Ağu 2023 – Şub 2024 (174 gün); Mar 2025 – May 2025 (58 gün).


### ABD piyasası, temettüler dahil (USD)

![ABD piyasası, temettüler dahil (USD)](img/01-usmkt.jpg)

Veri: 1963-07-01 → 2026-09-30 (15918 işlem günü). En büyük tek günlük hareket: −%17 (1987-10-19).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %16 | 44 | −%10 | −%4 | 2025-09-30 |
| (b) Sonraki yılın dibi | %57 | 59 | −%4 | −%4 | 2025-09-30 |
| (c) 1 ve 2 yıl sonra kârda | %75 | 18 | −%4 | −%4 | 2024-09-30 |
| (d) Çevresine göre dip | %10 | 44 | −%18 | −%4 | 2025-09-30 |

(a), (b), (c) üçünün de ucuz dediği günler: %14; en az birinin dediği: %79.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %51; (a)'nın ucuz günlerinden dip olan: %31.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %87; (b)'nin ucuz günlerinden dip olan: %15.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %98; (c)'nin ucuz günlerinden dip olan: %13.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %3, (b) %4, (c) %4, (d) %0.

(b)'nin en uzun ucuz dönemleri: Tem 1963 – Nis 1965 (420 gün); Eki 1987 – Tem 1989 (414 gün); Mar 1994 – May 1996 (494 gün); Haz 1996 – Mar 1998 (410 gün); Nis 2012 – Kas 2014 (609 gün); Ara 2015 – Oca 2018 (502 gün).


### BIST 100 (TL)

![BIST 100 (TL)](img/01-xu100-tl.jpg)

Veri: 2001-01-02 → 2026-12-21 (6499 işlem günü). En büyük tek günlük hareket: −%18 (2001-02-21).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %52 | 19 | −%12 | −%12 | 2025-12-19 |
| (b) Sonraki yılın dibi | %50 | 27 | −%13 | −%12 | 2025-12-19 |
| (c) 1 ve 2 yıl sonra kârda | %69 | 19 | −%15 | −%12 | 2024-12-20 |
| (d) Çevresine göre dip | %12 | 29 | −%25 | −%12 | 2025-12-19 |

(a), (b), (c) üçünün de ucuz dediği günler: %39; en az birinin dediği: %74.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %70; (a)'nın ucuz günlerinden dip olan: %16.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %85; (b)'nin ucuz günlerinden dip olan: %20.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %97; (c)'nin ucuz günlerinden dip olan: %16.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %40, (b) %37, (c) %37, (d) %0.

(b)'nin en uzun ucuz dönemleri: Ara 2002 – Şub 2004 (210 gün); Eki 2008 – Eyl 2010 (411 gün); Kas 2011 – Kas 2012 (229 gün); Haz 2016 – Tem 2017 (219 gün); Mar 2021 – Ara 2022 (384 gün); Oca 2023 – Nis 2024 (242 gün).


### BIST 100 (USD)

![BIST 100 (USD)](img/01-xu100-usd.jpg)

Veri: 2001-01-02 → 2026-12-21 (6499 işlem günü). En büyük tek günlük hareket: −%23 (2018-08-13).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %38 | 30 | −%46 | −%43 | 2025-12-19 |
| (b) Sonraki yılın dibi | %35 | 34 | −%48 | −%43 | 2025-12-19 |
| (c) 1 ve 2 yıl sonra kârda | %36 | 22 | −%52 | −%42 | 2024-12-20 |
| (d) Çevresine göre dip | %16 | 28 | −%57 | −%43 | 2025-12-19 |

(a), (b), (c) üçünün de ucuz dediği günler: %23; en az birinin dediği: %50.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %82; (a)'nın ucuz günlerinden dip olan: %34.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %82; (b)'nin ucuz günlerinden dip olan: %37.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %69; (c)'nin ucuz günlerinden dip olan: %29.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %40, (b) %38, (c) %41, (d) %1.

(b)'nin en uzun ucuz dönemleri: Ara 2002 – Ara 2003 (236 gün); Nis 2004 – Oca 2005 (174 gün); May 2006 – Haz 2007 (235 gün); Oca 2009 – Ara 2009 (228 gün); Eki 2011 – Eki 2012 (183 gün); Kas 2016 – May 2017 (135 gün).


### THYAO (TL)

![THYAO (TL)](img/01-thyao-tl.jpg)

Veri: 2001-01-02 → 2026-12-21 (6499 işlem günü). En büyük tek günlük hareket: −%18 (2004-12-09).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %47 | 22 | −%35 | −%29 | 2025-12-19 |
| (b) Sonraki yılın dibi | %41 | 29 | −%29 | −%29 | 2025-12-19 |
| (c) 1 ve 2 yıl sonra kârda | %51 | 15 | −%39 | −%30 | 2024-12-20 |
| (d) Çevresine göre dip | %15 | 32 | −%52 | −%29 | 2025-12-19 |

(a), (b), (c) üçünün de ucuz dediği günler: %33; en az birinin dediği: %60.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %83; (a)'nın ucuz günlerinden dip olan: %25.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %83; (b)'nin ucuz günlerinden dip olan: %29.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %86; (c)'nin ucuz günlerinden dip olan: %24.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %47, (b) %49, (c) %47, (d) %1.

(b)'nin en uzun ucuz dönemleri: Tem 2003 – Ara 2003 (118 gün); Haz 2006 – Nis 2007 (188 gün); Eki 2008 – Kas 2009 (280 gün); Kas 2011 – May 2013 (348 gün); Kas 2016 – Oca 2018 (290 gün); Oca 2021 – Mar 2024 (641 gün).


### THYAO (USD)

![THYAO (USD)](img/01-thyao-usd.jpg)

Veri: 2001-01-02 → 2026-12-21 (6499 işlem günü). En büyük tek günlük hareket: −%24 (2018-08-13).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %36 | 22 | −%62 | −%53 | 2025-12-19 |
| (b) Sonraki yılın dibi | %33 | 27 | −%64 | −%53 | 2025-12-19 |
| (c) 1 ve 2 yıl sonra kârda | %37 | 13 | −%67 | −%55 | 2024-12-20 |
| (d) Çevresine göre dip | %14 | 30 | −%71 | −%53 | 2025-12-19 |

(a), (b), (c) üçünün de ucuz dediği günler: %24; en az birinin dediği: %49.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %81; (a)'nın ucuz günlerinden dip olan: %31.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %83; (b)'nin ucuz günlerinden dip olan: %34.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %82; (c)'nin ucuz günlerinden dip olan: %31.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %47, (b) %46, (c) %39, (d) %7.

(b)'nin en uzun ucuz dönemleri: Tem 2003 – Ara 2003 (108 gün); Haz 2006 – Nis 2007 (212 gün); Eki 2008 – Kas 2009 (262 gün); Kas 2011 – Şub 2013 (292 gün); Kas 2016 – Kas 2017 (238 gün); Tem 2021 – Ara 2022 (342 gün).


### ASELS (TL)

![ASELS (TL)](img/01-asels-tl.jpg)

Veri: 2001-01-02 → 2026-12-21 (6499 işlem günü). En büyük tek günlük hareket: −%22 (2003-03-03).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %63 | 18 | −%14 | −%19 | 2025-12-19 |
| (b) Sonraki yılın dibi | %55 | 26 | −%15 | −%19 | 2025-12-19 |
| (c) 1 ve 2 yıl sonra kârda | %73 | 11 | −%17 | −%20 | 2024-12-20 |
| (d) Çevresine göre dip | %11 | 15 | −%45 | −%18 | 2025-12-19 |

(a), (b), (c) üçünün de ucuz dediği günler: %48; en az birinin dediği: %77.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %97; (a)'nın ucuz günlerinden dip olan: %17.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %95; (b)'nin ucuz günlerinden dip olan: %19.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %90; (c)'nin ucuz günlerinden dip olan: %15.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %58, (b) %56, (c) %57, (d) %5.

(b)'nin en uzun ucuz dönemleri: May 2004 – Ara 2005 (346 gün); Eki 2008 – Ara 2009 (277 gün); Ağu 2011 – Şub 2013 (371 gün); Ara 2013 – May 2016 (519 gün); Haz 2016 – Ağu 2017 (274 gün); Ağu 2024 – Ara 2025 (335 gün).


### ASELS (USD)

![ASELS (USD)](img/01-asels-usd.jpg)

Veri: 2001-01-02 → 2026-12-21 (6499 işlem günü). En büyük tek günlük hareket: −%30 (2001-02-22).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %51 | 26 | −%34 | −%34 | 2025-12-19 |
| (b) Sonraki yılın dibi | %46 | 28 | −%34 | −%34 | 2025-12-19 |
| (c) 1 ve 2 yıl sonra kârda | %63 | 14 | −%36 | −%36 | 2024-12-20 |
| (d) Çevresine göre dip | %13 | 21 | −%50 | −%33 | 2025-12-19 |

(a), (b), (c) üçünün de ucuz dediği günler: %35; en az birinin dediği: %70.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %96; (a)'nın ucuz günlerinden dip olan: %23.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %90; (b)'nin ucuz günlerinden dip olan: %25.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %92; (c)'nin ucuz günlerinden dip olan: %19.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %45, (b) %44, (c) %44, (d) %5.

(b)'nin en uzun ucuz dönemleri: May 2004 – Tem 2005 (262 gün); Eki 2008 – Ara 2009 (271 gün); Ağu 2011 – Ara 2012 (334 gün); Tem 2016 – Tem 2017 (222 gün); May 2019 – May 2020 (205 gün); Ağu 2024 – Ara 2025 (330 gün).


### GARAN (TL)

![GARAN (TL)](img/01-garan-tl.jpg)

Veri: 2001-01-02 → 2026-12-21 (6499 işlem günü). En büyük tek günlük hareket: −%22 (2001-02-21).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %53 | 24 | −%22 | −%19 | 2025-12-19 |
| (b) Sonraki yılın dibi | %48 | 30 | −%23 | −%19 | 2025-12-19 |
| (c) 1 ve 2 yıl sonra kârda | %62 | 21 | −%25 | −%20 | 2024-12-20 |
| (d) Çevresine göre dip | %13 | 24 | −%40 | −%19 | 2025-12-19 |

(a), (b), (c) üçünün de ucuz dediği günler: %40; en az birinin dediği: %71.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %83; (a)'nın ucuz günlerinden dip olan: %20.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %86; (b)'nin ucuz günlerinden dip olan: %23.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %94; (c)'nin ucuz günlerinden dip olan: %20.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %52, (b) %50, (c) %52, (d) %1.

(b)'nin en uzun ucuz dönemleri: Mar 2003 – Şub 2004 (203 gün); Haz 2006 – Haz 2007 (227 gün); Eki 2008 – Tem 2010 (365 gün); Eki 2011 – Eki 2012 (195 gün); Mar 2021 – Ara 2022 (399 gün); Oca 2023 – Tem 2024 (346 gün).


### GARAN (USD)

![GARAN (USD)](img/01-garan-usd.jpg)

Veri: 2001-01-02 → 2026-12-21 (6499 işlem günü). En büyük tek günlük hareket: −%36 (2001-02-22).

| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |
|---|---|---|---|---|---|
| (a) Sınırlı düşüş, belirgin yükseliş | %39 | 25 | −%50 | −%45 | 2025-12-19 |
| (b) Sonraki yılın dibi | %36 | 32 | −%51 | −%45 | 2025-12-19 |
| (c) 1 ve 2 yıl sonra kârda | %41 | 17 | −%54 | −%47 | 2024-12-20 |
| (d) Çevresine göre dip | %15 | 23 | −%63 | −%45 | 2025-12-19 |

(a), (b), (c) üçünün de ucuz dediği günler: %24; en az birinin dediği: %54.

- (a) ile (d): (d)'nin dip günlerinden (a)'nın da ucuz saydığı: %82; (a)'nın ucuz günlerinden dip olan: %31.
- (b) ile (d): (d)'nin dip günlerinden (b)'nin de ucuz saydığı: %80; (b)'nin ucuz günlerinden dip olan: %33.
- (c) ile (d): (d)'nin dip günlerinden (c)'nin de ucuz saydığı: %64; (c)'nin ucuz günlerinden dip olan: %23.

Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar (yükselişin ortası): (a) %56, (b) %56, (c) %57, (d) %2.

(b)'nin en uzun ucuz dönemleri: Mar 2003 – Ara 2003 (200 gün); Nis 2004 – Oca 2005 (180 gün); May 2006 – Haz 2007 (245 gün); Oca 2009 – Mar 2010 (267 gün); Kas 2011 – Eyl 2012 (162 gün); Oca 2023 – Haz 2024 (295 gün).


