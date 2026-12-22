# Ucuzluk araştırması — 3. adım: benzer geçmiş durumlar modeli

_`scripts/research/ucuzluk/model.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_
_değildir; geçmişteki benzer durumların sonradan ne olduğunu sayan bir araştırmadır._

## Nasıl çalışıyor

Bir varlığın bir haftası için model, aynı piyasa grubunda **geçmişteki en benzer 20 durumu**
bulur ve kaçının sonradan (d) "çevresine göre dip" çıktığını sayar.

- **Benzerlik ölçülerle:** 1 yıl içindeki sıra, 2 yıllık ortalamaya uzaklık, zirveden düşüş,
  12 aylık getiri (2. adımın seçtikleri). Hepsi yalnızca o güne kadarki fiyatlarla.
- **Sonucu bilinen durumlar:** bir günün dip olup olmadığı ancak 1 yıl sonra belli olur;
  o yüzden bir gün havuza 365 gün sonra girer. Havuz her ay başında, o gün bilinenlerle
  yeniden kurulur. Yani her hafta, gerçekte o hafta bilinebilecek olanla hesaplandı.
- **20 farklı dönem:** seçilen komşuların her biri diğerlerinden en az 60 gün uzakta olmalı
  (hangi varlık olursa olsun). 2008 çöküşünü 20 hisse birlikte yaşadıysa bu bir dönem sayılır.
- **İhtimal:** (dip çıkanlar + 4 × havuzun genel oranı) ÷ 24. Küçük bir çekiş: 20 dönem
  %0 ya da %100 diyemez.
- **Yeterli bilgi yok:** havuz 40'tan az dönem ya da dip içeren 6'dan az dönem biliyorsa.

## Her piyasaya ayrı sistem

Her piyasa grubu (BIST, kripto, ABD, emtia) için aşağıdaki dört aday, tam veri
çalıştırılmadan önce koda yazıldı. **Yalnızca bu dört aday denendi.**

| Aday | Sistem |
|---|---|
| A | Ham dört ölçü |
| B | Ölçekli dört ölçü |
| C | Ölçekli dört ölçü + 4 yıllık ortalamaya uzaklık |
| D | Ölçekli dört ölçü, havuz yalnızca varlığın kendi geçmişi |

_Ölçekli: zirveden düşüş, ortalamalara uzaklık ve 12 aylık getiri, varlığın kendi son 2
yıllık oynaklığına bölünür; sakin bir bankada %30 düşüş ile bir coinde %30 düşüş aynı
sayılmasın diye._

**Seçim kuralı (önceden yazıldı):** geçmiş yılın en ucuz %20'sindeki haftalarda dip ile
düşen bıçağı ayırma gücünün (AUC) %90 aralığı 0,50'nin tamamen üstünde olmalı ve ihtimallerin
isabeti (Brier becerisi) yalnızca 1 yıl içindeki sıraya bakmaktan iyi olmalı. Geçenler
arasında AUC'si en yüksek olan seçilir. Hiçbiri geçmezse o piyasada gösterge **"yeterli
bilgi yok"** yazar. Seçilen sistem 4. adımda görülmemiş sınav varlıklarında sınanacak.

## Veri ve ayrılmış sınav varlıkları

Varlıklar ikiye ayrıldı (`splits.json`, sabit tohumla rastgele, sonuçlara bakmadan). Model
yalnızca **geliştirme** varlıklarıyla kuruldu; **sınav** varlıklarının verisine bu adımda
hiç bakılmadı. Borsadan çıkmış (TRKCM, ANACM) ve çökmüş (FTT, WAVES) varlıklar bilerek
dahil: yalnızca ayakta kalanlara bakmak sonucu güzelleştirir. Emtia aylık ortalama
fiyatlarla (Dünya Bankası, IMF); altın geliştirmede, gümüş sınavda.

| Grup | Geliştirme | Sınav (4. adıma saklı) |
|---|---|---|
| BIST ($) | BIST 100, THYAO, ASELS, GARAN, AKBNK, ALARK, ANACM, ARCLK, AYGAZ, DEVA, DOHOL, ECILC, ENKAI, EREGL, FROTO, ISGYO, MGROS, OTKAR, PETKM, TAVHL, TCELL, TUPRS, VESTL | AEFES, BIMAS, CCOLA, HALKB, ISCTR, KCHOL, KRDMD, NETAS, SAHOL, SASA, SISE, SKBNK, TKFEN, TOASO, TRKCM, TTKOM, ULKER, VAKBN, YKBNK |
| Kripto | BTC, ETH, ADA, ATOM, BCH, DASH, DOGE, EOS, FTT, LTC, WAVES, XLM, XRP | BNB, ETC, IOTA, LINK, NEO, OMG, ONT, QTUM, TRX, VET, XMR, ZEC |
| ABD piyasası | ABD piyasası | — |
| Emtia (aylık) | Altın, Alüminyum, Nikel, Uranyum, Çinko | Gümüş, Bakır, Kurşun, Ham petrol, Kalay |

## Sonuçlar

- **Kapsam:** haftaların kaçında bir ihtimal verebildi (geri kalanı "bilgi yok").
- **Brier becerisi:** ihtimallerin isabeti, "her hafta havuzun genel oranını söylemek"e
  göre ne kadar iyi (0 = ondan iyi değil, 1 = kusursuz).
- **Adaylar içinde AUC:** geçmiş yılın en ucuz %20'sindeki haftalarda dip çıkanlara,
  çıkmayanlardan daha yüksek ihtimal verme oranı (0,50 = ayırmıyor). Parantezde %90 aralık
  (180 günlük takvim dilimleri yeniden örneklenerek).
- **Yalnızca sıra:** aynı yöntem, ama yalnızca 1 yıl içindeki sıraya bakarak. **Tek ölçü:**
  yalnızca 2 yıllık ortalamaya uzaklık.

| Grup | Aday | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Tek ölçü | Kural |
|---|---|---|---|---|---|---|---|
| BIST ($) | A | %70 | 0,33 (0,26 – 0,40) | **0,59** (0,56 – 0,63) | 0,52 · 0,32 | 0,61 | **seçildi** |
| BIST ($) | B | %70 | 0,32 (0,25 – 0,39) | **0,58** (0,54 – 0,63) | 0,52 · 0,32 | 0,61 | geçti |
| BIST ($) | C | %67 | 0,29 (0,23 – 0,34) | **0,54** (0,51 – 0,58) | 0,54 · 0,32 | 0,59 | geçmedi |
| BIST ($) | D | %69 | 0,28 (0,21 – 0,34) | **0,54** (0,50 – 0,59) | 0,52 · 0,29 | 0,61 | geçmedi |
| Kripto | A | %0 | — | — | — | — | yeterli veri yok |
| Kripto | B | %0 | — | — | — | — | yeterli veri yok |
| Kripto | C | %0 | — | — | — | — | yeterli veri yok |
| Kripto | D | %0 | — | — | — | — | yeterli veri yok |
| ABD piyasası | A | %88 | 0,33 (0,25 – 0,39) | **0,41** (0,29 – 0,56) | 0,36 · 0,37 | 0,50 | geçmedi |
| ABD piyasası | B | %88 | 0,33 (0,22 – 0,42) | **0,44** (0,30 – 0,61) | 0,36 · 0,37 | 0,50 | geçmedi |
| ABD piyasası | C | %88 | 0,34 (0,25 – 0,42) | **0,36** (0,23 – 0,51) | 0,29 · 0,41 | 0,50 | geçmedi |
| ABD piyasası | D | %88 | 0,33 (0,22 – 0,42) | **0,44** (0,30 – 0,61) | 0,36 · 0,37 | 0,50 | geçmedi |
| Emtia (aylık) | A | %93 | 0,20 (0,15 – 0,24) | **0,57** (0,52 – 0,62) | 0,48 · 0,20 | 0,60 | geçti |
| Emtia (aylık) | B | %93 | 0,20 (0,14 – 0,25) | **0,59** (0,54 – 0,64) | 0,48 · 0,20 | 0,60 | geçti |
| Emtia (aylık) | C | %97 | 0,22 (0,16 – 0,26) | **0,62** (0,57 – 0,66) | 0,48 · 0,19 | 0,60 | **seçildi** |
| Emtia (aylık) | D | %83 | 0,19 (0,14 – 0,24) | **0,56** (0,50 – 0,62) | 0,50 · 0,18 | 0,59 | geçti |
| Kripto | A, gevşek | %50 | 0,21 (0,04 – 0,33) | **0,34** (0,27 – 0,49) | 0,31 · 0,27 | 0,38 | (kurala dahil değil) |
| Kripto | B, gevşek | %50 | 0,17 (-0,01 – 0,29) | **0,35** (0,29 – 0,45) | 0,31 · 0,27 | 0,38 | (kurala dahil değil) |

_Kripto "gevşek": sabit kural (40 bilinen dönem) kriptoda sağlanamadığı için yalnızca
inceleme amacıyla 20 dönemle de çalıştırıldı. Bu satırlar seçime katılmıyor._

### Seçilen sistemler

| Piyasa | Sistem | Uygulamada |
|---|---|---|
| BIST ($) | A: Ham dört ölçü | yüzde (4. adımdaki sınavı geçerse) |
| Kripto | — | yeterli bilgi yok |
| ABD piyasası | — | yeterli bilgi yok |
| Emtia (aylık) | C: Ölçekli dört ölçü + 4 yıllık ortalamaya uzaklık | yüzde (4. adımdaki sınavı geçerse) |

## Kalibrasyon: "%40" dendiğinde gerçekten %40 mı?

Seçilen (ya da seçilemediyse B) sistemin ihtimalleri aralıklara bölündü; her aralıkta
ortalama ihtimal ile gerçekte dip çıkma oranı. "Dilim" sütunu haftaların kaç farklı 60
günlük takvim diliminden geldiğini gösterir: az dilimli satırlar güvenilmez.

**BIST ($), A**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 11018 | 96 | %2 | %0 |
| %10–20 | 1002 | 92 | %15 | %11 |
| %20–30 | 965 | 90 | %25 | %26 |
| %30–45 | 2665 | 92 | %38 | %37 |
| %45–60 | 1958 | 84 | %52 | %50 |
| %60–100 | 835 | 58 | %64 | %62 |

**Kripto, B, gevşek**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 843 | 14 | %3 | %0 |
| %10–20 | 69 | 14 | %16 | %16 |
| %20–30 | 120 | 14 | %25 | %34 |
| %30–45 | 220 | 14 | %37 | %29 |
| %45–60 | 55 | 8 | %50 | %27 |
| %60–100 | 3 | 1 | %61 | %0 |

**ABD piyasası, B**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 2170 | 283 | %2 | %0 |
| %10–20 | 122 | 50 | %15 | %30 |
| %20–30 | 87 | 43 | %25 | %41 |
| %30–45 | 254 | 64 | %37 | %55 |
| %45–60 | 107 | 34 | %53 | %45 |
| %60–100 | 21 | 6 | %64 | %5 |

**Emtia (aylık), C**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 1436 | 242 | %3 | %2 |
| %10–20 | 375 | 176 | %15 | %21 |
| %20–30 | 271 | 129 | %25 | %30 |
| %30–45 | 248 | 130 | %38 | %35 |
| %45–60 | 159 | 77 | %51 | %53 |
| %60–100 | 31 | 19 | %65 | %45 |

![Kalibrasyon](img/03-kalibrasyon.jpg)

## BIST ($): varlık varlık (aday A)

| Varlık | Puanlanan hafta | Adaylar içinde AUC | Brier becerisi |
|---|---|---|---|
| BIST 100 ($) | 816 | 0,61 | 0,37 |
| THYAO ($) | 816 | 0,61 | 0,22 |
| ASELS ($) | 816 | 0,59 | 0,36 |
| GARAN ($) | 816 | 0,68 | 0,39 |
| AKBNK ($) | 816 | 0,65 | 0,23 |
| ALARK ($) | 816 | 0,52 | 0,18 |
| ANACM ($) | 491 | 0,60 | 0,32 |
| ARCLK ($) | 816 | 0,61 | 0,35 |
| AYGAZ ($) | 816 | 0,58 | 0,44 |
| DEVA ($) | 816 | 0,68 | 0,24 |
| DOHOL ($) | 816 | 0,46 | 0,26 |
| ECILC ($) | 816 | 0,61 | 0,34 |
| ENKAI ($) | 816 | 0,41 | 0,33 |
| EREGL ($) | 816 | 0,56 | 0,38 |
| FROTO ($) | 816 | 0,74 | 0,44 |
| ISGYO ($) | 816 | 0,68 | 0,40 |
| MGROS ($) | 816 | 0,69 | 0,30 |
| OTKAR ($) | 816 | 0,80 | 0,47 |
| PETKM ($) | 816 | 0,51 | 0,31 |
| TAVHL ($) | 816 | 0,67 | 0,39 |
| TCELL ($) | 816 | 0,72 | 0,33 |
| TUPRS ($) | 816 | 0,83 | 0,44 |
| VESTL ($) | 816 | 0,44 | 0,14 |

## Emtia (aylık): varlık varlık (aday C)

| Varlık | Puanlanan ay | Adaylar içinde AUC | Brier becerisi |
|---|---|---|---|
| Altın | 508 | 0,54 | 0,20 |
| Alüminyum | 503 | 0,65 | 0,25 |
| Nikel | 503 | 0,68 | 0,25 |
| Uranyum | 503 | 0,57 | 0,17 |
| Çinko | 503 | 0,67 | 0,23 |

## Grafikler

![XU100](img/03-xu100.jpg)

![THYAO](img/03-thyao.jpg)

![GOLD](img/03-gold.jpg)

![USMKT](img/03-usmkt.jpg)

_ABD piyasası: hiçbir aday kuralı geçmedi; grafik B adayıyla, yalnızca inceleme için._

![BTC](img/03-btc-gevsek.jpg)

_BTC grafiği B adayı ve gevşek kuralla (yalnızca inceleme)._

## "Neden?" — modelin gösterdiği benzer durumlar

Uygulamadaki "Neden?" ekranı bunu gösterecek: ihtimalin arkasındaki 20 benzer durum ve
sonradan ne oldukları. Örnekler adaylar içinden otomatik seçildi: dip çıkanlar içinde en
yüksek ihtimal verilen hafta ve dip çıkmayanlar içinde en yüksek ihtimal verilen hafta
(yanlış alarm).

**BIST 100 ($), 25.11.2011 haftası** — model: **%64**, havuzun genel oranı %12; sonradan: **dip çıktı**.

O gün: 1 yıl içindeki sıra %0, 2 yıllık ortalamaya uzaklık −%29, Zirveden düşüş −%47, 12 aylık getiri −%40.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | ECILC ($) | 10.2008 | %0 | −%30 | −%47 | −%40 | — |
| 2 | ECILC ($) | 04.2008 | %0 | −%25 | −%46 | −%41 | — |
| 3 | ALARK ($) | 01.2007 | %3 | −%27 | −%49 | −%42 | dip |
| 4 | ALARK ($) | 03.2007 | %4 | −%26 | −%50 | −%41 | dip |
| 5 | OTKAR ($) | 07.2008 | %0 | −%24 | −%49 | −%44 | — |
| 6 | ALARK ($) | 07.2006 | %0 | −%28 | −%52 | −%36 | dip |
| 7 | VESTL ($) | 09.2006 | %8 | −%33 | −%52 | −%35 | dip |
| 8 | DOHOL ($) | 01.2008 | %1 | −%30 | −%49 | −%24 | — |
| 9 | TCELL ($) | 01.2009 | %11 | −%24 | −%53 | −%43 | dip |
| 10 | AKBNK ($) | 03.2003 | %0 | −%15 | −%51 | −%27 | dip |
| 11 | ALARK ($) | 08.2007 | %0 | −%25 | −%51 | −%18 | dip |
| 12 | FROTO ($) | 01.2003 | %2 | −%22 | −%57 | −%30 | dip |
| 13 | TCELL ($) | 04.2009 | %9 | −%32 | −%58 | −%41 | dip |
| 14 | VESTL ($) | 05.2006 | %0 | −%22 | −%42 | −%18 | — |
| 15 | AYGAZ ($) | 04.2005 | %6 | −%16 | −%51 | −%23 | dip |
| 16 | ALARK ($) | 06.2007 | %14 | −%22 | −%48 | −%18 | dip |
| 17 | ASELS ($) | 09.2004 | %16 | −%14 | −%45 | −%19 | dip |
| 18 | AYGAZ ($) | 06.2004 | %6 | −%1 | −%52 | −%20 | dip |
| 19 | TCELL ($) | 07.2010 | %1 | −%9 | −%51 | −%6 | dip |
| 20 | OTKAR ($) | 07.2003 | %9 | −%10 | −%59 | −%14 | dip |

Dip çıkan: 20 dönemden 15. İhtimal: (15 + 4 × %12) ÷ 24 = %64.

**BIST 100 ($), 03.08.2018 haftası** — model: **%61**, havuzun genel oranı %14; sonradan: **dip çıkmadı**.

O gün: 1 yıl içindeki sıra %2, 2 yıllık ortalamaya uzaklık −%28, Zirveden düşüş −%63, 12 aylık getiri −%38.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | TCELL ($) | 01.2016 | %1 | −%29 | −%63 | −%38 | dip |
| 2 | AKBNK ($) | 08.2015 | %3 | −%29 | −%63 | −%38 | dip |
| 3 | PETKM ($) | 05.2012 | %1 | −%29 | −%61 | −%37 | dip |
| 4 | PETKM ($) | 01.2012 | %0 | −%30 | −%61 | −%38 | dip |
| 5 | ENKAI ($) | 09.2011 | %4 | −%31 | −%64 | −%36 | dip |
| 6 | GARAN ($) | 07.2008 | %0 | −%29 | −%61 | −%37 | — |
| 7 | EREGL ($) | 07.2012 | %1 | −%25 | −%63 | −%34 | dip |
| 8 | ALARK ($) | 10.2008 | %0 | −%31 | −%60 | −%36 | — |
| 9 | ALARK ($) | 05.2015 | %5 | −%33 | −%62 | −%40 | — |
| 10 | VESTL ($) | 02.2008 | %8 | −%34 | −%64 | −%37 | — |
| 11 | MGROS ($) | 03.2003 | %3 | −%30 | −%68 | −%37 | dip |
| 12 | MGROS ($) | 12.2013 | %0 | −%24 | −%67 | −%36 | dip |
| 13 | ECILC ($) | 06.2006 | %1 | −%30 | −%57 | −%39 | dip |
| 14 | VESTL ($) | 01.2003 | %12 | −%25 | −%64 | −%40 | dip |
| 15 | AKBNK ($) | 02.2014 | %5 | −%33 | −%59 | −%41 | dip |
| 16 | TCELL ($) | 11.2016 | %1 | −%29 | −%68 | −%33 | dip |
| 17 | TCELL ($) | 07.2016 | %5 | −%23 | −%63 | −%29 | — |
| 18 | TCELL ($) | 04.2009 | %8 | −%33 | −%59 | −%41 | dip |
| 19 | TCELL ($) | 01.2009 | %6 | −%29 | −%57 | −%42 | dip |
| 20 | DOHOL ($) | 06.2011 | %0 | −%25 | −%64 | −%25 | — |

Dip çıkan: 20 dönemden 14. İhtimal: (14 + 4 × %14) ÷ 24 = %61.

**Altın, 08.1998 ayı** — model: **%57**, havuzun genel oranı %15; sonradan: **dip çıktı**.

O gün: 1 yıl içindeki sıra %0, 2 yıllık ortalamaya uzaklık −%13, Zirveden düşüş −%58, 12 aylık getiri −%12.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | Nikel | 06.1993 | %0 | −%20 | −%70 | −%23 | — |
| 2 | Nikel | 10.1992 | %0 | −%19 | −%66 | −%15 | — |
| 3 | Nikel | 11.1993 | %18 | −%26 | −%75 | −%17 | dip |
| 4 | Uranyum | 04.1985 | %0 | −%25 | −%64 | −%20 | dip |
| 5 | Nikel | 12.1992 | %9 | −%24 | −%69 | −%19 | — |
| 6 | Alüminyum | 04.1993 | %0 | −%10 | −%69 | −%16 | dip |
| 7 | Nikel | 08.1993 | %0 | −%28 | −%74 | −%35 | dip |
| 8 | Uranyum | 01.1985 | %0 | −%24 | −%62 | −%27 | dip |
| 9 | Altın | 06.1997 | %0 | −%9 | −%49 | −%11 | — |
| 10 | Altın | 04.1997 | %0 | −%10 | −%49 | −%12 | — |
| 11 | Uranyum | 07.1985 | %0 | −%33 | −%70 | −%32 | dip |
| 12 | Altın | 01.1997 | %0 | −%8 | −%47 | −%11 | — |
| 13 | Nikel | 01.1987 | %0 | −%19 | −%49 | −%13 | dip |
| 14 | Uranyum | 09.1991 | %0 | −%22 | −%82 | −%31 | dip |
| 15 | Uranyum | 11.1984 | %0 | −%24 | −%61 | −%31 | — |
| 16 | Altın | 09.1989 | %0 | −%14 | −%46 | −%12 | dip |
| 17 | Alüminyum | 12.1991 | %0 | −%25 | −%69 | −%28 | dip |
| 18 | Nikel | 10.1986 | %0 | −%19 | −%48 | −%14 | dip |
| 19 | Uranyum | 10.1990 | %0 | −%16 | −%79 | −%10 | dip |
| 20 | Altın | 06.1989 | %0 | −%15 | −%45 | −%18 | dip |

Dip çıkan: 20 dönemden 13. İhtimal: (13 + 4 × %15) ÷ 24 = %57.

**Altın, 06.1997 ayı** — model: **%69**, havuzun genel oranı %15; sonradan: **dip çıkmadı**.

O gün: 1 yıl içindeki sıra %0, 2 yıllık ortalamaya uzaklık −%9, Zirveden düşüş −%49, 12 aylık getiri −%11.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | Altın | 02.1993 | %0 | −%6 | −%51 | −%7 | dip |
| 2 | Nikel | 07.1993 | %0 | −%25 | −%73 | −%33 | dip |
| 3 | Nikel | 10.1993 | %9 | −%30 | −%76 | −%29 | dip |
| 4 | Uranyum | 04.1985 | %0 | −%25 | −%64 | −%20 | dip |
| 5 | Nikel | 05.1993 | %18 | −%18 | −%69 | −%21 | — |
| 6 | Uranyum | 01.1985 | %0 | −%24 | −%62 | −%27 | dip |
| 7 | Altın | 08.1989 | %0 | −%14 | −%46 | −%15 | dip |
| 8 | Altın | 11.1992 | %0 | −%6 | −%50 | −%7 | dip |
| 9 | Altın | 06.1989 | %0 | −%15 | −%45 | −%18 | dip |
| 10 | Uranyum | 11.1984 | %0 | −%24 | −%61 | −%31 | — |
| 11 | Uranyum | 10.1988 | %0 | −%18 | −%67 | −%21 | — |
| 12 | Uranyum | 07.1985 | %0 | −%33 | −%70 | −%32 | dip |
| 13 | Uranyum | 09.1991 | %0 | −%22 | −%82 | −%31 | dip |
| 14 | Alüminyum | 12.1993 | %18 | −%9 | −%69 | −%10 | dip |
| 15 | Altın | 10.1989 | %18 | −%12 | −%46 | −%10 | dip |
| 16 | Nikel | 01.1987 | %0 | −%19 | −%49 | −%13 | dip |
| 17 | Nikel | 09.1986 | %0 | −%18 | −%47 | −%19 | dip |
| 18 | Alüminyum | 12.1991 | %0 | −%25 | −%69 | −%28 | dip |
| 19 | Altın | 08.1992 | %27 | −%5 | −%49 | −%4 | — |
| 20 | Alüminyum | 11.1985 | %0 | −%19 | −%55 | −%18 | dip |

Dip çıkan: 20 dönemden 16. İhtimal: (16 + 4 × %15) ÷ 24 = %69.

## Okuma (22.12.2026 verisiyle)

**1. BIST ($): sistem çalışıyor ama basit bir ölçüden açıkça iyi değil.** A adayı kuralı
geçti: ucuz haftalarda dip çıkanları %59 oranında doğru sıralıyor (aralık 0,56–0,63) ve
kalibrasyonu çok iyi; "%38" denen haftaların %37'si, "%64" denenlerin %62'si gerçekten dip
çıktı. Yalnızca 1 yıllık sıraya bakan yöntem ise hiç ayıramıyor (0,52). Ama **tek başına
"2 yıllık ortalamaya uzaklık" aynı işi 0,61 ile yapıyor**, yani modelin sıralama gücü
büyük ölçüde bu tek ölçüden geliyor. Modelin artısı, yüzdeyi geçmişte sayılmış gerçek
durumlara bağlaması ve "Neden?" diye gösterebilmesi; tek ölçü yalnızca sıralar, yüzde
vermez. Bu fark 4. adımda ayrıca ölçülecek: aynı yöntem yalnızca bu tek ölçüyle de
sınava girecek (seçimi değiştirmez, yalnızca karşılaştırma).

**2. Seçim veriye duyarlı.** Yalnızca 4 BIST serisiyle yapılan ara çalıştırmada C seçilmişti;
23 seriyle A seçildi ve C kuralı geçemedi (aralığın alt ucu 0,51, ama Brier becerisi
basit yöntemin altında). Kural önceden yazıldığı için sonuca göre değiştirilmedi. A ile
B'nin farkı (0,59 / 0,58) anlamlı değil. Varlık varlık dağılım geniş: TUPRS 0,83,
OTKAR 0,80 ama ENKAI 0,41, VESTL 0,44, DOHOL 0,46. Bu yüzden tek bir hissede gösterilen
yüzde, grubun ortalama başarısından daha az güvenilir okunmalı.

**3. Emtia (aylık): C seçildi ve burada model tek ölçüyü biraz geçiyor** (0,62 / 0,60).
Kalibrasyon %0–60 arasında iyi; en üst aralıkta (%65 denen 31 ay, 19 dilim) gerçekte %45
çıktı, yani yüksek yüzdeler abartılı. Altın tek başına zayıf (0,54); sınavdaki gümüş bu
yüzden önemli. Veri aylık ortalama olduğu için dipler günlük veriden daha yumuşak
görünür; uygulamada günlük fiyata uygulanınca aynı başarı beklenmemeli, 4. adımda
ayrıca bakılacak.

**4. ABD piyasası: "yeterli bilgi yok".** Dört aday da 0,50'nin altında kaldı (0,36–0,44)
ve kalibrasyon ters dönüyor: "%64" denen haftaların yalnızca %5'i dip çıktı. ABD'de
yalnızca tek bir piyasa serisi var (1926'dan beri). Olası açıklama (sınanmadı): az sayıdaki
büyük düşüşte (1929–32, 2000–02, 2008) ucuzlama uzun sürdü; geçmiş benzerleri "dip yakın"
dedirtirken gerçekte fiyat düşmeye devam etti. Uygulamada ABD hisseleri için bu gösterge yüzde değil "yeterli bilgi yok"
yazacak. Tek tek ABD hisselerinin uzun, hayatta kalma yanlılığı olmayan verisi bulunursa
yeniden denenebilir.

**5. Kripto: "yeterli bilgi yok".** Binance verisi en erken 2017'de başlıyor; kuralın
istediği 40 ayrı dönem birikmiyor. Gevşek kuralla (yalnızca inceleme) bakıldığında da
sonuç kötü (0,34–0,35): modelin daha yüksek yüzde verdiği ucuz haftalar daha seyrek dip
çıktı. Yani sorun yalnızca veri azlığı değil; eldeki veri de yöntemin kriptoda
işlemediğini gösteriyor.

**6. Bilinen sınırlar.**
- *Hayatta kalma yanlılığı:* BIST listesi bugün işlem gören (ve ANACM gibi birleşmeyle
  çıkan) hisselerden oluşuyor; tamamen batıp kote olmaktan çıkanlar yok. Bu, dip
  oranını olduğundan yüksek gösterebilir.
- *Erken yıllarda bilgi yok:* havuz önce dolmalı; BIST 100 için yüzde ancak 2010'dan
  sonra çıkıyor (grafikteki gri alan).
- *Etiket geç belli olur:* (d) tanımı bir yıl sonrasına baktığı için son 12 ayın sonucu
  henüz bilinmiyor; bu haftalar puanlamaya girmedi.

**Sonraki adım (4):** seçilen iki sistem (BIST A, emtia C) hiç görmedikleri sınav
varlıklarında (19 BIST hissesi; gümüş, bakır, kurşun, petrol, kalay) aynı kuralla
sınanacak, ayrıca 2+2 yıllık pencereyle kontrol edilecek. Sınavı geçemeyen piyasada
uygulama yine "yeterli bilgi yok" gösterecek.
