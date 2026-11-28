import * as THREE from 'three';

export function createWeapon(camera, onShot) {
  const weapon = new THREE.Group();
  camera.add(weapon);

  const steel = new THREE.MeshStandardMaterial({ color: 0x272a29, metalness: .48, roughness: .52 });
  const edge = new THREE.MeshStandardMaterial({ color: 0x505451, metalness: .47, roughness: .57 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x171918, roughness: .88 });
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 128;
  woodCanvas.height = 64;
  const ctx = woodCanvas.getContext('2d');
  ctx.fillStyle = '#71452e';
  ctx.fillRect(0, 0, 128, 64);
  for (let row = 0; row < 64; row++) {
    const shade = Math.round(100 + 19 * Math.sin(row * .9) + 12 * Math.cos(row * .32));
    ctx.strokeStyle = `rgb(${shade},${shade * .61},${shade * .39})`;
    ctx.beginPath();
    ctx.moveTo(0, row);
    ctx.bezierCurveTo(41, row - 4, 78, row + 5, 128, row);
    ctx.stroke();
  }
  const woodMap = new THREE.CanvasTexture(woodCanvas);
  woodMap.colorSpace = THREE.SRGBColorSpace;
  const wood = new THREE.MeshStandardMaterial({ map: woodMap, roughness: .66 });

  const cube = new THREE.BoxGeometry();
  const tube = new THREE.CylinderGeometry(1, 1, 1, 10);
  function part(geometry, material, x, y, z, sx, sy, sz, rx = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.x = rx;
    weapon.add(mesh);
    return mesh;
  }
  const block = (...args) => part(cube, ...args);
  const barrel = (material, y, z, radius, length) =>
    part(tube, material, 0, y, z, radius, length, radius, Math.PI / 2);

  block(steel, 0, 0, -.26, .105, .091, .31);
  block(edge, 0, .051, -.27, .094, .023, .294);
  block(steel, 0, .059, -.27, .072, .019, .282);
  block(dark, .053, .021, -.289, .005, .028, .118);
  block(edge, .066, .019, -.26, .028, .015, .031);
  block(edge, .054, -.014, -.182, .009, .012, .097, -.08);
  block(wood, 0, -.048, -.074, .081, .116, .138, -.12);
  block(dark, 0, -.052, -.012, .086, .124, .017, -.12);
  block(wood, 0, -.096, -.208, .053, .118, .054, -.32);
  block(steel, 0, -.064, -.262, .047, .009, .084);
  block(steel, 0, -.103, -.263, .045, .009, .084);
  block(steel, 0, -.083, -.303, .045, .046, .009);

  for (let i = 0; i < 7; i++) {
    const bend = i / 6;
    block(steel, 0, -.066 - i * .023, -.352 + .075 * bend ** 2,
      .06, .033, .09, -.64 * bend);
    for (const side of [-1, 1]) {
      block(edge, side * .031, -.068 - i * .023, -.352 + .075 * bend ** 2,
        .006, .008, .073, -.64 * bend);
    }
  }

  block(wood, 0, -.007, -.48, .101, .072, .148);
  block(wood, 0, .053, -.482, .078, .037, .133);
  for (const side of [-1, 1]) {
    for (const y of [-.022, -.003, .016]) block(dark, side * .051, y, -.486, .004, .005, .101);
  }
  block(edge, 0, .004, -.553, .094, .089, .024);
  barrel(steel, .021, -.622, .015, .19);
  barrel(steel, .054, -.58, .014, .081);
  barrel(edge, .021, -.727, .023, .056);
  barrel(dark, .021, -.757, .014, .003);

  block(steel, 0, .077, -.349, .051, .023, .042);
  for (const side of [-1, 1]) block(edge, side * .018, .092, -.354, .012, .013, .02);
  block(steel, 0, .068, -.687, .043, .077, .023);
  for (const side of [-1, 1]) block(steel, side * .019, .109, -.687, .009, .024, .024);
  block(edge, 0, .111, -.688, .007, .024, .008);

  const flash = new THREE.Group();
  const flashMaterial = new THREE.MeshBasicMaterial({
    color: 0xffcb78, transparent: true, opacity: .92,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const flare = new THREE.ConeGeometry(.057, .21, 5);
  for (let i = 0; i < 3; i++) {
    const shard = new THREE.Mesh(flare, flashMaterial);
    shard.rotation.set(-Math.PI / 2 + (i - 1) * .28, 0, i * 2.1);
    flash.add(shard);
  }
  flash.position.set(0, .021, -.82);
  weapon.add(flash);
  const flashLight = new THREE.PointLight(0xffa34f, 0, 3, 2);
  flash.add(flashLight);

  let audio;
  let noise;
  let recoil = 0;
  let flashUntil = 0;
  let firing = false;
  let nextShot = 0;

  function sound() {
    if (audio?.state !== 'running') return;
    const burst = audio.createBufferSource();
    burst.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, audio.currentTime);
    filter.frequency.exponentialRampToValueAtTime(210, audio.currentTime + .09);
    const volume = audio.createGain();
    volume.gain.value = .32;
    burst.connect(filter).connect(volume).connect(audio.destination);
    burst.start();
    burst.onended = () => {
      burst.disconnect();
      filter.disconnect();
      volume.disconnect();
    };
  }

  function shoot(now) {
    recoil = Math.min(1, recoil + .7);
    flashUntil = now + 55;
    flash.rotation.z = Math.random() * Math.PI * 2;
    sound();
    onShot();
  }

  return {
    start(now) {
      if (firing) return;
      firing = true;
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (Audio && !audio) {
        audio = new Audio();
        noise = audio.createBuffer(1, Math.floor(audio.sampleRate * .13), audio.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) {
          samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 4;
        }
      }
      if (audio?.state === 'suspended') audio.resume().catch(() => {});
      shoot(now);
      nextShot = now + 180;
    },
    stop() { firing = false; },
    update(now, dt, active, stride) {
      if (firing && now >= nextShot) {
        shoot(now);
        nextShot = now + 100;
      }
      weapon.visible = active;
      recoil *= Math.exp(-15 * dt);
      flash.visible = active && now < flashUntil;
      flashLight.intensity = flash.visible ? 3.5 : 0;
      weapon.position.set(.176 + Math.sin(stride * .5) * .009, -.154 + Math.sin(stride) * .007, -.123 + recoil * .056);
      weapon.rotation.set(.049 + recoil * .12, .16, -.045);
    },
  };
}
