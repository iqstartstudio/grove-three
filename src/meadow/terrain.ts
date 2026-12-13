// Ground colours and path treatment adapted from Code Frames, 2026 (MIT).
// See LICENSE-Code-Frames.txt. Coordinates in the meadow are metres, Y up.
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  ShaderMaterial,
} from 'three'
import { rng, vnoise3 } from '../tree/math.ts'

export type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number }
export type Surface = Bounds & {
  heightAt: (x: number, z: number) => number | undefined
  trail?: { exclude: Mask }
}
export type Mask = (x: number, z: number) => boolean
export type Shade = (x: number, z: number) => number

const extent = 28,
  divisions = 256,
  pitch = (2 * extent) / divisions
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => t * t * (3 - 2 * t)

// Uniform Catmull–Rom in z. Offsets are sampled once per terrain row so
// the fragment shader, rut relief and the exclusion mask use identical edges.
export function createPath(seed: number, enabled = true) {
  const random = rng(808, seed)
  const points = [-4, -3, 0, 2.6, 1.1, 1.95, -0.35, 0.87, -1.34, -1.8, 1.2, 1, -1, -3, -3].map(
    (v) => v + (random() - 0.5) * 0.65,
  )
  const rows = Array.from({ length: divisions + 1 }, (_, i) => {
    const z = i * pitch - extent
    const u = (i / divisions) * (points.length - 1),
      k = Math.floor(u),
      f = u - k
    const p = (j: number) => points[Math.min(points.length - 1, Math.max(0, k + j))]
    const a = p(-1),
      b = p(0),
      c = p(1),
      d = p(2)
    const x = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * b - 3 * c + d - a)))
    const width = 0.78 + 0.075 * Math.sin(z * 1.1) + 0.16 * (vnoise3(z * 2.7, seed) - 0.5)
    return { x, width }
  })
  function at(z: number) {
    const u = clamp((z + extent) / (extent * 2)) * divisions,
      i = Math.min(divisions - 1, Math.floor(u)),
      f = u - i
    return { x: mix(rows[i].x, rows[i + 1].x, f), width: mix(rows[i].width, rows[i + 1].width, f) }
  }
  function distance(x: number, z: number) {
    if (!enabled) return Infinity
    const row = at(z)
    return Math.abs(x - row.x) - row.width
  }
  return { at, distance, exclude: (x: number, z: number) => distance(x, z) < 0, enabled }
}

const groundVertex = `
 attribute vec3 track;
 varying vec3 road,world;
 void main(){
   road=track;
   world=position;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`
const groundFragment = `
 varying vec3 road,world;
 uniform float pattern;
 uniform bool haze,contact,autumn;
 float hash(vec2 p){
   vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
   a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z);
 }
 float noise(vec2 p){
   vec2 id=floor(p),f=fract(p); f=f*f*(3.-2.*f);
   return mix(mix(hash(id),hash(id+vec2(1,0)),f.x),mix(hash(id+vec2(0,1)),hash(id+1.),f.x),f.y);
 }
 void main(){
   vec2 q=world.xz;
   float range=length(cameraPosition-world);
   float depth=smoothstep(2.,26.,range);
   vec2 p=q+pattern;
   float field=noise(p*vec2(.54,1.4)),fine=noise(p*vec2(7.,19.));
   float grit=noise(p*vec2(38.,59.));
   float sun=.50*noise(p*.38)+.28*field+.14*fine+.08*grit;
   vec3 dark=vec3(61,117,52), mid=vec3(105,164,70),light=vec3(140,194,90),brow=vec3(169,207,110);
   vec3 grass=mix(mix(dark,mid,smoothstep(.15,.78,sun)),mix(light,brow,depth),depth);
   grass+=vec3(56,41,13)*(sun-.45)+vec3(21,21,6)*(fine-.5);
   float u=road.x/road.y;
   float edge=abs(u)+.18*(fine-.5)+.13*(grit-.5);
   float ruts=min(abs(u+.42),abs(u-.38));
   vec3 dirt=mix(vec3(191,168,119),vec3(212,194,148),smoothstep(1.,7.,range));
   dirt=mix(dirt,vec3(226,214,176),depth);
   dirt+=vec3(26,25,19)*(field-.4)+vec3(18,17,10)*(grit-.5);
   dirt-=vec3(28,24,19)*(1.-smoothstep(.02,.17,ruts))*(.56+fine*.6);
   dirt+=vec3(14,14,10)*(1.-smoothstep(.02,.08,abs(ruts-.14)));
   dirt+=vec3(1.,.92,.64)*(-u*11.-28.*smoothstep(.76,1.02,edge));
   if(autumn)grass=vec3(grass.r*.84+grass.g*.32,grass.g*.89,grass.b*.85);
   vec3 col=mix(dirt,grass,smoothstep(.91,1.04,edge));
   if(contact)col=mix(col,col*vec3(.48,.63,.73)+vec3(1,3,15),road.z);
   if(haze)col=mix(col,vec3(200,224,218),.48*smoothstep(14.,32.,range));
   // The palette is authored directly in display sRGB.
   gl_FragColor=sRGBTransferEOTF(vec4(col/255.,1.));
   #include <colorspace_fragment>
 }`

export function createTerrain({
  seed = 42,
  path = true,
  shade = () => 0,
}: { seed?: number; path?: boolean; shade?: Shade } = {}) {
  const trail = createPath(seed, path)
  const stride = divisions + 1,
    heights = new Float32Array(stride * stride)
  const positions: number[] = [],
    tracks: number[] = [],
    indices: number[] = []
  const shift = rng(73, seed)() * 1300
  for (let j = 0; j <= divisions; j++) {
    const z = j * pitch - extent,
      row = trail.at(z)
    for (let i = 0; i <= divisions; i++) {
      const x = i * pitch - extent,
        n = j * stride + i,
        u = (x - row.x) / row.width
      const rut = Math.min(Math.abs(u + 0.42), Math.abs(u - 0.38))
      const road = path ? 1 - smooth(clamp((Math.abs(u) - 0.8) / 0.36)) : 0
      const slope =
        0.58 * Math.sin(-z * 0.24 - 0.12) +
        0.42 * Math.sin(x * 0.46 + z * 0.15) +
        0.31 * Math.cos(x * 0.29 - z * 0.35)
      const hill =
        1.3 * (vnoise3(x * 0.12 + shift, z * 0.12) - 0.5) + 0.25 * (vnoise3(x * 0.53, z * 0.53 + shift) - 0.5)
      const horizon = smooth(clamp((Math.hypot(x, z) - 9) / 14))
      const y =
        0.48 * slope +
        0.57 * hill +
        horizon * (1.45 + 1.9 * Math.sin(x * 0.24 - z * 0.14) + 0.8 * hill) -
        0.032 * road -
        0.035 * road * Math.exp(-rut * rut * 32)
      heights[n] = y
      positions.push(x, y, z)
      tracks.push(path ? x - row.x : 10, row.width, shade(x, z))
      if (i < divisions && j < divisions)
        indices.push(n, n + stride, n + 1, n + 1, n + stride, n + stride + 1)
    }
  }
  // Barycentric interpolation on exactly the two triangles used by the mesh.
  function heightAt(x: number, z: number) {
    if (Math.abs(x) > extent || Math.abs(z) > extent) return undefined
    const u = (x + extent) / pitch,
      v = (z + extent) / pitch
    const i = Math.min(divisions - 1, Math.floor(u)),
      j = Math.min(divisions - 1, Math.floor(v))
    const s = u - i,
      t = v - j,
      n = j * stride + i
    if (s + t <= 1) return heights[n] * (1 - s - t) + s * heights[n + 1] + t * heights[n + stride]
    return heights[n + stride + 1] * (s + t - 1) + (1 - s) * heights[n + stride] + (1 - t) * heights[n + 1]
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('track', new Float32BufferAttribute(tracks, 3))
  geo.setIndex(indices)
  const surface = new Mesh(
    geo,
    new ShaderMaterial({
      uniforms: {
        autumn: { value: false },
        pattern: { value: shift },
        haze: { value: true },
        contact: { value: true },
      },
      vertexShader: groundVertex,
      fragmentShader: groundFragment,
    }),
  )
  const stones = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshBasicMaterial(), path ? 700 : 0)
  const random = rng(717, seed),
    dummy = new Object3D()
  for (let i = 0; i < stones.count; i++) {
    const z = random() * 34 - 17,
      row = trail.at(z),
      x = row.x + row.width * (2 * random() - 1) * 0.91
    const r = 0.008 + 0.044 * random() ** 2
    dummy.scale.set(r * 1.4, r * 0.56, r)
    dummy.rotation.set(random() * 0.3, random() * 6.28, random() * 0.4)
    dummy.position.set(x, heightAt(x, z)!, z)
    dummy.updateMatrix()
    stones.setMatrixAt(i, dummy.matrix)
    stones.setColorAt(
      i,
      new Color(random() < 0.48 ? '#a58e6c' : '#f1dfbd').multiplyScalar(0.79 + 0.28 * random()),
    )
  }
  const group = new Group()
  group.add(surface, stones)
  return Object.assign(group, {
    seed,
    trail,
    surface,
    stones,
    heightAt,
    minX: -extent,
    minZ: -extent,
    maxX: extent,
    maxZ: extent,
    dispose() {
      group.removeFromParent()
      for (const m of [surface, stones]) {
        m.geometry.dispose()
        m.material.dispose()
      }
      stones.dispose()
      group.clear()
    },
  })
}
