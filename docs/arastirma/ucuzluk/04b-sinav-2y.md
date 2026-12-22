# Ucuzluk araştırması — 4b: 2+2 yıllık pencereyle ikinci tur

_`scripts/research/ucuzluk/exam2y.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_
_değildir; geçmişteki benzer durumların sonradan ne olduğunu sayan bir araştırmadır._

## Neden ikinci tur

4. adımda 1+1 yıllık pencereyle iki sistem de sınavı geçemedi; aynı çalıştırma 2+2 yıllık
pencerenin çok daha güçlü olduğunu gösterdi, ama pencere önceden 1+1 yazıldığı için sayılmadı.
Bu turda hedef baştan 2+2: bir gün, **önceki 2 ve sonraki 2 yıl** içindeki kapanışların en
fazla %20'si ondan düşükse "dip" sayılıyor; bir gün havuza 730 gün sonra giriyor.

## Kurallar (çalıştırmadan önce yazıldı)

1. Ölçüler, benzer durum sayısı, geçme kuralı 3. ve 4. adımla aynı.
2. **BIST ($) ve emtia:** 3. adımda seçilen A ve C, 4. adımdaki aynı sınav varlıklarıyla
   (senin tercihin). Bu varlıkların 2+2 sonuçları 4. adımda görülmüştü; bu yüzden bu iki
   piyasanın sonucu **bağımsız bir sınav değil**, doğrulama olarak işaretlendi.
3. **ABD:** hiç bakılmamış yeni varlıklar: Fama/French kütüphanesinin 12 sektör portföyü
   (piyasa değeri ağırlıklı, 1926'dan). Piyasa serisi ve rastgele 6 sektör geliştirme,
   diğer 6 sektör sınav. Dört aday geliştirmede yarıştı, kural birini seçti (ya da hiçbirini),
   yalnızca o sınava girdi. Bu, temiz bir sınav.
4. **Kripto:** aynı dört aday ve kural. Havuz 40 bilinen döneme hiç ulaşmazsa "yeterli veri
   yok"; 20 dönemle gevşek bakış yalnızca inceleme.
5. Kalibrasyon, varlık varlık sonuçlar ve 2015 öncesi / sonrası yalnızca gösterilir.

## Sonuç

| Piyasa | Sistem | Sınav varlıkları | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Karar |
|---|---|---|---|---|---|---|---|
| BIST ($) | A | 19 | %71 | 0,25 (0,12 – 0,34) | **0,70** (0,64 – 0,75) | 0,57 · 0,16 | **geçti → yüzde** (bağımsız değil) |
| Emtia (aylık) | C | 5 | %94 | 0,26 (0,17 – 0,32) | **0,70** (0,64 – 0,76) | 0,50 · 0,13 | **geçti → yüzde** (bağımsız değil) |
| ABD piyasası | C | 6 | %91 | 0,48 (0,43 – 0,52) | **0,81** (0,75 – 0,87) | 0,62 · 0,33 | **geçti → yüzde** |
| Kripto | — | 12 | — | — | — | — | geliştirmede sistem seçilemedi → yeterli bilgi yok |

## Geliştirmede aday seçimi (ABD ve kripto)

| Piyasa | Aday | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Kural |
|---|---|---|---|---|---|---|
| ABD piyasası | A: Ham dört ölçü | %92 | 0,41 (0,36 – 0,46) | **0,73** (0,66 – 0,80) | 0,56 · 0,29 | geçti |
| ABD piyasası | B: Ölçekli dört ölçü | %92 | 0,45 (0,39 – 0,49) | **0,76** (0,70 – 0,82) | 0,56 · 0,29 | geçti |
| ABD piyasası | C: Ölçekli dört ölçü + 4 yıllık ortalamaya uzaklık | %92 | 0,46 (0,40 – 0,50) | **0,76** (0,71 – 0,82) | 0,58 · 0,30 | **seçildi** |
| ABD piyasası | D: Ölçekli dört ölçü, havuz yalnızca varlığın kendi geçmişi | %91 | 0,41 (0,37 – 0,45) | **0,75** (0,70 – 0,80) | 0,55 · 0,29 | geçti |
| Kripto | A: Ham dört ölçü | %0 | — | — | — | yeterli veri yok |
| Kripto | B: Ölçekli dört ölçü | %0 | — | — | — | yeterli veri yok |
| Kripto | C: Ölçekli dört ölçü + 4 yıllık ortalamaya uzaklık | %0 | — | — | — | yeterli veri yok |
| Kripto | D: Ölçekli dört ölçü, havuz yalnızca varlığın kendi geçmişi | %0 | — | — | — | yeterli veri yok |
| Kripto | A, gevşek | %33 | — | — | — | (kurala dahil değil) |
| Kripto | B, gevşek | %33 | — | — | — | (kurala dahil değil) |

_Havuzun en sonda bildiği ayrı 60 günlük dönem sayısı (kural en az 40): BIST ($) 135, Emtia (aylık) 310, ABD piyasası 587, Kripto 33._

## Kalibrasyon (sınav varlıkları)

"Dilim": haftaların kaç farklı 60 günlük takvim diliminden geldiği.

**BIST ($), A**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 7130 | 84 | %3 | %0 |
| %10–20 | 1471 | 83 | %15 | %11 |
| %20–30 | 900 | 82 | %25 | %22 |
| %30–45 | 1480 | 79 | %38 | %32 |
| %45–60 | 1100 | 74 | %52 | %42 |
| %60–100 | 1122 | 58 | %68 | %53 |

**Emtia (aylık), C**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 1323 | 212 | %3 | %2 |
| %10–20 | 315 | 145 | %15 | %21 |
| %20–30 | 155 | 95 | %25 | %33 |
| %30–45 | 403 | 135 | %38 | %36 |
| %45–60 | 164 | 76 | %53 | %54 |
| %60–100 | 75 | 29 | %67 | %57 |

**ABD piyasası, C**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 21941 | 510 | %2 | %0 |
| %10–20 | 1654 | 235 | %14 | %21 |
| %20–30 | 748 | 174 | %25 | %47 |
| %30–45 | 1130 | 174 | %37 | %69 |
| %45–60 | 898 | 119 | %52 | %77 |
| %60–100 | 551 | 56 | %65 | %75 |

![Kalibrasyon](img/04b-kalibrasyon.jpg)

## BIST ($): sınav varlıkları tek tek

| Varlık | Puanlanan hafta | Adaylar içinde AUC | Brier becerisi |
|---|---|---|---|
| AEFES ($) | 712 | 0,69 | 0,16 |
| BIMAS ($) | 712 | 0,78 | 0,32 |
| CCOLA ($) | 712 | 0,82 | 0,07 |
| HALKB ($) | 712 | 0,68 | -0,78 |
| ISCTR ($) | 712 | 0,73 | 0,34 |
| KCHOL ($) | 712 | 0,78 | 0,36 |
| KRDMD ($) | 712 | 0,80 | 0,40 |
| NETAS ($) | 712 | 0,87 | 0,33 |
| SAHOL ($) | 712 | 0,66 | 0,24 |
| SASA ($) | 712 | 0,60 | 0,06 |
| SISE ($) | 712 | 0,64 | 0,28 |
| SKBNK ($) | 712 | 0,86 | 0,05 |
| TKFEN ($) | 712 | 0,80 | 0,35 |
| TOASO ($) | 712 | 0,84 | 0,47 |
| TRKCM ($) | 387 | 0,97 | 0,53 |
| TTKOM ($) | 712 | 0,77 | 0,33 |
| ULKER ($) | 712 | 0,84 | 0,43 |
| VAKBN ($) | 712 | 0,71 | 0,28 |
| YKBNK ($) | 712 | 0,84 | 0,35 |

## Emtia (aylık): sınav varlıkları tek tek

| Varlık | Puanlanan ay | Adaylar içinde AUC | Brier becerisi |
|---|---|---|---|
| Gümüş | 487 | 0,50 | 0,12 |
| Bakır | 487 | 0,77 | 0,30 |
| Kurşun | 487 | 0,72 | 0,27 |
| Ham petrol | 487 | 0,79 | 0,31 |
| Kalay | 487 | 0,72 | 0,28 |

## ABD piyasası: sınav varlıkları tek tek

| Varlık | Puanlanan hafta | Adaylar içinde AUC | Brier becerisi |
|---|---|---|---|
| ABD kimya | 4487 | 0,92 | 0,52 |
| ABD imalat | 4487 | 0,87 | 0,49 |
| ABD dayanıksız tüketim | 4487 | 0,78 | 0,47 |
| ABD diğer | 4487 | 0,76 | 0,45 |
| ABD perakende | 4487 | 0,79 | 0,46 |
| ABD kamu hizmetleri | 4487 | 0,78 | 0,52 |

## Dönem: 2015 öncesi ve sonrası (karar vermez)

| Piyasa | Dönem | Puanlanan | Adaylar içinde AUC (%90) | Brier becerisi |
|---|---|---|---|---|
| BIST ($) | 2015 öncesi | 3629 | 0,83 (0,77 – 0,88) | 0,38 |
| BIST ($) | 2015 ve sonrası | 9574 | 0,67 (0,61 – 0,72) | 0,20 |
| Emtia (aylık) | 2015 öncesi | 1840 | 0,69 (0,63 – 0,75) | 0,24 |
| Emtia (aylık) | 2015 ve sonrası | 595 | 0,75 (0,61 – 0,90) | 0,29 |
| ABD piyasası | 2015 öncesi | 23844 | 0,81 (0,75 – 0,87) | 0,49 |
| ABD piyasası | 2015 ve sonrası | 3078 | 0,90 (0,84 – 0,96) | 0,42 |

## Grafikler

![KCHOL ($)](img/04b-kchol.jpg)

![Gümüş](img/04b-silver.jpg)

![ABD imalat](img/04b-us_manuf.jpg)

## "Neden?" — örnekler

**KCHOL ($), 20.03.2020 haftası** — model: **%65**, havuzun genel oranı %14; sonradan: **dip çıktı**.

O gün: 1 yıl içindeki sıra %0, 2 yıllık ortalamaya uzaklık −%32, Zirveden düşüş −%65, 12 aylık getiri −%37.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | AKBNK ($) | 08.2015 | %0 | −%32 | −%65 | −%39 | dip |
| 2 | ENKAI ($) | 09.2011 | %1 | −%32 | −%65 | −%39 | dip |
| 3 | ENKAI ($) | 11.2011 | %0 | −%33 | −%66 | −%40 | dip |
| 4 | AKBNK ($) | 12.2015 | %3 | −%30 | −%66 | −%39 | dip |
| 5 | ALARK ($) | 06.2015 | %0 | −%35 | −%64 | −%40 | — |
| 6 | MGROS ($) | 03.2003 | %3 | −%30 | −%68 | −%37 | dip |
| 7 | VESTL ($) | 02.2008 | %8 | −%34 | −%64 | −%37 | — |
| 8 | AKBNK ($) | 06.2008 | %0 | −%34 | −%61 | −%35 | dip |
| 9 | PETKM ($) | 05.2012 | %1 | −%29 | −%61 | −%37 | dip |
| 10 | TCELL ($) | 11.2016 | %1 | −%29 | −%68 | −%33 | dip |
| 11 | ALARK ($) | 10.2008 | %0 | −%37 | −%63 | −%43 | dip |
| 12 | ALARK ($) | 04.2015 | %5 | −%36 | −%62 | −%34 | — |
| 13 | EREGL ($) | 07.2012 | %1 | −%25 | −%63 | −%34 | dip |
| 14 | MGROS ($) | 12.2013 | %0 | −%27 | −%69 | −%37 | dip |
| 15 | DOHOL ($) | 07.2011 | %0 | −%28 | −%66 | −%27 | — |
| 16 | AKBNK ($) | 02.2014 | %1 | −%36 | −%61 | −%44 | dip |
| 17 | ECILC ($) | 06.2006 | %0 | −%33 | −%58 | −%43 | dip |
| 18 | TCELL ($) | 04.2009 | %8 | −%33 | −%59 | −%41 | dip |
| 19 | ANACM ($) | 10.2014 | %14 | −%33 | −%63 | −%40 | — |
| 20 | GARAN ($) | 02.2016 | %12 | −%28 | −%61 | −%36 | dip |

Dip çıkan: 20 dönemden 15. İhtimal: (15 + 4 × %14) ÷ 24 = %65.

**KCHOL ($), 10.05.2019 haftası** — model: **%57**, havuzun genel oranı %15; sonradan: **dip çıkmadı**.

O gün: 1 yıl içindeki sıra %10, 2 yıllık ortalamaya uzaklık −%30, Zirveden düşüş −%57, 12 aylık getiri −%20.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | ALARK ($) | 09.2011 | %7 | −%27 | −%58 | −%21 | dip |
| 2 | ALARK ($) | 02.2015 | %6 | −%30 | −%57 | −%18 | — |
| 3 | ENKAI ($) | 02.2016 | %8 | −%26 | −%59 | −%20 | dip |
| 4 | GARAN ($) | 10.2015 | %13 | −%24 | −%58 | −%22 | — |
| 5 | VESTL ($) | 08.2007 | %3 | −%27 | −%57 | −%18 | — |
| 6 | ALARK ($) | 12.2011 | %10 | −%26 | −%59 | −%27 | dip |
| 7 | ALARK ($) | 04.2015 | %16 | −%31 | −%60 | −%28 | — |
| 8 | DOHOL ($) | 03.2008 | %3 | −%34 | −%53 | −%18 | — |
| 9 | TCELL ($) | 05.2012 | %6 | −%22 | −%57 | −%22 | dip |
| 10 | ALARK ($) | 09.2008 | %0 | −%26 | −%57 | −%23 | dip |
| 11 | GARAN ($) | 07.2016 | %8 | −%24 | −%62 | −%19 | dip |
| 12 | BIST 100 ($) | 12.2016 | %0 | −%26 | −%59 | −%20 | dip |
| 13 | AKBNK ($) | 06.2008 | %0 | −%29 | −%58 | −%27 | dip |
| 14 | ENKAI ($) | 05.2016 | %9 | −%22 | −%58 | −%27 | dip |
| 15 | TUPRS ($) | 03.2003 | %14 | −%25 | −%63 | −%22 | dip |
| 16 | EREGL ($) | 08.2012 | %12 | −%21 | −%61 | −%22 | dip |
| 17 | FROTO ($) | 01.2003 | %7 | −%20 | −%56 | −%21 | dip |
| 18 | VESTL ($) | 10.2006 | %16 | −%30 | −%51 | −%29 | — |
| 19 | TAVHL ($) | 03.2017 | %20 | −%32 | −%54 | −%30 | dip |
| 20 | ALARK ($) | 12.2014 | %20 | −%26 | −%52 | −%27 | — |

Dip çıkan: 20 dönemden 13. İhtimal: (13 + 4 × %15) ÷ 24 = %57.

**Gümüş, 01.2016 ayı** — model: **%69**, havuzun genel oranı %15; sonradan: **dip çıktı**.

O gün: 1 yıl içindeki sıra %0, 2 yıllık ortalamaya uzaklık −%18, Zirveden düşüş −%67, 12 aylık getiri −%18.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | Nikel | 10.1992 | %0 | −%19 | −%66 | −%15 | — |
| 2 | Nikel | 12.1992 | %9 | −%24 | −%69 | −%19 | — |
| 3 | Nikel | 06.1993 | %0 | −%20 | −%70 | −%23 | dip |
| 4 | Nikel | 11.2013 | %0 | −%17 | −%74 | −%16 | dip |
| 5 | Nikel | 07.2013 | %0 | −%21 | −%73 | −%15 | dip |
| 6 | Nikel | 09.2013 | %9 | −%18 | −%73 | −%20 | dip |
| 7 | Çinko | 08.2002 | %0 | −%16 | −%62 | −%10 | dip |
| 8 | Uranyum | 02.1985 | %0 | −%23 | −%62 | −%14 | dip |
| 9 | Uranyum | 05.1985 | %9 | −%19 | −%62 | −%15 | dip |
| 10 | Alüminyum | 12.1991 | %0 | −%25 | −%69 | −%28 | dip |
| 11 | Nikel | 11.1993 | %18 | −%26 | −%75 | −%17 | dip |
| 12 | Nikel | 01.1987 | %0 | −%19 | −%49 | −%13 | dip |
| 13 | Çinko | 05.2002 | %18 | −%18 | −%61 | −%18 | dip |
| 14 | Uranyum | 09.1991 | %0 | −%22 | −%82 | −%31 | dip |
| 15 | Altın | 09.1998 | %9 | −%10 | −%57 | −%11 | — |
| 16 | Uranyum | 07.1985 | %0 | −%33 | −%70 | −%32 | dip |
| 17 | Alüminyum | 04.1993 | %0 | −%10 | −%69 | −%16 | dip |
| 18 | Nikel | 01.1998 | %0 | −%23 | −%70 | −%22 | — |
| 19 | Altın | 06.1999 | %0 | −%12 | −%61 | −%11 | dip |
| 20 | Alüminyum | 06.1998 | %0 | −%14 | −%64 | −%17 | dip |

Dip çıkan: 20 dönemden 16. İhtimal: (16 + 4 × %15) ÷ 24 = %69.

**Gümüş, 12.2013 ayı** — model: **%69**, havuzun genel oranı %15; sonradan: **dip çıkmadı**.

O gün: 1 yıl içindeki sıra %0, 2 yıllık ortalamaya uzaklık −%28, Zirveden düşüş −%54, 12 aylık getiri −%38.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | Çinko | 09.1991 | %0 | −%25 | −%48 | −%33 | dip |
| 2 | Çinko | 09.1993 | %0 | −%22 | −%55 | −%36 | dip |
| 3 | Alüminyum | 09.1984 | %0 | −%24 | −%53 | −%37 | dip |
| 4 | Çinko | 02.1986 | %9 | −%26 | −%42 | −%31 | dip |
| 5 | Nikel | 07.1986 | %0 | −%15 | −%44 | −%23 | dip |
| 6 | Çinko | 06.1993 | %0 | −%19 | −%53 | −%33 | dip |
| 7 | Çinko | 06.1991 | %0 | −%26 | −%46 | −%38 | dip |
| 8 | Çinko | 08.2008 | %0 | −%42 | −%60 | −%47 | — |
| 9 | Çinko | 10.1985 | %0 | −%27 | −%39 | −%25 | dip |
| 10 | Altın | 06.1982 | %0 | −%34 | −%53 | −%32 | dip |
| 11 | Çinko | 06.2008 | %0 | −%39 | −%56 | −%47 | — |
| 12 | Altın | 08.1976 | %0 | −%27 | −%40 | −%33 | dip |
| 13 | Altın | 03.1982 | %0 | −%34 | −%51 | −%34 | dip |
| 14 | Uranyum | 04.2009 | %0 | −%44 | −%69 | −%40 | dip |
| 15 | Nikel | 09.2001 | %0 | −%34 | −%73 | −%41 | dip |
| 16 | Nikel | 09.1986 | %0 | −%18 | −%47 | −%19 | dip |
| 17 | Nikel | 10.2008 | %0 | −%61 | −%77 | −%61 | dip |
| 18 | Nikel | 12.1985 | %9 | −%15 | −%41 | −%16 | — |
| 19 | Alüminyum | 12.2008 | %0 | −%42 | −%58 | −%37 | dip |
| 20 | Uranyum | 03.1984 | %0 | −%19 | −%57 | −%24 | — |

Dip çıkan: 20 dönemden 16. İhtimal: (16 + 4 × %15) ÷ 24 = %69.

**ABD imalat, 30.07.1982 haftası** — model: **%77**, havuzun genel oranı %12; sonradan: **dip çıktı**.

O gün: 1 yıl içindeki sıra %1, 2 yıllık ortalamaya uzaklık −%17, Zirveden düşüş −%30, 12 aylık getiri −%23.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | ABD finans | 05.1973 | %0 | −%15 | −%26 | −%19 | — |
| 2 | ABD dayanıklı tüketim | 12.1966 | %0 | −%18 | −%29 | −%25 | dip |
| 3 | ABD sağlık | 08.1962 | %4 | −%21 | −%33 | −%28 | dip |
| 4 | ABD sağlık | 02.1941 | %1 | −%17 | −%33 | −%26 | dip |
| 5 | ABD sağlık | 05.1962 | %0 | −%18 | −%30 | −%22 | dip |
| 6 | ABD dayanıklı tüketim | 10.1966 | %0 | −%17 | −%27 | −%22 | dip |
| 7 | ABD piyasası | 04.1970 | %0 | −%13 | −%22 | −%16 | dip |
| 8 | ABD finans | 12.1973 | %4 | −%15 | −%26 | −%23 | — |
| 9 | ABD teknoloji ve iş ekipmanı | 05.1947 | %0 | −%22 | −%38 | −%32 | dip |
| 10 | ABD enerji | 01.1970 | %7 | −%16 | −%29 | −%22 | dip |
| 11 | ABD dayanıklı tüketim | 10.1946 | %0 | −%25 | −%38 | −%31 | dip |
| 12 | ABD telekom | 03.1938 | %0 | −%21 | −%30 | −%24 | dip |
| 13 | ABD sağlık | 02.1948 | %0 | −%21 | −%38 | −%25 | dip |
| 14 | ABD dayanıklı tüketim | 10.1937 | %0 | −%38 | −%49 | −%47 | dip |
| 15 | ABD telekom | 06.1966 | %0 | −%13 | −%19 | −%17 | dip |
| 16 | ABD sağlık | 05.1941 | %8 | −%17 | −%33 | −%23 | dip |
| 17 | ABD finans | 10.1962 | %2 | −%16 | −%32 | −%26 | dip |
| 18 | ABD dayanıklı tüketim | 12.1937 | %2 | −%41 | −%53 | −%48 | dip |
| 19 | ABD sağlık | 06.1953 | %1 | −%14 | −%25 | −%16 | dip |
| 20 | ABD dayanıklı tüketim | 12.1957 | %0 | −%20 | −%30 | −%22 | dip |

Dip çıkan: 20 dönemden 18. İhtimal: (18 + 4 × %12) ÷ 24 = %77.

**ABD imalat, 06.02.1970 haftası** — model: **%69**, havuzun genel oranı %12; sonradan: **dip çıkmadı**.

O gün: 1 yıl içindeki sıra %3, 2 yıllık ortalamaya uzaklık −%10, Zirveden düşüş −%20, 12 aylık getiri −%17.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | ABD telekom | 08.1947 | %4 | −%9 | −%19 | −%16 | dip |
| 2 | ABD teknoloji ve iş ekipmanı | 10.1930 | %0 | −%34 | −%56 | −%53 | — |
| 3 | ABD teknoloji ve iş ekipmanı | 04.1947 | %5 | −%17 | −%33 | −%27 | dip |
| 4 | ABD enerji | 03.1938 | %1 | −%23 | −%38 | −%35 | dip |
| 5 | ABD teknoloji ve iş ekipmanı | 12.1946 | %4 | −%17 | −%33 | −%25 | dip |
| 6 | ABD telekom | 06.1947 | %1 | −%11 | −%19 | −%18 | dip |
| 7 | ABD dayanıklı tüketim | 10.1937 | %3 | −%29 | −%42 | −%39 | — |
| 8 | ABD enerji | 05.1938 | %4 | −%25 | −%41 | −%36 | dip |
| 9 | ABD sağlık | 12.1940 | %4 | −%12 | −%28 | −%20 | — |
| 10 | ABD dayanıklı tüketim | 09.1966 | %6 | −%13 | −%23 | −%19 | dip |
| 11 | ABD dayanıklı tüketim | 10.1946 | %1 | −%20 | −%34 | −%25 | dip |
| 12 | ABD finans | 05.1966 | %1 | −%6 | −%12 | −%8 | dip |
| 13 | ABD dayanıklı tüketim | 12.1957 | %0 | −%16 | −%26 | −%20 | dip |
| 14 | ABD sağlık | 06.1962 | %2 | −%15 | −%27 | −%19 | dip |
| 15 | ABD finans | 08.1930 | %4 | −%32 | −%50 | −%47 | — |
| 16 | ABD enerji | 12.1937 | %4 | −%20 | −%35 | −%29 | dip |
| 17 | ABD teknoloji ve iş ekipmanı | 09.1962 | %8 | −%19 | −%32 | −%27 | dip |
| 18 | ABD enerji | 04.1960 | %4 | −%11 | −%21 | −%18 | dip |
| 19 | ABD dayanıklı tüketim | 12.1966 | %12 | −%15 | −%26 | −%23 | dip |
| 20 | ABD sağlık | 01.1948 | %0 | −%16 | −%33 | −%21 | dip |

Dip çıkan: 20 dönemden 16. İhtimal: (16 + 4 × %12) ÷ 24 = %69.

## Okuma (22.12.2026 verisiyle)

**1. 2+2 yıllık pencerede üç piyasa kuralı geçti; kripto yine "yeterli bilgi yok".**

- *ABD (temiz sınav):* sistem C, hiç bakılmamış 6 sektörde ucuz haftalarda dip çıkanları
  0,81 (0,75–0,87) ile ayırdı; Brier becerisi 0,48, basit yöntemin 0,33'ünün açıkça üstünde.
  Altı sektörün hepsinde 0,76 ile 0,92 arasında; 2015 sonrası da güçlü (0,90).
- *BIST ($) ve emtia (bağımsız değil):* 4. adımda görülen sayılarla aynı: ikisinde de 0,70,
  Brier becerisi basit yöntemin üstünde. Sınav varlıkları önceden görüldüğü için bu iki
  piyasanın sonucu ABD'ninki kadar güçlü bir kanıt değil.
- *Kripto:* havuz en sonda 33 ayrı dönem biliyor, kural 40 istiyor. 2+2 penceresi 1+1'den
  daha uzun geçmiş istediği için kripto bu kez daha da geride. Binance verisi 2017'de
  başladığı için bu birkaç yıl içinde kendiliğinden değişmez.

**2. Sıralama iyi, ama yüzdeler her piyasada aynı derecede doğru değil.**

- *ABD'de yüzdeler fazla temkinli:* "%37" denen haftaların %69'u, "%52" denenlerin %77'si
  dip çıktı. Model hangi haftanın daha ucuz olduğunu iyi biliyor, ama yüzdesi gerçeğin
  yarısı kadar. Uygulamada bu yüzde olduğu gibi yazılırsa yanıltır.
- *BIST'te yüksek yüzdeler abartılı:* "%68" denenlerin %53'ü dip çıktı; alt aralıklarda
  fark küçük.
- *Emtiada yüzdeler en dengeli:* %50'ye kadar neredeyse birebir, en üstte biraz abartılı.

**3. Varlık bazında zayıf noktalar.** Gümüş tek başına hiç ayıramadı (0,50); altın da 3.
adımda zayıftı. Yani emtia sonucu büyük ölçüde sanayi metalleri ve petrolden geliyor;
değerli metallerde bu göstergeye güvenmek için kanıt yok. BIST'te HALKB'de yüzdeler genel
orandan bile kötü (Brier becerisi −0,78): dolar bazında Mayıs 2013 zirvesinden 2023'e kadar
yaklaşık %94 düştü; ucuz görünen her dönemden sonra daha da ucuzladı.

**4. ABD sonucunun sınırı.** Sınanan şey sektör portföyleri: yüzlerce hissenin ortalaması.
Tek bir ABD hissesi çok daha oynak ve batabilir; sonucun tek hisselere aynen geçtiği
sınanmadı. Sınav ve geliştirme sektörleri aynı yıllarda aynı krizleri yaşadı; havuza yalnızca
sonucu 2 yıl önce belli olmuş günler girdiği için bu bir sızıntı değil, ama sınavın
"tamamen farklı varlıklar" kadar bağımsız olmadığını gösterir.

**5. 2+2'nin anlamı.** Bu pencerede "dip", önceki 2 ve sonraki 2 yılın en ucuz %20'sinde
olmak demek. Daha uzun vadeli bir soru: "bu fiyat 4 yıllık bir dönemin dibine yakın mı?"
Cevap ancak 2 yıl sonra belli olur.

**Sonraki adım için:** ABD yüzdelerinin temkinliliği ve BIST'in üst aralığı gösterge
tasarımında ele alınmalı (yüzde yerine kademe göstermek ya da yüzdeyi geçmiş kalibrasyonla
düzeltmek gibi). Bu düzeltme de yeni bir sınav ister.
