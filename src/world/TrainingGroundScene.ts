import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';

/**
 * Aşama 1.1: Geçici askeri eğitim alanı sahnesi.
 * Basit 3D geometriler, gerçek zamanlı ışıklandırma ve gölge ile
 * motorun çalıştığını doğrulayan temel sahneyi kurar.
 */
export class TrainingGroundScene {
  public readonly camera: FreeCamera;

  private readonly meshes: Mesh[] = [];
  private readonly materials: StandardMaterial[] = [];
  private readonly hemiLight: HemisphericLight;
  private readonly sunLight: DirectionalLight;
  private readonly shadowGenerator: ShadowGenerator;
  private disposed = false;

  constructor(scene: Scene) {
    // Açık hava askeri eğitim alanı atmosferi
    scene.clearColor = new Color4(0.58, 0.68, 0.78, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.012;
    scene.fogColor = new Color3(0.62, 0.69, 0.75);

    // Birinci şahıs göz hizasında (1.7 m) sabit önizleme kamerası
    this.camera = new FreeCamera('preview-camera', new Vector3(0, 1.7, -14), scene);
    this.camera.setTarget(new Vector3(0, 1.5, 4));
    this.camera.fov = 1.05;
    this.camera.minZ = 0.1;
    this.camera.maxZ = 180;
    scene.activeCamera = this.camera;

    // Gerçek zamanlı ortam + güneş ışıklandırması
    this.hemiLight = new HemisphericLight('sky-light', new Vector3(0.1, 1, 0.15), scene);
    this.hemiLight.intensity = 0.62;
    this.hemiLight.diffuse = new Color3(0.88, 0.92, 0.98);
    this.hemiLight.groundColor = new Color3(0.32, 0.3, 0.26);

    this.sunLight = new DirectionalLight('sun-light', new Vector3(-0.55, -1, 0.45), scene);
    this.sunLight.position = new Vector3(22, 34, -18);
    this.sunLight.intensity = 1.15;
    this.sunLight.diffuse = new Color3(1.0, 0.95, 0.86);
    this.sunLight.specular = new Color3(0.45, 0.43, 0.38);

    // Mobil dostu gerçek zamanlı gölge haritası
    this.shadowGenerator = new ShadowGenerator(1024, this.sunLight);
    this.shadowGenerator.useBlurExponentialShadowMap = true;
    this.shadowGenerator.blurKernel = 16;

    // Materyaller (askeri beton, toprak zemin, zeytin yeşili sandık, koyu metal, uyarı şeridi)
    const groundMat = this.createMat('ground-mat', scene, new Color3(0.36, 0.35, 0.31), 0.06);
    const concreteMat = this.createMat('concrete-mat', scene, new Color3(0.56, 0.56, 0.54), 0.1);
    const crateMat = this.createMat('crate-mat', scene, new Color3(0.28, 0.34, 0.24), 0.08);
    const metalMat = this.createMat('metal-mat', scene, new Color3(0.24, 0.27, 0.3), 0.35);
    const accentMat = this.createMat('accent-mat', scene, new Color3(0.76, 0.56, 0.18), 0.15);
    const targetMat = this.createMat('target-mat', scene, new Color3(0.75, 0.22, 0.18), 0.1);

    // 1. Eğitim alanı zemini
    const ground = MeshBuilder.CreateGround('training-ground', { width: 70, height: 70 }, scene);
    ground.material = groundMat;
    ground.receiveShadows = true;
    this.meshes.push(ground);

    // 2. Zemin üzerinde atış hattı şeridi
    const firingLine = MeshBuilder.CreateBox('firing-line', { width: 16, height: 0.02, depth: 0.25 }, scene);
    firingLine.position.set(0, 0.01, -6);
    firingLine.material = accentMat;
    firingLine.receiveShadows = true;
    this.meshes.push(firingLine);

    // 3. Beton siper duvarları (sol ve sağ ön mevziler)
    this.addBox('cover-wall-left', scene, { width: 4.5, height: 1.4, depth: 0.55 }, new Vector3(-4.2, 0.7, -1.5), concreteMat, 0.12);
    this.addBox('cover-wall-right', scene, { width: 4.5, height: 1.4, depth: 0.55 }, new Vector3(4.2, 0.7, 0.5), concreteMat, -0.15);
    this.addBox('back-bunker-wall', scene, { width: 14, height: 3.4, depth: 0.7 }, new Vector3(0, 1.7, 14), concreteMat, 0);

    // 4. Askeri malzeme sandıkları (küme halinde)
    this.addBox('crate-main', scene, { width: 1.8, height: 1.2, depth: 1.4 }, new Vector3(-2.4, 0.6, 4.5), crateMat, 0.2);
    this.addBox('crate-top', scene, { width: 1.1, height: 0.9, depth: 1.0 }, new Vector3(-2.3, 1.65, 4.5), crateMat, -0.15);
    this.addBox('crate-side', scene, { width: 1.4, height: 1.0, depth: 1.4 }, new Vector3(3.6, 0.5, 6.2), crateMat, 0.35);

    // 5. Silindirik metal variller
    this.addCylinder('barrel-1', scene, { diameter: 0.82, height: 1.25 }, new Vector3(1.8, 0.625, 3.2), metalMat);
    this.addCylinder('barrel-2', scene, { diameter: 0.82, height: 1.25 }, new Vector3(2.7, 0.625, 3.7), accentMat);

    // 6. Merkezde yükseltilmiş hedef platformu ve basit test hedefi
    this.addBox('target-platform', scene, { width: 5.5, height: 0.45, depth: 3.0 }, new Vector3(0, 0.225, 9.5), concreteMat, 0);
    this.addCylinder('pillar-left', scene, { diameter: 0.22, height: 2.8 }, new Vector3(-2.2, 1.6, 9.5), metalMat);
    this.addCylinder('pillar-right', scene, { diameter: 0.22, height: 2.8 }, new Vector3(2.2, 1.6, 9.5), metalMat);
    this.addBox('target-crossbar', scene, { width: 4.8, height: 0.18, depth: 0.18 }, new Vector3(0, 2.95, 9.5), metalMat, 0);
    this.addBox('target-board', scene, { width: 1.1, height: 1.6, depth: 0.12 }, new Vector3(0, 1.45, 9.5), targetMat, 0);
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    this.shadowGenerator.dispose();
    this.sunLight.dispose();
    this.hemiLight.dispose();
    this.camera.dispose();

    for (const mesh of this.meshes) {
      mesh.dispose();
    }
    this.meshes.length = 0;

    for (const mat of this.materials) {
      mat.dispose();
    }
    this.materials.length = 0;
  }

  private createMat(
    name: string,
    scene: Scene,
    diffuse: Color3,
    specularLevel: number,
  ): StandardMaterial {
    const mat = new StandardMaterial(name, scene);
    mat.diffuseColor = diffuse;
    mat.specularColor = new Color3(specularLevel, specularLevel, specularLevel);
    mat.specularPower = 32;
    this.materials.push(mat);
    return mat;
  }

  private addBox(
    name: string,
    scene: Scene,
    size: { width: number; height: number; depth: number },
    position: Vector3,
    material: StandardMaterial,
    rotationY: number,
  ): Mesh {
    const mesh = MeshBuilder.CreateBox(name, size, scene);
    mesh.position.copyFrom(position);
    mesh.rotation.y = rotationY;
    mesh.material = material;
    mesh.receiveShadows = true;
    this.shadowGenerator.addShadowCaster(mesh);
    this.meshes.push(mesh);
    return mesh;
  }

  private addCylinder(
    name: string,
    scene: Scene,
    size: { diameter: number; height: number },
    position: Vector3,
    material: StandardMaterial,
  ): Mesh {
    const mesh = MeshBuilder.CreateCylinder(
      name,
      { diameter: size.diameter, height: size.height, tessellation: 18 },
      scene,
    );
    mesh.position.copyFrom(position);
    mesh.material = material;
    mesh.receiveShadows = true;
    this.shadowGenerator.addShadowCaster(mesh);
    this.meshes.push(mesh);
    return mesh;
  }
}
