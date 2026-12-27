import { Ray } from '@babylonjs/core/Culling/ray';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';

describe('Duvar ve siper mermi engelleme (Raycast Wall Blocking)', () => {
  it('dondurulmuş duvar/siper kapağı arkasındaki hedefe mermi geçmesini kesin engeller', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);

    try {
      // Hedeften önce duran dondurulmuş beton bariyer + üst kapağı (pickable=true)
      const wall = MeshBuilder.CreateBox('cover-wall', { width: 3, height: 1.7, depth: 0.8 }, scene);
      wall.position.set(0, 0.85, 5);
      wall.isPickable = true;
      wall.computeWorldMatrix(true);
      wall.refreshBoundingInfo(true);
      wall.freezeWorldMatrix();

      const wallCap = MeshBuilder.CreateBox('cover-wall-cap', { width: 2.9, height: 0.14, depth: 0.5 }, scene);
      wallCap.position.set(0, 1.77, 5);
      wallCap.isPickable = true;
      wallCap.computeWorldMatrix(true);
      wallCap.refreshBoundingInfo(true);
      wallCap.freezeWorldMatrix();

      // Duvarın arkasında duran hedef kafa hitbox'ı (görünmez ama isVisible=true, visibility=0)
      const dummyHead = MeshBuilder.CreateBox('dummy-head', { width: 0.28, height: 0.3, depth: 0.28 }, scene);
      dummyHead.position.set(0, 1.75, 14);
      dummyHead.isPickable = true;
      dummyHead.visibility = 0;
      dummyHead.computeWorldMatrix(true);

      // 1) AWP dürbün ışını bariyer kapağına nişan alır -> duvar kapağı mermiyi durdurur
      const capRay = new Ray(new Vector3(0, 1.77, 0), new Vector3(0, 0, 1), 220);
      const capHit = scene.pickWithRay(
        capRay,
        (mesh: AbstractMesh) => mesh.isPickable && mesh.isVisible && mesh.isEnabled(),
        false,
      );
      expect(capHit?.hit).toBe(true);
      expect(capHit?.pickedMesh?.name).toBe('cover-wall-cap');
      expect(capHit?.distance).toBeLessThan(6);

      // 2) Gövde yüksekliğinde duvara ateş -> duvar mermiyi durdurur, arka hedef vurulmaz
      const wallRay = new Ray(new Vector3(0, 1.2, 0), new Vector3(0, 0, 1), 220);
      const wallHit = scene.pickWithRay(
        wallRay,
        (mesh: AbstractMesh) => mesh.isPickable && mesh.isVisible && mesh.isEnabled(),
        false,
      );
      expect(wallHit?.hit).toBe(true);
      expect(wallHit?.pickedMesh?.name).toBe('cover-wall');

      // 3) Kapağın hemen üstünden (açık görüş hattından) ateş -> arka hedef kafa vurulur
      const clearRay = new Ray(new Vector3(0, 1.88, 0), new Vector3(0, 0, 1), 220);
      const clearHit = scene.pickWithRay(
        clearRay,
        (mesh: AbstractMesh) => mesh.isPickable && mesh.isVisible && mesh.isEnabled(),
        false,
      );
      expect(clearHit?.hit).toBe(true);
      expect(clearHit?.pickedMesh?.name).toBe('dummy-head');
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
