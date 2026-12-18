import * as T from 'three'
import { ball, box, cyl, ring, group, food, pack, tau } from './shapes.js'
const wood = 0xc77537,
  oak = 0xf0ac5d,
  dark = 0x824229,
  ivory = 0xfff3d5,
  red = 0xeb482f,
  teal = 0x178c8c,
  ink = 0x29384b,
  gold = 0xffb525
export function plant(p, x, y, z, s = 1) {
  const g = group(p, x, y, z)
  g.scale.setScalar(s)
  cyl(g, 0xd55c34, 0, 0.245, 0, 0.348, 0.48, 0.246)
  ring(g, 0xffb270, 0, 0.45, 0, 0.32, 0.059)
  for (let i = 0; i < 8; i++) {
    const h = group(g, 0, 0.42, 0)
    h.rotation.y = i * 2.4
    ball(
      h,
      [0x319549, 0x83c839, 0x48b653][i % 3],
      0,
      0.26 + (i % 3) * 0.083,
      0.215,
      0.16,
      0.39,
      0.11,
    ).rotation.x = 0.38 + (i % 3) * 0.29
  }
}
export function buoy(g, x, y, z, rotate = false) {
  const o = group(g, x, y, z)
  if (rotate) o.rotation.x = 1.57
  ring(o, red, 0, 0, 0, 0.435, 0.135)
  for (let i = 0; i < 4; i++) {
    const a = group(o)
    a.rotation.y = (i * tau) / 4
    ball(a, ivory, 0.437, 0, 0, 0.144, 0.145, 0.165)
  }
}
function counter(g, x, z, w, d) {
  box(g, dark, x, 0.43, z, w, 0.86, d, 0.083)
  box(g, 0x239f9b, x, 0.478, z, w + 0.016, 0.71, d + 0.024, 0.06)
  const n = Math.round(w / 1.5)
  for (let i = 0; i < n; i++) {
    const dx = x - w / 2 + (w * (i + 0.5)) / n
    box(g, 0x44b9a9, dx, 0.495, z + d / 2, w / n - 0.074, 0.59, 0.064)
    box(
      g,
      0x268a77,
      dx,
      0.47,
      z + d / 2 + 0.034,
      w / n - 0.204,
      0.429,
      0.062,
      0.031,
    )
    box(
      g,
      0x49b9a1,
      dx,
      0.456,
      z + d / 2 + 0.046,
      w / n - 0.244,
      0.405,
      0.062,
      0.03,
    )
    box(g, 0xffcf65, dx, 0.621, z + d / 2 + 0.077, 0.325, 0.081, 0.116)
  }
  box(g, wood, x, 0.864, z, w + 0.13, 0.14, d + 0.16, 0.062)
  box(g, 0xffb954, x, 0.92, z, w + 0.149, 0.071, d + 0.176, 0.032)
  box(g, ivory, x, 0.988, z, w + 0.16, 0.159, d + 0.19, 0.07)
}
function crate(g, x, z, id) {
  const o = group(g, x, 1.1, z)
  box(o, dark, 0, 0.035, 0, 1.385, 0.12, 1.54)
  for (const s of [-1, 1]) {
    box(o, wood, s * 0.662, 0.22, 0, 0.097, 0.364, 1.565)
    for (let j = 0; j < 2; j++)
      box(o, oak, 0, 0.13 + j * 0.2, s * 0.78, 1.42, 0.156, 0.083)
  }
  for (let j = -1; j < 2; j++)
    for (const i of [-1, 1])
      food(o, id, i * 0.316, 0.149, j * 0.51, 0.935).rotation.y = j * i
  food(o, id, 0.04, 0.5, 0.077, 1.05)
}
function plate(g, x, z, n) {
  for (let i = 0; i < n; i++) {
    cyl(g, 0xe8e7df, x, 1.11 + 0.087 * i, z, 0.444, 0.1, 0.35)
    ring(g, 0xfffffa, x, 1.17 + 0.087 * i, z, 0.41, 0.034)
  }
}
function bottle(g, x, z, c) {
  cyl(g, c, x, 1.28, z, 0.144, 0.432)
  cyl(g, ivory, x, 1.29, z, 0.147, 0.172)
  cyl(g, gold, x, 1.536, z, 0.086, 0.117)
}
// One hand-laid enamel floor. All inlays, grout and glaze share one surface
// and receive the same dynamic light. No per-tile draw or per-frame painting.
function enamel(scene) {
  const canvas = document.createElement('canvas')
  canvas.width = 1800
  canvas.height = 1320
  const ctx = canvas.getContext('2d')
  const square = (x, y, w, h, r, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
  }
  function diamond(x, y, r, c) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.PI / 4)
    square(-r, -r, r * 2, r * 2, 2, c)
    ctx.restore()
  }
  function mark(x, y, angle) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.fillStyle = '#cb7b4c40'
    for (const [dx, dy, rx, ry] of [
      [0, 5, 11, 8],
      [-11, -4, 3.7, 4.9],
      [0, -9, 4.1, 5],
      [11, -4, 3.7, 4.9],
    ]) {
      ctx.beginPath()
      ctx.ellipse(dx, dy, rx, ry, dx * 0.037, 0, tau)
      ctx.fill()
    }
    ctx.restore()
  }
  ctx.fillStyle = '#c89168'
  ctx.fillRect(0, 0, 1800, 1320)
  let seed = 61
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let j = 0; j < 11; j++)
    for (let i = 0; i < 15; i++) {
      const x = i * 120,
        y = j * 120
      const odd = (i + j) % 2
      const tile = ctx.createLinearGradient(x, y, x + 84, y + 120)
      tile.addColorStop(0, odd ? '#ffe5c6' : '#fff3d8')
      tile.addColorStop(0.7, odd ? '#ffdeb3' : '#ffebc8')
      tile.addColorStop(1, odd ? '#f8cf9c' : '#fce2b9')
      square(x + 1.1, y + 1.1, 117.8, 117.8, 8, '#eda76f')
      square(x + 1.2, y + 1, 116.6, 115.9, 8, '#fff8de')
      square(x + 3.3, y + 4.1, 114, 112, 6, tile)
      for (let n = 0; n < 15; n++) {
        const px = 7 + random() * 103,
          py = 7 + random() * 103
        square(
          x + px,
          y + py,
          random() * 3 + 1,
          random() * 3 + 1,
          1.3,
          n % 3 ? '#ae613318' : '#fffde6c2',
        )
      }
      if (random() < 0.36)
        square(x + 12, y + 10, random() * 22 + 10, 3.4, 1.7, '#fffdee77')
      if (i && j) {
        const blue = i === 2 || i === 13 || j === 2 || j === 9
        diamond(x, y, blue ? 11 : 7, '#c78658')
        diamond(x, y, blue ? 8 : 5, blue ? '#63b8a5' : '#fff3cd')
      }
      if (
        (i === 2 && j === 3) ||
        (i === 11 && j === 6) ||
        (i === 5 && j === 8) ||
        (i === 9 && j === 2)
      )
        mark(x + 53, y + 47, ((i % 3) - 1.3) * 0.48)
    }
  for (const x of [165, 1635]) {
    square(x - 12, 198, 24, 924, 3, '#db9860')
    square(x - 9, 198, 18, 924, 3, '#ffeabe')
    square(x - 5, 198, 10, 924, 3, '#4bbdac')
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 2
  const plane = new T.Mesh(
    new T.PlaneGeometry(18, 12.21),
    new T.MeshStandardMaterial({ map: tex, roughness: 0.87 }),
  )
  plane.rotation.x = -Math.PI * 0.5
  plane.position.y = 0.001
  plane.receiveShadow = true
  scene.add(plane)
  return plane
}

// Counter details at the scale of a toy kitchen. Keep the center clear for
// silhouettes, reserve bolder checked cloth for the edges players visit.
function towel(g, x, z, c, w = 1.68, fold = false) {
  const h = 1.075
  box(g, 0xfffadf, x, h, z, w, 0.015, 1.25, 0.005)
  const n = Math.floor(w / 0.25)
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < n; i++) {
      if (!(i % 2 || j % 2)) continue
      box(
        g,
        i % 2 && j % 2 ? c : 0xffcfb0,
        x - w / 2 + (w * (i + 0.5)) / n,
        h + 0.01,
        z + (j - 2) * 0.25,
        w / n + 0.001,
        0.01,
        0.251,
        0,
      )
    }
  }
  if (fold) {
    box(g, ivory, x, 0.817, z + 0.684, w, 0.532, 0.06)
    for (const i of [-1, 1])
      box(g, c, x, 0.683 + i * 0.053, z + 0.716, w, 0.048, 0.012, 0)
    for (let j = 0; j < 8; j++)
      box(
        g,
        ivory,
        x - w / 2 + ((j + 0.5) * w) / 8,
        0.512,
        z + 0.684,
        w / 10,
        0.097,
        0.054,
        0.018,
      )
  }
}
function loaf(g, x, z, scale) {
  const o = group(g, x, 1.08, z)
  o.scale.setScalar(scale)
  cyl(o, 0x9e4b21, 0, 0.132, 0, 0.497, 0.261, 0.379)
  ring(o, 0xffc669, 0, 0.269, 0, 0.46, 0.057)
  for (let i = -1; i <= 1; i++) {
    const bread = group(o, i * 0.186, 0.308, i * 0.114)
    bread.rotation.y = 0.86
    bread.rotation.x = -0.13
    ball(bread, i % 2 ? 0xffba52 : 0xed8628, 0, 0.115, 0, 0.142, 0.19, 0.496)
    for (let j = -1; j <= 1; j++)
      ball(
        bread,
        0xffe2a1,
        0,
        0.292 - Math.abs(j) * 0.021,
        j * 0.189,
        0.111,
        0.022,
        0.044,
      ).rotation.y = 0.54
  }
}
function teapot(g, x, z, c) {
  const o = group(g, x, 1.085, z)
  ball(o, c, 0, 0.275, 0, 0.38, 0.315, 0.334)
  ring(o, ivory, 0, 0.447, 0, 0.309, 0.027)
  cyl(o, ivory, 0, 0.556, 0, 0.18, 0.063, 0.224)
  ball(o, gold, 0, 0.629, 0, 0.089, 0.069, 0.087)
  ring(o, c, 0.325, 0.282, 0, 0.165, 0.051).rotation.x = 0
  cyl(o, c, -0.366, 0.324, 0, 0.079, 0.381, 0.147).rotation.z = 0.924
}
function sign(g, x, y, z, w) {
  const o = group(g, x, y, z)
  o.rotation.x = -0.741
  cyl(o, gold, 0, 0, 0, w * 0.54, 0.116).rotation.x = Math.PI / 2
  cyl(o, 0x174f55, 0, 0, 0.038, w * 0.471, 0.116).rotation.x = Math.PI / 2
  ball(o, ivory, 0, -w * 0.102, w * 0.158, w * 0.204, w * 0.158, 0.067)
  for (const i of [-1, 0, 1])
    ball(
      o,
      ivory,
      i * w * 0.183,
      w * (i ? 0.093 : 0.162),
      w * 0.144,
      w * 0.074,
      w * 0.084,
      0.063,
    )
}

export function island(scene) {
  const g = group(scene)
  box(g, dark, 0, -0.603, 0, 18.24, 0.75, 12.33, 0.25)
  box(g, wood, 0, -0.42, 0, 18.45, 0.38, 12.44, 0.175)
  box(g, oak, 0, -0.2, 0, 18.56, 0.184, 12.51, 0.08)
  box(g, 0xb88455, 0, -0.091, 0, 18.08, 0.16, 12.24)
  // Porcelain floor and the timber apron.
  const floor = enamel(scene)
  for (let i = -8; i <= 8; i++) {
    box(g, i % 2 ? oak : 0xe8994c, i, 0.09, 5.79, 0.989, 0.17, 0.68)
    if (i % 2)
      for (const s of [-1, 1])
        cyl(g, dark, i + s * 0.346, 0.179, 5.79, 0.031, 0.012)
  }
  for (const s of [-1, 1]) {
    for (let j = -5; j <= 5; j++)
      box(g, wood, s * 8.87, 0.1, j * 1.106, 0.425, 0.2, 1.103)
    for (const z of [-5.67, 5.67]) {
      cyl(g, dark, s * 8.72, 0.14, z, 0.32, 1.8)
      cyl(g, oak, s * 8.72, 1.06, z, 0.345, 0.101)
      for (let i = 0; i < 3; i++)
        ring(g, ivory, s * 8.72, 0.66 + i * 0.093, z, 0.315, 0.054)
    }
    counter(g, s * 7.92, 0, 1.45, 8.91)
    counter(g, s * 5.22, -5.34, 6.74, 1.38)
    counter(g, s * 6.48, 5.25, 3.92, 1.28)
    // low front fence with red and white life preservers
    box(g, dark, s * 2.31, 0.174, 5.7, 4.55, 0.3, 0.16)
    box(g, oak, s * 2.31, 0.36, 5.7, 4.55, 0.16, 0.245)
    for (const x of [2.24, 4.51]) {
      cyl(g, dark, x * s, 0.2, 5.76, 0.13, 0.77)
      cyl(g, oak, x * s, 0.621, 5.76, 0.151, 0.095)
    }
    buoy(g, s * 2.23, 0.12, 6.13, true)
    plant(g, s * 7.88, 1.065, -5.17, 1.27)
    plant(g, s * 7.97, 1.065, 5.27, 0.75)
  }
  counter(g, 0, 0, 4.86, 1.24)
  for (const x of [-1.21, 1.21]) {
    box(g, wood, x, 1.114, 0, 1.67, 0.137, 1.117, 0.066)
    box(g, oak, x, 1.187, 0, 1.61, 0.045, 1.064, 0.038)
    for (let i = 0; i < 6; i++) {
      box(
        g,
        i % 2 ? 0xe29c54 : 0xffbf6b,
        x + 0.065,
        1.2115,
        -0.417 + i * 0.161,
        1.33,
        0.005,
        0.021,
        0,
      )
    }
    box(g, dark, x - 0.65, 1.219, 0, 0.078, 0.013, 0.33)
  }
  for (const i of [-1, 1]) bottle(g, i * 0.16, -0.29, i === 1 ? red : gold)
  // One counter is a waiting seat. The other stays free for the gull.
  towel(g, 3.416, -5.317, red, 2.18, true)
  towel(g, -3.47, -5.38, 0xff9447, 1.96)
  loaf(g, -6.08, -5.22, 1.05)
  teapot(g, 5.69, -5.229, 0x35b6b4)
  plate(g, 6.558, -5.264, 2)
  towel(g, 5.401, 5.269, red, 1.157, true)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++)
      box(
        g,
        0xffdd98,
        side * (0.26 + 0.66 * i),
        0.451,
        5.72,
        0.328,
        0.01,
        0.029,
        0,
      )
    for (let j = 0; j < 5; j++)
      box(
        g,
        0xfecc7c,
        8.874 * side,
        0.208,
        -4.372 + j * 2.212,
        0.111,
        0.036,
        0.897,
        0.012,
      )
  }
  const crates = Object.fromEntries(
    ['t', 'm', 'p'].map((k) => {
      const root = group(scene)
      crate(root, 0, 0, k)
      return [k, pack(root)]
    }),
  )
  const oils = group(scene)
  for (const x of [-8.19, -7.64])
    bottle(oils, x, -0.055, x < -7.9 ? teal : gold)
  pack(oils)
  for (const z of [-1.86, 1.86]) {
    const p = group(g, 7.86, 1.079, z)
    box(p, ink, 0, 0.087, 0, 1.45, 0.185, 1.62, 0.073)
    ring(p, 0xff8323, 0, 0.209, 0, 0.51, 0.068)
    cyl(p, red, 0, 0.5, 0, 0.585, 0.522, 0.49)
    cyl(p, ink, 0, 0.765, 0, 0.544, 0.023)
    ring(p, ivory, 0, 0.769, 0, 0.56, 0.049)
    for (const i of [-1, 1])
      box(p, ink, i * 0.657, 0.627, 0, 0.277, 0.146, 0.227)
    for (const i of [-1, 1])
      cyl(
        p,
        i === 1 ? gold : red,
        0.355 * i,
        0.103,
        0.824,
        0.076,
        0.044,
      ).rotation.x = 1.57
  }
  plate(g, 7.96, 0, 3)
  // Serving booth with scalloped striped awning, brass bell, rug and bunting.
  const stripes = group(scene, 0, 0, -0.8)
  drawRear(group(g, 0, 0, -0.8))
  pack(stripes)
  function drawRear(g) {
    counter(g, 0, -4.54, 3.61, 1.36)
    box(g, 0x127e81, 0, 0.023, -3.25, 3.72, 0.036, 1.007)
    box(g, 0x42b9a5, 0, 0.044, -3.25, 3.49, 0.017, 0.84)
    for (let i = -1; i <= 1; i++)
      for (const s of [-1, 1])
        box(
          g,
          ivory,
          i * 0.75 + s * 0.113,
          0.056,
          -3.25,
          0.352,
          0.015,
          0.1,
        ).rotation.y = -s * 0.672
    for (const s of [-1, 1])
      box(g, dark, s * 1.91, 1.685, -4.908, 0.17, 2.61, 0.17)
    box(g, dark, 0, 2.686, -4.91, 4.08, 0.164, 0.21)
    for (let i = -4; i <= 4; i++) {
      const c = i % 2 ? ivory : 0xffffff
      const panel = i % 2 ? g : stripes
      box(panel, c, i * 0.5, 2.82, -4.81, 0.508, 0.144, 1.45, 0.06).rotation.x =
        0.374
      box(panel, c, i * 0.5, 2.472, -4.135, 0.496, 0.383, 0.172, 0.08)
      ball(panel, c, i * 0.5, 2.332, -4.122, 0.249, 0.158, 0.086)
    }
    sign(g, 0, 2.877, -4.21, 0.901)
    for (const s of [-1, 1]) {
      ball(g, gold, s * 1.912, 3.34, -5.323, 0.133)
      ball(g, red, s * 1.912, 3.092, -5.323, 0.107, 0.22, 0.107)
    }
    cyl(g, ink, 1.29, 1.144, -4.52, 0.256, 0.111)
    ball(g, gold, 1.29, 1.208, -4.52, 0.232, 0.215, 0.23)
    ball(g, dark, 1.29, 1.43, -4.52, 0.061)
    box(g, oak, 0, 1.11, -4.49, 1.7, 0.074, 0.97)
    plate(g, -1.28, -4.48, 2)
    for (const s of [-1, 1]) {
      // Aqua tiled backsplash and wall shelf.
      box(g, teal, 6.54 * s, 1.238, -5.175, 4.19, 1.45, 0.162)
      for (let j = 0; j < 2; j++)
        for (let i = 4; i < 11; i++)
          box(
            g,
            (i + j) % 2 ? 0xb5e7ce : 0xd8f3d8,
            s * (2.25 + 0.607 * i),
            1.286 + j * 0.429,
            -5.07,
            0.585,
            0.417,
            0.076,
          )
      box(g, oak, 6.535 * s, 1.994, -5.114, 4.28, 0.142, 0.344)
      box(g, dark, 3.159 * s, 0.94, -5.159, 2.56, 0.339, 0.28)
      box(g, oak, 3.159 * s, 1.134, -5.159, 2.56, 0.066, 0.28)
      if (s < 0) {
        for (const i of [-1, 0, 1])
          bottle(
            g,
            s * (5.02 + i * 0.354),
            -4.51,
            [0xcc4927, gold, 0x479745][i + 1],
          )
      }
      for (const j of [-1, 1]) {
        cyl(g, 0x76aa39, s * (6.59 + j * 0.249), 2.04, -5.138, 0.119, 0.126)
        ball(
          g,
          j === 1 ? 0xff6124 : 0xffc537,
          s * (6.59 + j * 0.249),
          2.15,
          -5.138,
          0.136,
        )
      }
    }
  }
  const leftFront = group(g, -1.4, 0, 0.8),
    rightFront = group(g, 1.4, 0, 0.8)
  // dish basin and tap
  box(leftFront, 0x708996, -4.676, 1.08, 4.411, 2.141, 0.071, 1.075, 0.069)
  box(leftFront, 0x78d9e3, -4.676, 1.129, 4.411, 1.937, 0.035, 0.884)
  cyl(leftFront, 0xb6d0d4, -4.712, 1.376, 4, 0.069, 0.558)
  box(leftFront, 0xd4e6e4, -4.712, 1.632, 4.223, 0.148, 0.14, 0.586)
  for (const x of [-5.024, -4.4]) cyl(leftFront, red, x, 1.23, 4, 0.087, 0.144)
  for (let j = 0; j < 13; j++) {
    const x = -5.43 + 1.33 * (((j * 781) % 120) / 120),
      z = 4.1 + ((j * 73) % 51) / 76
    ball(
      leftFront,
      j % 3 ? 0xfffbf3 : 0xaffbff,
      x,
      1.157,
      z,
      0.083 - 0.01 * (j % 5),
      0.047,
      0.079,
    )
  }
  plate(rightFront, 3.964, 4.54, 3)
  box(rightFront, 0x547176, 5.457, 1.121, 4.462, 1.127, 0.22, 1.141, 0.094)
  box(rightFront, ink, 5.457, 1.234, 4.462, 0.867, 0.025, 0.887)
  for (const s of [-1, 1])
    box(rightFront, ivory, 5.457, 1.264, 4.462, 0.686, 0.032, 0.1).rotation.y =
      s * 0.8
  pack(g)
  const lanterns = group(scene)
  const bulbs = []
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = sign * (4.664 + i * 1.145)
      cyl(lanterns, dark, x, 2.27, -5.9, 0.045, 0.76)
      cyl(lanterns, gold, x, 2.67, -5.9, 0.17, 0.12)
      ball(lanterns, 0xf34c29, x, 2.34, -5.9, 0.28, 0.345, 0.28)
      cyl(lanterns, ivory, x, 2.34, -5.9, 0.284, 0.124)
      cyl(lanterns, gold, x, 2.02, -5.9, 0.14, 0.15)
      bulbs.push({ x, i })
    }
  }
  pack(lanterns)
  lanterns.children[0].material.emissive.setHex(0xa3430c)
  const spark = group(scene)
  const particles = Array.from({ length: 46 }, (_, i) => {
    const m = ball(spark, 0xffdda1, 0, 0, 0, 0.06, 0.06, 0.06)
    m.castShadow = false
    return m
  })
  const glow = new T.MeshBasicMaterial({ color: 0xffed9a })
  const flower = new T.MeshBasicMaterial({ color: 0xff92b0 })
  let petals = false
  const lights = bulbs
    .filter(({ i }) => i === 1)
    .map(({ x }) => {
      const a = new T.PointLight(0xff9537, 0, 3.3)
      a.position.set(x, 2.8, -5.25)
      scene.add(a)
      return a
    })
  return {
    set(game) {
      const { level, stations } = game
      const side = level.mirror ? -1 : 1
      g.scale.x = oils.scale.x = side
      oils.visible = level.menu.replace('x', '').length < 3
      for (const [k, o] of Object.entries(crates)) {
        const s = stations[k]
        o.visible = !!s
        if (s) o.position.set(s.x, 0, s.z)
      }
      const color = level.night
        ? 0xddd9ff
        : level.tasting
          ? 0xffe6f4
          : level.feature === 'x'
            ? 0xffd3a5
            : 0xffffff
      stripes.children[0].material.color.setHex(level.canopy || red)
      g.children[0].material.color.setHex(color)
      floor.material.color.setHex(
        level.night ? 0xf4e7fc : level.tasting ? 0xffedf6 : 0xffffff,
      )
      petals = level.tasting && !level.night
      lanterns.visible = !!level.night
      spark.visible = petals || !!level.night
      for (const m of particles) m.material = petals ? flower : glow
      lights.forEach((l) => (l.intensity = level.night ? 2 : 0))
    },
    update(t) {
      if (!spark.visible) return
      particles.forEach((m, i) => {
        const phase = (t * 0.2 + i * 0.407) % 1
        const r = Math.sin(phase * Math.PI)
        const x = ((i * 7.913) % 24) - 12,
          z = ((i * 4.561) % 17) - 8.5
        m.position.set(
          x + Math.sin(t + i) * 0.41,
          petals ? (1 - phase) * 5 : 0.8 + 1.2 * phase,
          z + (petals ? phase * 1.4 : 0),
        )
        m.rotation.set(t * 2, i, t * 1.5 + i)
        m.scale.set(
          r * (petals ? 0.093 : 0.041),
          r * 0.038,
          r * (petals ? 0.023 : 0.041),
        )
      })
    },
  }
}
// A visitor flies in with the limited-time ticket. Wing, feet and body
// have independent pivots for approach, landing and takeoff.
export function gull(scene) {
  const bird = group(scene),
    body = group(bird)
  ball(body, 0xfffdf3, 0, 0.32, 0, 0.48, 0.48, 0.43)
  ball(body, 0xfffdf3, 0, 0.79, 0.086, 0.42, 0.37, 0.37)
  for (const side of [-1, 1]) {
    ball(body, 0x3a2822, 0.18 * side, 0.825, 0.412, 0.044, 0.063, 0.035)
    ball(body, 0xff9f7d, 0.253 * side, 0.726, 0.36, 0.063, 0.036, 0.047)
    ball(body, gold, 0.178 * side, -0.098, 0.088, 0.134, 0.068, 0.17)
  }
  ball(body, 0xff9323, 0, 0.72, 0.482, 0.14, 0.069, 0.168)
  ring(body, red, 0, 0.58, 0, 0.409, 0.053)
  cyl(body, 0x215c91, 0, 1.11, 0.08, 0.251, 0.129, 0.204)
  cyl(body, ivory, 0, 1.208, 0.08, 0.292, 0.106, 0.253)
  ball(body, gold, 0, 1.089, 0.309, 0.059)
  pack(body)
  const wings = [-1, 1].map((side) => {
    const wing = group(bird, side * 0.38, 0.45, 0)
    ball(wing, 0xbddef0, 0, 0.25, 0, 0.123, 0.38, 0.22)
    ball(wing, 0x52769a, 0, 0.578, 0, 0.074, 0.153, 0.149)
    return pack(wing)
  })
  const shadow = ball(scene, 0x925733, 0, 0, 0, 0.4, 0.023, 0.32)
  let last,
    land = 0
  return (g, t, dt) => {
    if (g !== last) land = 0
    last = g
    land = Math.min(1, Math.max(0, land + dt * (g.express ? 1.1 : -1.36)))
    bird.visible = land > 0
    shadow.visible = land > 0.95
    if (!land) return
    const u = (1 - land) ** 2,
      side = g.level.mirror ? 1 : -1
    const height = 1.5 + u * 4.5 + 0.048 * Math.sin(t * 4)
    bird.position.set(side * (3.52 + u * 6), height, -5.23 + u * 6.8)
    bird.rotation.y = -side * (0.25 + u)
    bird.rotation.z = 0.073 * Math.sin(t * 3)
    shadow.position.set(3.52 * side, 1.192, -5.24)
    wings.forEach(
      (w, i) =>
        (w.rotation.z =
          (i ? 1 : -1) *
          (land < 1
            ? -1.42 + Math.sin(t * 21) * 0.85
            : -2.64 + Math.sin(t * 3) * 0.18)),
    )
  }
}
