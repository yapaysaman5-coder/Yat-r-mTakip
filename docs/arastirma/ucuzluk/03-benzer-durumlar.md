# Ucuzluk araştırması — 3. adım: benzer geçmiş durumlar modeli

_`scripts/research/ucuzluk/model.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_
_değildir; geçmişteki benzer durumların sonradan ne olduğunu sayan bir araştırmadır._

> **Ara sonuç.** 19 BIST hissesinin verisi henüz inmedi; bu sürüm eksik
> veriyle üretildi ve tüm hisseler inince yeniden üretilecek. Sayılar değişebilir.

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
| BIST ($) | BIST 100, THYAO, ASELS, GARAN _(inemedi: AKBNK, ALARK, ANACM, ARCLK, AYGAZ, DEVA, DOHOL, ECILC, ENKAI, EREGL, FROTO, ISGYO, MGROS, OTKAR, PETKM, TAVHL, TCELL, TUPRS, VESTL)_ | AEFES, BIMAS, CCOLA, HALKB, ISCTR, KCHOL, KRDMD, NETAS, SAHOL, SASA, SISE, SKBNK, TKFEN, TOASO, TRKCM, TTKOM, ULKER, VAKBN, YKBNK |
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
| BIST ($) | A | %70 | 0,34 (0,21 – 0,43) | **0,63** (0,56 – 0,72) | 0,53 · 0,30 | 0,66 | geçti |
| BIST ($) | B | %70 | 0,33 (0,17 – 0,44) | **0,65** (0,58 – 0,73) | 0,53 · 0,30 | 0,66 | geçti |
| BIST ($) | C | %66 | 0,31 (0,16 – 0,42) | **0,65** (0,56 – 0,75) | 0,55 · 0,30 | 0,65 | **seçildi** |
| BIST ($) | D | %70 | 0,28 (0,11 – 0,40) | **0,58** (0,48 – 0,69) | 0,52 · 0,28 | 0,66 | geçmedi |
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
| BIST ($) | C: Ölçekli dört ölçü + 4 yıllık ortalamaya uzaklık | yüzde (4. adımdaki sınavı geçerse) |
| Kripto | — | yeterli bilgi yok |
| ABD piyasası | — | yeterli bilgi yok |
| Emtia (aylık) | C: Ölçekli dört ölçü + 4 yıllık ortalamaya uzaklık | yüzde (4. adımdaki sınavı geçerse) |

## Kalibrasyon: "%40" dendiğinde gerçekten %40 mı?

Seçilen (ya da seçilemediyse B) sistemin ihtimalleri aralıklara bölündü; her aralıkta
ortalama ihtimal ile gerçekte dip çıkma oranı. "Dilim" sütunu haftaların kaç farklı 60
günlük takvim diliminden geldiğini gösterir: az dilimli satırlar güvenilmez.

**BIST ($), C**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 1639 | 80 | %3 | %0 |
| %10–20 | 238 | 60 | %15 | %14 |
| %20–30 | 196 | 53 | %25 | %27 |
| %30–45 | 362 | 53 | %37 | %26 |
| %45–60 | 150 | 39 | %52 | %49 |
| %60–100 | 247 | 31 | %67 | %62 |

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

## BIST ($): varlık varlık (aday C)

| Varlık | Puanlanan hafta | Adaylar içinde AUC | Brier becerisi |
|---|---|---|---|
| BIST 100 ($) | 708 | 0,53 | 0,27 |
| THYAO ($) | 708 | 0,56 | 0,21 |
| ASELS ($) | 708 | 0,65 | 0,35 |
| GARAN ($) | 708 | 0,72 | 0,40 |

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

**BIST 100 ($), 31.05.2019 haftası** — model: **%82**, havuzun genel oranı %15; sonradan: **dip çıktı**.

O gün: 1 yıl içindeki sıra %17, 2 yıllık ortalamaya uzaklık −%33, Zirveden düşüş −%70, 12 aylık getiri −%31.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | THYAO ($) | 06.2006 | %0 | −%43 | −%80 | −%45 | dip |
| 2 | THYAO ($) | 09.2006 | %7 | −%36 | −%78 | −%39 | dip |
| 3 | THYAO ($) | 10.2008 | %0 | −%50 | −%81 | −%57 | dip |
| 4 | BIST 100 ($) | 01.2017 | %0 | −%27 | −%60 | −%15 | dip |
| 5 | THYAO ($) | 04.2017 | %17 | −%37 | −%68 | −%45 | dip |
| 6 | THYAO ($) | 07.2008 | %0 | −%39 | −%77 | −%55 | dip |
| 7 | BIST 100 ($) | 02.2016 | %10 | −%24 | −%53 | −%31 | dip |
| 8 | BIST 100 ($) | 09.2015 | %3 | −%28 | −%53 | −%27 | dip |
| 9 | THYAO ($) | 03.2009 | %7 | −%46 | −%80 | −%42 | dip |
| 10 | THYAO ($) | 04.2005 | %0 | −%27 | −%75 | −%36 | dip |
| 11 | BIST 100 ($) | 07.2016 | %1 | −%23 | −%54 | −%22 | dip |
| 12 | BIST 100 ($) | 12.2015 | %0 | −%28 | −%54 | −%36 | dip |
| 13 | BIST 100 ($) | 11.2016 | %1 | −%20 | −%55 | −%19 | dip |
| 14 | THYAO ($) | 05.2012 | %23 | −%35 | −%63 | −%39 | dip |
| 15 | THYAO ($) | 12.2008 | %15 | −%41 | −%78 | −%53 | dip |
| 16 | THYAO ($) | 01.2012 | %12 | −%46 | −%67 | −%54 | dip |
| 17 | BIST 100 ($) | 05.2016 | %33 | −%18 | −%50 | −%24 | — |
| 18 | THYAO ($) | 11.2006 | %37 | −%19 | −%73 | −%30 | dip |
| 19 | GARAN ($) | 02.2014 | %0 | −%38 | −%59 | −%50 | dip |
| 20 | THYAO ($) | 08.2011 | %0 | −%45 | −%63 | −%47 | dip |

Dip çıkan: 20 dönemden 19. İhtimal: (19 + 4 × %15) ÷ 24 = %82.

**BIST 100 ($), 08.06.2018 haftası** — model: **%78**, havuzun genel oranı %16; sonradan: **dip çıkmadı**.

O gün: 1 yıl içindeki sıra %1, 2 yıllık ortalamaya uzaklık −%20, Zirveden düşüş −%58, 12 aylık getiri −%23.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | THYAO ($) | 06.2006 | %1 | −%39 | −%78 | −%39 | dip |
| 2 | THYAO ($) | 09.2006 | %7 | −%36 | −%78 | −%39 | dip |
| 3 | BIST 100 ($) | 12.2016 | %0 | −%26 | −%59 | −%21 | dip |
| 4 | THYAO ($) | 04.2005 | %0 | −%27 | −%75 | −%36 | dip |
| 5 | THYAO ($) | 07.2008 | %0 | −%39 | −%77 | −%55 | dip |
| 6 | THYAO ($) | 10.2008 | %0 | −%50 | −%81 | −%57 | dip |
| 7 | THYAO ($) | 03.2009 | %7 | −%46 | −%80 | −%42 | dip |
| 8 | BIST 100 ($) | 07.2016 | %1 | −%23 | −%54 | −%22 | dip |
| 9 | BIST 100 ($) | 02.2016 | %10 | −%24 | −%53 | −%31 | dip |
| 10 | BIST 100 ($) | 09.2015 | %3 | −%28 | −%53 | −%27 | dip |
| 11 | BIST 100 ($) | 12.2015 | %0 | −%28 | −%54 | −%36 | dip |
| 12 | THYAO ($) | 02.2017 | %20 | −%38 | −%67 | −%39 | dip |
| 13 | THYAO ($) | 12.2008 | %15 | −%41 | −%78 | −%53 | dip |
| 14 | THYAO ($) | 09.2016 | %4 | −%41 | −%62 | −%35 | — |
| 15 | THYAO ($) | 05.2012 | %23 | −%35 | −%63 | −%39 | dip |
| 16 | BIST 100 ($) | 05.2016 | %33 | −%18 | −%50 | −%24 | — |
| 17 | THYAO ($) | 01.2012 | %13 | −%45 | −%66 | −%53 | dip |
| 18 | THYAO ($) | 11.2006 | %37 | −%19 | −%73 | −%30 | dip |
| 19 | GARAN ($) | 01.2014 | %0 | −%37 | −%58 | −%47 | dip |
| 20 | THYAO ($) | 08.2011 | %0 | −%45 | −%63 | −%47 | dip |

Dip çıkan: 20 dönemden 18. İhtimal: (18 + 4 × %16) ÷ 24 = %78.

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

