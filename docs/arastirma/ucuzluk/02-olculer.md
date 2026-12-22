# Ucuzluk araştırması — 2. adım: ölçüler

_`scripts/research/ucuzluk/measures.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_
_değildir; geçmişte dip günlerinin hangi ölçülerle ayırt edilebildiğine bakan bir incelemedir._

**Hedef:** 1. adımdaki (d) "Çevresine göre dip" (günün 1 yıl öncesi ve sonrasındaki 2
yılda, işlem günlerinin en fazla %20'si ondan ucuz). **BIST serileri dolar bazında.**
Her ölçü yalnızca o güne kadarki fiyatlarla hesaplandı; süreler takvim günüyle.

## Ölçüler

| Ölçü | Tanım | Ucuz yönü (önceden) |
|---|---|---|
| 1 yıllık ortalamaya uzaklık | log(fiyat ÷ son 365 günün ortalaması) | düşük |
| 2 yıllık ortalamaya uzaklık | log(fiyat ÷ son 730 günün ortalaması) | düşük |
| 4 yıllık ortalamaya uzaklık | log(fiyat ÷ son 1460 günün ortalaması) | düşük |
| Tüm zamanların zirvesinden düşüş | fiyat ÷ o güne kadarki en yüksek − 1 | düşük |
| 1 yıllık zirveden düşüş | fiyat ÷ son 365 günün en yükseği − 1 | düşük |
| 1 yıllık dipten uzaklık | fiyat ÷ son 365 günün en düşüğü − 1 | düşük |
| 1 yıl içindeki sıra | son 365 günün kaçta kaçı fiyattan ucuz | düşük |
| 3 yıl içindeki sıra | son 1095 günün kaçta kaçı fiyattan ucuz | düşük |
| 2 yıllık z-puanı | (log fiyat − 730 günlük ortalaması) ÷ standart sapması | düşük |
| 3 aylık getiri | log(fiyat ÷ 91 gün önceki) | düşük |
| 6 aylık getiri | log(fiyat ÷ 182 gün önceki) | düşük |
| 12 aylık getiri | log(fiyat ÷ 365 gün önceki) | düşük |
| 1 aylık getiri | log(fiyat ÷ 30 gün önceki) | düşük |
| Oynaklık oranı | son 90 günün günlük oynaklığı ÷ son 730 günün | yüksek |
| Zirveden bu yana geçen süre | tüm zamanların zirvesinden bu yana gün | yüksek |
| 1 yıllık dibin tazeliği | son 365 günün en düşüğünden bu yana gün | yüksek |
| Haftalık RSI 14 | haftalık kapanışlarla RSI (Wilder), 14 hafta | düşük |

## 1. Tüm günlerde ayırt etme gücü (AUC)

AUC: rastgele bir dip gününde ölçünün, rastgele başka bir güne göre "daha ucuz" değerde
olma ihtimali. 0,50 bilgi yok, 1,00 kusursuz; 0,50'nin altı beklenenin tersi demek.
Sütun başlıklarında o serinin dip günü oranı var.

| Ölçü | Bitcoin (%13) | Ethereum (%16) | ABD piyasası (%10) | BIST 100 ($) (%16) | THYAO ($) (%14) | ASELS ($) (%13) | GARAN ($) (%15) | Ortanca |
|---|---|---|---|---|---|---|---|---|
| 1 yıllık ortalamaya uzaklık | 0,97 | 0,93 | 0,95 | 0,93 | 0,91 | 0,93 | 0,93 | **0,93** |
| 1 yıl içindeki sıra | 0,96 | 0,95 | 0,95 | 0,92 | 0,89 | 0,92 | 0,93 | **0,93** |
| 2 yıllık z-puanı | 0,96 | 0,95 | 0,92 | 0,92 | 0,89 | 0,88 | 0,91 | **0,92** |
| Haftalık RSI 14 | 0,95 | 0,93 | 0,93 | 0,90 | 0,88 | 0,91 | 0,92 | **0,92** |
| 2 yıllık ortalamaya uzaklık | 0,96 | 0,93 | 0,91 | 0,89 | 0,89 | 0,88 | 0,89 | **0,89** |
| 3 yıl içindeki sıra | 0,98 | 0,96 | 0,90 | 0,88 | 0,86 | 0,86 | 0,89 | **0,89** |
| 6 aylık getiri | 0,95 | 0,89 | 0,93 | 0,87 | 0,86 | 0,90 | 0,89 | **0,89** |
| 1 yıllık zirveden düşüş | 0,97 | 0,91 | 0,92 | 0,89 | 0,88 | 0,87 | 0,89 | **0,89** |
| 1 yıllık dipten uzaklık | 0,95 | 0,94 | 0,89 | 0,88 | 0,81 | 0,88 | 0,88 | **0,88** |
| 12 aylık getiri | 0,94 | 0,90 | 0,90 | 0,86 | 0,86 | 0,83 | 0,87 | **0,87** |
| 4 yıllık ortalamaya uzaklık | 1,00 | 0,98 | 0,85 | 0,81 | 0,85 | 0,82 | 0,82 | **0,85** |
| Tüm zamanların zirvesinden düşüş | 0,99 | 0,83 | 0,86 | 0,80 | 0,85 | 0,80 | 0,78 | **0,83** |
| 3 aylık getiri | 0,82 | 0,81 | 0,86 | 0,84 | 0,81 | 0,81 | 0,86 | **0,82** |
| 1 aylık getiri | 0,68 | 0,74 | 0,72 | 0,73 | 0,73 | 0,70 | 0,73 | **0,73** |
| Oynaklık oranı | 0,55 | 0,62 | 0,78 | 0,75 | 0,62 | 0,49 | 0,70 | **0,62** |
| Zirveden bu yana geçen süre | 0,63 | 0,50 | 0,72 | 0,56 | 0,61 | 0,58 | 0,55 | **0,58** |
| 1 yıllık dibin tazeliği | 0,08 | 0,16 | 0,19 | 0,18 | 0,23 | 0,26 | 0,19 | **0,19** |

## 2. Alarm olarak: kaç dip dönemini yakalıyor, ne sıklıkla haklı?

Ölçünün o serideki en ucuz %20'lik değerleri "alarm" sayıldı (bu eşik tüm geçmişe bakarak
seçildi; yalnızca karşılaştırma içindir). Hücre: yakalanan dip dönemi oranı · alarm
günlerinin kaçta kaçı gerçekten dip (karşılaştırma için: serinin dip günü oranı başlıkta).

| Ölçü | Bitcoin (%13) | Ethereum (%16) | ABD piyasası (%10) | BIST 100 ($) (%16) | THYAO ($) (%14) | ASELS ($) (%13) | GARAN ($) (%15) |
|---|---|---|---|---|---|---|---|
| 1 yıllık ortalamaya uzaklık | %80 · %58 | %62 · %57 | %84 · %46 | %68 · %60 | %53 · %46 | %76 · %49 | %74 · %53 |
| 1 yıl içindeki sıra | %80 · %56 | %75 · %63 | %98 · %47 | %75 · %58 | %67 · %45 | %86 · %51 | %91 · %57 |
| 2 yıllık z-puanı | %100 · %35 | %100 · %52 | %70 · %39 | %74 · %62 | %55 · %47 | %60 · %37 | %77 · %56 |
| Haftalık RSI 14 | %80 · %55 | %62 · %58 | %93 · %41 | %71 · %56 | %70 · %43 | %95 · %47 | %87 · %55 |
| 2 yıllık ortalamaya uzaklık | %100 · %34 | %100 · %52 | %70 · %39 | %67 · %50 | %59 · %46 | %65 · %37 | %73 · %53 |
| 3 yıl içindeki sıra | %100 · %37 | %100 · %57 | %63 · %34 | %68 · %53 | %54 · %45 | %42 · %28 | %75 · %52 |
| 6 aylık getiri | %80 · %51 | %75 · %50 | %86 · %43 | %64 · %50 | %50 · %43 | %76 · %44 | %65 · %48 |
| 1 yıllık zirveden düşüş | %100 · %55 | %75 · %54 | %70 · %37 | %61 · %51 | %47 · %47 | %71 · %39 | %70 · %49 |
| 1 yıllık dipten uzaklık | %100 · %53 | %100 · %66 | %89 · %36 | %82 · %48 | %63 · %36 | %86 · %48 | %83 · %45 |
| 12 aylık getiri | %80 · %54 | %62 · %56 | %66 · %37 | %64 · %46 | %57 · %43 | %62 · %35 | %70 · %48 |
| 4 yıllık ortalamaya uzaklık | %100 · %46 | %100 · %65 | %62 · %27 | %48 · %45 | %46 · %46 | %39 · %29 | %65 · %49 |
| Tüm zamanların zirvesinden düşüş | %100 · %59 | %38 · %34 | %64 · %28 | %39 · %38 | %57 · %46 | %48 · %26 | %35 · %30 |
| 3 aylık getiri | %80 · %30 | %62 · %41 | %89 · %35 | %79 · %46 | %70 · %40 | %71 · %35 | %87 · %47 |
| 1 aylık getiri | %100 · %26 | %88 · %37 | %95 · %27 | %93 · %34 | %93 · %31 | %95 · %24 | %96 · %32 |
| Oynaklık oranı | %25 · %10 | %29 · %23 | %47 · %29 | %48 · %38 | %41 · %21 | %55 · %17 | %50 · %31 |
| Zirveden bu yana geçen süre | %20 · %9 | %12 · %13 | %27 · %13 | %29 · %18 | %17 · %18 | %19 · %9 | %22 · %13 |
| 1 yıllık dibin tazeliği | %20 · %3 | %12 · %1 | %39 · %4 | %11 · %3 | %23 · %3 | %38 · %8 | %13 · %5 |

## 3. Dip mi, düşen bıçak mı?

Bir günün (d) dibi olması için iki şart var: geçmiş yıla göre ucuz olmak (bugün bilinir) ve
sonraki yılda da çok az günün daha ucuz olması (bilinmez). Aşağıda yalnızca **adaylar**
var: geçmiş 1 yılın en ucuz %20'sinde olan günler. Soru: adaylardan hangileri gerçekten
dip çıktı, hangileri düşmeye devam etti?

| Seri | Adayların dip çıkma oranı | Aday dönemi |
|---|---|---|
| Bitcoin | %60 | 5 |
| Ethereum | %64 | 6 |
| ABD piyasası | %51 | 36 |
| BIST 100 ($) | %54 | 23 |
| THYAO ($) | %40 | 25 |
| ASELS ($) | %50 | 20 |
| GARAN ($) | %54 | 22 |

Adaylar içinde AUC (0,50 = ölçü, dip ile düşen bıçağı ayırmıyor):

| Ölçü | Bitcoin | Ethereum | ABD piyasası | BIST 100 ($) | THYAO ($) | ASELS ($) | GARAN ($) | Ortanca | En düşük |
|---|---|---|---|---|---|---|---|---|---|
| 2 yıllık ortalamaya uzaklık | 0,88 | 0,92 | 0,55 | 0,77 | 0,73 | 0,55 | 0,77 | **0,77** | 0,55 |
| 2 yıllık z-puanı | 0,90 | 0,99 | 0,52 | 0,77 | 0,69 | 0,54 | 0,76 | **0,76** | 0,52 |
| 4 yıllık ortalamaya uzaklık | 1,00 | 0,97 | 0,52 | 0,73 | 0,72 | 0,58 | 0,70 | **0,72** | 0,52 |
| 3 yıl içindeki sıra | 0,99 | 0,97 | 0,52 | 0,71 | 0,63 | 0,59 | 0,73 | **0,71** | 0,52 |
| 12 aylık getiri | 0,85 | 0,78 | 0,54 | 0,70 | 0,67 | 0,50 | 0,72 | **0,70** | 0,50 |
| Tüm zamanların zirvesinden düşüş | 0,95 | 0,61 | 0,55 | 0,78 | 0,81 | 0,57 | 0,69 | **0,69** | 0,55 |
| 1 yıllık zirveden düşüş | 0,84 | 0,47 | 0,58 | 0,72 | 0,69 | 0,56 | 0,68 | **0,68** | 0,47 |
| 1 yıllık ortalamaya uzaklık | 0,78 | 0,50 | 0,62 | 0,70 | 0,73 | 0,61 | 0,67 | **0,67** | 0,50 |
| Haftalık RSI 14 | 0,68 | 0,54 | 0,63 | 0,64 | 0,68 | 0,56 | 0,66 | **0,64** | 0,54 |
| 6 aylık getiri | 0,65 | 0,44 | 0,64 | 0,60 | 0,68 | 0,62 | 0,58 | **0,62** | 0,44 |
| Zirveden bu yana geçen süre | 0,96 | 0,88 | 0,49 | 0,60 | 0,63 | 0,43 | 0,60 | **0,60** | 0,43 |
| 3 aylık getiri | 0,48 | 0,45 | 0,60 | 0,62 | 0,69 | 0,52 | 0,60 | **0,60** | 0,45 |
| 1 yıl içindeki sıra | 0,69 | 0,53 | 0,55 | 0,61 | 0,61 | 0,45 | 0,58 | **0,58** | 0,45 |
| 1 aylık getiri | 0,51 | 0,57 | 0,57 | 0,57 | 0,61 | 0,50 | 0,58 | **0,57** | 0,50 |
| Oynaklık oranı | 0,38 | 0,57 | 0,60 | 0,57 | 0,58 | 0,45 | 0,51 | **0,57** | 0,38 |
| 1 yıllık dipten uzaklık | 0,64 | 0,57 | 0,50 | 0,53 | 0,50 | 0,42 | 0,49 | **0,50** | 0,42 |
| 1 yıllık dibin tazeliği | 0,34 | 0,41 | 0,47 | 0,45 | 0,43 | 0,60 | 0,48 | **0,45** | 0,34 |

**Şans payı.** Adaylar içindeki en iyi altı ölçünün AUC'si, aday dönemleri (günler değil,
bütün dönemler) yeniden örneklenerek %90 aralığıyla. Aralık 0,50'yi içeriyorsa o seride
ölçünün şanstan ayrılamadığı söylenebilir.

| Ölçü | Bitcoin | Ethereum | ABD piyasası | BIST 100 ($) | THYAO ($) | ASELS ($) | GARAN ($) |
|---|---|---|---|---|---|---|---|
| 2 yıllık ortalamaya uzaklık | 0,88 (0,74–1,00) | 0,92 (0,87–1,00) | 0,55 (0,48–0,66) | 0,77 (0,70–0,86) | 0,73 (0,58–0,89) | 0,55 (0,35–0,76) | 0,77 (0,64–0,88) |
| 2 yıllık z-puanı | 0,90 (0,79–1,00) | 0,99 (0,99–0,99) | 0,52 (0,44–0,62) | 0,77 (0,68–0,88) | 0,69 (0,53–0,84) | 0,54 (0,36–0,74) | 0,76 (0,61–0,88) |
| 4 yıllık ortalamaya uzaklık | 1,00 (1,00–1,00) | 0,97 (0,96–1,00) | 0,52 (0,45–0,62) | 0,73 (0,64–0,85) | 0,72 (0,61–0,87) | 0,58 (0,36–0,80) | 0,70 (0,56–0,84) |
| 3 yıl içindeki sıra | 0,99 (0,98–0,99) | 0,97 (0,97–0,99) | 0,52 (0,43–0,63) | 0,71 (0,62–0,85) | 0,63 (0,50–0,81) | 0,59 (0,41–0,79) | 0,73 (0,59–0,87) |
| 12 aylık getiri | 0,85 (0,00–1,00) | 0,78 (0,57–0,91) | 0,54 (0,45–0,64) | 0,70 (0,61–0,79) | 0,67 (0,56–0,79) | 0,50 (0,32–0,65) | 0,72 (0,59–0,83) |
| Tüm zamanların zirvesinden düşüş | 0,95 (0,87–1,00) | 0,61 (0,52–1,00) | 0,55 (0,45–0,68) | 0,78 (0,70–0,88) | 0,81 (0,71–0,91) | 0,57 (0,33–0,81) | 0,69 (0,60–0,81) |

## 4. Kararlılık: adaylar içinde ilk yarı ve ikinci yarı

Uzun serilerde, adaylar içindeki AUC'nin dönemin ilk ve ikinci yarısında ayrı ayrı değeri.

| Ölçü | ABD 1. | ABD 2. | BIST 100 ($) 1. | BIST 100 ($) 2. | THYAO ($) 1. | THYAO ($) 2. | GARAN ($) 1. | GARAN ($) 2. |
|---|---|---|---|---|---|---|---|---|
| 2 yıllık ortalamaya uzaklık | 0,53 | 0,59 | 0,87 | 0,71 | 0,84 | 0,64 | 0,86 | 0,73 |
| 2 yıllık z-puanı | 0,50 | 0,56 | 0,84 | 0,71 | 0,85 | 0,56 | 0,86 | 0,69 |
| 4 yıllık ortalamaya uzaklık | 0,46 | 0,60 | 0,84 | 0,70 | 0,90 | 0,68 | 0,77 | 0,70 |
| 3 yıl içindeki sıra | 0,51 | 0,55 | 0,83 | 0,65 | 0,81 | 0,60 | 0,84 | 0,75 |
| 12 aylık getiri | 0,53 | 0,56 | 0,71 | 0,67 | 0,70 | 0,60 | 0,75 | 0,69 |
| Tüm zamanların zirvesinden düşüş | 0,52 | 0,62 | 0,89 | 0,75 | 0,83 | 0,72 | 0,84 | 0,65 |
| 1 yıllık zirveden düşüş | 0,55 | 0,65 | 0,83 | 0,70 | 0,65 | 0,63 | 0,74 | 0,66 |
| 1 yıllık ortalamaya uzaklık | 0,60 | 0,68 | 0,84 | 0,67 | 0,72 | 0,66 | 0,79 | 0,61 |
| Haftalık RSI 14 | 0,61 | 0,66 | 0,73 | 0,60 | 0,62 | 0,69 | 0,73 | 0,61 |
| 6 aylık getiri | 0,65 | 0,65 | 0,73 | 0,58 | 0,81 | 0,48 | 0,69 | 0,53 |
| Zirveden bu yana geçen süre | 0,50 | 0,53 | 0,67 | 0,63 | 0,59 | 0,61 | 0,63 | 0,65 |
| 3 aylık getiri | 0,59 | 0,64 | 0,61 | 0,63 | 0,67 | 0,69 | 0,63 | 0,56 |
| 1 yıl içindeki sıra | 0,53 | 0,58 | 0,58 | 0,62 | 0,61 | 0,63 | 0,61 | 0,56 |
| 1 aylık getiri | 0,52 | 0,64 | 0,62 | 0,53 | 0,54 | 0,64 | 0,68 | 0,52 |
| Oynaklık oranı | 0,54 | 0,67 | 0,56 | 0,60 | 0,69 | 0,43 | 0,52 | 0,51 |
| 1 yıllık dipten uzaklık | 0,47 | 0,53 | 0,49 | 0,55 | 0,55 | 0,52 | 0,48 | 0,49 |
| 1 yıllık dibin tazeliği | 0,47 | 0,47 | 0,50 | 0,43 | 0,34 | 0,52 | 0,45 | 0,50 |

Bölme günleri: ABD 1995-02-14, BIST 100 2014-01-07, THYAO 2014-01-07, GARAN 2014-01-07.

## 5. Birbirinin tekrarı olan ölçüler

Sıra korelasyonu (Spearman) 0,85 ve üstü olan çiftler; bunlardan biri yeterli olabilir:

- 3 yıl içindeki sıra ↔ 2 yıllık z-puanı: 0,94
- 2 yıllık ortalamaya uzaklık ↔ 2 yıllık z-puanı: 0,91
- 1 yıllık ortalamaya uzaklık ↔ 1 yıl içindeki sıra: 0,91
- 1 yıllık zirveden düşüş ↔ 1 yıl içindeki sıra: 0,91
- 1 yıl içindeki sıra ↔ Haftalık RSI 14: 0,91
- 1 yıllık ortalamaya uzaklık ↔ 6 aylık getiri: 0,90
- 1 yıllık ortalamaya uzaklık ↔ Haftalık RSI 14: 0,89
- 2 yıllık ortalamaya uzaklık ↔ 3 yıl içindeki sıra: 0,89
- 2 yıllık ortalamaya uzaklık ↔ 12 aylık getiri: 0,89
- 2 yıllık ortalamaya uzaklık ↔ 4 yıllık ortalamaya uzaklık: 0,87
- 1 yıllık ortalamaya uzaklık ↔ 2 yıllık z-puanı: 0,86
- 1 yıllık ortalamaya uzaklık ↔ 1 yıllık dipten uzaklık: 0,86
- 4 yıllık ortalamaya uzaklık ↔ 3 yıl içindeki sıra: 0,86

## Okuma (bu çalıştırmanın sayılarıyla)

1. **Bölüm 1 yanıltıcı derecede iyi görünüyor.** 0,90'ın üstündeki değerler büyük ölçüde
   tanımın kendisinden geliyor: (d)'nin "geçmiş yıla göre ucuz" yarısı bugünden bilinir ve
   1 yıllık ölçüler bunu zaten ölçer. Asıl bilinmeyen, fiyatın sonraki yılda daha da düşüp
   düşmeyeceği. Bu yüzden değerlendirmede **Bölüm 3** esas alınmalı.
2. **Adayların yaklaşık yarısı dip çıkıyor.** Geçmiş yılın en ucuz %20'sindeki günlerin
   %40–64'ü sonradan (d) dibi oldu. Göstergenin işi bu yaklaşık %50'lik başlangıcı yukarı ya da
   aşağı doğru ayırmak.
3. **Uzun vadeli ölçüler işe yarıyor, kısa vadeliler yaramıyor.** BIST 100, THYAO ve GARAN'da
   (dolar) 2 yıllık ortalamaya uzaklık, 2 yıllık z-puanı, 4 yıllık ortalamaya uzaklık ve tüm
   zamanların zirvesinden düşüş, adaylar içinde 0,69–0,81 AUC veriyor ve aralıklarının
   çoğu 0,50'nin üstünde. Yani düşüş, uzun vadeye göre de derinse dip çıkma ihtimali daha
   yüksek. 1 ve 3 aylık getiriler, 1 yıllık dipten uzaklık ve dibin tazeliği ise adaylar
   içinde 0,50 civarında: düşen bıçağı dipten ayırmıyorlar.
4. **ABD piyasasında hiçbir ölçü ayırmıyor (0,52–0,55, aralıklar 0,50'yi içeriyor).** Sürekli
   yükselen, düzeltmeleri sığ bir piyasada düşüşün derinliği dip olup olmadığını söylemiyor.
   ASELS'te de zayıf. Gösterge piyasaya göre dürüst olmalı: bilgi olmayan yerde "bilgi yok"
   demeli.
5. **Kripto için karar vermek erken.** Değerler çok yüksek ama yalnızca 5–6 aday döneme dayanıyor;
   4 yıllık ölçüler BTC'de ancak 2021'den sonra hesaplanabildiği için pratikte tek bir dibe
   bakıyor (aralıklar 1,00–1,00 ya da 0,00–1,00 gibi anlamsız). Daha çok coin ve BTC'nin
   2014–2017'si gerekli.
6. **Kararlılık orta.** BIST serilerinde ölçüler ikinci yarıda (2014 sonrası) zayıflıyor (örn.
   2 yıllık ortalamaya uzaklık BIST 100'de 0,87 → 0,71) ama 0,60'ın üstünde kalıyor. İlk yarıda
   2001 ve 2008 gibi derin krizler var; derinlik o zaman daha belirleyiciydi.
7. **Tekrar eden ölçüler.** 2 yıllık z-puanı, 3 yıl içindeki sıra ve 2 yıllık ortalamaya uzaklık
   neredeyse aynı şeyi ölçüyor (0,89–0,94); birini seçmek yeter. Tüm zamanların zirvesinden
   düşüş bunlarla 0,85'in altında ilişkili, ayrı bir bilgi taşıyor.
8. **Bir yön tahmini tutmadı.** "1 yıllık dibin tazeliği"nde yüksek değeri (dipten uzun süre
   geçmiş) ucuz saymıştık; tersi çıktı: dip günleri yeni bir 1 yıllık dibe yakın. Bu da büyük
   ölçüde tanımdan geliyor; adaylar içinde zaten zayıf.

## 3. adım için öneri

- **Boyutlar:** derinlik (2 yıllık ortalamaya uzaklık), uzun vadeli derinlik (4 yıllık
  ortalamaya uzaklık, olduğu yerde), tüm zamanların zirvesinden düşüş, 12 aylık getiri. Kısa
  vadeli ölçüler dışarıda.
- **Daha çok bağımsız örnek:** daha çok BIST hissesi (İş Yatırım, 2001'den) ve daha çok coin
  (Binance), benzer durumları aynı piyasa grubunun içinde aramak için.
- **Dürüstlük kuralı:** bir piyasada sınavı geçmeyen gösterge orada yüzde değil "yeterli
  bilgi yok" yazmalı.

## Grafikler

![02-btc.jpg](img/02-btc.jpg)

![02-xu100.jpg](img/02-xu100.jpg)

_Grafiklerde fiyatın altında, adaylar içinde en iyi ortanca AUC'ye sahip iki ölçü var._

