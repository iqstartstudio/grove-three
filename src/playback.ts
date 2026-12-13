import { createField, period, responseFor, type WindField } from './wind.ts'

/** Clock and scrubber drive the exact same absolute-time path. */
export function createPlayback(draw: (field: WindField, time: number) => void) {
  const get = (id: string) => document.getElementById(id)!
  const input = (id: string) => get(id) as HTMLInputElement
  const strength = input('strength'),
    heading = input('heading'),
    seek = input('seek'),
    shed = input('shed')
  const preset = get('preset') as HTMLSelectElement
  const play = get('windPlay')
  const marker = get('marker'),
    cursor = get('cursor'),
    time = get('time')
  const reduced = matchMedia('(prefers-reduced-motion:reduce)')
  let field = createField(),
    kind = responseFor('oak')
  let playing = !reduced.matches,
    visible = false,
    seconds = seek.valueAsNumber,
    frame = 0,
    last = 0
  function track(el: HTMLInputElement) {
    el.style.setProperty(
      '--pct',
      (100 * (el.valueAsNumber - Number(el.min))) / (Number(el.max) - Number(el.min)) + '%',
    )
  }
  const x = (s: number) => 2 + (208 * s) / period
  const y = (n: number) => 74 - 18 * n * field.strength
  function graph() {
    get('response').textContent = kind[0].toUpperCase() + kind.slice(1) + ' response'
    for (const key of ['fast', 'slow'] as const) {
      let d = ''
      for (let i = 0; i <= 240; i++) {
        const s = i / 10
        d += (i ? 'L' : 'M') + x(s).toFixed(2) + ' ' + y(field.sample(0, s, kind)[key]).toFixed(2)
      }
      get(key).setAttribute('d', d)
    }
  }
  function paint() {
    seek.value = seconds.toFixed(2)
    time.textContent = seconds.toFixed(2) + ' s'
    track(seek)
    const px = String(x(seconds))
    cursor.setAttribute('x1', px)
    cursor.setAttribute('x2', px)
    marker.setAttribute('cx', px)
    marker.setAttribute('cy', String(y(field.sample(0, seconds, kind).fast)))
    draw(field, seconds)
  }
  function tick(now: number) {
    frame = 0
    if (last) seconds += Math.max(0, (now - last) / 1000)
    last = now
    if (seconds >= period) {
      if (field.loop) seconds %= period
      else {
        seconds = period
        playing = false
        refresh()
      }
    }
    paint()
    if (playing && visible) frame = requestAnimationFrame(tick)
  }
  function refresh() {
    cancelAnimationFrame(frame)
    last = 0
    const active = playing && field.strength > 0
    play.title = active ? 'Pause wind' : 'Play wind'
    play.setAttribute('aria-label', play.title)
    play
      .querySelector('path')!
      .setAttribute('d', active ? 'M6 4H10V20H6Z M14 4H18V20H14Z' : 'M7 4L20 12L7 20Z')
    if (active && visible) frame = requestAnimationFrame(tick)
  }
  function configure(species?: string) {
    if (species) kind = responseFor(species)
    const a = (heading.valueAsNumber * Math.PI) / 180
    field = createField({
      preset: preset.value === 'loop' ? 'loop' : 'hillside',
      strength: strength.valueAsNumber / 100,
      direction: [Math.cos(a), Math.sin(a)],
      shed: shed.checked,
    })
    shed.disabled = kind === 'shrub'
    get('angle').textContent = heading.value + '°'
    get('force').textContent = strength.value + '%'
    track(heading)
    track(strength)
    graph()
    paint()
    refresh()
  }
  for (const el of [strength, heading, shed, preset]) el.oninput = () => configure()
  play.onclick = () => {
    if (!field.strength) {
      strength.value = '100'
      playing = true
      configure()
    } else playing = !playing
    if (playing && seconds >= period) seconds = 0
    refresh()
  }
  seek.oninput = () => {
    playing = false
    seconds = seek.valueAsNumber
    refresh()
    paint()
  }
  get('peak').onclick = () => {
    if (!field.strength) {
      strength.value = '100'
      configure()
    }
    seconds = 7.85
    refresh()
    paint()
  }
  return {
    configure,
    show(on: boolean) {
      visible = on
      refresh()
    },
    reset() {
      seconds = 4.1
      playing = !reduced.matches
    },
  }
}
