# OPERASYON 1 — Geliştirme Yol Haritası (9 Aşama)

> **Belge Amacı:** Bu belge, projeyi tek seferde devasa değişiklikler yapmadan, **9 kontrollü ve test edilebilir aşamada** nasıl geliştireceğimizi tanımlar. Her aşamanın sonunda tarayıcıda açılıp denenebilen çalışan bir sürüm elde edilir ve bir sonraki aşamaya ancak onayınızla geçilir.

---

## Genel Kural: "Her Aşama ve Alt Aşama Çalışır Teslim Edilir"

- Bir aşama veya alt aşama tamamlandığında oyun hatasız derlenir, ilgili testler geçer ve tarayıcıda denenebilir durumda olur.
- Her alt aşamada yalnızca o alt aşamanın kapsamı yapılır; önceki çalışan sistemler bozulmaz ve sonraki aşamaların özellikleri erkenden karıştırılmaz.
- Çalışmayan veya doğrulanmamış hiçbir özellik çalışıyor gibi sunulmaz.
- Her alt aşama tamamlandığında sonuç proje sahibine gösterilir; onay alınmadan bir sonraki alt aşamaya geçilmez.

---

## Aşama 0: Mimari ve Tasarım *(Şu Anki Aşama)*
- **Hedef:** Kod yazmadan önce oyunun kurallarını, teknik mimarisini, dosya düzenini ve çalışma kurallarını netleştirmek.
- **Teslimatlar:**
  - `docs/GAME_DESIGN.md`
  - `docs/TECHNICAL_ARCHITECTURE.md`
  - `docs/DEVELOPMENT_ROADMAP.md`
  - `docs/CODING_RULES.md`
- **Kapsam Dışı:** Oyun kodu, 3D model, silah, bot veya arayüz geliştirme.
- **Bitti Kriteri:** 4 dokümanın incelenmesi ve proje sahibinin onayı.

---

## Aşama 1: Oyuncu ve Hareket Sistemi *(6 Bağımsız Alt Aşama)*

- **Genel Hedef:** Tarayıcıda açılan 3D bir greybox arenada hem PC klavye/fare hem de mobil çoklu dokunmatik kontrollerle akıcı, çarpışma kontrollü birinci şahıs hareketi sağlamak.
- **Aşama 1 Kapsam Dışı (Kesin Sınır):** Silah, ateş etme, şarjör, ADS/dürbün, hasar, bot yapay zekâsı, raund/skor sistemi ve Android APK üretimi bu aşamada yapılmaz ve yapıldığı iddia edilmez.

### Alt Aşama 1.1: Proje İskeleti ve Çalışan Boş 3D Sahne
- **Hedef:** Vite, TypeScript (`strict`), Babylon.js ve Vitest altyapısını kurmak; tarayıcıda tam ekran, pencere boyutuna uyumlu, hatasız çalışan boş bir 3D sahne açmak.
- **Oluşturulacak / Değişecek Dosyalar:**
  - `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`
  - `src/main.ts`
  - `src/core/EngineHost.ts` (Babylon.js motor ve canvas yönetimi)
  - `src/core/GameLoop.ts` (kare döngüsü ve `deltaTime` sınırı)
  - `src/core/EventBus.ts` (tip güvenli olay hattı)
  - `tests/core/EventBus.test.ts` (ilk birim testi)
- **Tamamlanma Kriterleri:**
  - `npm run dev` ile tarayıcıda tam ekran boş 3D sahne (gökyüzü/arka plan rengi ve temel kamera) hatasız açılır.
  - Tarayıcı penceresi yeniden boyutlandırıldığında görüntü bozulmaz.
  - `tsc --noEmit`, `npm test` ve `npm run build` sıfır hata ile geçer.
- **Test Yöntemi:**
  - **Otomatik:** `npm test` (`EventBus` testleri), `npx tsc --noEmit`, `npm run build`.
  - **Elle:** Tarayıcıda uygulamayı açıp geliştirici konsolunda sıfır hata olduğunu ve pencere boyutlandırmasının çalıştığını doğrulamak.

### Alt Aşama 1.2: Greybox Harita (Test Arenası)
- **Hedef:** Oyuncunun ileride içinde dolaşabileceği basit ama taktiksel his veren bir 3D kutu arenası (greybox) oluşturmak: zemin, çevre duvarları, koridorlar, siper kutuları, temel ışık ve gökyüzü.
- **Oluşturulacak / Değişecek Dosyalar:**
  - `src/world/GreyboxMapBuilder.ts` (zemin, duvarlar, kutular, koridorlar, ışık ve çevre)
  - `src/data/greyboxMap.data.ts` (harita boyutları ve blok yerleşim verileri)
  - `src/main.ts` (haritanın sahneye eklenmesi)
- **Tamamlanma Kriterleri:**
  - Zemin, çevre duvarları, en az 2–3 koridor ve farklı yüksekliklerde siper kutuları net biçimde görünür.
  - Işıklandırma sayesinde duvar ve kutu köşeleri birbirinden kolayca ayırt edilir.
  - 1.1'deki sahne başlatma, yeniden boyutlandırma ve testler bozulmadan çalışmaya devam eder.
- **Test Yöntemi:**
  - **Otomatik:** `npx tsc --noEmit`, `npm test`, `npm run build`.
  - **Elle:** Tarayıcıda sahneyi açıp zemin, duvarlar, koridorlar ve ışığın doğru göründüğünü ve konsolda hata olmadığını kontrol etmek.

### Alt Aşama 1.3: Oyuncu Sistemi ve PC Kontrolleri
- **Hedef:** Ortak `InputState` yapısını kurmak; birinci şahıs kamera ve PC klavye+fare ile yürüme, koşma, yavaş yürüme, zıplama ve çömelme hareketlerini çalışır hale getirmek.
- **Oluşturulacak / Değişecek Dosyalar:**
  - `src/input/InputTypes.ts` (`InputState`, `IInputProvider`)
  - `src/input/InputManager.ts`
  - `src/input/KeyboardMouseProvider.ts` (WASD, Shift/Ctrl/Space, Fare + Pointer Lock)
  - `src/player/PlayerState.ts` (duruş, hız, kamera yüksekliği durumları)
  - `src/player/PlayerCamera.ts` (göz hizası, dikey açı sınırı)
  - `src/player/PlayerController.ts` (hareket mantığı)
  - `src/data/player.data.ts` (yürüme, koşma, yavaş yürüme, çömelme ve zıplama hız verileri)
  - `src/main.ts` (oyuncu ve PC girişinin bağlanması)
  - `tests/player/PlayerState.test.ts` (hız ve duruş geçişleri birim testi)
- **Tamamlanma Kriterleri:**
  - PC'de `WASD` ile yön hareketi, koşma, yavaş yürüme, çömelme (kamera yumuşakça alçalır) ve zıplama çalışır.
  - Fare ile etrafa bakılır; yukarı/aşağı bakışta kamera takla atmaz (açı sınırlıdır).
  - 1.1 ve 1.2 sistemleri bozulmaz; tüm otomatik testler ve derleme geçer.
- **Test Yöntemi:**
  - **Otomatik:** `npm test` (`PlayerState` ve `EventBus` testleri), `npx tsc --noEmit`, `npm run build`.
  - **Elle:** Tarayıcıda sahneye tıklayıp fareyle bakma, yürüme/koşma/yavaş yürüme hız farkını hissetme, çömelip kalkma ve zıplama hareketlerini doğrulamak.

### Alt Aşama 1.4: Fizik ve Çarpışma
- **Hedef:** Oyuncunun yerçekimiyle yere oturmasını, duvar ve kutuların içinden geçmemesini, zıpladıktan sonra kutuların/zeminin üstüne düzgün inmesini ve duvarlara sürtünerek takılmadan kaymasını sağlamak.
- **Oluşturulacak / Değişecek Dosyalar:**
  - `src/world/GreyboxMapBuilder.ts` (çarpışma bayrakları `checkCollisions` ve elipsoid uyumu)
  - `src/player/PlayerController.ts` (`moveWithCollisions`, yerçekimi, zemin tespiti, çömelme tavan kontrolü)
  - `src/player/CollisionHelper.ts` (zemin ve tavan kontrol yardımcıları)
  - `tests/player/PlayerPhysics.test.ts` (yerçekimi ve zıplama/zemin durumu mantık testleri)
- **Tamamlanma Kriterleri:**
  - Oyuncu hiçbir duvarın veya kutunun içinden geçmez; duvara çapraz yürüdüğünde takılıp kalmadan kayar.
  - Yerçekimi sabit ve doğal hissettirir; havadayken tekrar zıplama (çift zıplama) yapılamaz.
  - Çömelmiş halde alçak bir engelin altındayken ayağa kalkıldığında tavana sıkışma olmaz.
  - 1.1–1.3 özellikleri ve testleri bozulmadan çalışır.
- **Test Yöntemi:**
  - **Otomatik:** `npm test`, `npx tsc --noEmit`, `npm run build`.
  - **Elle:** Greybox arenadaki her duvar ve kutuya yürüyerek, koşarak ve zıplayarak çarpışma testi yapmak; köşelerde sıkışma olmadığını doğrulamak.

### Alt Aşama 1.5: Mobil Kontroller ve Çoklu Dokunma (Multi-Touch)
- **Hedef:** Mobil dokunmatik kontrolleri ortak `InputManager` üzerinden bağlamak: sol başparmak sanal joystick (yavaş/normal/koşma), sağ ekran kamera sürükleme, çömelme/zıplama butonları ve eş zamanlı çoklu dokunma desteği.
- **Oluşturulacak / Değişecek Dosyalar:**
  - `src/input/TouchInputProvider.ts` (`pointerId` bazlı çoklu dokunma takibi)
  - `src/ui/MobileControlsOverlay.ts` (sanal joystick, kamera dokunma alanı, çömelme ve zıplama butonları)
  - `src/ui/mobileControls.css` (ekran oranlarına uyumlu dokunmatik yerleşim)
  - `src/input/InputManager.ts` (PC + Mobil sağlayıcıların birlikte çalışması)
  - `src/main.ts` (mobil arayüz katmanının bağlanması)
  - `tests/input/TouchInputMath.test.ts` (joystick vektör normalizasyonu ve ölü bölge / deadzone testleri)
- **Tamamlanma Kriterleri:**
  - Sol parmakla joystick hareket ettirilirken aynı anda sağ parmakla kamera sorunsuz döndürülebilir (parmaklar birbirini kesmez).
  - Joystick hafif itildiğinde yavaş yürüme, tam itildiğinde koşma/normal yürüyüş çalışır.
  - Mobil çömelme ve zıplama butonları hareket ve kamera kontrolünü bozmadan çalışır.
  - PC klavye+fare kontrolleri (1.3–1.4) bozulmadan çalışmaya devam eder.
- **Test Yöntemi:**
  - **Otomatik:** `npm test` (joystick matematik/deadzone testleri + önceki tüm testler), `npx tsc --noEmit`, `npm run build`.
  - **Elle:** Tarayıcı geliştirici araçlarında mobil cihaz emülasyonu (ve imkan varsa gerçek mobil tarayıcı) ile çoklu dokunma, joystick ve kamera sürükleme testi.

### Alt Aşama 1.6: Aşama 1 Test, Hata Düzeltme ve Optimizasyon
- **Hedef:** Aşama 1 boyunca oluşturulan tüm sistemleri PC ve mobil tarayıcı senaryolarında birlikte doğrulamak, kare hızı (FPS) göstergesi eklemek, bellek/GC tahsislerini temizlemek ve bulunan tüm hareket/kontrol hatalarını gidermek.
- **Oluşturulacak / Değişecek Dosyalar:**
  - `src/graphics/PerformanceMonitor.ts` (temel FPS ve kare süresi ölçümü)
  - `src/ui/DebugHud.ts` (açılıp kapatılabilir FPS, konum ve duruş bilgisi)
  - `src/player/PlayerController.ts` ve `src/input/*` (bulunan hata ve performans iyileştirmeleri)
  - `tests/` (eksik kenar durum testlerinin tamamlanması)
- **Tamamlanma Kriterleri:**
  - Render döngüsünde (`update`) gereksiz geçici nesne üretimi temizlenmiş ve `dispose()` çağrıları doğrulanmış olur.
  - PC ve mobil tarayıcı testlerinde kamera titremesi, duvara sıkışma, dokunma takılması veya konsol hatası kalmaz.
  - Tüm birim testleri, TypeScript tip kontrolü ve üretim derlemesi (`npm run build`) sıfır hata ile geçer.
  - Aşama 1 kapanış raporu proje sahibine sunulur ve Aşama 2 için onay istenir.
- **Test Yöntemi:**
  - **Otomatik:** `npx tsc --noEmit`, `npm test`, `npm run build`.
  - **Elle:** PC ve mobil görünümde kapsamlı oynanış turu (hareket, çarpışma, çoklu dokunma, pencere/yön değişimi ve FPS gözlemi).

---

## Aşama 2: Silah ve Ateş Sistemi
- **Hedef:** Veri odaklı silah sistemini kurmak; oyuncunun elinde 3D silah (başlangıçta sade/stilize 3D parçalarla), ateş etme, geri tepme (recoil), mermi dağılması (spread) ve duvarlarda vuruş izi görmek.
- **Yapılacaklar:**
  - `src/data/weapons.data.ts` (ilk 2–3 temel silah: Taarruz Tüfeği, Tabanca, Hafif Makineli).
  - `src/weapons/WeaponLogic.ts` (saf mantık: atış hızı, tekli/otomatik mod, geri tepme ve dağılma hesabı).
  - `src/weapons/WeaponView.ts` (birinci şahıs silah tutuşu, yürüyüş/nefes sallanması, ateş tepmesi, namlu alevi).
  - Raycast (ışın tabanlı) atış tespiti ve nesne havuzlu (pooled) mermi deliği / kıvılcım efektleri.
  - Mobil ateş butonu ve silah değiştirme butonlarının eklenmesi.
  - `WeaponLogic` için Vitest birim testleri.
- **Kapsam Dışı:** Dürbün/ADS yakınlaştırma, şarjör değiştirme animasyonu, botlar, hasar/can sistemi.
- **Bitti Kriteri:**
  - Ateş ederken geri tepme hissedilir, hareket ederken mermi dağılması artar.
  - Duvarlara ateş edildiğinde vuruş izi çıkar.
  - Silahlar arasında geçiş yapılabilir ve tüm silah kuralları birim testlerinden geçer.

---

## Aşama 3: ADS ve Şarjör Sistemi
- **Hedef:** Gerçekçi şarjör/mermi yönetimini ve nişan alma (ADS + keskin nişancı dürbünü) mekaniklerini eklemek.
- **Yapılacaklar:**
  - Şarjördeki mermi / yedek mermi takibi, boş şarjörde ateş edememe, manuel ve isteğe bağlı otomatik şarjör değiştirme.
  - Taktiksel şarjör (mermi varken) vs. boş şarjör süre farkı ve silah değiştirince iptal kuralı.
  - ADS geçişi: silahın ekran ortasına kayması, FOV daralması, hassasiyet ve hareket hızı azalması, isabet artışı.
  - Keskin nişancı tüfeği (`sniper_bolt`) ve tam ekran dürbün (scope) katmanı.
  - Mobil ADS ve Şarjör butonları + HUD mermi göstergesi.
- **Kapsam Dışı:** Düşman botları, sağlık/ölüm ekranı.
- **Bitti Kriteri:**
  - Şarjör bitince ateş durur, `R` veya mobil butonla dolar ve HUD anlık güncellenir.
  - ADS ve dürbün açıldığında nişan hassasiyeti ve yakınlaştırma pürüzsüz çalışır.
  - Şarjör ve ADS mantığı birim testleriyle doğrulanır.

---

## Aşama 4: Hasar ve Karakter Tepki Sistemi
- **Hedef:** Vücut bölgelerine (kafa/gövde/uzuv) göre hasar hesaplayan, vuruş onayı (hitmarker) ve hasar yönü gösteren çatışma sistemini kurmak.
- **Yapılacaklar:**
  - `src/combat` (`HealthComponent`, `DamageSystem`, `HitboxTypes`).
  - Test arenasına kafa/gövde/uzuv bölgeli hedef mankenleri (dummy targets) yerleştirilmesi.
  - Vuruş işareti (hitmarker — normal ve kafa vuruşu farklı renk), hasar sayısı/geri bildirimi.
  - Oyuncunun kendi sağlığı (HP), hasar alma efekti (ekran kenarı kırmızı parlama + hasar yön oku) ve ölüm/yeniden doğma testi.
  - Hasar çarpanları ve ölüm kuralları için Vitest birim testleri.
- **Kapsam Dışı:** Akıllı hareket eden botlar.
- **Bitti Kriteri:**
  - Hedef mankenin kafasına ateş edildiğinde gövdeye göre daha yüksek hasar verilir ve kafa vuruşu (headshot) işareti görünür.
  - Can `0` olunca hedef devre dışı kalır ve test için yeniden doğabilir.

---

## Aşama 5: Yapay Zekâ Botları ve Siper Sistemi
- **Hedef:** Çevreyi gören, ses duyan, siper kullanan ve zorluk seviyesine göre çatışan yapay zekâ botlarını eklemek.
- **Yapılacaklar:**
  - `src/ai` (`WaypointGraph`, `BotPerception`, `BotStateMachine`, `BotController`, `BotManager`).
  - `src/data/bots.data.ts` (Kolay / Orta / Zor profilleri: tepki süresi, isabet, siper önceliği).
  - Görüş konisi + duvar kontrolü (botlar duvar arkasından görmez) ve silah/ayak sesi algısı.
  - Siper noktalarına geçiş, siperden çıkıp ateş etme (peek), şarjör bittiğinde sipere çekilme.
  - Bot durum makinesi için birim testleri.
- **Kapsam Dışı:** Nihai harita görselleri, tam raund/maç sistemi.
- **Bitti Kriteri:**
  - Botlar haritada devriye gezer, oyuncuyu görünce çatışmaya girer, canı azalınca veya mermisi bitince siper arar.
  - Kolay ve Zor botlar arasındaki tepki ve isabet farkı oynanışta net hissedilir.

---

## Aşama 6: Grafik, Ses ve Harita Kalitesi
- **Hedef:** Basit test arenasını gerçek bir taktiksel 3 koridorlu haritaya dönüştürmek, 3D ses sistemini ve Düşük/Orta/Yüksek grafik ayarlarını eklemek.
- **Yapılacaklar:**
  - İlk tam taktiksel harita ("İstasyon / Avlu"): 3 koridor, siperler, net görsel kontrast, yüzey tipleri (beton/metal/ahşap).
  - İyileştirilmiş 3D silah ve karakter modelleri/malzemeleri (PBR ışıklandırma, mobil bütçeye uygun).
  - `src/audio/AudioManager.ts`: 3D konumsal silah, şarjör, ayak sesi, vuruş ve çevre sesleri.
  - `src/graphics/QualityManager.ts`: Düşük / Orta / Yüksek grafik ön ayarları (çözünürlük ölçeği, gölge, efekt limiti).
  - Ayarlar menüsü (grafik kalitesi, ses düzeyi, hassasiyet).
- **Bitti Kriteri:**
  - Haritada taktiksel görüş hatları ve siperler temiz çalışır, takılma/duvar içi geçiş olmaz.
  - Grafik ayarı Düşük/Orta/Yüksek arasında değiştirildiğinde görsel ve performans farkı anında uygulanır.
  - 3D seslerde yön algısı (sol/sağ) doğru çalışır.

---

## Aşama 7: Raund, Skor ve Oyun Modları
- **Hedef:** Tam oynanabilir bir maç deneyimi sunmak: ana menü, raund döngüsü, skor tablosu ve iki oyun modu.
- **Yapılacaklar:**
  - `src/game` (`MatchManager`, `RoundStateMachine`, `Scoreboard`).
  - Ana Menü: Oyun modu seçimi (**Taktiksel Raund Modu** ve **Alıştırma / Ölüm Maçı**), bot sayısı ve zorluk seçimi.
  - Raund hazırlık süresi, raund zamanlayıcı, takım skorları, öldürme akışı (kill feed) ve maç sonu özet ekranı.
  - Yerel ayar ve istatistiklerin `localStorage` üzerinde çevrimdışı kaydedilmesi.
- **Bitti Kriteri:**
  - Oyuncu ana menüden maç başlatabilir, birden fazla raund oynayıp maçı bitirebilir ve tekrar başlatabilir.
  - Tüm oyun akışı internet olmadan sorunsuz çalışır.

---

## Aşama 8: Android Paketleme ve Optimizasyon
- **Hedef:** Oyunu çevrimdışı çalışan bir Android uygulamasına paketlemek, gerçek cihaz/emülatör testleriyle performansı ve dokunmatik ergonomiyi son haline getirmek.
- **Yapılacaklar:**
  - Capacitor (veya test sonucu en uygun çevrimdışı Android sarmalayıcı) entegrasyonu.
  - Tam ekran (immersive mode), yatay ekran kilidi (landscape lock), geri tuşu ve uygulama arka plana alınınca duraklatma (pause) yönetimi.
  - Draw call, bellek, doku boyutu ve FPS profilleme; düşük/orta cihazlar için ince ayar.
  - Çoklu dokunma (multi-touch) ve farklı ekran oranları (çentikli ekranlar dahil) için HUD düzenleme.
- **Bitti Kriteri:**
  - Çevrimdışı çalışan Android kurulum paketi (APK) üretilebilir durumda olur.
  - Hedeflenen düşük/orta/yüksek grafik profilleri Android üzerinde doğrulanır ve performans raporu çıkarılır.
