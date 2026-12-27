import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import '@babylonjs/core/Collisions/collisionCoordinator';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { DEFAULT_PLAYER_CONFIG, PlayerConfig } from '../data/player.data';
import { InputManager } from '../input/InputManager';
import { ControlSettings } from '../settings/settingsStore';
import { clampPitch, resolveMoveSpeed } from './PlayerState';

export interface PlayerControllerOptions {
  scene: Scene;
  inputManager: InputManager;
  config?: PlayerConfig;
  isTouchDevice?: boolean;
}

/**
 * Aşama 1.3: Birinci Şahıs (FPS) Oyuncu Kontrolcüsü.
 * - Göz hizasında UniversalCamera kullanır.
 * - scene.collisionsEnabled, ellipsoid ve applyGravity ile çarpışma + yerçekimini yönetir.
 * - Ortak InputManager üzerinden hem masaüstü (WASD + Pointer Lock) hem mobil (Multi-Touch) çalışır.
 * - Render döngüsünde sıfır gereksiz Vector3 tahsisi yapar.
 */
export class PlayerController {
  public readonly camera: UniversalCamera;

  private readonly scene: Scene;
  private readonly inputManager: InputManager;
  private readonly config: PlayerConfig;
  private readonly isTouchDevice: boolean;

  // Render döngüsünde yeniden kullanılan (zero-allocation) vektörler
  private readonly forwardVec = new Vector3();
  private readonly rightVec = new Vector3();
  private readonly moveVec = new Vector3();

  private currentEllipsoidY: number;
  private verticalVelocity = -0.35;
  private lastPositionY: number;
  private grounded = true;
  private airborneFrames = 0;
  private lastMoveRatio = 0;
  private lastCrouching = false;
  private lastWalkingSlow = false;
  private lastStrafeX = 0;
  private lastLookDeltaX = 0;
  private lastLookDeltaY = 0;
  private weaponSpeedMultiplier = 1;
  private lookSensitivityMultiplier = 1;
  private mouseSensitivityScale = 1;
  private touchSensitivityScale = 1;
  private invertY = false;
  private baseFovRadians: number;
  private targetFovRadians: number;
  // Kısa kamera aim-punch yayı ve mikro FOV tepkisi
  private punchPitch = 0;
  private punchPitchVel = 0;
  private punchYaw = 0;
  private punchYawVel = 0;
  private punchStiffness = 260;
  private punchDamping = 26;
  private fovKickOffset = 0;
  private fovRecoveryRate = 15;
  private disposed = false;

  constructor(options: PlayerControllerOptions) {
    this.scene = options.scene;
    this.inputManager = options.inputManager;
    this.config = options.config ?? DEFAULT_PLAYER_CONFIG;
    this.isTouchDevice = options.isTouchDevice ?? false;
    this.baseFovRadians = this.config.fovRadians;
    this.targetFovRadians = this.baseFovRadians;

    // Sahne genelinde çarpışmayı aç; dikey ivmeyi deltaTime ile yönettiğimiz için
    // scene.gravity yalnızca hafif zemin tutma değeri taşır (zıplamayı bastırmaz).
    this.scene.collisionsEnabled = true;
    this.scene.gravity = new Vector3(0, -0.02, 0);

    // Açık başlangıç noktasında, göz hizasında UniversalCamera
    const spawn = this.config.spawnPosition;
    this.camera = new UniversalCamera(
      'fps-player-camera',
      new Vector3(spawn.x, spawn.y, spawn.z),
      this.scene,
    );
    this.camera.setTarget(
      new Vector3(
        this.config.spawnTarget.x,
        this.config.spawnTarget.y,
        this.config.spawnTarget.z,
      ),
    );

    // Varsayılan Babylon ok tuşu/sürükleme girişlerini kapat; tüm kontrol InputManager'dan gelir
    this.camera.inputs.clear();
    this.camera.inertia = 0;
    this.camera.fov = this.config.fovRadians;
    this.camera.minZ = 0.08;
    this.camera.maxZ = 380;

    // Harita ölçeğine uygun çarpışma kapsülü (ellipsoid) ve yerçekimi
    this.currentEllipsoidY = this.config.ellipsoid.y;
    this.camera.ellipsoid = new Vector3(
      this.config.ellipsoid.x,
      this.currentEllipsoidY,
      this.config.ellipsoid.z,
    );
    this.camera.ellipsoidOffset = new Vector3(0, -0.15, 0);
    this.camera.checkCollisions = true;
    this.camera.applyGravity = true;
    this.camera.needMoveForGravity = true;

    this.lastPositionY = this.camera.position.y;
    this.scene.activeCamera = this.camera;
  }

  public setWeaponSpeedMultiplier(multiplier: number): void {
    this.weaponSpeedMultiplier = Number.isFinite(multiplier) ? Math.max(0.2, multiplier) : 1;
  }

  public setTargetFovRadians(fovRadians: number): void {
    if (Number.isFinite(fovRadians) && fovRadians > 0.05 && fovRadians < Math.PI) {
      this.targetFovRadians = fovRadians;
    }
  }

  public setLookSensitivityMultiplier(multiplier: number): void {
    this.lookSensitivityMultiplier = Number.isFinite(multiplier) ? Math.max(0.1, multiplier) : 1;
  }

  public getDefaultFovRadians(): number {
    return this.baseFovRadians;
  }

  /**
   * Fare/dokunmatik hassasiyet, Invert Y ve güvenli FOV ayarlarını anlık uygular.
   */
  public applyControlSettings(settings: Readonly<ControlSettings>): void {
    this.mouseSensitivityScale = Math.max(0.2, Math.min(3.0, settings.mouseSensitivity));
    this.touchSensitivityScale = Math.max(0.3, Math.min(3.0, settings.touchSensitivity));
    this.invertY = settings.invertY;
    const clampedDeg = Math.max(50, Math.min(82, settings.fovDegrees));
    this.baseFovRadians = (clampedDeg * Math.PI) / 180;
  }

  public update(deltaSeconds: number): void {
    if (this.disposed || deltaSeconds <= 0) {
      return;
    }

    const input = this.inputManager.getState();

    // 0. Dürbün / normal görüş açısı (FOV) geçişi + mikro FOV ateş tepkisi
    if (Math.abs(this.fovKickOffset) > 0.0001) {
      this.fovKickOffset *= Math.exp(-this.fovRecoveryRate * deltaSeconds);
      if (Math.abs(this.fovKickOffset) < 0.0001) {
        this.fovKickOffset = 0;
      }
    }
    const desiredFov = this.targetFovRadians + this.fovKickOffset;
    const fovDiff = desiredFov - this.camera.fov;
    if (Math.abs(fovDiff) > 0.0005) {
      this.camera.fov += fovDiff * Math.min(1, deltaSeconds * 22);
    } else {
      this.camera.fov = desiredFov;
    }

    // 0b. Kısa yaylı kamera aim-punch sönümlemesi (yalnızca delta uygulanır, fare kontrolüyle çakışmaz)
    if (
      Math.abs(this.punchPitch) > 0.00005 ||
      Math.abs(this.punchPitchVel) > 0.0001 ||
      Math.abs(this.punchYaw) > 0.00005 ||
      Math.abs(this.punchYawVel) > 0.0001
    ) {
      const stepDt = Math.min(deltaSeconds, 0.033);
      const prevPitch = this.punchPitch;
      const prevYaw = this.punchYaw;

      const pitchAcc = -this.punchStiffness * this.punchPitch - this.punchDamping * this.punchPitchVel;
      this.punchPitchVel += pitchAcc * stepDt;
      this.punchPitch += this.punchPitchVel * stepDt;

      const yawAcc = -this.punchStiffness * this.punchYaw - this.punchDamping * this.punchYawVel;
      this.punchYawVel += yawAcc * stepDt;
      this.punchYaw += this.punchYawVel * stepDt;

      const deltaPitch = this.punchPitch - prevPitch;
      const deltaYaw = this.punchYaw - prevYaw;
      this.camera.rotation.x = clampPitch(
        this.camera.rotation.x - deltaPitch,
        this.config.maxPitchRadians,
      );
      this.camera.rotation.y += deltaYaw;

      if (
        Math.abs(this.punchPitch) < 0.00005 &&
        Math.abs(this.punchPitchVel) < 0.0005
      ) {
        this.punchPitch = 0;
        this.punchPitchVel = 0;
      }
      if (
        Math.abs(this.punchYaw) < 0.00005 &&
        Math.abs(this.punchYawVel) < 0.0005
      ) {
        this.punchYaw = 0;
        this.punchYawVel = 0;
      }
    }

    // 1. Kamera bakış dönüşü (yaw & sınırlı pitch)
    const baseLookSensitivity = this.isTouchDevice
      ? this.config.touchLookSensitivity * this.touchSensitivityScale
      : this.config.mouseSensitivity * this.mouseSensitivityScale;
    const lookSensitivity = baseLookSensitivity * this.lookSensitivityMultiplier;
    const ySign = this.invertY ? -1 : 1;

    this.lastLookDeltaX = input.lookDeltaX;
    this.lastLookDeltaY = input.lookDeltaY * ySign;
    if (input.lookDeltaX !== 0 || input.lookDeltaY !== 0) {
      this.camera.rotation.y += input.lookDeltaX * lookSensitivity;
      this.camera.rotation.x = clampPitch(
        this.camera.rotation.x + input.lookDeltaY * ySign * lookSensitivity,
        this.config.maxPitchRadians,
      );
    }

    // 2. Zemin kontrolü (zıplama başlangıç karelerini atlayarak inişi algıla)
    const dy = this.camera.position.y - this.lastPositionY;
    if (!this.grounded) {
      this.airborneFrames += 1;
      if (this.airborneFrames > 2 && this.verticalVelocity <= 0 && Math.abs(dy) < 0.012) {
        this.grounded = true;
        this.verticalVelocity = -0.35;
      }
    } else if (dy < -0.04) {
      // Platformdan/rampadan aşağı adım atıldığında havaya geçiş
      this.grounded = false;
      this.airborneFrames = 3;
    }

    // 3. Çömelme geçişi (ellipsoid yüksekliği yumuşakça alçalır/yükselir)
    const standingHalfH = this.config.ellipsoid.y;
    const crouchHalfH =
      standingHalfH * (this.config.crouchEyeHeight / this.config.standingEyeHeight);
    const targetHalfH = input.crouch ? crouchHalfH : standingHalfH;
    const lerpFactor = Math.min(1, deltaSeconds * this.config.crouchTransitionSpeed);
    const nextHalfH =
      this.currentEllipsoidY + (targetHalfH - this.currentEllipsoidY) * lerpFactor;

    if (Math.abs(nextHalfH - this.currentEllipsoidY) > 0.0005) {
      const heightDiff = nextHalfH - this.currentEllipsoidY;
      this.currentEllipsoidY = nextHalfH;
      this.camera.ellipsoid.y = this.currentEllipsoidY;
      if (heightDiff > 0) {
        this.camera.position.y += heightDiff;
      }
    }

    // 4. Zıplama (yerdeyken ve çömelmemişken gerçek deltaTime dikey itişi)
    if (input.jump && this.grounded && !input.crouch) {
      this.verticalVelocity = this.config.jumpImpulse;
      this.grounded = false;
      this.airborneFrames = 0;
    }

    // Dikey yerçekimi ivmelenmesi (FPS'ten bağımsız)
    if (!this.grounded) {
      this.verticalVelocity = Math.max(-18.0, this.verticalVelocity - 18.0 * deltaSeconds);
    }

    // 5. Yatay hareket (kamera yaw açısına göre ileri + yan vektörler, deltaTime uyumlu)
    const yaw = this.camera.rotation.y;
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);

    this.forwardVec.set(sinYaw, 0, cosYaw);
    this.rightVec.set(cosYaw, 0, -sinYaw);

    const speed = resolveMoveSpeed(input, this.config, this.weaponSpeedMultiplier);
    const inputMag = Math.min(1, Math.hypot(input.moveX, input.moveY));
    this.lastMoveRatio = Math.min(1, inputMag * (speed / this.config.walkSpeed));
    this.lastCrouching = input.crouch;
    this.lastWalkingSlow = input.walkSlow && !input.crouch;
    this.lastStrafeX = input.moveX;

    const stepDistance = speed * deltaSeconds;

    this.moveVec.set(
      (this.forwardVec.x * input.moveY + this.rightVec.x * input.moveX) * stepDistance,
      this.verticalVelocity * deltaSeconds,
      (this.forwardVec.z * input.moveY + this.rightVec.z * input.moveX) * stepDistance,
    );

    this.lastPositionY = this.camera.position.y;

    // Babylon.js yerleşik çarpışma sistemine kare hareketini aktar
    this.camera.cameraDirection.copyFrom(this.moveVec);
  }

  public getMovementContext(): {
    moveRatio: number;
    crouching: boolean;
    grounded: boolean;
    walkingSlow: boolean;
    strafeX: number;
    lookDeltaX: number;
    lookDeltaY: number;
  } {
    return {
      moveRatio: this.lastMoveRatio,
      crouching: this.lastCrouching,
      grounded: this.grounded,
      walkingSlow: this.lastWalkingSlow,
      strafeX: this.lastStrafeX,
      lookDeltaX: this.lastLookDeltaX,
      lookDeltaY: this.lastLookDeltaY,
    };
  }

  public getYawRadians(): number {
    return this.camera.rotation.y;
  }

  /**
   * Jiroskop gibi ikincil bakış kaynaklarının radyan deltasını mevcut pitch limitleriyle
   * dokunmatik/fare hareketinin üzerine ekler.
   */
  public applyExternalLookDeltaRadians(yawRad: number, pitchRad: number): void {
    if (this.disposed) {
      return;
    }
    if (Number.isFinite(yawRad) && yawRad !== 0) {
      this.camera.rotation.y += yawRad;
    }
    if (Number.isFinite(pitchRad) && pitchRad !== 0) {
      this.camera.rotation.x = clampPitch(
        this.camera.rotation.x + pitchRad,
        this.config.maxPitchRadians,
      );
    }
  }

  public applyRecoilKick(pitchUpRadians: number, yawRadians: number): void {
    if (this.disposed) {
      return;
    }
    this.camera.rotation.x = clampPitch(
      this.camera.rotation.x - pitchUpRadians,
      this.config.maxPitchRadians,
    );
    this.camera.rotation.y += yawRadians;
  }

  /**
   * Kısa süreli yaylı kamera aim-punch ve mikro FOV genişleme tepkisi uygular.
   */
  public applyAimPunch(
    pitchImpulse: number,
    yawImpulse: number,
    fovKickRadians: number,
    stiffness: number = 260,
    damping: number = 26,
    fovRecoveryRate: number = 15,
  ): void {
    if (this.disposed) {
      return;
    }
    this.punchStiffness = stiffness;
    this.punchDamping = damping;
    this.fovRecoveryRate = fovRecoveryRate;
    this.punchPitchVel += pitchImpulse * 16;
    this.punchYawVel += yawImpulse * 16;
    this.fovKickOffset = Math.min(0.06, this.fovKickOffset + fovKickRadians);
  }

  public getPositionSnapshot(): { x: number; y: number; z: number } {
    return {
      x: this.camera.position.x,
      y: this.camera.position.y,
      z: this.camera.position.z,
    };
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.camera.dispose();
  }
}
