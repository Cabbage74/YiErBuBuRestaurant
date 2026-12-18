// Miniature tailoring. All shapes are in local head / belly coordinates.
// Hats follow the gaze, cuffs follow the arms, and the pair can be mixed.
import * as T from 'three'
import { group, ball, ring, cyl, tau, box } from './shapes.js'

const milk = 0xfff4d9,
  ink = 0x52312d,
  red = 0xdb3e36,
  navy = 0x18416d,
  gold = 0xffba38,
  leaf = 0x38844e
const pair = [-1, 1]
const paint = (color) => new T.MeshStandardMaterial({ color, roughness: 0.78 })
function sew(p, color, profile, ratio = 0.82, subdivisions = 1) {
  let points = profile.map(([x, y]) => new T.Vector2(x, y))
  if (subdivisions > 1)
    points = new T.SplineCurve(points).getPoints(
      (profile.length - 1) * subdivisions,
    )
  const mesh = new T.Mesh(new T.LatheGeometry(points, 48), paint(color))
  mesh.scale.z = ratio
  p.add(mesh)
  return mesh
}
// Fit a small appliqué to the outside of a sewn ellipse. Use the actual
// profile and surface normal so the stitching also meets the cloth in profile.
function crossSection(points, height) {
  const end = points.findIndex(
    (v, i) => i > 0 && v.y >= height && points[i - 1].y < height,
  )
  if (end < 1) return { r: 0, slope: 0 }
  const a = points[end - 1],
    b = points[end]
  const slope = (b.x - a.x) / (b.y - a.y)
  const r = a.x + slope * (height - a.y)
  return { r, slope }
}
function pin(cloth, angle, height, lift = 0) {
  const { r, slope } = crossSection(cloth.geometry.parameters.points, height)
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  const k = cloth.scale.z
  const frame = group(cloth.parent, sin * r, height, cos * r * k)
  frame.rotation.set(
    Math.atan2(slope, Math.hypot(sin, cos / k)),
    Math.atan2(sin, cos / k),
    0,
    'YXZ',
  )
  frame.translateZ(lift)
  return frame
}
// Continuous rings, with a shared seam. Used for the bend in the stocking
// cap and the face opening of the bunny hood.
function knit(p, color, sides, rows, point) {
  const data = [],
    index = []
  for (let row = 0; row <= rows; row++) {
    for (let i = 0; i < sides; i++) {
      data.push(...point((tau * i) / sides, row / rows))
      if (row === rows) continue
      const a = row * sides + i,
        b = row * sides + ((i + 1) % sides)
      index.push(a, b, a + sides, b, b + sides, a + sides)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(data, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, paint(color))
  p.add(mesh)
  return mesh
}
function braid(p, color, y, r, thickness, ratio = 0.82) {
  const hem = ring(p, color, 0, y, 0, r, thickness)
  hem.scale.y = ratio
}
// A soft hat presses the round ears down and forward. Both ellipses sit
// under the actual brim, with their tips tilting away from the centre.
function foldedEars(hat, yi, bottom, radius = 0.737, depth = 0.93) {
  for (const d of pair) {
    const a = (radius > 0.8 ? 0.518 : 0.566) * d
    const ear = group(
      hat,
      Math.sin(a) * radius,
      bottom - 0.02,
      Math.cos(a) * radius * depth,
    )
    ear.rotation.order = 'YXZ'
    ear.rotation.y = a * 0.94
    ear.rotation.z = -d * 0.247
    const flap = ball(ear, 0x492827, 0, 0, 0, 0.176, 0.092, 0.082)
    flap.userData.stroke = 0.006
    ball(
      ear,
      yi ? 0x432528 : 0xe0a884,
      0,
      0,
      0.058,
      0.151,
      0.066,
      0.052,
    ).userData.stroke = 0
  }
}
function bead(p, c, x, y, z, r) {
  ball(p, c, x, y, z, r, r, r * 0.72)
  ball(
    p,
    0xfff8db,
    x - r * 0.23,
    y + r * 0.32,
    z + r * 0.61,
    r * 0.26,
    r * 0.19,
    r * 0.12,
  )
}
function star(p, x, y, z, r, c = gold) {
  const s = new T.Shape()
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10,
      radius = i % 2 ? r * 0.5 : r
    s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * radius, Math.cos(a) * radius)
  }
  s.closePath()
  const m = new T.Mesh(
    new T.ExtrudeGeometry(s, {
      depth: r * 0.22,
      bevelSegments: 2,
      bevelThickness: r * 0.1,
      bevelSize: r * 0.09,
    }),
    paint(c),
  )
  p.add(m)
  m.position.set(x, y, z)
  return m
}
function bloom(p, x, y, z, size, c = milk) {
  const flower = group(p, x, y, z)
  flower.rotation.z = 0.22
  for (let i = 0; i < 5; i++) {
    const a = (i * tau) / 5
    ball(
      flower,
      c,
      Math.sin(a) * size * 0.56,
      Math.cos(a) * size * 0.56,
      0,
      size * 0.38,
      size * 0.49,
      size * 0.22,
    ).rotation.z = -a
  }
  bead(flower, gold, 0, 0, 0.22 * size, 0.34 * size)
  return flower
}
function bow(p, c, x, y, z, r) {
  const bow = group(p, x, y, z)
  for (const d of pair) {
    ball(bow, c, d * r * 0.61, 0, 0, r * 0.63, r * 0.48, r * 0.28).rotation.z =
      0.34 * d
    ball(
      bow,
      c,
      r * d * 0.4,
      -r * 0.46,
      0,
      r * 0.22,
      r * 0.57,
      r * 0.14,
    ).rotation.z = 0.52 * d
    ball(bow, 0xffdfaa, d * r * 0.78, r * 0.14, r * 0.25, r * 0.09)
  }
  bead(bow, c, 0, 0, 0.053, r * 0.366)
  return bow
}
function jacket(p, c, trim, neckline = trim) {
  const cloth = sew(
    p,
    c,
    [
      [0.22, 0.171],
      [0.45, 0.185],
      [0.56, 0.222],
      [0.61, 0.31],
      [0.625, 0.41],
      [0.62, 0.5],
      [0.598, 0.62],
      [0.562, 0.73],
      [0.51, 0.805],
      [0.413, 0.88],
      [0.31, 0.92],
      [0.28, 0.86],
    ],
    0.78,
  )
  braid(p, trim, 0.262, 0.588, 0.027, 0.78)
  braid(p, neckline, 0.829, 0.469, 0.037, 0.78)
  return cloth
}
function collar(p, c) {
  ball(p, c, 0, 0.827, 0, 0.565, 0.112, 0.448)
  for (const d of pair)
    ball(p, c, 0.159 * d, 0.735, 0.415, 0.189, 0.126, 0.044).rotation.z =
      0.42 * d
}
function pocket(p, c, decor) {
  ball(p, c, 0, 0.406, 0.49, 0.235, 0.139, 0.034)
  box(p, c, 0, 0.469, 0.508, 0.435, 0.07, 0.036, 0.016)
  for (let i = -3; i <= 3; i++)
    ball(p, milk, 0.057 * i, 0.486, 0.53, 0.015, 0.006, 0.005)
  if (decor === 'star') star(p, 0, 0.385, 0.521, 0.066)
  else if (decor === 'flower') bloom(p, 0, 0.39, 0.523, 0.078)
  else {
    ball(p, decor, 0, 0.386, 0.526, 0.057, 0.05, 0.018)
    for (const d of pair)
      ball(p, leaf, 0.022 * d, 0.432, 0.534, 0.033, 0.012, 0.016).rotation.z =
        d * 0.43
  }
}
function apron(hat, p, yi) {
  const cloth = yi ? 0xe85447 : 0x128885
  const smock = jacket(p, cloth, milk, cloth)
  // Crossed straps lead to a tied waist, visible when facing the stove.
  for (const d of pair) {
    const curve = new T.CatmullRomCurve3(
      [0.56, 0.61, 0.68, 0.745, 0.807].map((y) => {
        const a = Math.PI + d * (y - 0.59) * 2.87
        const { r } = crossSection(smock.geometry.parameters.points, y)
        return new T.Vector3(Math.sin(a) * r, y, Math.cos(a) * r * 0.78)
      }),
    )
    p.add(new T.Mesh(new T.TubeGeometry(curve, 12, 0.034, 7), paint(milk)))
  }
  bow(pin(smock, Math.PI, 0.57), milk, 0, 0, 0.032, 0.118)
  for (const d of pair) {
    ball(p, milk, d * 0.22, 0.657, 0.426, 0.056, 0.207, 0.037).rotation.z =
      -0.34 * d
    bead(p, gold, d * 0.178, 0.59, 0.466, 0.045)
  }
  pocket(p, yi ? 0xffa595 : 0x70c9ae, yi ? red : 'flower')
  bow(p, yi ? 0xa82932 : 0xffbc42, 0, 0.752, 0.471, 0.103)
  if (yi) {
    const tie = bow(hat, 0xf24643, -0.47, 0.465, 0.338, 0.164)
    tie.rotation.z = 0.46
    tie.rotation.y = -0.45
    bloom(tie, 0, 0, 0.107, 0.056)
  } else {
    const cap = group(hat, 0.054, 0.598, 0)
    cap.rotation.z = -0.155
    cyl(cap, milk, 0, 0.054, 0, 0.325, 0.177, 0.31)
    for (let i = 0; i < 7; i++) {
      const a = (tau * i) / 7
      ball(
        cap,
        0xfffcf1,
        0.212 * Math.sin(a),
        0.195,
        0.212 * Math.cos(a),
        0.161,
        0.164,
        0.16,
      )
    }
    ball(cap, 0xfffcf1, 0, 0.23, 0, 0.235, 0.18, 0.234)
    braid(cap, cloth, 0.052, 0.328, 0.035, 1)
    star(cap, 0, 0.059, 0.36, 0.074)
  }
}
function sailor(hat, p, yi) {
  const blue = yi ? 0x427da9 : navy
  const stripe = yi ? blue : milk
  const cloth = jacket(p, yi ? milk : navy, stripe)
  for (const [y, r] of [
    [0.35, 0.62],
    [0.45, 0.627],
    [0.55, 0.618],
  ])
    braid(p, stripe, y, r, 0.019, 0.78)
  collar(p, stripe)
  bow(p, red, 0, 0.668, 0.469, 0.132)
  const back = pin(cloth, Math.PI, 0.662, 0.004)
  box(back, stripe, 0, 0, 0, 0.535, 0.277, 0.058, 0.029)
  box(back, yi ? milk : blue, 0, -0.083, 0.029, 0.464, 0.022, 0.009, 0.003)
  star(back, 0, 0.022, 0.028, 0.056)
  // Keep the navy band inside the ears, even on the low side of the cap.
  const top = group(hat, yi ? -0.016 : 0.01, 0.629, 0.064)
  top.rotation.z = yi ? 0.041 : -0.027
  top.scale.x = 0.936
  sew(
    top,
    milk,
    [
      [0, -0.056],
      [0.292, -0.07],
      [0.376, -0.043],
      [0.448, 0.043],
      [0.466, 0.112],
      [0.427, 0.174],
      [0.338, 0.206],
      [0, 0.224],
    ],
    0.973,
    3,
  )
  sew(
    top,
    navy,
    [
      [0.298, -0.058],
      [0.38, -0.051],
      [0.41, -0.022],
      [0.432, 0.032],
      [0.369, 0.05],
    ],
    0.961,
    2,
  )
  if (yi) ball(top, red, 0, 0.225, 0, 0.084, 0.072, 0.084)
  else ball(top, navy, 0, -0.049, 0.367, 0.381, 0.045, 0.202)
  ball(top, navy, 0, 0.075, 0.451, 0.112, 0.112, 0.039)
  star(top, 0, 0.075, 0.485, 0.072)
}
function berry(hat, p, yi) {
  const fruit = yi ? 0xf73c50 : 0x7353b5
  const wine = yi ? 0xbb273f : 0x4f3686
  const dress = jacket(p, yi ? 0xff96a4 : 0xb597e2, milk)
  collar(p, milk)
  // One continuous scalloped hem, deliberately clear of the little tail.
  knit(p, fruit, 96, 8, (a, v) => {
    const t = (v - 0.5) * Math.PI
    const scallop = 0.5 + 0.5 * Math.cos(16 * a)
    const r = 0.549 + (0.11 + 0.029 * scallop) * Math.cos(t)
    const y = 0.283 + 0.076 * Math.sin(t) - 0.024 * scallop
    return [Math.sin(a) * r, y, Math.cos(a) * r * 0.782]
  })
  bow(p, fruit, 0, 0.688, 0.471, 0.132)
  pocket(p, milk, fruit)
  const tie = pin(dress, Math.PI, 0.59)
  bow(tie, fruit, 0, 0, 0.033, 0.141)
  bloom(tie, 0, 0, 0.102, 0.046)
  const beret = group(hat, 0, 0.381, 0)
  beret.rotation.z = yi ? -0.048 : 0.048
  const crown = sew(
    beret,
    fruit,
    [
      [0.56, -0.04],
      [0.68, -0.027],
      [0.729, 0.052],
      [0.745, 0.132],
      [0.725, 0.235],
      [0.642, 0.343],
      [0.497, 0.432],
      [0.289, 0.49],
      [0, 0.512],
    ],
    0.944,
    3,
  )
  sew(
    beret,
    wine,
    [
      [0.608, -0.066],
      [0.689, -0.067],
      [0.708, -0.05],
      [0.715, -0.012],
      [0.708, 0.014],
      [0.671, 0.022],
    ],
    0.945,
    2,
  )
  braid(beret, yi ? 0xff7e74 : 0xaf8cdb, -0.026, 0.714, 0.009, 0.945)
  foldedEars(beret, yi, -0.069, 0.747)
  // The seeds follow staggered rows instead of cutting into the curved top.
  for (const [row, count, y] of [
    [0, 15, 0.097],
    [1, 14, 0.222],
    [2, 11, 0.348],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = ((i + (row === 1 ? 0 : 0.5)) * tau) / count
      if (Math.cos(a - (yi ? -0.8 : 0.8)) > 0.953) continue
      const seed = pin(crown, a, y)
      if (yi)
        ball(seed, 0xffe491, 0, 0, 0.007, 0.017, 0.034, 0.012).rotation.z =
          -Math.sin(a) * 0.25
      else if (row === 0)
        ball(seed, 0xcab2f2, 0, -0.048, 0.006, 0.031, 0.008, 0.008)
    }
  }
  // Strawberry leaves and a folded stem, blueberry calyx and blossom.
  if (yi) {
    for (let i = 0; i < 6; i++) {
      const l = group(beret)
      l.rotation.y = (i * tau) / 6
      ball(
        l,
        i % 2 ? 0x429450 : 0x67ae54,
        0,
        0.496,
        0.188,
        0.105,
        0.037,
        0.222,
      ).rotation.x = 0.185
    }
    ball(beret, leaf, 0, 0.554, 0, 0.049, 0.115, 0.049).rotation.z = -0.38
  } else {
    const calyx = star(beret, 0, 0.519, 0, 0.214, wine)
    calyx.rotation.x = -Math.PI / 2
    ball(beret, 0x493276, 0, 0.561, 0, 0.076, 0.023, 0.076)
  }
  const corsage = pin(crown, yi ? -0.8 : 0.8, 0.217, 0.019)
  ball(
    corsage,
    0x68aa54,
    yi ? -0.085 : 0.085,
    0.091,
    0.008,
    0.06,
    0.096,
    0.024,
  ).rotation.z = yi ? 0.73 : -0.73
  bloom(corsage, 0, 0, 0.031, 0.131)
  if (!yi) {
    bead(corsage, 0x4a388e, 0.11, -0.042, 0.056, 0.062)
    bead(corsage, 0x6050b3, 0.064, -0.115, 0.056, 0.056)
  }
}
function rain(hat, p, yi) {
  const c = yi ? 0xffbf1d : 0x84c558
  const edge = yi ? 0xf7802c : 0x238868
  const cloth = jacket(p, c, edge)
  collar(p, edge)
  for (const y of [0.593, 0.479, 0.365])
    bead(pin(cloth, 0, y), milk, 0, 0, 0.007, 0.039)
  for (const s of pair) {
    const pouch = pin(cloth, s * 0.585, 0.416, 0.006)
    ball(pouch, edge, 0, -0.012, 0, 0.113, 0.083, 0.028)
    box(pouch, edge, 0, 0.029, 0.006, 0.224, 0.066, 0.048, 0.022)
    ball(pouch, milk, 0, 0.036, 0.032, 0.018, 0.016, 0.007)
  }
  const hood = pin(cloth, Math.PI, 0.645, 0.024)
  ball(hood, edge, 0, 0, 0, 0.319, 0.163, 0.086)
  ball(hood, c, 0, 0.035, 0.019, 0.316, 0.153, 0.088)
  // The narrow upturned brim sits just outside the forehead. The eyes and
  // flower share its actual profile, including the underside on a turn.
  const top = group(hat, 0, 0.414, 0)
  const lid = sew(
    top,
    c,
    [
      [0.605, -0.089],
      [0.752, -0.11],
      [0.815, -0.102],
      [0.817, -0.076],
      [0.731, 0.008],
      [0.686, 0.113],
      [0.631, 0.248],
      [0.504, 0.363],
      [0.302, 0.433],
      [0.0, 0.46],
    ],
    0.94,
    3,
  )
  braid(top, edge, -0.095, 0.817, 0.023, 0.94)
  foldedEars(top, yi, -0.143, 0.763, 0.943)
  if (yi) {
    for (const d of pair)
      bead(pin(lid, d * 0.215, 0.208, 0.006), ink, 0, 0, 0, 0.042)
    const bill = pin(lid, 0, 0.13, 0.015)
    ball(bill, 0xdd5621, 0, -0.014, 0.044, 0.105, 0.042, 0.05)
    ball(bill, 0xff8522, 0, 0.011, 0.057, 0.131, 0.037, 0.077)
    for (const d of pair) ball(bill, 0xd55d1a, d * 0.031, 0.037, 0.103, 0.009)
    for (let i = -1; i <= 1; i++)
      ball(top, c, i * 0.051, 0.486, 0, 0.041, 0.092, 0.043).rotation.z =
        -i * 0.52
  } else {
    for (const d of pair) {
      const eye = group(top, d * 0.281, 0.395, 0.326)
      eye.rotation.y = d * 0.128
      ball(eye, c, 0, 0, 0, 0.172, 0.174, 0.161)
      ball(eye, milk, 0, 0.01, 0.091, 0.128, 0.123, 0.095)
      bead(eye, ink, -d * 0.006, 0.011, 0.174, 0.07)
    }
    const smile = new T.CatmullRomCurve3(
      [
        [-0.084, 0.189, 0.627],
        [0, 0.153, 0.634],
        [0.084, 0.189, 0.627],
      ].map((v) => new T.Vector3(...v)),
    )
    top.add(new T.Mesh(new T.TubeGeometry(smile, 16, 0.013, 6), paint(ink)))
    bloom(pin(lid, -0.803, 0.098, 0.016), 0, 0, 0.016, 0.104, 0xffbacb)
  }
}
function dream(hat, p, yi, profile) {
  const c = yi ? 0xffb1bc : 0x948ad9,
    inside = yi ? 0xff7c8f : 0xecaae1
  const cloth = jacket(p, c, milk)
  collar(p, milk)
  star(p, 0, 0.68, 0.472, 0.094)
  for (let i = 0; i < 16; i++) {
    const patch = pin(
      cloth,
      (tau * (i + 0.5)) / 16,
      0.39 + 0.125 * ((i + (i >= 8 ? 1 : 0)) % 2),
    )
    ball(patch, milk, 0, 0, 0, 0.029, 0.029, 0.017)
  }
  const hood = group(hat)
  // A single panel follows the head section from the forehead down past the
  // temples. The ivory trim is one closed loop around the entire opening.
  const shape = new T.SplineCurve(
    [
      [0.43, -0.582],
      [0.648, -0.519],
      [0.812, -0.413],
      [0.843, -0.263],
      [0.816, 0.061],
      [0.781, 0.266],
      [0.719, 0.448],
      [0.594, 0.61],
      [0.381, 0.722],
      [0.176, 0.774],
      [0, 0.787],
    ].map(([r, y]) => new T.Vector2(r, y)),
  ).getPoints(42)
  const edge = []
  knit(hood, c, 96, 24, (a, v) => {
    const front = Math.min(a, tau - a)
    const bottom = 0.304 - 0.85 * T.MathUtils.smoothstep(front, 0.842, 1.457)
    const u = v < 0.042 ? 0 : ((v - 1 / 24) * 24) / 23
    const y = bottom + (0.787 - bottom) * Math.sin((u * Math.PI) / 2)
    const r =
      v === 0
        ? crossSection(profile, bottom).r - 0.024
        : crossSection(shape, y).r
    const point = [Math.sin(a) * r, y, Math.cos(a) * r * 0.932]
    if (Math.round(v * 24) === 1) edge.push(new T.Vector3(...point))
    return point
  })
  const hem = new T.Mesh(
    new T.TubeGeometry(new T.CatmullRomCurve3(edge, true), 156, 0.041, 8, true),
    paint(milk),
  )
  hem.userData.stroke = 0.006
  hood.add(hem)
  foldedEars(hood, yi, 0.276, 0.771)
  for (const d of pair) {
    const ear = group(hood, d * 0.267, 0.644, 0.032)
    ear.rotation.z = -d * (yi ? 0.24 : 0.34)
    ball(ear, c, 0, 0.225, 0, 0.138, 0.33, 0.126)
    ball(ear, inside, 0, 0.267, 0.081, 0.08, 0.211, 0.059)
    if (yi && d === -1) bow(ear, 0xe65972, -0.019, 0.186, 0.126, 0.104)
  }
}
// Lay out the two silhouette curves separately. Every section between them is
// an ellipse. Its local axis turns into the fold instead of tipping the brim.
function stocking(hat, yi, full) {
  const cap = group(hat)
  if (full && yi) cap.rotation.y = Math.PI
  const left = new T.CatmullRomCurve3(
    [
      [-0.855, 0.375, 0.8],
      [-0.824, 0.59, 0.768],
      [-0.747, 0.756, 0.664],
      [-0.655, 0.871, 0.464],
      [-0.72, 0.856, 0.272],
      [-0.843, 0.9, 0.128],
      [-0.961, 0.967, 0.026],
    ].map((v) => new T.Vector3(...v)),
  )
  const right = new T.CatmullRomCurve3(
    [
      [0.855, 0.375, 0],
      [0.802, 0.61, 0],
      [0.665, 0.851, 0],
      [0.405, 1.062, 0],
      [-0.051, 1.194, 0],
      [-0.653, 1.153, 0],
      [-0.967, 1.011, 0],
    ].map((v) => new T.Vector3(...v)),
  )
  knit(cap, full ? 0xff5958 : 0xdc3344, 48, 31, (a, v) => {
    const lo = left.getPoint(v),
      hi = right.getPoint(v)
    const u = (Math.sin(a) + 1) * 0.5
    return [
      lo.x + (hi.x - lo.x) * u,
      lo.y + (hi.y - lo.y) * u,
      Math.cos(a) * lo.z,
    ]
  })
  const snow = 0xfffbf3
  ball(cap, snow, -1.005, 0.935, 0, 0.165, 0.167, 0.165)
  if (!full) {
    // A small cream pom-pom on the knitted version.
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8
      ball(
        cap,
        snow,
        -1.005 + Math.sin(a) * 0.113,
        0.935 + Math.cos(a) * 0.113,
        0,
        0.071,
        0.071,
        0.078,
      )
    }
    cap.scale.set(0.828, 0.868, 0.835)
    cap.position.y = 0.056
  }
  const turnup = group(hat)
  knit(turnup, snow, 96, 22, (a, v) => {
    const t = (v * 2 - 1) * Math.PI
    const side = Math.sin(a),
      lateral = side * side
    const puff = full
      ? 0.009 * Math.cos(13 * a) + 0.006 * Math.sin(7 * a)
      : 0.012 * Math.cos(a * 24)
    const r = full ? 0.864 : 0.677
    const x = (r + (full ? 0.108 : 0.076) * Math.cos(t) + puff) * side
    const z = (r * 0.902 + 0.087 * Math.cos(t) + puff) * Math.cos(a)
    const y = full
      ? 0.492 - 0.125 * lateral + 0.015 * Math.sin(3 * a) + 0.189 * Math.sin(t)
      : 0.435 - 0.026 * lateral + 0.112 * Math.sin(t)
    return [x, y + puff, z]
  })
  foldedEars(
    hat,
    yi,
    full ? 0.274 : 0.318,
    full ? 0.854 : 0.752,
    full ? 0.94 : 0.932,
  )
}
function winter(hat, p, yi) {
  const c = yi ? 0xce363e : 0x16785b
  const cloth = jacket(p, c, milk)
  braid(p, milk, 0.381, 0.621, 0.021, 0.78)
  for (let i = 0; i < 18; i++) {
    const knit = pin(cloth, (i * tau) / 18, 0.494, 0.006)
    box(knit, milk, 0, 0, 0, 0.066, 0.066, 0.018, 0.008).rotation.z =
      Math.PI / 4
    ball(knit, milk, 0.093, 0, 0, 0.014)
  }
  const scarf = yi ? 0x358259 : red
  collar(p, scarf)
  bead(p, gold, 0, 0.699, 0.476, 0.086)
  const back = pin(cloth, Math.PI, 0.642, 0.031)
  for (const d of pair) {
    const tail = group(back, d * 0.088, 0, 0)
    tail.rotation.z = d * 0.316
    box(tail, scarf, 0, -0.034, 0, 0.164, 0.286, 0.057, 0.024)
    box(tail, milk, 0, -0.114, 0.029, 0.155, 0.03, 0.009, 0.004)
    for (let i = -1; i <= 1; i++)
      ball(tail, scarf, i * 0.052, -0.181, 0, 0.023, 0.044, 0.022)
  }
  if (yi) {
    stocking(hat, true, false)
    const holly = group(hat, 0.523, 0.502, 0.487)
    holly.rotation.y = 0.77
    for (const d of pair)
      ball(
        holly,
        leaf,
        d * 0.067,
        0.065,
        0.015,
        0.056,
        0.101,
        0.028,
      ).rotation.z = -d * 0.84
    bead(holly, red, 0.04, 0, 0.047, 0.057)
    bead(holly, red, -0.053, 0.01, 0.052, 0.048)
  } else {
    for (const d of pair) {
      const horn = group(hat, d * 0.323, 0.587, 0.025)
      horn.rotation.z = -d * 0.23
      ball(horn, 0x824320, 0, 0.19, 0, 0.057, 0.236, 0.057)
      ball(horn, 0x824320, d * 0.083, 0.2, 0, 0.047, 0.146, 0.049).rotation.z =
        -d * 0.906
      const holly = group(horn, 0, 0.036, 0.149)
      holly.rotation.y = d * 0.477
      for (const side of pair)
        ball(
          holly,
          side === d ? 0x48904b : 0x68a944,
          side * 0.075,
          0.036,
          0.01,
          0.102,
          0.044,
          0.043,
        ).rotation.z = side * 0.471
      bead(holly, red, d * 0.029, 0.002, 0.055, 0.062)
      bead(holly, red, -d * 0.055, 0.012, 0.074, 0.05)
    }
  }
}
// The opening traces the cheeks, the chin and the brow. The same smooth
// surface rolls around the head and closes behind it, including in profile.
function cowl(hat, color, profile) {
  const front = [
    [0, 0.319, 0.592],
    [0.362, 0.307, 0.496],
    [0.598, 0.248, 0.33],
    [0.715, 0.115, 0.189],
    [0.746, -0.116, 0.139],
    [0.767, -0.314, 0.168],
    [0.713, -0.44, 0.201],
    [0.613, -0.507, 0.202],
    [0.412, -0.56, 0.236],
    [0, -0.597, 0.226],
  ]
  const opening = new T.CatmullRomCurve3(
    front
      .concat(
        front
          .slice(1, -1)
          .reverse()
          .map(([x, y, z]) => [-x, y, z]),
      )
      .map((v) => new T.Vector3(...v)),
    true,
  )
  const n = 96
  const rows = [
    [0.885, 0.886, -0.1, 1],
    [0.959, 0.96, -0.019, 1],
    [1, 1, 0.043, 1],
    [1.072, 1.086, 0.085, 1],
    [1.139, 1.208, 0.101, 1],
    [1.188, 1.302, 0.054, 1],
    [1.215, 1.351, -0.038, 1],
    [1.223, 1.362, -0.106, 0.3],
    [1.194, 1.323, -0.301, 0],
    [1.098, 1.199, -0.491, 0],
    [0.942, 1.052, -0.654, 0],
    [0.769, 0.889, -0.771, 0],
    [0.483, 0.556, -0.849, 0],
    [0.27, 0.301, -0.882, 0],
    [0, 0, -0.896, 0],
  ]
  const edge = Array.from({ length: n }, (_, i) => opening.getPoint(i / n))
  const hood = knit(hat, color, n, rows.length - 1, (a, v) => {
    const i = Math.round((n * a) / tau) % n
    const { x, y, z } = edge[i]
    const [w, h, d, frontZ] = rows[Math.round(v * (rows.length - 1))]
    const scallop =
      (0.016 * Math.sin(13 * a) + 0.014 * Math.sin(9 * a + 1.25)) *
      Math.sin(v * Math.PI) *
      Math.max(0, 1 - 5 * Math.abs(v - 0.41))
    const round = T.MathUtils.smoothstep(v, 0.51, 0.89)
    const px = T.MathUtils.lerp(x, 0.779 * Math.sin(a), round)
    const py = T.MathUtils.lerp(y, 0.542 * Math.cos(a) - 0.067, round)
    return [px * (w + scallop), py * (h + scallop), d + z * frontZ + scallop]
  })
  // Sew the piping where the turned edge really meets the bear's face.
  // This follows the head at the temples and underneath the chin too.
  const positions = hood.geometry.attributes.position
  const skin = (p) =>
    Math.hypot(p.x, p.z / 0.925) - crossSection(profile, p.y).r
  const seam = edge.map((_, i) => {
    const point = (j) =>
      new T.Vector3().fromBufferAttribute(positions, j * n + i)
    let p = point(0),
      q = point(1)
    for (let j = 2; j < 7 && skin(q) < 0; j++) {
      p = q
      q = point(j)
    }
    for (let j = 0; j < 7; j++) {
      const mid = p.clone().lerp(q, 0.5)
      if (skin(mid) < 0) p = mid
      else q = mid
    }
    return q
  })
  const line = new T.Mesh(
    new T.TubeGeometry(new T.CatmullRomCurve3(seam, true), 128, 0.021, 8, true),
    paint(0x593531),
  )
  line.userData.stroke = 0
  hat.add(line)
}
// A striped cane held by the free paw, or tucked into the sack during work.
function peppermint(yi) {
  const cane = new T.Group()
  const r = 0.113,
    h = 0.421,
    radius = 0.061
  const stripe = yi ? 0x309569 : 0xf05a52
  for (let i = 0; i < 9; i++) {
    knit(cane, i % 2 ? 0xfffaf4 : stripe, 20, 5, (a, v) => {
      const progress = (i + v) / 9
      const distance =
        (h + Math.PI * r) * progress +
        0.031 * Math.sin(a) * Math.min(1, Math.min(progress, 1 - progress) * 10)
      const angle = Math.max(0, (distance - h) / r)
      const x = r + radius * Math.sin(a)
      return [
        x * Math.cos(angle),
        Math.min(h, distance) + x * Math.sin(angle),
        radius * Math.cos(a),
      ]
    }).userData.stroke = 0.012
  }
  for (const d of pair) ball(cane, stripe, d * r, d < 0 ? h : 0, 0, radius)
  return cane
}
function giftBag(p, yi) {
  const d = yi ? 1 : -1
  const sack = group(p, d * 0.766, 0.039, -0.297)
  sack.rotation.z = d * 0.222
  const cloth = sew(
    sack,
    yi ? 0xf27473 : 0xa7d971,
    [
      [0, 0.007],
      [0.251, 0.018],
      [0.403, 0.059],
      [0.475, 0.179],
      [0.46, 0.338],
      [0.385, 0.53],
      [0.259, 0.693],
      [0.149, 0.74],
      [0.104, 0.76],
      [0.166, 0.832],
      [0.154, 0.855],
      [0, 0.851],
    ],
    0.794,
    3,
  )
  for (const [a, y, size] of [
    [0.22, 0.193, 0.103],
    [0.849, 0.437, 0.094],
    [2.418, 0.427, 0.096],
    [3.15, 0.179, 0.088],
    [4, 0.486, 0.089],
    [5.41, 0.322, 0.081],
  ]) {
    const patch = pin(cloth, a * d, y)
    const motif = star(patch, 0, 0, -0.009, size, yi ? 0xffeb9b : 0xfffee7)
    motif.rotation.z = a
    motif.userData.stroke = 0
  }
  for (const [a, y] of [
    [0.264, 0.537],
    [1.36, 0.299],
    [1.92, 0.416],
    [2.6, 0.204],
    [3.054, 0.526],
    [3.76, 0.267],
  ]) {
    ball(pin(cloth, a * d, y), milk, 0, 0, 0.002, 0.024, 0.024, 0.009)
  }
  // The cord travels around the side of the body and ends in the outer paw.
  braid(sack, gold, 0.761, 0.122, 0.026, 0.794)
  const cord = new T.CatmullRomCurve3(
    [
      [0.607, 0.777, -0.313],
      [0.654, 0.671, -0.13],
      [0.637, 0.596, 0.133],
      [0.542, 0.489, 0.313],
    ].map(([x, y, z]) => new T.Vector3(d * x, y, z)),
  )
  p.add(
    new T.Mesh(
      new T.TubeGeometry(cord, 16, 0.042, 8),
      paint(yi ? 0xdb4355 : 0x78ae58),
    ),
  )
}
function noel(hat, p, yi, profile) {
  cowl(hat, 0xfffaf5, profile)
  stocking(hat, yi, true)
  if (yi) {
    const holly = group(hat, 0.671, 0.468, 0.617)
    holly.rotation.y = 0.742
    for (const d of pair)
      ball(holly, leaf, d * 0.088, 0.048, 0, 0.123, 0.048, 0.042).rotation.z =
        d * 0.55
    bead(holly, red, -0.041, 0.008, 0.042, 0.057)
    bead(holly, red, 0.039, -0.016, 0.071, 0.061)
    bow(p, 0x92213a, 0, 0.598, 0.46, 0.136)
    bead(p, gold, 0, 0.524, 0.519, 0.062)
  }
  return { cane: peppermint(yi), bag: new T.Group() }
}
function royal(hat, p, yi) {
  const c = yi ? 0x617ed1 : 0x2d4782
  const cloth = jacket(p, c, gold)
  collar(p, milk)
  star(p, 0, 0.681, 0.459, 0.131)
  for (const a of [0, Math.PI]) {
    for (let i = -2; i <= 2; i++) {
      if (a && !i) continue
      const detail = pin(
        cloth,
        a + i * 0.311,
        0.414 + 0.072 * (Math.abs(i) % 2) + (a ? 0.053 : 0),
      )
      star(detail, 0, 0, -0.001, 0.048, i === 0 ? gold : milk).userData.stroke =
        0
    }
  }
  star(pin(cloth, Math.PI, 0.648), 0, 0, 0.002, 0.09)
  const crown = group(hat, yi ? -0.08 : 0.059, 0.609, 0)
  crown.rotation.z = yi ? 0.127 : -0.084
  cyl(crown, gold, 0, 0.078, 0, 0.316, 0.177, 0.272)
  braid(crown, 0xffeb8d, 0.025, 0.281, 0.032, 1)
  for (let i = 0; i < 7; i++) {
    const tip = group(crown)
    tip.rotation.y = (tau * i) / 7
    cyl(tip, gold, 0, 0.202, 0.258, 0.007, 0.248, 0.139)
    bead(tip, 0xffdf82, 0, 0.322, 0.258, 0.043)
    bead(tip, i % 2 ? 0x33a59b : 0xe8565d, 0, 0.133, 0.348, 0.05)
  }
}
const pattern = { noel, apron, sailor, berry, rain, dream, winter, star: royal }
export function dresser(head, body, classic, ears, yi, finish) {
  const built = new Map()
  let current, active
  return (id) => {
    id ||= 'apron'
    if (id === current) return active?.props
    if (active) {
      active.hat.removeFromParent()
      active.suit.removeFromParent()
    }
    current = id
    classic.visible = id === 'classic'
    // A hood or a full-size hat encloses both ears. The antlers, crowns
    // and small caps are fitted between them instead.
    ears.visible =
      !['berry', 'rain', 'dream', 'noel'].includes(id) &&
      !(yi && id === 'winter')
    active = null
    if (!pattern[id]) return
    if (!built.has(id)) {
      const hat = new T.Group(),
        suit = new T.Group()
      hat.name = 'headwear'
      suit.name = 'outfit'
      const props = pattern[id](hat, suit, yi, head.userData.profile)
      finish(hat, 0.013)
      if (suit.children.length) finish(suit, 0.012)
      if (props) {
        giftBag(props.bag, yi)
        finish(props.bag, 0.016)
        finish(props.cane, 0.013)
        suit.add(props.bag, props.cane)
      }
      built.set(id, { hat, suit, props })
    }
    active = built.get(id)
    head.add(active.hat)
    body.add(active.suit)
    return active.props
  }
}
