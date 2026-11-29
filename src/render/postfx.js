// Post-processing chain (owned by ATMOS, driven by ctx.env.render):
//   High: scene -> half-res GTAO -> [bokeh DOF, free-cam cinematic shots only]
//         -> subtle bloom -> tone mapping + sRGB (OutputPass) -> colour grade,
//         filmic contrast, vignette, grain, dither -> SMAA
//   Low:  scene -> OutputPass -> grade -> FXAA, pixel ratio 1.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

// GTAO at half resolution, skipping points/lines, transparent meshes and
// anything tagged userData.noAO (sky, rain, overlays).
class HalfGTAOPass extends GTAOPass {
  setSize(w, h) { super.setSize(Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2))); }
  overrideVisibility() {
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      cache.set(o, o.visible);
      if (o.isPoints || o.isLine || o.userData.noAO || (o.isMesh && o.material && o.material.transparent)) o.visible = false;
    });
  }
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 0.18 },
    uSaturation: { value: 1.04 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uLift: { value: new THREE.Color(0, 0, 0) },
    uVignette: { value: 0.28 },
    uGrain: { value: 0.012 },
    uTime: { value: 0 },
    uFlash: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uContrast, uSaturation, uVignette, uGrain, uTime, uFlash;
    uniform vec3 uTint, uLift;
    varying vec2 vUv;
    float h(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSaturation);
      vec3 s = c * c * (3.0 - 2.0 * c);          // gentle filmic S-curve
      c = mix(c, s, uContrast);
      c = c * uTint + uLift * (1.0 - c);
      c += uFlash * vec3(0.05, 0.055, 0.07);
      vec2 q = vUv - 0.5;
      float v = smoothstep(0.25, 0.95, length(q * vec2(1.15, 1.0)) * 1.25);
      c *= 1.0 - uVignette * v;
      float n = h(vUv * 1931.0 + fract(uTime) * 97.0) - 0.5;
      c += n * uGrain * (1.0 - l * 0.6);
      c += (h(vUv * 811.0 + 13.0) - 0.5) / 255.0;  // dither against banding
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), tex.a);
    }`,
};

export class PostFX {
  constructor(renderer, scene, camera, quality = 'high') {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.quality = quality;
    const w = window.innerWidth, h = window.innerHeight;
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.gtao = new HalfGTAOPass(scene, camera, w, h);
    this.gtao.output = GTAOPass.OUTPUT.Default;
    this.gtao.blendIntensity = 0.85;
    this.gtao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.6, thickness: 1.2, scale: 1.15, samples: 12 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 });
    this.composer.addPass(this.gtao);

    this.bokeh = new BokehPass(scene, camera, { focus: 20, aperture: 0.00012, maxblur: 0.008 });
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);

    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.22, 0.45, 1.05);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);

    this.smaa = new SMAAPass(w, h);
    this.composer.addPass(this.smaa);
    this.fxaa = new ShaderPass(FXAAShader);
    this.composer.addPass(this.fxaa);
    this.setQuality(quality);
  }

  setQuality(q) {
    this.quality = q;
    const high = q === 'high';
    this.gtao.enabled = high;
    this.bloom.enabled = high;
    this.smaa.enabled = high;
    this.fxaa.enabled = !high;
    if (!high) this.bokeh.enabled = false;
    this.grade.uniforms.uGrain.value = high ? 0.012 : 0;
    this.renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio, 1.5) : 1);
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    const pr = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
  }

  // grade: { contrast, saturation, tint: Color, lift: Color, vignette, flash }
  setGrade(g) {
    const u = this.grade.uniforms;
    if (g.contrast !== undefined) u.uContrast.value = g.contrast;
    if (g.saturation !== undefined) u.uSaturation.value = g.saturation;
    if (g.tint) u.uTint.value.copy(g.tint);
    if (g.lift) u.uLift.value.copy(g.lift);
    if (g.vignette !== undefined) u.uVignette.value = g.vignette;
    if (g.flash !== undefined) u.uFlash.value = g.flash;
  }

  // Depth of field for cinematic free-camera shots (High only).
  setDOF(enabled, focusDistance = 20) {
    const on = enabled && this.quality === 'high';
    this.bokeh.enabled = on;
    if (on) {
      const u = this.bokeh.uniforms;
      u.focus.value += (focusDistance - u.focus.value) * 0.1;
      u.aperture.value = 0.00009 + 0.0009 / Math.max(4, focusDistance);
    }
  }

  setBloom(strength) { this.bloom.strength = strength; }

  render(dt) {
    this.grade.uniforms.uTime.value += dt;
    this.composer.render(dt);
  }
}
