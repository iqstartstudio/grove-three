import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  Shape,
  TubeGeometry,
  Vector3,
} from 'three'

/**
 * A static scale and lighting target for the viewer, independent of the growth engine.
 * One unit represents a metre. Combine the solid parts into one vertex-coloured mesh.
 */
export function createCalibrationModel() {
  const positions: number[] = []
  const colours: number[] = []
  const red = '#e34824',
    vermilion = '#fb5b2e',
    darkRed = '#a72c1e'
  const ink = '#27343d',
    slate = '#42565a',
    gold = '#efb455',
    stone = '#9aa399'
  function part(source: BufferGeometry, colour: string, x: number, y: number, z: number) {
    const geometry = source.index ? source.toNonIndexed() : source
    const p = geometry.getAttribute('position')
    const c = new Color(colour)
    for (let i = 0; i < p.count; i++) {
      positions.push(x + p.getX(i), y + p.getY(i), z + p.getZ(i))
      colours.push(c.r, c.g, c.b)
    }
    if (geometry !== source) geometry.dispose()
    source.dispose()
  }
  function box(c: string, x: number, y: number, z: number, w: number, h: number, d: number) {
    part(new BoxGeometry(w, h, d), c, x, y, z)
  }
  function drum(c: string, x: number, y: number, z: number, r: number, h: number, top = r, n = 16) {
    part(new CylinderGeometry(top, r, h, n).rotateY(Math.PI / n), c, x, y, z)
  }

  // Cut stone pedestal with a narrow brass inlay. Its floor is exactly y=0.
  drum(ink, 0, 0.08, 0, 3.28, 0.16, 3.4, 48)
  drum(gold, 0, 0.17, 0, 3.405, 0.04, 3.405, 48)
  drum(slate, 0, 0.29, 0, 3.4, 0.2, 3.4, 48)
  drum('#658455', 0, 0.41, 0, 3.41, 0.08, 3.4, 48)
  drum('#98b45e', 0, 0.47, 0, 3.4, 0.06, 3.35, 48)
  for (let i = -4; i <= 4; i++) {
    const z = 0.7 * i
    const split = Math.sin(i * 2) * 0.33
    box('#74817b', 0, 0.515, z, 1.97, 0.03, 0.69)
    box(i % 2 ? '#c3c5b4' : '#d2d0bd', (split - 0.96) / 2, 0.55, z, 0.94 + split, 0.08, 0.66)
    box(i % 3 ? '#dad5bd' : '#bbbdb1', (split + 0.96) / 2, 0.55, z, 0.94 - split, 0.08, 0.66)
  }

  for (const side of [-1, 1]) {
    const x = 1.78 * side
    drum('#7a807a', x, 0.595, 0, 0.52, 0.19, 0.49, 8)
    drum('#b7b7a8', x, 0.74, 0, 0.49, 0.1, 0.42, 8)
    drum(ink, x, 1.16, 0, 0.343, 0.76, 0.32)
    drum(slate, x, 0.84, 0, 0.38, 0.1)
    drum(gold, x, 1.536, 0, 0.33, 0.042)
    drum(red, x, 3.02, 0, 0.314, 2.94, 0.273)
    drum(darkRed, x, 4.55, 0, 0.27, 0.66)
    drum(ink, x, 4.86, 0, 0.36, 0.15)
    drum(gold, x, 4.94, 0, 0.345, 0.04)
    box(red, x, 5.04, 0, 0.85, 0.19, 0.75)
    box(darkRed, x, 4.48, 0.015, 0.84, 0.09, 0.44)
    box(ink, 2.68 * side, 4.24, 0, 0.12, 0.36, 0.33)
    box(gold, 2.59 * side, 4.24, 0, 0.064, 0.36, 0.325)
  }
  box(vermilion, 0, 4.24, 0, 5.32, 0.35, 0.32)
  box(red, 0, 4.78, 0, 0.36, 0.8, 0.3)
  for (const s of [-1, 1]) {
    box(gold, 0, 4.73, s * 0.21, 0.56, 0.82, 0.1)
    box(ink, 0, 4.73, s * 0.27, 0.47, 0.73, 0.05)
    // Sun crest on both faces of the plaque.
    part(new CylinderGeometry(0.132, 0.132, 0.032, 20).rotateX(Math.PI / 2), gold, 0, 4.73, s * 0.303)
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * i) / 4
      part(
        new BoxGeometry(0.027, 0.041, 0.02).rotateZ(-a),
        gold,
        0.18 * Math.sin(a),
        4.73 + 0.18 * Math.cos(a),
        s * 0.305,
      )
    }
  }

  // Extrude the swept lintel in three passes so the lower edge follows the roof.
  function lintel(c: string, half: number, y: number, h: number, depth: number, overhang: number) {
    const rise = (x: number) => 0.38 * (x / 3.6) ** 4
    const profile = new Shape()
    profile.moveTo(-half, y + rise(half))
    for (let i = 1; i <= 48; i++) {
      const x = half * (i / 24 - 1)
      profile.lineTo(x, y + rise(x))
    }
    for (let i = 48; i >= 0; i--) {
      const x = (half + overhang) * (i / 24 - 1)
      profile.lineTo(x, y + h + rise(x))
    }
    profile.closePath()
    part(new ExtrudeGeometry(profile, { depth, bevelEnabled: false }), c, 0, 0, -depth / 2)
  }
  lintel(red, 3.18, 5.12, 0.28, 0.57, 0.13)
  lintel(darkRed, 3.34, 5.395, 0.09, 0.66, 0.06)
  lintel(ink, 3.47, 5.48, 0.22, 0.86, 0.16)
  lintel(slate, 3.63, 5.698, 0.055, 0.87, 0.03)

  // Two intertwined fibres make highlights on the rope visible as the sun turns.
  const sag = (x: number) => 3.35 + 0.54 * (x / 1.78) ** 2
  for (const sign of [-1, 1]) {
    const path = Array.from({ length: 241 }, (_, i) => {
      const x = (i / 120 - 1) * 1.78
      return new Vector3(x, sag(x) + sign * 0.03 * Math.sin(37 * x), 0.31 + sign * 0.03 * Math.cos(37 * x))
    })
    part(
      new TubeGeometry(new CatmullRomCurve3(path), 240, 0.046, 6),
      sign < 0 ? '#c18542' : '#f2be68',
      0,
      0,
      0,
    )
    for (let k = 0; k < 3; k++) drum('#d49948', sign * 1.78, 3.82 + k * 0.075, 0, 0.319, 0.067)
  }
  for (const x of [-1.2, -0.6, 0, 0.6, 1.2]) {
    const y = sag(x)
    for (let j = 0; j < 3; j++) {
      const strip = new BoxGeometry(0.146, 0.253, 0.022).rotateZ(-0.42).rotateY(0.3 * Math.sin(3 * x + j))
      part(strip, j === 1 ? '#e1ded6' : '#fffdf2', x - 0.036 * j, y - 0.106 - j * 0.169, 0.32 + 0.025 * j)
    }
  }

  // Paired stone lanterns. The square eaves test the shadow map at grazing angles.
  for (const s of [-1, 1]) {
    const x = s * 1.83,
      z = 1.76
    box(slate, x, 0.59, z, 0.69, 0.18, 0.69)
    drum(stone, x, 0.75, z, 0.41, 0.16, 0.29, 4)
    drum('#797f7f', x, 1.05, z, 0.195, 0.55, 0.155, 8)
    drum(stone, x, 1.33, z, 0.24, 0.16, 0.45, 4)
    box(slate, x, 1.45, z, 0.64, 0.09, 0.64)
    box('#ffbf59', x, 1.7, z, 0.43, 0.45, 0.43)
    for (const i of [-1, 1])
      for (const j of [-1, 1]) box(ink, x + i * 0.218, 1.7, z + j * 0.218, 0.075, 0.49, 0.075)
    for (const i of [-1, 0, 1]) box('#6e5540', x + i * 0.1, 1.7, z + 0.224, 0.018, 0.45, 0.025)
    box('#3c4b50', x, 1.97, z, 0.83, 0.095, 0.83)
    drum('#68787a', x, 2.155, z, 0.586, 0.28, 0.151, 4)
    drum(ink, x, 2.31, z, 0.117, 0.08)
    part(new DodecahedronGeometry(0.105), gold, x, 2.44, z)
  }
  // Faceted stones arranged by hand. Keep the centre clear for the walkway.
  const rocks = [
    [-2.4, -0.74, 0.7],
    [-1.91, -1.4, 0.46],
    [-1.4, -1.7, 0.265],
    [-2.83, 0.04, 0.32],
    [-2.52, 0.64, 0.48],
    [-1.21, 0.56, 0.19],
    [-2.44, 1.42, 0.25],
    [-1.49, 2.42, 0.29],
    [1.38, 2.58, 0.22],
    [1.7, 2.35, 0.16],
    [2.36, 1.33, 0.38],
    [2.59, 0.82, 0.53],
    [2.77, 0.18, 0.39],
    [1.35, -0.66, 0.23],
    [2.08, -1.16, 0.65],
    [1.49, -1.92, 0.37],
    [1.19, -2.27, 0.2],
    [2.62, -0.64, 0.31],
    [-1.21, -2.44, 0.22],
  ]
  rocks.forEach(([x, z, r], i) => {
    const rock = new DodecahedronGeometry(r)
      .rotateY(i * 7)
      .rotateZ(i * 0.75)
      .scale(1, 0.6 + (i % 3) * 0.2, 0.86)
    part(rock, ['#657071', '#85918a', '#acafa1'][i % 3], x, 0.5 + 0.23 * r, z)
    for (let j = 0; j < 8; j++) {
      const a = j * 2.4 + i,
        d = r * (1 + 0.3 * Math.sin(j * i))
      const px = x + d * Math.cos(a),
        pz = z + d * Math.sin(a)
      if (Math.hypot(px, pz) > 3.21 || Math.abs(px) < 1.06) continue
      const pebble = new DodecahedronGeometry(0.05 + 0.09 * (1 + Math.sin(5 * j + i)) * 0.5).scale(
        1.3,
        0.7,
        1,
      )
      part(pebble, ['#536d41', '#bec774', '#789142', '#c5bd9b'][j % 4], px, 0.53, pz)
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3))
  geometry.computeVertexNormals()
  const model = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }))
  model.castShadow = model.receiveShadow = true
  return model
}
