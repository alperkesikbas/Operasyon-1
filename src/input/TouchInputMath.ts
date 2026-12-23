export interface JoystickSample {
  /** -1 (sol) .. +1 (sağ) */
  x: number;
  /** -1 (geri) .. +1 (ileri) */
  y: number;
  /** Başparmak topuzunun piksel cinsinden sınırlı X kayması */
  knobX: number;
  /** Başparmak topuzunun piksel cinsinden sınırlı Y kayması */
  knobY: number;
  /** Joystick itme şiddeti (0..1) */
  magnitude: number;
}

/**
 * Sanal joystick'in merkezden sapmasını (dx, dy) maksimum yarıçap ve ölü bölgeye (deadzone)
 * göre normalize eder. Ekran Y ekseni aşağı arttığı için ileri (+y) ekseni ters çevrilir.
 */
export function computeJoystickVector(
  dx: number,
  dy: number,
  maxRadius: number,
  deadzone: number = 0.14,
): JoystickSample {
  if (maxRadius <= 0 || !Number.isFinite(dx) || !Number.isFinite(dy)) {
    return { x: 0, y: 0, knobX: 0, knobY: 0, magnitude: 0 };
  }

  const distance = Math.hypot(dx, dy);
  if (distance === 0) {
    return { x: 0, y: 0, knobX: 0, knobY: 0, magnitude: 0 };
  }

  const clampedDist = Math.min(distance, maxRadius);
  const scale = clampedDist / distance;
  const knobX = dx * scale;
  const knobY = dy * scale;

  const rawMagnitude = clampedDist / maxRadius;
  if (rawMagnitude <= deadzone) {
    return { x: 0, y: 0, knobX, knobY, magnitude: 0 };
  }

  const adjustedMagnitude = (rawMagnitude - deadzone) / (1 - deadzone);
  const dirX = dx / distance;
  const dirY = -dy / distance; // Ekran yukarısı -> oyun ilerisi (+1)

  return {
    x: dirX * adjustedMagnitude,
    y: dirY * adjustedMagnitude,
    knobX,
    knobY,
    magnitude: adjustedMagnitude,
  };
}
