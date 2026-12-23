import { describe, expect, it } from 'vitest';
import { computeJoystickVector } from '../../src/input/TouchInputMath';

describe('TouchInputMath (Sanal Joystick)', () => {
  it('ölü bölge (deadzone) içindeki küçük titreşimleri 0 olarak filtreler', () => {
    const sample = computeJoystickVector(3, -2, 50, 0.14);
    expect(sample.x).toBe(0);
    expect(sample.y).toBe(0);
    expect(sample.magnitude).toBe(0);
  });

  it('yukarı tam itişte ileri (+y = 1) ve sınırlı topuz konumu üretir', () => {
    const sample = computeJoystickVector(0, -120, 46, 0.14);
    expect(sample.x).toBeCloseTo(0);
    expect(sample.y).toBeCloseTo(1);
    expect(sample.knobX).toBeCloseTo(0);
    expect(sample.knobY).toBeCloseTo(-46);
    expect(sample.magnitude).toBeCloseTo(1);
  });

  it('çapraz itişte vektörü birim çemberde tutar (hız hilesi olmaz)', () => {
    const sample = computeJoystickVector(100, -100, 46, 0.14);
    const length = Math.hypot(sample.x, sample.y);
    expect(length).toBeCloseTo(1);
    expect(Math.hypot(sample.knobX, sample.knobY)).toBeCloseTo(46);
  });

  it('geçersiz girdilerde güvenli sıfır değer döndürür', () => {
    const sample = computeJoystickVector(Number.NaN, 10, 46);
    expect(sample).toEqual({ x: 0, y: 0, knobX: 0, knobY: 0, magnitude: 0 });
  });
});
