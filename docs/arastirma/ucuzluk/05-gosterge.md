# Ucuzluk araştırması — 5. adım: uygulamaya giden gösterge

_`scripts/research/ucuzluk/export.py` ile üretildi. Yatırım tavsiyesi değildir._

Tasarım kararları: [05-tasarim.md](05-tasarim.md). Bu dosya, uygulamaya gömülen havuzun 4b'de
sınanan sistemle aynı sonucu verdiğini ve kademelerin sınavda ne anlama geldiğini gösterir.

## İnceltilmiş havuz aynı sonucu veriyor mu?

Telefona sığması için havuz günlük değil haftalık satırlardan (haftanın son işlem günü) ve
yuvarlanmış sayılardan (sıra 1/10000, logaritmik ölçüler 1/4000, oynaklık 1/10000) oluşuyor.
4b sınavı bu havuzla yeniden çalıştırıldı:

| Piyasa | Havuz | Satır | Brier becerisi | Adaylar içinde AUC (%90) | Aynı kademe | En büyük / ortalama p farkı |
|---|---|---|---|---|---|---|
| BIST ($), A | günlük (4b) | — | 0,25 | **0,70** (0,64 – 0,75) | — | — |
| BIST ($), A | haftalık, uygulamadaki | 25.590 | 0,26 | **0,70** (0,65 – 0,76) | %91 (15198 hafta) | 0,25 / 0,02 |
| ABD, C | günlük (4b) | — | 0,48 | **0,81** (0,75 – 0,87) | — | — |
| ABD, C | haftalık, uygulamadaki | 32.514 | 0,48 | **0,82** (0,76 – 0,88) | %96 (27552 hafta) | 0,25 / 0,01 |

## Kademeler: sınav varlıklarında ne anlama geliyor?

Sınırlar modelin iç değeri p üzerinden, bu tablo görülmeden sabitlendi: düşük < %10 ≤ orta
< %30 ≤ yüksek < %50 ≤ çok yüksek. Sayımlar 4b'nin sınav varlıklarından (haftalık havuzla):

| Piyasa | Kademe | Hafta | Ayrı dönem | Gerçekte dip çıkan |
|---|---|---|---|---|
| BIST ($), A | Düşük | 7190 | 84 | %0 |
| BIST ($), A | Orta | 2391 | 83 | %16 |
| BIST ($), A | Yüksek | 1896 | 80 | %34 |
| BIST ($), A | Çok yüksek | 1726 | 69 | %50 |
| ABD, C | Düşük | 22034 | 510 | %0 |
| ABD, C | Orta | 2395 | 231 | %31 |
| ABD, C | Yüksek | 1446 | 173 | %71 |
| ABD, C | Çok yüksek | 1047 | 86 | %78 |

Uygulamadaki "Neden?" sayfası bu satırları gösterir: "geçmişte bu kademedeki haftaların
%X'i sonradan dip çıktı".

## Uygulamadaki panel, iki sınav varlığında

Havuzun hiç görmediği iki varlıkta uygulamanın göstereceği panel (Python'un cevapları; uygulamanın
TypeScript hesabı bunlarla birebir aynı, `src/science/ucuzluk/__tests__`). Yeşil şeritler sonradan
gerçekten 2+2 yıllık dip çıkan günler; son 2 yılın sonucu henüz belli değil.

![KCHOL](img/05-kchol.jpg)

![ABD imalat](img/05-us_manuf.jpg)

## Uygulamadaki hesap

- Havuz `src/science/ucuzluk/pools.ts` (bu betiğin yazdığı, base64 tamsayı dizileri).
- Ölçüler `features.ts`: pandas'ın takvim pencereleri (`365D`, `730D`, `1460D`) birebir.
- Model `model.py`'deki gibi aylık yürüyen havuz, ama telefonda her hafta tüm satırları taramamak
  için k-d ağacında en yakından uzağa arama; aynı komşuları aynı sırayla bulur. Ayın ortalama ve
  sapması birikimli toplamlardan; böylece her hafta ayrı hesaplanır ve en yeni haftalar önce gelir.
- Test: XU100 ve KCHOL (dolar), ABD imalat; her haftanın ölçüleri 1e-9 içinde, 20 komşusu ve p
  birebir aynı.
