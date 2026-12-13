import { createPlayback } from './playback.ts'
import { createMeadowStage } from './meadow/stage.ts'
import { palettes } from './tree/bark.ts'
import { RAMPS, rampNames } from './tree/leafTextures.ts'
import type { Bark, RampName } from './tree/species.ts'
import { growSkeleton } from './tree/grow.ts'
import { catalog } from './catalog.ts'
import { createSheet } from './sheet.ts'
import { getSpecies } from './tree/species.ts'
import { createViewer, type View } from './viewer'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const main = document.querySelector('main')!
const lab = document.querySelector<HTMLButtonElement>('#lab')!
const back = document.querySelector<HTMLButtonElement>('#back')!
const compareButton = document.querySelector<HTMLButtonElement>('#reference')!
const settings = document.querySelector('form')!
const expand = document.querySelector('#expand')!
const reference = document.querySelector('dialog')!
const input = (id: string) => document.getElementById(id) as HTMLInputElement
const views = document.querySelectorAll<HTMLButtonElement>('[data-view]')
const primitives = document.querySelector('#primitives')!
const calls = document.querySelector('#calls')!
const unit = document.querySelector('#unit')!

function showSettings(show: boolean) {
  expand.setAttribute('aria-expanded', String(show))
  settings.hidden = !show
}
const small = matchMedia('(max-width:980px),(max-height:630px)')
showSettings(!small.matches)
small.addEventListener('change', () => showSettings(!small.matches))
expand.addEventListener('click', () => showSettings(Boolean(settings.hidden)))
document.querySelector('#close')!.addEventListener('click', () => reference.close())
reference.addEventListener('click', (event) => {
  const r = reference.getBoundingClientRect()
  if (
    event.clientX < r.left ||
    event.clientX > r.right ||
    event.clientY < r.top ||
    event.clientY > r.bottom
  )
    reference.close()
})

const species = document.querySelector<HTMLSelectElement>('#species')!
for (const { id, name } of catalog) species.add(new Option(name, id, id === 'oak', id === 'oak'))

function start() {
  const seed = input('seed'),
    step = input('step'),
    play = document.querySelector<HTMLButtonElement>('#play')!
  const profile = document.querySelector<HTMLSelectElement>('#profile')!
  const mode = document.querySelector<HTMLSelectElement>('#mode')!
  const bark = document.querySelector<HTMLSelectElement>('#bark')!
  const girth = input('girth'),
    sun = input('sun')
  const ramp = document.querySelector<HTMLSelectElement>('#ramp')!
  for (const id of rampNames) ramp.add(new Option(id[0].toUpperCase() + id.slice(1), id))
  const size = input('size')
  let tree = growSkeleton('oak', { profile: 'source' })
  const viewer = createViewer(canvas, tree, (tris, count, lines) => {
    primitives.textContent =
      mode.value === 'wire'
        ? lines.toLocaleString('en-US') + ' lines'
        : tris.toLocaleString('en-US') + ' triangles'
    calls.textContent = String(count)
    unit.textContent = count === 1 ? 'draw call' : 'draw calls'
  })
  const playback = createPlayback(viewer.wind)
  let timer = 0
  function stop() {
    window.clearInterval(timer)
    timer = 0
    play.title = 'Play growth'
    play.setAttribute('aria-label', play.title)
    play.querySelector('path')!.setAttribute('d', 'M7 4L20 12L7 20Z')
  }
  const sheet = createSheet(inspect)
  const meadow = createMeadowStage()
  const home = document.querySelector<HTMLButtonElement>('#home')!
  home.onclick = () => {
    stop()
    input('spin').checked = false
    sync()
    playback.show(false)
    sheet.hide()
    main.hidden = true
    home.hidden = back.hidden = compareButton.hidden = true
    lab.hidden = false
    meadow.show(true)
  }
  let loadingSpecimen = false
  function inspect(id?: string) {
    meadow.show(false)
    home.hidden = false
    sheet.hide()
    main.hidden = false
    lab.hidden = true
    back.hidden = compareButton.hidden = false
    if (id) {
      loadingSpecimen = true
      settings.reset()
      loadingSpecimen = false
      species.value = id
      restoreScene()
      showSettings(!small.matches)
    }
    playback.show(true)
    viewer.resize()
    if (id) viewer.fit('orbit')
    back.focus({ preventScroll: true })
  }
  lab.onclick = () => inspect()
  back.onclick = () => {
    stop()
    input('spin').checked = false
    sync()
    playback.show(false)
    main.hidden = true
    back.hidden = compareButton.hidden = true
    lab.hidden = false
    sheet.show()
  }
  compareButton.onclick = () => {
    stop()
    playback.show(false)
    const entry = catalog[species.selectedIndex]
    reference.classList.toggle('shrub-reference', !!getSpecies(tree.species).stems)
    document.querySelector('#ref-title')!.textContent = entry.name
    const original = document.querySelector<HTMLImageElement>('#original')!
    original.src = entry.image
    original.alt = 'Original seed-zero ' + entry.name
    document.querySelector<HTMLImageElement>('#projection')!.src = viewer.portrait()
    document.querySelector('#portrait figcaption')!.textContent = 'Current 3D · Seed ' + tree.seed
    document.querySelector('.counts')!.textContent =
      'Original seed 0   /   ' +
      profile.selectedOptions[0].text +
      ' · Step ' +
      step.value +
      ' of ' +
      tree.steps
    reference.showModal()
  }
  reference.addEventListener('close', () => playback.show(true))
  function select(view: View) {
    for (const button of views) button.setAttribute('aria-pressed', String(button.dataset.view === view))
  }
  function sync() {
    if (input('spin').checked) select('orbit')
    input('remaining').disabled = !input('points').checked
    const progress = step.valueAsNumber
    const sp = getSpecies(tree.species)
    const selected = bark.value as Bark
    const natural = girth.valueAsNumber === (sp.girth ?? 1)
    const full = mode.value === 'tree'
    const solid = full || mode.value === 'bark'
    for (const control of [size, ramp, input('rim'), input('core')]) control.disabled = !full
    const color = ramp.value as RampName
    document
      .querySelectorAll<HTMLElement>('#leafPalette span')
      .forEach((el, i) => (el.style.backgroundColor = RAMPS[color][i]))
    document.querySelector('#size-value')!.textContent = size.value + '%'
    girth.disabled = !!sp.stems || mode.value === 'skeleton'
    for (const control of [sun, bark, input('details'), input('shadows')]) control.disabled = !solid
    document.querySelectorAll<HTMLElement>('#swatches span').forEach((el, i) => {
      el.style.backgroundColor = palettes[selected][i]
    })
    for (const el of [sun, girth, size]) {
      el.style.setProperty(
        '--pct',
        (100 * (el.valueAsNumber - Number(el.min))) / (Number(el.max) - Number(el.min)) + '%',
      )
    }
    document.querySelector('#sun-value')!.textContent = sun.value + '°'
    document.querySelector('#girth-value')!.textContent = sp.stems
      ? 'Stems'
      : natural && sp.girth === undefined
        ? 'Natural'
        : girth.valueAsNumber.toFixed(1) + '×'
    const counts = viewer.apply({
      mode: mode.value as 'tree' | 'bark' | 'wire' | 'skeleton',
      ramp: color,
      scale: size.valueAsNumber / 100,
      rim: input('rim').checked,
      core: input('core').checked,
      sun: sun.valueAsNumber,
      bark: selected,
      girth: sp.stems || natural ? undefined : girth.valueAsNumber,
      details: input('details').checked,
      shadows: input('shadows').checked,
      points: input('points').checked,
      branches: input('branches').checked,
      envelope: input('envelope').checked,
      pivots: input('pivots').checked,
      grid: input('grid').checked,
      spin: input('spin').checked,
      step: progress,
      remaining: input('remaining').checked,
    })
    document.querySelector<HTMLElement>('.scale')!.hidden = !input('grid').checked
    document.querySelector('#progress')!.textContent = progress + ' / ' + tree.steps
    step.style.setProperty('--pct', (100 * progress) / Math.max(tree.steps, 1) + '%')
    document.querySelector('#branchCount')!.textContent = counts.branches.toLocaleString('en-US')
    document.querySelector('#leafCount')!.textContent = counts.twigs.toLocaleString('en-US')
    document.querySelector('#cardCount')!.textContent = counts.cards.toLocaleString('en-US')
    document.querySelector('#pathCount')!.textContent = counts.paths.toLocaleString('en-US')
    document.querySelector('#rootCount')!.textContent = String(counts.roots)
    document.querySelector('#pointCount')!.textContent = counts.points.toLocaleString('en-US')
    document.querySelector('#clusterCount')!.textContent = counts.pivots.toLocaleString('en-US')
  }
  function restoreSpecies() {
    const sp = getSpecies(tree.species)
    bark.value = sp.bark
    ramp.value = sp.leaf
    girth.value = String(sp.girth ?? 1)
  }
  function describe() {
    playback.configure(tree.species)
    const sp = getSpecies(tree.species)
    const shape = sp.stems
      ? sp.stems + ' stems'
      : sp.tiers
        ? sp.tiers + ' tiers'
        : sp.shape === 'cone'
          ? 'Cone'
          : 'Dome'
    document.querySelector('#title')!.textContent = species.selectedOptions[0].text
    document.querySelector('#summary')!.textContent =
      shape + '  ·  ' + tree.height + ' m  ·  Seed ' + tree.seed
    step.max = String(tree.steps)
    step.value = step.max
    input('minus').disabled = tree.seed === 0
    input('plus').disabled = tree.seed === 4294967295
    sync()
  }
  function regenerate() {
    stop()
    if (!seed.checkValidity()) seed.value = String(tree.seed)
    const variant = profile.value === 'source' ? 'source' : 'balanced'
    if (species.value !== tree.species || seed.valueAsNumber !== tree.seed || tree.profile !== variant) {
      const changed = tree.species !== species.value
      tree = growSkeleton(species.value, { seed: seed.valueAsNumber, profile: variant })
      if (changed) restoreSpecies()
      viewer.replace(tree)
    }
    describe()
  }
  function setView(view: View) {
    input('spin').checked = false
    sync()
    viewer.fit(view)
    select(view)
  }
  play.addEventListener('click', () => {
    if (timer) {
      stop()
      return
    }
    if (step.valueAsNumber === tree.steps) step.value = '0'
    sync()
    play.title = 'Pause growth'
    play.setAttribute('aria-label', play.title)
    play.querySelector('path')!.setAttribute('d', 'M6 4H10V20H6Z M14 4H18V20H14Z')
    timer = window.setInterval(
      () => {
        step.stepUp()
        sync()
        if (step.valueAsNumber >= tree.steps) stop()
      },
      Math.min(85, 9500 / tree.steps),
    )
  })
  step.addEventListener('input', () => {
    stop()
    sync()
  })
  settings.addEventListener('submit', (event) => {
    event.preventDefault()
    regenerate()
  })
  for (const el of [girth, sun, size]) el.addEventListener('input', sync)
  settings.addEventListener('change', (e) => {
    if (e.target === seed || e.target === species || e.target === profile) regenerate()
    else sync()
  })
  input('plus').onclick = () => {
    seed.stepUp()
    regenerate()
  }
  input('minus').onclick = () => {
    seed.stepDown()
    regenerate()
  }
  function restoreScene() {
    regenerate()
    restoreSpecies()
    for (const section of document.querySelectorAll('details')) section.open = false
    setView('orbit')
    document.querySelector('aside')!.scrollTop = 0
  }
  settings.addEventListener('reset', () => {
    if (!loadingSpecimen)
      requestAnimationFrame(() => {
        playback.reset()
        restoreScene()
      })
  })
  viewer.onInteraction(() => {
    if (small.matches) showSettings(false)
    select('orbit')
  })
  for (const button of views) button.addEventListener('click', () => setView(button.dataset.view as View))
  document.querySelector('#fit')!.addEventListener('click', () => {
    viewer.fit()
    select('orbit')
  })
  restoreSpecies()
  describe()
  home.click()
  function dispose() {
    meadow.dispose()
    playback.show(false)
    stop()
    sheet.dispose()
    viewer.dispose()
  }
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) dispose()
  })
  if (import.meta.hot) import.meta.hot.dispose(dispose)
}
if (canvas.getContext('webgl2', { antialias: true, alpha: true })) start()
else {
  document.querySelector<HTMLElement>('#meadow')!.hidden = true
  document.querySelector<HTMLElement>('#sheet')!.hidden = true
  main.hidden = false
  lab.hidden = true
  document.querySelector<HTMLElement>('[role=alert]')!.hidden = false
  for (const el of document.querySelectorAll<HTMLElement>('aside,.camera,.metrics,.scale'))
    el.style.display = 'none'
}
