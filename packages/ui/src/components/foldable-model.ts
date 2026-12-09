import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { FOLDABLE_DIMENSIONS, foldableOutline, type DuoButton } from '../core/duo';
import { polishSilver } from './duo-model';

const {
  width,
  height,
  depth,
  innerWidth,
  innerHeight,
  coverWidth,
  coverHeight,
  corner: outerRadius,
  innerScreenCorner: innerScreenRadius,
  coverCorner: coverRadius,
  hingeCorner: hingeRadius,
} = FOLDABLE_DIMENSIONS;
const half = width / 2;
const pivot = 0.2;
const crease = 0.05;
const edge = 0.9;
// Each leaf's glass stops at the frame rim on the outer edges and runs up to the hinge.
const glassWidth = half - 0.9;
const glassHeight = height - 1.4;
const glassX = 0.1 + glassWidth / 2;
// The back glass keeps a metal rim on the hinge side too.
const backWidth = half - 1.7;
const backX = 0.9 + backWidth / 2;
const island = { width: 41.5, height: 38, rise: 2.2, x: half - 4.2 - 41.5 / 2, y: height / 2 - 4.2 - 38 / 2 };

function outline(w: number, h: number, left: number, right: number) {
  return new THREE.Shape(foldableOutline(w, h, left, right).map(([x, y]) => new THREE.Vector2(x, y)));
}

/** A flat panel whose UVs span its own rectangle, so a texture fills it edge to edge. */
function panelGeometry(shape: THREE.Shape, w: number, h: number, offsetX = 0, fullWidth = w) {
  const geometry = new THREE.ShapeGeometry(shape, 10);
  const positions = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < positions.count; i++) {
    uv.setXY(i, (positions.getX(i) + offsetX + fullWidth / 2) / fullWidth, (positions.getY(i) + h / 2) / h);
  }
  return geometry;
}

/** How far a leaf's rounded hinge corner pulls its hinge edge in, `dy` into the corner. */
function hingeRecession(dy: number) {
  return hingeRadius - hingeRadius * Math.max(0, 1 - (dy / hingeRadius) ** 3) ** (1 / 3);
}

/**
 * An original book-style Android foldable after the Pixel 11 Pro Fold in Porcelain, with the Duo
 * model's interface. Its inner panel is native landscape, and the panel that is folded away goes
 * dark because both share one stream. It carries no logo or name.
 */
export function createFoldableModel(
  outerTexture: THREE.Texture,
  innerTexture: THREE.Texture,
  environment?: THREE.Texture,
) {
  const device = new THREE.Group();
  const left = new THREE.Group();
  const right = new THREE.Group();
  device.add(left, right);
  const hitObjects: THREE.Object3D[] = [];
  const buttons = new Map<DuoButton, THREE.Object3D>();
  const buttonBases = new Map<DuoButton, THREE.Vector3>();
  const buttonOffsets = new Map<DuoButton, number>();
  const buttonTargets: THREE.Object3D[] = [];
  const resources: Array<{ dispose(): void }> = [];
  let hoveredButton: DuoButton | undefined;
  let pressedButton = false;

  // The Duo's finishes: polished rails that catch the studio, warm ceramic back glass and near-black
  // glass that reflects it, so both 3D devices read as the same family.
  const frame = new THREE.MeshPhysicalMaterial({
    color: 0xdfe1e3,
    metalness: 1,
    roughness: 0.07,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  const hinge = frame.clone();
  hinge.roughness = 0.12;
  hinge.side = THREE.DoubleSide;
  polishSilver(frame, environment);
  polishSilver(hinge, environment);
  const ceramic = new THREE.MeshPhysicalMaterial({
    color: 0xefece6,
    metalness: 0.04,
    roughness: 0.26,
    clearcoat: 0.8,
    clearcoatRoughness: 0.1,
  });
  // The island is glossier than the back, so it reads as its own raised piece.
  const islandCeramic = new THREE.MeshPhysicalMaterial({
    color: 0xe4e1da,
    metalness: 0.04,
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  // Graphite lens rings stand out against the light ceramic and still catch the studio.
  const ringMetal = new THREE.MeshPhysicalMaterial({
    color: 0x4a4d52,
    metalness: 1,
    roughness: 0.14,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  polishSilver(ringMetal, environment);
  const islandSeam = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.5 });
  const blackGlass = new THREE.MeshPhysicalMaterial({
    color: 0x030405,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  });
  // Cover glass, and a screen that is off: they face the bright studio head-on, so they reflect
  // only a faint sheen.
  const offGlass = new THREE.MeshPhysicalMaterial({
    color: 0x010102,
    roughness: 0.1,
    envMap: environment ?? null,
    envMapIntensity: 0.12,
  });
  // Screens reflect the studio additively, so the stream stays legible under a faint sheen.
  const sheen = new THREE.MeshStandardMaterial({
    color: 0x000000,
    roughness: 0.04,
    envMap: environment ?? null,
    envMapIntensity: 0.025,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x020203, roughness: 0.3 });
  const antenna = new THREE.MeshStandardMaterial({ color: 0xa9aaa6, roughness: 0.55 });
  const gasket = new THREE.MeshBasicMaterial({ color: 0x080a0c });
  const lensGlass = new THREE.MeshPhysicalMaterial({
    color: 0x03060d,
    envMap: environment ?? null,
    envMapIntensity: 0.05,
    metalness: 1,
    roughness: 0.22,
  });
  const optic = new THREE.MeshPhysicalMaterial({
    color: 0x102137,
    envMap: environment ?? null,
    envMapIntensity: 0.04,
    metalness: 1,
    roughness: 0.3,
  });
  const flash = new THREE.MeshStandardMaterial({ color: 0xefead4, roughness: 0.35 });
  const outerMaterial = new THREE.MeshBasicMaterial({ map: outerTexture, toneMapped: false });
  const innerMaterial = new THREE.MeshBasicMaterial({ map: innerTexture, toneMapped: false });
  resources.push(
    frame,
    hinge,
    ceramic,
    islandCeramic,
    ringMetal,
    islandSeam,
    blackGlass,
    offGlass,
    sheen,
    dark,
    antenna,
    gasket,
    lensGlass,
    optic,
    flash,
    outerMaterial,
    innerMaterial,
  );

  const mesh = <T extends THREE.BufferGeometry>(geometry: T, material: THREE.Material, hit = true) => {
    resources.push(geometry);
    const result = new THREE.Mesh(geometry, material);
    if (hit) hitObjects.push(result);
    return result;
  };
  // A rounded slab exactly w by h by d, from z=0 up to z=d, with softened edges.
  const slab = (
    w: number,
    h: number,
    d: number,
    lr: number,
    rr: number,
    material: THREE.Material,
    bevel: number,
  ) => {
    const geometry = new THREE.ExtrudeGeometry(
      outline(w - 2 * bevel, h - 2 * bevel, Math.max(lr - bevel, 0), Math.max(rr - bevel, 0)),
      {
        depth: d - 2 * bevel,
        bevelEnabled: true,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 3,
        steps: 1,
        curveSegments: 10,
      },
    );
    geometry.translate(0, 0, bevel);
    return mesh(toCreasedNormals(geometry, Math.PI / 3), material);
  };
  // A flat face; `back` turns it to face -z without mirroring left and right.
  const face = (shape: THREE.Shape, material: THREE.Material, back: boolean, hit = true) => {
    const result = mesh(new THREE.ShapeGeometry(shape, 10), material, hit);
    if (back) result.rotation.x = Math.PI;
    return result;
  };
  const disc = (
    part: THREE.Group,
    radius: number,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) => {
    const result = mesh(new THREE.CircleGeometry(radius, 28), material);
    result.rotation.y = Math.PI;
    result.position.set(x, y, z);
    part.add(result);
    return result;
  };

  for (const [part, side] of [
    [left, -1],
    [right, 1],
  ] as const) {
    const lr = side === -1 ? outerRadius : hingeRadius;
    const rr = side === 1 ? outerRadius : hingeRadius;
    const body = slab(half - 0.2, height, depth, lr, rr, frame, edge);
    body.position.set((side * half) / 2, 0, -depth);
    part.add(body);
    const front = face(
      outline(
        glassWidth,
        glassHeight,
        side === -1 ? outerRadius - 0.7 : hingeRadius - 0.5,
        side === 1 ? outerRadius - 0.7 : hingeRadius - 0.5,
      ),
      blackGlass,
      false,
    );
    front.position.set(side * glassX, 0, 0.005);
    part.add(front);
    // The leaf with the cover wears black cover glass on its back, the other one ceramic glass.
    // Each is a thin plate whose bevel catches a highlight along the rail, as on the Duo.
    const back = slab(
      backWidth,
      glassHeight,
      0.3,
      side === -1 ? outerRadius - 0.7 : hingeRadius - 0.8,
      side === 1 ? outerRadius - 0.7 : hingeRadius - 0.8,
      side === -1 ? offGlass : ceramic,
      0.12,
    );
    back.position.set(side * backX, 0, -depth - 0.15);
    part.add(back);

    // Antenna seams cross the outer edge, and the top and bottom near each outer corner.
    const seams: Array<[number, number, number, number]> = [
      [side * (half - 0.23), height / 2 - 11, 0.3, 0.7],
      [side * (half - 0.23), -height / 2 + 11, 0.3, 0.7],
      [side * (half - 21), height / 2 - 0.13, 0.7, 0.3],
      [side * (half - 21), -height / 2 + 0.13, 0.7, 0.3],
    ];
    // Seams sit a hair proud of the flat sides and stop where the rounded edges begin.
    for (const [x, y, w, h] of seams) {
      const line = mesh(new THREE.BoxGeometry(w, h, depth - 2 * edge - 0.1), antenna, false);
      line.position.set(x, y, -depth / 2);
      part.add(line);
    }
  }

  // The flexible panel stops just short of the hinge line on each leaf, leaving a faint crease.
  const innerPanel = (side: -1 | 1) => {
    const w = innerWidth / 2 - crease;
    // The hinge corners stay inside the leaves' own rounded hinge corners.
    const hingeSide = hingeRadius - (height - innerHeight) / 2;
    const shape = outline(
      w,
      innerHeight,
      side === -1 ? innerScreenRadius : hingeSide,
      side === 1 ? innerScreenRadius : hingeSide,
    );
    const x = (side * (innerWidth / 2 + crease)) / 2;
    const panel = mesh(panelGeometry(shape, w, innerHeight, x, innerWidth), innerMaterial);
    panel.name = `inner-display-${side === -1 ? 0 : 1}`;
    panel.position.set(x, 0, 0.03);
    panel.userData['display'] = 'inner';
    const glare = mesh(new THREE.ShapeGeometry(shape, 10), sheen, false);
    glare.position.set(x, 0, 0.06);
    (side === -1 ? left : right).add(panel, glare);
    return panel;
  };
  const innerPanels = [innerPanel(-1), innerPanel(1)];
  const innerCamera = mesh(new THREE.CircleGeometry(1.3, 28), dark);
  innerCamera.name = 'inner-camera';
  innerCamera.position.set(innerWidth / 4, innerHeight / 2 - 5.5, 0.045);
  right.add(innerCamera);

  // The cover sits on the back of the leaf that swings open, like the front of a book.
  const coverShape = outline(coverWidth, coverHeight, coverRadius, coverRadius);
  const cover = mesh(panelGeometry(coverShape, coverWidth, coverHeight), outerMaterial);
  cover.name = 'cover-display';
  cover.rotation.y = Math.PI;
  cover.position.set(-backX, 0, -depth - 0.18);
  cover.userData['display'] = 'outer';
  left.add(cover);
  const coverGlare = mesh(new THREE.ShapeGeometry(coverShape, 10), sheen, false);
  coverGlare.rotation.y = Math.PI;
  coverGlare.position.set(-backX, 0, -depth - 0.21);
  left.add(coverGlare);
  disc(left, 1.3, dark, -backX, coverHeight / 2 - 4.8, -depth - 0.2);

  // A raised ceramic island at the outer top corner of the back. Each lens stands proud in a
  // polished ring over dark glass, built the way the Duo builds its cameras.
  const plinth = slab(island.width, island.height, island.rise, 11, 11, islandCeramic, 0.7);
  plinth.position.set(island.x, island.y, -depth - island.rise);
  right.add(plinth);
  // A fine seam where the island meets the back glass outlines it from straight behind.
  const seamLine = slab(island.width + 0.7, island.height + 0.7, 0.3, 11.35, 11.35, islandSeam, 0.1);
  seamLine.position.set(island.x, island.y, -depth - 0.3);
  right.add(seamLine);
  const top = -depth - island.rise;
  const lensRing = (x: number, y: number, radius: number) => {
    const ring = mesh(new THREE.CylinderGeometry(radius + 1.3, radius + 1.3, 1.3, 64), ringMetal);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y, top - 0.6);
    right.add(ring);
    const face = top - 1.26;
    disc(right, radius + 0.4, gasket, x, y, face);
    disc(right, radius, lensGlass, x, y, face - 0.02);
    disc(right, radius * 0.4, optic, x, y, face - 0.04);
    disc(right, radius * 0.28, lensGlass, x, y, face - 0.06);
    const reflection = disc(right, radius * 0.12, optic, x - radius * 0.16, y + radius * 0.18, face - 0.08);
    reflection.scale.y = 0.55;
  };
  // From behind, the outer edge is on the left: +x here is the viewer's left.
  const cellX = 9.6;
  const cellY = 8.6;
  lensRing(island.x + cellX, island.y + cellY, 6);
  lensRing(island.x - cellX, island.y + cellY, 5);
  lensRing(island.x + cellX, island.y - cellY, 5);
  disc(right, 3, ringMetal, island.x - cellX, island.y - cellY, top - 0.02);
  disc(right, 2.5, flash, island.x - cellX, island.y - cellY, top - 0.05);
  disc(right, 0.7, gasket, island.x - cellX - 6, island.y - cellY, top - 0.02);

  // A USB-C port, a microphone and a speaker grille on the bottom edge of the leaf in the hand.
  const bottom = (geometry: THREE.BufferGeometry, x: number) => {
    const hole = mesh(geometry, dark, false);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(x, -height / 2 - 0.02, -depth / 2);
    right.add(hole);
  };
  bottom(new THREE.ShapeGeometry(outline(8.4, 2.5, 1.2, 1.2)), half / 2);
  bottom(new THREE.CircleGeometry(0.35, 10), half / 2 - 12);
  for (let i = 0; i < 4; i++) bottom(new THREE.CircleGeometry(0.4, 10), half / 2 + 12 + i * 1.8);

  // The power key above the volume rocker, on the outer edge of the leaf that stays in the hand.
  const addButton = (name: DuoButton, length: number, fromTop: number) => {
    const button = mesh(new THREE.BoxGeometry(0.8, length, 2.4), frame);
    button.name = `button-${name}`;
    button.userData['button'] = name;
    button.position.set(half + 0.1, height / 2 - fromTop, -depth / 2);
    right.add(button);
    buttons.set(name, button);
    buttonBases.set(name, button.position.clone());
    // A deeper invisible target keeps the narrow keys easy to click.
    const target = mesh(new THREE.BoxGeometry(4.5, length, depth), frame, false);
    target.position.set(half + 2, button.position.y, -depth / 2);
    target.userData['button'] = name;
    target.visible = false;
    target.updateMatrix();
    buttonTargets.push(target);
  };
  addButton('side', 14, 52);
  addButton('volumeUp', 9.6, 72.5);
  addButton('volumeDown', 9.6, 82.5);

  // The hinge cover spans the gap that opens between the leaves' hinge edges as they fold. Each
  // row joins the leaves at one height and follows their rounded corners, so the closed phone's
  // hinge side is flat with round corners like its other edges.
  const rows: Array<[number, number]> = [];
  const steps = 8;
  for (let i = -steps; i <= steps; i++) {
    const dy = 0.97 * hingeRadius * Math.sin((Math.PI / 2) * (Math.abs(i) / steps));
    rows.push([Math.sign(i || -1) * (height / 2 - hingeRadius + dy), hingeRecession(dy)]);
    if (i === 0) rows.push([height / 2 - hingeRadius, 0]);
  }
  const columns = 12;
  const coverGeometry = new THREE.BufferGeometry();
  coverGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(rows.length * (columns + 1) * 3), 3),
  );
  const coverIndex: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < columns; j++) {
      const a = i * (columns + 1) + j;
      const b = a + columns + 1;
      coverIndex.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  coverGeometry.setIndex(coverIndex);
  const hingeCover = mesh(coverGeometry, hinge);
  device.add(hingeCover);
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const shapeHinge = (closed: number) => {
    const positions = coverGeometry.getAttribute('position') as THREE.BufferAttribute;
    rows.forEach(([y, recession], i) => {
      from.set(-0.1 - recession, y, -depth + 0.5).applyMatrix4(left.matrix);
      to.set(0.1 + recession, y, -depth + 0.5).applyMatrix4(right.matrix);
      for (let j = 0; j <= columns; j++) {
        const u = j / columns;
        // A hair proud of the leaves' edges, and gently domed once the phone closes.
        const out = 0.08 + 0.4 * closed * Math.sin(Math.PI * u);
        positions.setXYZ(
          i * (columns + 1) + j,
          from.x + (to.x - from.x) * u,
          y,
          from.z + (to.z - from.z) * u - out,
        );
      }
    });
    positions.needsUpdate = true;
    coverGeometry.computeVertexNormals();
    coverGeometry.computeBoundingBox();
    coverGeometry.computeBoundingSphere();
  };

  let previousAngle: number | undefined;
  const setAngle = (degrees: number) => {
    if (previousAngle === degrees) return;
    previousAngle = degrees;
    const radians = THREE.MathUtils.degToRad((180 - degrees) / 2);
    const s = Math.sin(radians),
      c = Math.cos(radians);
    for (const [part, sign] of [
      [left, 1],
      [right, -1],
    ] as const) {
      part.rotation.y = sign * radians;
      part.position.set(-sign * pivot * s, 0, pivot * (1 - c));
      part.updateMatrix();
    }
    shapeHinge(1 - degrees / 180);
    device.updateMatrixWorld(true);
  };
  setAngle(180);

  return {
    device,
    hitObjects,
    setAngle,
    /** Only the shown screen carries the stream; the other one is off glass. */
    setActiveDisplays: (outer: boolean, inner: boolean) => {
      cover.material = outer ? outerMaterial : offGlass;
      for (const panel of innerPanels) panel.material = inner ? innerMaterial : offGlass;
    },
    buttonAnchors: () =>
      [...buttonBases].map(([button, base]) => ({
        button,
        point: base.clone().applyMatrix4(right.matrixWorld),
        outward: base
          .clone()
          .add(new THREE.Vector3(10, 0, 0))
          .applyMatrix4(right.matrixWorld),
      })),
    getBounds: (bounds: THREE.Box3) => {
      bounds.makeEmpty();
      const objectBounds = new THREE.Box3();
      for (const object of hitObjects) {
        if (!(object instanceof THREE.Mesh) || object.userData['button']) continue;
        if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
        objectBounds.copy(object.geometry.boundingBox!).applyMatrix4(object.matrixWorld);
        bounds.union(objectBounds);
      }
      return bounds;
    },
    pick: (ray: THREE.Raycaster) => {
      const surface = ray.intersectObjects(hitObjects, false)[0];
      if (surface?.object.userData['display'] || surface?.object.userData['button']) return surface;
      for (const target of buttonTargets)
        target.matrixWorld.multiplyMatrices(right.matrixWorld, target.matrix);
      const hardware = ray.intersectObjects(buttonTargets, false)[0];
      return hardware && (!surface || hardware.distance <= surface.distance) ? hardware : surface;
    },
    /** There is no prepared appearance; the procedural body is the whole model. */
    loadAppearance: async () => undefined,
    highlightButton: (name?: DuoButton, pressed = false) => {
      hoveredButton = name;
      pressedButton = pressed;
    },
    animateButtons: (dt: number) => {
      let moving = false;
      for (const [name, button] of buttons) {
        const base = buttonBases.get(name)!;
        const goal =
          name === hoveredButton ?
            pressedButton ? 0
            : 0.4
          : 0.12;
        let offset = THREE.MathUtils.damp(buttonOffsets.get(name) ?? 0.12, goal, 22, dt);
        if (Math.abs(offset - goal) < 0.001) offset = goal;
        else moving = true;
        buttonOffsets.set(name, offset);
        button.position.copy(base);
        button.position.x += offset;
      }
      return moving;
    },
    dispose: () => {
      resources.forEach((resource) => resource.dispose());
    },
  };
}
