import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
export const tau = 2 * Math.PI
export function group(p, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  p.add(g)
  g.position.set(x, y, z)
  return g
}
const mats = new Map(),
  geos = new Map()
function make(p, shape, c, x, y, z) {
  if (!mats.has(c))
    mats.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.83 }))
  const m = new T.Mesh(shape, mats.get(c))
  p.add(m)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function geo(key, fn) {
  if (!geos.has(key)) geos.set(key, fn())
  return geos.get(key)
}
export function box(p, c, x, y, z, w, h, d, r = 0.045) {
  const shape = geo([w, h, d, r].join(), () =>
    r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d),
  )
  return make(p, shape, c, x, y, z)
}
export function ball(p, c, x, y, z, w, h = w, d = w) {
  const size = Math.max(w, h, d)
  const detail = size < 0.105 ? 10 : size < 0.35 ? 14 : 22
  const m = make(
    p,
    geo(
      'ball' + detail,
      () => new T.SphereGeometry(1, detail, Math.ceil(detail * 0.67)),
    ),
    c,
    x,
    y,
    z,
  )
  m.scale.set(w, h, d)
  return m
}
export function cyl(p, c, x, y, z, r, h, b = r) {
  return make(
    p,
    geo(
      'c' + [r, h, b],
      () => new T.CylinderGeometry(r, b, h, Math.max(r, b) < 0.2 ? 12 : 28),
    ),
    c,
    x,
    y,
    z,
  )
}
export function ring(p, c, x, y, z, r, t) {
  const m = make(
    p,
    geo('t' + [r, t], () => new T.TorusGeometry(r, t, 6, r < 0.3 ? 18 : 36)),
    c,
    x,
    y,
    z,
  )
  m.rotation.x = Math.PI / 2
  return m
}
export function pack(g) {
  // Static parts share a single material and draw call.
  const parts = []
  g.updateWorldMatrix(true, true)
  const inv = g.matrixWorld.clone().invert()
  g.traverse((m) => {
    if (!m.isMesh) return
    // Preserve shared vertices and normals (especially on curved toys).
    const part = m.geometry.clone()
    if (!part.index)
      part.setIndex(
        Array.from({ length: part.attributes.position.count }, (_, i) => i),
      )
    part.deleteAttribute('uv')
    part.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, m.matrixWorld))
    const arr = new Float32Array(part.attributes.position.count * 3)
    for (let i = 0; i < arr.length; i += 3) m.material.color.toArray(arr, i)
    part.setAttribute('color', new T.BufferAttribute(arr, 3))
    parts.push(part)
  })
  const mesh = new T.Mesh(
    mergeGeometries(parts),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }),
  )
  mesh.castShadow = mesh.receiveShadow = true
  g.clear()
  g.add(mesh)
  return g
}
export function food(p, id, x, y, z, scale = 1) {
  const g = group(p, x, y, z)
  g.scale.setScalar(scale)
  if (id === 't') {
    ball(g, 0xf43924, 0, 0.24, 0, 0.32, 0.27, 0.31)
    for (let i = 0; i < 5; i++) {
      const a = (i * tau) / 5
      ball(
        g,
        0x54a639,
        0.1 * Math.sin(a),
        0.49,
        0.1 * Math.cos(a),
        0.054,
        0.04,
        0.14,
      ).rotation.y = a
    }
    cyl(g, 0x437733, 0, 0.53, 0, 0.036, 0.13)
  } else if (id === 'm') {
    cyl(g, 0xffedce, 0, 0.14, 0, 0.11, 0.3, 0.17)
    ball(g, 0xb96735, 0, 0.33, 0, 0.33, 0.23, 0.32)
    for (const [x, z] of [
      [-0.15, 0],
      [0.09, 0.16],
      [0.1, -0.1],
    ])
      ball(g, 0xffdc9a, x, 0.523, z, 0.05, 0.022, 0.044)
  } else if (id === 'p') {
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8
      const lobe = ball(
        g,
        i % 2 ? 0xff9213 : 0xffb31c,
        0.18 * Math.sin(a),
        0.23,
        0.18 * Math.cos(a),
        0.133,
        0.225,
        0.161,
      )
      lobe.rotation.y = a
    }
    cyl(g, 0x568027, 0, 0.465, 0, 0.052, 0.18, 0.07).rotation.z = -0.27
    ball(g, 0x70af35, 0.106, 0.454, 0, 0.124, 0.035, 0.068).rotation.z = -0.27
  } else if (id[0] === 'c') {
    for (let i = 0; i < 6; i++)
      box(
        g,
        id === 'ct' ? 0xf34325 : id === 'cp' ? 0xff981d : 0xdf9964,
        ((i % 3) - 1) * 0.23,
        0.12,
        Math.floor(i / 3) * 0.24 - 0.12,
        0.21,
        0.2,
        0.22,
      ).rotation.y = i * 0.13
  } else {
    cyl(g, 0xfff8e1, 0, 0.165, 0, 0.4, 0.31, 0.25)
    ring(g, 0x429caa, 0, 0.274, 0, 0.38, 0.025)
    cyl(
      g,
      id === 'st'
        ? 0xfa4827
        : id === 'sp'
          ? 0xffb821
          : id === 'sx'
            ? 0xfd7651
            : 0xedb474,
      0,
      0.33,
      0,
      0.35,
      0.016,
    )
    if (id === 'sx') {
      ball(g, 0xffead0, -0.155, 0.34, 0.1, 0.088, 0.043, 0.114)
      ball(g, 0xe93d17, 0.13, 0.34, 0.16, 0.092, 0.047, 0.072)
    }
    ball(g, 0x6aa136, 0, 0.35, 0, 0.13, 0.035, 0.07)
  }
  return g
}
