import { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createField, period } from '../wind.ts'
import { createEnvironment, presetEffects } from './environment.ts'
import { defaults, type Effects } from './finish.ts'
import { exportGLB } from '../export.ts'
export function createMeadowStage() {
  const el = (id: string) => document.getElementById(id)!
  const input = (id: string) => el(id) as HTMLInputElement
  const panel = el('fieldPanel')
  const root = el('meadow')
  const canvas = el('landscape') as HTMLCanvasElement
  // MSAA runs on the offscreen scene. The final pass covers every pixel.
  const renderer = new WebGLRenderer({ canvas, antialias: false })
  const camera = new PerspectiveCamera(48, 1, 0.04, 185)
  const scene = new Scene()
  const controls = new OrbitControls(camera, canvas)
  controls.minDistance = 1.1
  controls.maxDistance = 20
  controls.minPolarAngle = 0.03
  controls.maxPolarAngle = Math.PI * 0.485
  controls.enablePan = false
  const count = input('density'),
    seed = input('landSeed'),
    path = input('track'),
    bushes = input('bushes')
  const flowers = input('flowers'),
    strength = input('breeze'),
    heading = input('direction')
  const play = el('fieldPlay'),
    slider = input('fieldTime')
  const cameras = root.querySelectorAll<HTMLButtonElement>('[data-shot]')
  const season = input('season'),
    quality = input('quality'),
    stand = input('stand')
  const fx: Effects = { ...defaults }
  let wind = createField()
  function build() {
    const env = createEnvironment({
      seed: seed.valueAsNumber,
      skySeed: 42,
      path: path.checked,
      shrubs: bushes.checked,
      preset: season.value === 'autumn' ? 'autumn' : 'summer',
      quality: quality.value === 'low' ? 'low' : quality.value === 'balanced' ? 'balanced' : 'high',
      forest: { count: +stand.value },
      grassCount: +count.value,
    })
    scene.add(env)
    env.setWind(wind)
    return env
  }
  let model = build()
  let view = 'trail',
    frame = 0,
    last = 0,
    t = 4.1,
    playing = !matchMedia('(prefers-reduced-motion:reduce)').matches
  let running = false
  function request() {
    if (running && !frame) frame = requestAnimationFrame(render)
  }
  function draw() {
    Object.assign(model.fx, fx)
    model.update(t, camera, flowers.checked)
    const { triangles, calls } = model.render(renderer, scene, camera)
    const levels = { full: 0, reduced: 0, impostor: 0 }
    for (const plant of model.plants) levels[plant.currentLOD()]++
    el('levelStats').textContent =
      levels.full + ' full · ' + levels.reduced + ' reduced · ' + levels.impostor + ' far'
    el('drawStats').textContent = triangles.toLocaleString('en-US') + ' triangles · ' + calls + ' calls'
  }
  function progress(i: HTMLInputElement) {
    i.style.setProperty(
      '--pct',
      ((i.valueAsNumber - Number(i.min)) / (Number(i.max) - Number(i.min))) * 100 + '%',
    )
  }
  function render(now: number) {
    frame = 0
    if (!running) return
    if (playing && wind.strength > 0) {
      if (last) t = (t + (now - last) * 0.001) % period
      last = now
      request()
    }
    slider.value = t.toFixed(2)
    el('fieldSeconds').textContent = t.toFixed(2) + ' s'
    progress(slider)
    draw()
  }
  function highlight() {
    for (const btn of cameras) btn.setAttribute('aria-pressed', String(btn.dataset.shot === view))
  }
  function pose(name: string) {
    view = name
    const portrait = camera.aspect < 1
    if (view === 'trail') {
      camera.position.set(portrait ? 0.28 : 0, portrait ? 2.8 : 2.38, portrait ? 9.4 : 8.7)
      controls.target.set(portrait ? -0.65 : 0, portrait ? 1 : 1.63, -2.1)
    } else if (view === 'low') {
      camera.position.set(0.08, model.ground.heightAt(0.08, 4.5)! + 0.52, 4.5)
      controls.target.set(-0.72, 0.55, 0.2)
    } else if (view === 'fence') {
      camera.position.set(-1.35, 1.3, 3.97)
      controls.target.set(2.34, 0.88, portrait ? 2.04 : 0.48)
    } else {
      camera.position.set(0, portrait ? 17 : 13.8, 1.5)
      controls.target.set(0, 0, -1)
    }
    controls.update()
    highlight()
    request()
  }
  let width = 0,
    height = 0
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h || (width === w && height === h)) return
    width = w
    height = h
    camera.aspect = w / h
    camera.fov = w < h ? 62 : 48
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(
      quality.value !== 'high' ? Math.min(1, 1080 / h) : Math.min(1.5, Math.max(1, window.devicePixelRatio)),
    )
    renderer.setSize(w, h, false)
    if (view) pose(view)
    request()
  }
  controls.addEventListener('start', () => {
    view = ''
    highlight()
  })
  controls.addEventListener('change', () => {
    const floor = model.ground.heightAt(camera.position.x, camera.position.z)
    if (floor !== undefined) camera.position.y = Math.max(camera.position.y, floor + 0.2)
    request()
  })
  for (const btn of cameras) btn.onclick = () => pose(btn.dataset.shot!)
  function rebuild() {
    if (!seed.checkValidity() || seed.value === '') {
      seed.value = String(model.ground.seed)
      return
    }
    model.dispose()
    model = build()
    el('landTitle').textContent =
      (model.autumn ? 'Autumn' : 'Hillside') + (+stand.value ? ' grove' : ' meadow')
    if (view) pose(view)
    request()
  }
  seed.onchange = path.onchange = bushes.onchange = stand.onchange = season.onchange = rebuild
  quality.onchange = () => {
    const low = quality.value === 'low'
    Object.assign(fx, presetEffects(low ? 'low' : quality.value === 'balanced' ? 'balanced' : 'high'))
    for (const key of Object.keys(fx) as (keyof Effects)[]) input('fx-' + key).checked = fx[key]
    count.value = low ? '16000' : '50000'
    width = 0
    resize()
    rebuild()
  }
  const save = el('exportTree') as HTMLButtonElement
  save.onclick = async () => {
    save.disabled = true
    save.textContent = 'Preparing tree…'
    const tree = model.plants[0]
    try {
      const glb = await exportGLB(tree)
      const link = document.createElement('a')
      link.download = tree.species + '-' + tree.seed + '.glb'
      link.href = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }))
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      save.textContent = 'Export tree · GLB'
    } catch (error) {
      console.error(error)
      save.textContent = 'Export failed · Retry'
    } finally {
      save.disabled = false
    }
  }
  seed.onkeydown = (e) => {
    if (e.key === 'Enter') seed.blur()
  }
  el('newSeed').onclick = () => {
    seed.value = String((model.ground.seed + 1) % 10000)
    rebuild()
  }
  count.onchange = () => {
    model.setCount(+count.value)
    request()
  }
  flowers.onchange = request
  for (const key of Object.keys(fx) as (keyof Effects)[]) {
    const checkbox = input('fx-' + key)
    checkbox.checked = fx[key]
    checkbox.onchange = () => {
      fx[key] = checkbox.checked
      request()
    }
  }
  function labelPlay() {
    const active = playing && wind.strength > 0
    play.title = active ? 'Pause meadow wind' : 'Play meadow wind'
    play.setAttribute('aria-label', play.title)
    play
      .querySelector('path')!
      .setAttribute('d', active ? 'M6 4H10V20H6Z M14 4H18V20H14Z' : 'M7 4L20 12L7 20Z')
  }
  function applyWind() {
    const a = (heading.valueAsNumber * Math.PI) / 180
    wind = createField({
      direction: [Math.cos(a), Math.sin(a)],
      strength: strength.valueAsNumber / 100,
      shed: false,
    })
    model.setWind(wind)
    el('windPercent').textContent = strength.value + '%'
    el('windAngle').textContent = heading.value + '°'
    progress(strength)
    progress(heading)
    last = 0
    labelPlay()
    request()
  }
  strength.oninput = heading.oninput = applyWind
  slider.oninput = () => {
    t = slider.valueAsNumber
    playing = false
    labelPlay()
    request()
  }
  play.onclick = () => {
    playing = !playing
    if (!wind.strength) {
      strength.value = '100'
      playing = true
      applyWind()
    }
    last = 0
    labelPlay()
    request()
  }
  el('fieldGust').onclick = () => {
    if (!wind.strength) {
      strength.value = '100'
      applyWind()
    }
    last = 0
    t = 7.85
    request()
  }
  const compact = matchMedia('(max-width:980px),(max-height:690px)')
  function showPanel(on: boolean) {
    panel.hidden = !on
    el('fieldToggle').setAttribute('aria-expanded', String(on))
  }
  el('fieldToggle').onclick = () => showPanel(Boolean(panel.hidden))
  const adapt = () => showPanel(false)
  compact.addEventListener('change', adapt)
  canvas.addEventListener('pointerdown', () => {
    if (compact.matches) showPanel(false)
  })
  adapt()
  applyWind()
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  return {
    show(on: boolean) {
      running = on
      root.hidden = !on
      last = 0
      if (on) {
        resize()
        request()
      } else {
        cancelAnimationFrame(frame)
        frame = 0
      }
    },
    dispose() {
      running = false
      observer.disconnect()
      compact.removeEventListener('change', adapt)
      cancelAnimationFrame(frame)
      controls.dispose()
      model.dispose()
      renderer.dispose()
    },
  }
}
