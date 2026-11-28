import * as THREE from 'three';

function wingGeometry() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, .09, .21, .025, .12, .46, 0, -.14, .21, -.01, -.11, 0, 0, -.06,
  ], 3));
  geometry.setIndex([0, 1, 3, 1, 2, 3, 0, 3, 4]);
  geometry.computeVertexNormals();
  return geometry;
}

function newspaper() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b2aa91';
  ctx.fillRect(0, 0, 128, 96);
  ctx.fillStyle = '#4c4b43';
  ctx.font = 'bold 16px Georgia';
  ctx.fillText('ВЕСТНИК', 8, 19);
  ctx.fillRect(8, 23, 112, 2);
  ctx.fillRect(8, 30, 46, 24);
  for (let row = 0; row < 11; row++) {
    for (let column = 0; column < 3; column++) {
      if (column === 0 && row < 5) continue;
      ctx.fillRect(8 + column * 39, 31 + row * 5, 25 + row % 8, 1.4);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
}

export function createStreetEvents(scene, tileLength) {
  const groups = Array.from({ length: 3 }, () => {
    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);
    return group;
  });
  const feathers = new THREE.MeshLambertMaterial({ color: 0x252728, side: THREE.DoubleSide });
  const oval = new THREE.SphereGeometry(1, 7, 5);
  const wing = wingGeometry();
  const birds = Array.from({ length: 3 }, () => {
    const body = new THREE.Group();
    const torso = new THREE.Mesh(oval, feathers);
    torso.scale.set(.081, .09, .17);
    const head = new THREE.Mesh(oval, feathers);
    head.scale.set(.06, .064, .076);
    head.position.set(0, .069, -.13);
    const beak = new THREE.Mesh(oval, feathers);
    beak.scale.set(.028, .022, .076);
    beak.position.set(0, .058, -.21);
    const wings = [-1, 1].map(side => {
      const mesh = new THREE.Mesh(wing, feathers);
      mesh.scale.x = side;
      mesh.position.x = side * .045;
      body.add(mesh);
      return mesh;
    });
    body.add(torso, head, beak);
    groups[0].add(body);
    return { body, wings };
  });
  const page = new THREE.PlaneGeometry(.36, .265, 2, 1);
  const vertices = page.attributes.position;
  vertices.setZ(1, .037);
  vertices.setZ(4, .035);
  page.computeVertexNormals();
  const paper = new THREE.InstancedMesh(page, newspaper(), 7);
  paper.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  paper.frustumCulled = false;
  groups[1].add(paper);
  const dummy = new THREE.Object3D();

  const shutter = new THREE.Group();
  const slat = new THREE.BoxGeometry(.065, .16, 1.23);
  const timber = new THREE.MeshLambertMaterial({ color: 0x626556 });
  const boards = new THREE.InstancedMesh(slat, timber, 7);
  for (let i = 0; i < 7; i++) {
    boards.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, -.1 - .18 * i, 0));
  }
  shutter.add(boards);
  groups[2].add(shutter);

  const seen = new Set();
  const ages = [0, 0, 0];
  const indices = [null, null, null];
  const point = new THREE.Vector3();
  let lastDepth = 0;

  return {
    reset() {
      seen.clear();
      indices.fill(null);
      lastDepth = 0;
    },
    update(dt, depth, origin, phase, tiles, enabled, playAt) {
      for (let kind = 0; kind < groups.length; kind++) {
        const group = groups[kind];
        group.visible = false;
        if (!enabled) continue;
        const slot = (kind + phase) % 3;
        const index = slot + 3 * Math.round(((depth - 15) / tileLength - slot) / 3);
        const tile = tiles.find(tile => tile.index === index);
        if (!tile) continue;
        const anchor = index * tileLength + 15;
        const side = index % 2 ? -1 : 1;
        if (indices[kind] !== index) {
          indices[kind] = index;
          ages[kind] = seen.has(index) ? 8 : 0;
        }
        const gap = Math.abs(anchor - depth);
        const approach = gap < Math.abs(anchor - lastDepth);
        if (dt && approach && gap < 11 && !seen.has(index)) {
          seen.add(index);
          if (kind !== 2) {
            point.set(side * 5.8, .4, origin - anchor);
            playAt(kind === 0 ? 'wings' : 'paper', point);
          }
        }
        const before = ages[kind];
        if (seen.has(index)) ages[kind] = Math.min(8, before + dt);
        const age = ages[kind];
        if (gap > 32 || (kind === 0 && age > 2.8)) continue;
        group.visible = true;
        group.position.set(0, 0, origin - anchor);

        if (kind === 0) {
          birds.forEach(({ body, wings }, i) => {
            const t = Math.max(0, age - i * .12);
            body.position.set(side * (5.85 + i * .23 - t * (1.45 + .23 * i)),
              .11 + t * (1.5 + .22 * i), i * .56 - t * (2.7 + i * .15));
            body.rotation.y = side * (.44 + i * .08);
            const beat = t ? Math.sin(t * 23 + i) * .95 : -1.28;
            wings[0].rotation.z = -beat;
            wings[1].rotation.z = beat;
            wings[0].rotation.y = t ? .12 : -1.04;
            wings[1].rotation.y = t ? -.12 : 1.04;
          });
        } else if (kind === 1) {
          for (let i = 0; i < paper.count; i++) {
            const t = Math.min(1, Math.max(0, (age - i * .09) / (2.7 + i * .15)));
            const lift = Math.sin(t * Math.PI);
            dummy.position.set(side * (5.7 - t * (5.8 + i * .6)), .035 + i * .003 + lift * (.4 + i * .15),
              i * .25 - 1.4 * t + lift * Math.sin(i + t * 6));
            dummy.rotation.set(-Math.PI / 2 + lift * Math.sin(t * 18 + i), 0, i + t * (3 + i));
            dummy.updateMatrix();
            paper.setMatrixAt(i, dummy.matrix);
          }
          paper.instanceMatrix.needsUpdate = true;
        } else {
          shutter.position.set(tile.shutterX, 4.97, -3);
          const angle = age < .45 ? .85 * Math.cos(age / .45 * Math.PI / 2)
            : .25 * Math.abs(Math.sin((age - .45) * 13)) * Math.exp(-4 * (age - .45));
          shutter.rotation.z = -side * angle;
          if (before < .45 && age >= .45) {
            point.copy(group.position).add(shutter.position);
            playAt('shutter', point);
          }
        }
      }
      lastDepth = depth;
    },
  };
}
