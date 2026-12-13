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
function plant(p, x, y, z, s = 1) {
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
function buoy(g, x, y, z, rotate = false) {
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
    box(g, 0xffcf65, dx, 0.626, z + d / 2 + 0.055, 0.32, 0.07, 0.078)
  }
  box(g, wood, x, 0.879, z, w + 0.13, 0.14, d + 0.16, 0.062)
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
export function island(scene) {
  const g = group(scene)
  box(g, dark, 0, -0.603, 0, 18.24, 0.75, 12.33, 0.25)
  box(g, wood, 0, -0.42, 0, 18.45, 0.38, 12.44, 0.175)
  box(g, oak, 0, -0.2, 0, 18.56, 0.184, 12.51, 0.08)
  box(g, 0xb88455, 0, -0.091, 0, 18.08, 0.16, 12.24)
  // Porcelain floor and the timber apron.
  for (let j = -5; j <= 5; j++)
    for (let i = -7; i <= 7; i++)
      box(
        g,
        (i + j) % 2 ? 0xffdfb2 : 0xffebce,
        i * 1.2,
        -0.033,
        j * 1.11,
        1.187,
        0.067,
        1.097,
        0.022,
      )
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
    box(g, dark, x - 0.65, 1.214, 0, 0.078, 0.013, 0.33)
  }
  for (const i of [-1, 1]) bottle(g, i * 0.16, -0.29, i === 1 ? red : gold)
  crate(g, -7.88, -1.86, 't')
  crate(g, -7.88, 1.86, 'm')
  for (const x of [-8.19, -7.64]) bottle(g, x, -0.055, x < -7.9 ? teal : gold)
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
  drawRear(group(g, 0, 0, -0.8))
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
      const c = i % 2 ? ivory : red
      box(g, c, i * 0.5, 2.82, -4.81, 0.508, 0.144, 1.45, 0.06).rotation.x =
        0.374
      box(g, c, i * 0.5, 2.472, -4.135, 0.496, 0.383, 0.172, 0.08)
      ball(g, c, i * 0.5, 2.332, -4.122, 0.249, 0.158, 0.086)
    }
    cyl(g, ink, 1.29, 1.144, -4.52, 0.256, 0.111)
    ball(g, gold, 1.29, 1.208, -4.52, 0.232, 0.215, 0.23)
    ball(g, dark, 1.29, 1.43, -4.52, 0.061)
    box(g, oak, 0, 1.11, -4.49, 1.7, 0.074, 0.97)
    plate(g, -1.28, -4.48, 2)
    for (const s of [-1, 1]) {
      // Aqua tiled backsplash and wall shelf.
      box(g, teal, 5.29 * s, 1.238, -5.175, 6.69, 1.45, 0.162)
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 11; i++)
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
      box(g, oak, 5.28 * s, 1.994, -5.114, 6.72, 0.142, 0.344)
      plate(g, s * 4.29, -4.46, 4)
      for (const i of [-1, 0, 1])
        bottle(
          g,
          s * (2.85 + i * 0.386),
          -4.61,
          [0xcc4927, gold, 0x479745][i + 1],
        )
      plant(g, s * 5.79, 1.07, -4.398, 0.68)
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
  plate(rightFront, 3.964, 4.54, 3)
  box(rightFront, 0x547176, 5.457, 1.121, 4.462, 1.127, 0.22, 1.141, 0.094)
  box(rightFront, ink, 5.457, 1.234, 4.462, 0.867, 0.025, 0.887)
  for (const s of [-1, 1])
    box(rightFront, ivory, 5.457, 1.264, 4.462, 0.686, 0.032, 0.1).rotation.y =
      s * 0.8
  pack(g)
}
export function sea(scene) {
  const water = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `
 varying vec2 v;
 void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
 varying vec2 v;uniform float time;
 void main(){
 vec2 p=v*vec2(1.2,2.4);
 float t=time*.5;
 float r=sin(p.x+sin(p.y+t)*.73)+sin(p.y+sin(p.x*.6+t)*1.12)+.5*cos(p.x-p.y+t);
 float d=length(max(abs(v-vec2(.45,-.46))-vec2(8.9,5.95),0.));
 vec3 col=mix(vec3(.065,.673,.75),vec3(.43,.894,.83),clamp(.47+.024*v.y+.1*r,0.,1.));
 col+=.054*smoothstep(1.8,2.09,r)+.14*(1.-smoothstep(.05,.18,abs(d-1.08-.17*r)));
 col*=.74+.26*smoothstep(0.,1.,d);
 gl_FragColor=vec4(col,1.);
 }`,
  })
  const plane = new T.Mesh(new T.PlaneGeometry(80, 80), water)
  plane.rotation.x = -1.571
  plane.position.y = -0.79
  scene.add(plane)
  const decor = group(scene),
    floats = []
  for (const s of [-1, 1]) {
    for (let i = 0; i < 62; i++) {
      const x = 9.3 + ((i * 577) % 121) * 0.087,
        z = (((i * 71) % 127) - 63) * 0.182
      box(
        decor,
        0x9bf4e9,
        x * s,
        -0.76,
        z,
        0.16 + (i % 6) * 0.062,
        0.016,
        0.044,
      )
    }
    const bob = group(scene, s * 10.87, -0.635, s * 3.41)
    buoy(bob, 0, 0, 0)
    floats.push(pack(bob))
    for (const z of [-7.4, 6.9]) {
      const palm = group(decor, s * (z < 0 ? 11.57 : 12.66), -0.8, z)
      ball(palm, 0xffdc85, 0, -0.47, 0, 2.55, 0.86, 1.92)
      for (let i = 0; i < 10; i++) {
        const leaf = group(palm, 0, 0.44, 0)
        leaf.rotation.y = i * 2.4
        ball(
          leaf,
          i % 2 ? 0x129666 : 0x67be3e,
          0,
          0.49,
          1.04,
          0.42,
          0.148,
          1.31,
        ).rotation.x = (i % 3) * 0.23 - 0.4
      }
      for (let i = 0; i < 3; i++)
        ball(palm, 0xe98531, i * 0.523 - 0.59, 0.43, 0.238, 0.33)
    }
  }
  pack(decor)
  return (t) => {
    water.uniforms.time.value = t
    floats.forEach((b, i) => {
      b.position.y = -0.634 + 0.081 * Math.sin(t * 1.93 + i)
      b.rotation.z = 0.17 * Math.sin(t + i)
    })
  }
}
