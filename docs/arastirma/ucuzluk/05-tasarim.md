# Ucuzluk araştırması — 5. adım: uygulamadaki gösterge (tasarım kararları)

_Bu dosya kodlamadan önce yazıldı; uygulama bu kararlara göre yapılır._

## Hangi varlıkta ne gösterilir

| Uygulamadaki varlık | Sistem (4b'de sınanan) | Not |
|---|---|---|
| BIST hisseleri, BIST 100 / BIST 30 | A: ham dört ölçü, dolar bazında | Havuz: 23 BIST geliştirme serisi |
| ABD hisseleri, S&P 500 / Nasdaq 100 / Russell 2000 | C: ölçekli dört ölçü + 4 yıllık ortalama | Havuz: ABD piyasası + 6 sektör. "Sektör portföylerinde sınandı, tek hissede sınanmadı" notu |
| Kripto | — | yeterli bilgi yok (4c: model ters çalıştı) |
| Gram altın, gram gümüş | — | yeterli bilgi yok (değerli metallerde kanıt yok; emtia sistemi aylık sanayi metali ve petrolle sınandı) |
| Fon, BES, döviz, TÜFE, diğer | — | yeterli bilgi yok (sınanmadı) |

Pencere **2+2 yıl**: bir hafta, önceki 2 ve sonraki 2 yılın kapanışlarının en fazla %20'si ondan
düşükse "dip" sayılır. Cevabı 2 yıl sonra belli olur.

## Yüzde yerine kademe

4b'de yüzdeler ABD'de fazla temkinli, BIST'in üst aralığında abartılı çıktı; sıralama ise iyiydi.
Bu yüzden ekranda yüzde değil **kademe** gösterilir. Kademe sınırları (modelin iç değeri p
üzerinden, sonuçlara bakmadan sabitlendi):

| Kademe | p |
|---|---|
| Düşük | < %10 |
| Orta | %10 – %30 |
| Yüksek | %30 – %50 |
| Çok yüksek | ≥ %50 |

Her kademenin yanında, o piyasanın 4b sınav varlıklarında o kademedeki haftaların **gerçekte
kaçta kaçının dip çıktığı** ve kaç ayrı dönemden geldiği yazılır (örneklem dışı sayım).

## Uygulamaya giden havuz

- Yalnızca geliştirme varlıkları (4b'de sınanan haliyle). Telefona gömülmesi için günlük değil,
  **haftalık** satırlar (her haftanın son işlem günü) ve sayılar yuvarlanmış olarak.
- Bu inceltmenin sonucu değiştirmediği Python'da ayrıca doğrulanır: 4b sınavı inceltilmiş
  havuzla yeniden çalıştırılır; AUC, Brier ve kademe uyuşması raporlanır. Belirgin fark olursa
  inceltme yapılmaz.
- Uygulamadaki hesap (TypeScript) Python'la aynı sonucu vermeli: Python'dan dışa aktarılan test
  verisiyle birebir karşılaştıran testler.

## Ekran

- Ayrı bir gösterge paneli: **Ucuzluk** (Analiz göstergeleri arasında). Haftalık kademe sütunları
  (tek renk, yükseklik kademe), bilgi olmayan haftalarda boş; lejantta o anki kademe adı.
- ⚙ yerine **Neden?** sayfası: o haftanın kademesi ve anlamı; geçmişte bu kademede dip çıkma
  oranı; 20 benzer geçmiş durum (varlık, tarih, dört ölçü, sonrası); nasıl sınandığı (4b tablosu);
  uyarılar (yatırım tavsiyesi değildir, al-sat sinyali değildir; ABD notu; 2 yıl sonra belli olur).
- Desteklenmeyen varlıkta panel "yeterli bilgi yok" yazar ve nedenini söyler.
