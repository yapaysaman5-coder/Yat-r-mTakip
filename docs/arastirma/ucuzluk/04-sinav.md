# Ucuzluk araştırması — 4. adım: görülmemiş varlıklarda sınav

_`scripts/research/ucuzluk/exam.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_
_değildir; geçmişteki benzer durumların sonradan ne olduğunu sayan bir araştırmadır._

## Sınavın kuralları

Bu kurallar sınav çalıştırılmadan önce yazıldı ve depoya kaydedildi; sonuç ne çıkarsa
çıksın sonradan değiştirilmedi. Sınav bir kez yapıldı.

1. **Sınanan:** 3. adımda her piyasanın seçtiği sistem, hiç değiştirilmeden. BIST ($): A,
   emtia (aylık): C. ABD ve kripto sistem seçemedi; onlar zaten "yeterli bilgi yok".
2. **Havuz:** yalnızca geliştirme varlıkları; uygulamaya da bu havuz gömülecek. Sınav
   varlıkları yalnızca soruldu, havuza hiç girmedi. Yöntem 3. adımla aynı (ay başında
   yenilenen havuz, sonucu bilinen günler, birbirinden en az 60 gün uzak 20 benzer durum).
3. **Geçme kuralı (3. adımla aynı):** adaylar içinde AUC'nin %90 aralığı tamamen
   0,50'nin üstünde, Brier becerisi de "yalnızca sıra"dan iyi. Geçen piyasada uygulama
   yüzde gösterir; geçemeyende "yeterli bilgi yok".
4. **Gösterilen ama karar vermeyen:** yalnızca 2 yıllık ortalamaya uzaklığı kullanan aynı
   yöntem ("tek ölçü"); 2015 öncesi / sonrası; 2+2 yıllık pencere.
5. **Grafik ve örnekler** önceden seçildi: BIST için KCHOL ve SISE, emtia için gümüş.

## Sınav varlıkları

| Piyasa | Geliştirme (havuz) | Sınav | Eksik |
|---|---|---|---|
| BIST ($) | 23 | AEFES ($), BIMAS ($), CCOLA ($), HALKB ($), ISCTR ($), KCHOL ($), KRDMD ($), NETAS ($), SAHOL ($), SASA ($), SISE ($), SKBNK ($), TKFEN ($), TOASO ($), TRKCM ($), TTKOM ($), ULKER ($), VAKBN ($), YKBNK ($) | — |
| Emtia (aylık) | 5 | Gümüş, Bakır, Kurşun, Ham petrol, Kalay | — |

## Sonuç

Sütunlar 3. adımdaki gibi: Brier becerisi "her hafta havuzun genel oranını söylemek"e göre
isabet (0 = ondan iyi değil); adaylar içinde AUC, geçmiş yılın en ucuz %20'sindeki
haftalarda dip çıkanlara daha yüksek ihtimal verme oranı (0,50 = ayırmıyor); parantezde %90
aralık.

| Piyasa | Varlıklar | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Karar |
|---|---|---|---|---|---|---|
| BIST ($), A | geliştirme (3. adım) | %70 | 0,33 (0,26 – 0,40) | **0,59** (0,56 – 0,63) | 0,52 · 0,32 | — |
| BIST ($), A | **sınav** | %76 | 0,27 (0,15 – 0,36) | **0,56** (0,52 – 0,61) | 0,53 · 0,28 | **geçmedi → yeterli bilgi yok** |
| Emtia (aylık), C | geliştirme (3. adım) | %97 | 0,22 (0,16 – 0,26) | **0,62** (0,57 – 0,66) | 0,48 · 0,19 | — |
| Emtia (aylık), C | **sınav** | %95 | 0,23 (0,18 – 0,28) | **0,62** (0,55 – 0,68) | 0,54 · 0,24 | **geçmedi → yeterli bilgi yok** |

## Karşılaştırma: tek ölçü (karar vermez)

3. adımda BIST'te "2 yıllık ortalamaya uzaklık" tek başına modele denk sıralamıştı.
Sınav varlıklarında aynı karşılaştırma:

| Piyasa | Seçilen sistem: AUC · Brier | Aynı yöntem, yalnızca 2 yıllık ort. uzaklığı: AUC · Brier | Yalnızca uzaklık, sıralama olarak: AUC |
|---|---|---|---|
| BIST ($) | 0,56 · 0,27 | 0,56 · 0,16 | 0,61 |
| Emtia (aylık) | 0,62 · 0,23 | 0,62 · 0,18 | 0,63 |

## Kalibrasyon: sınav varlıklarında "%40" gerçekten %40 mı?

"Dilim": haftaların kaç farklı 60 günlük takvim diliminden geldiği; az dilimli satırlar
güvenilmez.

**BIST ($), A**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 8547 | 96 | %2 | %0 |
| %10–20 | 884 | 91 | %15 | %16 |
| %20–30 | 762 | 87 | %25 | %22 |
| %30–45 | 2123 | 88 | %38 | %33 |
| %45–60 | 1665 | 81 | %52 | %45 |
| %60–100 | 1196 | 68 | %64 | %52 |

**Emtia (aylık), C**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 1431 | 227 | %3 | %3 |
| %10–20 | 379 | 167 | %15 | %27 |
| %20–30 | 301 | 125 | %25 | %28 |
| %30–45 | 280 | 121 | %38 | %42 |
| %45–60 | 114 | 57 | %52 | %68 |
| %60–100 | 15 | 10 | %63 | %60 |

![Kalibrasyon](img/04-kalibrasyon.jpg)

## BIST ($): sınav varlıkları tek tek

| Varlık | Puanlanan hafta | Adaylar içinde AUC | Brier becerisi |
|---|---|---|---|
| AEFES ($) | 816 | 0,65 | 0,34 |
| BIMAS ($) | 816 | 0,58 | 0,39 |
| CCOLA ($) | 816 | 0,64 | 0,30 |
| HALKB ($) | 816 | 0,51 | -0,28 |
| ISCTR ($) | 816 | 0,56 | 0,26 |
| KCHOL ($) | 816 | 0,68 | 0,45 |
| KRDMD ($) | 816 | 0,73 | 0,45 |
| NETAS ($) | 816 | 0,68 | 0,16 |
| SAHOL ($) | 816 | 0,64 | 0,37 |
| SASA ($) | 816 | 0,32 | -0,17 |
| SISE ($) | 816 | 0,60 | 0,32 |
| SKBNK ($) | 816 | 0,71 | 0,14 |
| TKFEN ($) | 816 | 0,66 | 0,33 |
| TOASO ($) | 816 | 0,52 | 0,37 |
| TRKCM ($) | 491 | 0,71 | 0,36 |
| TTKOM ($) | 814 | 0,63 | 0,36 |
| ULKER ($) | 816 | 0,55 | 0,24 |
| VAKBN ($) | 816 | 0,54 | 0,13 |
| YKBNK ($) | 816 | 0,62 | 0,34 |

## Emtia (aylık): sınav varlıkları tek tek

| Varlık | Puanlanan ay | Adaylar içinde AUC | Brier becerisi |
|---|---|---|---|
| Gümüş | 508 | 0,58 | 0,22 |
| Bakır | 503 | 0,64 | 0,24 |
| Kurşun | 503 | 0,58 | 0,21 |
| Ham petrol | 503 | 0,61 | 0,23 |
| Kalay | 503 | 0,67 | 0,24 |

## Dönem: 2015 öncesi ve sonrası (karar vermez)

| Piyasa | Dönem | Puanlanan | Adaylar içinde AUC (%90) | Brier becerisi |
|---|---|---|---|---|
| BIST ($) | 2015 öncesi | 4615 | 0,63 (0,59 – 0,70) | 0,40 |
| BIST ($) | 2015 ve sonrası | 10562 | 0,54 (0,50 – 0,60) | 0,22 |
| Emtia (aylık) | 2015 öncesi | 1865 | 0,62 (0,55 – 0,69) | 0,24 |
| Emtia (aylık) | 2015 ve sonrası | 655 | 0,62 (0,49 – 0,75) | 0,21 |

## 2+2 yıllık pencere (karar vermez)

Aynı ölçüler ve sistem; yalnızca "dip" tanımı her iki yana 2 yıl bakıyor ve bir gün
havuza 730 gün sonra giriyor. Uygulamadaki gösterge 1+1 yılı kullanacak; bu tablo, sonucun
pencere seçimine ne kadar bağlı olduğunu gösteriyor.

| Piyasa | Varlıklar | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) |
|---|---|---|---|---|---|
| BIST ($), A | geliştirme | %66 | 0,37 (0,33 – 0,40) | **0,77** (0,74 – 0,80) | 0,58 · 0,24 |
| BIST ($), A | sınav | %71 | 0,25 (0,12 – 0,34) | **0,70** (0,64 – 0,75) | 0,57 · 0,16 |
| Emtia (aylık), C | geliştirme | %96 | 0,24 (0,17 – 0,30) | **0,67** (0,62 – 0,72) | 0,47 · 0,12 |
| Emtia (aylık), C | sınav | %94 | 0,26 (0,17 – 0,32) | **0,70** (0,64 – 0,76) | 0,50 · 0,13 |

## Grafikler

![KCHOL ($)](img/04-kchol.jpg)

![SISE ($)](img/04-sise.jpg)

![Gümüş](img/04-silver.jpg)

## "Neden?" — sınav varlıklarında benzer durumlar

Adaylar içinden otomatik seçildi: dip çıkanlar içinde en yüksek ihtimal verilen dönem ve
dip çıkmayanlar içinde en yüksek ihtimal verilen dönem (yanlış alarm). Benzer durumların
hepsi geliştirme varlıklarından gelir.

**KCHOL ($), 11.09.2020 haftası** — model: **%65**, havuzun genel oranı %14; sonradan: **dip çıktı**.

O gün: 1 yıl içindeki sıra %3, 2 yıllık ortalamaya uzaklık −%29, Zirveden düşüş −%65, 12 aylık getiri −%37.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | ENKAI ($) | 11.2011 | %4 | −%30 | −%64 | −%36 | dip |
| 2 | AKBNK ($) | 09.2015 | %4 | −%31 | −%65 | −%36 | dip |
| 3 | ENKAI ($) | 09.2011 | %3 | −%31 | −%64 | −%37 | dip |
| 4 | AKBNK ($) | 12.2015 | %3 | −%30 | −%66 | −%39 | dip |
| 5 | ENKAI ($) | 08.2018 | %2 | −%30 | −%66 | −%36 | dip |
| 6 | ENKAI ($) | 06.2018 | %0 | −%29 | −%65 | −%35 | — |
| 7 | MGROS ($) | 03.2003 | %5 | −%29 | −%68 | −%35 | dip |
| 8 | EREGL ($) | 05.2012 | %0 | −%26 | −%63 | −%35 | dip |
| 9 | PETKM ($) | 07.2008 | %3 | −%24 | −%66 | −%39 | — |
| 10 | ALARK ($) | 06.2015 | %6 | −%34 | −%64 | −%37 | — |
| 11 | TCELL ($) | 11.2016 | %1 | −%29 | −%68 | −%33 | dip |
| 12 | EREGL ($) | 07.2012 | %1 | −%25 | −%63 | −%34 | dip |
| 13 | VESTL ($) | 02.2008 | %8 | −%34 | −%64 | −%37 | — |
| 14 | MGROS ($) | 12.2013 | %2 | −%27 | −%68 | −%38 | dip |
| 15 | ENKAI ($) | 10.2018 | %7 | −%32 | −%68 | −%38 | dip |
| 16 | ENKAI ($) | 01.2019 | %11 | −%29 | −%68 | −%40 | dip |
| 17 | ENKAI ($) | 03.2019 | %10 | −%27 | −%68 | −%32 | dip |
| 18 | PETKM ($) | 09.2008 | %7 | −%23 | −%65 | −%42 | — |
| 19 | GARAN ($) | 02.2016 | %12 | −%28 | −%61 | −%36 | dip |
| 20 | VESTL ($) | 01.2003 | %12 | −%25 | −%64 | −%40 | dip |

Dip çıkan: 20 dönemden 15. İhtimal: (15 + 4 × %14) ÷ 24 = %65.

**KCHOL ($), 27.04.2018 haftası** — model: **%57**, havuzun genel oranı %14; sonradan: **dip çıkmadı**.

O gün: 1 yıl içindeki sıra %1, 2 yıllık ortalamaya uzaklık −%18, Zirveden düşüş −%41, 12 aylık getiri −%24.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | FROTO ($) | 07.2008 | %0 | −%18 | −%41 | −%25 | — |
| 2 | ISGYO ($) | 02.2008 | %3 | −%19 | −%41 | −%24 | — |
| 3 | AKBNK ($) | 08.2011 | %0 | −%16 | −%40 | −%23 | — |
| 4 | AYGAZ ($) | 01.2014 | %0 | −%16 | −%42 | −%22 | dip |
| 5 | ARCLK ($) | 09.2015 | %0 | −%20 | −%40 | −%25 | dip |
| 6 | BIST 100 ($) | 06.2015 | %1 | −%17 | −%43 | −%26 | — |
| 7 | ANACM ($) | 12.2011 | %2 | −%16 | −%42 | −%26 | dip |
| 8 | FROTO ($) | 09.2008 | %0 | −%21 | −%41 | −%24 | — |
| 9 | ANACM ($) | 06.2006 | %0 | −%18 | −%44 | −%23 | dip |
| 10 | ARCLK ($) | 03.2014 | %2 | −%16 | −%40 | −%22 | dip |
| 11 | MGROS ($) | 05.2011 | %2 | −%17 | −%44 | −%22 | — |
| 12 | FROTO ($) | 11.2016 | %0 | −%21 | −%39 | −%22 | dip |
| 13 | THYAO ($) | 10.2014 | %4 | −%16 | −%39 | −%28 | dip |
| 14 | AYGAZ ($) | 01.2016 | %3 | −%16 | −%46 | −%25 | dip |
| 15 | ECILC ($) | 04.2008 | %8 | −%18 | −%41 | −%25 | — |
| 16 | GARAN ($) | 08.2013 | %0 | −%18 | −%46 | −%20 | dip |
| 17 | AYGAZ ($) | 05.2012 | %0 | −%14 | −%41 | −%31 | dip |
| 18 | ARCLK ($) | 12.2006 | %2 | −%13 | −%43 | −%18 | dip |
| 19 | FROTO ($) | 07.2016 | %6 | −%17 | −%35 | −%20 | dip |
| 20 | ISGYO ($) | 03.2017 | %5 | −%17 | −%47 | −%22 | dip |

Dip çıkan: 20 dönemden 13. İhtimal: (13 + 4 × %14) ÷ 24 = %57.

**Gümüş, 11.2015 ayı** — model: **%65**, havuzun genel oranı %14; sonradan: **dip çıktı**.

O gün: 1 yıl içindeki sıra %0, 2 yıllık ortalamaya uzaklık −%18, Zirveden düşüş −%66, 12 aylık getiri −%9.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | Nikel | 10.1992 | %0 | −%19 | −%66 | −%15 | — |
| 2 | Çinko | 08.2002 | %0 | −%16 | −%62 | −%10 | dip |
| 3 | Nikel | 07.2013 | %0 | −%21 | −%73 | −%15 | dip |
| 4 | Uranyum | 03.1985 | %0 | −%22 | −%62 | −%12 | dip |
| 5 | Nikel | 11.2013 | %0 | −%17 | −%74 | −%16 | dip |
| 6 | Nikel | 12.1992 | %9 | −%24 | −%69 | −%19 | — |
| 7 | Uranyum | 06.1985 | %9 | −%18 | −%62 | −%14 | dip |
| 8 | Uranyum | 10.1990 | %0 | −%16 | −%79 | −%10 | dip |
| 9 | Çinko | 10.2002 | %9 | −%12 | −%61 | −%1 | dip |
| 10 | Nikel | 01.1987 | %0 | −%19 | −%49 | −%13 | dip |
| 11 | Nikel | 09.2013 | %9 | −%18 | −%73 | −%20 | dip |
| 12 | Uranyum | 10.1991 | %0 | −%21 | −%82 | −%15 | dip |
| 13 | Nikel | 11.1993 | %18 | −%26 | −%75 | −%17 | dip |
| 14 | Alüminyum | 12.1991 | %0 | −%25 | −%69 | −%28 | dip |
| 15 | Nikel | 06.1993 | %0 | −%20 | −%70 | −%23 | — |
| 16 | Nikel | 11.1986 | %0 | −%18 | −%48 | −%10 | dip |
| 17 | Nikel | 05.2013 | %0 | −%18 | −%71 | −%12 | — |
| 18 | Altın | 06.1990 | %0 | −%10 | −%48 | −%4 | dip |
| 19 | Uranyum | 10.1998 | %0 | −%18 | −%76 | −%15 | dip |
| 20 | Alüminyum | 03.1993 | %0 | −%7 | −%68 | −%10 | — |

Dip çıkan: 20 dönemden 15. İhtimal: (15 + 4 × %14) ÷ 24 = %65.

**Gümüş, 06.2015 ayı** — model: **%57**, havuzun genel oranı %14; sonradan: **dip çıkmadı**.

O gün: 1 yıl içindeki sıra %9, 2 yıllık ortalamaya uzaklık −%15, Zirveden düşüş −%62, 12 aylık getiri −%19.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | Alüminyum | 12.1991 | %0 | −%25 | −%69 | −%28 | dip |
| 2 | Uranyum | 06.1985 | %9 | −%18 | −%62 | −%14 | dip |
| 3 | Nikel | 09.2013 | %9 | −%18 | −%73 | −%20 | dip |
| 4 | Nikel | 09.1992 | %0 | −%13 | −%63 | −%10 | — |
| 5 | Nikel | 01.1993 | %18 | −%20 | −%68 | −%21 | — |
| 6 | Uranyum | 09.1991 | %0 | −%22 | −%82 | −%31 | dip |
| 7 | Nikel | 05.1993 | %18 | −%18 | −%69 | −%21 | — |
| 8 | Çinko | 08.2002 | %0 | −%16 | −%62 | −%10 | dip |
| 9 | Nikel | 11.2013 | %0 | −%17 | −%74 | −%16 | dip |
| 10 | Uranyum | 03.1984 | %0 | −%19 | −%57 | −%24 | — |
| 11 | Nikel | 07.2013 | %0 | −%21 | −%73 | −%15 | dip |
| 12 | Nikel | 01.1987 | %0 | −%19 | −%49 | −%13 | dip |
| 13 | Alüminyum | 02.2014 | %0 | −%11 | −%53 | −%17 | dip |
| 14 | Çinko | 05.2002 | %18 | −%18 | −%61 | −%18 | — |
| 15 | Altın | 01.1985 | %0 | −%21 | −%55 | −%18 | dip |
| 16 | Uranyum | 06.2010 | %0 | −%15 | −%70 | −%21 | dip |
| 17 | Alüminyum | 07.1991 | %9 | −%18 | −%64 | −%17 | — |
| 18 | Uranyum | 10.1990 | %0 | −%16 | −%79 | −%10 | dip |
| 19 | Alüminyum | 07.1998 | %9 | −%13 | −%63 | −%18 | — |
| 20 | Nikel | 10.1986 | %0 | −%19 | −%48 | −%14 | dip |

Dip çıkan: 20 dönemden 13. İhtimal: (13 + 4 × %14) ÷ 24 = %57.

## Okuma (22.12.2026 verisiyle)

**1. İki sistem de sınavı geçemedi; kural gereği iki piyasada da gösterge şimdilik
"yeterli bilgi yok" diyecek.** İkisinde de geçemeyen koşul aynı ve fark küçük:

- *Ayırma tuttu.* Görülmemiş varlıklarda ucuz haftalarda dip çıkanlar BIST'te 0,56
  (aralık 0,52–0,61), emtiada 0,62 (aralık 0,55–0,68) ile ayrıldı; ikisi de 0,50'nin üstünde.
- *Yüzdeler basit yöntemden isabetli değil.* Brier becerisi BIST'te 0,27, "yalnızca 1 yıllık
  sıraya bak" yönteminde 0,28; emtiada 0,23'e karşı 0,24. Yani verilen yüzdeler, çok daha
  basit bir hesabın yüzdelerinden daha doğru değil.

**2. Yüzdeler nerede kayıyor?** BIST'te yüksek yüzdeler abartılı: "%64" denen haftaların
%52'si, "%52" denenlerin %45'i dip çıktı (geliştirmede neredeyse birebirdi). Emtiada tersi:
yüzdeler temkinli kalmış, "%15" denen ayların %27'si, "%52" denenlerin %68'i dip çıktı.

**3. BIST'te son on yıl zayıf.** 2015 öncesinde ayırma 0,63 (0,59–0,70), 2015 ve sonrasında
0,54 (0,50–0,60). Hisse bazında dağılım geniş: KRDMD 0,73, SKBNK ve TRKCM 0,71, ama SASA
0,32; HALKB ve SASA'da yüzdeler genel orandan bile kötü (Brier becerisi eksi).

**4. Tek ölçüyle karşılaştırma.** Yalnızca 2 yıllık ortalamaya uzaklığı kullanan aynı
yöntem sıralamada seçilen sistemle aynı (BIST 0,56, emtia 0,62), ama yüzdeleri belirgin
daha kötü (Brier 0,16 ve 0,18). Dört ölçünün katkısı sıralamada değil, yüzdelerin
ayarında. _Not: bu karşılaştırmanın ilk çalıştırmasında, tek ölçülü sürümde "1 yıl
içindeki sıra" yerine yanlış sütun okunuyordu (AUC 0,73 / 0,77 görünmüştü). Hata
düzeltildi; seçilen sistemlerin satırları bu hatadan etkilenmedi ve birebir aynı çıktı._

**5. 2+2 yıllık pencerede tablo çok farklı, ama bu sınav sayılamaz.** "Dip" her iki yana 2
yıl bakınca sınav varlıklarında ayırma BIST'te 0,70 (0,64–0,75), emtiada 0,70 (0,64–0,76);
Brier becerisi de basit yöntemin açıkça üstünde (0,25'e karşı 0,16; 0,26'ya karşı 0,13).
Kural 2+2'de uygulansaydı iki piyasa da geçerdi. Ancak karar penceresi önceden 1+1 olarak
yazılmıştı ve sınav varlıkları artık görüldü; 2+2'ye şimdi geçmek, sonuca bakıp kural
değiştirmek olur. Bu yüzden 2+2 yalnızca yeni bir deneme için aday: yeni bir kural ve hiç
kullanılmamış varlıklarla ayrıca sınanması gerekir.

**6. Uygulama için anlamı.** Bugünkü kurala göre hiçbir piyasada yüzde gösterilemiyor.
Gösterge paneli yapılsa bile bugün her piyasada "yeterli bilgi yok" yazardı.
