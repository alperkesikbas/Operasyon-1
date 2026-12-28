import { Camera } from '@babylonjs/core/Cameras/camera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';

/**
 * Lobi ekranı arka planı:
 * - Mevcut 3D Kumkale sahnesinde yavaş dönen sinematik kamera
 * - Ortada duran düşük poligonlu 3D taktik operatör silüeti (çarpışmasız, pickable değil)
 * Oynanışa geçildiğinde operatör gizlenir ve aktif kamera oyuncu kamerasına devredilir.
 */
export class LobbySceneController {
  public readonly camera: FreeCamera;

  private readonly scene: Scene;
  private readonly operatorRoot: TransformNode;
  private readonly meshes: Mesh[] = [];
  private readonly materials: PBRMaterial[] = [];

  // Render döngüsünde yeniden kullanılan vektörler (zero-allocation)
  private readonly focusPoint = new Vector3(0.4, 1.55, 0.8);
  private readonly cameraTarget = new Vector3(-1.0, 1.5, 0.8);

  private orbitAngle = -0.35;
  private idleTime = 0;
  private active = false;
  private disposed = false;

  constructor(scene: Scene) {
    this.scene = scene;

    this.camera = new FreeCamera('lobby-orbit-camera', new Vector3(0, 2.35, -6.2), scene);
    this.camera.fov = 0.86;
    this.camera.minZ = 0.15;
    this.camera.maxZ = 380;
    this.camera.inputs.clear();

    this.operatorRoot = new TransformNode('lobby-operator-root', scene);
    this.operatorRoot.position.set(0.4, 0, 0.8);
    this.operatorRoot.rotation.y = Math.PI + 0.25;

    this.buildOperatorSilhouette(scene);
    this.applyOrbitTransform();
    this.operatorRoot.setEnabled(false);
  }

  public isActive(): boolean {
    return this.active;
  }

  public setActive(active: boolean, gameplayCamera?: Camera): void {
    if (this.disposed) {
      return;
    }
    this.active = active;
    this.operatorRoot.setEnabled(active);
    if (active) {
      this.applyOrbitTransform();
      this.scene.activeCamera = this.camera;
    } else if (gameplayCamera) {
      this.scene.activeCamera = gameplayCamera;
    }
  }

  public update(deltaSeconds: number): void {
    if (this.disposed || !this.active || deltaSeconds <= 0) {
      return;
    }
    const dt = Math.min(0.05, deltaSeconds);
    this.orbitAngle += dt * 0.14;
    this.idleTime += dt;

    // Operatörün çok hafif nefes alma ve yavaş bakış hareketi
    this.operatorRoot.position.y = Math.sin(this.idleTime * 1.6) * 0.014;
    this.operatorRoot.rotation.y = Math.PI + 0.22 + Math.sin(this.idleTime * 0.45) * 0.08;

    this.applyOrbitTransform();
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    for (const mesh of this.meshes) {
      mesh.dispose();
    }
    this.meshes.length = 0;
    this.operatorRoot.dispose();
    for (const mat of this.materials) {
      mat.dispose();
    }
    this.materials.length = 0;
    this.camera.dispose();
  }

  private applyOrbitTransform(): void {
    const radius = 5.6;
    const camX = this.focusPoint.x + Math.sin(this.orbitAngle) * radius;
    const camZ = this.focusPoint.z - Math.cos(this.orbitAngle) * radius;
    const camY = 2.15 + Math.sin(this.orbitAngle * 0.7) * 0.18;

    this.camera.position.set(camX, camY, camZ);
    // Sol taraftaki Lobi kartları operatörü kapatmasın diye hedefi hafif sola kaydır
    this.cameraTarget.set(
      this.focusPoint.x - Math.cos(this.orbitAngle) * 1.15,
      1.38,
      this.focusPoint.z - Math.sin(this.orbitAngle) * 1.15,
    );
    this.camera.setTarget(this.cameraTarget);
  }

  private buildOperatorSilhouette(scene: Scene): void {
    const suitMat = this.createPbr('lobby-op-suit', scene, new Color3(0.16, 0.19, 0.22), 0.08, 0.84);
    const vestMat = this.createPbr('lobby-op-vest', scene, new Color3(0.24, 0.26, 0.21), 0.1, 0.88);
    const gearMat = this.createPbr('lobby-op-gear', scene, new Color3(0.1, 0.11, 0.13), 0.35, 0.52);
    const visorMat = this.createPbr('lobby-op-visor', scene, new Color3(0.84, 0.62, 0.2), 0.65, 0.22);
    const gunMat = this.createPbr('lobby-op-gun', scene, new Color3(0.12, 0.13, 0.15), 0.78, 0.36);

    // Zemin platform halkası
    const pedestal = MeshBuilder.CreateCylinder(
      'lobby-op-pedestal',
      { diameter: 1.55, height: 0.05, tessellation: 24 },
      scene,
    );
    pedestal.parent = this.operatorRoot;
    pedestal.position.set(0, 0.025, 0);
    pedestal.material = gearMat;
    this.registerMesh(pedestal);

    // Botlar ve bacaklar
    for (const side of [-1, 1]) {
      const boot = this.addPart(
        `lobby-op-boot-${side}`,
        { width: 0.17, height: 0.18, depth: 0.28 },
        side * 0.16,
        0.12,
        0.03,
        gearMat,
      );
      boot.rotation.y = side * 0.12;

      const leg = this.addPart(
        `lobby-op-leg-${side}`,
        { width: 0.18, height: 0.72, depth: 0.19 },
        side * 0.15,
        0.54,
        0,
        suitMat,
      );
      leg.rotation.z = -side * 0.05;
    }

    // Kalça kemeri ve gövde + taktik yelek (plate carrier)
    this.addPart('lobby-op-pelvis', { width: 0.44, height: 0.18, depth: 0.24 }, 0, 0.94, 0, gearMat);
    this.addPart('lobby-op-torso', { width: 0.48, height: 0.56, depth: 0.26 }, 0, 1.28, 0, suitMat);
    this.addPart('lobby-op-vest', { width: 0.44, height: 0.42, depth: 0.31 }, 0, 1.3, 0.01, vestMat);
    // Göğüs şarjör cepleri
    for (const px of [-0.11, 0, 0.11]) {
      this.addPart(`lobby-op-pouch-${px}`, { width: 0.085, height: 0.15, depth: 0.06 }, px, 1.18, 0.18, gearMat);
    }

    // Omuzlar ve kollar (tüfeği göğüs hizasında çapraz tutar)
    const leftArm = this.addPart('lobby-op-arm-l', { width: 0.14, height: 0.52, depth: 0.15 }, -0.32, 1.28, 0.06, suitMat);
    leftArm.rotation.set(-0.55, 0.25, 0.32);

    const rightArm = this.addPart('lobby-op-arm-r', { width: 0.14, height: 0.52, depth: 0.15 }, 0.32, 1.26, 0.05, suitMat);
    rightArm.rotation.set(-0.42, -0.22, -0.24);

    // Kask, boyun ve taktik vizör
    this.addPart('lobby-op-neck', { width: 0.14, height: 0.1, depth: 0.14 }, 0, 1.6, 0, gearMat);
    const head = MeshBuilder.CreateSphere('lobby-op-helmet', { diameter: 0.29, segments: 12 }, scene);
    head.parent = this.operatorRoot;
    head.position.set(0, 1.74, 0);
    head.scaling.set(0.95, 1.05, 1.02);
    head.material = vestMat;
    this.registerMesh(head);

    this.addPart('lobby-op-visor', { width: 0.22, height: 0.08, depth: 0.07 }, 0, 1.73, 0.125, visorMat);

    // Göğüs önünde çapraz tutulan taktik tüfek silüeti
    const rifle = this.addPart('lobby-op-rifle', { width: 0.06, height: 0.11, depth: 0.88 }, 0.04, 1.19, 0.26, gunMat);
    rifle.rotation.set(0.18, -1.08, -0.24);
  }

  private addPart(
    name: string,
    size: { width: number; height: number; depth: number },
    x: number,
    y: number,
    z: number,
    material: PBRMaterial,
  ): Mesh {
    const mesh = MeshBuilder.CreateBox(name, size, this.scene);
    mesh.parent = this.operatorRoot;
    mesh.position.set(x, y, z);
    mesh.material = material;
    this.registerMesh(mesh);
    return mesh;
  }

  private registerMesh(mesh: Mesh): void {
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = true;
    this.meshes.push(mesh);
  }

  private createPbr(
    name: string,
    scene: Scene,
    color: Color3,
    metallic: number,
    roughness: number,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoColor = color;
    mat.metallic = metallic;
    mat.roughness = roughness;
    this.materials.push(mat);
    return mat;
  }
}
