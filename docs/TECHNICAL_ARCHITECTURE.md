# OPERASYON 1 — Teknik Mimari Dokümanı

> **Belge Amacı:** Bu belge, **OPERASYON 1** projesinin teknik omurgasını tanımlar. Hangi teknolojilerin neden seçildiğini, klasör yapısını, her sistemin görevini, sistemlerin birbirleriyle nasıl haberleştiğini ve mobil performansın nasıl korunacağını açıklar.

---

## 1. Teknoloji Kararları ve Gerekçeleri

| Bileşen | Seçilen Teknoloji | Neden Seçildi? |
| :--- | :--- | :--- |
| **3D Oyun Motoru** | **Babylon.js** | Tarayıcı ve mobil WebView için olgunlaşmış, TypeScript ile doğal olarak yazılmış, açık kaynak ve ücretsiz bir 3D motordur. Kamera, çarpışma, ışın tarama (raycast), PBR malzeme, animasyon ve 3D ses desteği yerleşik gelir; ekstra ücretli eklenti gerekmez. |
| **Programlama Dili** | **TypeScript (`strict`)** | Hataları oyun çalışmadan önce yakalar. Sistemler arasındaki sözleşmeleri (interface) netleştirir; proje büyüdüğünde bir değişikliğin başka bir yeri bozmasını zorlaştırır. |
| **Derleyici / Paketleyici** | **Vite** | Saniyeler içinde çalışan geliştirme sunucusu sunar. Üretim çıktısını küçük, hızlı ve tamamen **çevrimdışı** çalışabilecek statik dosyalara paketler. |
| **Test Altyapısı** | **Vitest** (Aşama 1'den itibaren) | Vite ile doğrudan uyumludur. Silah hasarı, şarjör hesabı, geri tepme veya bot karar mantığı gibi saf kuralları tarayıcı açmadan saniyeler içinde test etmemizi sağlar. |
| **Çarpışma & Atış Fiziği** | **Babylon Yerleşik Çarpışma (`moveWithCollisions`) + Raycast** | İlk aşamalarda ağır bir harici fizik motoru (ör. WASM tabanlı tam rijit cisim fiziği) eklemek bellek ve pil tüketimini artırır. Taktiksel FPS için hafif elipsoid çarpışma + ışın tabanlı (hitscan) ateşleme hem çok hızlı hem de öngörülebilirdir. |
| **Android Paketleme** | **Capacitor (Planlanan — Aşama 8'de doğrulanacak)** | Web uygulamasını ek ücretli servis olmadan yerel Android APK/AAB paketine dönüştürür ve tüm oyun dosyalarını cihaz içinde çevrimdışı saklar. *Not: Hedef cihazlardaki WebView/WebGL2 performansı Aşama 8'de gerçek testle doğrulanacaktır.* |
| **Sunucu / Veritabanı** | **Yok (Tamamen Çevrimdışı)** | Ayarlar ve yerel istatistikler yalnızca tarayıcı/cihaz içindeki `localStorage` veya `IndexedDB` üzerinde saklanır. İnternet bağlantısı gerekmez. |

---

## 2. Mimari İlkeler

1. **Modülerlik ve Tek Sorumluluk:** Her klasör yalnızca kendi işinden sorumludur. Örneğin `weapons` modülü ekrana buton çizmez; `ui` modülü mermi hasarı hesaplamaz.
2. **Olay Tabanlı Gevşek Bağlılık (EventBus):** Sistemler birbirinin iç koduna doğrudan uzanmaz. Bunun yerine merkezi bir haberleşme hattı (`EventBus`) üzerinden olay yayınlar ve dinler.
   - *Örnek:* Silah ateşlendiğinde `weapon:fired` olayı yayınlanır. Ses sistemi bunu duyup silah sesini çalar, arayüz mermi sayısını günceller, animasyon sistemi geri tepme animasyonunu oynatır, bot algı sistemi sesi duyup o yöne döner. Hiçbiri birbirine sıkı bağlı değildir.
3. **Veri Odaklı Tasarım (Data-Driven):** Silah hasarı, atış hızı, şarjör boyutu, geri tepme deseni, bot zorluk değerleri ve grafik profilleri kodun içine gömülmez; `src/data/` altındaki yapılandırma dosyalarından okunur.
4. **Oyun Mantığı ile Görsel/Animasyon Ayrımı:** Bir silahın ateş edip edemeyeceği veya bir botun ölüp ölmediği saf TypeScript mantık katmanında belirlenir. 3D modeller ve animasyonlar bu durumu yalnızca **görselleştirir**. Bu sayede hem hata ayıklama kolaylaşır hem de ileride 3D modeller değiştirildiğinde oyun kuralları bozulmaz.
5. **Tek Ortak Giriş (Input) Arayüzü:** Mobil dokunmatik kontroller ve PC klavye+fare kontrolleri aynı `InputState` veri yapısını üretir. Oyuncu kontrolcüsü yalnızca bu ortak yapıyı okur.
6. **Önce Çalışan Basitlik (YAGNI):** İhtiyaç duyulmayan soyutlamalar, devasa ECS (Entity-Component-System) çatıları veya erken çok oyunculu ağ katmanı kurulmaz.

---

## 3. Üst Düzey Sistem Mimarisi

```mermaid
flowchart TD
    subgraph Giris ["Giriş Katmanı (src/input)"]
        PC["KeyboardMouseInput (PC)"]
        MOB["TouchInput (Mobil)"]
        IM["InputManager -> InputState"]
        PC --> IM
        MOB --> IM
    end

    subgraph Cekirdek ["Çekirdek (src/core)"]
        GL["GameLoop (Sabit + Kare Adımı)"]
        EB["EventBus (Olay Hattı)"]
        SM["SceneManager (Babylon.js)"]
    end

    subgraph OyunMantigi ["Oyun Sistemleri"]
        PL["PlayerController (src/player)"]
        WP["WeaponSystem (src/weapons)"]
        CB["Combat & Damage (src/combat)"]
        AI["BotAI & Cover (src/ai)"]
        WD["World & Map (src/world)"]
        GM["Round & Match Manager (src/game)"]
    end

    subgraph Sunum ["Sunum & Performans"]
        UI["HUD & Menüler (src/ui)"]
        AU["AudioManager (src/audio)"]
        GR["Graphics & Quality (src/graphics)"]
    end

    DATA["Veri Tanımları (src/data)"]

    IM --> PL
    IM --> WP
    GL --> PL
    GL --> WP
    GL --> AI
    GL --> GM

    PL <--> EB
    WP <--> EB
    CB <--> EB
    AI <--> EB
    GM <--> EB

    EB --> UI
    EB --> AU
    EB --> GR

    DATA --> WP
    DATA --> AI
    DATA --> GR
    DATA --> WD
    SM --> WD
```

---

## 4. Önerilen Klasör ve Dosya Yapısı

> **Not:** Bu klasörler Aşama 0'da oluşturulmayacaktır; Aşama 1'den itibaren ilgili aşama geldikçe adım adım eklenecektir.

```text
Operasyon-1/
├── docs/                           # Tasarım, mimari, yol haritası ve kod kuralları
│   ├── GAME_DESIGN.md
│   ├── TECHNICAL_ARCHITECTURE.md
│   ├── DEVELOPMENT_ROADMAP.md
│   └── CODING_RULES.md
├── public/                         # Statik varlıklar (Aşama 6+ modeller, dokular, sesler)
│   └── assets/
│       ├── models/
│       ├── textures/
│       └── audio/
├── src/
│   ├── main.ts                     # Uygulama giriş noktası
│   ├── core/                       # Oyun döngüsü, EventBus, Babylon motor/sahne yönetimi
│   │   ├── EngineHost.ts
│   │   ├── GameLoop.ts
│   │   ├── EventBus.ts
│   │   └── ServiceContainer.ts     # Basit bağımlılık yönetimi (ağır framework yok)
│   ├── input/                      # Ortak Input arayüzü (Mobil + PC)
│   │   ├── InputTypes.ts           # InputState, IInputProvider
│   │   ├── InputManager.ts
│   │   ├── KeyboardMouseProvider.ts
│   │   └── TouchInputProvider.ts
│   ├── player/                     # Birinci şahıs hareket ve kamera
│   │   ├── PlayerController.ts
│   │   ├── PlayerCamera.ts
│   │   └── PlayerState.ts
│   ├── weapons/                    # Veri odaklı silah mantığı ve görünüm ayrımı
│   │   ├── WeaponTypes.ts
│   │   ├── WeaponLogic.ts          # Atış hızı, şarjör, geri tepme, dağılma (saf mantık)
│   │   ├── WeaponManager.ts        # Envanter ve silah değiştirme
│   │   └── WeaponView.ts           # 3D viewmodel, sallanma, ADS pozisyonu, efektler
│   ├── combat/                     # Hasar, isabet bölgeleri ve sağlık
│   │   ├── HealthComponent.ts
│   │   ├── DamageSystem.ts
│   │   └── HitboxTypes.ts          # Head, Torso, Limb tanımları
│   ├── ai/                         # Yapay zekâ botları ve siper taktikleri
│   │   ├── BotController.ts
│   │   ├── BotStateMachine.ts      # Patrol, Alert, Combat, TakeCover, Reload
│   │   ├── BotPerception.ts        # Görüş (raycast) + duyma algısı
│   │   ├── WaypointGraph.ts        # Harita yol ve siper noktaları
│   │   └── BotManager.ts
│   ├── world/                      # Harita yükleme, çarpışma, yüzey tipleri
│   │   ├── MapLoader.ts
│   │   ├── CoverRegistry.ts
│   │   └── SurfaceTypes.ts
│   ├── game/                       # Raund, skor, oyun modları ve durum yönetimi
│   │   ├── MatchManager.ts
│   │   ├── RoundStateMachine.ts
│   │   └── Scoreboard.ts
│   ├── audio/                      # 3D konumsal ses ve ses havuzu
│   │   └── AudioManager.ts
│   ├── graphics/                   # Düşük/Orta/Yüksek grafik profilleri ve FPS izleme
│   │   ├── QualityManager.ts
│   │   └── PerformanceMonitor.ts
│   ├── ui/                         # HUD, mobil dokunmatik kontroller, ayar menüsü
│   │   ├── HudController.ts
│   │   ├── MobileControlsOverlay.ts
│   │   └── MenuController.ts
│   └── data/                       # Koddan ayrı veri dosyaları
│       ├── weapons.data.ts
│       ├── bots.data.ts
│       ├── qualityPresets.data.ts
│       └── maps.data.ts
├── tests/                          # Birim testleri (Vitest)
│   ├── weapons/
│   ├── combat/
│   ├── ai/
│   └── game/
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 5. Sistemlerin Sorumlulukları, İletişimi ve Genişletilebilirliği

### 5.1. Çekirdek (`src/core`)
- **Sorumluluğu:** Babylon.js motorunu başlatmak, pencere yeniden boyutlandırmasını yönetmek, her karede `update(dt)` döngüsünü çalıştırmak ve `EventBus` üzerinden tip güvenli olay iletişimini sağlamak.
- **Yapmadığı İşler:** Oyun kuralları, silah veya harita mantığı bilmez.
- **Genişletilebilirlik:** İleride duraklatma (pause), ağır çekim veya yeni sahne geçişleri (Ana Menü → Oyun Sahnesi) yalnızca `SceneManager` üzerinden eklenir.

### 5.2. Giriş Katmanı (`src/input`)
- **Sorumluluğu:** Klavye/fare ve dokunmatik ekran hareketlerini okuyup tek bir standart `InputState` nesnesine dönüştürmek:
  ```ts
  export interface InputState {
    moveX: number;         // -1 (sol) .. +1 (sağ)
    moveY: number;         // -1 (geri) .. +1 (ileri)
    lookDeltaX: number;    // Yatay kamera dönüşü
    lookDeltaY: number;    // Dikey kamera dönüşü
    fire: boolean;
    ads: boolean;
    reload: boolean;
    crouch: boolean;
    jump: boolean;
    sprint: boolean;
    walkSlow: boolean;
    weaponSlot: number | null;
  }
  ```
- **İletişim:** `InputManager`, aktif sağlayıcılardan (`KeyboardMouseProvider`, `TouchInputProvider`) gelen değerleri birleştirir ve `PlayerController` ile `WeaponManager`'a verir.
- **Genişletilebilirlik:** İleride oyun kumandası (Gamepad / Bluetooth controller) eklenmek istenirse yalnızca `GamepadProvider` yazılır; oyunun geri kalanında tek satır değişmez.

### 5.3. Oyuncu Sistemi (`src/player`)
- **Sorumluluğu:** Birinci şahıs hareket fiziği (yürüme, koşma, yavaş yürüme, çömelme, zıplama, yerçekimi), duvar çarpışması ve kamera açı sınırları (yukarı/aşağı bakışta takla atmayı önleme).
- **İletişim:** `InputState` alır; konum, hız ve duruş (ayakta/çömelmiş/havada) durumunu dışarı sunar. Adım attığında `player:footstep` olayı yayınlar.
- **Genişletilebilirlik:** İleride merdiven tırmanma veya kayma (slide) mekaniği eklenirse yalnızca `PlayerController` içine yeni hareket durumu olarak eklenir.

### 5.4. Silah Sistemi (`src/weapons`)
- **Sorumluluğu:** İki net parçaya ayrılır:
  1. `WeaponLogic` (**Saf Mantık — Babylon.js'e bağımlı değil**): Atış hızı (RPM), şarjör/yedek mermi, şarjör değiştirme zamanlayıcısı, geri tepme (recoil) vektörü, hareket ve ADS'e göre dağılma (spread) hesabı.
  2. `WeaponView` (**Görünüm ve Animasyon**): Birinci şahıs 3D silah modeli, nefes/yürüyüş sallanması, ADS geçiş interpolasyonu, namlu alevi ve dürbün katmanı.
- **Veri Odaklı Yapı:** Her silah `src/data/weapons.data.ts` içinde tanımlanır (hasar, atış hızı, şarjör, geri tepme, ADS FOV, menzil).
- **İletişim:** Ateş gerçekleştiğinde `weapon:fired`, şarjör değiştiğinde `weapon:reloaded`, mermi güncellendiğinde `weapon:ammoChanged` olaylarını yayınlar.
- **Genişletilebilirlik:** Yeni bir silah (ör. pompalı tüfek veya yeni bir tabanca) eklemek için çoğunlukla veri dosyasına yeni kayıt eklemek ve modelini bağlamak yeterlidir.

### 5.5. Çatışma ve Hasar Sistemi (`src/combat`)
- **Sorumluluğu:** Atış ışınının (raycast) hangi hedefe ve hangi vücut bölgesine (`head`, `torso`, `limb`) çarptığını değerlendirmek, mesafeye ve bölgeye göre hasar hesaplamak, `HealthComponent` üzerinden can düşmek.
- **İletişim:** `combat:hit`, `combat:damageTaken` ve `combat:killed` olaylarını yayınlar. HUD (hitmarker/hasar yönü), Ses (vuruş sesi) ve Skor sistemi bu olayları dinler.
- **Genişletilebilirlik:** İleride çelik yelek/kask (armor) veya el bombası alan hasarı (splash damage) eklendiğinde yalnızca `DamageSystem` kurallarına yeni hasar tipi eklenir.

### 5.6. Yapay Zekâ Botları (`src/ai`)
- **Sorumluluğu:** Botların çevreyi algılaması (`BotPerception`), durum kararları (`BotStateMachine`), haritada yön bulması (`WaypointGraph`) ve siper kullanması.
- **Tasarım Tercihi:** Ağır ve karmaşık NavMesh kütüphaneleri yerine önce haritadaki bağlantılı **Waypoint + Siper Noktası (Cover Node)** grafı kullanılır. Bu yaklaşım mobil işlemcide çok hafif çalışır, test etmesi ve hata ayıklaması kolaydır.
- **İletişim:** Botlar da tıpkı oyuncu gibi `HealthComponent` ve `WeaponLogic` (veya ortak ateşleme arayüzü) kullanır; böylece oyuncu ve bot aynı hasar kurallarına tabi olur.
- **Genişletilebilirlik:** İleride takım içi koordinasyon (bir bot bastırma ateşi açarken diğerinin yanlaması) `BotManager` seviyesinde eklenebilir.

### 5.7. Harita ve Çevre Sistemi (`src/world`)
- **Sorumluluğu:** Harita geometrisini yüklemek, çarpışma kutularını (collider), doğma noktalarını (spawn points), bot yol/siper noktalarını ve yüzey tiplerini (beton/metal/ahşap) sahneye kurmak.
- **Genişletilebilirlik:** İlk aşamalarda basit kutu harita (greybox) ile başlanır; Aşama 6'da `glTF/GLB` 3D harita dosyalarına geçildiğinde diğer sistemler (oyuncu, silah, bot) etkilenmez.

### 5.8. Raund ve Oyun Akışı (`src/game`)
- **Sorumluluğu:** Raund durum makinesi (`Warmup` → `Active` → `RoundEnd` → `MatchEnd`), zamanlayıcı, takım skorları ve yeniden doğma (respawn) koordinasyonu.
- **İletişim:** `combat:killed` olaylarını dinler; `round:started`, `round:ended`, `match:ended` olaylarını yayınlar.
- **Genişletilebilirlik:** Yeni oyun modu (ör. Bomba Kurma / İmha modu) mevcut raund altyapısının üzerine yeni kural seti olarak eklenebilir.

### 5.9. Ses, Grafik ve Arayüz (`src/audio`, `src/graphics`, `src/ui`)
- **`AudioManager`:** Olayları dinler, 3D konumsal sesleri çalar, aynı anda çok fazla sesin üst üste binip mobil cihazı kasmasını önlemek için eşzamanlı ses limiti uygular.
- **`QualityManager`:** Düşük / Orta / Yüksek profillerini uygular:
  - `engine.setHardwareScalingLevel(...)` (çözünürlük ölçeği — mobil GPU için en etkili performans kolu),
  - Gölge haritası (ShadowMap) açma/kapama ve çözünürlüğü,
  - Parçacık ve mermi izi üst limiti,
  - Görüş mesafesi (camera `maxZ`).
- **`UI` Katmanı:** HTML/CSS katmanı (DOM overlay) olarak tasarlanır.
  - **Neden Babylon GUI yerine HTML/CSS?** Mobil dokunmatik butonların çoklu dokunma (multi-touch) hassasiyeti, farklı telefon ekran oranlarına (notch, 20:9, 16:9) uyumu ve metin keskinliği HTML/CSS ile hem daha kolay hem daha performanslı yönetilir.

---

## 6. Performans ve Mobil Uyumluluk Stratejisi

Mobil cihazların (özellikle orta/alt segment Android telefonların) en büyük darboğazları **GPU doldurma hızı (fill-rate)**, **çizim çağrısı sayısı (draw calls)**, **bellek (RAM)** ve **çöp toplama takılmaları (GC spikes)** olur. Mimaride bunlara karşı şu önlemler baştan alınır:

1. **Çizim Çağrısı (Draw Call) Bütçesi:** Haritadaki statik parçalar mümkün olduğunca birleştirilir (mesh merging) veya tekrarlayan objeler (kutular, variller) `ThinInstance` / `Instance` ile çizilir.
2. **Çözünürlük Ölçekleme:** Yüksek piksel yoğunluklu telefonlarda (`devicePixelRatio = 3`) tam çözünürlük çizmek GPU'yu gereksiz yorar. `QualityManager` düşük/orta profillerde piksel oranını akıllıca sınırlar.
3. **Nesne Havuzu (Object Pooling):** Mermi izleri, mermi delikleri ve kıvılcım efektleri her atışta yeniden oluşturulup silinmez; önceden ayrılmış küçük bir havuzdan tekrar kullanılır. Bu, oyun ortasındaki anlık donmaları (GC stutter) engeller.
4. **Doku ve Model Disiplini:** 3D modellerde `glTF / GLB` formatı, mobilde makul poligon bütçesi ve gereksiz 4K dokular yerine 512x512 / 1024x1024 dokular hedeflenir.
5. **Kare Hızı Bağımsız Mantık:** Tüm hareketler `deltaTime` (kare süresi) ile çarpılır ve ani sekme/donmalarda oyuncunun duvardan geçmemesi için `deltaTime` üst sınırı (ör. en fazla `0.05s`) uygulanır.
6. **Gereksiz Üretimi Önleme:** Her karede çalışan `update()` fonksiyonları içinde sürekli yeni `Vector3` veya geçici nesne oluşturmak yerine yeniden kullanılabilir alanlar (pre-allocated vectors) kullanılır.

---

## 7. Test Edilebilirlik ve Sürdürülebilirlik

- **Saf Mantık Ayrımı:** `WeaponLogic`, `DamageSystem`, `HealthComponent`, `RoundStateMachine`, `BotStateMachine` gibi çekirdek sınıflar Babylon.js sahnesine doğrudan bağımlı olmadan yazılır. Böylece `Vitest` ile otomatik birim testleri saniyeler içinde çalıştırılabilir.
- **Küçük ve Bağımsız Aşamalar:** Her aşama sonunda oyun tarayıcıda açılıp elle de test edilecektir (hem PC klavye/fare hem tarayıcının mobil dokunmatik simülasyonu ile).
- **Kaynak Temizliği (`dispose`):** Her modül sahne kapanırken veya raund yenilenirken kendi dinleyicilerini ve 3D nesnelerini temizleyecek bir `dispose()` metoduna sahip olur (bellek sızıntısı önlenir).

---

## 8. Doğrulanması Gereken Teknik Konular (Açık Riskler)

Henüz kod yazmadığımız ve gerçek cihaz testi yapmadığımız için aşağıdaki başlıklar kesinleşmiş varsayılmaz; ilgili aşamalarda ölçülerek doğrulanacaktır:

1. **Android WebView WebGL2 Performansı:** Farklı Android cihazlarda Babylon.js'in gerçek FPS ve ısınma davranışı Aşama 6 ve Aşama 8'de test edilerek grafik profilleri kalibre edilecektir.
2. **Çoklu Dokunma (Multi-Touch) Kenar Durumları:** Aynı anda sol başparmak joystick, sağ başparmak nişan ve bir parmakla ateş etme senaryosu farklı mobil tarayıcılarda ve Android WebView'da özel olarak test edilmelidir.
3. **Babylon Yerleşik Çarpışma Sınırları:** Çok karmaşık merdiven/eğim geometrilerinde yerleşik elipsoid çarpışma yetersiz kalırsa harita tasarımında sade çarpışma rampaları kullanılacak veya gerektiğinde hafif bir fizik alternatifi yeniden değerlendirilecektir.
4. **Tarayıcı Ses Kilidi (Autoplay Policy):** Mobil tarayıcılar ilk kullanıcı dokunuşundan önce ses çalmaya izin vermez; `AudioManager` ilk dokunuşta ses motorunu uyandıracak şekilde tasarlanacaktır.

---

## 9. Aşama 1 Uygulama Sıralaması ve Katman Eşleşmesi (1.1 – 1.6)

Aşama 1 tek seferde değil, her biri bağımsız test edilebilen **6 alt aşama** halinde kurulur. Her alt aşama yalnızca kendi mimari katmanını ekler ve önceki katmanları bozmaz:

| Alt Aşama | Kurulan Mimari Katman | Temel Hedef ve Doğrulama Kapısı |
| :--- | :--- | :--- |
| **1.1 Proje İskeleti** | `src/core` + Vite/TS/Babylon/Vitest | Çalışan boş 3D sahne, `GameLoop`, `EventBus`, ilk birim testi. |
| **1.2 Greybox Harita** | `src/world` + `src/data` | Zemin, duvarlar, kutular, koridorlar, ışık ve çevre. |
| **1.3 Oyuncu Sistemi** | `src/input` (PC) + `src/player` | Birinci şahıs kamera, yürüme, koşma, yavaş yürüme, zıplama, çömelme. |
| **1.4 Fizik ve Çarpışma** | `src/player` + `src/world` (çarpışma) | Yerçekimi, `moveWithCollisions`, duvar kayması ve tavan kontrolü. |
| **1.5 Mobil Kontroller** | `src/input` (Mobil) + `src/ui` | Sanal joystick, kamera sürükleme ve `pointerId` tabanlı eş zamanlı çoklu dokunma. |
| **1.6 Test ve Optimizasyon** | `src/graphics` + `src/ui` (DebugHud) + `tests/` | PC & mobil tarayıcı testleri, FPS ölçümü, GC/bellek temizliği ve hata düzeltmeleri. |

- Her alt aşamanın kesin dosya listesi, tamamlanma kriteri ve test yöntemi `docs/DEVELOPMENT_ROADMAP.md` içinde tanımlanmıştır.
- Her alt aşama tamamlandığında sonuç proje sahibine inceleme için sunulur; onay alınmadan bir sonraki alt aşamaya geçilmez.
- Aşama 1 boyunca silah, bot, hasar, şarjör, dürbün, raund sistemi veya Android APK üretimi kapsam dışıdır.

