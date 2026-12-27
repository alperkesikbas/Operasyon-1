import { Ray } from '@babylonjs/core/Culling/ray';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { AudioManager } from '../audio/AudioManager';
import {
  TargetDummyManager,
  extractTargetDummyMetadata,
} from '../combat/TargetDummyManager';
import { InputManager } from '../input/InputManager';
import { PlayerController } from '../player/PlayerController';
import { EffectDensityId } from '../settings/settingsStore';
import { MobileControlsOverlay } from '../ui/MobileControlsOverlay';
import { ImpactPool } from './ImpactPool';
import { RECOIL_CONFIG } from './RecoilConfig';
import { ShotResult, WeaponSystem, calculateShotDamage } from './WeaponSystem';
import { WeaponView } from './WeaponView';

export interface ShootingControllerOptions {
  scene: Scene;
  player: PlayerController;
  inputManager: InputManager;
  overlay: MobileControlsOverlay;
  dummies: TargetDummyManager;
  audio: AudioManager;
}

/**
 * Silah mantığı (WeaponSystem), birinci şahıs görünüm (WeaponView),
 * prosedürel ses motoru (AudioManager), raycast atış/yakın dövüş,
 * mermi izi havuzu (ImpactPool) ve hedef mankenleri arasındaki koordinasyonu sağlar.
 */
export class ShootingController {
  public readonly weaponSystem: WeaponSystem;

  private readonly scene: Scene;
  private readonly player: PlayerController;
  private readonly inputManager: InputManager;
  private readonly overlay: MobileControlsOverlay;
  private readonly dummies: TargetDummyManager;
  private readonly audio: AudioManager;
  private readonly view: WeaponView;
  private readonly impacts: ImpactPool;

  // Render döngüsünde yeniden kullanılan vektörler
  private readonly rayOrigin = new Vector3();
  private readonly rayDirection = new Vector3();
  private readonly rightAxis = new Vector3();
  private readonly upAxis = new Vector3();
  private readonly spreadDir = new Vector3();
  private readonly tracerStart = new Vector3();
  private readonly tracerEnd = new Vector3();
  private readonly shellOrigin = new Vector3();
  private readonly reusableRay = new Ray(Vector3.Zero(), Vector3.Forward(), 100);
  private readonly fallbackNormal = new Vector3(0, 1, 0);

  private footstepTimer = 0.25;
  private pendingAwpShellDelay = -1;
  private pendingAwpBoltSoundDelay = -1;
  private reloadInPlayed = false;
  private wasGrounded = true;
  private fireWasHeld = false;
  private scopeSensitivityMultiplier = 1;
  private disposed = false;

  constructor(options: ShootingControllerOptions) {
    this.scene = options.scene;
    this.player = options.player;
    this.inputManager = options.inputManager;
    this.overlay = options.overlay;
    this.dummies = options.dummies;
    this.audio = options.audio;

    this.weaponSystem = new WeaponSystem();
    this.view = new WeaponView(this.scene, this.player.camera);
    this.impacts = new ImpactPool(this.scene);

    this.syncPlayerWeaponModifiers();
    this.overlay.updateWeaponHud(this.weaponSystem.getHudSnapshot());
  }

  public update(deltaSeconds: number): void {
    if (this.disposed || deltaSeconds <= 0) {
      return;
    }

    const input = this.inputManager.getState();

    // 1. Silah değiştirme (1-4 tuşları, Q önceki silah veya mobil 4 slot seçici)
    let switched = false;
    if (input.weaponSlot !== null) {
      switched = this.weaponSystem.selectSlot(input.weaponSlot);
    } else if (input.previousWeapon) {
      switched = this.weaponSystem.selectPreviousWeapon();
    } else if (input.switchWeapon) {
      switched = this.weaponSystem.cycleWeapon();
    }
    if (switched) {
      const nextWeaponId = this.weaponSystem.getActiveWeapon().id;
      this.view.setActiveWeapon(nextWeaponId);
      this.pendingAwpBoltSoundDelay = -1;
      this.reloadInPlayed = false;
      if (nextWeaponId === 'knife_tactical') {
        this.audio.playKnifeDeploy();
      }
    }

    // 1b. CS2 silah/bıçak inceleme animasyonu (F tuşu)
    if (input.inspect) {
      this.view.triggerInspect();
    }

    // 2. Çift kademeli dürbün geçişi (Sağ tık / DÜRBÜN butonu)
    if (input.scopeToggle) {
      const nextScope = this.weaponSystem.toggleScope();
      if (nextScope !== null) {
        this.audio.playScopeToggle(nextScope);
      }
    }

    // 3. Şarjör başlangıç/takma ve boş tetik seslerini algıla, silah mantığını güncelle
    const wasReloading = this.weaponSystem.getHudSnapshot().isReloading;
    const movement = this.player.getMovementContext();
    const shot = this.weaponSystem.update(deltaSeconds, input.fire, input.reload, movement);
    const snapshot = this.weaponSystem.getHudSnapshot();

    if (!wasReloading && snapshot.isReloading) {
      this.audio.playReloadOut();
      this.reloadInPlayed = false;
    } else if (snapshot.isReloading && !this.reloadInPlayed && snapshot.reloadProgress >= 0.62) {
      this.audio.playReloadIn();
      this.reloadInPlayed = true;
    } else if (!snapshot.isReloading) {
      this.reloadInPlayed = false;
    }

    const fireJustPressed = input.fire && !this.fireWasHeld;
    this.fireWasHeld = input.fire;
    if (
      fireJustPressed &&
      !shot &&
      !snapshot.isMelee &&
      !snapshot.isReloading &&
      snapshot.ammoInMag === 0 &&
      snapshot.reserveAmmo === 0
    ) {
      this.audio.playEmptyClick();
    }

    if (shot) {
      this.handleShot(shot);
    }

    // 4. Silaha ve dürbün durumuna göre oyuncu hızı, FOV ve bakış hassasiyeti
    this.syncPlayerWeaponModifiers();

    // 5. Kumda ayak sesi + zıplama / iniş geçiş sesleri
    if (this.wasGrounded && !movement.grounded && input.jump) {
      this.audio.playJump();
    } else if (!this.wasGrounded && movement.grounded) {
      this.audio.playLand();
    }
    this.wasGrounded = movement.grounded;
    this.updateFootsteps(deltaSeconds, movement);

    // 5a. AWP sürgü çekme-bırakma sesi (atış gecikmesine senkron)
    if (this.pendingAwpBoltSoundDelay > 0) {
      this.pendingAwpBoltSoundDelay -= deltaSeconds;
      if (this.pendingAwpBoltSoundDelay <= 0) {
        this.pendingAwpBoltSoundDelay = -1;
        this.audio.playAwpBolt();
      }
    }

    // 5b. AWP sürgü çekme anında gecikmeli büyük pirinç kovan çıkışı
    if (this.pendingAwpShellDelay > 0) {
      this.pendingAwpShellDelay -= deltaSeconds;
      if (this.pendingAwpShellDelay <= 0) {
        this.pendingAwpShellDelay = -1;
        const cam = this.player.camera;
        cam.getViewMatrix(true);
        cam.computeWorldMatrix();
        cam.getDirectionToRef(Vector3.Forward(), this.rayDirection);
        cam.getDirectionToRef(Vector3.Right(), this.rightAxis);
        cam.getDirectionToRef(Vector3.Up(), this.upAxis);
        this.shellOrigin
          .copyFrom(cam.position)
          .addInPlaceFromFloats(
            this.rightAxis.x * 0.22 - this.upAxis.x * 0.1 + this.rayDirection.x * 0.42,
            this.rightAxis.y * 0.22 - this.upAxis.y * 0.1 + this.rayDirection.y * 0.42,
            this.rightAxis.z * 0.22 - this.upAxis.z * 0.1 + this.rayDirection.z * 0.42,
          );
        this.impacts.spawnShellCasing(
          this.shellOrigin,
          this.rightAxis,
          this.upAxis,
          this.rayDirection,
          1.35,
        );
      }
    }

    const engine = this.scene.getEngine();
    const renderHeight = Math.max(1, engine.getRenderHeight());
    const viewportAspect = engine.getRenderWidth() / renderHeight;

    this.view.update({
      deltaSeconds,
      moveRatio: movement.moveRatio,
      grounded: movement.grounded,
      isReloading: snapshot.isReloading,
      reloadProgress: snapshot.reloadProgress,
      isScoped: snapshot.scopeLevel > 0,
      viewportAspect,
      strafeX: movement.strafeX,
      lookDeltaX: movement.lookDeltaX,
      lookDeltaY: movement.lookDeltaY,
    });

    const pos = this.player.getPositionSnapshot();
    this.overlay.updateRadarAndLocation(pos.x, pos.z, this.player.getYawRadians(), deltaSeconds);

    this.impacts.update(deltaSeconds);
    this.dummies.update(deltaSeconds);
    this.overlay.updateWeaponHud(snapshot);
    this.overlay.update(deltaSeconds);
  }

  public setScopeSensitivityMultiplier(multiplier: number): void {
    this.scopeSensitivityMultiplier = Number.isFinite(multiplier)
      ? Math.max(0.3, Math.min(2.0, multiplier))
      : 1;
    this.syncPlayerWeaponModifiers();
  }

  public setEffectDensity(density: EffectDensityId): void {
    this.impacts.setEffectDensity(density);
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.view.dispose();
    this.impacts.dispose();
  }

  private syncPlayerWeaponModifiers(): void {
    this.player.setWeaponSpeedMultiplier(this.weaponSystem.getMovementSpeedMultiplier());
    this.player.setTargetFovRadians(
      this.weaponSystem.getTargetFovRadians(this.player.getDefaultFovRadians()),
    );
    const weaponLookMult = this.weaponSystem.getLookSensitivityMultiplier();
    const effectiveLookMult =
      this.weaponSystem.getScopeLevel() > 0
        ? weaponLookMult * this.scopeSensitivityMultiplier
        : weaponLookMult;
    this.player.setLookSensitivityMultiplier(effectiveLookMult);
  }

  private updateFootsteps(
    deltaSeconds: number,
    movement: { moveRatio: number; crouching: boolean; grounded: boolean; walkingSlow: boolean },
  ): void {
    if (!movement.grounded || movement.crouching || movement.walkingSlow || movement.moveRatio < 0.14) {
      this.footstepTimer = Math.min(this.footstepTimer, 0.18);
      return;
    }

    this.footstepTimer -= deltaSeconds * (0.75 + movement.moveRatio * 0.9);
    if (this.footstepTimer <= 0) {
      this.audio.playFootstep();
      this.footstepTimer = 0.42;
    }
  }

  private handleShot(shot: ShotResult): void {
    this.audio.playWeaponFire(shot.weapon.id);
    this.view.triggerFireVisual(shot.recoil.yaw, shot.sprayIndex);

    // Kamera dönüş/konum matrisini bu kare için tazele: dürbünlü AWP dahil ışın tam merkez piksele hizalanır
    const camera = this.player.camera;
    camera.getViewMatrix(true);
    camera.computeWorldMatrix();
    this.rayOrigin.copyFrom(camera.position);
    camera.getDirectionToRef(Vector3.Forward(), this.rayDirection);
    camera.getDirectionToRef(Vector3.Right(), this.rightAxis);
    camera.getDirectionToRef(Vector3.Up(), this.upAxis);

    // Gerçek mermi sapması: öğrenilebilir sprey açısı + duruş/hareket rastgele dağılması
    const randYaw = (Math.random() * 2 - 1) * shot.spreadRadians + shot.aimOffset.yaw;
    const randPitch = (Math.random() * 2 - 1) * shot.spreadRadians + shot.aimOffset.pitch;

    this.spreadDir
      .copyFrom(this.rayDirection)
      .addInPlaceFromFloats(
        this.rightAxis.x * randYaw + this.upAxis.x * randPitch,
        this.rightAxis.y * randYaw + this.upAxis.y * randPitch,
        this.rightAxis.z * randYaw + this.upAxis.z * randPitch,
      )
      .normalize();

    this.reusableRay.origin.copyFrom(this.rayOrigin);
    this.reusableRay.direction.copyFrom(this.spreadDir);
    this.reusableRay.length = shot.weapon.rangeFalloff.maxRange;

    const pick = this.scene.pickWithRay(
      this.reusableRay,
      (mesh: AbstractMesh) => {
        return mesh.isPickable && mesh.isVisible && mesh.isEnabled();
      },
      false,
    );

    // Ateşli silahlarda CS2 süpersonik mermi izi (tracer) + boş pirinç kovan çıkışı
    if (shot.weapon.fireMode !== 'melee') {
      const hitDist = pick && pick.hit ? pick.distance : 75;
      // Yakın duvara ateş ederken tracer asla duvarın içine/arkasına başlamaz
      if (hitDist > 1.25) {
        const useSideOffset = !shot.wasScoped && hitDist > 2.4;
        const startOffR = useSideOffset ? 0.12 : 0.0;
        const startOffU = shot.wasScoped ? -0.025 : useSideOffset ? -0.08 : -0.04;
        const forwardOff = Math.min(0.45, hitDist * 0.18);
        this.tracerStart
          .copyFrom(this.rayOrigin)
          .addInPlaceFromFloats(
            this.rightAxis.x * startOffR + this.upAxis.x * startOffU + this.spreadDir.x * forwardOff,
            this.rightAxis.y * startOffR + this.upAxis.y * startOffU + this.spreadDir.y * forwardOff,
            this.rightAxis.z * startOffR + this.upAxis.z * startOffU + this.spreadDir.z * forwardOff,
          );
        if (pick && pick.hit && pick.pickedPoint) {
          this.tracerEnd.copyFrom(pick.pickedPoint);
        } else {
          this.tracerEnd
            .copyFrom(this.rayOrigin)
            .addInPlaceFromFloats(
              this.spreadDir.x * 75,
              this.spreadDir.y * 75,
              this.spreadDir.z * 75,
            );
        }
        this.impacts.spawnTracer(
          this.tracerStart,
          this.tracerEnd,
          shot.weapon.id === 'sniper_awp',
        );
      }

      if (shot.weapon.id === 'sniper_awp') {
        // AWP sürgü sesi ve kovan çıkışı atış gecikmesine senkron çalışır
        this.pendingAwpBoltSoundDelay = RECOIL_CONFIG.awpBoltCycle.delaySeconds;
        this.pendingAwpShellDelay = RECOIL_CONFIG.awpBoltCycle.delaySeconds + 0.24;
      } else {
        const shellScale = shot.weapon.id === 'pistol_9mm' ? 0.78 : 1.0;
        this.shellOrigin
          .copyFrom(this.rayOrigin)
          .addInPlaceFromFloats(
            this.rightAxis.x * 0.21 - this.upAxis.x * 0.1 + this.rayDirection.x * 0.44,
            this.rightAxis.y * 0.21 - this.upAxis.y * 0.1 + this.rayDirection.y * 0.44,
            this.rightAxis.z * 0.21 - this.upAxis.z * 0.1 + this.rayDirection.z * 0.44,
          );
        this.impacts.spawnShellCasing(
          this.shellOrigin,
          this.rightAxis,
          this.upAxis,
          this.rayDirection,
          shellScale,
        );
      }
    }

    // Kalıcı kamera yükselmesi + kısa aim-punch + mikro FOV tepkisi (bıçak savurmada sıfır)
    const punch = RECOIL_CONFIG.cameraPunch[shot.weapon.id];
    const crouchScale = shot.crouching ? RECOIL_CONFIG.stance.crouchRecoilMultiplier : 1.0;
    if (shot.recoil.pitch !== 0 || shot.recoil.yaw !== 0) {
      this.player.applyRecoilKick(
        shot.recoil.pitch * punch.cameraKickPitchScale,
        shot.recoil.yaw * punch.cameraKickYawScale,
      );
      const yawDir =
        shot.recoil.yaw !== 0
          ? Math.sign(shot.recoil.yaw)
          : shot.sprayIndex % 2 === 0
            ? 1
            : -1;
      this.player.applyAimPunch(
        punch.aimPunchPitch * crouchScale,
        yawDir * punch.aimPunchYaw * crouchScale,
        shot.wasScoped ? 0 : punch.fovKickRadians,
        punch.punchStiffness,
        punch.punchDamping,
        punch.fovRecoveryRate,
      );
    }

    if (!pick || !pick.hit || !pick.pickedMesh || !pick.pickedPoint) {
      return;
    }

    const normal = pick.getNormal(true) ?? this.fallbackNormal;
    const dummyMeta = extractTargetDummyMetadata(pick.pickedMesh.metadata);
    if (dummyMeta) {
      const damage = calculateShotDamage(shot.weapon, dummyMeta.hitZone, pick.distance);
      const outcome = this.dummies.applyDamage(dummyMeta.dummyId, dummyMeta.hitZone, damage);
      if (outcome) {
        const isHeadshot = outcome.hitZone === 'head';
        if (shot.weapon.fireMode === 'melee') {
          this.audio.playKnifeHit();
          if (isHeadshot) {
            this.audio.playHit(true);
          }
        } else {
          this.audio.playHit(isHeadshot);
        }
        this.impacts.spawnBloodHit(pick.pickedPoint, normal, isHeadshot);
        this.overlay.showHitFeedback(outcome.damage, isHeadshot, outcome.eliminated);
      }
      return;
    }

    // Yakın dövüş bıçağı duvarlara mermi deliği bırakmaz ama temas sesi verir
    this.audio.playWallImpact();
    if (shot.weapon.fireMode !== 'melee') {
      this.impacts.spawnImpact(pick.pickedPoint, normal);
    }
  }
}
