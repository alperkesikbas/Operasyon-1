import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../../src/data/weapons';
import {
  RECOIL_CONFIG,
  WeaponSystem,
  calculateShotDamage,
  computeDynamicSpread,
} from '../../src/weapons/WeaponSystem';

const STANDING_STILL = { moveRatio: 0, crouching: false, grounded: true };

describe('WeaponSystem — Hasar ve Mesafe Düşüşü', () => {
  it('kafa, gövde ve bacak çarpanlarını doğru uygular', () => {
    const ak = WEAPONS.rifle_ak;
    const head = calculateShotDamage(ak, 'head', 0);
    const body = calculateShotDamage(ak, 'body', 0);
    const legs = calculateShotDamage(ak, 'legs', 0);

    expect(head).toBe(144); // 36 * 4.0
    expect(body).toBe(36); // 36 * 1.0
    expect(legs).toBe(27); // 36 * 0.75
  });

  it('mesafe arttıkça hasarı düşürür ve minMultiplier altına inmez', () => {
    const pistol = WEAPONS.pistol_9mm;
    const close = calculateShotDamage(pistol, 'body', 0);
    const mid = calculateShotDamage(pistol, 'body', 20);
    const extreme = calculateShotDamage(pistol, 'body', 200);

    expect(close).toBe(26);
    expect(mid).toBe(Math.round(26 * 0.8)); // 20m -> %20 düşüş
    expect(extreme).toBe(Math.round(26 * pistol.rangeFalloff.minMultiplier));
    expect(mid).toBeLessThan(close);
  });
});

describe('WeaponSystem — İsabet ve Tekrarlanabilir Sekme', () => {
  it('çömelme < durma < koşma < havada isabet dağılması sırasını korur', () => {
    const ak = WEAPONS.rifle_ak;
    const crouchSpread = computeDynamicSpread(ak, { moveRatio: 0, crouching: true, grounded: true }, 0);
    const standSpread = computeDynamicSpread(ak, STANDING_STILL, 0);
    const runSpread = computeDynamicSpread(ak, { moveRatio: 1, crouching: false, grounded: true }, 0);
    const airSpread = computeDynamicSpread(ak, { moveRatio: 0.5, crouching: false, grounded: false }, 0);

    expect(crouchSpread).toBeLessThan(standSpread);
    expect(standSpread).toBeLessThan(runSpread);
    expect(runSpread).toBeLessThan(airSpread);
  });

  it('aynı seri atışta tekrarlanabilir recoilPattern adımlarını üretir', () => {
    const ws1 = new WeaponSystem();
    const ws2 = new WeaponSystem();

    const s1a = ws1.update(0.016, true, false, STANDING_STILL);
    const s1b = ws1.update(0.12, true, false, STANDING_STILL);

    const s2a = ws2.update(0.016, true, false, STANDING_STILL);
    const s2b = ws2.update(0.12, true, false, STANDING_STILL);

    expect(s1a?.recoil).toEqual(s2a?.recoil);
    expect(s1b?.recoil).toEqual(s2b?.recoil);
    expect(s1b?.shotIndex).toBe(1);
  });
});

describe('WeaponSystem — Atış Modu, Şarjör ve Silah Değiştirme', () => {
  it('otomatik tüfekte RPM süresine uyarak seri ateş eder ve mermi düşer', () => {
    const ws = new WeaponSystem();
    const first = ws.update(0.016, true, false, STANDING_STILL);
    const tooEarly = ws.update(0.02, true, false, STANDING_STILL);
    const second = ws.update(0.1, true, false, STANDING_STILL);

    expect(first).not.toBeNull();
    expect(tooEarly).toBeNull();
    expect(second).not.toBeNull();
    expect(ws.getRuntimeState('rifle_ak').ammoInMag).toBe(28);
  });

  it('yarı otomatik tabancada tetik basılı tutulsa da bırakılıp basılmadan ikinci mermi atmaz', () => {
    const ws = new WeaponSystem();
    ws.selectSlot(2);
    // Çekme gecikmesini (0.18s) geç
    ws.update(0.2, false, false, STANDING_STILL);

    const first = ws.update(0.016, true, false, STANDING_STILL);
    const heldStill = ws.update(0.25, true, false, STANDING_STILL);
    ws.update(0.016, false, false, STANDING_STILL);
    const second = ws.update(0.016, true, false, STANDING_STILL);

    expect(first).not.toBeNull();
    expect(heldStill).toBeNull();
    expect(second).not.toBeNull();
    expect(ws.getRuntimeState('pistol_9mm').ammoInMag).toBe(10);
  });

  it('şarjör değiştirme süresi dolunca yedek mermiden doldurur ve silah değişince iptal olur', () => {
    const ws = new WeaponSystem();
    ws.update(0.016, true, false, STANDING_STILL);
    ws.update(0.12, true, false, STANDING_STILL);
    expect(ws.getRuntimeState('rifle_ak').ammoInMag).toBe(28);

    // Manuel şarjör başlat ve yarıda silah değiştirerek iptal et
    ws.update(0.016, false, true, STANDING_STILL);
    expect(ws.getHudSnapshot().isReloading).toBe(true);
    ws.selectSlot(2);
    expect(ws.getHudSnapshot().isReloading).toBe(false);

    // Geri AK'ye dönüp şarjör değişimini tamamla
    ws.selectSlot(1);
    ws.update(0.016, false, true, STANDING_STILL);
    ws.update(WEAPONS.rifle_ak.reloadDurationSeconds + 0.05, false, false, STANDING_STILL);

    expect(ws.getHudSnapshot().isReloading).toBe(false);
    expect(ws.getRuntimeState('rifle_ak').ammoInMag).toBe(30);
    expect(ws.getRuntimeState('rifle_ak').reserveAmmo).toBe(88);
  });

  it('tüm silahlar başlangıçta tam şarjör ve tam yedek mermiyle başlar (asla 0/0 olmaz)', () => {
    const ws = new WeaponSystem();
    const akHud = ws.getHudSnapshot();
    expect(akHud.ammoInMag).toBe(WEAPONS.rifle_ak.magSize);
    expect(akHud.reserveAmmo).toBe(WEAPONS.rifle_ak.reserveAmmo);
    expect(akHud.ammoInMag).toBeGreaterThan(0);

    ws.selectSlot(2);
    const pistolHud = ws.getHudSnapshot();
    expect(pistolHud.ammoInMag).toBe(WEAPONS.pistol_9mm.magSize);
    expect(pistolHud.reserveAmmo).toBe(WEAPONS.pistol_9mm.reserveAmmo);
    expect(pistolHud.ammoInMag).toBeGreaterThan(0);

    ws.selectSlot(3);
    const awpHud = ws.getHudSnapshot();
    expect(awpHud.ammoInMag).toBe(5);
    expect(awpHud.reserveAmmo).toBe(30);
  });
});

describe('WeaponSystem — AWP-M, Çift Kademeli Dürbün, Bıçak ve Silaha Göre Hız', () => {
  it('AWP-M kafa (400), gövde (115) ve bacak (85) hasarlarını doğru hesaplar', () => {
    const awp = WEAPONS.sniper_awp;
    expect(calculateShotDamage(awp, 'head', 0)).toBe(400);
    expect(calculateShotDamage(awp, 'body', 0)).toBe(115);
    expect(calculateShotDamage(awp, 'legs', 0)).toBe(85);
  });

  it('AWP-M dürbün döngüsü (0 -> 1 -> 2 -> 0) FOV daraltır ve ateş edince dürbünden çıkar', () => {
    const ws = new WeaponSystem();
    ws.selectSlot(3);
    ws.update(0.25, false, false, STANDING_STILL);

    const baseFov = 1.05;
    expect(ws.getScopeLevel()).toBe(0);
    expect(ws.getTargetFovRadians(baseFov)).toBeCloseTo(baseFov);

    // 1. kademe zoom
    expect(ws.toggleScope()).toBe(1);
    const fov1 = ws.getTargetFovRadians(baseFov);
    expect(fov1).toBeLessThan(baseFov);

    // 2. kademe zoom (daha dar FOV)
    expect(ws.toggleScope()).toBe(2);
    const fov2 = ws.getTargetFovRadians(baseFov);
    expect(fov2).toBeLessThan(fov1);

    // 3. basışta dürbün kapanır
    expect(ws.toggleScope()).toBe(0);
    expect(ws.getTargetFovRadians(baseFov)).toBeCloseTo(baseFov);

    // Dürbün açıkken ateş edince dürbünden çıkıp kurma gecikmesine girer
    expect(ws.toggleScope()).toBe(1);
    const shot = ws.update(0.016, true, false, STANDING_STILL);
    expect(shot).not.toBeNull();
    expect(shot?.wasScoped).toBe(true);
    // AWP dürbünlü ilk atışta sıfır sprey/aimOffset sapmasıyla tam nişangâh merkezine gider (kafa üstünden aşmaz)
    expect(shot?.aimOffset).toEqual({ yaw: 0, pitch: 0 });
    expect(shot?.spreadRadians).toBeLessThan(0.0005);
    expect(ws.getScopeLevel()).toBe(0);
    // Kurma gecikmesi sürerken tekrar dürbün açılmaz
    expect(ws.toggleScope()).toBeNull();
    // Kurma gecikmesi bitince tekrar hazır olur
    ws.update(1.6, false, false, STANDING_STILL);
    expect(ws.toggleScope()).toBe(1);
  });

  it('AWP-M dürbünsüz veya yürürken yüksek sapmalı, dürbün açık ve sabitken nokta atışıdır', () => {
    const awp = WEAPONS.sniper_awp;
    const unscopedStand = computeDynamicSpread(awp, STANDING_STILL, 0, 0);
    const scopedStand = computeDynamicSpread(awp, STANDING_STILL, 0, 1);
    const scopedMoving = computeDynamicSpread(
      awp,
      { moveRatio: 0.8, crouching: false, grounded: true },
      0,
      1,
    );

    expect(scopedStand).toBeLessThan(0.001);
    expect(unscopedStand).toBeGreaterThan(scopedStand * 50);
    expect(scopedMoving).toBeGreaterThan(scopedStand * 50);
  });

  it('Taktik Bıçak sınırsız kullanım ve kısa menzile sahiptir', () => {
    const ws = new WeaponSystem();
    ws.selectSlot(4);
    ws.update(0.25, false, false, STANDING_STILL);

    const knife = ws.getActiveWeapon();
    expect(knife.fireMode).toBe('melee');
    expect(knife.rangeFalloff.maxRange).toBeLessThanOrEqual(3.0);
    expect(knife.rangeFalloff.maxRange).toBeGreaterThan(1.5);
    expect(ws.startReload()).toBe(false);

    const swing1 = ws.update(0.016, true, false, STANDING_STILL);
    const swing2 = ws.update(0.5, true, false, STANDING_STILL);
    expect(swing1).not.toBeNull();
    expect(swing2).not.toBeNull();
    expect(ws.getHudSnapshot().isMelee).toBe(true);
  });

  it('Silaha göre hareket hızı sırası: Bıçak > Tabanca > AK-47M > AWP-M > AWP Dürbünlü', () => {
    const ws = new WeaponSystem();
    const akSpeed = ws.getMovementSpeedMultiplier();

    ws.selectSlot(2);
    const pistolSpeed = ws.getMovementSpeedMultiplier();

    ws.selectSlot(4);
    const knifeSpeed = ws.getMovementSpeedMultiplier();

    ws.selectSlot(3);
    ws.update(0.25, false, false, STANDING_STILL);
    const awpSpeed = ws.getMovementSpeedMultiplier();
    ws.toggleScope();
    const awpScopedSpeed = ws.getMovementSpeedMultiplier();

    expect(knifeSpeed).toBeGreaterThan(pistolSpeed);
    expect(pistolSpeed).toBeGreaterThan(akSpeed);
    expect(akSpeed).toBeGreaterThan(awpSpeed);
    expect(awpSpeed).toBeGreaterThan(awpScopedSpeed);
  });

  it('Q (selectPreviousWeapon) bir önceki silaha geri döner', () => {
    const ws = new WeaponSystem();
    expect(ws.getActiveWeapon().id).toBe('rifle_ak');
    ws.selectSlot(3);
    expect(ws.getActiveWeapon().id).toBe('sniper_awp');
    expect(ws.selectPreviousWeapon()).toBe(true);
    expect(ws.getActiveWeapon().id).toBe('rifle_ak');
  });
});

describe('WeaponSystem — CS2 Öğrenilebilir AK-47M Sprey Deseni ve Eksponansiyel Toparlanma', () => {
  it('AK-47M ilk 2 mermide nişangâha yakın kalır, devamında yukarı kalkıp sağ-sol-sağ salınır', () => {
    const pattern = RECOIL_CONFIG.akSprayPattern;
    expect(pattern.length).toBe(30);

    // İlk 2 mermi nişangâha yakın
    expect(Math.abs(pattern[0]!.yaw)).toBeLessThanOrEqual(0.001);
    expect(Math.abs(pattern[1]!.yaw)).toBeLessThanOrEqual(0.002);
    expect(pattern[0]!.pitch).toBeLessThan(pattern[3]!.pitch);
    expect(pattern[1]!.pitch).toBeLessThan(pattern[4]!.pitch);

    // 30 mermilik spreyde: yukarı yükseliş -> sağa -> sola -> sağa fazları
    const ws = new WeaponSystem();
    const shots = [];
    for (let i = 0; i < 26; i += 1) {
      const s = ws.update(i === 0 ? 0.016 : 0.11, true, false, STANDING_STILL);
      if (s) {
        shots.push(s);
      }
    }
    expect(shots.length).toBe(26);
    expect(shots[0]!.sprayIndex).toBe(0);
    expect(shots[1]!.sprayIndex).toBe(1);
    expect(shots[0]!.aimOffset.pitch).toBeLessThan(shots[5]!.aimOffset.pitch);

    const rightPhaseYaw = shots.slice(7, 11).reduce((acc, s) => acc + s.recoil.yaw, 0);
    const leftPhaseYaw = shots.slice(12, 19).reduce((acc, s) => acc + s.recoil.yaw, 0);
    const returnRightYaw = shots.slice(21, 26).reduce((acc, s) => acc + s.recoil.yaw, 0);

    expect(rightPhaseYaw).toBeGreaterThan(0.02);
    expect(leftPhaseYaw).toBeLessThan(-0.05);
    expect(returnRightYaw).toBeGreaterThan(0.03);
  });

  it('ateş kesilince sprey indeksi ve nişan sapması eksponansiyel (yumuşak sönümlemeli) toparlanır', () => {
    const ws = new WeaponSystem();
    for (let i = 0; i < 8; i += 1) {
      ws.update(i === 0 ? 0.016 : 0.11, true, false, STANDING_STILL);
    }

    const peak = ws.getRecoilState();
    expect(peak.sprayProgress).toBeGreaterThanOrEqual(7);
    expect(peak.aimPitch).toBeGreaterThan(0.04);

    // İlk 0.15s düşüşü, ikinci 0.15s düşüşünden büyük olmalıdır (eksponansiyel eğri)
    ws.update(0.15, false, false, STANDING_STILL);
    const mid1 = ws.getRecoilState();
    ws.update(0.15, false, false, STANDING_STILL);
    const mid2 = ws.getRecoilState();

    const drop1 = peak.aimPitch - mid1.aimPitch;
    const drop2 = mid1.aimPitch - mid2.aimPitch;
    expect(mid1.aimPitch).toBeLessThan(peak.aimPitch);
    expect(mid2.aimPitch).toBeLessThan(mid1.aimPitch);
    expect(drop1).toBeGreaterThan(drop2);

    // Yeterli bekleme sonunda tamamen sıfırlanır
    ws.update(1.5, false, false, STANDING_STILL);
    const settled = ws.getRecoilState();
    expect(settled.sprayProgress).toBe(0);
    expect(settled.aimPitch).toBe(0);
    expect(settled.aimYaw).toBe(0);
  });

  it('çömelme sekme şiddetini ve sprey dağılmasını azaltır, dinamik crosshair artıp toparlanır', () => {
    const standWs = new WeaponSystem();
    const crouchWs = new WeaponSystem();

    const standShot = standWs.update(0.016, true, false, STANDING_STILL);
    const crouchShot = crouchWs.update(0.016, true, false, {
      moveRatio: 0,
      crouching: true,
      grounded: true,
    });

    expect(crouchShot!.recoil.pitch).toBeLessThan(standShot!.recoil.pitch);
    expect(crouchShot!.spreadRadians).toBeLessThan(standShot!.spreadRadians);

    // Seri atışta crosshairSpreadFactor artar, ateş kesilince düşer
    for (let i = 0; i < 6; i += 1) {
      standWs.update(0.11, true, false, STANDING_STILL);
    }
    const sprayingCrosshair = standWs.getHudSnapshot().crosshairSpreadFactor;
    standWs.update(1.2, false, false, STANDING_STILL);
    const recoveredCrosshair = standWs.getHudSnapshot().crosshairSpreadFactor;

    expect(sprayingCrosshair).toBeGreaterThan(recoveredCrosshair);
  });

  it('9MM hızlı toparlanan keskin dikey tepmeye, AWP mevcut atış süresine sığan sürgü döngüsüne sahiptir', () => {
    // 9MM hızlı toparlanma: AK-47M'den daha yüksek recoveryRate ve kısa keskin dikey tepme
    expect(WEAPONS.pistol_9mm.recoilRecoveryRate).toBeGreaterThan(WEAPONS.rifle_ak.recoilRecoveryRate);
    expect(RECOIL_CONFIG.pistolRecoilPattern[0]!.pitch).toBeGreaterThan(0.007);
    expect(Math.abs(RECOIL_CONFIG.pistolRecoilPattern[0]!.yaw)).toBe(0);

    // 9MM kızak blowback süresi atış aralığından (60/380 ≈ 0.158s) kısa kalır
    const pistolShotInterval = 60 / WEAPONS.pistol_9mm.rpm;
    const blowbackTotal =
      RECOIL_CONFIG.pistolBlowback.snapOutSeconds + RECOIL_CONFIG.pistolBlowback.returnSeconds;
    expect(blowbackTotal).toBeLessThan(pistolShotInterval);

    // AWP tek atış sürgü çekme döngüsü mevcut kurma gecikmesine (60/41 ≈ 1.46s) rahatça sığar
    const awpShotInterval = 60 / WEAPONS.sniper_awp.rpm;
    const boltTotal =
      RECOIL_CONFIG.awpBoltCycle.delaySeconds + RECOIL_CONFIG.awpBoltCycle.durationSeconds;
    expect(boltTotal).toBeLessThan(awpShotInterval);
    expect(RECOIL_CONFIG.cameraPunch.sniper_awp.aimPunchPitch).toBeGreaterThan(
      RECOIL_CONFIG.cameraPunch.rifle_ak.aimPunchPitch,
    );

    // Bıçak savurma yayı atış aralığından (60/150 = 0.4s) hızlıdır
    const knifeInterval = 60 / WEAPONS.knife_tactical.rpm;
    expect(RECOIL_CONFIG.knifeSlash.durationSeconds).toBeLessThan(knifeInterval);
  });
});

