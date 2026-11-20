import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  Sprite,
  SpriteMaterial,
  Texture,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { TokenView } from './formacion'

/**
 * SCRUM-203 · Cancha 3D de la pizarra táctica (Three.js). Este módulo es el ÚNICO que importa
 * `three`, y solo se carga con `import()` desde Cancha3D: Three.js baja en un chunk propio al
 * entrar a la pizarra, sin tocar el bundle de las demás páginas (SCRUM-181).
 *
 * Portado del prototipo "Componente · Cancha 3D" del lienzo de diseño: carbón con líneas
 * amarillas, arcos en tiza, fichas en disco (blancas con iniciales, anillo amarillo para el
 * capitán, translúcidas para los cupos libres) y etiqueta flotante.
 *
 * - Arrastre con pointer events (cursor y dedo): raycaster sobre el plano de la cancha, solo con
 *   el botón principal, `setPointerCapture`, límites de la cancha y ficha levantada al arrastrar.
 *   La posición se informa al SOLTAR (`onMove`), no en cada cuadro: React no re-renderiza 60 veces
 *   por segundo.
 * - Un toque sin arrastre sobre una ficha la elige (`onPick`); con una ficha elegida, un toque en
 *   la cancha la lleva ahí (`onPlace`): mover sin arrastrar (alternativa de un solo puntero).
 * - Dibuja bajo demanda: el bucle corre solo mientras algo se mueve (fichas, cámara o arrastre).
 * - `prefers-reduced-motion`: sin animaciones, las fichas y la cámara saltan a su lugar.
 * - `dispose()` libera renderer, geometrías, materiales y texturas.
 */

export type CameraMode = '3d' | 'arriba'

export interface EscenaOptions {
  interactive: boolean
  reducedMotion: boolean
  onMove: (index: number, x: number, y: number) => void
  onPick: (index: number) => void
  onPlace: (x: number, y: number) => void
}

export interface Escena {
  setTokens: (tokens: readonly TokenView[], animate: boolean) => void
  setCamera: (mode: CameraMode) => void
  setSelected: (index: number | null) => void
  resize: () => void
  dispose: () => void
}

/** Medidas del mundo: cancha de 100 × 64 unidades; las fichas se mueven en 92 × 56. */
const FIELD_W = 92
const FIELD_H = 56
const LIMIT_X = 48
const LIMIT_Z = 30
/** Movimiento mínimo (px) antes de pasar a arrastre: un toque no es un arrastre. */
const DRAG_THRESHOLD = 4

const C = {
  carbon: 0x2b2f33,
  stripeA: 0x33383d,
  stripeB: 0x383d42,
  amarillo: 0xf2c230,
  tiza: 0xf4f1ea,
  blanco: 0xffffff,
  tile: 0xbdb8ae,
  tinta: '#1e2124',
}

/** tan(medio ángulo horizontal) que hace entrar la cancha con sus bandas en las dos vistas. */
const HALF_WIDTH_TAN = 0.6
/** Con la cancha a lo alto (pantalla angosta) entra con menos apertura. */
const HALF_WIDTH_TAN_NARROW = 0.47

/** Ángulo vertical (grados) para un aspecto dado: más abierto cuanto más angosta la pantalla. */
export function verticalFov(aspect: number, narrow = false): number {
  const tan = narrow ? HALF_WIDTH_TAN_NARROW : HALF_WIDTH_TAN
  const fov = (2 * Math.atan(tan / Math.max(aspect, 0.1)) * 180) / Math.PI
  return Math.min(80, Math.max(38, fov))
}

export function toWorld(x: number, y: number): { x: number; z: number } {
  return { x: (x / 100 - 0.5) * FIELD_W, z: (y / 100 - 0.5) * FIELD_H }
}

export function fromWorld(wx: number, wz: number): { x: number; y: number } {
  const clampX = Math.max(-LIMIT_X, Math.min(LIMIT_X, wx))
  const clampZ = Math.max(-LIMIT_Z, Math.min(LIMIT_Z, wz))
  const x = (clampX / FIELD_W + 0.5) * 100
  const y = (clampZ / FIELD_H + 0.5) * 100
  return { x: Math.min(100, Math.max(0, x)), y: Math.min(100, Math.max(0, y)) }
}

interface Token {
  group: Group
  target: Vector3
  mats: Material[]
  textures: Texture[]
  ring: Mesh | null
  select: Mesh
  face: Mesh
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function labelTexture(text: string, bg: string, fg: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 72
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.font = '700 30px "Instrument Sans", Arial, sans-serif'
    const w = Math.min(312, ctx.measureText(text).width + 34)
    ctx.fillStyle = bg
    roundRect(ctx, (320 - w) / 2, 8, w, 54, 14)
    ctx.fill()
    ctx.fillStyle = fg
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 160, 36)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function faceTexture(text: string, bg: string, fg: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = bg
    ctx.beginPath()
    ctx.arc(64, 64, 64, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = fg
    ctx.font = `900 ${text.length > 2 ? 38 : 46}px "Archivo Variable", Archivo, "Arial Black", Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 64, 68)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** Crea la escena sobre `canvas`. Lanza si el navegador no tiene WebGL (Cancha3D muestra el respaldo). */
export function createEscena(canvas: HTMLCanvasElement, options: EscenaOptions): Escena {
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.setClearColor(new Color(C.carbon), 1)

  const scene = new Scene()
  const camera = new PerspectiveCamera(38, 1, 0.1, 600)
  scene.add(new HemisphereLight(C.tiza, 0x1e2124, 1.15))
  const sun = new DirectionalLight(C.blanco, 1.5)
  sun.position.set(-35, 90, 45)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 50, bottom: -50, near: 10, far: 250 })
  scene.add(sun)

  buildField(scene)

  const discGeo = new CylinderGeometry(2.5, 2.5, 0.9, 48)
  const faceGeo = new CircleGeometry(2.25, 48)
  const ringGeo = new TorusGeometry(3.0, 0.3, 12, 64)
  const selectGeo = new RingGeometry(3.4, 3.9, 48)
  const selectMat = new MeshBasicMaterial({ color: C.amarillo, transparent: true, opacity: 0.95 })

  const raycaster = new Raycaster()
  const pointer = new Vector2()
  const ground = new Plane(new Vector3(0, 1, 0), 0)
  const hit = new Vector3()
  const camGoal = new Vector3()
  /** Punto al que mira la cámara: en 3D, un poco hacia el frente para centrar la cancha. */
  const lookAt = new Vector3()
  const reduce = options.reducedMotion

  let mode: CameraMode = '3d'
  /** Pantalla angosta (390 px): la cancha se pone a lo alto, con el arco propio abajo. */
  let narrow = false

  let tokens: Token[] = []
  let pickables: Object3D[] = []
  let selected: number | null = null
  let raf = 0
  let disposed = false

  /** Arrastre en curso: índice, puntero y si ya pasó el umbral. */
  let press: { index: number; pointerId: number; startX: number; startY: number; dragging: boolean } | null = null

  function setPointer(event: PointerEvent): void {
    const rect = canvas.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
  }

  function pickAt(event: PointerEvent): number {
    setPointer(event)
    const hits = raycaster.intersectObjects(pickables, false)
    const idx = hits[0]?.object.userData.idx
    return typeof idx === 'number' ? idx : -1
  }

  function groundAt(event: PointerEvent): Vector3 | null {
    setPointer(event)
    return raycaster.ray.intersectPlane(ground, hit)
  }

  function onPointerDown(event: PointerEvent): void {
    if (!options.interactive || event.button !== 0 || press) return
    const index = pickAt(event)
    if (index < 0) {
      // Toque en la cancha con una ficha elegida: llevarla ahí (sin arrastrar).
      if (selected !== null) {
        const point = groundAt(event)
        if (point) {
          const { x, y } = fromWorld(point.x, point.z)
          options.onPlace(x, y)
        }
      }
      return
    }
    press = { index, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, dragging: false }
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // Sin captura (puntero ya liberado): el arrastre igual termina en pointerup.
    }
    event.preventDefault()
  }

  function onPointerMove(event: PointerEvent): void {
    if (press && event.pointerId === press.pointerId) {
      if (!press.dragging) {
        const moved = Math.hypot(event.clientX - press.startX, event.clientY - press.startY)
        if (moved < DRAG_THRESHOLD) return
        press.dragging = true
        canvas.dataset.dragging = 'true'
      }
      const point = groundAt(event)
      const token = tokens[press.index]
      if (point && token) {
        token.target.set(Math.max(-LIMIT_X, Math.min(LIMIT_X, point.x)), 0, Math.max(-LIMIT_Z, Math.min(LIMIT_Z, point.z)))
        wake()
      }
      event.preventDefault()
      return
    }
    if (options.interactive && event.pointerType === 'mouse') {
      canvas.dataset.hover = pickAt(event) >= 0 ? 'true' : 'false'
    }
  }

  function endPress(commit: boolean): void {
    if (!press) return
    const { index, dragging } = press
    press = null
    delete canvas.dataset.dragging
    wake()
    if (!commit) return
    if (dragging) {
      const token = tokens[index]
      if (token) {
        const { x, y } = fromWorld(token.target.x, token.target.z)
        options.onMove(index, x, y)
      }
    } else {
      options.onPick(index)
    }
  }

  function onPointerUp(event: PointerEvent): void {
    if (press && event.pointerId === press.pointerId) endPress(true)
  }

  function onLostCapture(event: PointerEvent): void {
    // Captura perdida sin pointerup (p. ej. pointercancel): se suelta donde quedó.
    if (press && event.pointerId === press.pointerId) endPress(press.dragging)
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onLostCapture)
  canvas.addEventListener('lostpointercapture', onLostCapture)

  function disposeToken(token: Token): void {
    scene.remove(token.group)
    token.mats.forEach((mat) => mat.dispose())
    token.textures.forEach((tex) => tex.dispose())
  }

  function setTokens(views: readonly TokenView[], animate: boolean): void {
    const previous = tokens.map((token) => token.group.position.clone())
    tokens.forEach(disposeToken)
    tokens = []
    pickables = []
    views.forEach((view, i) => {
      const group = new Group()
      const mats: Material[] = []
      const textures: Texture[] = []
      const discMat = view.filled
        ? new MeshStandardMaterial({ color: C.blanco, roughness: 0.45 })
        : new MeshStandardMaterial({ color: C.tile, roughness: 0.8, transparent: true, opacity: 0.45 })
      mats.push(discMat)
      const disc = new Mesh(discGeo, discMat)
      disc.position.y = 0.45
      disc.castShadow = view.filled
      disc.userData.idx = i
      group.add(disc)

      const faceTex = view.filled ? faceTexture(view.face, '#ffffff', C.tinta) : faceTexture(view.face, '#383d42', '#f4f1ea')
      textures.push(faceTex)
      const faceMat = new MeshBasicMaterial({ map: faceTex, transparent: true })
      mats.push(faceMat)
      const face = new Mesh(faceGeo, faceMat)
      face.rotation.set(-Math.PI / 2, 0, narrow ? -Math.PI / 2 : 0)
      face.position.y = 0.92
      face.userData.idx = i
      group.add(face)

      let ring: Mesh | null = null
      if (view.captain) {
        const ringMat = new MeshStandardMaterial({ color: C.amarillo, roughness: 0.35, emissive: 0x3a2a00 })
        mats.push(ringMat)
        ring = new Mesh(ringGeo, ringMat)
        ring.rotation.x = -Math.PI / 2
        ring.position.y = 0.5
        ring.castShadow = true
        group.add(ring)
      }

      const select = new Mesh(selectGeo, selectMat)
      select.rotation.x = -Math.PI / 2
      select.position.y = 0.05
      select.visible = selected === i
      group.add(select)

      const text = `${view.pos} · ${view.label}`
      const labelTex = view.filled
        ? labelTexture(text, '#f2c230', C.tinta)
        : labelTexture(text, 'rgba(30,33,36,0.85)', '#f4f1ea')
      textures.push(labelTex)
      const labelMat = new SpriteMaterial({ map: labelTex, depthTest: false })
      mats.push(labelMat)
      const sprite = new Sprite(labelMat)
      sprite.scale.set(13, 2.9, 1)
      sprite.position.set(0, 4.6, 0)
      sprite.renderOrder = 10
      group.add(sprite)

      const world = toWorld(view.x, view.y)
      const target = new Vector3(world.x, 0, world.z)
      const from = animate && !reduce ? (previous[i] ?? new Vector3(0, 0, 0)) : target
      group.position.copy(from)
      scene.add(group)
      tokens.push({ group, target, mats, textures, ring, select, face })
      pickables.push(disc, face)
    })
    wake()
  }

  function aimCamera(): void {
    camera.up.set(0, 1, 0)
    if (mode === 'arriba') {
      camGoal.set(0, 112, 0.01)
      lookAt.set(0, 0, 0)
      // A lo alto: el arco rival queda arriba en pantalla.
      if (narrow) camera.up.set(1, 0, 0)
    } else if (narrow) {
      // Desde atrás del arco propio, mirando hacia el rival.
      camGoal.set(-80, 66, 0.01)
      lookAt.set(-3, 0, 0)
    } else {
      camGoal.set(0, 60, 74)
      lookAt.set(0, 0, 7)
    }
  }

  function setCamera(next: CameraMode): void {
    mode = next
    aimCamera()
    wake()
  }

  function setSelected(index: number | null): void {
    selected = index
    tokens.forEach((token, i) => {
      token.select.visible = i === index
    })
    wake()
  }

  function resize(): void {
    const parent = canvas.parentElement
    const w = parent?.clientWidth || 960
    const h = parent?.clientHeight || 560
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    const wasNarrow = narrow
    narrow = w / h < 1.15
    // Que entre toda la cancha: el campo horizontal es fijo y el vertical se abre cuanto más
    // angosta la pantalla (cámara más abierta a 390 px).
    camera.fov = verticalFov(w / h, narrow)
    camera.updateProjectionMatrix()
    if (wasNarrow !== narrow) {
      aimCamera()
      camera.position.copy(camGoal)
      // Las iniciales se leen derechas con la cancha a lo alto.
      tokens.forEach((token) => {
        token.face.rotation.z = narrow ? -Math.PI / 2 : 0
      })
    }
    wake()
  }

  /** Avanza un cuadro; devuelve true si algo sigue moviéndose. */
  function step(): boolean {
    const k = reduce ? 1 : 0.18
    let moving = false
    tokens.forEach((token, i) => {
      const p = token.group.position
      const lifted = press?.dragging && press.index === i ? 1.8 : 0
      p.x += (token.target.x - p.x) * k
      p.z += (token.target.z - p.z) * k
      p.y += (lifted - p.y) * (reduce ? 1 : 0.25)
      if (Math.abs(token.target.x - p.x) > 0.01 || Math.abs(token.target.z - p.z) > 0.01 || Math.abs(lifted - p.y) > 0.01) {
        moving = true
      } else {
        p.set(token.target.x, lifted, token.target.z)
      }
    })
    camera.position.lerp(camGoal, reduce ? 1 : 0.1)
    if (camera.position.distanceTo(camGoal) > 0.05) moving = true
    else camera.position.copy(camGoal)
    camera.lookAt(lookAt)
    renderer.render(scene, camera)
    return moving || press !== null
  }

  function loop(): void {
    raf = 0
    if (disposed) return
    if (step()) raf = requestAnimationFrame(loop)
  }

  function wake(): void {
    if (!disposed && raf === 0) raf = requestAnimationFrame(loop)
  }

  function dispose(): void {
    disposed = true
    cancelAnimationFrame(raf)
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerup', onPointerUp)
    canvas.removeEventListener('pointercancel', onLostCapture)
    canvas.removeEventListener('lostpointercapture', onLostCapture)
    tokens.forEach(disposeToken)
    tokens = []
    scene.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose()
        const mats: Material[] = Array.isArray(object.material) ? object.material : [object.material]
        mats.forEach((mat) => mat.dispose())
      }
    })
    ;[discGeo, faceGeo, ringGeo, selectGeo].forEach((geo) => geo.dispose())
    selectMat.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }

  aimCamera()
  camera.position.copy(camGoal)
  camera.lookAt(lookAt)
  resize()

  return { setTokens, setCamera, setSelected, resize, dispose }
}

function buildField(scene: Scene): void {
  const groundMesh = new Mesh(new PlaneGeometry(180, 130), new MeshStandardMaterial({ color: C.carbon, roughness: 1 }))
  groundMesh.rotation.x = -Math.PI / 2
  groundMesh.position.y = -0.02
  groundMesh.receiveShadow = true
  scene.add(groundMesh)
  for (let i = 0; i < 10; i += 1) {
    const stripe = new Mesh(
      new PlaneGeometry(10, 64),
      new MeshStandardMaterial({ color: i % 2 ? C.stripeB : C.stripeA, roughness: 0.95 }),
    )
    stripe.rotation.x = -Math.PI / 2
    stripe.position.set(-45 + i * 10, 0, 0)
    stripe.receiveShadow = true
    scene.add(stripe)
  }
  const lineMat = new MeshBasicMaterial({ color: C.amarillo, transparent: true, opacity: 0.8 })
  const strip = (x: number, z: number, w: number, d: number) => {
    const mesh = new Mesh(new PlaneGeometry(w, d), lineMat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, 0.03, z)
    scene.add(mesh)
  }
  const t = 0.45
  strip(0, -32, 100, t)
  strip(0, 32, 100, t)
  strip(-50, 0, t, 64)
  strip(50, 0, t, 64)
  strip(0, 0, t, 64)
  const postMat = new MeshStandardMaterial({ color: C.tiza, roughness: 0.4 })
  for (const side of [-1, 1]) {
    strip(side * (50 - 16), 0, t, 36)
    strip(side * (50 - 8), -18, 16, t)
    strip(side * (50 - 8), 18, 16, t)
    strip(side * (50 - 5.5), 0, t, 18)
    strip(side * (50 - 2.75), -9, 5.5, t)
    strip(side * (50 - 2.75), 9, 5.5, t)
    for (const z of [-3.7, 3.7]) {
      const post = new Mesh(new BoxGeometry(0.4, 2.6, 0.4), postMat)
      post.position.set(side * 50.3, 1.3, z)
      post.castShadow = true
      scene.add(post)
    }
    const bar = new Mesh(new BoxGeometry(0.4, 0.4, 7.8), postMat)
    bar.position.set(side * 50.3, 2.6, 0)
    bar.castShadow = true
    scene.add(bar)
  }
  const circle = new Mesh(new RingGeometry(8.6, 9.05, 72), lineMat)
  circle.rotation.x = -Math.PI / 2
  circle.position.y = 0.03
  scene.add(circle)
  const spot = new Mesh(new CircleGeometry(0.6, 24), lineMat)
  spot.rotation.x = -Math.PI / 2
  spot.position.y = 0.03
  scene.add(spot)
}
