# Yol Haritası

> Geliştirme bu sırayla, faz faz ilerler. Her fazın sonunda:
>
> 1. Kod commit'lenir ve bu depoya gönderilir.
> 2. Ekran görüntüleri ve özet paylaşılır.
> 3. Onayınız ve geri bildiriminiz alınır, sonra bir sonraki faza geçilir.
>
> Ana doküman: [01-PROJE-DOKUMANI.md](01-PROJE-DOKUMANI.md)

## Genel Bakış

| Faz | Konu | Sonunda göreceğiniz |
|---|---|---|
| 0 | Doküman ve onay | Bu dokümanlar ✅ |
| 1 | Proje iskeleti ve tasarım sistemi ✅ | 4 temalı, alt barlı, gezilebilir uygulama kabuğu |
| 2 | Hesaplama motoru ✅ | Tüm formüllerin test raporu |
| 3 | Veritabanı ve kalıcılık ✅ | İşlemler kaydediliyor, uygulama kapanınca kaybolmuyor. Örnek portföy |
| 4 | Piyasa verisi ✅ | Telefonda gerçek ve canlı fiyatlar |
| 5 | Portföy (ana ekran) | Canlı bakiye, grafik, canlı bütçe, kaydırmalı liste |
| 6 | İşlem ekranları ve varlık detayı ✅ | Al/Sat, para yatır/çek, varlık detay |
| 7 | Geçmiş | 4 alt sekmeli geçmiş ekranı |
| 8 | Fon (Hesabım) | Varlık/Maliyet tuşlu fon ekranı |
| 9 | Analiz | Ya Olsaydı?, performans, risk, dağılım |
| 10 | Ayarlar, güvenlik ve cila | Tüm ayarlar, Face ID, yedekleme, ilk açılış akışı |
| 11 | Yayına hazırlık | Telefona kurulabilir sürüm (APK / TestFlight) |
| 12+ | Sonraki sürümler | Alarmlar, widget, temettü takvimi, ek varlık türleri... |

---

## Faz 0: Doküman ve Onay ✅

- [x] Dünyadaki en iyi uygulamaların incelenmesi
- [x] Ürün dokümanı, ekranlar, temalar
- [x] Hesaplama motoru tanımı ve örnek hesaplar
- [x] Teknik mimari ve veri kaynakları
- [x] **Onay** (8 Kasım 2026, [01-PROJE-DOKUMANI §13](01-PROJE-DOKUMANI.md#13-onaylanan-kararlar))

## Faz 1: Proje İskeleti ve Tasarım Sistemi ✅

- [x] Expo SDK 58 + TypeScript (strict) + expo-router kurulumu
- [x] ESLint, Prettier, Jest ve GitHub Actions (tip kontrolü + lint + test + biçim)
- [x] Tasarım jetonları ve 4 tema (Okyanus, Gece, Gün, Kraliyet) + sistem modu + renk körü modu
- [x] Temel bileşenler:
  - Metin, Para metni, Değişim rozeti, Kart, Degrade kart
  - Buton, Simge butonu, Çip, Bölmeli seçici
  - Liste satırı, Varlık rozeti, Canlı nokta, Dağılım çubuğu
  - İskelet yükleyici, Alt sayfa, Bildirim ve Geri al çubuğu, Boş durum
  - Statik grafikler: alan, çoklu çizgi, mini trend, halka
- [x] Alt bar: Portföy · Analiz · ＋ · Fon · Geçmiş. ＋ tuşu hızlı işlem sayfasını açar
- [x] Ekran kabukları (örnek verili tasarım önizlemesi):
  - Portföy, Analiz (Ya Olsaydı?), Fon (Varlık / Maliyet), Geçmiş
  - Ayarlar, Tema seçimi, Tasarım vitrini
- [x] Türkçe biçimlendiriciler (para, yüzde, kısaltma, adet, tarih, giriş ayrıştırma) ve testleri
- [x] **Ek:** Gizlilik modu (Faz 5'ten öne alındı), titreşim ayarı, ayarların kalıcı saklanması
- [x] **Ek:** Tüm temalar için otomatik WCAG AA kontrast testi (150 test)

**Bitiş kriteri:** Uygulama açılıyor, sekmeler arasında geziliyor, 4 tema arasında anında
geçiş yapılıyor. Ekran görüntüleri paylaşıldı ✅
([önizleme görselleri](onizleme/faz1/)).

> **Not:** Ekranlardaki tutarlar **örnek veridir** ve ekranda "Tasarım önizlemesi" etiketiyle
> belirtilir. Gerçek hesaplar Faz 2–4'te bağlanır. Grafikler bu fazda statiktir. Parmakla
> gezinilen GPU grafiği (FinChart) Faz 5'te gelir.

## Faz 1.1: Geri Bildirim Revizyonu ✅ (9 Kasım 2026)

- [x] Yazı tipi Nunito → **Inter** (daha sade, profesyonel), eşit genişlikli rakamlar
- [x] Hesabım ekranından pay değeri ve pay sayısı kaldırıldı. Yerine Maliyet, Kâr/Zarar ve Bugün
- [x] Analiz: **Performans Karnesi** (Bugün, TWR, XIRR, Alpha) ve dokununca açılan açıklamalar
- [x] Analiz: profesyonel karşılaştırma grafiği:
  - Dokun-kaydır imleç
  - Eksenler ve ızgara
  - ₺/% modu, dönem seçimi, seri seçimi
- [x] Analiz > Performans: Beta, volatilite, Sharpe, Sortino, maks. düşüş, en iyi/kötü ay, dönemsel tablo, aylık harita
- [x] Hesap fonksiyonları ve testleri: XIRR, risk ölçüleri, Alpha, Ya Olsaydı simülasyonu (Faz 2'den öne alındı)
- [x] **GitHub'da APK derleme** ve indirme sayfası (Faz 11'den öne alındı), uygulama simgesi

## Faz 2: Hesaplama Motoru ✅ (9 Kasım 2026)

- [x] Ondalık yardımcıları, işlem tipleri ve alan doğrulamaları
- [x] Pozisyon: ağırlıklı ortalama ve FIFO, gerçekleşen ve gerçekleşmemiş K/Z, elde tutma süresi
- [x] Nakit ve Canlı Bütçe. Otomatik bağlı kayıtlar (kuruşa yuvarlanmış para yatırma, satış tutarını çekme)
- [x] Fazla satış ve eksi nakit uyarıları (geçmişe dönük düzenlemeler dahil)
- [x] Kur etkisi ayrıştırması, bugünkü değişim
- [x] Bölünme / bedelsiz, temettü (stopajlı), hesap ücreti, kaydedilmemiş bedelsiz tespiti
- [x] Günlük değer serisi (tatil taşıma, bölünme düzeltmesi), USD raporlama, LTTB seyreltme
- [x] TWR (iç birim değer yöntemi), dönemsel getiri tablosu, reel getiri (TÜFE ara değeri)
- [x] XIRR, risk metrikleri, Alpha, risk seviyesi
- [x] Ya Olsaydı simülasyonu (ondalık hassasiyetli)
- [x] Test senaryoları T1–T14 ve değişmez kurallar 1–5
- [x] **Ek:** Önizleme ekranlarının tüm rakamları artık motordan geliyor (örnek işlem geçmişi → defter → değerleme → seri → metrikler)

**Bitiş kriteri:** Tüm testler başarılı ✅ (267 test). `src/domain` satır kapsamı
%99,8 ✅. Test raporu paylaşıldı ✅ ([faz2-hesaplama-motoru.md](test-raporu/faz2-hesaplama-motoru.md)).

> **Not:** T12'deki hız hedefi (10.000 işlem < 200 ms) tam karşılanmadı: ~270 ms. Gerçekçi
> boyutta (~1.150 işlem) 25–35 ms. Faz 3'teki günlük değer önbelleği ile tüm geçmişin baştan
> hesaplanması nadir bir işlem oldu. Telefonda ölçüm için uygulamaya hız testi eklendi
> (Ayarlar › Veri ve Yedekleme).

## Faz 3: Veritabanı ve Kalıcılık ✅ (9 Kasım 2026)

- [x] SQLite şeması ve migration altyapısı (`PRAGMA user_version`, yarıda kalan migration geri alınır, yeni sürüm veritabanı korunur)
- [x] Repository'ler: portföy, varlık, kayıt, günlük fiyat, değer önbelleği
- [x] Kayıt ekleme, düzenleme ve silme kontrolleri:
  - Alan kuralları
  - Fazla satış, geçmişe dönük dahil (T7, T8)
  - Nakdin eksiye düşmesi
  - Otomatik kayıtlar saklanmaz, türetilir
- [x] Günlük değer önbelleği: değişen ilk günden itibaren artımlı hesap (baştan hesapla birebir aynı)
- [x] Örnek portföy veritabanında, kendi kurgusal fiyatlarıyla. Her zaman oluşturulduğu gün biter
- [x] Yedeği dışa ve içe aktarma (JSON): paylaş menüsü, dosya seçici, tam denetim, ya hep ya hiç geri yükleme
- [x] Ekranlar veritabanından çalışıyor. Boş portföy ekranları, portföy seçici
- [x] **Ek (Faz 6'dan öne alındı):** Para Yatır / Para Çek formu
- [x] **Ek (Faz 7'den öne alındı):** Kayıt detayı, düzenleme (para kayıtları), silme ve geri alma
- [x] **Ek (Faz 10'dan öne alındı):** Ayarlar › Veri ve Yedekleme:
  - Sayılar, yedekleme
  - Örnek portföyü bugüne taşıma ve kaldırma
  - Tüm verileri silme
  - Telefonda hız testi

**Bitiş kriteri:** Eklenen işlemler uygulama yeniden açılınca duruyor ✅. Yedekten geri yükleme
birebir aynı sonucu veriyor ✅ ([faz3-veritabani.md](test-raporu/faz3-veritabani.md)).

> **Not:** Alış ve satış formları Faz 6'da gelecek. Şimdilik kendi portföyüne para girişi ve
> çıkışı eklenebiliyor; tüm kayıt türleri örnek portföyde görülebiliyor. Gerçek fiyatlar ve
> "Ya Olsaydı?" ölçütleri Faz 4'te (piyasa verisi) gelecek.

## Faz 4: Piyasa Verisi ✅ (9 Kasım 2026)

- [x] Sağlayıcı arayüzü, sahte (mock) sağlayıcı (web önizlemesi ve testler)
- [x] Adaptörler, hepsi gerçek isteklerle denendi:
  - Yahoo: BIST, ABD, endeks, döviz, vadeli altın/gümüş
  - Binance: kripto, USDT/TRY, PAXG altın
  - CoinGecko (kripto yedeği)
  - İş Yatırım: BIST kapanış, BIST 100, USD/TRY yedeği
  - TCMB: resmi kur, son yedek
- [x] Yedeğe geçiş, hatalı kaynağı dinlendirme, türetilmiş fiyatlar (gram altın, Euro/TL, TL'ye çevrilmiş endeksler)
- [x] Sembol katalogları ve çevrimdışı arama: 629 BIST şirketi, 248 kripto, popüler ABD hisse/fonları
- [x] Canlı güncelleme zamanlayıcısı, seans takvimi (BIST, NYSE, yaz saati, 2026–2027 tatilleri), piyasa durumu
- [x] Önbellek (şema 2: canlı fiyat, indirme durumu), çevrimdışı mod, arka planda durma
- [x] Bölünme olaylarının alınması (Yahoo; İş Yatırım'dan öneri)
- [x] Eksik geçmişin indirilmesi; kendi portföyün için gerçek ölçütlerle "Ya Olsaydı?"
- [x] **Ek:** Piyasalar ekranı (izleme listesi, arama, ayrıntı), ana ekranda piyasa şeridi, Ayarlar › Veri kaynakları
- [x] **Düzeltme:** TWR'de para girişi günün başında, çıkışı günün sonunda sayılıyor (Hesaplama Motoru §8)

**Bitiş kriteri:** BIST, ABD ve kripto fiyatları geliyor ✅ (gerçek kaynaklarla denendi; telefonda
APK ile doğrulanacak). İnternet kesilince son fiyatlarla çalışmaya devam ediyor ✅
([faz4-piyasa-verisi.md](test-raporu/faz4-piyasa-verisi.md)).

> **Not:** Kripto için canlı akış (WebSocket) Faz 5'te eklendi. TÜFE ve mevduat ölçütleri Faz 9'da gömülü tabloyla gelecek.

## Faz 5: Portföy (Ana Ekran) ✅ (9 Kasım 2026)

- [x] Canlı bakiye: kayan sayaç, durum noktası (canlı / örnek / çevrimdışı), kaydırınca yapışkan küçük başlık
- [x] **FinChart:**
  - Aralıklar: 1G · 1H · 1A · 3A · 6A · 1Y · YB · Tümü · Özel (takvim ve hazır kısayollar)
  - Tek parmakla okuma: kılavuz çizgi, o günün değeri, aralık başına göre değişim
  - İki parmakla ölçüm: aradaki alan renklenir, iki gün arası değişim (para giriş/çıkışı ayıklanmış)
  - Net yatırılan çizgisi (kesikli basamak), aralık değişince şekil dönüşümü (UI iş parçacığında)
- [x] Canlı Bütçe kartı, "Ayrıntılar" ile açılır: gerçekleşmemiş + gerçekleşen + temettü − hesap ücretleri = Net K/Z; komisyon bilgi olarak
- [x] Dağılım çubuğu
- [x] Varlık listesi:
  - Pazar filtresi; sıralama: Değer · Bugün % · Toplam % · Ad (seçim saklanır)
  - Rozete dokununca: günlük % → günlük ₺ → toplam %
  - Mini grafik, fiyat değişince satır yeşil/kırmızı parlar
- [x] Satır hareketleri:
  - Sağa çek: Düzenle + Al. Sola çek: Sat + Sil
  - Uzun bas menüsü: Ayrıntı, Al, Sat, Kayıtları düzenle, İzleme listesine ekle, Tüm kayıtlarını sil
  - Sil, varlığın tüm kayıtlarını tek değişiklik olarak siler; 5 saniye "GERİ AL"
- [x] Portföy seçici, gizlilik modu, aşağı çekip yenileme
- [x] **Faz 4'ten:** Kripto için canlı akış (Binance WebSocket); kesilirse sorguyla devam
- [x] **Ek:** Katalogda olmayan coinler: Binance ve CoinGecko'da arama, aynı sembollü coinler arasından seçim, fiyatı bulunamayan varlık için uyarı ve sonradan eşleştirme

**Bitiş kriteri:** Ana ekran örnek ve gerçek veriyle çalışıyor ✅ (tarayıcı önizlemesinde ve
gerçek kaynaklarla denendi). Ekran görüntüleri 4 temada ✅
([faz5-ana-ekran.md](test-raporu/faz5-ana-ekran.md)). 60 fps akıcılık telefonda APK ile
doğrulanacak.

> **Sonraya kalanlar:**
> - Grafikte para giriş/çıkış işaretleri, en yüksek/en düşük etiketleri, Değer/Getiri/K/Z anahtarı,
>   telefonu yan çevirince tam ekran: Faz 9 (Analiz) ile birlikte.
> - 1G gün içi eğrisi: gün içi değerler saklanmadığı için gerçek portföyde gün başından şimdiye
>   tek çizgi. Gün içi kayıt Faz 10'da.

## Faz 6: İşlem Ekranları ve Varlık Detayı ✅ (9 Kasım 2026, Faz 5'ten önce yapıldı)

- [x] Varlık seçimi: BIST / ABD / Kripto sekmeleri, son kullanılanlar ve izleme listesi, internetsiz arama; örnek portföyde yalnız örnek varlıklar
- [x] Al / Sat formu:
  - Tarih (ve isteğe bağlı saat), adet ya da TL tutarıyla giriş
  - Seçilen günün kapanış fiyatı ve kuru önerisi (yoksa bir kez indirilir), elle yazılan değer korunur
  - Otomatik komisyon (BIST ‰2, ABD $1, kripto %0,1), değiştirilebilir
  - Canlı özet tüm geçmiş yeniden oynatılarak: toplam, yeni ortalama maliyet, yeni adet, otomatik para girişi
  - Ödeme: portföy nakdi veya dışarıdan yeni para
  - Satış: eldeki adet, "Tümünü sat", tahmini gerçekleşen K/Z, "Hesaptan çek"
- [x] Temettü (toplam veya hisse başına, stopaj önerisi, kur) ve bölünme/bedelsiz formları; kayıtlar düzenlenebilir
- [x] Varlık detay:
  - Fiyat grafiği: alış ▲, satış ▼ (işlem fiyatında), kesikli ortalama maliyet çizgisi
  - Pozisyon kartı, ABD varlıklarında fiyat etkisi ve kur etkisi
  - Alışlar / Satışlar / Tümü, sabit AL ve SAT butonları, izleme listesi yıldızı
  - Kaynağın bildirdiği ama kaydedilmemiş bölünme için uyarı ve tek dokunuşla kayıt

**Bitiş kriteri:** Kendi alım-satımlarını girip gerçek fiyatlarla takip edebiliyorsun ✅
([faz6-islem-ekranlari.md](test-raporu/faz6-islem-ekranlari.md)).

> **Not:** Mum grafik ve grafikteki işarete dokununca detay açılması Faz 5'teki FinChart ile gelecek.

## Faz 7: Geçmiş ✅ (9 Kasım 2026)

- [x] İşlemler:
  - Aylara göre gruplama, her ayın nakde etkisi
  - Tür çipleri (Alış, Satış, Para, Temettü, Diğer), arama (sembol, işlem türü, not)
  - Filtre: piyasa ve tarih (bu ay, son 3 ay, bu yıl, geçen yıl, özel aralık)
  - Sağa çek: Düzenle. Sola çek: Sil (geri al ile)
- [x] Gerçekleşen K/Z: maliyet, satış tutarı, K/Z, %, elde tutma süresi; yıllık toplam, kazanan/kaybeden oranı, ortalama elde tutma
- [x] Nakit Hareketleri: yatırılan (otomatik payı), çekilen, net temettü ve stopaj, komisyon, hesap ücreti; net yatırılan grafiği, yıllara göre tablo
- [x] Aylık Ekstre: ay başı, giren, çıkan, piyasa K/Z, ay sonu, zaman ağırlıklı aylık getiri; yıl getirisi; ay detayı ve ayın kayıtları

**Bitiş kriteri:** Geçmişin dört görünümü tutarlı ✅. Ekstrenin toplamları Canlı Bütçe ve Net
K/Z ile birebir aynı ([faz7-gecmis.md](test-raporu/faz7-gecmis.md)).

> **Sonraya kalanlar:** Ekstreyi PDF paylaşma (P2), hesap ücreti düzenleme formu (Faz 10).

## Faz 8: Fon (Hesabım) ✅ (9 Kasım 2026)

- [x] Toplam varlık, maliyet, açık K/Z, bugün ve risk seviyesi kartı (gerçek veriyle)
- [x] **Varlık** ve **Maliyet** tuşları; halka dilimleri yeni oranlara animasyonla akar, ortadaki toplam kayarak değişir
- [x] Dilime (veya piyasa adına) dokununca o piyasa vurgulanır, liste süzülür
- [x] Varlık listesi: fiyat, maliyet, pay, K/Z %. Maliyet listesi: ortalama maliyet, başa baş fiyatı (bugünkü kurla), maliyet payı, maliyet-değer karşılaştırma çubukları
- [x] Satıra dokununca varlık detayı
- [x] Dönemsel getiri tablosu (TWR), en büyük 5 pozisyonun payı

**Bitiş kriteri:** Hesap özeti gerçek veriyle ✅ ([faz8-hesabim.md](test-raporu/faz8-hesabim.md)).

## Faz 9: Analiz ✅ (9 Kasım 2026)

- [x] Ölçüt verileri:
  - BIST 100, BIST 30, gram altın, gram gümüş
  - S&P 500, Nasdaq 100, Russell 2000, Bitcoin
  - Dolar/TL, Euro/TL
  - **TÜFE:** TCMB'nin yayımladığı TÜİK aylık değişimleri (2005'ten beri)
  - **Mevduat:** Kişinin girdiği yıllık net faizle
- [x] Ya Olsaydı:
  - Çoklu grafik, lig tablosu, ölçüt detay kartı
  - Otomatik içgörü cümleleri
  - TL/USD seçimi, dönem seçimi, karşılaştırma bazı (para giriş/çıkışı veya alım/satımlar)
- [x] Performans: TWR, XIRR, dönemsel tablo, aylık ısı haritası (aya dokununca döküm), en çok kazandıran ve kaybettirenler, Net K/Z'nin kaynakları
- [x] Risk: düşüş grafiği, volatilite, Sharpe, Sortino, Beta, yoğunlaşma uyarısı
- [x] Dağılım: piyasa, para birimi, sektör, ısı haritası (bugünkü veya toplam değişim)

**Bitiş kriteri:** 12 ölçüt gerçek veriyle, analizler tutarlı ✅ ([faz9-analiz.md](test-raporu/faz9-analiz.md)).

> **Sonraya kalanlar:** Temettü dahil endeks serileri (kaynak yok); vadeli/değişken mevduat faizi.

## Faz 10: Ayarlar, Güvenlik ve Cila ✅ (10 Kasım 2026)

- [x] Ayar grupları: Hesaplama (ortalama/FIFO, komisyonlar, risksiz faiz, mevduat faizi), Güvenlik ve gizlilik, Portföyler, Hakkında
- [x] Parmak izi / yüz kilidi (yedek: telefon şifresi), otomatik kilit, tutarları gizli açma, ekran koruması (ekran görüntüsü engeli ve uygulama değiştiricide boş kart)
- [x] CSV dışa aktarma; hesap ücreti kaydı ekleme ve düzenleme
- [x] İlk açılış akışı (hoş geldin, tema, ilk portföy; ilk kayıt ya da örnek portföy)
- [x] Erişilebilirlik: tüm düğmelerde ekran okuyucu etiketleri; büyük sistem yazı boyutu desteklenir (rakam ve başlıklarda sınırlı)
- [ ] Yatay tam ekran grafik ve mum grafik → sonraki sürüm (açılış/en yüksek/en düşük fiyatların saklanması gerekiyor)

**Bitiş kriteri:** Ayarlar ve güvenlik çalışıyor ✅ ([faz10-ayarlar-guvenlik.md](test-raporu/faz10-ayarlar-guvenlik.md)).
Kilit ve ekran koruması telefonda APK ile doğrulanacak.

## Bilim Paketi ✅ (11 Kasım 2026)

Dünyada bilimsel olarak test edilmiş yatırım bilgisi, kişinin kendi portföyünde ölçülerek
gösterildi (A–G seçeneklerinin tamamı):

- [x] **A · Bilim Rehberi:** 24 bulgu, kaynakça (DOI), kanıt düzeyi, “Portföyünde ölç” bağlantıları
- [x] **B · Davranış Aynası:** yatkınlık etkisi, aldıkların/sattıkların, sattıktan sonra, zamanlama farkı, işlem sıklığı ve maliyet
- [x] **C · Beceri mi şans mı?:** PSR, MinTRL, alpha t istatistiği
- [x] **D · Portföy sağlığı:** riske katkı, çeşitlendirme oranı, etkin pozisyon, korelasyon matrisi
- [x] **E · Yatırım planı:** hedef dağılım, bant, uyum, yeni parayla dengeleme, tek pozisyon sınırı, gözden geçirme takvimi
- [x] **F · Hedef planlama:** Monte Carlo (reel TL), olasılık, yelpaze grafiği, %80 için gereken aylık tutar
- [x] **G · Faktör analizi:** Fama–French 5 faktör + momentum (ABD hisseleri)

**Bitiş kriteri:** Tüm ölçümler testli, kaynaklar doğrulandı ✅ ([bilim-paketi.md](test-raporu/bilim-paketi.md)).

## BES ve TEFAS Fonları ✅ (20 Aralık 2026)

- [x] TEFAS veri kaynağı: 1.078 yatırım fonu, 311 emeklilik fonu; günlük fiyat (5 yıl), kategori, risk, getiriler, kategori sırası
- [x] Fon varlık türü: varlık seçicide Fon sekmesi, fon kartı, dağılımda ve planda “Fon”
- [x] BES portföyü: sözleşme, bakiyeyle başlama, katkı payı, devlet katkısı, fon değişimi (12/yıl)
- [x] Hak ediş zaman çizelgesi ve “Çıkarsam ne alırım?” (stopaj ve devlet katkısı)

**Bitiş kriteri:** Testli, canlı TEFAS doğrulamalı ✅ ([bes-tefas.md](test-raporu/bes-tefas.md)).

## Profesyonel Grafik (20 Aralık 2026 →)

Araştırma: [01-ana-ekran-grafigi.md](arastirma/01-ana-ekran-grafigi.md). Tamamen kendi motorumuz (`src/chart`, Skia).

- [x] Grafik motoru: model, ölçek (doğrusal/log/yüzde), görünüm penceresi, zaman ekseni, göstergeler, işaretler, Skia çizimi, dokunma hareketleri
- [x] Aşama 1 · Ana kart: Değer / K/Z / Getiri % anahtarı (son seçim hatırlanır), net yatırılana göre renklenen bant, en yüksek/en düşük, işlem rozetleri, nokta dökümü, iki parmakla ölçüm, dönem özeti
- [x] Aşama 2 · Gün içi veri: 1G 5 dakikalık, 1H saatlik çubuklar (Yahoo, Binance); o anın adetleriyle değer, günlük getiriyle süreklilik, eksik fiyat uyarısı
- [x] Günlük açılış/en yüksek/en düşük fiyatların saklanması (şema 3; varlık mum grafiği için)
- [x] Döviz varlığı: Dolar ve Euro tutulabilir (Döviz sekmesi, rengi, dağılımı, planı; para birimi dağılımında tuttuğu dövizle sayılır)
- [x] Dolar bazında gösterim: ana ekran her günün kuruyla $ (₺/$ anahtarı, dolarla tutulan defter, nakitte kur etkisi, gün içi dahil; BES TL kalır)
- [x] Aşama 3 · Tam ekran grafik: yakınlaştırma/kaydırma, cetvel, mum (gün/hafta/ay), log ve % ölçek, karşılaştırma katmanı, göstergeler (HO, ÜO, Bollinger, zirveden düşüş, RSI), hedef çizgisi; varlık fiyatı mum grafiği; ekranı döndürme ([önizleme](onizleme/grafik/))
- [x] Çizim araçları (varlık grafiği): yatay çizgi, trend çizgisi, paralel kanal, uzun/kısa pozisyon (R/K, hedef ve stop % ve tutarı, fiyatın önce hangisine ulaştığı); zamana ve fiyata bağlı çapa, mıknatıs, tutamaçla düzenleme, renk, sağa uzatma, geri alınabilir silme; varlık başına saklama ve yedek
- [x] Varlık grafiğinde 1 saatlik ve 4 saatlik mumlar (son 30 gün; Binance, Yahoo)
- [x] Göstergeler (21 Aralık 2026): 28 gösterge, Pine kaynaklarından satır satır ve bağımsız bir Pine emülatörüyle doğrulanmış. MavilimW ailesi (MavilimW, MavW Ortalamaları, A2MK, TrendStop), Anıl Özekşi ve Kıvanç Özbilgiç (OTT, MOST, HOTT · LOTT, AlphaTrend, SuperTrend, T3, izleyen stop), ortalamalar, Bollinger, Keltner, Donchian, Ichimoku bulutu, SAR, RSI, MACD, Stokastik, Stokastik RSI, ADX · DMI, CCI, Williams %R, ATR; değerli lejant, ayar sayfası, arama, favoriler
- [x] Binance'te olmayan coinler için KuCoin, Gate, MEXC (21 Aralık 2026): borsa CoinGecko'dan haftada bir bulunur, hacme göre sıralanır; gerçek fitilli saatlik mumlar, İstanbul günü geçmişi, donmuş pariteyi atlama
- [x] Alt panel yeniden: büyük düğmeler (Görünüm, Ölçek, Gösterge, Favoriler, Cetvel, Çiz), açılan kartlar, katlanır; son fiyat soluk kesik çizgi
- [x] Grafik iyileştirmeleri (22 Aralık 2026): büyük düğmeli çizim paneli; artı imleci ayarları (çizgi tipi, kalınlık, nokta, renk); değer ve zaman eksenini sürükleyerek ölçekleme (gösterge panelleri dahil, çift dokunuşla otomatiğe dönüş); açılır kapanır üst bilgi; maliyete dokununca alış ve satışlar tarih ve fiyatlarıyla grafikte
- [x] MATEA (Moving Average Trend Expansion Analysis, RicardoSantos): fiyatın 24 ve 120 mumluk ortalamalardan yüzde uzaklığı, kaynaktaki dört renkli sütun ve çubuklar; ayardan açılan sinyal işaretleri; Pine emülatörüyle doğrulandı (renk sınıfları ve sinyaller dahil)
- [x] Grafik hareketi ayarı Sabit / Oynak (oynakta mumlar ve alttaki göstergeler parmakla yukarı aşağı da taşınır, bırakıldığı yerde kalır); paneller arasındaki ayırıcıyı sürükleyerek yükseklik ayarı (hatırlanır); çizimlere ince / orta / kalın kalınlık
- [x] BIST 100 ve Dolar/TL geçmişi İş Yatırım'dan 1997'ye kadar (yıllar 3'erli istenir), eski puanlı endeks günleri 100'e bölünür; Türk hisseleri ve BIST 100/30 grafiğinde TL · USD seçimi (her gün kendi kuruyla); klavye yazı alanını kapatmıyor; İzleme sürüklemesinde aralık satır geçilir geçilmez açılıyor (23 Aralık 2026)
- [x] Tüm geçmiş: grafik ilk açıldığında kaynakların verdiği en eski güne kadar (BTC 2014'ten, Yahoo ile birleştirilmiş, birleşme fiyat kontrollü); lejantta gösterge başına ayar, ismi gizle, kaldır düğmeleri
- [x] Ucuzluk araştırması (adım adım; `docs/arastirma/ucuzluk/`): 1) "ucuz" tanımı ✅ (d) seçildi, BIST dolar · 2) ölçüler ✅ rapor hazır · 3) benzer geçmiş durumlar modeli ✅ BIST ($) ve emtia sistem seçti, ABD ve kripto "yeterli bilgi yok" · 4) görülmemiş varlıklarda sınav ✅ yapıldı: BIST ve emtia 1+1 yılda geçemedi · 4b) 2+2 yıllık pencere ✅ BIST, emtia ve ABD geçti (ABD temiz sınav; BIST/emtia bağımsız değil), kripto "yeterli bilgi yok" · 4c) kripto Gate.io ile 2014'ten ✅ model ters çalıştı, "yeterli bilgi yok" · 4d) kısa geçmişe göre küçültülmüş kripto modeli (5 ve 10 komşu) ✅ geçmedi, "yeterli bilgi yok" ([04d](arastirma/ucuzluk/04d-kripto-kisa.md)) · 5) uygulamaya gösterge ✅ kademeli Ucuzluk paneli ve Neden? sayfası (BIST $, ABD), Python'la birebir test ([05-gosterge](arastirma/ucuzluk/05-gosterge.md))
- [ ] Hacim verisi (VWAP, MFI, OBV; TrendStop VWAP modu, AlphaTrend MFI modu için)

## Portföy Haberleri ✅ (21 Aralık 2026)

- [x] Kaynaklar: KAP (şirket ve fon bildirimleri), Bloomberg HT, AA, Yahoo Finance, CoinDesk, Cointelegraph, Decrypt
- [x] Eşleştirme: kod, ad, kısa ad, Türkçe ekler, kaynağa göre sembol kuralları, daha uzun ad engeli; aynı haberin birleştirilmesi
- [x] Otomatik tarama: açılışta, ekrana dönünce, 3 saatte bir; yeni varlıkta hemen
- [x] Ana ekran kartı, Haberler ekranı (filtreler, okundu), varlık detayında Haberler, Ayarlar › Haberler
- [ ] Uygulama kapalıyken tarama ve bildirim (Bildirimler ile birlikte)

## İzleme Listesi ve Karşılaştırmalar ✅ (22 Aralık 2026)

- [x] Alt bar: Portföy · İzleme · ＋ · Analiz · Geçmiş; Fon, Analiz başlığındaki **Analiz · Fon** ikili sayfasına taşındı
- [x] İzleme sekmesi: arama, TradingView gibi gruplar (ekle, adlandır, sırala, aç/kapat, sil), basılı tutma menüsü (gruba taşı, sırala, Al, çıkar), eklendiğinden beri değişim
- [x] Grafikte izleme işareti: eklendiği an ve fiyatta soluk artı; tam ekranda dokun-seç, sürükle-taşı, kaydet
- [x] İzlenenlerin haberleri: İzleme ekranının altında; günlük taramaya dahil; Haberler'de Portföy/İzleme süzgeci
- [x] Lig tablosu: açılır kapanır kart, dönem şablonları ve takvimle tarih seçimi, aramayla enstrüman ekleme
- [x] Performans: dönemsel getiri tablosu yerine karşılaştırmalı trend grafiği (12 ölçüt + eklenenler, açılır panel, dönem ve tarih seçimi, getiri ve fark)
- [x] İzleme listesinde sürükle-bırak: semboller (gruplar arasında da) ve gruplar bütün olarak; kenarda otomatik kaydırma

## Sadeleştirme ve Eksikler (23 Aralık 2026 →)

Kullanıcıyla yapılan A'dan Z'ye değerlendirmeden çıkan sıra:

1. [x] **Sadeleştirme:** Karnede Alpha kalktı (Bugün, TWR, XIRR kaldı). Beta, Sharpe, Sortino,
   fazla getiri, "Beceri mi şans mı?", portföy sağlığı, korelasyon ve faktör analizi silindi
   (Fama–French indirmesi ve `fflate` bağımlılığı dahil; şema 8 eski faktör satırlarını siler).
   Ya Olsaydı? ile Performans karşılaştırması tek **Karşılaştır** bölümünde birleşti (tek dönem,
   ₺ Değer · % Getiri). Fon (Hesabım) sayfası kalktı: Maliyet görünümü Portföy listesine
   **Değer · Maliyet** düğmesiyle, risk seviyesi Performans'a, yatırım planı ve yoğunlaşma
   Dağılım'a taşındı. Ayarlar'dan Tasarım vitrini, Hız testi, "Sonraki sürümler" ve risksiz
   faiz kalktı. Grafik olduğu gibi kaldı.
2. [x] **Alarm ve bildirimler:** fiyat seviyesi (varlık sayfasındaki zil, tam ekran grafikte
   sürüklenebilir turuncu alarm çizgisi), günlük % hareket (varlık ve portföy), yeni KAP
   bildirimleri, hafta içi günün özeti (saat seçimi). Uygulama kapalıyken Android yaklaşık 15
   dakikada bir denetler; alarm yaklaşıktır, emir yerine geçmez. Ayarlar › Bildirimler. Şema 9.
3. [x] **Otomatik yedek ve şifreleme:** veritabanı SQLCipher (AES-256) ile şifreli, anahtar
   Android Keystore'da; eski düz veritabanı ilk açılışta doğrulanarak taşınır. Haftalık yedek
   dosyası telefonda (son 4), Google yedeğine yalnız bu dosyalar girer; yeni telefonda hoş geldin
   ekranı yedeği önerir; ayda bir "telefon dışına al" hatırlatması. Yedeğe izleme listesi,
   alarmlar ve Karşılaştır listesi de eklendi.
4. [x] **Temettü önerisi ve kâr payı takvimi:** kaynağın bildirdiği ama kayıtlarda olmayan
   temettüler "Kaydet…" (doldurulmuş form, onaylı) / "Yoksay" ile; BIST kâr payı takvimi İş
   Yatırım'ın şirket tablosundan (tarihi kesinleşmiş olanlar; genel kurul teklifleri için KAP
   notu). ABD temettüleri Yahoo'dan, yalnız geçmiş.
5. [x] Yeni varlık türleri: vadeli mevduat ✅ ve tahvil/bono/eurobond ✅ (§6.24), fiziki altın ✅ (§6.23), diğer varlıklar ve toplam servet ✅ (§6.25)
6. [x] İşlemleri içe aktarma (Excel .xlsx / CSV, şablon, önizleme; docs/01 §6.26). Ayrıca
   araya alınan: kayıtlarda olmayan bedelsiz/bölünme ana ekranda tek dokunuşla (docs/02 §13)
7. [ ] Yıllık vergi raporu (ABD hisse kazancı endeksleme ve kur kuralı, yabancı temettü)
8. [ ] Android ana ekran widget'ı
9. [ ] Davranış ve Bilim Rehberi'nin sadeleşmesi, ardından yeni toptan değerlendirme

## Faz 11: Yayına Hazırlık

- [ ] Uygulama adı, ikon, açılış ekranı
- [ ] Geliştirme derlemesine geçiş *(veritabanı şifrelemesi 23 Aralık 2026'da yapıldı)*
- [x] Android APK derleme hattı (GitHub Actions) *(Faz 1.1'de yapıldı)*
- [ ] Play Store için gizli anahtarla imzalama
- [ ] Son kontrol listesi: veri doğruluğu, çevrimdışı, yedek/geri yükleme, tema kontrastları

## Faz 12+: Sonraki Sürümler

- Fiyat alarmları ve günlük özet bildirimleri
- Ana ekran widget'ı
- Temettü takvimi ve yıllık temettü geliri
- Ek varlık türleri: gram altın, döviz, mevduat, manuel fiyatlı özel varlık
- Aracı kurum ekstresinden CSV içe aktarma
- Yurt dışı hisse vergi beyan yardımcısı (FIFO + Yİ-ÜFE)
- Uçtan uca şifreli bulut senkronizasyonu
- İngilizce dil desteği
- Lisanslı gerçek zamanlı BIST verisi
