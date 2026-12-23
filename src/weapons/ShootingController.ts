import { Ray } from '@babylonjs/core/Culling/ray';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import {
  TargetDummyManager,
  extractTargetDummyMetadata,
} from '../combat/TargetDummyManager';
import { InputManager } from '../input/InputManager';
import { PlayerController } from '../player/PlayerController';
import { MobileControlsOverlay } from '../ui/MobileControlsOverlay';
import { ImpactPool } from './ImpactPool';
import { ShotResult, WeaponSystem, calculateShotDamage } from './WeaponSystem';
import { WeaponView } from './WeaponView';

export interface ShootingControllerOptions {
  scene: Scene;
  player: PlayerController;
  inputManager: InputManager;
  overlay: MobileControlsOverlay;
  dummies: TargetDummyManager;
}

/**
 * Silah mantığı (WeaponSystem), birinci şahıs görünüm (WeaponView),
 * raycast anlık atış (hitscan), mermi izi havuzu (ImpactPool) ve hedef mankenleri
 * arasındaki koordinasyonu sağlar.
 */
export class ShootingController {
  public readonly weaponSystem: WeaponSystem;

  private readonly scene: Scene;
  private readonly player: PlayerController;
  private readonly inputManager: InputManager;
  private readonly overlay: MobileControlsOverlay;
  private readonly dummies: TargetDummyManager;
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

  private disposed = false;

  constructor(options: ShootingControllerOptions) {
    this.scene = options.scene;
    this.player = options.player;
    this.inputManager = options.inputManager;
    this.overlay = options.overlay;
    this.dummies = options.dummies;

    this.weaponSystem = new WeaponSystem();
    this.view = new WeaponView(this.scene, this.player.camera);
    this.impacts = new ImpactPool(this.scene);

    this.overlay.updateWeaponHud(this.weaponSystem.getHudSnapshot());
  }

  public update(deltaSeconds: number): void {
    if (this.disposed || deltaSeconds <= 0) {
      return;
    }

    const input = this.inputManager.getState();

    // Silah değiştirme (1/2 tuşları veya mobil geçiş butonu)
    let switched = false;
    if (input.weaponSlot !== null) {
      switched = this.weaponSystem.selectSlot(input.weaponSlot);
    } else if (input.switchWeapon) {
      switched = this.weaponSystem.cycleWeapon();
    }
    if (switched) {
      this.view.setActiveWeapon(this.weaponSystem.getActiveWeapon().id);
    }

    const movement = this.player.getMovementContext();
    const shot = this.weaponSystem.update(deltaSeconds, input.fire, input.reload, movement);

    if (shot) {
      this.handleShot(shot);
    }

    const snapshot = this.weaponSystem.getHudSnapshot();
    const engine = this.scene.getEngine();
    const renderHeight = Math.max(1, engine.getRenderHeight());
    const viewportAspect = engine.getRenderWidth() / renderHeight;

    this.view.update({
      deltaSeconds,
      moveRatio: movement.moveRatio,
      grounded: movement.grounded,
      isReloading: snapshot.isReloading,
      reloadProgress: snapshot.reloadProgress,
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

  private handleShot(shot: ShotResult): void {
    this.view.triggerFireVisual();

    const camera = this.player.camera;
    this.rayOrigin.copyFrom(camera.globalPosition);
    camera.getDirectionToRef(Vector3.Forward(), this.rayDirection);
    camera.getDirectionToRef(Vector3.Right(), this.rightAxis);
    camera.getDirectionToRef(Vector3.Up(), this.upAxis);

    // Hareket ve seri atış dağılması (spread) + tekrarlanabilir sekme yönü
    const randYaw = (Math.random() * 2 - 1) * shot.spreadRadians + shot.recoil.yaw * 0.45;
    const randPitch = (Math.random() * 2 - 1) * shot.spreadRadians + shot.recoil.pitch * 0.35;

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

    // Kamera geri tepmesi (recoil kick)
    this.player.applyRecoilKick(shot.recoil.pitch, shot.recoil.yaw);

    if (!pick || !pick.hit || !pick.pickedMesh || !pick.pickedPoint) {
      return;
    }

    const dummyMeta = extractTargetDummyMetadata(pick.pickedMesh.metadata);
    if (dummyMeta) {
      const damage = calculateShotDamage(shot.weapon, dummyMeta.hitZone, pick.distance);
      const outcome = this.dummies.applyDamage(dummyMeta.dummyId, dummyMeta.hitZone, damage);
      if (outcome) {
        this.overlay.showHitFeedback(
          outcome.damage,
          outcome.hitZone === 'head',
          outcome.eliminated,
        );
      }
    }

    const normal = pick.getNormal(true) ?? this.fallbackNormal;
    this.impacts.spawnImpact(pick.pickedPoint, normal);
  }
}
