import { Scene, PerspectiveCamera, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

export function view() {
  const scene = new Scene()
  const camera = new PerspectiveCamera(48, 1, 0.04, 185)
  const renderer = new WebGLRenderer({ antialias: false })
  document.body.append(renderer.domElement)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  controls.maxPolarAngle = Math.PI * 0.49
  const status = document.querySelector('output')!
  const resize = () => {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(innerWidth, innerHeight)
  }
  window.addEventListener('resize', resize)
  resize()
  return {
    scene,
    camera,
    controls,
    renderer,
    status,
    dispose() {
      renderer.setAnimationLoop(null)
      window.removeEventListener('resize', resize)
      controls.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
