// Renderer + post stack: Render -> Bloom -> Output (tone map, sRGB) -> Grade (vignette, grain, hurt, flashes).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uHurt: { value: 0 }, uChroma: { value: 0 }, uFlash: { value: 0 },
    uFlashCol: { value: new THREE.Color(1, 1, 1) }, uLow: { value: 0 }, uDread: { value: 0 }, uGrain: { value: 1 },
    uRadial: { value: 0 }, uSat: { value: 1 }, uAspect: { value: 1 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime,uHurt,uChroma,uFlash,uLow,uDread,uGrain,uRadial,uSat,uAspect; uniform vec3 uFlashCol; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv=vUv; vec2 c=uv-0.5; float d=dot(c,c);
      float ca=(0.00028+uChroma*0.012)*(0.3+d*4.0);
      vec3 col; col.r=texture2D(tDiffuse,uv+c*ca).r; col.g=texture2D(tDiffuse,uv).g; col.b=texture2D(tDiffuse,uv-c*ca).b;
      if(uRadial>0.001){
        vec3 acc=col; float w=1.0;
        for(int i=1;i<6;i++){ float k=float(i)/6.0; acc+=texture2D(tDiffuse,uv-c*k*0.06*uRadial).rgb*(1.0-k*0.5); w+=1.0-k*0.5; }
        col=mix(col,acc/w,smoothstep(0.02,0.2,d));
      }
      float l=dot(col,vec3(0.299,0.587,0.114));
      col=mix(vec3(l),col,(0.92-uLow*0.5)*uSat);
      col*=mix(vec3(0.92,0.98,1.10),vec3(1.07,1.0,0.93),smoothstep(0.12,0.65,l));
      col=mix(col,col*vec3(1.25,0.8,0.85),uDread*0.45);
      float vig=1.0-smoothstep(0.28,0.98,length(c*vec2(1.0,1.0))*1.25);
      col*=mix(0.3,1.0,vig);
      float edge=smoothstep(0.15,0.75,length(c)*1.3);
      col=mix(col,vec3(l*0.8+0.05,0.0,0.0)+col*vec3(1.0,0.2,0.2)*0.6,clamp(uHurt,0.0,1.0)*edge);
      col+=vec3(0.28,0.0,0.02)*uHurt*0.18;
      col+=vec3(0.5,0.0,0.03)*uLow*edge*(0.28+0.12*sin(uTime*6.0));
      float g=hash(uv*vec2(1731.0,1093.0)+fract(uTime)*57.0);
      col+=(g-0.5)*0.023*uGrain;
      col=mix(col,uFlashCol,clamp(uFlash,0.0,1.0));
      gl_FragColor=vec4(col,1.0);
    }`,
};

export const QUALITY = {
  low:  { dpr: 0.75, bloom: false, shadow: 0,    particles: 0.55, trees: 0.5, grass: 0,   radial: false, lights: 3, far: 420 },
  med:  { dpr: 1.0,  bloom: true,  shadow: 0,    particles: 0.8,  trees: 0.8, grass: 0.6, radial: false, lights: 5, far: 560 },
  high: { dpr: 1.5,  bloom: true,  shadow: 1024, particles: 1.0,  trees: 1.0, grass: 1.0, radial: true,  lights: 6, far: 700 },
};
export const QORDER = ['low', 'med', 'high'];

export function createGfx(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x07040a, 1);
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.245, 0.14, 0.93);
  const output = new OutputPass();
  const grade = new ShaderPass(GradeShader);
  const fxaa = new FXAAPass();
  composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(output); composer.addPass(fxaa); composer.addPass(grade);
  const gfx = {
    renderer, composer, bloom, grade, quality: 'med', Q: QUALITY.med, dprBase: Math.min(window.devicePixelRatio || 1, 2), w: 1, h: 1,
    u: grade.uniforms,
    setQuality(q) { gfx.quality = q; gfx.Q = QUALITY[q]; bloom.enabled = gfx.Q.bloom; fxaa.enabled = q === 'high'; gfx.resize(); },
    resize() {
      const Q = gfx.Q; const w = window.innerWidth, h = window.innerHeight;
      const dpr = Math.max(0.5, Math.min(gfx.dprBase, Q.dpr * Math.max(1, gfx.dprBase * 0.6)));
      gfx.w = w; gfx.h = h; gfx.dpr = dpr;
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); composer.setPixelRatio(dpr); composer.setSize(w, h);
      const bw = Math.max(64, (w * dpr) >> 1), bh = Math.max(64, (h * dpr) >> 1);
      bloom.resolution.set(bw, bh); bloom.setSize(bw, bh);
      grade.uniforms.uAspect.value = w / h;
    },
    render(scene, camera, dt) {
      renderPass.scene = scene; renderPass.camera = camera;
      grade.uniforms.uTime.value += dt; composer.render(dt);
    },
  };
  return gfx;
}
