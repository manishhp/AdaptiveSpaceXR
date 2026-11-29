// Live 3D previews for the renovation cards. One shared offscreen WebGL
// renderer (neutral RoomEnvironment studio lighting) renders each card's
// little scene and copies it into the card's 2D canvas. Previews spin slowly;
// drag to rotate, wheel to zoom. Finishes are shown on a sample board + sphere.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

let shared = null;
function studio() {
  if (shared) return shared;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.setPixelRatio(1);
  r.setClearColor(0x000000, 0);
  const pmrem = new THREE.PMREMGenerator(r);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  // soft contact shadow texture
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const shadowTex = new THREE.CanvasTexture(c);
  shared = { r, env, shadowTex, w: 0, h: 0 };
  return shared;
}

function scaleUV(geo, s) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * s, uv.getY(i) * s);
  uv.needsUpdate = true;
  return geo;
}

function finishSample(material, part) {
  const g = new THREE.Group();
  const board = new THREE.Mesh(scaleUV(new THREE.BoxGeometry(1.6, 1.6, 0.06), 1.6), material);
  if (part === 'floor') { board.rotation.x = -Math.PI / 2; board.position.y = 0.03; }
  else if (part === 'ceiling') { board.rotation.x = -Math.PI / 2; board.position.y = 1.1; board.scale.z = 1; }
  else { board.position.set(0, 0.8, -0.35); }
  g.add(board);
  const ball = new THREE.Mesh(scaleUV(new THREE.SphereGeometry(0.32, 48, 32), 1.2), material);
  ball.position.set(part === 'floor' ? 0.35 : 0.3, part === 'ceiling' ? 0.4 : 0.38, part === 'floor' ? 0.35 : 0.25);
  g.add(ball);
  g.userData.flat = true;
  return g;
}

function disposeTree(obj) {
  obj?.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
}

export function createPreviewView(ctx, canvas) {
  const S = studio();
  const scene = new THREE.Scene();
  scene.environment = S.env;
  const key = new THREE.DirectionalLight(0xfff1de, 1.4);
  key.position.set(-3, 5, 4);
  const rim = new THREE.DirectionalLight(0xcfe0ff, 0.7);
  rim.position.set(4, 3, -4);
  scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x2a2622, 0.35));
  const pivot = new THREE.Group();
  scene.add(pivot);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: S.shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  const camera = new THREE.PerspectiveCamera(30, 1.4, 0.05, 200);
  const g2d = canvas.getContext('2d');

  const view = {
    canvas, object: null, yaw: 0.5, auto: true, resumeAt: 0, zoom: 1, flat: false, time: 0,
    centre: new THREE.Vector3(), radius: 1, dragging: false, lastX: 0, pitch: 0.28, error: false,
  };

  function frame() {
    const dist = (view.radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.05 * view.zoom;
    const p = view.pitch;
    camera.position.set(view.centre.x, view.centre.y + Math.sin(p) * dist, view.centre.z + Math.cos(p) * dist);
    camera.lookAt(view.centre);
    camera.near = Math.max(0.02, dist / 100);
    camera.far = dist * 10;
    camera.updateProjectionMatrix();
  }

  view.set = (build) => {
    if (view.object) { pivot.remove(view.object); disposeTree(view.object); view.object = null; }
    view.error = false;
    let obj = null;
    try { obj = build(); } catch (err) { console.warn('[preview] build failed', err); view.error = true; }
    if (!obj) { obj = new THREE.Group(); view.error = true; }
    pivot.add(obj);
    view.object = obj;
    pivot.rotation.y = 0;
    pivot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj, true);
    if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    obj.position.x -= c.x;
    obj.position.z -= c.z;
    view.centre.set(0, c.y, 0);
    view.radius = Math.max(0.25, size.length() / 2);
    view.flat = !!obj.userData.flat || size.z < Math.max(size.x, size.y) * 0.18;
    view.pitch = obj.userData.flat ? 0.55 : size.y < 0.35 ? 0.75 : 0.22;
    shadow.position.set(0, box.min.y + 0.002, 0);
    const sr = Math.max(size.x, size.z) * 1.25 + 0.2;
    shadow.scale.set(sr, sr, 1);
    shadow.visible = !obj.userData.flat;
    view.yaw = view.flat ? 0 : 0.55;
    view.zoom = 1;
    frame();
  };

  view.render = (dt) => {
    const w = Math.max(1, Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 1.5)));
    const hgt = Math.max(1, Math.round(canvas.clientHeight * Math.min(window.devicePixelRatio || 1, 1.5)));
    if (canvas.width !== w || canvas.height !== hgt) { canvas.width = w; canvas.height = hgt; }
    if (S.w !== w || S.h !== hgt) { S.r.setSize(w, hgt, false); S.w = w; S.h = hgt; }
    view.time += dt;
    if (!view.dragging && view.auto) {
      if (view.flat) view.yaw = Math.sin(view.time * 0.45) * 0.6;
      else view.yaw += dt * 0.35;
    } else if (!view.dragging && performance.now() > view.resumeAt) view.auto = true;
    pivot.rotation.y = view.yaw;
    const anim = view.object?.userData?.animate;
    if (typeof anim === 'function') { try { anim(dt, view.time); } catch { view.object.userData.animate = null; } }
    camera.aspect = w / hgt;
    frame();
    S.r.render(scene, camera);
    g2d.clearRect(0, 0, w, hgt);
    g2d.drawImage(S.r.domElement, 0, 0, w, hgt, 0, 0, w, hgt);
  };

  // drag to rotate / tilt, wheel to zoom
  canvas.addEventListener('pointerdown', (e) => {
    view.dragging = true; view.auto = false; view.lastX = e.clientX; view.lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!view.dragging) return;
    view.yaw += (e.clientX - view.lastX) * 0.012;
    view.pitch = Math.max(-0.2, Math.min(1.25, view.pitch + (e.clientY - view.lastY) * 0.006));
    view.lastX = e.clientX; view.lastY = e.clientY;
  });
  const up = () => { if (view.dragging) { view.dragging = false; view.resumeAt = performance.now() + 2500; } };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    view.zoom = Math.max(0.55, Math.min(1.6, view.zoom * (e.deltaY > 0 ? 1.08 : 0.92)));
  }, { passive: false });

  view.dispose = () => { if (view.object) { pivot.remove(view.object); disposeTree(view.object); view.object = null; } };
  return view;
}

// Build function for an option (furniture or finish).
export function optionBuilder(ctx, slot, opt, variantId) {
  if (slot.kind === 'finish' || typeof opt.material === 'function') {
    return () => {
      const m = opt.material(ctx, slot.room, variantId);
      return finishSample(m || new THREE.MeshStandardMaterial({ color: opt.colorHex || '#888' }), slot.category);
    };
  }
  return () => opt.build(ctx, slot, variantId);
}
