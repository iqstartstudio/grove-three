import { Color } from 'three'
import { createTree, createBush, createField } from '../src/index.ts'
import { view } from './view.ts'
const app = view()
const { scene, camera, renderer, controls, status } = app
scene.background = new Color('#eaf3f0')
camera.position.set(0, 4, 13)
controls.target.set(0, 4, 0)
controls.minDistance = 3
controls.maxDistance = 75
controls.update()
const air = createField({ direction: [1, 0], strength: 1 })
const oak = createTree('oak', { seed: 3, height: 8, girth: 1.9, lod: 'auto' })
const hedge = createBush('shrubDry', { seed: 2 })
hedge.position.set(-2, 0, 1)
scene.add(oak, hedge)
renderer.setAnimationLoop((ms) => {
  oak.update(air, ms / 1000, camera)
  hedge.update(air, ms / 1000)
  renderer.render(scene, camera)
  status.value = 'Zoom to change detail · ' + oak.currentLOD()
})
window.addEventListener(
  'pagehide',
  () => {
    oak.dispose()
    hedge.dispose()
    app.dispose()
  },
  { once: true },
)
