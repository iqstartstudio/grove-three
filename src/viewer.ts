import {
  Mesh,
  DirectionalLight,
  ShadowMaterial,
  PCFShadowMap,
  MeshBasicMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
  Box3,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { treeWind, type WindField } from './wind.ts'
import { createWood } from './tree/wood.ts'
import { createFoliage } from './tree/foliage.ts'
import type { Bark, RampName } from './tree/species.ts'
import type { Skeleton } from './tree/grow.ts'
import { createDebugTree } from './tree/debug'

export type View = 'orbit' | 'front' | 'top' | 'trunk'
export type Settings = {
  branches: boolean
  mode: 'tree' | 'bark' | 'wire' | 'skeleton'
  ramp: RampName
  scale: number
  rim: boolean
  core: boolean
  sun: number
  bark: Bark
  girth?: number
  details: boolean
  shadows: boolean
  points: boolean
  envelope: boolean
  pivots: boolean
  grid: boolean
  spin: boolean
  remaining: boolean
  step: number
}

function createGrid() {
  // Derivative-based line widths keep distant grid cells from flickering.
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 cell;
      void main() {
        cell = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 cell;
      void main() {
        vec2 dist = abs(fract(cell + .5) - .5) / max(fwidth(cell), vec2(.0001));
        float line = 1. - smoothstep(.0, .95, min(dist.x, dist.y));
        float fade = 1. - smoothstep(4., 13., length(cell));
        gl_FragColor = vec4(.29,.44,.39, .21 * line * fade);
      }`,
  })
  const grid = new Mesh(new PlaneGeometry(32, 32), material)
  grid.rotation.x = -Math.PI / 2
  grid.position.y = -0.002
  return grid
}

export function createViewer(
  canvas: HTMLCanvasElement,
  initial: Skeleton,
  report: (tris: number, calls: number, lines: number) => void,
) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })

  const scene = new Scene()
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const sunlight = new DirectionalLight('#fffdf4', 1)
  sunlight.castShadow = true
  sunlight.shadow.mapSize.set(2048, 2048)
  Object.assign(sunlight.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 0.1, far: 42 })
  sunlight.shadow.camera.updateProjectionMatrix()
  sunlight.shadow.bias = -0.00014
  sunlight.shadow.radius = 2.5
  const floor = new Mesh(
    new PlaneGeometry(50, 50),
    new ShadowMaterial({ opacity: 0.23, color: '#334858', depthWrite: false }),
  )
  floor.receiveShadow = true
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.003
  // Hide the parts of the roots that run under the grid, keeping the gradient background.
  const ground = new Mesh(new PlaneGeometry(50, 50), new MeshBasicMaterial({ colorWrite: false }))
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.004
  ground.renderOrder = -1
  scene.add(ground, sunlight, floor)
  let lastShadow = ''
  let currentTree = initial
  let motion = treeWind(initial)
  let wood = createWood(initial, motion)
  let foliage = createFoliage(initial, motion)
  scene.add(wood.mesh, foliage.mesh)
  let closeUp = false
  const camera = new PerspectiveCamera(31, 1, 0.05, 150)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.11
  controls.autoRotateSpeed = 0.65
  controls.minDistance = 0.4
  controls.maxDistance = 125
  controls.maxPolarAngle = Math.PI / 2 - 0.015

  const grid = createGrid()
  const centre = new Vector3()
  const shade = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 coord; void main(){coord=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 coord;void main(){float d=length(coord);gl_FragColor=vec4(.08,.19,.14,.16*pow(max(0.,1.-d),2.)+.24*exp(-d*d*250.));}`,
    }),
  )
  shade.rotation.x = -Math.PI / 2
  scene.add(grid, shade)
  let model = createDebugTree(initial, motion)
  scene.add(model.group)
  const bounds = new Box3()
  function measure() {
    model.envelope.geometry.computeBoundingBox()
    bounds.copy(model.envelope.geometry.boundingBox!).expandByPoint(new Vector3())
    bounds.getCenter(centre)
    const span = bounds.getSize(new Vector3())
    shade.scale.set(span.x * 0.55, span.z * 0.55, 1)
  }
  measure()
  const angles = {
    orbit: new Vector3(5, 3.6, 15),
    front: new Vector3(0, 0.0151, 1),
    top: new Vector3(0, 1, 0.0001),
    trunk: new Vector3(0.22, 0.25, 1),
  }
  const direction = new Vector3()
  let frame = 0,
    last = 0,
    distance = 0
  let dirty = true
  function invalidate() {
    dirty = true
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function draw(now: number) {
    frame = 0
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    controls.update(dt)
    if (dirty && canvas.clientWidth) {
      renderer.render(scene, camera)
      const info = renderer.info.render
      report(info.triangles, info.calls, info.lines)
      dirty = false
    }
    if (controls.autoRotate && !frame) frame = requestAnimationFrame(draw)
  }
  controls.addEventListener('change', invalidate)
  function fit(view?: View) {
    // Flush any residual orbit momentum before snapping to a known view.
    controls.enableDamping = false
    controls.update(0)
    controls.enableDamping = true
    if (view) direction.copy(angles[view])
    else direction.subVectors(camera.position, controls.target)
    closeUp = view === 'trunk'
    let range = distance
    controls.target.copy(centre)
    if (closeUp) {
      const fork = currentTree.nodes[currentTree.fork]
      const focus = currentTree.fork ? fork.position[1] : currentTree.height * 0.4
      controls.target.set(fork.position[0] * 0.42, focus * 0.455, 0)
      const width = canvas.clientWidth,
        height = canvas.clientHeight
      const room = Math.max(100, Math.min(height - 150, width > 980 ? width - 605 : width - 25))
      const extent = Math.max(1.5 * focus, 1.28)
      range = (extent * height) / room / (2 * Math.tan((camera.fov * Math.PI) / 360))
    }
    camera.position.copy(controls.target).addScaledVector(direction.normalize(), range)
    controls.update(0)
    invalidate()
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(Math.max(1.65, window.devicePixelRatio), 2))
    renderer.setSize(w, h, false)

    const compact = w <= 980 || h <= 576
    const offset = compact ? 0 : Math.min(54, w * 0.035)
    const bottom = h <= 576 ? 25 : w <= 700 ? -6 : 39
    camera.setViewOffset(w, h, offset, bottom, w, h)
    const availableWidth = Math.max(100, w - (compact ? 22 : 605))
    const availableHeight = Math.max(110, h - (h <= 576 ? 105 : w <= 700 ? 256 : 161))
    const span = bounds.getSize(new Vector3())
    const ratio = Math.max(span.y / availableHeight, Math.max(span.x, span.z) / availableWidth)
    const previous = distance
    distance = Math.min(
      115,
      (ratio * 1.09 * h) / (2 * Math.tan((camera.fov * Math.PI) / 360)) + span.z * 0.18,
    )
    model.resize(canvas.height, renderer.getPixelRatio())
    if (closeUp) {
      fit('trunk')
      return
    }
    if (!previous) {
      fit('orbit')
      return
    }
    if (previous)
      camera.position
        .sub(controls.target)
        .multiplyScalar(distance / previous)
        .add(controls.target)
    controls.update(0)
    invalidate()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  if (canvas.clientWidth && canvas.clientHeight) {
    resize()
    fit('orbit')
  }

  return {
    fit,
    resize,
    wind(field: WindField, time: number) {
      wood.mesh.updateWorldMatrix(true, false)
      motion.update(field, time, wood.mesh.matrixWorld)
      if (sunlight.castShadow) renderer.shadowMap.needsUpdate = true
      invalidate()
    },
    // The 2D reference spans exactly 720 by 1280 source units. Copy one
    // orthographic frame at the same scale, without disturbing orbit controls.
    portrait() {
      const m = currentTree.metres
      const camera2d = new OrthographicCamera(-337 * m, 383 * m, 1066 * m, -214 * m, 0.1, 60)
      camera2d.position.z = 20
      const excluded = [ground, floor, grid, shade, model.group]
      const visible = excluded.map((o) => o.visible)
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      const ratio = renderer.getPixelRatio()
      try {
        excluded.forEach((o) => (o.visible = false))
        renderer.setDrawingBufferSize(720, 1280, 1)
        renderer.render(scene, camera2d)
        return canvas.toDataURL()
      } finally {
        renderer.setDrawingBufferSize(w, h, ratio)
        excluded.forEach((o, index) => (o.visible = visible[index]))
        renderer.render(scene, camera)
      }
    },
    onInteraction(callback: () => void) {
      controls.addEventListener('start', () => {
        closeUp = false
        callback()
      })
    },

    replace(tree: Skeleton) {
      motion = treeWind(tree)
      const next = createDebugTree(tree, motion)
      const nextWood = createWood(tree, motion)
      currentTree = tree
      lastShadow = ''
      wood.dispose()
      wood = nextWood
      foliage.dispose()
      foliage = createFoliage(tree, motion)
      scene.add(wood.mesh, foliage.mesh)
      model.dispose()
      model = next
      scene.add(model.group)
      measure()
      resize()
      if (!closeUp) fit()
    },
    apply(settings: Settings) {
      grid.visible = settings.grid
      shade.visible = settings.branches
      model.branches.visible = settings.branches && settings.mode === 'skeleton'
      wood.mesh.visible = settings.branches && settings.mode !== 'skeleton'
      const azimuth = (settings.sun * Math.PI) / 180
      const horizontal = 0.55 * Math.SQRT2
      sunlight.position
        .set(horizontal * Math.sin(azimuth), 0.7, horizontal * Math.cos(azimuth))
        .normalize()
        .multiplyScalar(20)
      foliage.mesh.visible = settings.mode === 'tree'
      const leafCounts = foliage.apply({ ...settings, sun: sunlight.position })
      sunlight.castShadow = floor.visible =
        settings.shadows && (wood.mesh.visible || foliage.mesh.visible) && settings.mode !== 'wire'
      const canopyShade =
        foliage.mesh.visible && settings.core
          ? Math.min(1, leafCounts.cards / Math.max(1, foliage.mesh.instanceMatrix.count * 0.55))
          : 0
      wood.apply({ ...settings, canopyShade, sun: sunlight.position, wireframe: settings.mode === 'wire' })
      const shadowKey = [
        settings.sun,
        settings.girth,
        settings.step,
        sunlight.castShadow,
        wood.mesh.visible,
        foliage.mesh.visible,
        settings.scale,
      ].join('|')
      if (lastShadow !== shadowKey) {
        renderer.shadowMap.needsUpdate = true
        lastShadow = shadowKey
      }
      model.envelope.visible = settings.envelope
      model.pivots.visible = settings.pivots
      model.points.visible = settings.points
      controls.autoRotate = settings.spin
      invalidate()
      return {
        ...model.reveal(settings.step, settings.remaining),
        ...leafCounts,
        paths: wood.pathCount,
        roots: wood.rootCount,
      }
    },
    dispose() {
      observer.disconnect()
      controls.removeEventListener('change', invalidate)
      controls.dispose()
      cancelAnimationFrame(frame)
      for (const item of [grid, shade, floor, ground]) {
        item.geometry.dispose()
        item.material.dispose()
      }
      model.dispose()
      foliage.dispose()
      sunlight.dispose()
      wood.dispose()
      renderer.dispose()
    },
  }
}
