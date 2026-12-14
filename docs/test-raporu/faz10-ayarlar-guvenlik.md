# Faz 10 Test Raporu: Ayarlar, Güvenlik ve Cila

> **Tarih:** 10 Kasım 2026
> **Kapsam:** Ayarlar (`src/app/ayarlar`), kilit ve ekran koruması (`src/components/AppLock.tsx`,
> `src/lib/security.ts`), ilk açılış (`src/app/hosgeldin.tsx`, `src/components/FirstRun.tsx`),
> portföy yönetimi (`src/data/service/portfolios.ts`), CSV (`src/data/view/csv.ts`), hesap ücreti formu

## Özet

| | Sonuç |
|---|---|
| Yeni testler | **6 test**: ayarlanabilir komisyonlar, CSV, portföy ekle/yeniden adlandır/sil (3), ilk açılış kararı |
| Projedeki tüm testler | **392 test** (388 başarılı, 4 canlı test CI'da atlanır) |
| Tip kontrolü, lint, biçim | Temiz |
| Telefonda denenecekler | Parmak izi / yüz kilidi, otomatik kilit süresi, ekran koruması (web'de bu özellikler yok) |

## Birim Testleri

| Test | Beklenen | Sonuç |
|---|---|---|
| Komisyon ayarı | BIST ‰1,5 → ₺10.000'de ₺15; ABD $0,5; kripto %0,075 → ₺7,5. Formdaki yazı "‰1,5 otomatik" | ✅ |
| CSV | Türkçe Excel için ";" ve ondalık virgül, BOM; en eski kayıt önce; komisyon, stopaj, nakde etkisi, gerçekleşen K/Z sütunları; dosya adı `yatirim-takip-ana-islemler-2026-11-09.csv` | ✅ |
| Portföy ekleme | Ad boşlukları temizlenir; aynı ad (büyük/küçük harf ve Türkçe harf farkı gözetmeden) reddedilir | ✅ |
| Yeniden adlandırma | Boş veya alınmış ad reddedilir | ✅ |
| Silme | Kayıtlarıyla birlikte silinir; son kendi portföyü silinemez; örnek portföy sayılmaz | ✅ |
| İlk açılış | Kendi portföyünde kaydı olan (eski sürümden gelen) kişi karşılama ekranını görmez | ✅ |

## Ayarlar

| Grup | Ne var |
|---|---|
| **Hesaplama** | Maliyet yöntemi: ağırlıklı ortalama / FIFO (değiştirince her şey yeniden hesaplanır). Varsayılan komisyonlar. Risksiz faiz (Sharpe, Sortino, Alpha). Mevduat faizi |
| **Güvenlik ve gizlilik** | Uygulama kilidi (parmak izi / yüz, yedek olarak telefon şifresi). Otomatik kilit: hemen / 1 dk / 5 dk. Tutarları gizli aç. Ekran koruması (ekran görüntüsü engeli, uygulama değiştiricide boş kart) |
| **Portföyler** | Ekle, yeniden adlandır, sil (onaylı), seç. Ana ekrandaki portföy seçicide "Portföyleri yönet" |
| **Veri ve Yedekleme** | Yeni: işlemleri CSV olarak dışa aktar |
| **Hakkında** | Sürüm, veri kaynakları ve gecikmeler, gizlilik, yasal uyarı, açık kaynak lisansları |

**Kilit tasarımı:**
- Kilidi açmak için önce bir kez doğrulama istenir; böylece kimse kendini dışarıda bırakmaz.
- Her açılış kilitli başlar. Arka plandan dönüşte, seçilen süre geçmişse yeniden kilitlenir.
- Telefonda ekran kilidi yoksa kilit açılmaz ve nedeni yazılır.

## Tarayıcı Önizlemesinde Denenen Akış

[Görsel 1](../onizleme/faz10/1-ilk-acilis.jpg), [2](../onizleme/faz10/2-ayarlar.jpg), [3](../onizleme/faz10/3-portfoy-ucret-hakkinda.jpg):

1. **İlk açılış:** Boş tarayıcıda uygulama karşılama ekranıyla açıldı.
   - Gün temasına dokununca ekran anında açık temaya döndü.
   - Portföy adı adımında "Örnek portföyle keşfet" seçildi; ana ekrana geçildi ve karşılama bir daha gösterilmedi.
2. **Ayarlar:** "Yakında" grubunun yerinde Portföyler, Hesaplama, Güvenlik ve gizlilik var. Sonraki sürümlere kalanlar ayrı grupta.
3. **Hesaplama:** Ortalama/FIFO seçimi, komisyon ve oran alanları.
4. **Portföyler:** "Uzun Vade" eklendi ve seçili oldu.
5. **Hesap ücreti:** Nakit formunda üçüncü seçenek "Ücret". Hesap ücreti kayıtları artık düzenlenebiliyor.

## Bilinen Sınırlar ve Sonraya Kalanlar

- **Yatay tam ekran grafik ve mum grafik:** Mum grafik için açılış, en yüksek ve en düşük fiyatlar gerekir; uygulama şu an yalnız kapanışı saklıyor. Bu, şema değişikliği ve yeni indirme gerektirdiği için sonraki sürüme kaldı.
- **İskelet (yükleniyor) animasyonları:** Ekranlar telefondaki kayıtlı verilerden anında açıldığı için ayrıca eklenmedi.
- **Ana para birimini dolar yapma, bildirimler, CSV'den içe aktarma, ekstreyi PDF olarak paylaşma:** Sonraki sürümler.
- **Otomatik para girişi kapatılamıyor:** Geçmiş alışların tutarlılığı buna bağlı (karar 47).

## Sonradan Bulunan Hata (11 Kasım 2026, kullanıcı bildirimi)

**Belirti:** Gerçek portföyde ana ekranda Net K/Z %2,51 görünürken "Son 1 ay" %0,66 gösteriyordu. Portföyün
geçmişi bir aydan kısa olduğu için ikisinin aynı olması gerekirdi.

**Neden:**
- Seçilen dönem ilk kayıttan önceye uzandığında, getiri ilk günün *kapanış* değerinden ölçülüyordu.
- Alışlar gerçek işlem fiyatıyla girildiğinden, işlem fiyatı ile o günkü kapanış arasındaki kâr/zarar o
  kapanışın içinde kalıyordu. Böylece ilk günün sonucu getiriden düşüyordu.
- Aynı hata Analiz'deki TWR'de, dönemsel getiri tablosunda ve ilk ayın getirisinde de vardı.
- Fon ekranındaki "Tümü" ve Aylık Ekstre zaten doğruydu.

**Düzeltme:**
- Dönem ilk kayda kadar uzanıyorsa, getiri ilk günden önceki durumdan ölçülüyor. Ana ekranda bu Net K/Z
  oranına eşit; Analiz'de birim değer 1'den başlıyor.
- İlk kayıttan sonra başlayan dönemler değişmedi: o günün kapanışından ölçülüyor.

| Test (`inception.test.ts`) | Beklenen | Önce | Sonra |
|---|---|---|---|
| ₺10.000 yatır, 100 adet ₺90'dan al, kapanış ₺100: 1A, 3A, 1Y, YB, Tümü | %10 | %0 | %10 ✅ |
| Analiz TWR, dönem tablosu (Tümü, 1A), ilk ay | %10 | %0 | %10 ✅ |
| Geçmişin içinde başlayan 1H | o günün kapanışından | aynı | aynı ✅ |

## Kısa Geçmişte Yıllık Oranlar (11 Kasım 2026, kullanıcı bildirimi)

**Belirti:** İki günlük portföyde Analiz "TWR +%0,7 · yıllık +%1.041,8" ve "Alpha (yıllık) +%1.041,8" gösterdi.

**Neden:** Birkaç günlük getiri yıllığa çevriliyordu: %0,7, yılın 365 gününe bileşik yayılınca dev bir sayı oluyor.

**Düzeltme:** Fon performans standartlarındaki (GIPS) kural uygulandı:
- **1 yıldan kısa geçmiş:** Yıllık oran gösterilmez.
  - TWR'nin altında "N gün · yıllık oran 1 yılda" yazar.
  - XIRR'in yerinde dönemin para ağırlıklı getirisi gösterilir. Bu oran XIRR'den hesaplanır, yıllığa çevrilmez.
  - Alpha dönem için hesaplanır ve etiketi "Alpha (dönem)" olur.
- **Risk ölçüleri** (beta, oynaklık, Sharpe, Sortino, risk seviyesi, Alpha): En az 20 günlük hareket gerekir; o zamana kadar "—" ve "en az 20 gün gerekir".
- **1 yıldan kısa geçmişte Sharpe ve Sortino:** Günlük ortalama getiri × 365 kullanılır; kısa ve şanslı bir dönem bileşik olarak yıllığa şişirilmez.

**Aynı incelemede:** "Ya Olsaydı?" grafiğinin "% Getiri" modunda da portföy çizgisi ilk günün kapanışından ölçülüyordu; o da düzeltildi. Ayrıca "Para giriş/çıkışı" düğme etiketi sığmıyordu; "Giriş/çıkış" yapıldı, düğme yazıları artık taşmıyor.

| Test (`inception.test.ts`) | Beklenen | Sonuç |
|---|---|---|
| 9 günlük geçmiş | Yıllık TWR ve XIRR yok; para ağırlıklı dönem getirisi %10; risk ölçülerinin hepsi boş | ✅ |
| "% Getiri" grafiği, Tümü | Portföy çizgisi %10'da biter | ✅ |

## Her Şeyi Sıfırla (14 Aralık 2026, kullanıcı isteği)

**İstek:** Ayarlar'a “her şeyi sıfırla” düğmesi; uygulama yeni yüklenmiş hale gelsin.

**Ne yapar** (`src/state/reset.ts`, `src/data/service/starter.ts`):
1. Fiyat güncellemeleri durur; çalışan bir güncelleme varsa bitmesi beklenir (silinen tablolara yazılmasın).
2. Veritabanındaki bütün tablolar silinir, şema ilk göçten yeniden kurulur, boş Ana Portföy ve örnek
   portföy oluşturulur; boşalan yer telefona geri verilir (VACUUM).
3. Bellekteki önbellekler (sabitlenmiş coin kaynakları, fiyat geçmişi) temizlenir, portföyler yeniden okunur.
4. Bütün ayarlar varsayılana döner (tema, kilit, gizlilik, hesaplama, planlar, hedefler, “hoş geldin
   gösterildi”); hoş geldin ekranı açılır.
5. Fiyat güncellemeleri sıfırdan başlar.

| Test | Beklenen | Sonuç |
|---|---|---|
| `reset.test.ts`: bir yıl kullanılmış veritabanı (kendi kaydı, ikinci portföy, fiyatlar, anlık fiyat, bölünme, faktör verisi, değişmiş izleme listesi, önbellek, örnek portföy silinmiş) → sıfırla | Şema, sürüm ve tüm satırlar yeni kurulumla birebir aynı | ✅ |
| `reset.test.ts`: boş ve zaten yeni veritabanında sıfırla | Yeni kurulumla aynı | ✅ |
| Web önizleme: Gece tema, gizlilik açık, mevduat %50, bir plan → Ayarlar › Her şeyi sıfırla | “SIFIRLA” yazılmadan düğme kapalı; sonra hoş geldin ekranı; tema Okyanus, gizlilik kapalı, mevduat %40, plan yok | ✅ |

![Her şeyi sıfırla](../onizleme/faz10/4-her-seyi-sifirla.jpg)

**Telefonda kontrol:** kilit açıkken sıfırlamada parmak izi istenmesi; sıfırlamadan sonra ekran
korumasının kapanması.
