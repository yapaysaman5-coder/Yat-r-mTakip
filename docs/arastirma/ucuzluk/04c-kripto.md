# Ucuzluk araştırması — 4c: daha uzun geçmişle kripto turu

_`scripts/research/ucuzluk/exam4c.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_
_değildir; geçmişteki benzer durumların sonradan ne olduğunu sayan bir araştırmadır._

## Neden ayrı bir tur

3. adımda ve 2+2 turunda kripto değerlendirilemedi: Binance verisi Ağustos 2017'de başlıyor ve
havuz kuralın istediği 40 ayrı döneme hiç ulaşmadı. Uygulamanın eski BTC kaynağı Yahoo, betik
isteklerini reddettiği için (tarayıcı taklidi yapılmadı) daha uzun geçmiş **Gate.io**'dan alındı.

## Kurallar (çalıştırmadan önce yazıldı)

1. **Veri:** Binance; geliştirme tarafındaki BTC, ETH ve LTC, Binance'ten önceki günler için
   Gate.io kapanışlarıyla uzatıldı (birleşme noktasında oranla hizalandı). Sınav coinlerinin
   iki kaynakta da daha erken geçmişi yok.
2. **Pencere 1+1 yıl.** Veri uzunluğuna bakılarak, sonuç görülmeden seçildi: bu serilerle 2+2
   pencerede sonucu bilinen sınav haftası neredeyse hiç kalmıyor.
3. Dört aday geliştirme coinlerinde yarıştı; aynı kural birini seçti ya da hiçbirini. Yalnızca
   seçilen, hiç kullanılmamış 12 sınav coininde sınandı.
4. Geçme kuralı aynı. Puanlanacak yeterli hafta yoksa "yeterli bilgi yok".

## Uzatılan seriler

| Coin | Gate'ten başlangıç | Ölçek | Binance ile 1000+ ortak gün |
|---|---|---|---|
| BTC | 2014-01-01 | 1.0014 | ortanca oran 1,000; günlerin %98'i ±%1 içinde |
| ETH | 2016-03-09 | 0.9971 | ortanca oran 1,000; günlerin %98'i ±%1 içinde |
| LTC | 2014-01-01 | 1.0005 | ortanca oran 1,000; günlerin %98'i ±%1 içinde |

Havuzun 40 dönemi (ve 6 dip dönemini) ilk bildiği ay: **2023-06**. Bundan önce gösterge
her coinde "yeterli bilgi yok" der.

## Geliştirmede aday seçimi

| Aday | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Kural |
|---|---|---|---|---|---|
| A: Ham dört ölçü | %49 | 0,28 (0,04 – 0,38) | **0,44** (0,38 – 0,51) | 0,36 · 0,30 | geçmedi |
| B: Ölçekli dört ölçü | %49 | 0,23 (-0,03 – 0,34) | **0,41** (0,35 – 0,48) | 0,36 · 0,30 | geçmedi |
| C: Ölçekli dört ölçü + 4 yıllık ortalamaya uzaklık | %29 | — | — | — | yeterli veri yok |
| D: Ölçekli dört ölçü, havuz yalnızca varlığın kendi geçmişi | %10 | — | — | — | yeterli veri yok |

## Sınav

Geliştirmede hiçbir aday kuralı geçmediği için sınava sistem girmedi: kripto **yeterli bilgi yok**.

## Bilgi: uzun geçmişte "son 1 yılın en ucuzunda" olmak (karar vermez)

Model değil, yalnızca sayım: haftanın fiyatı geçmiş 1 yılın en ucuz %20'sindeyken, sonradan
1+1 yıl tanımına göre dip çıkma oranı. Dönem: birbirinden en az 60 gün uzak ayrı zamanlar.

| Coin | Aday hafta | Dip çıkan | Ayrı dönem |
|---|---|---|---|
| BTC (2014–) | 66 | %59 | 14 |
| ETH (2016–) | 74 | %65 | 13 |
| LTC (2014–) | 95 | %64 | 21 |

## Grafikler

![BTC](img/04c-btc.jpg)

_BTC, B adayı, geliştirme._

## Okuma (22.12.2026 verisiyle)

**1. Kripto bu turda da "yeterli bilgi yok", ama bu kez neden veri azlığı değil.** Gate.io
ile uzatılan geçmiş sayesinde havuz Haziran 2023'te 40 döneme ulaştı ve model geliştirme
coinlerinin yaklaşık yarısında cevap verebildi. Cevaplar ters yönde çıktı: ucuz haftalar
içinde modelin daha yüksek ihtimal verdikleri daha seyrek dip çıktı (A: 0,44, aralık
0,38–0,51; B: 0,41, aralık 0,35–0,48). Kural geliştirmede bile geçilmediği için sınava
sistem girmedi; 12 sınav coini hâlâ kullanılmamış durumda.

**2. Neden ters?** Cevap verilen dönem (Haziran 2023 – 2025 sonu) çoğu altcoinin BTC'ye
göre sürekli değer kaybettiği yıllar. Diğer piyasalarda "çok düşmüş ve ortalamasının çok
altında" olmak dibin yakın olduğuna işaretti; bu dönemin kriptosunda ise daha da düşmenin
işaretiydi. Bu bir açıklama denemesi, sınanmadı; dönem kısa (yaklaşık 2,5 yıl) olduğu için
tek bir piyasa döneminin etkisi büyük.

**3. Basit bir sayım dikkat çekici, ama sistem değil ve sınanmadı.** BTC, ETH ve LTC'nin
uzun geçmişinde fiyat son 1 yılın en ucuz %20'sindeyken haftaların %59–65'i sonradan dip
çıktı; rastgele bir haftada bu oran yaklaşık %13–16. Ancak bu yalnızca 13–21 ayrı döneme
dayanıyor, üç büyük coinden geliyor ve "bu ucuz haftalardan hangisi dip olur" sorusuna
cevap vermiyor (o soruda yalnızca sıraya bakmak da 0,36 ile ters). Yani kriptoda "son bir
yılın en ucuzunda" bilgisi bir şey söylüyor gibi, ama bunun ötesinde ayırt eden bir şey
bulunamadı.

**4. Uygulama için:** kripto varlıklarda gösterge "yeterli bilgi yok" diyecek. Havuz büyüdükçe
(her yıl yaklaşık 6 yeni dönem) bu tur aynı kurallarla yeniden yapılabilir.
