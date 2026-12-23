import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../../src/data/weapons';
import {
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
  });
});
