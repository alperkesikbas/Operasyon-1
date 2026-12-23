# OPERASYON 1 — Kodlama ve Çalışma Kuralları

> **Belge Amacı:** Bu belge, projede yazılacak her kod satırının uyması gereken teknik standartları ve proje sahibi ile adım adım nasıl çalışılacağını belirler. Proje büyüdüğünde kodun karmaşıklaşmasını ve bozulmasını önlemek için bağlayıcıdır.

---

## 1. Birlikte Çalışma Protokolü (Proje Sahibi Kuralları)

1. **Basit ve Net Türkçe:** Her yapılan işlem, teknik jargonla boğmadan anlaşılır Türkçe ile özetlenir. Teknik terim geçtiğinde ne işe yaradığı kısaca açıklanır.
2. **Küçük ve Kontrollü Adımlar:** Tek seferde bütün oyunu değiştiren devasa yamalar yapılmaz. Her aşama ve alt aşama küçük, bağımsız, test edilebilir ve geri alınabilir tutulur.
3. **Alt Aşama Onay Mekanizması:** Her alt aşama tamamlandığında sonuç, değişen dosyalar ve test çıktıları proje sahibine inceleme için sunulur; onay alınmadan bir sonraki alt aşamaya geçilmez.
4. **Dürüstlük ve Doğrulama:** Çalışmayan, eksik veya test edilmemiş hiçbir özellik çalışıyor gibi gösterilmez. İlgili aşama gelmeden (ör. Aşama 8'den önce Android APK oluşturulduğu gibi) tamamlanmamış çıktılar iddia edilmez.
5. **Mevcut Dosyaları ve Çalışan Sistemleri Koruma:** Önceki aşamalarda çalışan sistemler bozulmadan geliştirme yapılır; mevcut yorumlar ve dokümanlar korunur.

---

## 2. TypeScript ve Tip Güvenliği Kuralları

- `tsconfig.json` içinde **`"strict": true`** zorunludur.
- **`any` kullanımı yasaktır.** Tip belirsizse `unknown` kullanılır ve tip doğrulaması yapılır.
- Modüller arası veri alışverişi mutlaka açık `interface` veya `type` tanımlarıyla yapılır (ör. `InputState`, `WeaponConfig`, `DamageEvent`).
- Tüm ortak olaylar `EventBus` içinde tek bir tip haritasında (`GameEventMap`) tanımlanır; yazım hatasıyla yanlış olay adı dinlenmesi engellenir.

---

## 3. Modül Sınırları ve Bağımlılık Kuralları

Kodun "spagetti" (birbirine dolanmış) olmasını engellemek için katı sınırlar uygulanır:

| Kural | Doğru Yaklaşım | Yasak Yaklaşım |
| :--- | :--- | :--- |
| **Giriş (Input) İzolasyonu** | `PlayerController` ve `WeaponManager` yalnızca `InputState` okur. | Oyun mantığı içinde doğrudan `window.addEventListener("keydown")` veya dokunmatik olay dinlemek. |
| **Mantık / Görünüm Ayrımı** | `WeaponLogic` mermi ve atış kurallarını hesaplar; `WeaponView` sadece 3D modeli oynatır. | 3D animasyon sınıfının içinde mermi eksiltmek veya hasar hesaplamak. |
| **Arayüz (UI) İzolasyonu** | `UI` sadece olayları dinleyip ekranda gösterir ve kullanıcı girdisini `Input` veya `MatchManager`'a iletir. | HUD kodunun içinde doğrudan oyuncu canını veya bot konumunu değiştirmek. |
| **Veri Odaklılık** | Silah hasarı, hız, şarjör, bot tepki süresi `src/data/` altında tutulur. | Kodun ortasına açıklamasız sayılar ("magic numbers", ör. `damage = 34`) gömmek. |
| **Döngüsel Bağımlılık** | Tek yönlü akış (`data` → `core` → `sistemler` → `ui`). | A dosyasının B'yi, B'nin de A'yı import etmesi. |

---

## 4. Dosya ve İsimlendirme Standartları

- **Sınıflar ve Dosyalar:** `PascalCase` (ör. `PlayerController.ts`, `WeaponLogic.ts`).
- **Veri Dosyaları:** `camelCase.data.ts` (ör. `weapons.data.ts`, `bots.data.ts`).
- **Fonksiyonlar ve Değişkenler:** `camelCase` (ör. `calculateSpread()`, `ammoInMag`).
- **Sabitler:** `UPPER_SNAKE_CASE` (ör. `MAX_DELTA_TIME = 0.05`).
- **Dosya Uzunluğu:** Bir dosya mümkünse **250–300 satırı** aşmamalıdır. Büyüyen dosyalar sorumluluklarına göre alt modüllere bölünür.
- **Fonksiyon Uzunluğu:** Bir fonksiyon tek bir iş yapmalı ve rahatça okunabilir uzunlukta olmalıdır.

---

## 5. Mobil Performans ve Bellek Kuralları

Mobil cihazlarda akıcı FPS ve düşük pil tüketimi için şu kurallar **Aşama 1'den itibaren** uygulanır:

1. **Render Döngüsünde Sıfır Gereksiz Tahsis (Allocation):** Her karede çalışan `update(dt)` metodlarında sürekli `new Vector3()`, `new Matrix()` veya yeni dizi/nesne üretilmez; sınıf içinde önceden ayrılmış (reusable) geçici nesneler kullanılır.
2. **Temizlik (`dispose`) Zorunluluğu:** Her sistem oluşturduğu Babylon.js mesh, materyal, ses, zamanlayıcı ve `EventBus` dinleyicilerini kendi `dispose()` metodunda temizler.
3. **Nesne Havuzu (Object Pooling):** Sık üretilip yok edilen efektler (mermi izi, duvar deliği, kıvılcım) havuzdan tekrar kullanılır.
4. **Kare Süresi Sınırı (`deltaTime` clamp):** Tarayıcı sekmesi arka plana gidip geri döndüğünde fizik patlaması olmaması için `dt` en fazla `0.05` saniye ile sınırlandırılır.
5. **Üçüncü Parti Kütüphane Disiplini:** Babylon.js, TypeScript, Vite ve test araçları dışında gereksiz paket eklenmez; her yeni paket gerekçesiyle onaylanır.

---

## 6. Test ve Doğrulama Kuralları

- **Birim Testleri (Vitest):** Saf mantık sınıfları (`WeaponLogic`, `DamageSystem`, `HealthComponent`, `RoundStateMachine`, `BotStateMachine`) mutlaka otomatik birim testleriyle korunur.
- **Her Alt Aşama ve Aşama Sonu Kontrol Listesi:**
  1. TypeScript tip kontrolü (`tsc --noEmit`) hatasız geçer.
  2. Tüm birim testleri (`npm test`) geçer ve önceki sistemler bozulmamış olur.
  3. Üretim derlemesi (`npm run build`) hatasız tamamlanır.
  4. İlgili alt aşama için tanımlanan elle testler (PC ve/veya mobil görünüm) yapılır ve sonuç proje sahibinin onayına sunulur.

---

## 7. Git ve Versiyon Kontrol Kuralları

- Her aşama veya anlamlı küçük görev temiz, açıklayıcı bir commit ile kaydedilir (ör. `docs: add Stage 0 architecture and design documents`).
- Çalışmayan veya derlenmeyen kod ana dala (`main`) gönderilmez.
- Büyük değişiklikler veya dışa gönderim (`git push`) proje sahibinin bilgisi ve onayıyla yapılır.
