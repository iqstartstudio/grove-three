// Sky palette and hillside layers from Code Frames (c) 2026, MIT.
import {
  BackSide,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { cumulus } from './cumulus.ts'
import { rng, noise1 } from '../tree/math.ts'
import { period, type WindField } from '../wind.ts'

export const sunDirection = new Vector3(-0.44, 0.274, -1).normalize()
const skyVertex = `
 varying vec3 ray;
 void main(){
   ray=position;
   gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
 }`
const skyFragment = `
 varying vec3 ray;
 uniform vec3 sunVector;
 uniform bool disc,gradient;
 void main(){
   vec3 dir=normalize(ray);
   float k=clamp(1.-dir.y/.373,0.,1.);
   vec3 sky=mix(vec3(27,95,190),vec3(76,152,220),min(1.,k/.35));
   sky=mix(sky,vec3(159,211,230),clamp((k-.35)/.35,0.,1.));
   sky=mix(sky,vec3(205,234,226),clamp((k-.7)/.2,0.,1.));
   sky=mix(sky,vec3(232,242,220),clamp((k-.9)/.1,0.,1.))/255.;
   if(!gradient)sky=vec3(.78,.89,.91);
   if(disc){
     vec3 a=mat3(viewMatrix)*dir,b=mat3(viewMatrix)*sunVector;
     float d=length(a.xy/min(-.01,a.z)-b.xy/min(-.01,b.z));
     if(b.z>=0.)d=2.;
     vec3 warm=vec3(1.,.957,.824);
     sky=1.-(1.-sky)*(1.-warm*.24*max(0.,1.-d/.43));
     sky=1.-(1.-sky)*(1.-warm*.45*max(0.,1.-d/.182));
     sky=1.-(1.-sky)*(1.-warm*.85*max(0.,1.-d/.066));
     sky=mix(vec3(1.,.992,.949),sky,smoothstep(.025,.0265,d));
   }
   gl_FragColor=sRGBTransferEOTF(vec4(sky,1.));
   #include <colorspace_fragment>
 }`

// Ring meshes enclose the orbit. All ridges live in world space so that
// distant folds, the spruce silhouettes and the meadow separate in parallax.
export function createRidges(seed: number) {
  const rand = rng(70, seed)
  const pos: number[] = [],
    colors: number[] = []
  function point(a: number, r: number, h: number, col: Color) {
    pos.push(r * Math.sin(a), h, -r * Math.cos(a))
    colors.push(col.r, col.g, col.b)
  }
  for (let layer = 0; layer < 4; layer++) {
    const r = [75, 60, 48, 39][layer]
    const palette = new Color(['#a7c3d6', '#8caec6', '#78a4b6', '#669594'][layer])
    const bottom = palette.clone().lerp(new Color('#d3e6da'), 0.64)
    const phase = rand() * 6.28
    const height = (a: number) => {
      const x = Math.cos(a) * 21,
        y = Math.sin(a) * 21
      const n = noise1(x + y * 1.35 + seed + 11 * layer) * 0.008 + noise1(y * 4 + x + layer) * 0.003
      return (
        1.6 +
        r *
          (0.117 -
            0.026 * layer +
            (0.033 - 0.005 * layer) * Math.sin(a * (6 + layer) + phase) +
            0.017 * Math.sin(17 * a + layer * 2.1) +
            n)
      )
    }
    const count = 900
    for (let j = 0; j < count; j++) {
      const a = (j * 2 * Math.PI) / count,
        b = ((j + 1) * 2 * Math.PI) / count
      const h = height(a),
        k = height(b)
      const tint = (angle: number) =>
        palette.clone().lerp(new Color('#fff7cb'), 0.048 + 0.041 * Math.sin(angle * 23 + layer))
      const left = tint(a),
        right = tint(b)
      point(a, r, h, left)
      point(a, r, -6, bottom)
      point(b, r, k, right)
      point(b, r, k, right)
      point(a, r, -6, bottom)
      point(b, r, -6, bottom)
      if (layer < 2) continue
      // Overlapping irregular conifers with three descending shelves.
      for (let i = 0; i < 2; i++) {
        const t = a + rand() * (b - a),
          base = height(t) - 0.18
        const size = (0.46 + rand() ** 2 * 1.13) * (layer === 2 ? 0.56 : 0.79)
        const shade = palette.clone().multiplyScalar(0.77 + rand() * 0.34)
        for (let l = 0; l < 3; l++) {
          const w = (size * (0.112 + l * 0.06)) / r
          point(t - w, r - 0.04, base + size * (0.54 - 0.26 * l), shade)
          point(t + w, r - 0.04, base + size * (0.57 - 0.26 * l), shade)
          point(t, r - 0.04, base + size * (1 - 0.22 * l), shade)
        }
      }
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return new Mesh(geo, new MeshBasicMaterial({ side: DoubleSide, vertexColors: true }))
}

function paintCloud(seed: number, tall: number, haze: number) {
  const canvas = document.createElement('canvas')
  canvas.width = tall < 0.9 ? 1024 : 896
  canvas.height = 640
  cumulus(
    canvas.getContext('2d', { willReadFrequently: true })!,
    canvas.width / 2,
    608,
    1.5,
    haze,
    seed,
    tall,
    { x: 40, y: 24 },
  )
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function createSky(seed: number) {
  const group = new Group()
  const dome = new Mesh(
    new SphereGeometry(145, 48, 24),
    new ShaderMaterial({
      uniforms: { sunVector: { value: sunDirection }, disc: { value: true }, gradient: { value: true } },
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      side: BackSide,
      depthWrite: false,
    }),
  )
  dome.frustumCulled = false
  dome.renderOrder = -10
  const ridges = createRidges(seed)
  const deck = new Group()
  group.userData.groveSky = true
  group.add(dome, ridges, deck)
  const maps = [1.32, 0.78, 1.02, 0.85, 1.25].map((h, i) =>
    paintCloud(seed + 900 + i, h, i % 2 ? 0.16 : 0.035),
  )
  const quad = new PlaneGeometry(1, 1)
  // Bearing, range, height at the base, canvas width, texture.
  const layout = [
    [0.113, 91, 13.9, 48, 0],
    [-0.116, 101, 14.4, 68, 1],
    [0.585, 96, 14.6, 52, 2],
    [-0.782, 98, 14.8, 55, 4],
    [0.91, 84, 14.2, 52, 3],
    [1.33, 94, 14, 51, 2],
    [1.87, 102, 16, 57, 1],
    [2.3, 95, 13, 48, 0],
    [2.78, 98, 12, 39, 3],
    [3.35, 86, 13, 39, 4],
    [3.76, 96, 12, 52, 1],
    [4.26, 93, 15, 48, 0],
    [4.83, 87, 11, 50, 3],
  ]
  const cards = layout.map(([a, r, h, w, id]) => {
    const map = maps[id]
    const height = (w * map.image.height) / map.image.width
    const anchor = new Vector3(Math.sin(a) * r, h + height * (608 / 640 - 0.5), -Math.cos(a) * r)
    const pair = [0, 1].map(() => {
      const mesh = new Mesh(
        quad,
        new MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: DoubleSide }),
      )
      mesh.scale.set(w * 1.24, height, 1)
      mesh.rotation.y = -a
      deck.add(mesh)
      return mesh
    })
    return { pair, anchor }
  })
  return {
    group,
    dome,
    deck,
    ridges,
    update(field: WindField, seconds: number) {
      const { t, mix } = field.clock(seconds)
      for (const [i, { pair, anchor }] of cards.entries()) {
        for (const [j, mesh] of pair.entries()) {
          const distance = (t - j * period - 5) * (0.09 + 0.02 * (i % 3)) * field.strength
          mesh.position.set(anchor.x + distance * field.axis.x, anchor.y, anchor.z + distance * field.axis.y)
          mesh.material.opacity = j ? mix : 1 - mix
          mesh.visible = mesh.material.opacity > 0
        }
      }
    },
    dispose() {
      group.removeFromParent()
      for (const mesh of [dome, ridges]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      for (const { pair } of cards) for (const mesh of pair) mesh.material.dispose()
      quad.dispose()
      maps.forEach((m) => m.dispose())
      group.clear()
    },
  }
}
