# Ucuzluk araştırması — 3. adım: benzer geçmiş durumlar modeli

> **Ara sonuç.** BIST hisselerinin verisi hâlâ iniyor; bu sürüm yalnızca BIST 100, THYAO, ASELS
> ve GARAN ile üretildi. Tüm hisseler inince yeniden üretilecek.

_`scripts/research/ucuzluk/model.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_
_değildir; geçmişteki benzer durumların sonradan ne olduğunu sayan bir araştırmadır._

## Nasıl çalışıyor

Bir varlığın bir haftası için model, aynı piyasa grubunda (BIST, kripto, ABD) **geçmişteki en
benzer 20 durumu** bulur ve kaçının sonradan (d) "çevresine göre dip" çıktığını sayar.

- **Benzerlik dört sayıyla:** 1 yıl içindeki sıra, 2 yıllık ortalamaya uzaklık, zirveden
  düşüş, 12 aylık getiri (2. adımın seçtikleri). Hepsi yalnızca o güne kadarki fiyatlarla.
- **İki çeşit:** *ham* sayılar ve *ölçekli* (son üçü, varlığın kendi yıllık oynaklığına
  bölünür; sakin bir bankada %30 düşüş ile bir coinde %30 düşüş aynı sayılmasın diye).
- **Sonucu bilinen durumlar:** bir günün dip olup olmadığı ancak 1 yıl sonra belli olur;
  o yüzden bir gün havuza 365 gün sonra girer. Havuz her ay başında, o gün bilinenlerle
  yeniden kurulur. Yani her hafta, gerçekte o hafta bilinebilecek olanla hesaplandı.
- **20 farklı dönem:** seçilen komşuların her biri diğerlerinden en az 60 gün uzakta olmalı
  (hangi varlık olursa olsun). 2008 çöküşünü 20 hisse birlikte yaşadıysa bu bir dönem sayılır.
- **İhtimal:** (dip çıkanlar + 4 × havuzun genel oranı) ÷ 24. Küçük bir çekiş: 20 dönem
  %0 ya da %100 diyemez.
- **Yeterli bilgi yok:** havuz 40'tan az dönem ya da dip içeren 6'dan az dönem biliyorsa.
- Bu kuralların hepsi çalıştırmadan önce sabitlendi.

## Veri ve ayrılmış sınav varlıkları

Varlıklar ikiye ayrıldı (`splits.json`, sabit tohumla rastgele). Model yalnızca
**geliştirme** varlıklarıyla kuruldu; **sınav** varlıklarının verisine bu adımda hiç
bakılmadı, 4. adımda kullanılacak. 1. ve 2. adımda incelenenler zaten görüldüğü için
geliştirme tarafında. Borsadan çıkmış (TRKCM, ANACM) ve çökmüş (FTT, WAVES) varlıklar
bilerek dahil: yalnızca ayakta kalanlara bakmak sonucu güzelleştirir.

| Grup | Geliştirme | Sınav (4. adıma saklı) |
|---|---|---|
| BIST ($) | BIST 100, THYAO, ASELS, GARAN _(inemedi: AKBNK, ALARK, ANACM, ARCLK, AYGAZ, DEVA, DOHOL, ECILC, ENKAI, EREGL, FROTO, ISGYO, MGROS, OTKAR, PETKM, TAVHL, TCELL, TUPRS, VESTL)_ | AEFES, BIMAS, CCOLA, HALKB, ISCTR, KCHOL, KRDMD, NETAS, SAHOL, SASA, SISE, SKBNK, TKFEN, TOASO, TRKCM, TTKOM, ULKER, VAKBN, YKBNK |
| Kripto | BTC, ETH, ADA, ATOM, BCH, DASH, DOGE, EOS, FTT, LTC, WAVES, XLM, XRP | BNB, ETC, IOTA, LINK, NEO, OMG, ONT, QTUM, TRX, VET, XMR, ZEC |
| ABD piyasası | ABD piyasası | — |

## Sonuçlar

Her hafta için model ihtimali, sonradan gerçekleşenle karşılaştırıldı.

- **Kapsam:** haftaların kaçında bir ihtimal verebildi (geri kalanı "bilgi yok").
- **Brier becerisi:** ihtimallerin isabeti, "her hafta havuzun genel oranını söylemek"e
  göre ne kadar iyi (0 = ondan iyi değil, 1 = kusursuz). Bu ölçü "geçmiş yıla göre ucuz
  mu" bilgisini de ödüllendirir; asıl zor soru sonraki sütunda.
- **Adaylar içinde AUC:** geçmiş yılın en ucuz %20'sindeki haftalarda, dip çıkanlara düşen
  çıkmayanlardan daha yüksek ihtimal verme oranı (0,50 = ayırmıyor). Parantezde %90 aralık
  (180 günlük takvim dilimleri yeniden örneklenerek).
- **Karşılaştırmalar** (adaylar içinde AUC): *yalnızca sıra* (sadece 1 yıl içindeki sıraya
  bakan aynı yöntem), *tek ölçü* (yalnızca 2 yıllık ortalamaya uzaklık), *kendi geçmişi*
  (havuz yalnızca aynı varlık, ölçekli).

| Grup | Çeşit | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Tek ölçü | Kendi geçmişi |
|---|---|---|---|---|---|---|---|
| BIST ($) | ham | %70 | 0,34 (0,21 – 0,43) | **0,63** (0,56 – 0,72) | 0,53 · 0,30 | 0,66 |  |
| BIST ($) | ölçekli | %70 | 0,33 (0,17 – 0,44) | **0,65** (0,58 – 0,73) | 0,53 · 0,30 | 0,66 | 0,58 |
| Kripto | ham | %0 | — | — | — | — | — |
| Kripto | ölçekli | %0 | — | — | — | — | — |
| ABD piyasası | ham | %88 | 0,33 (0,25 – 0,39) | **0,41** (0,29 – 0,56) | 0,36 · 0,37 | 0,50 |  |
| ABD piyasası | ölçekli | %88 | 0,33 (0,22 – 0,42) | **0,44** (0,30 – 0,61) | 0,36 · 0,37 | 0,50 | 0,44 |
| Kripto | ham, gevşek | %50 | 0,21 (0,04 – 0,33) | **0,34** (0,27 – 0,49) | 0,31 · 0,27 | 0,38 | |
| Kripto | ölçekli, gevşek | %50 | 0,17 (-0,01 – 0,29) | **0,35** (0,29 – 0,45) | 0,31 · 0,27 | 0,38 | |

_Kripto "gevşek": sabit kural (40 bilinen dönem) kriptoda hiç sağlanamadığı için, yalnızca
inceleme amacıyla 20 dönemle de çalıştırıldı. Bu satırlar sabit kurala uymuyor._

## Kalibrasyon: "%40" dendiğinde gerçekten %40 mı?

Modelin verdiği ihtimaller aralıklara bölündü; her aralıkta ortalama ihtimal ile gerçekte
dip çıkma oranı. "Dilim" sütunu haftaların kaç farklı 60 günlük takvim diliminden geldiğini
gösterir: az dilimli satırlar güvenilmez.

**BIST ($), ölçekli**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 1931 | 93 | %3 | %0 |
| %10–20 | 174 | 55 | %15 | %9 |
| %20–30 | 158 | 49 | %25 | %22 |
| %30–45 | 466 | 66 | %38 | %28 |
| %45–60 | 300 | 52 | %52 | %49 |
| %60–100 | 235 | 36 | %67 | %65 |

**BIST ($), ham**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 1952 | 93 | %2 | %0 |
| %10–20 | 196 | 54 | %15 | %9 |
| %20–30 | 150 | 50 | %25 | %21 |
| %30–45 | 463 | 66 | %38 | %38 |
| %45–60 | 312 | 44 | %52 | %39 |
| %60–100 | 191 | 31 | %68 | %71 |

**ABD, ölçekli**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 2170 | 283 | %2 | %0 |
| %10–20 | 122 | 50 | %15 | %30 |
| %20–30 | 87 | 43 | %25 | %41 |
| %30–45 | 254 | 64 | %37 | %55 |
| %45–60 | 107 | 34 | %53 | %45 |
| %60–100 | 21 | 6 | %64 | %5 |

**Kripto, ölçekli, gevşek**

| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |
|---|---|---|---|---|
| %0–10 | 843 | 14 | %3 | %0 |
| %10–20 | 69 | 14 | %16 | %16 |
| %20–30 | 120 | 14 | %25 | %34 |
| %30–45 | 220 | 14 | %37 | %29 |
| %45–60 | 55 | 8 | %50 | %27 |
| %60–100 | 3 | 1 | %61 | %0 |

![Kalibrasyon](img/03-kalibrasyon.jpg)

## BIST'te varlık varlık (ölçekli)

| Varlık | Puanlanan hafta | Adaylar içinde AUC | Brier becerisi |
|---|---|---|---|
| BIST 100 ($) | 816 | 0,57 | 0,31 |
| THYAO ($) | 816 | 0,59 | 0,20 |
| ASELS ($) | 816 | 0,72 | 0,42 |
| GARAN ($) | 816 | 0,69 | 0,39 |

## Grafikler

![XU100](img/03-xu100.jpg)

![THYAO](img/03-thyao.jpg)

![BTC](img/03-btc-gevsek.jpg)

_BTC grafiği gevşek kuralla (yalnızca inceleme)._

![ABD](img/03-usmkt.jpg)

## "Neden?" — modelin gösterdiği benzer durumlar

Uygulamadaki "Neden?" ekranı bunu gösterecek: ihtimalin arkasındaki 20 benzer durum ve
sonradan ne oldukları. Aşağıda BIST 100 ($) için iki örnek, adaylar içinden otomatik
seçildi: dip çıkanlar içinde en yüksek ihtimal verilen hafta ve dip çıkmayanlar içinde en
yüksek ihtimal verilen hafta (yanlış alarm).

**BIST 100 ($), 03.05.2019 haftası** — model: **%82**, havuzun genel oranı %14; sonradan: **dip çıktı**.

O gün: 1 yıl içindeki sıra %12, 2 yıllık ortalamaya uzaklık −%33, Zirveden düşüş −%69, 12 aylık getiri −%36.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | THYAO ($) | 07.2006 | %2 | −%41 | −%79 | −%48 | dip |
| 2 | THYAO ($) | 04.2017 | %17 | −%37 | −%68 | −%45 | dip |
| 3 | THYAO ($) | 10.2008 | %0 | −%50 | −%81 | −%57 | dip |
| 4 | THYAO ($) | 07.2008 | %0 | −%39 | −%77 | −%55 | dip |
| 5 | THYAO ($) | 01.2017 | %11 | −%45 | −%69 | −%42 | dip |
| 6 | THYAO ($) | 04.2005 | %0 | −%27 | −%75 | −%36 | dip |
| 7 | THYAO ($) | 11.2016 | %0 | −%47 | −%68 | −%45 | dip |
| 8 | BIST 100 ($) | 01.2016 | %0 | −%29 | −%56 | −%42 | dip |
| 9 | BIST 100 ($) | 09.2015 | %0 | −%31 | −%54 | −%34 | dip |
| 10 | ASELS ($) | 03.2009 | %11 | −%59 | −%78 | −%55 | dip |
| 11 | THYAO ($) | 05.2012 | %23 | −%35 | −%63 | −%39 | dip |
| 12 | THYAO ($) | 01.2012 | %12 | −%46 | −%67 | −%54 | dip |
| 13 | THYAO ($) | 09.2006 | %29 | −%27 | −%75 | −%32 | dip |
| 14 | BIST 100 ($) | 07.2016 | %1 | −%23 | −%54 | −%22 | dip |
| 15 | THYAO ($) | 12.2008 | %15 | −%41 | −%78 | −%53 | dip |
| 16 | THYAO ($) | 09.2016 | %4 | −%41 | −%62 | −%36 | — |
| 17 | THYAO ($) | 08.2011 | %0 | −%45 | −%63 | −%47 | dip |
| 18 | THYAO ($) | 11.2011 | %0 | −%47 | −%66 | −%60 | dip |
| 19 | THYAO ($) | 11.2006 | %37 | −%19 | −%73 | −%30 | dip |
| 20 | GARAN ($) | 02.2014 | %0 | −%38 | −%59 | −%50 | dip |

Dip çıkan: 20 dönemden 19. İhtimal: (19 + 4 × %14) ÷ 24 = %82.

**BIST 100 ($), 08.06.2018 haftası** — model: **%82**, havuzun genel oranı %15; sonradan: **dip çıkmadı**.

O gün: 1 yıl içindeki sıra %1, 2 yıllık ortalamaya uzaklık −%20, Zirveden düşüş −%58, 12 aylık getiri −%23.

| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |
|---|---|---|---|---|---|---|---|
| 1 | THYAO ($) | 06.2006 | %0 | −%35 | −%77 | −%34 | dip |
| 2 | THYAO ($) | 09.2006 | %7 | −%36 | −%78 | −%39 | dip |
| 3 | THYAO ($) | 04.2005 | %0 | −%27 | −%75 | −%36 | dip |
| 4 | BIST 100 ($) | 01.2017 | %0 | −%27 | −%60 | −%15 | dip |
| 5 | THYAO ($) | 07.2008 | %0 | −%33 | −%75 | −%49 | dip |
| 6 | THYAO ($) | 10.2008 | %0 | −%50 | −%81 | −%57 | dip |
| 7 | THYAO ($) | 03.2009 | %7 | −%46 | −%80 | −%42 | dip |
| 8 | BIST 100 ($) | 11.2016 | %1 | −%20 | −%55 | −%19 | dip |
| 9 | THYAO ($) | 04.2017 | %17 | −%37 | −%68 | −%45 | dip |
| 10 | BIST 100 ($) | 07.2016 | %1 | −%23 | −%54 | −%22 | dip |
| 11 | BIST 100 ($) | 02.2016 | %10 | −%24 | −%53 | −%31 | dip |
| 12 | BIST 100 ($) | 09.2015 | %3 | −%28 | −%53 | −%27 | dip |
| 13 | BIST 100 ($) | 12.2015 | %0 | −%28 | −%54 | −%36 | dip |
| 14 | THYAO ($) | 12.2008 | %15 | −%41 | −%78 | −%53 | dip |
| 15 | THYAO ($) | 05.2012 | %23 | −%35 | −%63 | −%39 | dip |
| 16 | THYAO ($) | 11.2006 | %37 | −%19 | −%73 | −%30 | dip |
| 17 | THYAO ($) | 03.2012 | %27 | −%37 | −%62 | −%43 | dip |
| 18 | THYAO ($) | 08.2011 | %0 | −%45 | −%63 | −%47 | dip |
| 19 | BIST 100 ($) | 05.2016 | %33 | −%18 | −%50 | −%24 | — |
| 20 | THYAO ($) | 12.2011 | %2 | −%49 | −%68 | −%54 | dip |

Dip çıkan: 20 dönemden 19. İhtimal: (19 + 4 × %15) ÷ 24 = %82.

