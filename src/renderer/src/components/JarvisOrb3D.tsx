import React, { useEffect, useRef } from 'react'
import * as THREE from 'three'

export type JarvisOrbState = 'idle' | 'listening' | 'processing' | 'speaking'

export interface JarvisOrb3DProps {
  state?: JarvisOrbState
  audioLevel?: number
  size?: number
  onClick?: () => void
  title?: string
  className?: string
}

const CORE_VERTEX_SHADER = `
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewDir;

  void main() {
    vPosition = position;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`

const CORE_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;

  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewDir;

  void main() {
    float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewDir)), 0.0), 2.1);
    float wave = 0.5 + 0.5 * sin(vPosition.y * 6.5 - uTime * 3.2 + vPosition.x * 3.0);
    vec3 color = mix(uSecondaryColor, uPrimaryColor, fresnel * 0.78 + wave * 0.22);
    float alpha = clamp(0.18 + fresnel * 0.72 + wave * 0.08, 0.12, 0.92) * uIntensity;
    gl_FragColor = vec4(color, alpha);
  }
`

const SPECTRUM_PALETTE = [
  0x00e5ff, // Cyan
  0x1d4ed8, // Deep Blue
  0xec4899, // Magenta
  0xf59e0b, // Amber
  0x10b981  // Emerald
]

export default function JarvisOrb3D({
  state = 'idle',
  audioLevel = 0,
  size = 280,
  onClick,
  title,
  className = ''
}: JarvisOrb3DProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const stateRef = useRef<{ state: JarvisOrbState; audioLevel: number }>({
    state,
    audioLevel
  })
  const pointerStateRef = useRef({
    isDragging: false,
    isHovering: false,
    lastX: 0,
    lastY: 0,
    dragDistance: 0,
    hoverTiltX: 0,
    hoverTiltY: 0,
    userSpinX: 0,
    userSpinY: 0,
    velX: 0,
    velY: 0
  })

  useEffect(() => {
    stateRef.current = {
      state,
      audioLevel: Math.max(0, Math.min(1, audioLevel))
    }
  }, [state, audioLevel])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const width = container.clientWidth || size
    const height = container.clientHeight || size

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100)
    camera.position.set(0, 0, 4.75)

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance'
      })
    } catch {
      return
    }

    renderer.setClearColor(0x000000, 0)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setSize(width, height)
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    container.appendChild(renderer.domElement)

    const orbGroup = new THREE.Group()
    scene.add(orbGroup)

    // 1. Inner Energy Core (Shader sphere + dual glowing wireframe shells)
    const coreGroup = new THREE.Group()
    orbGroup.add(coreGroup)

    const coreShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.9 },
        uPrimaryColor: { value: new THREE.Color(0x00e5ff) },
        uSecondaryColor: { value: new THREE.Color(0x1d4ed8) }
      },
      vertexShader: CORE_VERTEX_SHADER,
      fragmentShader: CORE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
    const coreSphereGeo = new THREE.SphereGeometry(0.66, 36, 36)
    const coreSphereMesh = new THREE.Mesh(coreSphereGeo, coreShaderMat)
    coreGroup.add(coreSphereMesh)

    const outerWireGeo = new THREE.IcosahedronGeometry(0.84, 2)
    const outerWireMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      wireframe: true,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending
    })
    const outerWireMesh = new THREE.Mesh(outerWireGeo, outerWireMat)
    coreGroup.add(outerWireMesh)

    const innerWireGeo = new THREE.SphereGeometry(0.73, 18, 18)
    const innerWireMat = new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      wireframe: true,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending
    })
    const innerWireMesh = new THREE.Mesh(innerWireGeo, innerWireMat)
    coreGroup.add(innerWireMesh)

    // 2. Four Counter-Rotating 3D Orbital Torus Rings (Cyan, Magenta, Amber, Emerald)
    const ringConfigs = [
      {
        radius: 1.15,
        tube: 0.017,
        color: 0x00e5ff,
        tiltX: 0.65,
        tiltY: 0.2,
        tiltZ: 0.35,
        speedX: 0.22,
        speedY: 0.65,
        speedZ: 0.18,
        opacity: 0.85
      },
      {
        radius: 1.29,
        tube: 0.015,
        color: 0xec4899,
        tiltX: -0.78,
        tiltY: 0.45,
        tiltZ: -0.4,
        speedX: -0.31,
        speedY: -0.52,
        speedZ: 0.24,
        opacity: 0.78
      },
      {
        radius: 1.43,
        tube: 0.013,
        color: 0xf59e0b,
        tiltX: 0.32,
        tiltY: -0.82,
        tiltZ: 0.62,
        speedX: 0.36,
        speedY: 0.44,
        speedZ: -0.28,
        opacity: 0.72
      },
      {
        radius: 1.56,
        tube: 0.012,
        color: 0x10b981,
        tiltX: -0.42,
        tiltY: -0.35,
        tiltZ: -0.88,
        speedX: -0.18,
        speedY: -0.38,
        speedZ: -0.34,
        opacity: 0.68
      }
    ]

    const ringNodes: Array<{
      group: THREE.Group
      material: THREE.MeshBasicMaterial
      nodeMaterial: THREE.MeshBasicMaterial
      baseOpacity: number
      speedX: number
      speedY: number
      speedZ: number
    }> = []

    const beadGeo = new THREE.SphereGeometry(0.036, 10, 10)

    for (const cfg of ringConfigs) {
      const ringGroup = new THREE.Group()
      ringGroup.rotation.set(cfg.tiltX, cfg.tiltY, cfg.tiltZ)

      const torusGeo = new THREE.TorusGeometry(cfg.radius, cfg.tube, 12, 96)
      const torusMat = new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: cfg.opacity,
        blending: THREE.AdditiveBlending
      })
      const torusMesh = new THREE.Mesh(torusGeo, torusMat)
      ringGroup.add(torusMesh)

      const nodeMat = new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending
      })
      const beadA = new THREE.Mesh(beadGeo, nodeMat)
      beadA.position.set(cfg.radius, 0, 0)
      const beadB = new THREE.Mesh(beadGeo, nodeMat)
      beadB.position.set(-cfg.radius, 0, 0)
      ringGroup.add(beadA, beadB)

      orbGroup.add(ringGroup)
      ringNodes.push({
        group: ringGroup,
        material: torusMat,
        nodeMaterial: nodeMat,
        baseOpacity: cfg.opacity,
        speedX: cfg.speedX,
        speedY: cfg.speedY,
        speedZ: cfg.speedZ
      })
    }

    // 3. 360° Particle Cloud Shell (~400 additive-blended glowing particles)
    const particleCount = 400
    const particlePositions = new Float32Array(particleCount * 3)
    const particleColors = new Float32Array(particleCount * 3)
    const tempColor = new THREE.Color()
    const goldenAngle = Math.PI * (3 - Math.sqrt(5))

    for (let i = 0; i < particleCount; i++) {
      const yNorm = 1 - (i / (particleCount - 1)) * 2
      const radiusAtY = Math.sqrt(Math.max(0, 1 - yNorm * yNorm))
      const theta = goldenAngle * i
      const shellRadius = 1.02 + ((i * 37) % 100) / 140 // 1.02 to ~1.73

      particlePositions[i * 3] = Math.cos(theta) * radiusAtY * shellRadius
      particlePositions[i * 3 + 1] = yNorm * shellRadius
      particlePositions[i * 3 + 2] = Math.sin(theta) * radiusAtY * shellRadius

      const hex = SPECTRUM_PALETTE[i % SPECTRUM_PALETTE.length]
      tempColor.setHex(hex)
      particleColors[i * 3] = tempColor.r
      particleColors[i * 3 + 1] = tempColor.g
      particleColors[i * 3 + 2] = tempColor.b
    }

    const particleGeo = new THREE.BufferGeometry()
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3))
    particleGeo.setAttribute('color', new THREE.BufferAttribute(particleColors, 3))

    const particleMat = new THREE.PointsMaterial({
      size: 0.042,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
    const particleCloud = new THREE.Points(particleGeo, particleMat)
    orbGroup.add(particleCloud)

    // ResizeObserver for crisp layout scaling
    const handleResize = (): void => {
      if (!container) return
      const w = container.clientWidth || size
      const h = container.clientHeight || size
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }

    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)

    // Animation loop (auto-pauses when document.hidden is true)
    let rafId = 0
    let isDisposed = false
    let lastTime = performance.now()
    let elapsed = 0
    let smoothSpeed = 1.0
    let smoothGlow = 0.9
    let smoothScale = 1.0
    let smoothRingScale = 1.0

    const animate = (now: number): void => {
      if (isDisposed) return
      if (document.hidden) {
        lastTime = now
        return
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
      lastTime = now
      elapsed += dt

      const { state: activeState, audioLevel: rawAudio } = stateRef.current
      const pState = pointerStateRef.current

      // Smooth state reactivity parameters
      let targetSpeed = 1.0
      let targetGlow = 0.88
      let targetScale = 1.0 + Math.sin(elapsed * 2.0) * 0.025
      let targetRingScale = 1.0

      if (activeState === 'listening' || activeState === 'speaking') {
        const audioPulse =
          rawAudio > 0.02
            ? rawAudio * 0.16
            : 0.04 + 0.045 * Math.sin(elapsed * 7.5) + 0.025 * Math.cos(elapsed * 12.0)
        targetSpeed = activeState === 'speaking' ? 2.5 : 2.15
        targetGlow = 1.32 + rawAudio * 0.35
        targetScale = 1.03 + audioPulse
        targetRingScale = 1.04 + audioPulse * 0.5
      } else if (activeState === 'processing') {
        targetSpeed = 3.85
        targetGlow = 1.25 + 0.15 * Math.sin(elapsed * 10.0)
        targetScale = 0.96 + 0.035 * Math.sin(elapsed * 8.0)
        targetRingScale = 0.92
      }

      smoothSpeed += (targetSpeed - smoothSpeed) * 0.08
      smoothGlow += (targetGlow - smoothGlow) * 0.08
      smoothScale += (targetScale - smoothScale) * 0.14
      smoothRingScale += (targetRingScale - smoothRingScale) * 0.08

      // Inner Core 360° continuous Y rotation + gentle X tilt
      coreGroup.rotation.y += dt * 0.55 * smoothSpeed
      coreGroup.rotation.x = Math.sin(elapsed * 0.7) * 0.22
      coreGroup.scale.setScalar(smoothScale)

      outerWireMesh.rotation.y -= dt * 0.35 * smoothSpeed
      outerWireMesh.rotation.z += dt * 0.18 * smoothSpeed
      innerWireMesh.rotation.y += dt * 0.7 * smoothSpeed

      coreShaderMat.uniforms.uTime.value = elapsed
      coreShaderMat.uniforms.uIntensity.value = smoothGlow
      outerWireMat.opacity = Math.min(0.82, 0.34 * smoothGlow)
      innerWireMat.opacity = Math.min(0.65, 0.24 * smoothGlow)

      // Color shift subtly during active states
      if (activeState === 'listening') {
        coreShaderMat.uniforms.uPrimaryColor.value.setHex(0x00f0ff)
        coreShaderMat.uniforms.uSecondaryColor.value.setHex(0xec4899)
      } else if (activeState === 'processing') {
        coreShaderMat.uniforms.uPrimaryColor.value.setHex(0xf59e0b)
        coreShaderMat.uniforms.uSecondaryColor.value.setHex(0xec4899)
      } else if (activeState === 'speaking') {
        coreShaderMat.uniforms.uPrimaryColor.value.setHex(0x10b981)
        coreShaderMat.uniforms.uSecondaryColor.value.setHex(0x00e5ff)
      } else {
        coreShaderMat.uniforms.uPrimaryColor.value.setHex(0x00e5ff)
        coreShaderMat.uniforms.uSecondaryColor.value.setHex(0x1d4ed8)
      }

      // 4 Counter-rotating 3D orbital rings
      for (const r of ringNodes) {
        r.group.rotation.x += dt * r.speedX * smoothSpeed
        r.group.rotation.y += dt * r.speedY * smoothSpeed
        r.group.rotation.z += dt * r.speedZ * smoothSpeed
        r.group.scale.setScalar(smoothRingScale)
        r.material.opacity = Math.min(1, r.baseOpacity * (0.85 + 0.15 * smoothGlow))
        r.nodeMaterial.opacity = Math.min(1, 0.8 + 0.2 * smoothGlow)
      }

      // 360° Particle cloud shell rotation
      particleCloud.rotation.y += dt * 0.22 * smoothSpeed
      particleCloud.rotation.x += dt * 0.09 * smoothSpeed
      particleCloud.scale.setScalar(0.98 + (smoothScale - 1) * 0.5)
      particleMat.opacity = Math.min(1, 0.72 * smoothGlow)

      // Interactive pointer drag & hover tilt returning smoothly on release
      if (!pState.isDragging) {
        pState.userSpinX += pState.velX
        pState.userSpinY += pState.velY
        pState.velX *= 0.92
        pState.velY *= 0.92
        pState.userSpinX *= 0.95
        pState.userSpinY *= 0.95
        if (!pState.isHovering) {
          pState.hoverTiltX *= 0.92
          pState.hoverTiltY *= 0.92
        }
      }

      orbGroup.rotation.x = pState.hoverTiltX + pState.userSpinX
      orbGroup.rotation.y = pState.hoverTiltY + pState.userSpinY

      renderer.render(scene, camera)
      rafId = requestAnimationFrame(animate)
    }

    const handleVisibilityChange = (): void => {
      if (!document.hidden && !isDisposed) {
        lastTime = performance.now()
        cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(animate)
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    rafId = requestAnimationFrame(animate)

    return () => {
      isDisposed = true
      cancelAnimationFrame(rafId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      resizeObserver.disconnect()

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          ;(obj as THREE.Mesh).geometry.dispose()
        }
        const mat = (obj as THREE.Mesh).material
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose())
        } else if (mat) {
          mat.dispose()
        }
      })

      renderer.dispose()
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [size])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    const p = pointerStateRef.current
    p.isDragging = true
    p.lastX = e.clientX
    p.lastY = e.clientY
    p.dragDistance = 0
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect()
    const p = pointerStateRef.current
    p.isHovering = true

    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2
    p.hoverTiltY = nx * 0.28
    p.hoverTiltX = ny * 0.24

    if (p.isDragging) {
      const dx = e.clientX - p.lastX
      const dy = e.clientY - p.lastY
      p.lastX = e.clientX
      p.lastY = e.clientY
      p.dragDistance += Math.hypot(dx, dy)
      p.velY = dx * 0.008
      p.velX = dy * 0.008
      p.userSpinY += p.velY
      p.userSpinX += p.velX
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    const p = pointerStateRef.current
    const wasClick = p.isDragging && p.dragDistance < 6
    p.isDragging = false
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // ignore
    }
    if (wasClick && onClick) {
      onClick()
    }
  }

  const handlePointerLeave = (): void => {
    const p = pointerStateRef.current
    p.isHovering = false
    p.isDragging = false
  }

  return (
    <div
      ref={containerRef}
      title={title}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      style={{ width: size, height: size }}
      className={`relative select-none cursor-grab active:cursor-grabbing ${className}`}
    />
  )
}
