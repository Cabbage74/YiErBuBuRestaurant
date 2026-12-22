// A second use for the harbor camera and character rigs, after the last ferry.
import * as T from 'three'
import { ball, box, cyl, group, pack, ring, tau } from './shapes.js'
import { plant } from './island.js'

const cream = 0xffedbf,
  ink = 0x623148,
  cherry = 0xf55352,
  gold = 0xffb32f,
  green = 0x30afa1

function glows() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const c = canvas.getContext('2d')
  const light = c.createRadialGradient(48, 48, 0, 48, 48, 48)
  light.addColorStop(0, '#fffebf')
  light.addColorStop(0.25, '#ffb2417d')
  light.addColorStop(0.58, '#ff8c2c2e')
  light.addColorStop(1, '#ff773000')
  c.fillStyle = light
  c.fillRect(0, 0, 96, 96)
  const texture = new T.CanvasTexture(canvas)
  const glow = new T.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  return (parent, x, y, z, r) => {
    const s = new T.Sprite(glow)
    parent.add(s)
    s.position.set(x, y, z)
    s.scale.setScalar(r)
    return s
  }
}

function star(parent, x, y, z, size, color) {
  const path = new T.Shape()
  for (let i = 0; i < 10; i++) {
    const a = (i * tau) / 10
    const r = size * (i % 2 ? 0.57 : 1)
    path[i ? 'lineTo' : 'moveTo'](r * Math.sin(a), r * Math.cos(a))
  }
  path.closePath()
  const piece = new T.Mesh(
    new T.ExtrudeGeometry(path, {
      depth: 0.35 * size,
      bevelSize: 0.105 * size,
      bevelThickness: 0.13 * size,
      bevelSegments: 2,
    }),
    new T.MeshStandardMaterial({ color }),
  )
  piece.position.set(x, y, z)
  parent.add(piece)
  return piece
}

function tea(parent) {
  // Lacquer tray, three cups (one facing the player), tangerine teapot.
  const table = group(parent, 0, 0, 1.03)
  for (const d of [-1, 1])
    for (const z of [-0.32, 0.32])
      cyl(table, 0x914339, d * 1.12, 0.215, z, 0.079, 0.43)
  box(table, 0xac4930, 0, 0.405, 0, 3.24, 0.19, 1.25, 0.09)
  box(table, 0xffcd7f, 0, 0.5, 0, 3.32, 0.124, 1.29, 0.06)
  box(table, 0xce6745, 0, 0.56, 0.08, 2.99, 0.024, 0.84, 0.012)
  for (const [x, z, tint] of [
    [-1.16, -0.12, 0xff8886],
    [1.16, -0.12, 0x41baaa],
    [0, 0.31, 0xffdb57],
  ]) {
    const cup = group(table, x, 0.58, z)
    cyl(cup, cream, 0, 0.019, 0, 0.212, 0.036, 0.176)
    cyl(cup, tint, 0, 0.125, 0, 0.153, 0.177, 0.102)
    ring(cup, cream, 0, 0.213, 0, 0.143, 0.016)
    cyl(cup, 0x8d4336, 0, 0.2, 0, 0.135, 0.012)
    ring(
      cup,
      tint,
      Math.sign(x || 1) * 0.139,
      0.136,
      0,
      0.062,
      0.024,
    ).rotation.x = 0
  }
  const pot = group(table, -0.36, 0.59, -0.13)
  ball(pot, 0xf57732, 0, 0.206, 0, 0.294, 0.226, 0.283)
  ring(pot, gold, 0, 0.317, 0, 0.245, 0.022)
  ring(pot, green, -0.27, 0.24, 0, 0.133, 0.05).rotation.x = 0
  cyl(pot, 0xf38c29, 0.28, 0.26, 0, 0.064, 0.318, 0.13).rotation.z = -0.607
  ball(pot, cream, 0, 0.39, 0, 0.2, 0.062, 0.2)
  ball(pot, green, 0.01, 0.456, 0, 0.067)
  ball(pot, 0x86ac45, 0.088, 0.478, 0, 0.111, 0.029, 0.048).rotation.z = 0.36
  star(pot, -0.006, 0.192, 0.281, 0.093, cream)
  cyl(table, cream, 0.563, 0.599, 0, 0.329, 0.045, 0.276)
  for (const [i, x, z] of [
    [0, 0.436, -0.044],
    [1, 0.68, -0.094],
    [2, 0.615, 0.103],
  ]) {
    ball(
      table,
      [0xff9699, 0xffe9c1, 0x93d692][i],
      x,
      0.704,
      z,
      0.127,
      0.105,
      0.122,
    )
    for (const d of [-1, 1])
      ball(table, ink, x + 0.046 * d, 0.717, z + 0.11, 0.012)
  }
  for (const x of [-1.33, -0.97, -0.61, 0.61, 0.97, 1.33])
    ball(table, gold, x, 0.4, 0.61, 0.037)
}

function deck(parent, cord) {
  const wood = group(parent)
  box(wood, 0x255774, 0, -0.419, 0, 7.28, 0.565, 4.08, 0.283)
  box(wood, 0xffb64a, 0, -0.239, 0, 7.4, 0.255, 4.16, 0.124)
  for (let i = 0; i < 10; i++) {
    const z = (i - 4.5) * 0.404
    box(
      wood,
      [0xc9714d, 0xe98c55, 0xd97e54][i % 3],
      0,
      -0.088,
      z,
      7.34,
      0.176,
      0.396,
      0.046,
    )
    for (const d of [-1, 1])
      cyl(wood, 0x9c5443, 3.472 * d, 0.004, z, 0.035, 0.019)
  }
  box(wood, 0xb94e4e, 0, 0.024, 0.064, 4.69, 0.046, 3.026, 0.022)
  box(wood, 0xf69a65, 0, 0.046, 0.064, 4.49, 0.018, 2.836, 0.008)
  for (let i = -11; i <= 11; i++) {
    box(wood, 0xffdfaa, i * 0.19, 0.034, 1.605, 0.075, 0.03, 0.166, 0.014)
    box(wood, 0xffdfaa, i * 0.19, 0.034, -1.448, 0.075, 0.03, 0.166, 0.014)
  }
  for (const side of [-1, 1]) {
    const x = 3.28 * side
    cyl(wood, 0x94442b, x, 1.385, -1.326, 0.096, 3.165, 0.133)
    cyl(wood, 0xc45d37, x, 0.526, -1.326, 0.158, 1.15)
    cyl(wood, gold, x, 3.011, -1.326, 0.148, 0.148)
    for (const y of [0.2, 0.28, 0.36, 1.09, 1.17, 2.74, 2.82])
      ring(wood, 0xffce79, x, y, -1.326, 0.137, 0.041)
    for (const z of [0.635, 1.62]) {
      cyl(wood, 0x874132, x, 0.203, z, 0.174, 0.82)
      cyl(wood, cream, x, 0.616, z, 0.186, 0.067)
      for (const y of [0.352, 0.426])
        ring(wood, 0xf49547, x, y, z, 0.169, 0.044)
    }
    cord(
      wood,
      [
        [x, 0.36, 1.62],
        [x, 0.25, 1.08],
        [x, 0.42, 0.635],
        [x, 0.411, -0.38],
        [x, 0.81, -1.326],
      ],
      cream,
      0.034,
    )
    plant(wood, side * 2.79, 0.01, -0.19, 0.92)
    for (let i = 0; i < 4; i++) {
      const stem = group(
        wood,
        side * (2.68 + 0.125 * Math.cos(i * 2)),
        0.524,
        -0.19 + 0.1 * Math.sin(i * 2),
      )
      stem.rotation.z = (i - 1.5) * 0.38
      cyl(stem, 0x5e9d5d, 0, 0.215, 0, 0.018, 0.45)
      for (let j = 0; j < 6; j++)
        ball(
          stem,
          i % 2 ? 0xffaf48 : 0xff8f9a,
          0.071 * Math.cos((j * tau) / 6),
          0.456 + 0.071 * Math.sin((j * tau) / 6),
          0,
          0.059,
        )
      ball(stem, cream, 0, 0.456, 0.061, 0.058)
    }
    // A little seat and a striped cushion at each side.
    for (let i = 0; i < 4; i++)
      box(
        wood,
        i % 2 ? cream : side > 0 ? green : cherry,
        side * 2.615,
        0.097,
        (i - 1.5) * 0.224 + 1.134,
        0.83,
        0.148,
        0.224,
        0.068,
      )
    star(wood, side * 2.615, 0.192, 1.11, 0.173, gold).rotation.x = -Math.PI / 2
  }
  tea(wood)
  pack(wood)
}

function lantern(parent, flare) {
  const g = group(parent)
  const shade = cyl(g, 0xffbb35, 0, 0.024, 0, 0.26, 0.591, 0.197)
  shade.material = new T.MeshStandardMaterial({
    color: 0xffb643,
    emissive: 0xff7429,
    emissiveIntensity: 0.72,
  })
  const parts = group(g)
  for (const side of [-1, 1]) {
    ring(
      parts,
      0xc34428,
      0,
      0.288 * side + 0.024,
      0,
      0.228 + side * 0.03,
      0.024,
    )
    ring(
      parts,
      0xffdc76,
      0,
      0.238 * side + 0.024,
      0,
      0.221 + side * 0.026,
      0.012,
    )
  }
  star(parts, 0, 0.035, 0.23, 0.124, 0xffefaa)
  cyl(parts, cherry, 0, -0.395, 0, 0.038, 0.151, 0.063)
  ball(parts, gold, 0, -0.306, 0, 0.061)
  pack(parts)
  flare(g, 0, 0, 0.276, 1.63)
  return g
}

// A short arc above the horizon. The fading trail follows the same curve
// as the head, and freezes with the rest of the scene when the book opens.
function shootingStar(raft, flare) {
  const path = group(raft)
  const tail = Array.from({ length: 17 }, (_, i) => {
    const dot = group(path)
    const r = 0.047 * (1 - i / 18)
    const bead = ball(dot, cream, 0, 0, 0, r * 2.25, r * 0.57, r * 0.57)
    bead.material = new T.MeshBasicMaterial({
      color: i < 7 ? 0xfff6c9 : 0xffbf75,
    })
    flare(dot, 0, 0, 0.054, r * 8.7)
    return dot
  })
  const head = star(tail[0], 0, 0, 0.05, 0.095, 0xffe390)
  head.material.emissive.setHex(0xffbb42)
  return (seconds) => {
    path.visible = seconds > 0
    if (!path.visible) return
    tail.forEach((dot, i) => {
      const t = (2.4 - seconds - i * 0.029) / 1.91
      dot.visible = t >= 0 && t <= 1
      if (!dot.visible) return
      dot.position.set(1.8 - 6.6 * t, 4.46 - 0.87 * t - 2.1 * t * t, -2.23)
      dot.rotation.z = Math.atan2(0.87 + 4.2 * t, 6.6)
      dot.scale.setScalar(Math.min(1, t * 8, (1 - t) * 5))
    })
    head.rotation.z = seconds * 4
  }
}

export function teaPier(frame, cord) {
  const raft = group(frame)
  const flare = glows()
  const meteor = shootingStar(raft, flare)
  deck(raft, cord)
  const strings = group(raft)
  const bulbs = []
  // Every lantern has the same fittings. Share its meshes, materials and
  // halo texture. Only the transforms and visibility change independently.
  const pattern = lantern(new T.Group(), flare)
  function hang() {
    const lamp = pattern.clone()
    raft.add(lamp)
    return lamp
  }
  const light = new T.MeshBasicMaterial({ color: 0xffef99 })
  for (const d of [-1, 1]) {
    const x = 3.28 * d
    const pts = []
    for (let j = 0; j < 13; j++) {
      const q = j / 12
      const p = [
        x + d * 3.6 * q,
        3 + q * 2.1 - 0.54 * Math.sin(q * Math.PI),
        -1.321 + 0.93 * q,
      ]
      pts.push(p)
      if (j % 2) {
        const [a, b, c] = p
        cyl(strings, ink, a, b - 0.063, c, 0.023, 0.133)
        const bulb = ball(raft, cream, a, b - 0.183, c, 0.076, 0.092, 0.076)
        bulb.material = light
        bulbs.push(flare(raft, a, b - 0.183, c, 0.88))
      }
    }
    cord(strings, pts, ink, 0.024)
    const oil = hang()
    oil.position.set(x, 3.411, -1.316)
    const charm = group(strings, x, 2.316, -1.227)
    cyl(charm, gold, 0, 0.124, 0.02, 0.016, 0.76)
    star(charm, 0, -0.243, 0.069, 0.159, gold)
    flare(raft, x, 2.102, -1.01, 0.83)
  }
  pack(strings)
  const lamps = Array.from({ length: 7 }, (_, i) => {
    const g = hang()
    if (i >= 3) g.scale.setScalar(0.32 + (i % 3) * 0.14)
    return g
  })
  const notes = [0xf9878f, 0xffcb48, 0x50decf].map((color, i) => {
    const a = group(raft, (i - 1) * 0.699, 1.5, 1.83)
    const mesh = star(a, 0, 0, 0, 0.202, color)
    mesh.material.emissive.setHex(color)
    flare(a, 0, 0, 0.15, 0.79)
    return a
  })
  const mist = Array.from({ length: 12 }, () => flare(raft, 0, 0, 0, 0.23))
  const glints = Array.from({ length: 22 }, (_, i) => {
    const m = group(raft)
    const shine = ball(m, cream, 0, 0, 0, 0.011, 0.085, 0.01)
    shine.material = light
    const cross = ball(m, cream, 0, 0, 0, 0.054, 0.01, 0.01)
    cross.material = light
    m.position.set(
      (i % 2 ? -1 : 1) * (2.02 + 3.6 * ((i * 0.658) % 1)),
      0.11 + Math.sin(i * 1.434) * 1.024,
      -1.37 + Math.cos(i * 2.122),
    )
    return m
  })
  return (bay, still) => {
    raft.visible = !!bay
    if (!bay) return
    const t = still ? 0 : bay.time
    meteor(still ? 0 : bay.meteor)
    bulbs.forEach((bulb, i) =>
      bulb.scale.setScalar(0.78 + 0.15 * Math.sin(t * 2 + i)),
    )
    lamps.forEach((lamp, i) => {
      const flying = i < 3
      const wish = bay.lights.at(-i - 1)
      lamp.visible = !flying || !!wish
      if (!lamp.visible) return
      if (flying) {
        const seconds = bay.time - wish.start
        const p = Math.min(1, seconds / 9)
        lamp.position.set(
          wish.side * (Math.sin(p * 5) * 0.14 + p * p * 1.05),
          1.17 + p * 4.54 - 0.08 * Math.sin(p * 10),
          1.13 - p * 0.63,
        )
        lamp.scale.setScalar(
          (0.843 - 0.45 * p) *
            Math.min(1, seconds * 3, Math.max(0, 9 - seconds)),
        )
        lamp.rotation.z = 0.118 * Math.sin(seconds * 2)
      } else {
        const time = t * 0.19 + i
        lamp.position.set(
          (i % 2 ? -1 : 1) * (i < 5 ? 3.99 : 5.12) + 0.16 * Math.sin(time),
          0.23 + 0.375 * (i % 3) + 0.122 * Math.cos(time * 3),
          -2.052,
        )
        lamp.rotation.z = 0.144 * Math.cos(time * 2.5)
      }
    })
    mist.forEach((m, i) => {
      const u = (0.67 * t + i * 0.292) % 1
      m.position.set(
        [-1.16, 1.16, -0.34][i % 3] + 0.068 * Math.sin(4 * u + i),
        0.87 + u * 0.69,
        i % 3 === 2 ? 0.9 : 0.92,
      )
      m.scale.setScalar(0.162 * Math.sin(u * Math.PI))
    })
    glints.forEach((g, i) =>
      g.scale.setScalar(Math.max(0, Math.sin(i + t * 2.348)) ** 4),
    )
    notes.forEach((note, i) => {
      const on = bay.note === i && bay.flash > 0
      note.visible = bay.phase !== 'rest'
      if (!note.visible) return
      const u = on ? Math.sin((bay.flash / 0.43) * Math.PI) : 0
      note.position.y = 1.38 + 0.22 * u + 0.032 * Math.sin(t * 5 + i)
      note.rotation.z = u * 0.22
      note.scale.setScalar(0.78 + u * 0.553)
      note.children[0].material.emissiveIntensity = on ? 0.87 : 0
      note.children[1].visible = on
    })
  }
}
