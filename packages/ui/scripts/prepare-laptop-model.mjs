// Prepares src/assets/laptop.glb, the model RemoteControl's 3D laptop draws around a Windows guest,
// from "Laptop" by keskin, CC BY 4.0: https://sketchfab.com/3d-models/laptop-f40e8dab87e34b1194d0a183f337961c
// Whoever serves the result, the package or a host through its model URL, credits the author as
// CC BY asks; the README does for the package.
//
// Download the model's glTF from Sketchfab, then, from a folder with @gltf-transform/core,
// @gltf-transform/extensions and @gltf-transform/functions 4.x, meshoptimizer and sharp installed:
//   node prepare-laptop-model.mjs laptop/scene.gltf laptop.glb
//
// The prepared model keeps the contract macbook-frame.tsx loads, with laptop- names:
// - Units are hundredths of the screen's width; x right, y up, z toward the viewer.
// - The hinge is the x axis. `laptop-lid` stands upright on it, and turning that node about x
//   opens or closes the lid; a quarter turn closes it flat on the keyboard deck. `laptop-base`
//   holds the rest.
// - `laptop-screen` is the display, under the lid, with plain black glass for a material and
//   texture coordinates from (0, 0) at its bottom left to (1, 1) at its top right. Its extras carry
//   the display's aspect ratio and a notch of 0.
// The source textures a vendor's photograph and wordmark onto it: the keys, the screen's wallpaper,
// the lid's logo and the chin's lettering. None of that ships. The keys are modeled one by one, so
// plain colors draw them, and the silver body turns dark grey, which no vendor's laptop is known by.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('usage: node prepare-laptop-model.mjs <in.gltf> <out.glb>');

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const document = await io.read(input);
const root = document.getRoot();
const scene = root.getDefaultScene() ?? root.listScenes()[0];

// The source's parts, by the names its Sketchfab export gives them.
const byName = (name) => {
  const node = root.listNodes().find((n) => n.getName() === name);
  if (!node) throw new Error(`the model has no node ${name}; is it the model this script prepares?`);
  return node;
};
const lidGroup = byName('Plane.001_1');
const baseGroups = ['Plane_0', 'Plane.012_2', 'Sphere_3'].map(byName);
const screenNode = byName('Object_14');

// Every mesh node under a group, with its world matrix.
const meshesUnder = (group) => {
  const found = [];
  const walk = (node) => {
    if (node.getMesh()) found.push(node);
    node.listChildren().forEach(walk);
  };
  walk(group);
  return found;
};

function transform(m, [x, y, z]) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

// Every world-space point of a group's meshes.
const worldPoints = (group) => {
  const found = [];
  for (const node of meshesUnder(group)) {
    const matrix = node.getWorldMatrix();
    for (const primitive of node.getMesh().listPrimitives()) {
      const position = primitive.getAttribute('POSITION');
      const p = [0, 0, 0];
      for (let i = 0; i < position.getCount(); i++) {
        position.getElement(i, p);
        found.push(transform(matrix, p));
      }
    }
  }
  return found;
};
const bounds = (points) => {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], p[a]);
      max[a] = Math.max(max[a], p[a]);
    }
  }
  return { min, max };
};

// The open lid leans back: its top is further from the viewer than its bottom. It stands up about
// its foot, the lowest edge of the lid; the quarter-turn hinge below then places the axis exactly.
const screen = bounds(worldPoints(screenNode));
const lean = Math.atan2(screen.max[2] - screen.min[2], screen.max[1] - screen.min[1]);
const lidPoints = worldPoints(lidGroup);
const footY = bounds(lidPoints).min[1];
const footPoints = lidPoints.filter((p) => p[1] < footY + 0.002);
const footZ = footPoints.reduce((sum, p) => sum + p[2], 0) / footPoints.length;
const scale = 100 / (screen.max[0] - screen.min[0]);

// Moves a world point into the target frame, standing the lid's points upright about its foot.
const place = (point, upright) => {
  let y = point[1] - footY;
  let z = point[2] - footZ;
  if (upright) [y, z] = [y * Math.cos(lean) - z * Math.sin(lean), y * Math.sin(lean) + z * Math.cos(lean)];
  return [point[0] * scale, y * scale, z * scale];
};
const placeNormal = (normal, upright) => {
  let [x, y, z] = normal;
  if (upright) [y, z] = [y * Math.cos(lean) - z * Math.sin(lean), y * Math.sin(lean) + z * Math.cos(lean)];
  return [x, y, z];
};

// The body's colors: dark grey metal, near-black keys, and black glass, none of them textured.
const SPACE_GREY = [0.035, 0.037, 0.04, 1];
const material = (name, color, metallic, roughness) =>
  document
    .createMaterial(name)
    .setBaseColorFactor(color)
    .setMetallicFactor(metallic)
    .setRoughnessFactor(roughness);
const shell = material('laptop-shell', SPACE_GREY, 0.85, 0.45);
const keys = material('laptop-keys', [0.012, 0.012, 0.013, 1], 0, 0.6);
const glass = material('laptop-glass', [0, 0, 0, 1], 0, 0.15);
const replacements = new Map([
  // The silver body, and the lid's back, whose texture is the vendor's wordmark.
  ['Metal', shell],
  ['Metal_logo', shell],
  ['Keyboard', keys],
  // The chin below the display, whose texture is the vendor's lettering.
  ['Glass_logo', glass],
  ['Glass', glass],
  // Inside the ports, where a purple plastic would only catch the eye.
  ['Plastic_pirple', material('laptop-port', [0.02, 0.02, 0.022, 1], 0, 0.5)],
  // The webcam's lens, which the source leaves white.
  ['Camera_glass', material('laptop-camera', [0.01, 0.012, 0.02, 1], 0, 0.1)],
]);

// Rebuilds a part's meshes in the target frame, under one named node.
const lid = document.createNode('laptop-lid');
const base = document.createNode('laptop-base');
const rebuild = (group, target, upright) => {
  for (const node of meshesUnder(group)) {
    const matrix = node.getWorldMatrix();
    const normalMatrix = matrix.slice();
    normalMatrix[12] = normalMatrix[13] = normalMatrix[14] = 0;
    const mesh = node.getMesh().clone();
    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute('POSITION').clone();
      const p = [0, 0, 0];
      for (let i = 0; i < position.getCount(); i++) {
        position.getElement(i, p);
        position.setElement(i, place(transform(matrix, p), upright));
      }
      primitive.setAttribute('POSITION', position);
      const normals = primitive.getAttribute('NORMAL');
      if (normals) {
        const copy = normals.clone();
        const n = [0, 0, 0];
        for (let i = 0; i < copy.getCount(); i++) {
          copy.getElement(i, n);
          const turned = placeNormal(transform(normalMatrix, n), upright);
          const length = Math.hypot(...turned) || 1;
          copy.setElement(
            i,
            turned.map((v) => v / length),
          );
        }
        primitive.setAttribute('NORMAL', copy);
      }
      primitive.setAttribute('TANGENT', null);
      const replacement = replacements.get(primitive.getMaterial()?.getName());
      if (replacement) primitive.setMaterial(replacement);
    }
    const part = document.createNode(node === screenNode ? 'laptop-screen' : node.getName()).setMesh(mesh);
    target.addChild(part);
    if (node === screenNode) prepareScreen(part);
  }
};

// The display: black glass, texture coordinates spanning it, and its aspect ratio. It sits on the
// lid's black glass, which a depth test cannot tell apart from it, so it moves just in front. A
// black pixel textures it, since pruning drops texture coordinates no texture reads.
const SCREEN_LIFT = 0.05;
const blackPixel = await sharp({ create: { width: 1, height: 1, channels: 3, background: '#000' } })
  .png()
  .toBuffer();
function prepareScreen(part) {
  const screenGlass = document
    .createMaterial('laptop-screen')
    .setBaseColorFactor([0, 0, 0, 1])
    .setBaseColorTexture(
      document.createTexture('laptop-screen').setImage(blackPixel).setMimeType('image/png'),
    )
    .setMetallicFactor(0)
    .setRoughnessFactor(0.1);
  const min = [Infinity, Infinity];
  const max = [-Infinity, -Infinity];
  const p = [0, 0, 0];
  for (const primitive of part.getMesh().listPrimitives()) {
    const position = primitive.getAttribute('POSITION');
    for (let i = 0; i < position.getCount(); i++) {
      position.getElement(i, p);
      for (const a of [0, 1]) {
        min[a] = Math.min(min[a], p[a]);
        max[a] = Math.max(max[a], p[a]);
      }
    }
  }
  for (const primitive of part.getMesh().listPrimitives()) {
    const position = primitive.getAttribute('POSITION');
    for (let i = 0; i < position.getCount(); i++) {
      position.getElement(i, p);
      position.setElement(i, [p[0], p[1], p[2] + SCREEN_LIFT]);
    }
    const uv = document
      .createAccessor()
      .setType('VEC2')
      .setArray(new Float32Array(position.getCount() * 2));
    for (let i = 0; i < position.getCount(); i++) {
      position.getElement(i, p);
      uv.setElement(i, [(p[0] - min[0]) / (max[0] - min[0]), (p[1] - min[1]) / (max[1] - min[1])]);
    }
    primitive.setAttribute('TEXCOORD_0', uv).setMaterial(screenGlass);
  }
  part.setExtras({ aspect: (max[0] - min[0]) / (max[1] - min[1]), notch: 0 });
}

rebuild(lidGroup, lid, true);
for (const group of baseGroups) rebuild(group, base, false);

// The hinge: the axis a quarter turn about which closes the lid flat on the deck with its top edge
// at the base's front edge, as for the MacBook. Turned a quarter about (py, pz), a point (y, z)
// lands at (py + pz - z, pz - py + y): the lid's front face rests on the deck, a hair above it, and
// its top edge reaches the front edge.
const positions = (group, keep = () => true) => {
  const found = [];
  const p = [0, 0, 0];
  for (const node of group.listChildren()) {
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const position = primitive.getAttribute('POSITION');
      for (let i = 0; i < position.getCount(); i++) {
        position.getElement(i, p);
        if (keep(p)) found.push([...p]);
      }
    }
  }
  return found;
};
const most = (points, axis) => points.reduce((m, p) => Math.max(m, p[axis]), -Infinity);
const deckTop = most(positions(base), 1);
const frontEdge = most(positions(base), 2);
const lidTop = most(positions(lid), 1);
// The lid's front face, away from its foot.
const lidFace = most(
  positions(lid, (p) => p[1] > 10),
  2,
);
const sum = deckTop + 0.02 + lidFace;
const difference = frontEdge - lidTop;
const pivot = [(sum - difference) / 2, (sum + difference) / 2];
for (const group of [base, lid]) {
  for (const node of group.listChildren()) {
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const position = primitive.getAttribute('POSITION');
      const p = [0, 0, 0];
      for (let i = 0; i < position.getCount(); i++) {
        position.getElement(i, p);
        position.setElement(i, [p[0], p[1] - pivot[0], p[2] - pivot[1]]);
      }
    }
  }
}
const model = document.createNode('laptop').addChild(base).addChild(lid);
for (const child of scene.listChildren()) child.dispose();
scene.addChild(model);

await document.transform(
  prune(),
  dedup(),
  weld(),
  // Reordered and quantized, but not meshopt-compressed: its decoder needs WebAssembly, which a
  // page's content security policy may refuse, and the bundled model must load on any page.
  reorder({ encoder: MeshoptEncoder }),
  quantize(),
);
await io.write(output, document);
console.log(
  `wrote ${output}: hinge at y ${pivot[0].toFixed(3)}, z ${pivot[1].toFixed(3)}; lid leaned ${(
    (lean * 180) /
    Math.PI
  ).toFixed(1)}°, display aspect ${(
    (screen.max[0] - screen.min[0]) /
    Math.hypot(screen.max[1] - screen.min[1], screen.max[2] - screen.min[2])
  ).toFixed(3)}`,
);
