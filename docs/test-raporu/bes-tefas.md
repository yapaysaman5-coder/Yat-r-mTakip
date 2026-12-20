# BES ve TEFAS Fonları: Test Raporu

**Tarih:** 20 Aralık 2026 · **Sürüm:** 0.12.0

Kullanıcının isteği: BES fonlarını profesyonelce takip etmek. Önerilen B seçeneği seçildi: BES
modülü ve TEFAS yatırım fonları birlikte. Formüller ve kurallar
[02-HESAPLAMA-MOTORU.md §17](../02-HESAPLAMA-MOTORU.md#17-bes-ve-tefas-fonları-20-aralık-2026)
bölümünde, ekranlar [01-PROJE-DOKUMANI.md §6.14](../01-PROJE-DOKUMANI.md) bölümünde.

## 1. Sonuç

| Kontrol | Sonuç |
|---|---|
| Birim ve senaryo testleri | **448 geçti**, 6 atlandı (yalnızca canlı modda çalışanlar) |
| Kapsam eşikleri (`src/data`, `src/domain`) | Tutuyor (satır %97,1) |
| Tip denetimi, lint, biçim | Temiz |
| Canlı TEFAS | ✅ 1.078 yatırım fonu, 311 emeklilik fonu; EAE fonunun güncel fiyatı ve 275 günlük geçmişi |
| Web önizleme | Uçtan uca: sözleşme oluşturma, fon arama, bakiyeyle başlama, katkı payı, fon sayfası, fon değişimi |

## 2. Testler

### TEFAS kaynağı (`src/data/market/__tests__/tefas.test.ts`, 10 test)

Kaydedilmiş gerçek TEFAS yanıtlarıyla (`fixtures/tefas-*.json`):

| Test | Beklenen |
|---|---|
| Fon listesi | Kod, kategori, 1–7 risk, getiriler oran olarak (16,2 → 0,162), tür (YAT/EMK) |
| Hatalı yanıt | “Sistem Hatası!!” ve HTML → açık hata |
| Ad biçimi | “AGESA HAYAT … OKS …” → “Agesa Hayat … OKS …” (kısaltmalar korunur) |
| Fiyatlar | Günde bir fiyat, eskiden yeniye; kategori sırası (24 fon içinde 16.) |
| Bilinmeyen kod | `not_found` |
| Dönem seçimi | İstenen güne yeten en kısa dönem: 10 gün → 1 ay, 81 gün → 3 ay, 203 gün → 12 ay, 354 gün → 12 ay, 384 gün → 36 ay, 5 yıldan eski → 60 ay |
| Kaynak arayüzü | Anlık fiyat (gün sonu) ve geçmiş; istek gövdesi `{"fonKodu":"AE2","dil":"TR","periyod":1}` |
| Enstrüman | `FUND:AE2` → TL, kaynak TEFAS |
| Katalog | İki liste bir kez indirilir; aynı gün yeniden istenmez; ertesi gün çevrimdışıyken saklanan kopya; hiç kopya yoksa hata |
| Arama | Kod tam eşleşme önce, kod başı, ad sözcükleri (“agesa altın”), büyük harf (“ALTIN”), sonuçsuz arama |

### BES (`src/data/__tests__/bes.test.ts`, 9 test)

Elle hesaplanan senaryo: AAA fonu (₺0,50 → 0,52 → 0,55) ve BBB fonu (₺2,00 → 2,10 → 2,05),
dağılım %60/%40. Bakiyeyle başlama: 100.000 pay AAA ve 10.000 pay BBB, ödenen ₺60.000, devlet
katkısı ₺12.000.

| Test | Beklenen | Sonuç |
|---|---|---|
| Süreler | Başlangıç 01.06.2018, doğum 10.03.1985: 10. yıl 01.06.2028, 56 yaş 10.03.2041, emeklilik 10.03.2041; bugün %35 hak ediş, %15 stopaj; sonraki adım 01.06.2028 (%60) | ✅ |
| Hak ediş basamakları | 31.05.2021 %0 · 01.06.2021 %15 · 01.06.2024 %35 · 01.06.2028 %60 (stopaj %10) · 10.03.2041 %100 (stopaj %5) | ✅ |
| 56 yaşını geçmiş biri | 10. yılın dolduğu gün doğrudan %100 ve emeklilik | ✅ |
| 29 Şubat | Bir yıl sonra 28 Şubat; dört yıl sonra 29 Şubat | ✅ |
| Bakiyeyle başlama | Fonlar o günün değeriyle (₺70.000) kaydedilir; ömür boyu ödenen ₺60.000; devlet katkısı portföy değerine girmez | ✅ |
| Katkı payı ₺5.000 | AAA 5.769,230769 pay × 0,52; BBB 952,380952 pay × 2,10 | ✅ |
| BES özeti | Birikim, ödenen ₺65.000, getiri, devlet katkısı ₺13.000, hedef dağılım | ✅ |
| Çıkış senaryoları | Bugün: stopaj %15, hak edilen DK %35 = ₺4.550; 10. yıl: %10 ve %60; emeklilik: %5 ve %100, geri ödenecek DK 0 | ✅ |
| DK getirisi vergisi | Yatan DK ₺10.000: (12.000 − 10.000) × %35 × %15 | ✅ |
| Fon değişimi | 10.000 pay AAA (₺5.500) → BBB 2.682,926829 pay; bu yıl 1 değişiklik | ✅ |
| Fiyatsız fon | Hiçbir şey oluşturulmaz, eksik fon kodu bildirilir; sıradan portföye katkı reddedilir | ✅ |
| Yedek | Sözleşme, devlet katkısı bakiyeleri ve açılış bilgisi geri gelir; bozuk sözleşme reddedilir | ✅ |

### Güncellenen testler

- Yatırım planı: yeni “Fon” sınıfıyla beş satır (hedef 0).
- Test HTTP yardımcısı: POST istekleri “adres + gövde” olarak eşleşir ve kaydedilir.

## 3. Önizlemede Bulunan ve Düzeltilen Sorunlar

| Sorun | Neden | Düzeltme |
|---|---|---|
| Bakiyeyle başlayınca ana ekranda “bugün +₺2,5 Mn”, “Son 1 ay +%659” | Fonlar ödenen katkı maliyetiyle bugün alınmış sayılıyordu: yıllarca biriken getiri bugünün kazancı oldu | Fonlar o günün değeriyle kaydedilir; ödenen katkı sözleşmede tutulur; ömür boyu getiri BES ekranında hesaplanır |
| Devlet katkısı bugünün kazancı gibi görünüyordu | Maliyeti sıfır bir varlık olarak tutuluyordu | Ayrı kese: portföy değerine ve getirisine katılmaz, hak edişiyle gösterilir |
| Örnek portföy açıkken BES kurulumunda fon eklenemiyordu | Varlık seçici örnek portföyde yalnızca örnek varlıkları gösteriyordu | Fon seçiminde bu kısıt yok |
| “Eline geçen” satırında üç tutar birbirine yapışıktı | Dar ekranda üç sütun | Senaryolar alt alta kartlar |
| Eylem düğmeleri sığmıyordu | Üç düğme yan yana | Simgeli karolar |

## 4. Önizleme

![Kurulum](../onizleme/bes/1-kurulum.jpg)
![BES ekranı](../onizleme/bes/2-bes-ekrani.jpg)
![Katkı payı, ana ekran, fon kartı, fon değişimi](../onizleme/bes/3-katki-ve-fonlar.jpg)

Web önizlemesinde fonlar ve fiyatlar kurgusaldır (tarayıcılar TEFAS'ı engeller); telefonda gerçek
TEFAS verisi kullanılır.

## 5. Bilinen Sınırlar

- **Devlet katkısı fon fiyatları TEFAS'ta yok:** bakiye şirketin uygulamasından veya e-Devlet'ten girilir.
- **Fon büyüklüğü, yatırımcı sayısı, varlık dağılımı ve gider oranı:** TEFAS'ın 2026'daki yeni API'si bunları yayımlamıyor.
- **Katkı payının yatırıldığı gün:** Şirketler katkıyı ödemeden sonraki ilk iş günü fiyatıyla
  yatırır. Uygulama seçilen günün fiyatını kullanır; ekstredeki pay adedi farklıysa işlem düzenlenebilir.
- **Çıkış hesabı tahmindir:** şirketin çıkış kesintileri ve kesin hesabı esastır.
- **TEFAS API'si resmî olarak belgelenmemiştir;** değişirse fon fiyatı elle girilebilir.

## 6. Telefonda Kontrol Listesi

- [ ] Fon sekmesinde gerçek fon arama (ör. bir BES fon kodu), fon sayfasında kategori sırası
- [ ] BES portföyü oluşturma; şirketin uygulamasındaki pay adetleriyle birikimin tutması
- [ ] Katkı payı ekleme; ertesi gün fiyatın güncellenmesi
- [ ] Devlet katkısı güncelleme, fon değiştirme, çıkış senaryoları
- [ ] Yedek al → geri yükle: BES sözleşmesi ve devlet katkısı bakiyeleri geri geliyor
