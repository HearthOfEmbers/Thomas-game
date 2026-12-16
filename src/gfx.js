import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uHurt: { value: 0 }, uChroma: { value: 0 }, uFlash: { value: 0 }, uLow: { value: 0 }, uDread: { value: 0 }, uGrain: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime,uHurt,uChroma,uFlash,uLow,uDread,uGrain; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv=vUv; vec2 c=uv-0.5; float d=dot(c,c);
      float ca=(0.0010+uChroma*0.010)*(0.3+d*4.0);
      vec3 col; col.r=texture2D(tDiffuse,uv+c*ca).r; col.g=texture2D(tDiffuse,uv).g; col.b=texture2D(tDiffuse,uv-c*ca).b;
      float l=dot(col,vec3(0.299,0.587,0.114));
      col=mix(vec3(l),col,0.9-uLow*0.55);
      col*=mix(vec3(0.93,0.99,1.10),vec3(1.06,1.0,0.94),smoothstep(0.15,0.65,l));
      col=mix(col,col*vec3(1.25,0.8,0.85),uDread*0.5);
      float vig=1.0-smoothstep(0.25,0.95,length(c)*1.25);
      col*=mix(0.28,1.0,vig);
      float edge=smoothstep(0.15,0.75,length(c)*1.3);
      col=mix(col,vec3(l*0.8+0.05,0.0,0.0)+col*vec3(1.0,0.2,0.2)*0.6,clamp(uHurt,0.0,1.0)*edge);
      col+=vec3(0.28,0.0,0.02)*uHurt*0.18;
      col+=vec3(0.5,0.0,0.03)*uLow*edge*0.35;
      float g=hash(uv*vec2(1731.0,1093.0)+fract(uTime)*57.0);
      col+=(g-0.5)*0.055*uGrain;
      col=mix(col,vec3(1.0),clamp(uFlash,0.0,1.0));
      gl_FragColor=vec4(col,1.0);
    }`,
};

export const QUALITY = {
  low:  { dpr: 0.7,  bloom: false, shadow: 0,    particles: 0.5, far: 380 },
  med:  { dpr: 1.0,  bloom: true,  shadow: 0,    particles: 0.8, far: 520 },
  high: { dpr: 1.5,  bloom: true,  shadow: 1024, particles: 1.0, far: 640 },
};
export const QORDER = ['low', 'med', 'high'];

export function createGfx(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x07040a, 1);
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.5, 0.9);
  const output = new OutputPass();
  const final = new ShaderPass(FinalShader);
  composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(output); composer.addPass(final);
  const gfx = {
    renderer, composer, renderPass, bloom, final, quality: 'med', dprBase: Math.min(window.devicePixelRatio || 1, 2), w: 1, h: 1,
    u: final.uniforms,
    setQuality(q) {
      gfx.quality = q; const Q = QUALITY[q]; bloom.enabled = Q.bloom; gfx.resize();
    },
    resize() {
      const Q = QUALITY[gfx.quality]; const w = window.innerWidth, h = window.innerHeight;
      const dpr = Math.max(0.5, Math.min(gfx.dprBase, Q.dpr * Math.max(1, gfx.dprBase * 0.6)));
      gfx.w = w; gfx.h = h; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); composer.setPixelRatio(dpr); composer.setSize(w, h);
      bloom.resolution.set(Math.max(64, (w * dpr) >> 1), Math.max(64, (h * dpr) >> 1));
      bloom.setSize(Math.max(64, (w * dpr) >> 1), Math.max(64, (h * dpr) >> 1));
    },
    render(scene, camera, dt) {
      renderPass.scene = scene; renderPass.camera = camera;
      final.uniforms.uTime.value += dt; composer.render(dt);
    },
  };
  window.addEventListener('resize', () => gfx.resize());
  return gfx;
}

// shared soft glow texture for sprites and particles
let _glow = null;
export function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _glow = new THREE.CanvasTexture(c); _glow.colorSpace = THREE.SRGBColorSpace; return _glow;
}
