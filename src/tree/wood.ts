import { treeWind } from '../wind.ts'
import { Mesh, Vector3, ShaderMaterial, DoubleSide } from 'three'
import { createBarkMaterial, setPalette } from './bark.ts'
import type { Skeleton } from './grow.ts'
import { getSpecies, type Bark } from './species.ts'
import { buildWoodGeometry } from './woodGeometry.ts'

export type WoodSettings = {
  bark: Bark
  girth?: number
  details: boolean
  wireframe: boolean
  sun: Vector3
  step: number
  canopyShade?: number
}

/** One drawable with matching colour and shadow passes. No renderer or DOM dependency. */
export function createWood(tree: Skeleton, wind = treeWind(tree)) {
  const species = getSpecies(tree.species)
  let girth = species.girth
  let wood = buildWoodGeometry(tree, girth)
  const material = createBarkMaterial(species.bark, tree.seed, wind)
  const mesh = new Mesh(wood.geometry, material)
  mesh.name = tree.species + ' ' + tree.seed + ' wood'
  mesh.castShadow = true
  const shadow = new ShaderMaterial({
    name: 'Grove • moving wood shadow',
    side: DoubleSide,
    uniforms: wind.uniforms,
    vertexShader: material.vertexShader,
    fragmentShader: `
      #include <packing>
      void main(){gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}
    `,
  })
  mesh.customDepthMaterial = shadow
  return {
    mesh,
    wind,
    get pathCount() {
      return wood.pathCount
    },
    get rootCount() {
      return wood.rootCount
    },
    apply(settings: WoodSettings) {
      const requested = settings.girth ?? species.girth
      if (girth !== requested) {
        const newWood = buildWoodGeometry(tree, requested)
        wood.geometry.dispose()
        wood = newWood
        mesh.geometry = wood.geometry
        girth = requested
      }
      setPalette(material, settings.bark)
      material.wireframe = settings.wireframe
      material.uniforms.details.value = settings.details
      material.uniforms.sun.value.copy(settings.sun).normalize()
      material.uniforms.canopyShade.value = settings.canopyShade ?? 0
      wood.reveal(settings.step)
    },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
      shadow.dispose()
    },
  }
}
