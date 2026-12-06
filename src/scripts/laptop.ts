// The opening scene: TAIMA's desk in the dark garage studio, blue LEDs on the acoustic foam, a closed
// laptop. `seek(p)` places the opening anywhere from 0 (lid shut) to 1 (the camera square in front of
// the screen, the screen covering the view). The screen shows a painting of the real HTML desktop, made
// at the viewport's size, so at p = 1 the frame matches the page underneath and the cut is invisible.
// Everything is modelled in code: no downloaded models, no stock textures.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { paintDesktop } from './paint';

// ---------------------------------------------------------------- dimensions (metres)
const W = 0.32, D = 0.22, BASE_H = 0.016, LID_T = 0.0065;
const SCREEN_W = 0.298, SCREEN_H = SCREEN_W / 1.6;
const BEZEL_BOTTOM = 0.022;
const OPEN_ANGLE = -THREE.MathUtils.degToRad(106);
const PEEK_ANGLE = -THREE.MathUtils.degToRad(9); // the lid lifts a little when the pointer is on the laptop
const LED = new THREE.Color('#2410e6');

export interface Scene {
  /** Places the opening at p: 0 the lid shut, 1 the screen covering the view. */
  seek(p: number): void;
  dispose(): void;
}

// eases on 0..1
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const inOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const inOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
const outQuad = (t: number) => 1 - (1 - t) * (1 - t);
/** Where p sits inside the segment [a, b] of the opening, 0..1. */
const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));

export async function createScene(canvas: HTMLCanvasElement, desktop: HTMLElement): Promise<Scene> {
  // ?poster mode renders sharper and holds still, for the poster stills (see CLAUDE.md)
  const posterMode = !!document.querySelector('.is-poster');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: posterMode });
  const dpr = posterMode ? 2 : Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Tone mapping (Neutral, which keeps the LED blue blue) happens in the grade pass below, so it can
  // fade out at the end of the opening and leave the screen's pixels exactly as the page draws them.
  renderer.toneMapping = THREE.NoToneMapping;
  RectAreaLightUniformsLib.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#030308');
  scene.fog = new THREE.Fog('#030308', 1.4, 3.2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.22;

  const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 10);

  // ---------------------------------------------------------------- textures made in code
  const foam = foamNormalMap();
  foam.wrapS = foam.wrapT = THREE.RepeatWrapping;
  foam.repeat.set(22, 12);
  const grainRough = noiseTexture(256, 0.6, 0.08);
  grainRough.wrapS = grainRough.wrapT = THREE.RepeatWrapping;
  grainRough.repeat.set(6, 3);

  // ---------------------------------------------------------------- room
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 1.8),
    new THREE.MeshStandardMaterial({ color: '#15151d', roughness: 0.96, normalMap: foam, normalScale: new THREE.Vector2(0.9, 0.9) }),
  );
  wall.position.set(0, 0.6, -0.52);
  wall.receiveShadow = true;
  scene.add(wall);

  const desk = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.035, 1.1),
    new THREE.MeshPhysicalMaterial({ color: '#0c0d12', roughness: 0.62, roughnessMap: grainRough, clearcoat: 0.25, clearcoatRoughness: 0.5 }),
  );
  desk.position.set(0, -0.0175, 0.02);
  desk.receiveShadow = true;
  scene.add(desk);

  // desk mat under the laptop, like the real one
  const mat = new THREE.Mesh(
    new RoundedBoxGeometry(0.9, 0.003, 0.42, 2, 0.0015),
    new THREE.MeshStandardMaterial({ color: '#0d1220', roughness: 0.97 }),
  );
  mat.position.set(0.04, 0.0015, 0.05);
  mat.receiveShadow = true;
  scene.add(mat);

  // LED strips: one along the back of the desk, one vertical on the left (as in the studio photo)
  const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#4a3bff').multiplyScalar(3.2), toneMapped: false });
  const stripBack = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.008, 0.008), ledMat);
  stripBack.position.set(0, 0.006, -0.5);
  scene.add(stripBack);
  const stripSide = new THREE.Mesh(new THREE.BoxGeometry(0.01, 1.4, 0.01), ledMat);
  stripSide.position.set(-0.98, 0.7, -0.5);
  scene.add(stripSide);

  const washBack = new THREE.RectAreaLight(LED, 26, 2.4, 0.05);
  washBack.position.set(0, 0.012, -0.49);
  washBack.lookAt(0, 0.8, -0.56);
  scene.add(washBack);
  const washSide = new THREE.RectAreaLight(LED, 18, 0.05, 1.4);
  washSide.position.set(-0.97, 0.7, -0.49);
  washSide.lookAt(-0.2, 0.7, -0.53);
  scene.add(washSide);
  const rim = new THREE.PointLight('#3b2bff', 0.9, 1.6, 2);
  rim.position.set(0.15, 0.35, -0.38);
  scene.add(rim);

  // a dim cool key light from the ceiling, so the laptop reads before the screen wakes up
  const key = new THREE.SpotLight('#c9d2ff', 2.2, 3, 0.55, 0.85, 2);
  key.position.set(0.55, 1.05, 0.75);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.01;
  key.shadow.radius = 6;
  scene.add(key, key.target);

  // studio monitors, left and right of the desk
  const speakerMat = new THREE.MeshStandardMaterial({ color: '#0f0f13', roughness: 0.75 });
  const coneMat = new THREE.MeshStandardMaterial({ color: '#08080a', roughness: 0.45, metalness: 0.2 });
  const ringMat = new THREE.MeshStandardMaterial({ color: '#2a2a31', roughness: 0.3, metalness: 0.8 });
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.29, 0.22, 3, 0.012), speakerMat);
    box.castShadow = box.receiveShadow = true;
    g.add(box);
    const woofer = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.012, 48), coneMat);
    woofer.rotation.x = Math.PI / 2;
    woofer.position.set(0, -0.045, 0.108);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.005, 12, 64), ringMat);
    ring.position.set(0, -0.045, 0.112);
    const tweeter = new THREE.Mesh(new THREE.SphereGeometry(0.018, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), ringMat);
    tweeter.rotation.x = Math.PI / 2;
    tweeter.position.set(0, 0.085, 0.11);
    g.add(woofer, ring, tweeter);
    g.position.set(side * 0.62, 0.145, -0.22);
    g.rotation.y = -side * 0.32;
    scene.add(g);
  }

  // ---------------------------------------------------------------- the laptop
  const laptop = new THREE.Group();
  scene.add(laptop);
  const shell = new THREE.MeshPhysicalMaterial({
    color: '#1d1e22', metalness: 0.7, roughness: 0.4, clearcoat: 0.2, clearcoatRoughness: 0.35,
    anisotropy: 0.5, anisotropyRotation: Math.PI / 2,
  });

  const base = new THREE.Mesh(new RoundedBoxGeometry(W, BASE_H, D, 5, 0.0045), shell);
  base.position.y = BASE_H / 2;
  base.castShadow = base.receiveShadow = true;
  laptop.add(base);

  // keyboard: dark keys over a light bleed plane, so the backlight glows between them
  const keyGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fb4ff'), toneMapped: false, transparent: true, opacity: 0 });
  const kbZ0 = -D / 2 + 0.026;
  const pitch = 0.0186, keySize = 0.0158, cols = 14;
  const kbW = cols * pitch;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(kbW + 0.002, 6 * pitch + 0.002), keyGlowMat);
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(0, BASE_H + 0.0002, kbZ0 + 3 * pitch);
  laptop.add(glow);
  const keyWell = new THREE.Mesh(new THREE.PlaneGeometry(kbW + 0.006, 6 * pitch + 0.006), new THREE.MeshStandardMaterial({ color: '#050507', roughness: 0.9 }));
  keyWell.rotation.x = -Math.PI / 2;
  keyWell.position.set(0, BASE_H + 0.0001, kbZ0 + 3 * pitch);
  laptop.add(keyWell);

  const keyMat = new THREE.MeshStandardMaterial({ color: '#0b0b0e', roughness: 0.55, emissive: new THREE.Color('#9fb4ff'), emissiveIntensity: 0 });
  const keyGeo = new RoundedBoxGeometry(keySize, 0.0014, keySize, 2, 0.0012);
  const layout: [number, number, number][] = []; // x, z, width in keys
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < cols; c++) layout.push([(c - (cols - 1) / 2) * pitch, kbZ0 + (r + 0.5) * pitch, 1]);
  }
  // bottom row: modifiers + a long space bar
  const last = kbZ0 + 5.5 * pitch;
  [-6.5, -5.5, -4.5, -3.5].forEach((c) => layout.push([c * pitch, last, 1]));
  layout.push([0, last, 6.6]);
  [3.5, 4.5, 5.5, 6.5].forEach((c) => layout.push([c * pitch, last, 1]));
  const keys = new THREE.InstancedMesh(keyGeo, keyMat, layout.length);
  const m4 = new THREE.Matrix4();
  layout.forEach(([x, z, w], i) => {
    const sx = w === 1 ? 1 : (w * pitch - (pitch - keySize)) / keySize;
    m4.compose(new THREE.Vector3(x, BASE_H + 0.0008, z), new THREE.Quaternion(), new THREE.Vector3(sx, 1, 1));
    keys.setMatrixAt(i, m4);
  });
  keys.castShadow = true;
  laptop.add(keys);

  const pad = new THREE.Mesh(
    new RoundedBoxGeometry(0.115, 0.0006, 0.068, 2, 0.0003),
    new THREE.MeshPhysicalMaterial({ color: '#17181c', roughness: 0.22, metalness: 0.3, clearcoat: 0.6 }),
  );
  pad.position.set(0, BASE_H + 0.0001, D / 2 - 0.047);
  laptop.add(pad);

  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, W * 0.86, 24), new THREE.MeshStandardMaterial({ color: '#0e0e11', roughness: 0.5, metalness: 0.6 }));
  hinge.rotation.z = Math.PI / 2;
  hinge.position.set(0, BASE_H - 0.001, -D / 2 + 0.003);
  laptop.add(hinge);

  // lid: pivots on the hinge. Local +z runs from the hinge to the lid's far edge.
  const lid = new THREE.Group();
  lid.position.set(0, BASE_H + 0.0006, -D / 2);
  laptop.add(lid);
  const lidShell = new THREE.Mesh(new RoundedBoxGeometry(W, LID_T, D, 5, 0.003), shell);
  lidShell.position.set(0, LID_T / 2, D / 2);
  lidShell.castShadow = lidShell.receiveShadow = true;
  lid.add(lidShell);
  const bezel = new THREE.Mesh(
    new THREE.PlaneGeometry(W - 0.006, D - 0.006),
    new THREE.MeshPhysicalMaterial({ color: '#040405', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
  );
  bezel.rotation.x = Math.PI / 2;
  bezel.position.set(0, -0.0002, D / 2);
  lid.add(bezel);

  const screenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0), fog: false });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H), screenMat);
  screen.rotation.x = Math.PI / 2;
  screen.position.set(0, -0.0004, BEZEL_BOTTOM + SCREEN_H / 2);
  lid.add(screen);
  // the screen lights the keyboard and the desk once it wakes up
  const screenLight = new THREE.RectAreaLight('#c8d0ff', 0, SCREEN_W, SCREEN_H);
  screenLight.position.copy(screen.position).add(new THREE.Vector3(0, -0.002, 0));
  screenLight.rotation.x = Math.PI / 2;
  lid.add(screenLight);

  // soft contact shadow: the spot shadow alone looks like the laptop floats
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.35, D * 1.5),
    new THREE.MeshBasicMaterial({ map: radialTexture(), transparent: true, depthWrite: false, color: '#000000', opacity: 0.85 }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.0032;
  laptop.add(contact);

  laptop.rotation.y = -0.06;

  // dust in the LED light
  const dustN = 260;
  const dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 1.8;
    dustPos[i * 3 + 1] = Math.random() * 0.9;
    dustPos[i * 3 + 2] = -0.48 + Math.random() * 0.9;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: '#6f63ff', size: 0.0022, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  // ---------------------------------------------------------------- post: bloom on the LEDs, then the grade
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.55, 2.2);
  composer.addPass(bloom);
  // the grade, in linear light: Neutral tone mapping, vignette and grain, all scaled by `amount`, which
  // the opening takes to 0 as the screen covers the view
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 }, amount: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform float amount; varying vec2 vUv;
      float rand(vec2 co){ return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
      vec3 neutral(vec3 color){
        const float start = 0.8 - 0.04; const float desat = 0.15;
        float x = min(color.r, min(color.g, color.b));
        float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
        color -= offset;
        float peak = max(color.r, max(color.g, color.b));
        if (peak < start) return color;
        float d = 1.0 - start;
        float newPeak = 1.0 - d * d / (peak + d - start);
        color *= newPeak / peak;
        float g = 1.0 - 1.0 / (desat * (peak - newPeak) + 1.0);
        return mix(color, vec3(newPeak), g);
      }
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        c.rgb = mix(c.rgb, neutral(c.rgb), amount);
        float v = smoothstep(0.95, 0.35, length(vUv - 0.5));
        c.rgb *= mix(1.0, mix(0.55, 1.0, v), amount);
        c.rgb += (rand(vUv * 1000.0 + time) - 0.5) * 0.02 * amount;
        gl_FragColor = c;
      }`,
  });
  composer.addPass(grade);
  composer.addPass(new OutputPass());

  // ---------------------------------------------------------------- camera
  const IDLE_POS = new THREE.Vector3(0.24, 0.2, 0.44);
  const idleLook = new THREE.Vector3(-0.01, 0.0, 0.07);
  const idlePos = IDLE_POS.clone();
  const look = idleLook.clone();
  camera.position.copy(idlePos);

  // The end of the opening: square in front of the open screen, the screen covering the whole view.
  // `vis` is the part of the screen, in metres, that the view shows at the end.
  const vis = { w: SCREEN_W, h: SCREEN_H };
  const end = { pos: new THREE.Vector3(), look: new THREE.Vector3(), normal: new THREE.Vector3() };
  function finalPose() {
    vis.w = Math.min(SCREEN_W, SCREEN_H * camera.aspect);
    vis.h = vis.w / camera.aspect;
    const angle = lid.rotation.x;
    lid.rotation.x = OPEN_ANGLE;
    laptop.updateMatrixWorld(true);
    screen.getWorldPosition(end.look);
    end.normal.set(0, -1, 0).transformDirection(lid.matrixWorld);
    lid.rotation.x = angle;
    laptop.updateMatrixWorld(true);
    const dist = vis.h / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    end.pos.copy(end.look).addScaledVector(end.normal, dist);
  }

  let alive = true, raf = 0;

  // the screen's picture: the HTML desktop, painted at the size the view will show it
  let screenTex: THREE.CanvasTexture | null = null;
  async function paintScreen() {
    const painted = await paintDesktop(desktop, SCREEN_W / vis.w, SCREEN_H / vis.h);
    if (!alive) return;
    const tex = new THREE.CanvasTexture(painted);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    screenTex?.dispose();
    screenTex = tex;
    screenMat.map = tex;
    screenMat.needsUpdate = true;
    requestFrame();
  }

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h;
    // portrait screens: a wider lens and a step back, so the whole laptop fits the width
    const portrait = Math.max(0, 1 - camera.aspect);
    camera.fov = 34 + portrait * 22;
    camera.updateProjectionMatrix();
    idlePos.copy(IDLE_POS).sub(idleLook).multiplyScalar(1 + portrait * 2.8).add(idleLook);
    idlePos.x = idleLook.x + (IDLE_POS.x - idleLook.x) * (1 - portrait * 0.9); // face it on phones
    finalPose();
  }
  resize();
  let paintTimer = 0;
  // the screen is dark and face down while the lid is shut: paint it only once the opening starts
  let painted = false;
  const onResize = () => {
    resize();
    requestFrame();
    clearTimeout(paintTimer);
    if (painted) paintTimer = window.setTimeout(() => { paintScreen().catch(() => {}); }, 150);
  };
  addEventListener('resize', onResize);

  // ---------------------------------------------------------------- the opening, as a function of p
  //   0.00-0.42  the lid lifts            0.12-0.32  the keyboard backlight
  //   0.16-0.40  the screen wakes         0.20-1.00  the camera flies in, meeting the screen head-on
  //   0.80-1.00  bloom, grade and dust fade out, so the last frame is the page itself
  let p = 0;
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };
  const peek = { k: 0, t: 0 };
  const start = new THREE.Vector3(), bend = new THREE.Vector3(), q0 = new THREE.Vector3(), q1 = new THREE.Vector3();
  function apply() {
    const lidK = inOutCubic(seg(p, 0, 0.42));
    const kb = outQuad(seg(p, 0.12, 0.32));
    const wake = inOutSine(seg(p, 0.16, 0.4));
    const camK = inOutCubic(seg(p, 0.2, 1));
    const lookK = inOutCubic(seg(p, 0.2, 0.7));
    const fx = 1 - inOutSine(seg(p, 0.8, 1));
    const pk = peek.k * (1 - lidK);

    lid.rotation.x = PEEK_ANGLE * pk + (OPEN_ANGLE - PEEK_ANGLE * pk) * lidK;
    const backlight = Math.max(kb, pk * 0.6);
    keyMat.emissiveIntensity = backlight * 0.05;
    keyGlowMat.opacity = backlight * 0.55;
    screenMat.color.setScalar(wake);
    screenLight.intensity = wake * 4 + pk * 1.2;
    bloom.strength = 0.55 * fx;
    grade.uniforms.amount.value = fx;
    dustMat.opacity = 0.35 * fx;

    // a quadratic curve from the (leaning) start to the end, bent so the last stretch runs along the
    // screen's normal: the camera arrives square, without a turn at the end
    const s = 1 - camK;
    start.set(idlePos.x + lean.x * 0.05 * s, idlePos.y - lean.y * 0.025 * s, idlePos.z);
    bend.copy(end.pos).addScaledVector(end.normal, 0.22);
    q0.copy(start).lerp(bend, camK);
    q1.copy(bend).lerp(end.pos, camK);
    camera.position.copy(q0).lerp(q1, camK);
    look.lerpVectors(idleLook, end.look, lookK);
    camera.lookAt(look);
  }

  // ---------------------------------------------------------------- rendering
  // Frames are drawn on demand only: when p moves, while the pointer leans, while the lid peeks.
  const t0 = performance.now();
  let lastT = t0;

  function frame() {
    raf = 0;
    if (!alive) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    const k = 1 - Math.exp(-dt * 7);
    lean.x += (lean.tx - lean.x) * k;
    lean.y += (lean.ty - lean.y) * k;
    peek.k += (peek.t - peek.k) * (1 - Math.exp(-dt * 6));
    const settling = Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) + Math.abs(peek.t - peek.k) > 0.001;
    if (p > 0 && p < 1) {
      const pos = dust.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < dustN; i++) {
        let y = pos.getY(i) + dt * 0.006;
        if (y > 0.9) y = 0;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }
    apply();
    grade.uniforms.time.value = (now - t0) / 1000;
    composer.render();
    if (settling) raf = requestAnimationFrame(frame);
  }
  function requestFrame() {
    if (raf || !alive) return;
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
  }

  // pointer: a small lean while the laptop is shut, and the lid peeks when the pointer is on it
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hitTargets = [base, lidShell, keys];
  const onPointer = (e: PointerEvent) => {
    if (posterMode || p > 0.02) return;
    lean.tx = (e.clientX / innerWidth) * 2 - 1;
    lean.ty = (e.clientY / innerHeight) * 2 - 1;
    if (e.pointerType === 'mouse') {
      ndc.set(lean.tx, -lean.ty);
      ray.setFromCamera(ndc, camera);
      const on = ray.intersectObjects(hitTargets, false).length > 0;
      peek.t = on ? 1 : 0;
      canvas.classList.toggle('is-over', on);
    }
    requestFrame();
  };
  addEventListener('pointermove', onPointer, { passive: true });

  // compile the shaders off the main thread where the browser can, before the first frame
  await renderer.compileAsync(scene, camera).catch(() => {});
  requestFrame();

  return {
    seek(next: number) {
      p = clamp01(next);
      if (!painted && p > 0) { painted = true; paintScreen().catch(() => {}); }
      if (p > 0.02 && peek.t) { peek.t = 0; canvas.classList.remove('is-over'); }
      requestFrame();
    },
    dispose() {
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(paintTimer);
      removeEventListener('resize', onResize);
      removeEventListener('pointermove', onPointer);
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        mats.forEach((m) => {
          Object.values(m).forEach((v) => { if (v instanceof THREE.Texture) v.dispose(); });
          m.dispose();
        });
      });
      screenTex?.dispose();
      pmrem.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

// ---------------------------------------------------------------- helpers

/** Pyramid acoustic foam as a normal map: a height field of 4-sided pyramids, differentiated. */
function foamNormalMap() {
  const n = 256, cells = 4, data = new Uint8Array(n * n * 4);
  const height = (x: number, y: number) => {
    const u = ((x / n) * cells) % 1, v = ((y / n) * cells) % 1;
    return 1 - Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (height(x + 1, y) - height(x - 1 + n, y)) * 6;
      const dy = (height(x, y + 1) - height(x, y - 1 + n)) * 6;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * n + x) * 4;
      data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.needsUpdate = true;
  return t;
}

function noiseTexture(n: number, base: number, spread: number) {
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const v = Math.min(1, Math.max(0, base + (Math.random() - 0.5) * spread)) * 255;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n);
  t.needsUpdate = true;
  return t;
}

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // white with a soft alpha edge: the material's black colour times this map gives a black falloff
  return new THREE.CanvasTexture(c);
}
