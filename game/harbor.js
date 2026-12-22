// A miniature floating shop for the title, photo booth and closing scenes.
// Only distant scenery is painted. The shop and crew share a live camera.
import * as T from 'three'
import { group, ball, cyl, box, ring, pack, food, tau } from './shapes.js'
import { buoy, plant } from './island.js'
import { levels, objective } from './levels.js'
import { winterDisplay } from './winter.js'
import { teaPier } from './pier.js'

const cream = 0xfff3d1,
  cherry = 0xe84c36,
  wood = 0x8f482f,
  gold = 0xffc332,
  mint = 0x209892
function cord(parent, pts, color, r) {
  const path = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p)))
  const line = new T.Mesh(
    new T.TubeGeometry(path, 38, r, 6, false),
    new T.MeshStandardMaterial({ color }),
  )
  parent.add(line)
}
function shop(parent) {
  const raft = group(parent)
  // Varnished hull, a pale rubbing strip and planks pegged into the deck.
  box(raft, 0x255a5f, 0, -0.473, 0, 7.03, 0.626, 3.998, 0.28)
  box(raft, 0xdf6943, 0, -0.479, 0, 7.106, 0.338, 4.03, 0.13)
  box(raft, cream, 0, -0.36, 0, 7.147, 0.095, 4.04, 0.041)
  box(raft, wood, 0, -0.245, 0, 7.28, 0.144, 4.133, 0.048)
  for (let i = -7; i <= 7; i++) {
    const x = i * 0.486
    box(
      raft,
      [0xf6b96f, 0xffce83, 0xfbc47d][(i + 7) % 3],
      x,
      -0.104,
      0,
      0.481,
      0.211,
      4.12,
      0.038,
    )
    for (const s of [-1, 1]) cyl(raft, wood, x, 0.002, s * 1.83, 0.032, 0.012)
  }
  const right = 0x7b3d29
  for (const d of [-1, 1]) {
    for (const z of [-1.43, 0.13]) {
      cyl(raft, right, 3.144 * d, 1.84, z, 0.096, 3.72)
      for (const y of [0.375, 2.63, 3.12])
        cyl(raft, 0xffb956, 3.144 * d, y, z, 0.125, 0.082)
    }
    const hook = group(raft, d * 3.164, 0.01, 1.68)
    cyl(hook, wood, 0, 0.283, 0, 0.153, 0.604)
    cyl(hook, 0xffc06b, 0, 0.62, 0, 0.184, 0.112)
    for (let i = 0; i < 3; i++)
      ring(hook, cream, 0, 0.36 + i * 0.067, 0, 0.158, 0.033)
    buoy(raft, d * 2.16, -0.273, 2.14, true)
    const crate = group(raft, 2.8 * d, 0, 0.8)
    crate.rotation.y = -d * 0.23
    for (let i = 0; i < 3; i++)
      box(
        crate,
        i === 1 ? 0xd58144 : 0xf4a454,
        0,
        0.086 + i * 0.161,
        0,
        0.94,
        0.152,
        0.87,
      )
    for (let i = 0; i < 4; i++)
      food(
        crate,
        d > 0 ? 'm' : 't',
        (i % 2) * 0.425 - 0.218,
        0.413,
        Math.floor(i / 2) * 0.37 - 0.18,
        0.743,
      )
    food(crate, d === 1 ? 'p' : 't', 0, 0.679, 0, 0.93)
    plant(raft, d * 2.734, 0.794, -1.12, 0.94)
    const lamp = group(raft, d * 3.07, 2.39, 0.36)
    cyl(lamp, right, 0, 0.417, 0, 0.023, 0.81)
    ball(lamp, 0xff982b, 0, 0, 0, 0.227, 0.306, 0.222)
    for (const k of [-1, 1]) {
      cyl(lamp, 0x964226, 0, k * 0.285, 0, 0.125, 0.08)
      ring(lamp, cream, 0, k * 0.088, 0, 0.219, 0.015)
    }
    cyl(lamp, cherry, 0, -0.428, 0, 0.042, 0.19, 0.071)
    beadFlowers(raft, d * 3.19, 1.92, 0.054, d)
  }
  box(raft, 0x276360, 0, 0.48, -1.45, 6.14, 0.919, 0.63)
  box(raft, 0xd78043, 0, 1.03, -1.44, 6.37, 0.139, 0.843)
  for (let j = -5; j <= 5; j++) {
    box(raft, mint, j * 0.55, 0.507, -1.132, 0.537, 0.829, 0.056)
    if (Math.abs(j) < 4) {
      const c = [cherry, 0x85b575, gold, 0xf08b51][(j + 4) % 4]
      cyl(raft, c, j * 0.443, 1.291, -1.42, 0.171, 0.393)
      cyl(raft, cream, j * 0.443, 1.501, -1.42, 0.186, 0.066)
      box(raft, cream, j * 0.443, 1.29, -1.25, 0.174, 0.152, 0.019)
    }
  }
  // Striped cloth wraps over the curved edge, then hangs in scallops.
  const hinge = group(raft, 0, 4, -1.84)
  hinge.rotation.x = -0.153
  const roof = group(hinge, 0, -4, 1.84)
  for (let i = -6; i <= 6; i++) {
    const x = i * 0.529,
      c = i % 2 ? cream : cherry
    box(roof, c, x, 3.664, -0.616, 0.533, 0.184, 2.47, 0.057).rotation.x = 0.278
    box(roof, c, x, 3.206, 0.56, 0.535, 0.288, 0.127, 0.047)
    ball(roof, c, x, 3.088, 0.557, 0.268, 0.175, 0.068)
    for (let n = -1; n <= 1; n++)
      box(
        roof,
        i % 2 ? 0xedb06d : 0xffbe91,
        x + 0.123 * n,
        2.979 + n * n * 0.027,
        0.616,
        0.076,
        0.013,
        0.016,
        0.006,
      ).rotation.z = n * 0.36
  }
  box(roof, wood, 0, 3.191, 0.401, 6.922, 0.11, 0.146)
  for (const d of [-1, 1]) {
    ball(roof, gold, d * 3.481, 3.19, 0.409, 0.125)
    cyl(roof, wood, d * 3.176, 4.14, -1.597, 0.094, 0.51)
    ball(roof, gold, d * 3.176, 4.406, -1.597, 0.117)
  }
  // Enamel badge: a paw print pressed into a round, gold-rimmed plate.
  const plate = group(roof, 0, 3.51, 0.678)
  plate.rotation.x = 0.15
  for (const [r, z, c] of [
    [0.523, 0, wood],
    [0.472, 0.053, cream],
    [0.408, 0.087, mint],
  ]) {
    cyl(plate, c, 0, 0, z, r, 0.092).rotation.x = Math.PI / 2
  }
  ball(plate, cream, 0, -0.069, 0.161, 0.205, 0.154, 0.053)
  for (const [x, y] of [
    [-0.224, 0.059],
    [0, 0.186],
    [0.224, 0.059],
  ])
    ball(plate, cream, x, y, 0.16, 0.083, 0.105, 0.043).rotation.z = -2 * x
  const points = Array.from({ length: 17 }, (_, i) => [
    (i - 8) * 0.4,
    -0.222 - 0.21 * Math.abs(Math.sin((i * Math.PI) / 8)),
    2.116,
  ])
  cord(raft, points, cream, 0.029)
  for (let j = -1; j <= 1; j++) {
    const x = j * 0.94
    cyl(raft, cream, x, 0.031, 1.616, 0.445, 0.055, 0.36)
    food(raft, ['st', 'sp', 'sm'][j + 1], x, 0.064, 1.616, 0.88)
  }
  pack(raft)
}
function beadFlowers(p, x, y, z, side) {
  const stem = group(p, x, y, z)
  for (let i = 0; i < 9; i++) {
    const b = group(stem, (i % 2 ? 0.097 : 0.028) * side, -i * 0.112, 0.19)
    const l = ball(b, i % 3 ? 0x60ae49 : 0x9ac852, 0, 0, 0, 0.075, 0.166, 0.059)
    l.rotation.z = (i % 2 ? -0.57 : 0.74) * side
    if (i % 4 === 0) ball(b, 0xf77945, 0.058, 0.022, 0.039, 0.064)
  }
}
function dais(parent) {
  const plinth = group(parent)
  cyl(plinth, 0x774434, 0, -0.368, 0, 2.84, 0.5, 2.48)
  cyl(plinth, mint, 0, -0.184, 0, 2.924, 0.243)
  cyl(plinth, cream, 0, -0.049, 0, 2.94, 0.087)
  ring(plinth, 0xd8893c, 0, -0.016, 0, 2.942, 0.055)
  for (let i = 0; i < 40; i++) {
    const a = (i * tau) / 40
    ball(plinth, gold, 2.92 * Math.cos(a), -0.173, 2.92 * Math.sin(a), 0.042)
  }
  pack(plinth)
}

// Three little fireworks with trailing sparks. Positions follow the same
// camera as the crew so the fireworks appear behind the flags in a photo too.
function fireworks(scene) {
  const rays = 36,
    trail = 6,
    count = 3 * rays * trail
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const geometry = new T.BufferGeometry()
  for (const [name, arr, n] of [
    ['position', positions, 3],
    ['tint', colors, 3],
    ['radius', sizes, 1],
  ])
    geometry.setAttribute(name, new T.BufferAttribute(arr, n))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute float radius;
      attribute vec3 tint;
      varying vec3 color;
      void main(){
        color=tint;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=max(1.,radius);
      }`,
    fragmentShader: `
      varying vec3 color;
      void main(){
        float r=length(gl_PointCoord-.5);
        float strength=1.-smoothstep(.16,.5,r);
        gl_FragColor=vec4(color,strength);
      }`,
  })
  const burst = new T.Points(geometry, material)
  burst.frustumCulled = false
  scene.add(burst)
  const tint = [
    [1, 0.55, 0.18],
    [1, 0.26, 0.39],
    [0.22, 0.9, 0.83],
  ]
  return (active, t, portrait, unit, pier = false) => {
    burst.visible = active
    if (!active) return
    let n = 0
    for (let i = 0; i < 3; i++) {
      const time = portrait
        ? [0.67, 0.69, 0.63][i]
        : (t + 0.42 + i * 1.17) % 3.5
      const x = (i - 1) * (pier ? 3.95 : portrait ? 3.925 : 3.23),
        y =
          (pier ? 2.0 : portrait ? 3.94 : 3.988) +
          (pier ? 0.17 : portrait ? 0.45 : 0.176) * (i % 2)
      for (let j = 0; j < rays; j++) {
        const a = (tau * j) / rays
        const heart = i === 1
        const dx = heart ? Math.sin(a) ** 3 : Math.cos(a)
        const dy = heart
          ? (13 * Math.cos(a) -
              5 * Math.cos(2 * a) -
              2 * Math.cos(3 * a) -
              Math.cos(4 * a)) /
            16
          : Math.sin(a)
        for (let k = 0; k < trail; k++, n++) {
          const u = time - k * (heart ? 0.026 : 0.046)
          const flight = u < 0.25
          const age = Math.max(0, u - 0.25)
          const radius = heart
            ? 1
            : (j % 3 === 1 ? 0.52 : j % 3 === 0 ? 1 : 0.78) +
              0.06 * Math.sin(j * 31.7)
          const r =
            (1 - Math.exp(-age * 3.8)) * (portrait || pier ? 0.63 : 1) * radius
          const light =
            Math.max(0, 1 - age / 1.52) *
            (1 - k / trail) *
            (u < 0 || (flight && j !== 0) ? 0 : 1)
          positions[n * 3] = x + dx * r
          positions[n * 3 + 1] =
            y + dy * r - 0.45 * age * age - (flight ? 1.6 * (1 - u / 0.25) : 0)
          positions[n * 3 + 2] = -2.85 + Math.sin(j * 37) * r * 0.22
          sizes[n] = unit * (k ? 0.044 : 0.086) * Math.min(1, light * 3)
          for (let c = 0; c < 3; c++)
            colors[n * 3 + c] = (tint[i][c] + (j % 5 === 0 ? 0.39 : 0)) * light
        }
      }
    }
    for (const attr of Object.values(geometry.attributes))
      attr.needsUpdate = true
  }
}

function backdrop(scene) {
  const loader = new T.TextureLoader()
  const skies = ['assets/bay.jpg', 'assets/moon.jpg', 'assets/noel.jpg'].map(
    (url) => {
      const texture = loader.load(url)
      texture.colorSpace = T.SRGBColorSpace
      texture.center.set(0.5, 0.5)
      texture.minFilter = T.LinearFilter
      texture.generateMipmaps = false
      return texture
    },
  )
  function paint(dark, aspect, holiday) {
    const bg =
      holiday && skies[2].image ? skies[2] : skies[dark || holiday ? 1 : 0]
    bg.repeat.set(Math.min(1, (aspect * 9) / 16), Math.min(1, 16 / 9 / aspect))
    // Keep the lit shore and fir tree in frame, even on a square souvenir.
    bg.offset.x = holiday ? (1 - bg.repeat.x) / 2 : 0
    scene.background = bg
  }
  paint.moon = skies[1]
  return paint
}
function wake(scene) {
  const shader = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      time: { value: 0 },
      night: { value: 0 },
      roundBase: { value: false },
    },
    vertexShader: `varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      varying vec2 v;uniform float time,night;uniform bool roundBase;
      void main(){
        float ripple=sin(v.x*7.+v.y*3.+time)*.036+sin(v.y*5.-time*.92)*.066;
        float dist=(roundBase ? length(v*vec2(1.,1.64))-3.35 : length(max(abs(v)-vec2(3.05,1.63),0.)))+ripple;
        float shade=1.-smoothstep(.15,1.54,dist);
        float foam=(1.-smoothstep(.0,.055,abs(dist-.715)))*smoothstep(-.2,.8,sin(v.x*3.+time*.68)+cos(v.y*3.1));
        float glow=(1.-smoothstep(.24,.71,dist));
        gl_FragColor=vec4(mix(vec3(.013,.216,.26)*(1.-night*.85),vec3(.77,1.,1.),foam),.56*shade+.11*glow+.42*foam);
      }`,
  })
  const shade = new T.Mesh(new T.PlaneGeometry(10.4, 7.85), shader)
  shade.rotation.x = -Math.PI * 0.5
  shade.position.set(0.057, -0.745, 0)
  scene.add(shade)
  return (t, dark, shop, holiday, solo) => {
    shader.uniforms.roundBase.value = holiday
    shader.uniforms.time.value = t
    shader.uniforms.night.value = +(dark || holiday)
    shade.position.y = holiday ? -0.411 : -0.745
    shade.scale.set(
      holiday ? (solo ? 0.62 : 1) : shop ? 1 : 0.827,
      holiday && solo ? 0.62 : 1,
      1,
    )
  }
}
export function harbor(lightScene) {
  const scene = new T.Scene()
  const cam = new T.OrthographicCamera(-8, 8, 5, -5, 0.1, 95)
  const frame = group(scene),
    dock = group(frame),
    platform = group(frame)
  const light = lightScene(scene)
  const display = fireworks(scene)
  const paint = backdrop(scene)
  const swell = wake(scene)
  let winter, evening
  shop(dock)
  dais(platform)
  const sparkles = Array.from({ length: 17 }, (_, i) => {
    const glint = group(scene)
    for (const k of [-1, 1])
      ball(
        glint,
        0xffffe5,
        0,
        0,
        0,
        k > 0 ? 0.012 : 0.074,
        k > 0 ? 0.074 : 0.012,
        0.008,
      )
    pack(glint)
    glint.children[0].material = new T.MeshBasicMaterial({ color: 0xfffbd0 })
    glint.children[0].castShadow = false
    glint.position.set(
      -11 + (i * 14.8) / 17,
      -1.02 + Math.sin(i * 53.7) * 1.08,
      5.6 + Math.cos(i * 21),
    )
    return glint
  })
  const steam = Array.from({ length: 9 }, () =>
    ball(frame, 0xfff9e8, 0, 0, 0, 0.062),
  )
  const shadow = new T.MeshBasicMaterial({
    color: 0x56260a,
    transparent: true,
    opacity: 0.17,
    depthWrite: false,
  })
  const feet = Array.from({ length: 3 }, () => {
    const o = ball(frame, 0x56260a, 0, 0.015, 0, 0.81, 0.009, 0.425)
    o.material = shadow
    o.castShadow = false
    return o
  })
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let theme
  draw.prepare = (renderer) => {
    if (evening) return
    evening = teaPier(frame, cord)
    evening(null, true)
    if (paint.moon.image) renderer.initTexture(paint.moon)
    renderer.compileAsync(scene, cam)
  }
  return draw
  function draw(renderer, rigs, actors, t, dt, title, g, wardrobe) {
    const pier = title === 'pier'
    const bay = pier ? g.bay : null
    if (pier) evening ??= teaPier(frame, cord)
    evening?.(bay, reduced.matches)
    const avatar = title === 'avatar'
    const dressing = title === 'wardrobe' || avatar
    const portrait = title === 'photo' || avatar
    const level =
      title === 'festival'
        ? levels[5]
        : title === 'home' || dressing
          ? null
          : g.level
    const solo = avatar && wardrobe.who !== 'both'
    const looks = dressing ? wardrobe.preview : wardrobe.worn
    const holiday =
      dressing && (solo ? looks[wardrobe.who] === 'noel' : wardrobe.christmas)
    const festiveShop =
      (title === 'home' || title === 'festival') && wardrobe.festiveShop
    const snowy = holiday || festiveShop
    const dark =
      !snowy && (pier || !!level?.night || (dressing && wardrobe.night))
    const lighting = snowy ? 'winter' : dark
    if (lighting !== theme) {
      theme = lighting
      light.castShadow = !snowy
      light.color.setHex(dark ? 0xffd192 : snowy ? 0xffe2bd : 0xfff3eb)
      light.intensity = snowy ? 1.63 : dark ? 1.76 : 2.04
    }
    const aspect = avatar ? 1 : portrait ? 928 / 670 : innerWidth / innerHeight
    const width = pier
      ? Math.max(8.54, aspect * 6.05)
      : avatar
        ? solo
          ? holiday
            ? 5.31
            : 5.15
          : holiday
            ? 8.36
            : 6.31
        : portrait
          ? 10.08
          : Math.max(14.64, aspect * 7.78)
    const center = portrait || pier ? 0 : -width * (dressing ? 0.209 : 0.227)
    const y = pier
      ? 1.53
      : avatar
        ? solo
          ? holiday
            ? 2.035
            : 2.16
          : 2.04
        : portrait
          ? 1.97
          : dressing
            ? 1.64
            : 1.68
    cam.position.set(center, (dressing ? 5.56 : 7.26) + y, 26)
    cam.lookAt(center, y, 0)
    cam.left = -width / 2
    cam.right = -cam.left
    cam.top = width / aspect / 2
    cam.bottom = -cam.top
    cam.updateProjectionMatrix()
    paint(dark, aspect, snowy)
    if (snowy) winter ??= winterDisplay(scene, frame)
    const still = reduced.matches || portrait
    winter?.(
      snowy,
      cam,
      still ? 0 : t,
      title,
      solo,
      avatar ? 1080 : renderer.domElement.width,
      wardrobe,
      still,
    )
    const final = pier
      ? bay.celebration > 0 && bay.celebration < 3.5
      : level === levels[5] &&
        (title === 'festival' || objective(g.level, g).stars > 0)
    display(
      final && (portrait || !reduced.matches),
      pier ? 3.5 - bay.celebration : t,
      portrait,
      (portrait ? 1392 : renderer.domElement.width) / width,
      pier,
    )
    swell(still ? 0 : t, dark || festiveShop, !dressing, holiday, solo)
    dock.visible = !dressing && !pier
    platform.visible = dressing && !holiday
    frame.position.y =
      reduced.matches || portrait ? 0 : 0.043 * Math.sin(t * 1.75)
    frame.rotation.z =
      reduced.matches || portrait ? 0 : 0.009 * Math.sin(t * 1.42)
    if (rigs.parent !== frame) frame.add(rigs)
    const scale = pier
      ? Object.values(looks).some((x) =>
          ['dream', 'star', 'winter', 'noel'].includes(x),
        )
        ? 1.17
        : 1.3
      : dressing
        ? holiday && !portrait
          ? 1.475
          : 1.63
        : 1.116
    rigs.scale.setScalar(scale)
    rigs.position.y = pier ? 0.052 : 0
    const gap = holiday
      ? 1.043 +
        0.268 * T.MathUtils.smoothstep(-Math.cos(wardrobe.yaw), -0.15, 1)
      : (Object.values(looks).includes('dream') ? 0.899 : 0.853) +
        (Object.values(looks).includes('winter')
          ? 0.087 * T.MathUtils.smoothstep(-Math.cos(wardrobe.yaw), 0, 1)
          : 0)
    for (let i = 0; i < 3; i++) {
      const side = [0, -1, 1][i] * (holiday ? -1 : 1)
      const hidden = pier
        ? !i
        : dressing &&
          (!i || (solo && wardrobe.who !== (i === 1 ? 'yier' : 'bubu')))
      const x = solo ? 0 : side * (pier ? 0.923 : dressing ? gap : 1.47),
        z = pier ? -0.283 : dressing ? 0 : i ? 0.29 : 0.42
      const bear = i ? g.bears[i - 1] : null
      const playing = bay?.actor === bear?.id && pier && bay.flash > 0
      const attending = pier && g.speaker && g.speaker !== bear?.id
      const yaw = pier
        ? -side * (attending ? 0.493 : 0.117) + 0.053 * Math.sin(t * 1.34 + i)
        : dressing
          ? wardrobe.yaw - side * (holiday ? 0.035 : 0.126)
          : -side * 0.145 + 0.069 * Math.sin(t * 1.4 + i)
      const greeting =
        !dressing && !portrait && title !== 'over' && bear?.greeting > 0
      const heartTime = pier
        ? bear?.heartTime
        : dressing && wardrobe.heart
          ? 1
          : greeting && bear.offerHeart
            ? bear.greeting
            : 0
      const wave = heartTime
        ? 0
        : pier
          ? greeting || (!still && bay.time < 1.56 && bay.time > 0.27 * (i - 1))
            ? side
            : 0
          : dressing
            ? side * (portrait || wardrobe.happy > 0 ? 1 : 0)
            : !reduced.matches &&
                !portrait &&
                (greeting || (t + 6 - i * 1.55) % 8 < 1.58)
              ? side
              : 0
      actors[i](
        {
          x,
          z,
          hidden,
          a: yaw,
          hand: '',
          step: 0,
          look: i === 1 ? looks.yier : looks.bubu,
          jaw: portrait ? null : bear?.jaw,
          portrait,
          souvenir: dressing,
          heartTime,
          wave,
          cheer: pier ? bear?.cheer : 0,
          playNote:
            playing && !still
              ? -side * Math.sin((Math.PI * bay.flash) / 0.43)
              : 0,
          lookUp:
            pier && !still
              ? bay.meteor > 0
                ? Math.sin((Math.PI * bay.meteor) / 2.4)
                : bay.lights.length
                  ? Math.max(
                      0,
                      Math.sin(
                        Math.PI *
                          Math.min(1, (bay.time - bay.lights.at(-1).start) / 6),
                      ),
                    )
                  : 0
              : 0,
          listen: attending && !still,
        },
        t,
        dt,
        dressing ? 0.21 : 0.29,
      )
      feet[i].visible = !hidden
      feet[i].scale.set(0.65 * scale, 0.009, 0.397 * scale)
      feet[i].position.set(x * scale, pier ? 0.066 : 0.017, z * scale)
    }
    steam.forEach((m, i) => {
      const q = (t * 0.92 + i * 0.314) % 1
      m.visible = !dressing && !pier
      m.position.set(
        ((i % 3) - 1) * 0.94 + 0.08 * Math.sin(i + t * 3),
        0.415 + q * 0.49,
        1.61,
      )
      m.scale.setScalar(Math.sin(Math.PI * q) * 0.059)
    })
    sparkles.forEach((s, i) => {
      s.visible = !snowy && !pier
      s.scale.setScalar(Math.max(0, Math.sin((i + 1) * 2.118 + t * 2.3)) ** 5)
    })
    if (!portrait) return renderer.render(scene, cam)
    const size = renderer.getSize(new T.Vector2())
    const ratio = renderer.getPixelRatio()
    const photo = document.createElement('canvas')
    photo.width = avatar ? 1080 : 1392
    photo.height = avatar ? 1080 : 1005
    try {
      renderer.setPixelRatio(1)
      renderer.setSize(photo.width, photo.height, false)
      renderer.render(scene, cam)
      photo.getContext('2d').drawImage(renderer.domElement, 0, 0)
      return photo
    } finally {
      renderer.setPixelRatio(ratio)
      renderer.setSize(size.x, size.y)
    }
  }
}
