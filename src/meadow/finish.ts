// World lighting and screen finish adapted from hillside/paintHillside.ts.
// Code Frames (c) 2026, MIT. See LICENSE-Code-Frames.txt.
import {
  AdditiveBlending,
  BufferGeometry,
  DepthTexture,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three'
import { rng } from '../tree/math.ts'
import { period, type WindField } from '../wind.ts'
import { sunDirection } from './sky.ts'

export const defaults = {
  sky: true,
  sun: true,
  clouds: true,
  ridges: true,
  fence: true,
  poles: true,
  rim: true,
  core: true,
  haze: true,
  wrap: true,
  shadows: true,
  contact: true,
  band: true,
  rays: true,
  motes: true,
  bloom: true,
  focus: true,
  grade: true,
  grain: true,
}
export type Effects = typeof defaults

export function createMotes(seed: number) {
  const random = rng(2468, seed)
  const points: number[] = []
  for (let i = 0; i < 290; i++) points.push(random() * 20 - 10, 0.26 + random() * 5, random() * 19 - 10)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
  const material = new ShaderMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    uniforms: { clock: { value: 0 }, flow: { value: new Vector2() } },
    vertexShader: `
   uniform float clock;
   uniform vec2 flow;
   varying float visibility;
   void main(){
     float id=float(gl_VertexID);
     float phi=id*31.772+clock*6.283185;
     vec3 p=position;
     p.y+=.13*sin(phi*2.)+.058*sin(5.*phi+id);
     p.xz+=vec2(.074*sin(3.*phi),.091*cos(2.*phi))+flow*fract(clock+id*.756);
     vec4 eye=modelViewMatrix*vec4(p,1.);
     visibility=(.35+.23*sin(phi*4.))*smoothstep(0.,.24,sin(3.14159*fract(clock+id*.756)));
     gl_Position=projectionMatrix*eye;
     gl_PointSize=clamp(23./max(-eye.z,.02),1.,7.);
   }`,
    fragmentShader: `
   varying float visibility;
   void main(){
     float d=length(gl_PointCoord-.5);
     gl_FragColor=vec4(1.,.86,.49,visibility*(1.-smoothstep(.04,.5,d)));
   }`,
  })
  const mesh = new Points(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return {
    mesh,
    update(field: WindField, t: number) {
      material.uniforms.clock.value = field.clock(t).t / period
      material.uniforms.flow.value.copy(field.axis).multiplyScalar(field.strength * 3.3)
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}

const vertexShader = `
 varying vec2 coord;
 void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}
`
const highlight = `
 uniform sampler2D frame;
 uniform vec2 pixel;
 varying vec2 coord;
 void main(){
   vec3 sum=vec3(0.);
   for(int i=0;i<4;i++){
     vec2 s=vec2(i%2,i/2)*2.-1.;
     sum+=texture2D(frame,coord+s*pixel).rgb;
   }
   vec3 light=sum*.25;
   gl_FragColor=vec4(light*smoothstep(.36,.89,dot(light,vec3(.25,.62,.13))),1.);
 }`
const finish = `
 varying vec2 coord;
 uniform sampler2D frame,depthMap,glow,shade;
 uniform mat4 inverseVP,lightVP;
 uniform vec2 pixel,axis;
 uniform vec3 eye,sunUV;
 uniform float time,aspect;
 uniform bool warm,shadows,band,haze,wrap,rim,rays,grain,focus,bloom,grade;
 float hash(vec2 v){
   vec3 p=fract(v.xyx*.1031);p+=dot(p,p.yzx+33.33);
   return fract((p.x+p.y)*p.z);
 }
 // Project the moving tree and prop depth map onto visible scene points.
 float canopy(vec3 world,float d){
   vec3 uvz=(lightVP*vec4(world,1.)).xyz*.5+.5;
   if(any(lessThan(uvz,vec3(0.)))||any(greaterThan(uvz,vec3(1.))))return 0.;
   float result=0.;
   for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
     float z=texture2D(shade,uvz.xy+vec2(i,j)*.0012).r;
     result+=smoothstep(.0015,.005,uvz.z-z);
   }
   return result/9.*(1.-smoothstep(17.,27.,d));
 }
 float cloudBand(vec3 p){
   float u=clamp((time-12.9)/4.6,0.,1.);
   float center=mix(-31.,31.,mix(u,smoothstep(0.,1.,u),.3));
   float s=dot(p.xz,axis)+.42*dot(p.xz,vec2(-axis.y,axis.x))+.4*p.y-center;
   s+=.54*sin(p.z*1.15+p.x*.32)+.22*sin(p.x*2.-p.z);
   return min(1.,min(u,1.-u)*7.)*(.52*(1.-smoothstep(2.3,6.8,abs(s)))+
     .22*(1.-smoothstep(1.4,4.3,abs(s+3.)))+.18*(1.-smoothstep(1.,3.5,abs(s-3.8))));
 }
 vec3 bloomLight(){
   vec3 sum=texture2D(glow,coord).rgb*4.;
   for(int i=0;i<8;i++){
     float a=float(i)*.785398;
     vec2 delta=vec2(cos(a),sin(a))*pixel;
     sum+=texture2D(glow,coord+delta*6.).rgb;
     sum+=.5*texture2D(glow,coord+delta*15.).rgb;
   }
   return sum/16.;
 }
 void main(){
   float z=texture2D(depthMap,coord).r;
   vec4 p=inverseVP*vec4(2.*coord-1.,z*2.-1.,1.);
   vec3 world=p.xyz/p.w;
   float dist=length(world-eye);
   vec3 linear=texture2D(frame,coord).rgb;
   if(focus && dist<6.){
     float radius=(1.-smoothstep(1.,6.,dist))*3.8;
     vec3 sum=linear*2.;
     for(int i=0;i<10;i++){
       float a=float(i)*2.39996;
       vec2 delta=vec2(cos(a),sin(a))*sqrt((float(i)+1.)*.1)*radius;
       sum+=texture2D(frame,coord+delta*pixel).rgb;
     }
     linear=sum/12.;
   }
   vec3 col=sRGBTransferOETF(vec4(linear,1.)).rgb;
   vec2 delta=sunUV.xy-coord;
   vec2 dir=delta*vec2(aspect,1.);
   float light=sunUV.z;
   if(z<.99999 && dist<43.){
     if(shadows)col=mix(col,col*vec3(.51,.65,.82)+vec3(.005,.025,.043),canopy(world,dist)*.77);
     if(band && time>12.9 && time<17.5)col*=1.-cloudBand(world)*vec3(.52,.47,.31);
     if(haze)col=mix(col,vec3(.74,.846,.891),.52*smoothstep(9.,36.,dist));
     if((rim||wrap) && light>0.){
       vec2 shift=normalize(dir+vec2(.00001))*pixel;
       float edge=smoothstep(.00028,.0014,texture2D(depthMap,coord+shift*1.55).r-z);
       if(rim)col=mix(col,vec3(.91,.887,.51),.27*edge*light);
       if(wrap){
         float wide=smoothstep(.0002,.0012,texture2D(depthMap,coord+shift*3.8).r-z);
         col=mix(col,vec3(.81,.93,.95),wide*.32*smoothstep(7.,24.,dist)*light);
       }
     }
   }
   if(rays && light>0.){
     float angle=atan(dir.y,dir.x);
     float phi=6.283185*time/24.;
     float streak=pow(.5+.5*sin(angle*45.+.33*sin(phi)+1.2*sin(17.*angle)),4.);
     streak+=.32*pow(.5+.5*sin(119.*angle+.7*cos(2.*phi)),6.);
     float fade=(1.-smoothstep(.03,.96,length(dir)))*smoothstep(-.04,.15,dir.y);
     float beam=(.04+.082*streak)*fade*light*smoothstep(3.,14.,dist);
     col+=vec3(1.,.94,.71)*beam*(1.-col);
   }
   if(bloom)col+=.14*sqrt(bloomLight())*vec3(1.,.955,.86)*(1.-col);
   if(grade){
     if(warm)col=mix(col,vec3(1.,.61,.24),vec3(.092,.03,.08));
     col+=vec3(.008,.02,.044)*(1.-col);
     col+=col*(1.-col)*vec3(.103,.041,-.023);
   }
   if(grain)col+=(hash(gl_FragCoord.xy+floor(mod(time,12.)*12.))-.5)*.019;
   gl_FragColor=vec4(col,1.);
 }`

/** Rendering is in linear light up to the final pass. The final shader
 * applies the painter's screen blends and writes display sRGB directly. */
export function createFinish(renderer: WebGLRenderer) {
  const target = new WebGLRenderTarget(1, 1, {
    colorSpace: SRGBColorSpace,
    depthTexture: new DepthTexture(1, 1),
    samples: 4,
  })
  const glow = new WebGLRenderTarget(1, 1, { depthBuffer: false })
  const shadow = new WebGLRenderTarget(1536, 1536, { depthTexture: new DepthTexture(1536, 1536) })
  const light = new OrthographicCamera(-15, 15, 15, -15, 0.1, 68)
  light.layers.set(1)
  light.position.copy(sunDirection).multiplyScalar(32)
  light.position.y += 16
  light.lookAt(0, 0, 0)
  light.updateMatrixWorld()
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const size = new Vector2(),
    pixel = new Vector2()
  const u = {
    warm: { value: false },
    pixel: { value: pixel },
    frame: { value: target.texture },
    depthMap: { value: target.depthTexture },
    glow: { value: glow.texture },
    shade: { value: shadow.depthTexture },
    inverseVP: { value: new Matrix4() },
    lightVP: { value: new Matrix4().multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse) },
    sunUV: { value: new Vector3() },
    eye: { value: new Vector3() },
    axis: { value: new Vector2() },
    time: { value: 0 },
    aspect: { value: 1 },
    ...Object.fromEntries(Object.keys(defaults).map((key) => [key, { value: true }])),
  }
  const pre = new ShaderMaterial({
    vertexShader,
    fragmentShader: highlight,
    uniforms: { pixel: u.pixel, frame: u.frame },
    depthTest: false,
    depthWrite: false,
  })
  const post = new ShaderMaterial({
    vertexShader,
    fragmentShader: finish,
    uniforms: u,
    depthTest: false,
    depthWrite: false,
  })
  const plane = new Mesh(new PlaneGeometry(2, 2), post)
  plane.frustumCulled = false
  const autoReset = renderer.info.autoReset
  renderer.info.autoReset = false
  const dir = new Vector3()
  function render(
    scene: Scene,
    view: PerspectiveCamera,
    fx: Effects,
    wind: WindField,
    t: number,
    warm = false,
    low = false,
  ) {
    u.warm.value = warm
    const samples = low ? 0 : 4
    if (target.samples !== samples) {
      target.dispose()
      target.samples = samples
    }
    renderer.info.reset()
    renderer.getDrawingBufferSize(size)
    target.setSize(size.x, size.y)
    glow.setSize(Math.max(1, Math.floor(size.x / 4)), Math.max(1, Math.floor(size.y / 4)))
    pixel.set(1 / size.x, 1 / size.y)
    if (fx.shadows) {
      renderer.setRenderTarget(shadow)
      renderer.render(scene, light)
    }
    renderer.setRenderTarget(target)
    renderer.render(scene, view)
    if (fx.bloom) {
      renderer.setRenderTarget(glow)
      plane.material = pre
      renderer.render(plane, camera)
    }
    u.inverseVP.value.multiplyMatrices(view.matrixWorld, view.projectionMatrixInverse)
    u.eye.value.copy(view.position)
    u.axis.value.copy(wind.axis)
    u.time.value = t
    u.aspect.value = view.aspect
    const visible = view.getWorldDirection(dir).dot(sunDirection)
    if (visible > 0) dir.copy(sunDirection).add(view.position).project(view)
    else dir.set(0, 1, 0)
    u.sunUV.value.set(
      0.5 + 0.5 * dir.x,
      0.5 + 0.5 * dir.y,
      fx.sun ? Math.max(0, Math.min(1, (visible - 0.48) * 3)) : 0,
    )
    for (const [name, on] of Object.entries(fx)) post.uniforms[name].value = on
    renderer.setRenderTarget(null)
    plane.material = post
    renderer.render(plane, camera)
  }
  return {
    render,
    dispose() {
      for (const item of [target, shadow, glow, plane.geometry, pre, post]) item.dispose()
      renderer.info.autoReset = autoReset
    },
  }
}
