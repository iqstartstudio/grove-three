import { WebGLRenderer } from 'three'
import { catalog } from './catalog.ts'
import { sheetModel, frameFor } from './sheetModel.ts'

type Mode = 'models' | 'originals' | 'compare'
const angles = { front: [0, 0], side: [Math.PI / 2, 0], top: [0, Math.PI / 2 - 0.0001] }
type Angle = keyof typeof angles

/** All cells share a context. Retain the last frame so we can fill cells
 * progressively without redrawing the earlier models as each tree grows. */
export function createSheet(open: (id: string) => void) {
  const sheet = document.querySelector<HTMLElement>('#sheet')!
  const grid = document.querySelector<HTMLElement>('#plates')!
  const canvas = document.querySelector<HTMLCanvasElement>('#sheet-canvas')!
  const status = document.querySelector<HTMLElement>('#sheetStatus')!
  const tips = document.querySelector<HTMLElement>('#tips')!
  const overview = document.querySelector<HTMLButtonElement>('#overview')!
  const renderer = new WebGLRenderer({ canvas, alpha: true, preserveDrawingBuffer: true })
  // Clear before the first scene render, including the space between viewports.
  renderer.setClearColor(0x000000, 0)
  renderer.autoClear = false
  const limit = Math.min(8192, renderer.capabilities.maxTextureSize)
  const cells = catalog.map(({ id, number, name, image }) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'specimen'
    button.dataset.id = id
    button.setAttribute('aria-label', 'Inspect ' + name)
    button.innerHTML = `<span class="serial">${number}</span>
  <span class="stages">
    <span class="stage source-stage"><img alt="" draggable="false"/><span>Original</span></span>
    <span class="stage model-stage"><span>3D</span></span>
  </span>
  <span class="caption">${name}<svg viewBox="0 0 24 24"><path d="M5 19 19 5M6 5h13v13"/></svg></span>`
    const source = button.querySelector<HTMLElement>('.source-stage')!
    const img = source.querySelector('img')!
    img.src = image
    const stage = button.querySelector<HTMLElement>('.model-stage')!
    grid.appendChild(button)
    return {
      id,
      button,
      source,
      img,
      stage,
      angle: '',
      model: null as ReturnType<typeof sheetModel> | null,
    }
  })
  let mode: Mode = 'models'
  let yaw = 0,
    pitch = 0,
    ready = 0
  let frame = 0,
    buildFrame = 0,
    disposed = false
  let geometryKey = '',
    rotating = false
  let previousFocus: HTMLButtonElement | undefined
  function drawCell(cell: (typeof cells)[number], bounds: DOMRect) {
    if (!cell.model || mode === 'originals') return
    const angle = yaw + '|' + pitch
    if (cell.angle === angle) return
    const box = cell.stage.getBoundingClientRect()
    if (!box.width || !box.height) return
    // Defer offscreen cells while dragging. Finish them once on release.
    if (rotating && (box.top > innerHeight || box.bottom < sheet.offsetTop)) return
    const x = box.left - bounds.left,
      y = bounds.bottom - box.bottom
    renderer.setViewport(x, y, box.width, box.height)
    renderer.setScissor(x, y, box.width, box.height)
    renderer.clear()
    cell.model.project(box.width, box.height, yaw, pitch)
    renderer.render(cell.model.scene, cell.model.camera)
    cell.angle = angle
  }
  function layout() {
    frame = 0
    if (disposed || sheet.hidden) return
    const bounds = grid.getBoundingClientRect()
    const { width, height } = bounds
    if (!width || !height) return
    const key = [
      width,
      height,
      mode,
      sheet.classList.contains('compact'),
      cells[0].stage.clientHeight,
    ].join('|')
    if (mode !== 'models' && key !== geometryKey) {
      for (const { source, img } of cells) {
        const box = source.getBoundingClientRect()
        const { left, top, pixels } = frameFor(box.width, box.height)
        Object.assign(img.style, {
          left: left + 'px',
          top: top + 'px',
          width: 720 * pixels + 'px',
          height: 1280 * pixels + 'px',
        })
      }
    }
    if (mode === 'originals') {
      geometryKey = key
      return
    }
    const ratio = Math.min(2, limit / width, limit / height, Math.sqrt(5_000_000 / (width * height)))
    if (
      renderer.getPixelRatio() !== ratio ||
      canvas.width !== Math.floor(width * ratio) ||
      canvas.height !== Math.floor(height * ratio)
    ) {
      renderer.setDrawingBufferSize(width, height, ratio)
    }
    if (key !== geometryKey) {
      geometryKey = key
      renderer.setScissorTest(false)
      renderer.clear()
      renderer.setScissorTest(true)
      for (const cell of cells) cell.angle = ''
    }
    for (const cell of cells) drawCell(cell, bounds)
  }
  function invalidate() {
    if (!frame && !disposed && !sheet.hidden) frame = requestAnimationFrame(layout)
  }
  function buildNext() {
    buildFrame = 0
    if (sheet.hidden || disposed || mode === 'originals' || ready === cells.length) return
    const cell = cells[ready]
    cell.model = sheetModel(cell.id)
    drawCell(cell, grid.getBoundingClientRect())
    cell.button.classList.add('ready')
    ready++
    status.textContent =
      ready === cells.length ? '16 models · Three.js' : 'Growing ' + ready + ' / ' + cells.length
    if (ready === cells.length) grid.setAttribute('aria-busy', 'false')
    else buildFrame = requestAnimationFrame(buildNext)
  }
  function resume() {
    invalidate()
    if (!buildFrame && ready < cells.length) buildFrame = requestAnimationFrame(buildNext)
  }
  const angleButtons = sheet.querySelectorAll<HTMLButtonElement>('button[data-angle]')
  function indicate(angle?: Angle) {
    for (const el of angleButtons) el.setAttribute('aria-pressed', String(el.dataset.angle === angle))
    sheet.classList.toggle('overhead', pitch > 0.5)
  }
  function preset(angle: Angle) {
    ;[yaw, pitch] = angles[angle]
    indicate(angle)
    invalidate()
  }
  for (const button of angleButtons) button.onclick = () => preset(button.dataset.angle as Angle)
  const modes = sheet.querySelectorAll<HTMLButtonElement>('button[data-mode]')
  for (const button of modes)
    button.onclick = () => {
      mode = button.dataset.mode as Mode
      sheet.dataset.mode = mode
      for (const other of modes) other.setAttribute('aria-pressed', String(button === other))
      tips.textContent =
        mode === 'originals'
          ? 'Original Canvas 2D renders · Select a species to inspect'
          : mode === 'compare'
            ? 'Original on the left · Drag to rotate the 3D models'
            : 'Drag to rotate all models · Select a species to inspect'
      if (mode === 'compare') preset('front')
      sheet.scrollTop = 0
      resume()
    }
  overview.onclick = () => {
    const fit = sheet.classList.toggle('compact')
    overview.setAttribute('aria-pressed', String(fit))
    overview.querySelector('span')!.textContent = fit ? 'Enlarge' : 'Fit all'
    overview.title = fit ? 'Show larger specimens' : 'Fit the full sheet on screen'
    sheet.scrollTop = 0
    invalidate()
  }
  for (const cell of cells) {
    let drag: { x: number; y: number; yaw: number; pitch: number; id: number } | undefined
    let moved = false
    const { button } = cell
    button.onpointerdown = (e) => {
      moved = false
      if (mode === 'originals' || !e.isPrimary || e.button !== 0) return
      drag = { x: e.clientX, y: e.clientY, yaw, pitch, id: e.pointerId }
      button.setPointerCapture(e.pointerId)
    }
    button.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId) return
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y
      if (!moved && Math.hypot(dx, dy) < 5) return
      moved = rotating = true
      yaw = drag.yaw - dx * 0.013
      pitch = Math.max(0, Math.min(Math.PI / 2 - 0.0001, drag.pitch + dy * 0.009))
      indicate()
      invalidate()
    }
    button.onlostpointercapture = () => {
      drag = undefined
      rotating = false
      if (moved) invalidate()
    }
    button.onclick = (e) => {
      if (moved && e.detail !== 0) return
      previousFocus = button
      open(cell.id)
    }
  }
  const observer = new ResizeObserver(invalidate)
  observer.observe(grid)
  function restore() {
    geometryKey = ''
    invalidate()
  }
  canvas.addEventListener('webglcontextrestored', restore)
  resume()
  return {
    show() {
      sheet.hidden = false
      previousFocus?.focus({ preventScroll: true })
      resume()
    },
    hide() {
      sheet.hidden = true
    },
    dispose() {
      disposed = true
      observer.disconnect()
      canvas.removeEventListener('webglcontextrestored', restore)
      cancelAnimationFrame(frame)
      cancelAnimationFrame(buildFrame)
      for (const cell of cells) cell.model?.dispose()
      renderer.dispose()
    },
  }
}
