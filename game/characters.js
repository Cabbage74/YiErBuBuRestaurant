import * as T from 'three'
import { group, ball, cyl, ring, pack, food } from './shapes.js'

const ink = 0x412426,
  fur = 0xdaa182,
  white = 0xfffdfb,
  skin = 0xffbe92,
  hair = 0x522b21,
  red = 0xe7412e
const sides = [-1, 1]

// A thin, cocoa-coloured contour, including where the ears meet the silhouette.
const outline = new T.MeshBasicMaterial({ color: 0x492827, side: T.BackSide })
function finish(part, width = 0.019) {
  pack(part)
  const mesh = part.children[0]
  mesh.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'outgoingLight = mix(outgoingLight, diffuseColor.rgb, 0.58);\n#include <opaque_fragment>',
    )
  }
  if (!width) return
  const geo = mesh.geometry.clone(),
    pos = geo.attributes.position,
    n = geo.attributes.normal
  for (let i = 0; i < pos.count; i++)
    pos.setXYZ(
      i,
      pos.getX(i) + width * n.getX(i),
      pos.getY(i) + width * n.getY(i),
      pos.getZ(i) + width * n.getZ(i),
    )
  part.add(new T.Mesh(geo, outline))
}
function line(parent, color, points, r) {
  const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
  parent.add(
    new T.Mesh(
      new T.TubeGeometry(path, 24, r, 8, false),
      new T.MeshBasicMaterial({ color }),
    ),
  )
  for (const i of [0, points.length - 1]) ball(parent, color, ...points[i], r)
}
function rounded(parent, coat, profile, depth = 1) {
  const curve = new T.SplineCurve(profile.map(([r, y]) => new T.Vector2(r, y)))
  const mesh = new T.Mesh(
    new T.LatheGeometry(curve.getPoints(56), 64),
    new T.MeshStandardMaterial({ color: coat }),
  )
  mesh.scale.z = depth
  parent.add(mesh)
  return mesh
}
function bearHead(head, yi, eyes) {
  const coat = yi ? white : fur
  const shell = group(head)
  // Rounded temples, a little extra volume low on the cheeks, and a soft chin.
  rounded(
    shell,
    coat,
    [
      [0, -0.612],
      [0.24, -0.606],
      [0.456, -0.577],
      [0.631, -0.52],
      [0.745, -0.437],
      [0.789, -0.324],
      [0.787, -0.237],
      [0.765, -0.118],
      [0.754, 0.036],
      [0.72, 0.213],
      [0.65, 0.374],
      [0.54, 0.503],
      [0.386, 0.602],
      [0.204, 0.665],
      [0, 0.684],
    ],
    0.925,
  )
  for (const d of sides) {
    const ear = group(shell, d * 0.536, 0.485, -0.058)
    ear.rotation.y = d * 0.32
    ball(ear, yi ? ink : coat, 0, 0, 0, 0.163, 0.161, 0.129)
    if (!yi) ball(ear, ink, 0, 0, 0.104, 0.109, 0.105, 0.048)
  }
  finish(shell, 0.026)
  const details = group(head)
  for (const d of sides) {
    const cheek = group(details, 0.585 * d, -0.309, 0.491)
    cheek.rotation.y = d * 0.805
    ball(cheek, yi ? 0xffbcb9 : 0xffc575, 0, 0, 0, 0.211, 0.15, 0.043)
    const eye = group(head, 0.306 * d, -0.081, 0.645)
    ball(eye, ink, 0, 0, 0, 0.077, 0.078, 0.043)
    finish(eye, 0)
    eyes.push(eye)
  }
  const smile = group(head),
    open = group(head)
  const path = [
    [-0.076, -0.098, 0.713],
    [-0.056, -0.131, 0.713],
    [-0.023, -0.13, 0.713],
    [0, -0.105, 0.714],
    [0.023, -0.13, 0.713],
    [0.056, -0.131, 0.713],
    [0.076, -0.098, 0.713],
  ]
  line(smile, ink, path, 0.016)
  // Retain the two little curves over the tongue for both bears.
  // The upper edge of the tongue follows the smile rather than obscuring it.
  const tongue = new T.Shape()
  tongue.moveTo(-0.063, -0.127)
  tongue.quadraticCurveTo(-0.026, -0.144, 0, -0.105)
  tongue.quadraticCurveTo(0.026, -0.144, 0.063, -0.127)
  tongue.bezierCurveTo(0.109, -0.295, -0.109, -0.295, -0.063, -0.127)
  const fill = new T.Mesh(
    new T.ShapeGeometry(tongue),
    new T.MeshBasicMaterial({ color: yi ? 0xff9494 : 0xff7679 }),
  )
  fill.position.z = 0.737
  open.add(fill)
  line(
    open,
    ink,
    [
      [-0.063, -0.127, 0.735],
      [-0.069, -0.19, 0.735],
      [-0.047, -0.235, 0.735],
      [0, -0.253, 0.735],
      [0.047, -0.235, 0.735],
      [0.069, -0.19, 0.735],
      [0.063, -0.127, 0.735],
    ],
    0.013,
  )
  line(
    open,
    ink,
    path.map(([x, y]) => [
      x * 1.15,
      y === -0.105 ? -0.09 : y,
      0.742 - Math.abs(x) * 0.27,
    ]),
    0.016,
  )
  finish(smile, 0)
  finish(open, 0)
  finish(details, 0)
  return (happy) => {
    smile.visible = !happy
    open.visible = happy
  }
}

// Both purses wrap around the belly, so the strap remains visible on turns.
function satchel(suit, yi, belly) {
  const color = yi ? 0xffce51 : 0x6fd2ea,
    sign = yi ? -1 : 1
  // Follow the belly profile around both sides, with narrow stitched edges.
  const profile = belly.geometry.parameters.points
  function radius(y) {
    const i = profile.findIndex((v) => v.y >= y)
    const a = profile[i - 1],
      b = profile[i]
    return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)
  }
  for (const [low, high, c] of [
    [-0.05, -0.029, ink],
    [-0.029, 0.029, color],
    [0.029, 0.05, ink],
  ]) {
    const band = new T.PlaneGeometry(1, 1, 80, 1)
    const p = band.attributes.position
    for (let i = 0; i < p.count; i++) {
      const angle = (p.getX(i) + 0.5) * Math.PI * 2
      const y =
        0.586 - 0.186 * sign * Math.sin(angle) + (p.getY(i) > 0 ? high : low)
      const r = radius(y) + 0.013
      p.setXYZ(i, Math.sin(angle) * r, y, Math.cos(angle) * r * 0.765)
    }
    band.computeVertexNormals()
    suit.add(new T.Mesh(band, new T.MeshStandardMaterial({ color: c })))
  }
  const bag = group(suit, 0.308 * sign, 0.416, 0.42)
  bag.rotation.y = sign * 0.43
  bag.rotation.z = sign * 0.17
  ball(bag, color, 0, 0, 0, 0.292, 0.157, 0.106)
  line(
    bag,
    ink,
    [
      [-0.214, 0.056, 0.071],
      [-0.127, 0.006, 0.102],
      [0, -0.008, 0.112],
      [0.127, 0.006, 0.102],
      [0.214, 0.056, 0.071],
    ],
    0.012,
  )
}
function chefHead(head, eyes) {
  const g = group(head)
  ball(g, hair, 0, 0.012, -0.066, 0.662, 0.616, 0.581)
  ball(g, skin, 0, -0.041, 0.086, 0.591, 0.537, 0.535)
  for (const d of sides) {
    ball(g, skin, 0.582 * d, -0.14, 0.086, 0.108, 0.133, 0.104)
    ball(g, hair, 0.505 * d, 0.064, 0.286, 0.107, 0.218, 0.096)
    const eye = group(head, 0.216 * d, -0.104, 0.584)
    ball(eye, ink, 0, 0, 0, 0.056, 0.082, 0.032)
    ball(eye, white, -0.011, 0.029, 0.029, 0.015)
    finish(eye, 0)
    eyes.push(eye)
  }
  for (const [x, y, a, size] of [
    [-0.373, 0.246, 0.48, 0.154],
    [-0.204, 0.33, 0.58, 0.168],
    [0.035, 0.363, 0.66, 0.183],
    [0.317, 0.293, -0.53, 0.178],
  ]) {
    ball(
      g,
      hair,
      x,
      y,
      0.467 - Math.abs(x) * 0.241,
      size,
      0.245,
      0.113,
    ).rotation.z = a
  }
  finish(g, 0.014)
  const face = group(head)
  for (const d of sides) {
    ball(
      face,
      0xff8974,
      d * 0.346,
      -0.205,
      0.486,
      0.089,
      0.047,
      0.023,
    ).rotation.y = d * 0.68
    line(
      face,
      hair,
      [
        [d * 0.143, 0.061, 0.593],
        [d * 0.213, 0.089, 0.566],
        [d * 0.279, 0.08, 0.542],
      ],
      0.019,
    )
  }
  line(
    face,
    ink,
    [
      [-0.079, -0.218, 0.59],
      [0, -0.257, 0.585],
      [0.079, -0.218, 0.59],
    ],
    0.018,
  )
  finish(face, 0)
  const hat = group(head, 0, 0.41, -0.07)
  hat.rotation.z = -0.1
  cyl(hat, white, 0, 0.099, 0, 0.443, 0.256, 0.42)
  ring(hat, 0xffefce, 0, 0.003, 0, 0.419, 0.027)
  for (const i of [-1, 1, 0])
    ball(
      hat,
      white,
      i * 0.293,
      0.291 - Math.abs(i) * 0.082,
      0,
      0.256,
      0.226,
      0.362,
    )
  finish(hat, 0.014)
}
export function character(scene, type) {
  const chef = type === 0,
    yi = type === 1,
    coat = chef ? white : yi ? white : fur
  // The old pose pitched both pivots toward the camera, independent of yaw.
  const anchor = group(scene),
    pivot = group(anchor, 0, 0.035, 0),
    body = group(pivot)
  const headTilt = group(pivot, 0, 1.4, 0),
    head = group(headTilt)
  const eyes = [],
    arms = [],
    feet = []
  const expression = chef ? chefHead(head, eyes) : bearHead(head, yi, eyes)
  const suit = group(body)
  if (chef) {
    ball(suit, white, 0, 0.59, 0, 0.407, 0.416, 0.346)
    ball(suit, 0x216087, 0, 0.396, 0, 0.439, 0.294, 0.374)
    ball(suit, red, 0, 0.777, 0, 0.431, 0.102, 0.385)
    for (const d of sides) {
      ball(suit, red, d * 0.072, 0.677, 0.385, 0.065, 0.116, 0.038).rotation.z =
        d * 0.5
      ball(suit, 0xffce44, d * 0.24, 0.49, 0.311, 0.043)
    }
  } else {
    const belly = rounded(
      suit,
      coat,
      [
        [0, 0.19],
        [0.283, 0.193],
        [0.443, 0.209],
        [0.54, 0.249],
        [0.593, 0.339],
        [0.6, 0.452],
        [0.575, 0.614],
        [0.513, 0.764],
        [0.384, 0.865],
        [0, 0.924],
      ],
      0.765,
    )
    ball(suit, coat, 0, 0.35, -0.497, 0.109)
    satchel(suit, yi, belly)
    if (yi) {
      const bow = group(body)
      ball(bow, ink, 0, 0.844, 0, 0.477, 0.081, 0.392)
      for (const d of sides)
        ball(bow, ink, d * 0.067, 0.742, 0.432, 0.063, 0.1, 0.066).rotation.z =
          d * 0.47
      ball(bow, ink, 0, 0.798, 0.435, 0.073)
      finish(bow, 0)
    }
  }
  finish(suit, chef ? 0.019 : 0.021)
  for (const d of sides) {
    const leg = group(body, d * (chef ? 0.255 : 0.334), 0.124, 0.04)
    if (chef) ball(leg, hair, 0, 0, 0, 0.159, 0.13, 0.2)
    else if (yi) {
      // Black cloth slippers, with a low vamp and the white leg showing above it.
      ball(leg, white, 0, 0.111, 0, 0.153, 0.211, 0.155)
      ball(leg, 0x211b21, 0, -0.059, 0.042, 0.17, 0.107, 0.215)
      ball(leg, 0x171419, 0, -0.119, 0.04, 0.164, 0.047, 0.201)
    } else {
      ball(leg, coat, 0, 0.068, 0, 0.174, 0.234, 0.19)
    }
    finish(leg, chef ? 0.018 : 0.021)
    feet.push(leg)
    const arm = group(body, d * (chef ? 0.414 : 0.501), chef ? 0.71 : 0.738, 0)
    if (chef) {
      ball(arm, coat, 0, -0.16, 0, 0.091, 0.193, 0.111)
      ball(arm, skin, 0, -0.348, 0, 0.099, 0.108, 0.103)
    } else {
      ball(arm, coat, 0, -0.149, 0.064, 0.143, 0.238, 0.163)
    }
    finish(arm, chef ? 0.016 : 0.021)
    arms.push(arm)
  }
  const hands = {}
  for (const k of ['m', 't', 'ct', 'cm', 'st', 'sm'])
    hands[k] = pack(
      food(body, k, 0, chef ? 0.48 : 0.404, chef ? 0.679 : 0.743, 0.93),
    )
  let yaw = 0
  return function update(a, time, dt, tilt = 0) {
    pivot.rotation.x = -0.43 * tilt
    headTilt.rotation.x = -0.37 * tilt
    headTilt.position.z = chef ? 0 : 0.238 * tilt
    anchor.position.set(a.x, 0, a.z)
    yaw +=
      Math.atan2(Math.sin(a.a - yaw), Math.cos(a.a - yaw)) *
      (a.dodge
        ? 1 - Math.exp(-dt * 16)
        : a.moving && !chef
          ? 1
          : Math.min(dt * 17, 1))
    body.rotation.y = head.rotation.y = yaw
    const stride = a.moving ? Math.sin(a.step) : 0
    expression?.(!!a.hand || (!a.cutting && (time + type * 1.1) % 6 < 3.5))
    const bob = Math.sin(3.5 * time + type * 2)
    const chop = a.cutting ? Math.cos(a.cutting * 5 * Math.PI) : 0
    pivot.position.y = 0.036 + Math.abs(stride) * 0.07
    // Keep the chin resting against the shoulders throughout the chop cycle.
    headTilt.position.y = chef
      ? 1.333 + 0.016 * bob - 0.036 * chop
      : 1.449 + 0.008 * bob - 0.014 * chop
    // A front-facing tilt reads more strongly than the same motion in profile.
    const towardCamera = !chef && a.moving ? Math.max(0, Math.cos(yaw)) : 0
    head.rotation.z = (0.057 * stride + 0.028 * bob) * (1 - 0.55 * towardCamera)
    for (let i = 0; i < 2; i++) {
      const k = i ? 1 : -1
      feet[i].position.z = 0.04 + stride * k * (chef ? 0.189 : 0.159)
      feet[i].position.y =
        (chef ? 0.124 : 0.154) +
        Math.max(0, Math.cos(a.step) * k * (a.moving ? 0.105 : 0))
      feet[i].rotation.x = -0.25 * stride * k
      arms[i].position.z = chef ? 0 : a.hand || a.cutting ? 0.219 : 0.155
      arms[i].rotation.x = a.cutting
        ? -1.36 + chop * 0.51
        : a.hand
          ? -1.59
          : stride * k * 0.59 - (chef ? 0.1 : 0.267)
      arms[i].rotation.z = a.hand ? -k * 0.36 : k * (chef ? 0.172 : 0.205)
      eyes[i].scale.y = (time + type * 0.72 + 0.6) % 3.6 < 0.14 ? 0.25 : 1
    }
    for (const k in hands) hands[k].visible = k === a.hand
  }
}
