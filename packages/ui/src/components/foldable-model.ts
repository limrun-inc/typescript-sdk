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
 * An original book-style Android foldable after the Pixel 11 Pro Fold in Obsidian, with the Duo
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

  // Satin dark aluminium for the frame, hinge cover and camera island.
  const frame = new THREE.MeshPhysicalMaterial({
    color: 0x2b2e32,
    metalness: 1,
    roughness: 0.3,
    clearcoat: 0.6,
    clearcoatRoughness: 0.18,
  });
  const hinge = frame.clone();
  hinge.side = THREE.DoubleSide;
  const islandMetal = new THREE.MeshPhysicalMaterial({ color: 0x2c2e33, metalness: 0.9, roughness: 0.42 });
  polishSilver(frame, environment);
  polishSilver(hinge, environment);
  polishSilver(islandMetal, environment);
  frame.envMapIntensity = 0.65;
  hinge.envMapIntensity = 0.65;
  islandMetal.envMapIntensity = 0.7;
  // Frosted back glass, and gloss black glass on the screens and camera visors.
  const backGlass = new THREE.MeshPhysicalMaterial({
    color: 0x353b3f,
    roughness: 0.55,
    envMap: environment ?? null,
    envMapIntensity: 0.18,
  });
  const blackGlass = new THREE.MeshPhysicalMaterial({
    color: 0x040506,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMap: environment ?? null,
    envMapIntensity: 0.12,
  });
  const visorGlass = new THREE.MeshStandardMaterial({
    color: 0x000000,
    roughness: 0.05,
    envMap: environment ?? null,
    envMapIntensity: 0.06,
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
  const seam = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 });
  const ring = new THREE.MeshStandardMaterial({ color: 0x55595f, metalness: 0.9, roughness: 0.3 });
  const lens = new THREE.MeshPhysicalMaterial({
    color: 0x3b3470,
    metalness: 0.6,
    roughness: 0.12,
    clearcoat: 1,
    envMap: environment ?? null,
    envMapIntensity: 0.3,
  });
  const glint = new THREE.MeshBasicMaterial({ color: 0x9c8fd6 });
  const flash = new THREE.MeshStandardMaterial({ color: 0xe8e1cc, roughness: 0.35, emissive: 0x3a352a });
  const outerMaterial = new THREE.MeshBasicMaterial({ map: outerTexture, toneMapped: false });
  const innerMaterial = new THREE.MeshBasicMaterial({ map: innerTexture, toneMapped: false });
  resources.push(
    frame,
    hinge,
    islandMetal,
    backGlass,
    blackGlass,
    visorGlass,
    sheen,
    dark,
    seam,
    ring,
    lens,
    glint,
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
    // The leaf with the cover wears gloss glass on its back; the other one frosted glass.
    const back = face(
      outline(
        backWidth,
        glassHeight,
        side === -1 ? outerRadius - 0.7 : hingeRadius - 0.8,
        side === 1 ? outerRadius - 0.7 : hingeRadius - 0.8,
      ),
      side === -1 ? blackGlass : backGlass,
      true,
    );
    back.position.set(side * backX, 0, -depth - 0.005);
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
      const line = mesh(new THREE.BoxGeometry(w, h, depth - 2 * edge - 0.1), seam, false);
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
  cover.position.set(-backX, 0, -depth - 0.03);
  cover.userData['display'] = 'outer';
  left.add(cover);
  const coverGlare = mesh(new THREE.ShapeGeometry(coverShape, 10), sheen, false);
  coverGlare.rotation.y = Math.PI;
  coverGlare.position.set(-backX, 0, -depth - 0.06);
  left.add(coverGlare);
  disc(left, 1.3, dark, -backX, coverHeight / 2 - 4.8, -depth - 0.045);

  // A raised satin island at the outer top corner of the back, holding two gloss black visors.
  const plinth = slab(island.width, island.height, island.rise, 11, 11, islandMetal, 0.6);
  plinth.position.set(island.x, island.y, -depth - island.rise);
  right.add(plinth);
  const top = -depth - island.rise - 0.01;
  const visorHeight = 16.5;
  for (const sign of [1, -1]) {
    const visor = face(outline(38, visorHeight, 8, 8), visorGlass, true);
    visor.position.set(island.x, island.y + (sign * (visorHeight + 2)) / 2, top);
    right.add(visor);
  }
  // From behind, the outer edge is on the left: +x here is the viewer's left.
  const camera = (x: number, y: number, radius: number) => {
    disc(right, radius + 0.7, ring, x, y, top - 0.01);
    disc(right, radius, dark, x, y, top - 0.02);
    disc(right, radius * 0.72, lens, x, y, top - 0.03);
    disc(right, radius * 0.3, dark, x, y, top - 0.04);
    disc(right, radius * 0.14, glint, x + radius * 0.2, y + radius * 0.25, top - 0.05);
  };
  const upper = island.y + (visorHeight + 2) / 2;
  const lower = island.y - (visorHeight + 2) / 2;
  disc(right, 3.2, ring, island.x + 11.8, upper, top - 0.01);
  disc(right, 2.6, flash, island.x + 11.8, upper, top - 0.02);
  camera(island.x - 10.9, upper, 2.2);
  camera(island.x + 11.8, lower, 3.2);
  camera(island.x - 2.5, lower, 1.2);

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
      cover.material = outer ? outerMaterial : dark;
      for (const panel of innerPanels) panel.material = inner ? innerMaterial : dark;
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
