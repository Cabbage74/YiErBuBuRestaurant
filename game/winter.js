// A music box floating on the bay. The snow lid, ribbon and bell turn with
// the platform. The bulbs and snow are behind the models, even in a photo.
import * as T from 'three'
import { group, ball, cyl, ring, pack, tau } from './shapes.js'

function musicBox(parent) {
  const stage = group(parent)
  const drum = group(stage)
  drum.scale.z = 0.61
  const red = 0xc6373b,
    gold = 0xffbb51,
    snow = 0xfffaf1
  cyl(drum, 0x743545, 0, -0.386, 0, 3.36, 0.134, 3.22)
  cyl(drum, red, 0, -0.239, 0, 3.447, 0.32, 3.39)
  ring(drum, gold, 0, -0.363, 0, 3.405, 0.045)
  ring(drum, gold, 0, -0.14, 0, 3.445, 0.025)
  cyl(drum, snow, 0, -0.063, 0, 3.44, 0.118, 3.469)
  ring(drum, snow, 0, -0.067, 0, 3.42, 0.074)
  // Little pearls around the edge, with a gap for the bow.
  for (let j = 0; j < 56; j++) {
    const angle = (j * tau) / 56
    if (Math.cos(angle) > 0.985) continue
    ball(
      drum,
      0xffe9a8,
      Math.sin(angle) * 3.43,
      -0.255,
      Math.cos(angle) * 3.43,
      j % 2 ? 0.029 : 0.044,
    )
  }
  const knot = group(stage, 0, -0.176, 2.166)
  for (const d of [-1, 1]) {
    const leaf = group(knot, d * 0.312, 0.009, -0.015)
    for (let i = -1; i <= 1; i++) {
      const y = 0.102 * i
      const part = ball(
        leaf,
        i ? 0x14835d : 0x25a275,
        d * (i ? 0 : 0.125),
        y,
        0,
        0.154,
        0.065,
        0.054,
      )
      part.rotation.z = d * i * 0.545
    }
    for (let i = 0; i < 3; i++) {
      const a = (i * tau) / 3
      ball(
        knot,
        0xf04439,
        d * (0.201 + Math.cos(a) * 0.066),
        0.025 + Math.sin(a) * 0.066,
        0.041,
        0.068,
      )
    }
  }
  ball(knot, 0xffc344, 0, -0.065, 0.086, 0.137, 0.13, 0.118)
  ring(knot, 0xffdd75, 0, -0.109, 0.086, 0.132, 0.016)
  ball(knot, 0x813c30, 0, -0.113, 0.2, 0.023, 0.036, 0.018)
  pack(stage)
  return stage
}

// A little cable strung high above the fitting room. Draw in the plane
// of the camera to preserve the sag and bulb spacing on wide displays.
function lights(parent) {
  const rail = group(parent)
  const wire = group(rail)
  const h = (x) => -0.67 + 0.52 * Math.cos(x * 0.992 + 0.22)
  const pts = Array.from({ length: 41 }, (_, i) => {
    const x = (i - 20) * 0.399
    return new T.Vector3(x, h(x), 0)
  })
  const cable = new T.Mesh(
    new T.TubeGeometry(new T.CatmullRomCurve3(pts), 88, 0.014, 5, false),
    new T.MeshBasicMaterial({ color: 0x392634 }),
  )
  wire.add(cable)
  const points = []
  for (let i = -11; i <= 11; i++) {
    const x = i * 0.675 + 0.108,
      y = h(x)
    cyl(wire, 0x593d31, x, y - 0.042, 0, 0.022, 0.09)
    cyl(wire, 0xcc8940, x, y - 0.104, 0, 0.048, 0.061)
    points.push(x, y - 0.182, 0)
  }
  pack(wire)
  return { rail, uniforms: bulbs(rail, points) }
}

// Two fir swags hang from the paw badge, fastened to the striped awning.
function garland(frame) {
  const trim = group(frame)
  const fir = group(trim)
  const points = []
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 24; i++) {
      const t = i / 24
      const x = side * (0.47 + t * 2.85)
      const y = 3.91 - 1.2 * t * (1 - t)
      for (const d of [-1, 1]) {
        const needle = ball(
          fir,
          [0x126140, 0x239566, 0x147a51][(i + d + 1) % 3],
          x,
          y + d * 0.047,
          0.82,
          0.107,
          0.056,
          0.052,
        )
        needle.rotation.z = side * ((t - 0.5) * 0.86 + d * 0.43)
      }
      if (i % 4 === 0) points.push(x, y, 0.914)
      if (i % 8 === 2) {
        ball(fir, 0xff352b, x, y - 0.044, 0.917, 0.072)
        ball(fir, 0xffdf8a, x - 0.02, y - 0.015, 0.981, 0.02)
      }
    }
  }
  pack(fir)
  return { trim, uniforms: bulbs(trim, points) }
}

function bulbs(parent, points) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const shader = new T.ShaderMaterial({
    uniforms: { size: { value: 1 }, time: { value: 0 }, heart: { value: 0 } },
    vertexShader: `
      varying float bright,tint;
      uniform float size,time,heart;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        bright=.85+.15*sin(position.x*1.23+time*2.1);
        tint=.5+.5*cos(position.x*4.65);
        gl_PointSize=size*(1.+.13*heart);
      }`,
    fragmentShader: `
      varying float bright,tint;
      uniform float heart;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float halo=exp(-dot(p,p)*17.);
        float core=1.-smoothstep(.088,.118,length(p*vec2(1.36,1.)));
        vec3 hue=mix(vec3(1.,.49,.13),vec3(1.,.76,.24),tint);
        vec3 glow=mix(hue,vec3(1.,.28,.25),heart*.33);
        gl_FragColor=vec4(mix(glow,vec3(1.,.82+.14*tint,.52+.14*tint),core),
          clamp(bright*halo*.52+core,0.,1.));
      }`,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const lamps = new T.Points(geo, shader)
  lamps.frustumCulled = false
  parent.add(lamps)
  return shader.uniforms
}

function snow(parent) {
  const count = 176
  const data = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    data[i * 3] = (i * 0.754877666 + 0.123) % 1
    data[i * 3 + 1] = (i * 0.569840291 + 0.519) % 1
    data[i * 3 + 2] = (i * 0.381966011 + 0.723) % 1
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(data, 3))
  const material = new T.ShaderMaterial({
    uniforms: { size: { value: 1 }, time: { value: 0 } },
    vertexShader: `
      uniform float size, time;
      varying float fade;
      void main(){
        float phase=position.x*35.+position.z*18.;
        float d=.22+.78*position.z*position.z;
        float y=fract(position.y-time*(.032+d*.058));
        float x=position.x+.018*d*sin(phase+time*(.61+d*.46))+.006*sin(time*.81);
        gl_Position=vec4(x*2.-1.,y*2.-1.,.94,1.);
        gl_PointSize=max(1.5,size*d);
        fade=(.48+.36*d+.16*sin(time*2.+phase))*smoothstep(.0,.07,min(y,1.-y));
      }`,
    fragmentShader: `
      varying float fade;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(.91,.97,1.,fade*(1.-smoothstep(.18,.5,r)));
      }`,
    transparent: true,
    depthWrite: false,
  })
  const flakes = new T.Points(geo, material)
  flakes.frustumCulled = false
  parent.add(flakes)
  return material.uniforms
}

// Two little trails meet above the hats when the bears make a wish.
function wish(parent) {
  const v = (x, y) => new T.Vector3(x, y, 0)
  const points = []
  for (const side of [-1, 1]) {
    const curve = new T.CubicBezierCurve3(
      v(0, -0.292),
      v(0.86 * side, 0.16),
      v(0.21 * side, 0.55),
      v(0, 0.168),
    )
    points.push(...curve.getSpacedPoints(14).slice(0, 14))
  }
  const geo = new T.BufferGeometry().setFromPoints(points)
  const mat = new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      size: { value: 1 },
      progress: { value: 1 },
    },
    vertexShader: `
      uniform float time, size, progress;
      varying float light;
      void main(){
        float u=mod(float(gl_VertexID),14.)/14.;
        float pulse=pow(.5+.5*cos(u*12.57-time*3.),4.);
        float on=smoothstep(u-.1,u+.05,progress*1.1);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=max(1.,size*(.63+.53*pulse)*on);
        light=on*(.75+.25*pulse);
      }`,
    fragmentShader: `
      varying float light;
      void main(){
        vec2 uv=abs(gl_PointCoord-.5);
        float sparkle=1.-smoothstep(.08,.23,length(uv)+7.*min(uv.x,uv.y));
        float core=1.-smoothstep(.03,.13,length(uv));
        gl_FragColor=vec4(mix(vec3(1.,.48,.08),vec3(1.,.97,.79),core),
          (sparkle+core+.45*exp(-dot(uv,uv)*19.))*light);
      }`,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const stars = new T.Points(geo, mat)
  parent.add(stars)
  return (visible, unit, time, portrait, progress) => {
    stars.visible = visible
    if (!visible) return
    stars.position.set(0, portrait ? 4.23 : 3.47, -2.75)
    stars.scale.setScalar(portrait ? 1.55 : 1)
    mat.uniforms.progress.value = progress
    mat.uniforms.time.value = time
    mat.uniforms.size.value = unit * (portrait ? 0.328 : 0.246)
  }
}

export function winterDisplay(scene, frame) {
  const air = group(scene)
  const flakes = snow(air)
  const shimmer = wish(air)
  let base, strand, awning
  return (visible, cam, time, title, solo, pixels, room, still) => {
    const portrait = title === 'avatar'
    const stage = visible && (portrait || title === 'wardrobe')
    air.visible = visible
    if (base) base.visible = stage
    if (awning) awning.trim.visible = visible && !stage
    if (!visible) return
    const width = cam.right - cam.left
    flakes.time.value = time
    flakes.size.value = pixels * (portrait ? 0.008 : 0.0052)
    if (strand) strand.rail.visible = stage && !portrait
    shimmer(
      stage && room.heart && !solo,
      pixels / width,
      time,
      portrait,
      still ? 1 : T.MathUtils.smoothstep(0.9 - room.happy, 0, 0.78),
    )
    if (!stage) {
      awning ??= garland(frame)
      awning.uniforms.size.value = (pixels / width) * 0.52
      awning.uniforms.time.value = time
      return
    }
    base ??= musicBox(frame)
    base.scale.setScalar(solo ? 0.62 : 1)
    if (portrait) return
    strand ??= lights(air)
    const { rail, uniforms } = strand
    rail.rotation.x = -Math.atan(5.56 / 26)
    rail.scale.setScalar(width / 14.64)
    rail.position.set(
      cam.position.x,
      cam.position.y - 5.56 + cam.top / 0.978 - 1.065,
      -5,
    )
    uniforms.size.value = pixels * 0.044
    uniforms.time.value = time
    uniforms.heart.value = room.heart ? 1 : 0
  }
}
