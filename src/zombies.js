import * as THREE from 'three';

export const zombieCount = 9;

// Interpolate skin weights at the actual impact point, including along the jawline.
function isHeadHit(hit) {
  const mesh = hit.object;
  if (!mesh.isSkinnedMesh || !hit.face) return false;
  const { skinWeight, skinIndex } = mesh.geometry.attributes;
  const { a, b, c } = hit.face;
  const bary = hit.barycoord ?? THREE.Triangle.getBarycoord(
    mesh.worldToLocal(hit.point.clone()),
    mesh.getVertexPosition(a, new THREE.Vector3()),
    mesh.getVertexPosition(b, new THREE.Vector3()),
    mesh.getVertexPosition(c, new THREE.Vector3()),
    new THREE.Vector3(),
  );
  if (!bary) return false;

  function headWeight(vertex) {
    let sum = 0;
    for (let slot = 0; slot < skinIndex.itemSize; slot++) {
      const bone = mesh.skeleton.bones[skinIndex.getComponent(vertex, slot)];
      if (bone?.name === 'headx') sum += skinWeight.getComponent(vertex, slot);
    }
    return sum;
  }
  return bary.x * headWeight(a) + bary.y * headWeight(b) + bary.z * headWeight(c) >= .5;
}

const behavior = [
  { walk: 'walk', idle: 'idle', speed: .59 },
  { walk: 'angry-walk', idle: 'idle-alt', speed: .91 },
  { walk: 'walk-alt', idle: 'idle', speed: .72 },
  { walk: 'crawling', idle: 'crawling', speed: .37 },
  { walk: 'walk-alt', idle: 'idle-alt', speed: .67 },
  { walk: 'walk', idle: 'idle', speed: .52 },
  { walk: 'angry-walk', idle: 'idle-alt', speed: .83 },
  { walk: 'walk', idle: 'idle', speed: .62 },
  { walk: 'walk-alt', idle: 'idle-alt', speed: .7 },
];

export function createZombies(scene) {
  const actors = [];
  let elapsed = 0;

  function spawn(actor, index, depth, anchor) {
    actor.depth = anchor?.depth ?? depth + (Math.random() - .5) * 4;
    actor.x = anchor?.x ?? (Math.random() - .5) * 6;
    actor.goalX = anchor
      ? actor.x - Math.sign(actor.x) * (Math.random() * 2.3 + .8)
      : (Math.random() - .5) * 6.4;
    actor.turnAt = elapsed + 3 + Math.random() * 5;
    actor.pauseUntil = elapsed + Math.random() * 1.4;
    actor.heading = 0;
    actor.arrival = anchor?.kind;
    actor.hits = 0;
    actor.reaction = null;
    actor.reactionUntil = 0;
    actor.respawnAt = Infinity;
    actor.nextStep = elapsed + index * .09;
    actor.lastMode = null;
    actor.animationDt = 0;
    actor.restart = true;
  }

  function reset(findAnchor) {
    elapsed = 0;
    for (const [index, actor] of actors.entries()) {
      const depth = 10 + index * 5.2;
      spawn(actor, index, depth, findAnchor(depth, index));
    }
  }

  function walk(actor, dt, canWalk) {
    if (elapsed >= actor.turnAt) {
      actor.goalX = (Math.random() - .5) * 6.6;
      actor.turnAt = elapsed + 3 + Math.random() * 7;
      if (Math.random() < .4) actor.pauseUntil = elapsed + .45 + Math.random() * 1.5;
    }
    if (elapsed < actor.pauseUntil || !dt) return false;

    const stride = dt * actor.type.speed;
    const lateral = THREE.MathUtils.clamp(actor.goalX - actor.x, -1, 1);
    const oldX = actor.x;
    const oldDepth = actor.depth;
    const free = (x, depth) => canWalk(x, depth) && !actors.some(other => {
      if (other === actor || other.hits >= 3) return false;
      const distance = Math.hypot(other.x - x, other.depth - depth);
      return distance < .8 && distance <= Math.hypot(other.x - actor.x, other.depth - actor.depth);
    });

    const nextX = oldX + lateral * stride * 1.35;
    const nextDepth = oldDepth - stride;
    if (free(nextX, oldDepth)) actor.x = nextX;
    if (free(actor.x, nextDepth)) actor.depth = nextDepth;
    if (actor.x === oldX && actor.depth === oldDepth) return false;

    const heading = Math.atan2(actor.x - oldX, oldDepth - actor.depth);
    actor.heading = THREE.MathUtils.damp(actor.heading, heading, 3, dt);
    return true;
  }

  return {
    targets: [],
    reset,
    useModels(rigs) {
      rigs.forEach((rig, index) => {
        const root = new THREE.Group();
        root.visible = false;
        root.add(rig.model);
        root.userData.zombieIndex = index;
        scene.add(root);
        actors.push({ root, rig, type: behavior[index] });
        this.targets.push(root);
      });
    },
    hit(hit) {
      for (let node = hit.object; node; node = node.parent) {
        const actor = actors[node.userData.zombieIndex];
        if (!actor) continue;
        if (actor.hits >= 3) return null;

        actor.hits = isHeadHit(hit) ? 3 : actor.hits + 1;
        const killed = actor.hits === 3;
        actor.reaction = killed ? 'knees-death' : 'face-hit';
        actor.reactionUntil = elapsed + actor.rig.duration(actor.reaction);
        if (killed) actor.respawnAt = actor.reactionUntil + 7;
        actor.restart = true;
        return { killed };
      }
      return null;
    },
    blocks(x, depth) {
      return actors.some(actor => actor.hits < 3 && Math.hypot(actor.x - x, actor.depth - depth) < .63);
    },
    update(dt, playerDepth, originDepth, findAnchor, canWalk, onStep) {
      elapsed += dt;
      for (const [index, actor] of actors.entries()) {
        if (actor.depth < playerDepth - 14 || actor.depth > playerDepth + 74 || elapsed >= actor.respawnAt) {
          const depth = playerDepth + 33 + index * 3.5;
          spawn(actor, index, depth, findAnchor(depth, index));
        }
        if (actor.hits < 3 && elapsed >= actor.reactionUntil) actor.reaction = null;
        const walking = !actor.reaction && walk(actor, dt, canWalk);
        const mode = actor.reaction ?? (walking ? actor.type.walk : actor.type.idle);
        actor.root.position.set(actor.x, Math.abs(actor.x) >= 6.55 ? .16 : 0, originDepth - actor.depth);
        actor.root.rotation.y = actor.heading;

        const range = Math.abs(actor.depth - playerDepth);
        actor.root.visible = range < 52;
        if (!actor.root.visible) continue;
        if (walking && elapsed >= actor.nextStep) {
          actor.nextStep = elapsed + 1.45 + index % 3 * .23;
          if (range < 15) {
            onStep(actor.root.position, actor.arrival === 'kiosk' ? 'knock' : index % 2 ? 'scrape' : 'step');
            actor.arrival = null;
          }
        }

        if (actor.restart || actor.lastMode !== mode) {
          actor.rig.update(0, mode, actor.restart);
          actor.lastMode = mode;
          actor.restart = false;
          actor.animationDt = 0;
        }
        actor.animationDt += dt;
        if (range < 18 || actor.animationDt >= .08) {
          actor.rig.update(actor.animationDt, mode);
          actor.animationDt = 0;
        }
      }
    },
  };
}
