# OPERASYON 1 — Oyun Tasarım Dokümanı (GDD)

> **Belge Amacı:** Bu belge, **OPERASYON 1** oyununun nasıl oynanacağını, hangi hissi vereceğini ve 12 temel oyun sisteminin oyuncu gözünden nasıl çalışacağını sade bir Türkçe ile tanımlar. Kod yazılmadan önce "neyi yapıyoruz?" sorusunun tek kaynağıdır.

---

## 1. Oyun Özeti ve Vizyon

- **Oyun Adı:** OPERASYON 1
- **Tür:** Taktiksel Birinci Şahıs Nişancı (FPS)
- **Oynanış Tarzı:** Counter-Strike Mobile tarzında; hızlı değil kontrollü, nişan almaya ve pozisyon tutmaya ödül veren taktiksel çatışma.
- **Oyun Modu:** Tek oyunculu (yapay zekâ botlara karşı), tamamen **çevrimdışı (offline)** çalışır.
- **Hedef Platformlar:**
  - **Öncelikli hedef:** Android akıllı telefonlar (dokunmatik kontrol).
  - **Geliştirme ve test ortamı:** Web tarayıcısı (ilk prototipler doğrudan tarayıcıda oynanabilir olacak) ve PC (klavye + fare desteği).
- **Temel Tasarım Felsefesi:**
  - Karmaşık sistemler yerine **akıcı, net ve tatmin edici** temel çatışma hissi.
  - Düşük ve orta seviye Android cihazlarda bile takılmadan çalışabilecek ölçeklenebilir kalite.

---

## 2. Temel Oyun Döngüsü (Core Loop)

Oyuncunun bir maç boyunca yaşadığı döngü 5 adımdan oluşur:

1. **Raund Başlangıcı:** Oyuncu başlangıç bölgesinde (spawn) doğar, kısa bir hazırlık süresi (ör. 3–5 saniye) içinde silahını seçer veya kontrol eder.
2. **Pozisyon Alma:** Oyuncu haritadaki koridorlardan ilerler, siperleri kullanır, ayak seslerini dinler ve düşman botların gelebileceği açıları kontrol eder.
3. **Çatışma:** Düşman görüldüğünde nişan alır (ADS veya kalçadan), geri tepmeyi kontrol ederek ateş eder, gerektiğinde sipere çekilip şarjör değiştirir.
4. **Raund Sonucu:** Karşı takımdaki tüm botlar elendiğinde (veya raund süresi dolduğunda) raund biter, skor güncellenir.
5. **Yeni Raund / Maç Sonu:** Belirlenen raund sayısına (ör. ilk 7 raundu alan kazanır) ulaşılınca maç özet ekranı gösterilir ve tekrar oynama seçeneği sunulur.

---

## 3. 12 Temel Oyun Sistemi

### 3.1. Birinci Şahıs Oyuncu Sistemi
- **Hareketler:** İleri/geri, sağa/sola kayma (strafe), normal yürüyüş, sessiz yürüyüş, çömelme (crouch) ve zıplama.
- **Kamera:** Oyuncunun göz hizasında (ayakta ~1.70 m, çömelmiş ~1.10 m) yumuşak geçişli birinci şahıs kamera.
- **Fiziksel His:** Hareket başlangıcında ve duruşta hafif ivmelenme; havadayken yön kontrolünün kısıtlı olması (gerçekçi taktiksel his).
- **Engel ve Çarpışma:** Oyuncu duvarların içinden geçemez, merdiven veya küçük basamaklardan takılmadan çıkabilir.

### 3.2. Mobil Joystick ve Kamera Kontrolü (+ PC Desteği)
- **Mobil (Dokunmatik) Kontrol Düzeni:**
  - **Sol yarı (Sanal Joystick):** Sol başparmakla 360° hareket. Joystick kenara tam itildiğinde koşma/normal yürüyüş, hafif itildiğinde yavaş/sessiz yürüyüş.
  - **Sağ yarı (Kamera Alanı):** Sağ başparmağı sürükleyerek etrafa bakma ve nişan alma.
  - **Eylem Butonları (Sağ ve Sol Kenar):** Ateş (Fire), Nişan Al (ADS), Şarjör Değiştir (Reload), Çömel (Crouch), Zıpla (Jump), Silah Değiştir.
  - **İsteğe Bağlı Mobil Yardımcılar:** Ayarlardan açılıp kapatılabilen hafif nişan yardımı (aim assist) ve hassasiyet kaydırıcıları (genel bakış + ADS bakış ayrı ayrı).
- **PC (Klavye + Fare) Kontrol Düzeni:**
  - `W A S D`: Hareket
  - `Fare`: Kamera bakışı (Pointer Lock ile tam ekran FPS deneyimi)
  - `Sol Tık`: Ateş, `Sağ Tık`: ADS / Dürbün
  - `R`: Şarjör değiştir, `Ctrl` / `C`: Çömel, `Shift`: Yavaş/sessiz yürü, `Space`: Zıpla, `1-2-3`: Silah değiştir.
- **Kural:** Mobil ve PC kontrolleri oyunun içinde tamamen aynı komut dilini kullanır; oyun mantığı komutun dokunmatikten mi yoksa klavyeden mi geldiğini bilmek zorunda kalmaz.

### 3.3. Gerçekçi Silah Tutuşu ve Animasyonlar
- Ekranın sağ alt kısmında birinci şahıs silah görünümü (Viewmodel) yer alır.
- **Duruma Bağlı Hareketler:**
  - **Bekleme (Idle):** Hafif nefes alma salınımı.
  - **Yürüme (Walk Bob):** Adım ritmine uyumlu yumuşak sallanma.
  - **Kamera Gecikmesi (Weapon Sway):** Kamera hızlı çevrildiğinde silahın hafif gecikmeli takip etmesi.
  - **Eylem Animasyonları:** Silah çekme (equip), ateş tepmesi (kickback), şarjör değiştirme (reload), ADS pozisyonuna geçiş.
- **Önemli İlke:** Animasyonlar sadece görseldir; merminin çıkıp çıkmadığına veya şarjörün dolup dolmadığına oyun mantığı karar verir.

### 3.4. Ateş Etme ve Geri Tepme (Recoil) Sistemi
- **Atış Modları:** Silaha göre tekli (semi-auto) veya otomatik (full-auto).
- **Geri Tepme (Recoil):** Her atışta namlu belirli bir desenle yukarı ve hafif yanlara seker. Ateş kesildiğinde kamera yumuşakça eski hizasına yaklaşır.
- **İsabet ve Dağılma (Spread):**
  - Dururken ve çömelmişken en yüksek isabet.
  - Hareket ederken veya zıplarken mermi dağılması belirgin şekilde artar (Counter-Strike benzeri taktiksel disiplin).
- **Görsel Geri Bildirim:** Namlu alevi (muzzle flash), mermi izi (tracer — performans dostu), duvarlarda mermi deliği ve toz kıvılcımı.

### 3.5. Şarjör ve Mermi Yönetimi
- Her silahın iki mermi değeri vardır: **Şarjördeki Mermi** ve **Yedek Mermi** (ör. `30 / 90`).
- Şarjör boşaldığında ateş etmeye çalışılırsa "boş tetik" sesi çıkar ve (ayara bağlı olarak) otomatik şarjör değiştirme başlar.
- Şarjör değiştirme sırasında silah değiştirmek işlemi iptal eder.
- **Taktiksel vs. Boş Şarjör:** Şarjörde hâlâ mermi varken yapılan değişim, tamamen boş şarjör değişiminden biraz daha kısa sürebilir (veri dosyasından ayarlanabilir).

### 3.6. ADS ve Dürbün Sistemi
- **Standart Silahlar (ADS):** Nişan tuşuna basıldığında silah ekranın ortasına gelir, görüş açısı (FOV) hafifçe daralır, hareket hızı ve kamera hassasiyeti düşer, isabet artar.
- **Dürbünlü Silahlar (Keskin Nişancı):** Nişan alındığında tam ekran dürbün katmanı (scope overlay) açılır, yüksek yakınlaştırma uygulanır ve hassasiyet buna göre azaltılır.
- **Mobil Kolaylık:** Ayarlardan ADS için "Basılı Tut" veya "Aç/Kapa (Toggle)" seçilebilir.

### 3.7. Hasar ve Karakter Tepki Sistemi
- **Vücut Bölgelerine Göre Hasar:**
  - **Kafa (Headshot):** Yüksek çarpan (ör. 2.5x – 4x; taktiksel ödül).
  - **Gövde (Torso):** Standart hasar (1.0x).
  - **Kol/Bacak (Limbs):** Azaltılmış hasar (ör. 0.75x).
- **Oyuncuya Geri Bildirim:**
  - Düşmanı vurduğunda nişangah üzerinde kısa **vuruş işareti (hitmarker)** ve hafif ses (kafa vuruşunda farklı renk ve ses).
  - Hasar aldığında ekran kenarında kırmızı parlama ve **hasarın geldiği yönü gösteren ok**.
  - Sağlık (HP) `0` olduğunda ölüm kamerası ve kısa raund bekleme modu.

### 3.8. Yapay Zekâ Botları
- **Zorluk Seviyeleri:** Kolay, Orta, Zor.
  - Zorluk; botun hile yapmasıyla (duvar arkası görme) değil, **tepki süresi, isabet oranı ve siper kullanma sıklığı** ile belirlenir.
- **Algı Sistemi:**
  - **Görüş:** Belirli bir görüş açısı ve mesafesi içinde, arada engel (duvar/kutu) yoksa oyuncuyu fark eder.
  - **Duyma:** Yakındaki silah seslerini ve koşma ayak seslerini algılayıp o yöne dönebilir.
- **Durum Makinesi (State Machine):** Devriye → Şüphelenme/Arama → Çatışma → Siper Alma / Şarjör Değiştirme → Geri Çekilme.

### 3.9. Akıllı Düşman Hareketleri ve Siper Sistemi
- Haritada önceden işaretlenmiş **yol noktaları (waypoints)** ve **siper noktaları (cover points)** bulunur.
- Botlar açık alanda sabit durmaz; ateş altında kaldıklarında veya şarjörleri azaldığında en yakın güvenli sipere geçer.
- Siperden kısa süreliğine çıkıp ateş etme (peek) ve oyuncunun son görüldüğü konumu farklı bir koridordan çevirme (flank) davranışları hedeflenir.

### 3.10. Harita ve Çevre Sistemi
- **İlk Harita Konsepti ("İstasyon / Avlu"):**
  - Klasik taktiksel FPS tasarımına uygun **3 ana koridor** (Sol, Orta, Sağ) ve bunlar arasındaki bağlantı geçitleri.
  - Kısa, orta ve uzun menzilli çatışma alanları.
  - Net silüetler: Düşman botların arka plandan kolayca ayırt edilebilmesi için dengeli renk ve ışık kontrastı.
- **Çevre Etkileşimi:** Farklı yüzeyler (beton, metal, ahşap) için farklı ayak sesi ve mermi çarpma efekti.

### 3.11. Raund ve Skor Yönetimi
- **Oyun Modları (Aşama 7):**
  1. **Taktiksel Raund Modu (Ana Mod):** 5v5 veya 1v5 (ayarlanabilir) raund bazlı çatışma; ölen oyuncu bir sonraki raundda doğar.
  2. **Alıştırma / Ölüm Maçı Modu:** Hızlı yeniden doğma (respawn) ile nişan ve silah pratiği.
- **HUD Bilgileri:** Raund süresi, takım skorları, hayatta kalan oyuncu sayısı, sağ üstte öldürme akışı (kill feed), skor tablosu (scoreboard).

### 3.12. Ses, Grafik ve Performans Yönetimi
- **Ses:** 3D konumsal ses (düşmanın soldan mı sağdan mı ateş ettiği anlaşılır), silah sesleri, şarjör sesleri, ayak sesleri, kafa vuruşu sesi.
- **Grafik Ön Ayarları (Presets):**
  - **Düşük (Low):** Düşük çözünürlük ölçeği, gölgeler kapalı, basit efektler — eski Android cihazlar için akıcı FPS önceliği.
  - **Orta (Medium):** Dengeli çözünürlük, temel gölgeler, standart efektler.
  - **Yüksek (High):** Tam çözünürlük, dinamik gölgeler, gelişmiş ışıklandırma ve detaylar.
- **Performans Hedefi:** Hedeflenen akıcılık en az 30 FPS (düşük cihazlarda) ve 60 FPS (orta/yüksek cihazlarda). Gerçek cihaz değerleri Aşama 8'de Android testleriyle doğrulanacaktır.

---

## 4. Başlangıç Silah Seti (Taslak)

> **Not:** Aşağıdaki değerler başlangıç tasarım hedefleridir. Kesin oyun dengesi Aşama 2 ve Aşama 4'teki oynanış testleriyle ayarlanacaktır.

| Silah Kodu | Rol | Atış Modu | Şarjör / Yedek | Özellik |
| :--- | :--- | :--- | :--- | :--- |
| `rifle_ak` | Taarruz Tüfeği | Otomatik | 30 / 90 | Yüksek hasar, belirgin geri tepme |
| `smg_mp` | Hafif Makineli | Otomatik | 30 / 120 | Yüksek hareket hızı, yakın mesafe odaklı |
| `pistol_9mm` | İkincil Tabanca | Tekli | 12 / 48 | Hızlı çekme, acil durum silahı |
| `sniper_bolt` | Keskin Nişancı | Tekli (Sürgülü) | 5 / 20 | Dürbünlü, uzun menzil, çok yüksek hasar |

---

## 5. Mobil Arayüz (HUD) Ergonomi Planı

```
+-------------------------------------------------------------------+
| [Skor: 3 - 2]     [Süre: 01:45]              [Kill Feed]  [Ayar]  |
| [Mini Bilgi]                                                      |
|                                                                   |
|                                +                                  |
|                          (Nişangah)                               |
|                                                                   |
|   (  Sol  )                                    [ADS]   [Şarjör]   |
|   (Joystick)                                  [Çömel]  [ATEŞ]     |
|   [HP: 100]              [Silah 1|2]          [Zıpla]  [30 / 90]  |
+-------------------------------------------------------------------+
```

- Parmakların ekranın ortasını (nişan alanını) kapatmaması için tüm butonlar alt ve yan kenarlara yerleştirilir.
- Sol ve sağ alt köşeler telefonun tutuş açısına göre rahat erişilebilir boyutlarda tasarlanır.
