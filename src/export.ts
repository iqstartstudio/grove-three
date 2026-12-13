import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type Object3D,
  type ShaderMaterial,
} from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { createTree, type GroveTree } from './tree/tree.ts'
import { rampNames, RAMPS } from './tree/leafTextures.ts'

function solid(geo: BufferGeometry, color = 0xffffff) {
  if (!geo.hasAttribute('normal')) geo.computeVertexNormals()
  return new Mesh(
    geo,
    new MeshStandardMaterial({
      color,
      vertexColors: geo.hasAttribute('color'),
      side: DoubleSide,
      roughness: 0.9,
    }),
  )
}

// Bake cards to pointed, double-sided polygons. Generic glTF readers need
// neither a texture array nor the custom leaf shader.
function foliage(mesh: InstancedMesh) {
  const geo = new BufferGeometry(),
    data = mesh.geometry.getAttribute('leafData')
  const u = (mesh.material as ShaderMaterial).uniforms
  const positions: number[] = [],
    colors: number[] = [],
    index: number[] = []
  const m = new Matrix4(),
    p = new Vector3(),
    color = new Color()
  const outline = [
    [0, 0],
    [0.29, -0.31],
    [0.66, -0.29],
    [1, 0],
    [0.66, 0.29],
    [0.29, 0.31],
  ]
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m)
    const row = Math.floor((data.getZ(i) ? u.accent : u.primary).value * rampNames.length)
    color.set(RAMPS[rampNames[row]][Math.min(8, Math.max(0, Math.round(9 * data.getX(i))))])
    const k = positions.length / 3
    for (const [x, y] of outline) {
      p.set(x, y, 0).multiplyScalar(u.leafScale.value).applyMatrix4(m)
      positions.push(p.x, p.y, p.z)
      colors.push(color.r, color.g, color.b)
    }
    index.push(k, k + 1, k + 5, k + 1, k + 2, k + 5, k + 2, k + 4, k + 5, k + 2, k + 3, k + 4)
  }
  geo.setIndex(index)
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return solid(geo)
}
function grass(input: BufferGeometry) {
  const root = input.getAttribute('root'),
    shape = input.getAttribute('shape'),
    tips = input.getAttribute('high'),
    low = input.getAttribute('low')
  const pos: number[] = [],
    color: number[] = [],
    index: number[] = []
  for (let i = 0; i < root.count; i++) {
    const x = root.getX(i),
      y = root.getY(i),
      z = root.getZ(i),
      a = shape.getW(i),
      w = shape.getY(i) * 0.5,
      h = shape.getX(i)
    const dx = w * Math.cos(a),
      dz = w * Math.sin(a)
    pos.push(x - dx, y, z - dz, x + dx, y, z + dz, x + 0.18 * h, y + 0.94 * h, z)
    for (const c of [low, low, tips]) color.push(c.getX(i), c.getY(i), c.getZ(i))
    index.push(3 * i, 3 * i + 1, 3 * i + 2)
  }
  const geo = new BufferGeometry()
  geo.setIndex(index)
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new Float32BufferAttribute(color, 3))
  return solid(geo)
}
function bake(mesh: Mesh) {
  const g = mesh.geometry
  if (mesh instanceof InstancedMesh && g.hasAttribute('leafData')) return foliage(mesh)
  if (g.hasAttribute('root')) return g.hasAttribute('high') ? grass(g) : null
  const geo = new BufferGeometry()
  for (const name of ['position', 'normal', 'color'])
    if (g.hasAttribute(name)) geo.setAttribute(name, g.getAttribute(name).clone())
  if (g.index) geo.setIndex(g.index.clone())
  if (g.hasAttribute('track')) {
    const track = g.getAttribute('track'),
      color: number[] = []
    for (let i = 0; i < track.count; i++)
      color.push(...(Math.abs(track.getX(i)) < track.getY(i) ? [0.66, 0.54, 0.36] : [0.25, 0.47, 0.084]))
    geo.setAttribute('color', new Float32BufferAttribute(color, 3))
  }
  const fallback =
    (mesh.material as ShaderMaterial).uniforms?.tones?.value?.[2]?.getHex() ??
    (mesh.material as MeshStandardMaterial).color?.getHex() ??
    (mesh instanceof InstancedMesh ? 0x947353 : 0xffffff)
  const base = solid(geo, fallback)
  if (!(mesh instanceof InstancedMesh)) return base
  const copy = new InstancedMesh(geo, base.material, mesh.count)
  copy.instanceMatrix.copy(mesh.instanceMatrix)
  copy.instanceColor = (mesh.instanceColor?.clone() as typeof mesh.instanceColor) ?? null
  return copy
}

/** Static export in root-local space. Source transforms and LOD remain untouched. */
export async function exportGLB(root: Object3D): Promise<ArrayBuffer> {
  const result = new Group()
  const bank = new Map<string, Group>()
  const geometry = new Set<BufferGeometry>(),
    materials = new Set<MeshStandardMaterial>()
  function visit(source: Object3D, parent: Group, expand = true) {
    if (!source.visible || source.userData.groveSky) return
    const tree = source as GroveTree
    if (expand && typeof tree.currentLOD === 'function') {
      const key = JSON.stringify([tree.species, tree.seed, tree.girth])
      if (!bank.has(key)) {
        const full = createTree(tree.species, { seed: tree.seed, height: 8, girth: tree.girth, lod: 'full' })
        const asset = new Group()
        try {
          visit(full, asset, false)
          bank.set(key, asset)
        } finally {
          full.dispose()
        }
      }
      const instance = bank.get(key)!.clone()
      instance.name = tree.name
      if (source !== root) {
        instance.position.copy(source.position)
        instance.quaternion.copy(source.quaternion)
        instance.scale.copy(source.scale)
      }
      instance.scale.multiplyScalar(tree.height / 8)
      parent.add(instance)
      return
    }
    const item = source instanceof Mesh ? bake(source) : new Group()
    if (!item) return
    item.name = source.name
    if (source !== root) {
      item.position.copy(source.position)
      item.quaternion.copy(source.quaternion)
      item.scale.copy(source.scale)
    }
    parent.add(item)
    if (item instanceof Mesh) {
      geometry.add(item.geometry)
      materials.add(item.material)
    } else for (const child of source.children) visit(child, item)
  }
  try {
    visit(root, result)
    if (!geometry.size) throw new Error('No visible static meshes')
    return (await new GLTFExporter().parseAsync(result, { binary: true })) as ArrayBuffer
  } finally {
    for (const g of geometry) g.dispose()
    for (const material of materials) material.dispose()
    result.traverse((o) => {
      if (o instanceof InstancedMesh) o.dispose()
    })
  }
}
