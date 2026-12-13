// Wind bend, ripple and colour ramps adapted from Code Frames, MIT 2026.
// See LICENSE-Code-Frames.txt. Each ribbon and its head share a quadratic.
import {
  Box3,
  Camera,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Sphere,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import { period, type WindField } from '../wind.ts'
import { scatter, type GrassOptions, type Blade } from './scatter.ts'

const dark = ['#2c6a2e', '#357634', '#2a5f33', '#3f7e35', '#4a7a36'].map((c) => new Color(c))
const tips = ['#b2da74', '#cde58a', '#dcdc7a', '#a3d06a', '#e8da8a', '#c9c27a'].map((c) => new Color(c))
const fieldSize = 128
const vertexShader = `
 attribute vec3 root,low,high;
 attribute vec4 shape,behavior;
 uniform vec4 breeze;
 uniform vec2 axis;
 uniform float speeds[${fieldSize + 1}];
 uniform float centerAlong;
 uniform bool contact,haze,autumn;
 varying vec3 tone;
 float band(float t,float start,float s,float w){
   float d=(s+500.-420.*(t-start))/w;
   return exp(-d*d)-.55*exp(-(d+1.7)*(d+1.7));
 }
 float ripple(vec2 p,float t){
   float envelope=clamp(t-3.8,0.,1.)*clamp((12.8-t)/1.6,0.,1.);
   if(envelope<=0.)return 0.;
   float s=p.x+960.+p.y*.9,w=max(55.,110.+p.y*.55);
   return envelope*(band(t,4.,s,w)+band(t,5.6,s,w)+band(t,7.3,s,w)+band(t,9.1,s,w)+band(t,10.7,s,w));
 }
 void main(){
   float t=breeze.x,strength=breeze.z;
   vec3 origin=(modelMatrix*vec4(root,1.)).xyz;
   vec2 crosswind=vec2(-axis.y,axis.x);
   vec2 field=vec2(dot(origin.xz,axis),dot(origin.xz,crosswind));
   float u=clamp((field.x-centerAlong)*breeze.w+.5,0.,1.)*${fieldSize}.;
   int index=min(int(u),${fieldSize - 1});
   float speed=mix(speeds[index],speeds[index+1],u-float(index));
   float wave=ripple(field*vec2(60.,15.),t);
   float wv=(speed+.55*max(-.3,wave))*strength;
   float gk=max(0.,wv-.3);
   float h=shape.x,width=shape.y,kind=shape.z,ph=shape.w;
   float osc=ph+field.x*1.8;
   float whip=mix(sin(t*5.6+osc),sin((t-${period}.)*5.6+osc),breeze.y);
   float angle=clamp(behavior.x+.18+(.8*wv+(.18+.25*gk)*whip*strength)*behavior.y*2.2,-.35,1.3);
   vec3 along=vec3(axis.x,0.,axis.y),side=vec3(crosswind.x,0.,crosswind.y),up=vec3(0.,1.,0.);
   vec3 end=h*.95*(along*sin(angle)+up*cos(angle)+side*.17*sin(2.*ph));
   vec3 control=h*.55*(along*sin(angle*.35)+up*cos(angle*.35)+side*.065*sin(ph));
   float dist=length(cameraPosition-origin);
   vec3 sheen=mix(high,vec3(.922,.823,.413),min(.5,gk*.45));
   #ifdef BLADE
     float v=position.y;
     vec3 p=origin+(2.*(1.-v)*control+v*end)*v;
     vec3 across=normalize(vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]));
     float above=smoothstep(.42,.94,abs(viewMatrix[1][2]));
     vec3 widthDir=normalize(mix(across,side,above)+.63*(along*cos(ph)+side*sin(ph)));
     float taper=kind==1.?1.-v*v:kind>=2.?.66:1.-.92*pow(v,2.);
     p+=widthDir*width*position.x*taper*(kind==1.?1.:.55)*(1.+.4*above);
     tone=mix(low,sheen,v*v*.76+v*.24);
     if(autumn)tone=vec3(tone.r*.8+tone.g*.55,tone.g*.78,tone.b*.72);
   #else
     vec3 tangent=normalize(end-control);
     vec3 a=normalize(cross(tangent,side)), b=cross(tangent,a);
     vec3 p=origin+end;
     #ifdef SEED
       p+=width*(a*position.x+b*position.z+tangent*position.y);
       tone=vec3(.716,.665,.361)*(.9+.13*position.y/3.);
     #else
       // Five shallow, cupped petals. Flower faces lean toward the sun.
       vec3 n=normalize(tangent*.55+vec3(-.2,.8,.5));
       vec3 right=normalize(cross(n,vec3(0.,0.,1.))),front=cross(n,right);
       float c=cos(ph),s=sin(ph);
       p+=width*2.6*(right*(c*position.x-s*position.z)+front*(s*position.x+c*position.z)+n*abs(position.y));
       tone=position.y<0.?vec3(.694,.224,.024):mix(vec3(.905,.578,.068),vec3(.922,.913,.823),behavior.w);
     #endif
   #endif
   tone*=1.+strength*wave*.24;
   if(contact)tone=mix(tone,tone*vec3(.29,.43,.58)+vec3(.004,.013,.027),behavior.z);
   if(haze)tone=mix(tone,vec3(.57,.75,.78),.22*smoothstep(8.,23.,dist));
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`
const fragmentShader = `
 varying vec3 tone;
 void main(){
   gl_FragColor=vec4(tone,1.);
   #include <colorspace_fragment>
 }`

type Part = 'BLADE' | 'FLOWER' | 'SEED'
function template(part: Part) {
  const pos: number[] = [],
    index: number[] = []
  if (part === 'BLADE') {
    for (let k = 0; k <= 4; k++) pos.push(-1, k / 4, 0, 1, k / 4, 0)
    for (let k = 0; k < 8; k += 2) index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
    // Same tip and root, with fewer intermediate sections at a distance.
    index.push(0, 1, 4, 4, 1, 5, 4, 5, 8, 8, 5, 9)
  } else if (part === 'FLOWER') {
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5,
        c = Math.cos(a),
        s = Math.sin(a),
        start = pos.length / 3
      for (const [x, z, y] of [
        [0.14, 0, 0],
        [0.66, -0.42, 0.05],
        [1.23, -0.32, 0.16],
        [1.42, 0, 0.22],
        [1.23, 0.32, 0.16],
        [0.66, 0.42, 0.05],
      ]) {
        pos.push(c * x - s * z, y, s * x + c * z)
      }
      for (let j = 1; j < 5; j++) index.push(start, start + j, start + j + 1)
    }
    // Negative y tags the orange disk, raised above the petal roots below.
    const start = pos.length / 3
    for (let i = 0; i < 8; i++)
      pos.push(0.42 * Math.cos((i * Math.PI) / 4), -0.09, 0.42 * Math.sin((i * Math.PI) / 4))
    for (let i = 1; i < 7; i++) index.push(start, start + i, start + i + 1)
  } else {
    pos.push(0, -2, 0, 0, 3, 0)
    for (let i = 0; i < 5; i++) {
      pos.push(Math.cos(i * 1.25664), 0.3, Math.sin(i * 1.25664))
      const a = 2 + i,
        b = 2 + ((i + 1) % 5)
      index.push(0, a, b, 1, b, a)
    }
  }
  return { pos, index }
}

export function createGrassField(options: GrassOptions) {
  const data = scatter(options)
  const group = new Group()
  group.name = 'Meadow grass'
  const speeds = new Float32Array(fieldSize + 1)
  const axis = new Vector2(1, 0),
    breeze = new Vector4(0, 0, 0, 1)
  const uniforms = {
    axis: { value: axis },
    speeds: { value: speeds },
    breeze: { value: breeze },
    centerAlong: { value: 0 },
    autumn: { value: false },
    contact: { value: true },
    haze: { value: true },
  }
  const parts: Part[] = ['BLADE', 'FLOWER', 'SEED']
  const materials = parts.map(
    (part) =>
      new ShaderMaterial({
        name: 'Grove • ' + part,
        defines: { [part]: 1 },
        uniforms,
        vertexShader,
        fragmentShader,
        side: DoubleSide,
      }),
  )
  const templates = parts.map(template)
  const cells = [] as { part: Part; mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>; size: number }[]
  const all = new Box3()
  const temp = new Vector3()
  for (const blades of data.chunks.values()) {
    const box = new Box3()
    for (const blade of blades) box.expandByPoint(temp.set(blade.x, blade.y, blade.z))
    all.union(box)
    const sphere = box.getBoundingSphere(new Sphere())
    sphere.radius += 1.25
    parts.forEach((part, j) => {
      const subset = j === 0 ? blades : blades.filter((b) => b.kind === (j === 1 ? 3 : 2))
      if (!subset.length) return
      const geo = new InstancedBufferGeometry()
      const { pos, index } = templates[j]
      geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
      geo.setIndex(index)
      if (!j) geo.setDrawRange(0, 24)
      function attr(name: string, size: number, fn: (b: Blade) => number[]) {
        geo.setAttribute(name, new InstancedBufferAttribute(new Float32Array(subset.flatMap(fn)), size))
      }
      attr('root', 3, (b) => [b.x, b.y, b.z])
      attr('shape', 4, (b) => [b.height, b.width, b.kind, b.phase])
      attr('behavior', 4, (b) => [b.lean, b.flex, b.shade, +b.white])
      if (!j) {
        attr('low', 3, (b) => dark[b.dark].toArray())
        attr('high', 3, (b) => tips[b.tip].toArray())
      }
      geo.boundingSphere = sphere
      geo.instanceCount = subset.length
      const mesh = new Mesh(geo, materials[j])
      mesh.name = 'Grass ' + part
      cells.push({ part, mesh, size: subset.length })
      group.add(mesh)
    })
  }
  const center = all.getCenter(new Vector3()),
    diameter = Math.max(0.01, all.getSize(new Vector3()).length())
  const cameraPos = new Vector3(),
    worldCenter = new Vector3()
  function update(field: WindField, seconds: number, camera: Camera, flowers = true, light = false) {
    const { t, mix } = field.clock(seconds)
    group.updateWorldMatrix(true, false)
    const span = diameter * group.matrixWorld.getMaxScaleOnAxis()
    axis.copy(field.axis)
    worldCenter.copy(center).applyMatrix4(group.matrixWorld)
    const offset = worldCenter.x * axis.x + worldCenter.z * axis.y
    uniforms.centerAlong.value = offset
    breeze.set(t, mix, field.strength, 1 / span)
    for (let i = 0; i <= fieldSize; i++)
      speeds[i] = field.sample(offset + (i / fieldSize - 0.5) * span, t).fast
    camera.getWorldPosition(cameraPos)
    for (const { mesh, size, part } of cells) {
      const g = mesh.geometry
      const distance = worldCenter
        .copy(g.boundingSphere!.center)
        .applyMatrix4(group.matrixWorld)
        .distanceTo(cameraPos)
      const far = distance > 17,
        mid = distance > (light ? 4 : 9)
      mesh.visible = part === 'BLADE' || (!far && (part !== 'FLOWER' || flowers))
      if (part === 'BLADE') {
        g.setDrawRange(mid ? 24 : 0, mid ? 12 : 24)
        g.instanceCount = far ? Math.ceil(size * 0.5) : size
      }
    }
  }
  return Object.assign(group, {
    season(autumn: boolean) {
      uniforms.autumn.value = autumn
    },
    lighting(contact: boolean, haze: boolean) {
      uniforms.contact.value = contact
      uniforms.haze.value = haze
    },
    update,
    count: data.count,
    kinds: data.kinds,
    chunkCount: data.chunks.size,
    dispose() {
      group.removeFromParent()
      for (const { mesh } of cells) mesh.geometry.dispose()
      for (const material of materials) material.dispose()
      cells.length = 0
      group.clear()
    },
  })
}
