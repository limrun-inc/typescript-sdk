import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createFoldableModel } from './foldable-model';
import { panelTouch } from '../core/duo';

function rayAt(model: ReturnType<typeof createFoldableModel>, name: string, offset = new THREE.Vector3()) {
  const panel = model.device.getObjectByName(name)!;
  const point = panel.localToWorld(offset.clone());
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(panel.matrixWorld);
  return new THREE.Raycaster(point.clone().addScaledVector(normal, 80), normal.negate()).intersectObjects(
    model.hitObjects,
    false,
  )[0];
}

describe('Android foldable geometry', () => {
  it.each([110, 180])('maps both inner leaves onto one landscape panel at %s°', (angle) => {
    const model = createFoldableModel(new THREE.Texture(), new THREE.Texture());
    model.setAngle(angle);
    for (const side of [0, 1]) {
      const hit = rayAt(model, `inner-display-${side}`)!;
      expect(hit.object.userData['display']).toBe('inner');
      const point = panelTouch(hit.uv!.x, hit.uv!.y);
      // Each leaf's centre is a quarter of the way in from its outer edge.
      expect(point.x).toBeCloseTo(side === 0 ? 0.25 : 0.75, 2);
      expect(point.y).toBeCloseTo(0.5);
    }
    model.dispose();
  });

  it('keeps the top of the inner panel at the top', () => {
    const model = createFoldableModel(new THREE.Texture(), new THREE.Texture());
    const hit = rayAt(model, 'inner-display-1', new THREE.Vector3(0, 40, 0))!;
    expect(panelTouch(hit.uv!.x, hit.uv!.y).y).toBeLessThan(0.5);
    model.dispose();
  });

  it('exposes an upright cover when folded', () => {
    const model = createFoldableModel(new THREE.Texture(), new THREE.Texture());
    model.setAngle(0);
    model.device.rotation.y = Math.PI / 2;
    model.device.updateMatrixWorld(true);
    const center = rayAt(model, 'cover-display')!;
    expect(center.object.name).toBe('cover-display');
    expect(panelTouch(center.uv!.x, center.uv!.y).x).toBeCloseTo(0.5);
    const upper = rayAt(model, 'cover-display', new THREE.Vector3(0, 40, 0))!;
    expect(panelTouch(upper.uv!.x, upper.uv!.y).y).toBeLessThan(0.5);
    model.dispose();
  });

  it('darkens the screen that is folded away', () => {
    const outer = new THREE.Texture();
    const inner = new THREE.Texture();
    const model = createFoldableModel(outer, inner);
    const material = (name: string) =>
      (model.device.getObjectByName(name) as THREE.Mesh).material as THREE.MeshBasicMaterial;
    model.setActiveDisplays(true, false);
    expect(material('cover-display').map).toBe(outer);
    expect(material('inner-display-0').map).toBeFalsy();
    model.setActiveDisplays(false, true);
    expect(material('cover-display').map).toBeFalsy();
    expect(material('inner-display-1').map).toBe(inner);
    model.dispose();
  });
});
