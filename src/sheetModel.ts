import { OrthographicCamera, Scene, Vector3 } from 'three'
import { growSkeleton } from './tree/grow.ts'
import { createFoliage } from './tree/foliage.ts'
import { createWood } from './tree/wood.ts'
import { getSpecies } from './tree/species.ts'

/** Keep the trunk baseline and source pixels aligned between both halves.
 * Reserve space for roots and for the far rim when the crown is tilted. */
export function frameFor(width: number, height: number) {
  const pixels = Math.min(width / 780, height / 1110)
  const spanY = height / pixels
  const spanX = width / pixels
  const center = 513
  return {
    pixels,
    spanY,
    spanX,
    center,
    left: width / 2 - 337 * pixels,
    top: height / 2 - (1066 - center) * pixels,
  }
}
export function sheetModel(id: string) {
  const tree = growSkeleton(id, { seed: 0, profile: 'source' })
  const wood = createWood(tree),
    foliage = createFoliage(tree)
  const sun = new Vector3(-0.55, 0.7, 0.55).normalize()
  wood.apply({
    bark: getSpecies(id).bark,
    sun,
    step: tree.steps,
    details: true,
    wireframe: false,
    canopyShade: 1,
  })
  const scene = new Scene()
  scene.add(wood.mesh, foliage.mesh)
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 80)
  const target = new Vector3()
  const m = tree.metres
  return {
    scene,
    camera,
    project(width: number, height: number, yaw: number, pitch: number) {
      const { spanX, spanY, center } = frameFor(width, height)
      const halfX = spanX * m * 0.5,
        halfY = spanY * m * 0.5
      Object.assign(camera, { left: -halfX, right: halfX, top: halfY, bottom: -halfY })
      camera.updateProjectionMatrix()
      target.set(0, center * m, 0)
      camera.position.setFromSphericalCoords(30, Math.PI / 2 - pitch, yaw).add(target)
      camera.lookAt(target)
      camera.updateMatrixWorld()
    },
    dispose() {
      wood.dispose()
      foliage.dispose()
      scene.clear()
    },
  }
}
