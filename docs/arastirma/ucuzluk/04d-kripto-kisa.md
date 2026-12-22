# Ucuzluk araştırması — 4d: kısa geçmişe göre boyutlanmış kripto modeli

_`scripts/research/ucuzluk/exam4d.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_
_değildir._

## Kurallar (çalıştırmadan önce yazıldı)

4c'deki model 20 benzer durum istiyordu ve havuz 40 dönemi bilmeden cevap vermiyordu:
onlarca yıllık piyasalar için ayarlar. Burada aynı model küçültüldü; her ayar aynı oranla
(K / 20), sonuçlara bakmadan:

| Aday | Ölçüler | Komşu (K) | Tabana çekme (M) | En az dönem / dipli dönem |
|---|---|---|---|---|
| A5 | ham | 5 | 1 | 10 / 2 |
| B5 | oynaklığa bölünmüş | 5 | 1 | 10 / 2 |
| A10 | ham | 10 | 2 | 20 / 3 |
| B10 | oynaklığa bölünmüş | 10 | 2 | 20 / 3 |

Veri, 1+1 yıllık pencere ve coinler 4c ile aynı. Geçme kuralı aynı; yalnızca seçilen aday
hiç kullanılmamış 12 sınav coininde bir kez sınanır.

## Geliştirmede aday seçimi

| Aday | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Kural |
|---|---|---|---|---|---|
| A5: Ham dört ölçü, 5 komşu | %94 | 0,06 (-0,18 – 0,29) | **0,43** (0,34 – 0,53) | 0,36 · -0,04 | geçmedi |
| B5: Ölçekli dört ölçü, 5 komşu | %94 | 0,10 (-0,11 – 0,32) | **0,56** (0,47 – 0,66) | 0,36 · -0,04 | geçmedi |
| A10: Ham dört ölçü, 10 komşu | %88 | 0,12 (-0,07 – 0,30) | **0,41** (0,34 – 0,48) | 0,38 · -0,02 | geçmedi |
| B10: Ölçekli dört ölçü, 10 komşu | %88 | 0,12 (-0,03 – 0,26) | **0,57** (0,46 – 0,64) | 0,38 · -0,02 | geçmedi |

## Sınav

Geliştirmede hiçbir aday kuralı geçmedi; sınava sistem girmedi: kripto **yeterli bilgi yok**.

## Bilgi: sınav coinlerinde "son 1 yılın en ucuzunda" olmak (karar vermez)

| Coin | Aday hafta | Dip çıkan | Ayrı dönem |
|---|---|---|---|
| BNB (2017–) | 51 | %57 | 11 |
| ETC (2018–) | 75 | %32 | 16 |
| IOTA (2018–) | 107 | %29 | 17 |
| LINK (2019–) | 62 | %45 | 13 |
| NEO (2017–) | 102 | %24 | 19 |
| OMG (2019–) | 56 | %2 | 9 |
| ONT (2018–) | 110 | %18 | 22 |
| QTUM (2018–) | 91 | %29 | 21 |
| TRX (2018–) | 23 | %78 | 7 |
| VET (2018–) | 90 | %26 | 18 |
| XMR (2019–) | 34 | %44 | 7 |
| ZEC (2019–) | 95 | %22 | 16 |

Toplam 896 aday hafta, %29'i dip çıktı.

## Okuma (22.12.2026 verisiyle)

**1. Hiçbir aday geçmedi; kripto "yeterli bilgi yok" olarak kalıyor.** Küçültmek iki şeyi
değiştirdi: model artık geliştirme haftalarının %88–94'ünde cevap veriyor (4c'de %49) ve
oynaklığa bölünmüş ölçülerde (B5, B10) yön düzeldi: AUC 0,56 ve 0,57. Ama %90 aralığın alt
ucu 0,47 ve 0,46: yazı-turadan ayırt edilemiyor. Ham ölçüler (A5, A10) 4c'deki gibi ters
çalıştı (0,43, 0,41).

**2. Sınav coinlerinde basit sayım, 4c'deki umut verici tabloyu tutmadı.** BTC, ETH ve LTC'de
"son 1 yılın en ucuz %20'si" haftalarının %59–65'i dip çıkmıştı; 12 sınav altcoininde bu
oran %29 (OMG %2, ONT %18, TRX %78). Altcoinlerde ucuz bölge çoğu zaman düşüşün devamıydı.
Yani "ucuz bölge" kuralı da kripto için gösterilecek kadar güvenilir değil. Bu sayım
kurallarda "karar vermez" diye yazılmıştı; model sınav coinlerine hâlâ hiç sorulmadı.

**3. Daha fazla ayar denemek doğru olmaz.** 4c ve 4d'de toplam sekiz aday denendi. Aynı
geliştirme verisinde ayar çevirmeye devam etmek, sonunda şans eseri geçen birini bulur; bu
geçmişe uydurma olur. Kripto için çözüm zaman: her geçen yıl havuza yeni dönemler ekler.
Önerilen: 2027 sonunda 4d'nin B10 adayıyla aynı kurallarla yeniden bakmak.

