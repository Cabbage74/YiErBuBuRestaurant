// Set dressing lives outside the walkable kitchen. Only the water, boats,
// fish and a few light sources move. Each port's scenery is batched once.
import * as T from 'three'
import { levels } from './levels.js'
import { ball, box, cyl, food, group, pack, ring, tau } from './shapes.js'

const cream = 0xfff7da,
  red = 0xf3492d,
  golden = 0xffbc36,
  wood = 0x8e4b2f,
  blue = 0x126489
function patch(p, x, z, r) {
  const g = group(p, x, -0.8, z)
  g.scale.setScalar(r)
  ball(g, 0x77d5c1, 0, -0.24, 0, 1.87, 0.59, 1.39)
  ball(g, 0xf8c980, 0, -0.17, 0, 1.77, 0.62, 1.25)
  ball(g, 0xffe8a7, 0, 0.02, 0, 1.56, 0.49, 1.1)
  for (let i = 0; i < 6; i++) {
    const a = 2.41 * i
    ball(
      g,
      [0xbd8270, 0xf1ad73, 0xfffbce][i % 3],
      Math.cos(a) * 1.43,
      0.26,
      Math.sin(a) * 1.02,
      0.08 + (i % 3) * 0.048,
      0.12,
      0.13,
    )
  }
  for (const s of [-1, 1]) {
    const grass = group(g, s * 1.14, 0.27, 0.11 + s * 0.21)
    for (let i = -1; i <= 1; i++)
      ball(
        grass,
        i ? 0x27a77e : 0x8acf59,
        i * 0.15,
        0.23,
        0.04 * i,
        0.115,
        0.37,
        0.14,
      ).rotation.z = -i * 0.52
  }
  return g
}
function palm(g) {
  for (let i = 0; i < 5; i++)
    cyl(
      g,
      i % 2 ? wood : 0xbf7741,
      i * 0.048,
      0.53 + 0.21 * i,
      0,
      0.17,
      0.246,
      0.214,
    ).rotation.z = -0.17
  const leaves = group(g, 0.22, 1.52, 0)
  leaves.rotation.y = 0.74
  for (let i = 0; i < 9; i++) {
    const stalk = group(leaves)
    stalk.rotation.y = 2.4 * i
    const col = [0x168862, 0x4eb246, 0x95c941][i % 3]
    const tilt = (i % 3) * 0.205
    ball(stalk, col, 0, 0.14, 0.58, 0.334, 0.12, 0.788).rotation.x =
      -0.43 + tilt
    ball(
      stalk,
      col,
      0,
      0.23 - tilt * 0.74,
      1.11,
      0.271,
      0.108,
      0.56,
    ).rotation.x = 0.39 + tilt
    ball(stalk, 0xabd259, 0, 0.264, 0.53, 0.025, 0.022, 0.545).rotation.x =
      -0.43 + tilt
  }
  for (let i = 0; i < 3; i++)
    ball(
      leaves,
      0xe8872f,
      0.374 * Math.cos(2.09 * i),
      0.225,
      0.36 * Math.sin(i * 2.09),
      0.257,
    )
}
function lighthouse(g) {
  cyl(g, 0x984732, 0, 0.55, 0, 0.776, 0.23, 0.814)
  for (let i = 0; i < 4; i++)
    cyl(
      g,
      i % 2 ? red : cream,
      0,
      0.855 + 0.454 * i,
      0,
      0.615 - i * 0.061,
      0.456,
      0.676 - i * 0.061,
    )
  for (const s of [-1, 1]) {
    box(g, blue, s * 0.328, 1.59, 0.411, 0.165, 0.286, 0.154)
    box(g, golden, s * 0.33, 1.59, 0.457, 0.076, 0.197, 0.105)
  }
  cyl(g, blue, 0, 2.44, 0, 0.594, 0.18, 0.541)
  cyl(g, 0xffda5a, 0, 2.746, 0, 0.39, 0.484)
  for (let i = 0; i < 5; i++)
    cyl(
      g,
      blue,
      Math.sin(i * 1.257) * 0.405,
      2.743,
      Math.cos(i * 1.257) * 0.405,
      0.04,
      0.49,
    )
  cyl(g, red, 0, 3.15, 0, 0.051, 0.43, 0.633)
  ball(g, golden, 0, 3.39, 0, 0.103)
  box(g, wood, 0, 0.87, 0.62, 0.295, 0.462, 0.085)
}
function petals(g) {
  cyl(g, wood, 0, 0.96, 0, 0.21, 1.196, 0.33)
  for (let i = 0; i < 6; i++) {
    const h = group(g, 0, 1.03, 0)
    h.rotation.y = i * 2.41
    cyl(h, wood, 0.34, 0.41, 0, 0.11, 0.95, 0.156).rotation.z = -0.65
    const y = 1.01 + 0.32 * Math.cos(i * 3.79)
    ball(
      h,
      [0xfb87a1, 0xff91bd, 0xffb6c9][i % 3],
      0.771,
      y,
      0,
      0.831,
      0.68,
      0.68,
    )
    ball(h, 0xffc8d5, 0.668, y + 0.31, 0.29, 0.567, 0.419, 0.472)
    for (let j = 0; j < 3; j++)
      ball(
        h,
        0xfff1e4,
        0.46 + j * 0.254,
        y + 0.685,
        0.19 * j,
        0.095,
        0.054,
        0.103,
      )
  }
  ball(g, 0xff9fb9, 0.04, 2.64, 0, 0.91, 0.69, 0.913)
  ball(g, 0xffcdd6, -0.218, 2.875, 0.311, 0.677, 0.439, 0.575)
}
function harvest(g) {
  for (const i of [-1, 1]) {
    box(g, wood, i * 0.61, 0.996, -0.265, 0.13, 1.68, 0.15)
    box(g, 0xf39737, 0, 1.71, -0.25, 1.61, 0.26, 0.084)
    for (let j = 0; j < 3; j++)
      ball(
        g,
        0x729f38,
        i * (0.64 + 0.125 * j),
        0.75,
        0.07,
        0.14,
        0.45,
        0.17,
      ).rotation.z = -i * 0.41 * j
  }
  for (const [x, y, z, r] of [
    [-0.62, 0.39, 0.23, 1.12],
    [0.647, 0.34, 0.287, 1.26],
    [0.02, 0.56, -0.11, 2.244],
  ])
    food(g, 'p', x, y, z, r)
}
function lanternPair(g) {
  for (const sign of [-1, 1]) {
    cyl(g, wood, sign * 0.75, 1.37, 0, 0.087, 2.21)
    box(g, wood, 0, 2.29, 0, 1.96, 0.127, 0.137)
    const x = 0.38 * sign
    ball(g, sign > 0 ? 0xff6a37 : 0xffbb44, x, 1.662, 0, 0.354, 0.489, 0.34)
    for (const side of [-1, 1]) {
      cyl(g, 0x683330, x, 1.666 + side * 0.494, 0, 0.206, 0.118)
      ring(g, golden, x, 1.666 + side * 0.234, 0, 0.31, 0.025)
    }
    cyl(g, 0xffb126, x, 1.01, 0, 0.074, 0.325, 0.116)
  }
}
function sail(p, x, y, z, r, side) {
  const g = group(p, x, y, z)
  g.scale.setScalar(r)
  g.rotation.y = side * 0.385
  // A planked hull, two bowed sails and a flying pennant.
  function hull(c, y, w, h, d) {
    const o = ball(g, c, 0, y, 0, w, h, d)
    return o
  }
  hull(0x0c7a86, -0.167, 1.578, 0.206, 0.966)
  hull(0xd75839, 0.06, 1.39, 0.419, 0.66)
  hull(cream, 0.225, 1.426, 0.31, 0.701)
  hull(0xae5b34, 0.402, 1.28, 0.2, 0.616)
  hull(0xfab558, 0.439, 1.206, 0.171, 0.552)
  for (let i = -1; i < 2; i++)
    box(g, wood, i * 0.624, 0.575, 0, 0.168, 0.104, 0.996)
  cyl(g, wood, 0.039, 1.68, 0, 0.044, 2.33)
  const flag = cyl(g, red, 0.318, 2.741, 0, 0.005, 0.582, 0.186)
  flag.rotation.z = -Math.PI / 2
  for (const s of [-1, 1]) {
    const c = s < 0 ? cream : 0xffc238
    const h = s < 0 ? 1.788 : 1.395
    const wing = cyl(g, c, s * 0.418, 0.781 + h * 0.5, 0, 0.013, h, 0.649)
    wing.scale.z = 0.37
    wing.rotation.z = s * 0.31
    box(g, c, s * 0.566, 0.769, 0, 1.132, 0.074, 0.207)
  }
  return pack(g)
}
function shoal(scene, side) {
  const g = group(scene)
  for (let i = 0; i < 6; i++) {
    const a = group(g, 0.71 * Math.sin(i * 4.06), 0, i * 0.82)
    a.rotation.y = ((i * 0.67) % 1) - 0.52
    a.scale.setScalar(0.57 + 0.3 * Math.sin(i * 2.31))
    ball(a, blue, 0, 0, 0, 0.203, 0.047, 0.495)
    for (const s of [-1, 1]) {
      ball(a, blue, s * 0.111, 0, 0.487, 0.09, 0.039, 0.196).rotation.y =
        s * 0.67
      ball(a, blue, s * 0.15, 0, -0.071, 0.12, 0.035, 0.064)
    }
  }
  pack(g)
  const mesh = g.children[0]
  mesh.material = new T.MeshBasicMaterial({
    color: 0x005071,
    transparent: true,
    opacity: 0.29,
    depthWrite: false,
  })
  mesh.castShadow = mesh.receiveShadow = false
  g.rotation.y = side > 0 ? 0 : Math.PI
  return g
}

export function sea(scene) {
  const reef = new T.TextureLoader().load('assets/reef.jpg')
  // The sea bed is a fixed painted underlay, seen through a second,
  // animated surface with reflected light, contact darkening and foam.
  const water = new T.ShaderMaterial({
    uniforms: {
      bed: { value: reef },
      time: { value: 0 },
      season: { value: 0 },
      night: { value: 0 },
      deep: { value: new T.Color() },
      foam: { value: new T.Color() },
    },
    vertexShader: `
      varying vec2 xy,screen;
      void main(){
        xy=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        screen=.5+.5*gl_Position.xy;
      }`,
    fragmentShader: `
      varying vec2 xy,screen;
      uniform float time,season,night;
      uniform vec3 deep,foam;
      uniform sampler2D bed;
      void main(){
        vec2 p=xy*vec2(1.08,2.);
        float t=time*.56;
        float r=sin(p.x+sin(p.y+t)*.75)+sin(p.y+sin(p.x*.6+t)*1.21)+.5*cos(p.x-p.y+t);
        float d=length(max(abs(xy-vec2(.22,-.53))-vec2(8.92,5.95),0.));
        vec3 layer=texture2D(bed,screen).rgb;
        float glow=dot(layer,vec3(.14,.72,.14));
        vec3 tide=mix(deep,foam,clamp(glow*1.49-.52+.041*r,0.,1.));
        vec3 col=mix(layer,tide,season);
        col+=(glow-.58)*season*(.33-.16*night);
        float skew=sin(p.y*3.2-t*1.5+sin(p.x*.38))*cos(p.x*.9+t);
        float shine=smoothstep(.52,.94,skew)*smoothstep(.75,2.2,r);
        float ring=abs(d-.91-.124*r-.071*skew);
        float ripple=1.-smoothstep(.016,.073,ring);
        ripple+=.42*(1.-smoothstep(.0,.055,abs(ring-.17)));
        col*=.62+.38*smoothstep(.04,1.55,d+.03*r);
        col+=vec3(.185,.22,.154)*shine*(1.-.42*night);
        col=mix(col,vec3(.92,1.,1.),ripple*(.42+.226*skew-.17*night));
        gl_FragColor=vec4(col,1.);
      }`,
  })
  const plane = new T.Mesh(new T.PlaneGeometry(110, 110), water)
  plane.rotation.x = -Math.PI / 2
  plane.position.y = -0.79
  scene.add(plane)
  const shoals = [shoal(scene, -1), shoal(scene, 1)]
  const ports = new Map()
  const boats = [sail(scene, 0, 0, 0, 0.685, 1), sail(scene, 0, 0, 0, 0.59, -1)]
  function port(i) {
    const g = group(scene)
    if (i === 0) {
      lighthouse(patch(g, 11.59, -4.995, 0.758))
      palm(patch(g, -11.953, 6.23, 0.991))
    } else if (i === 1) {
      harvest(patch(g, -11.57, -5.26, 1.03))
      palm(patch(g, 11.75, 6.15, 0.82))
    } else if (i === 2) {
      petals(patch(g, -11.57, -4.8, 0.891))
      petals(patch(g, 11.84, 5.04, 1.013))
    } else if (i === 3) {
      lighthouse(patch(g, -11.81, 5.4, 0.88))
    } else if (i === 4) {
      lanternPair(patch(g, 11.68, -5.8, 0.94))
      lanternPair(patch(g, -11.57, 5.97, 1.07))
    } else {
      lighthouse(patch(g, -11.69, -4.91, 0.809))
      petals(patch(g, 11.853, 5.99, 0.82))
    }
    pack(g)
    if (i >= 4) {
      g.children[0].material.color.setHex(0x9d9cde)
      g.children[0].material.emissive.setHex(0x171128)
    }
    return g
  }
  let last, current
  draw.reef = reef
  return draw
  function draw(t, level) {
    if (level !== last) {
      last = level
      const i = Math.max(0, levels.indexOf(level))
      if (current) current.visible = false
      if (!ports.has(i)) ports.set(i, port(i))
      current = ports.get(i)
      current.visible = true
      water.uniforms.season.value = [0.16, 0.46, 0.72, 0.97, 0.98, 1][i]
      water.uniforms.night.value = Number(!!level.night)
      water.uniforms.deep.value.set(level.sea[0]).convertLinearToSRGB()
      water.uniforms.foam.value.set(level.sea[1]).convertLinearToSRGB()
      boats[0].visible = i !== 2 && i !== 4
      boats[1].visible = i === 3
      for (const boat of boats)
        boat.children[0].material.color.setHex(
          level.night ? 0xcbbaff : 0xffffff,
        )
    }
    water.uniforms.time.value = t
    boats.forEach((o, i) => {
      if (!o.visible) return
      const s = i || level.mirror || level.sea === levels[5].sea ? 1 : -1
      o.position.set(
        s * (11.434 + 0.264 * Math.sin(t * 0.455 + i)),
        -0.613 + 0.088 * Math.sin(t * 1.77),
        i ? 2.46 : 1.88 * Math.cos(t * 0.18) - 1.85,
      )
      o.rotation.z = 0.068 * Math.cos(t * 1.638 + i)
      o.rotation.x = 0.121 * Math.cos(t * 0.997 + i)
    })
    shoals.forEach((o, i) => {
      const d = i ? 1 : -1
      o.position.set(
        d * (10.427 + 1.109 * Math.sin(t * 0.724 + i)),
        -0.723,
        d * (12.77 - ((t * 0.854 + i * 13.5 + 6.3) % 31)),
      )
      o.rotation.y = (i ? 0 : Math.PI) + 0.46 * Math.cos(t * 0.74 + i)
    })
  }
}
