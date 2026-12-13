import { createEnvironment } from '../src/index.ts'
import { view } from './view.ts'
const app = view()
const { scene, camera, renderer, controls, status } = app
camera.position.set(0, 2.38, 8.7)
controls.target.set(0, 1.63, -2.1)
controls.minDistance = 2
controls.maxDistance = 20
controls.update()

const env = createEnvironment({
  seed: 42,
  preset: 'autumn',
  quality: 'balanced',
  camera,
  wind: { direction: [1, 0], strength: 1 },
  forest: { count: 40, mix: { autumn: 7, rust: 2, faded: 1 } },
})
scene.add(env.group)
renderer.setAnimationLoop((ms) => {
  env.update(ms / 1000)
  const { triangles, calls } = env.render(renderer, scene, camera)
  status.value = triangles.toLocaleString() + ' triangles · ' + calls + ' draws'
})
window.addEventListener(
  'pagehide',
  () => {
    env.dispose()
    app.dispose()
  },
  { once: true },
)
