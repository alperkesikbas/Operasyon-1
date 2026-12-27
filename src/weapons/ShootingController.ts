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
  private readonly reusableRay = new Ray(Vector3.Zero(), Vector3.Forward(), 100);
  private readonly fallbackNormal = new Vector3(0, 1, 0);

  private footstepTimer = 0.25;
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
      this.view.setActiveWeapon(this.weaponSystem.getActiveWeapon().id);
    }

    // 2. Çift kademeli dürbün geçişi (Sağ tık / DÜRBÜN butonu)
    if (input.scopeToggle) {
      const nextScope = this.weaponSystem.toggleScope();
      if (nextScope !== null) {
        this.audio.playScopeToggle(nextScope);
      }
    }

    // 3. Şarjör başlangıç sesini algıla ve silah mantığını güncelle
    const wasReloading = this.weaponSystem.getHudSnapshot().isReloading;
    const movement = this.player.getMovementContext();
    const shot = this.weaponSystem.update(deltaSeconds, input.fire, input.reload, movement);
    const snapshot = this.weaponSystem.getHudSnapshot();

    if (!wasReloading && snapshot.isReloading) {
      this.audio.playReload();
    }

    if (shot) {
      this.handleShot(shot);
    }

    // 4. Silaha ve dürbün durumuna göre oyuncu hızı, FOV ve bakış hassasiyeti
    this.syncPlayerWeaponModifiers();

    // 5. Kumda ayak sesi (çömelince sessiz)
    this.updateFootsteps(deltaSeconds, movement);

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
    });

    const pos = this.player.getPositionSnapshot();
    this.overlay.updateRadarAndLocation(pos.x, pos.z, this.player.getYawRadians(), deltaSeconds);

    this.impacts.update(deltaSeconds);
    this.dummies.update(deltaSeconds);
    this.overlay.updateWeaponHud(snapshot);
    this.overlay.update(deltaSeconds);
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
    this.player.setLookSensitivityMultiplier(this.weaponSystem.getLookSensitivityMultiplier());
  }

  private updateFootsteps(
    deltaSeconds: number,
    movement: { moveRatio: number; crouching: boolean; grounded: boolean },
  ): void {
    if (!movement.grounded || movement.crouching || movement.moveRatio < 0.14) {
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

    const camera = this.player.camera;
    this.rayOrigin.copyFrom(camera.globalPosition);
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

    const pick = this.scene.pickWithRay(this.reusableRay, (mesh: AbstractMesh) => {
      return mesh.isPickable && mesh.isVisible && mesh.isEnabled();
    });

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

    const dummyMeta = extractTargetDummyMetadata(pick.pickedMesh.metadata);
    if (dummyMeta) {
      const damage = calculateShotDamage(shot.weapon, dummyMeta.hitZone, pick.distance);
      const outcome = this.dummies.applyDamage(dummyMeta.dummyId, dummyMeta.hitZone, damage);
      if (outcome) {
        const isHeadshot = outcome.hitZone === 'head';
        this.audio.playHit(isHeadshot);
        this.overlay.showHitFeedback(outcome.damage, isHeadshot, outcome.eliminated);
      }
    }

    // Yakın dövüş bıçağı duvarlara mermi deliği bırakmaz
    if (shot.weapon.fireMode !== 'melee') {
      const normal = pick.getNormal(true) ?? this.fallbackNormal;
      this.impacts.spawnImpact(pick.pickedPoint, normal);
    }
  }
}
