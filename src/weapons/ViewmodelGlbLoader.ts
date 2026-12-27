import { SceneLoader } from '@babylonjs/core/Loading/sceneLoader';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF';
import { WeaponId } from '../data/weapons';

export const WEAPON_GLB_FILES: Record<WeaponId, string> = {
  rifle_ak: 'ak47.glb',
  pistol_9mm: 'pistol.glb',
  sniper_awp: 'awp.glb',
  knife_tactical: 'knife.glb',
};

export const ARMS_GLB_FILE = 'arms.glb';
const MODELS_BASE_PATH = './assets/models';

export interface LoadedGlbAsset {
  container: TransformNode;
  meshes: AbstractMesh[];
  dispose: () => void;
}

/**
 * Verilen ArrayBuffer'ın geçerli binary glTF (.glb) başlığı ("glTF") taşıyıp taşımadığını doğrular.
 * Vite SPA fallback'inin eksik dosyalar için index.html döndürmesi durumunda sessizce false döner.
 */
export function hasGlbMagicHeader(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) {
    return false;
  }
  const bytes = new Uint8Array(buffer, 0, 4);
  return bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
}

/**
 * public/assets/models/ klasöründeki isteğe bağlı .glb viewmodel dosyasını yükler.
 * Dosya yoksa, ağ/tarayıcı ortamı desteklemiyorsa veya geçersizse hata fırlatmadan null döner.
 */
export async function tryLoadOptionalGlb(
  scene: Scene,
  fileName: string,
  nodeName: string,
  parent: TransformNode,
  isDisposed: () => boolean,
): Promise<LoadedGlbAsset | null> {
  if (typeof fetch !== 'function' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
    return null;
  }

  const url = `${MODELS_BASE_PATH}/${fileName}`;
  let buffer: ArrayBuffer;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) {
      return null;
    }
    buffer = await response.arrayBuffer();
    if (!hasGlbMagicHeader(buffer) || isDisposed()) {
      return null;
    }
  } catch {
    return null;
  }

  const blobUrl = URL.createObjectURL(new Blob([buffer], { type: 'model/gltf-binary' }));
  try {
    const result = await SceneLoader.ImportMeshAsync('', '', blobUrl, scene, undefined, '.glb');
    if (isDisposed()) {
      for (const mesh of result.meshes) {
        mesh.dispose();
      }
      return null;
    }

    const container = new TransformNode(nodeName, scene);
    container.parent = parent;

    for (const mesh of result.meshes) {
      if (!mesh.parent) {
        mesh.parent = container;
      }
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.receiveShadows = false;
      mesh.renderingGroupId = 1;

      // HDRI yansımalarının ithal edilen PBR metallerde doğru görünmesi için dengeli ortam yoğunluğu
      if (mesh.material instanceof PBRMaterial) {
        mesh.material.environmentIntensity = Math.max(mesh.material.environmentIntensity, 0.72);
      }
    }

    return {
      container,
      meshes: result.meshes,
      dispose: () => {
        for (const mesh of result.meshes) {
          mesh.dispose();
        }
        container.dispose();
      },
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
