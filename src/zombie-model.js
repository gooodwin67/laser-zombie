import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const files = {
  walk: 'zombie-walk.glb',
  idle: 'zombie-idle.glb',
  shuffle: 'zombie-shuffle.glb',
  'idle-alt': 'zombie-idle-alt.glb',
  'attack-punches': 'zombie-attack-punches.glb',
  'face-hit': 'zombie-face-hit.glb',
  'knees-death': 'zombie-knees-death.glb',
  crawling: 'zombie-crawling.glb',
  'angry-walk': 'zombie-angry-walk.glb',
  'walk-alt': 'zombie-walk-alt.glb',
  'orc-mad': 'zombie-orc-mad.glb',
};

function inPlace(clip) {
  const result = clip.clone();
  for (const track of result.tracks) {
    if (track.name !== 'root.position' || track.getValueSize() !== 3) continue;
    for (let i = 3; i < track.values.length; i += 3) {
      track.values[i] = track.values[0];
      track.values[i + 2] = track.values[2];
    }
  }
  return result;
}

function createRig(model, clips) {
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map(clips.map(([mode, clip]) => [mode, mixer.clipAction(clip)]));
  for (const mode of ['face-hit', 'knees-death', 'orc-mad']) {
    const action = actions.get(mode);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
  }
  let current = actions.get('idle');
  current.play();
  mixer.update(0);
  model.updateMatrixWorld(true);

  const forward = new THREE.Vector3();
  const foot = new THREE.Vector3();
  const toe = new THREE.Vector3();
  for (const side of ['l', 'r']) {
    const footJoint = model.getObjectByName('foot' + side);
    const toeJoint = model.getObjectByName('toes_01' + side);
    if (!footJoint || !toeJoint) continue;
    forward.add(toeJoint.getWorldPosition(toe).sub(footJoint.getWorldPosition(foot)));
  }
  model.rotation.y -= Math.atan2(forward.x, forward.z);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = 1.76 / (bounds.max.y - bounds.min.y);
  model.scale.multiplyScalar(scale);
  model.position.addScaledVector(new THREE.Vector3(center.x, bounds.min.y, center.z), -scale);

  return {
    model,
    duration(mode) { return actions.get(mode).getClip().duration; },
    update(dt, mode, restart = false) {
      const next = actions.get(mode);
      if (restart && next === current) {
        next.reset().setEffectiveWeight(1).play();
      } else if (next !== current) {
        current.fadeOut(.16);
        next.reset().setEffectiveWeight(1).fadeIn(.16).play();
        current = next;
      }
      mixer.update(dt);
    },
  };
}

export async function loadZombieModels(count) {
  const loader = new GLTFLoader();
  const base = import.meta.env.BASE_URL + 'assets/';
  const assets = await Promise.all(Object.entries(files).map(async ([mode, file]) =>
    [mode, await loader.loadAsync(base + file)]));
  const clips = assets.map(([mode, asset]) => [mode, inPlace(asset.animations[0])]);
  const first = assets.find(([mode]) => mode === 'walk')[1].scene;
  const others = await Promise.all(['second', 'third', 'fourth'].map(async name =>
    (await loader.loadAsync(base + 'zombie-' + name + '.glb')).scene));
  const templates = [first, ...others];
  return Array.from({ length: count }, (_, index) =>
    createRig(clone(templates[index % templates.length]), clips));
}
