import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface HyperspeedProps {
  curve?: 'winding' | 'straight';
  curvature?: number;
  speed?: number;
  boost?: number;
  fov?: number;
  boostFov?: number;
  lanes?: number;
  roadWidth?: number;
  medianWidth?: number;
  density?: number;
  trailLength?: number;
  lightSize?: number;
  poles?: number;
  dust?: number;
  glow?: number;
  reflections?: number;
  roadOpacity?: number;
  steer?: number;
  tailColors?: string[];
  headColors?: string[];
  poleColors?: string[];
  interactive?: boolean;
  roadColor?: string;
  lineColor?: string;
  className?: string;
}

const ROAD_LENGTH = 400;

function pickColor(palette: string[], index: number): THREE.Color {
  const hex = palette[index % palette.length] || '#d856bf';
  return new THREE.Color(hex);
}

/**
 * Shared GLSL curve displacement matching a winding S-curve highway along -Z.
 */
const DISTORTION_GLSL = `
  uniform float uTime;
  uniform float uCurveAmp;
  uniform float uSpeed;

  vec3 getDistortion(float progress) {
    float freqX = 0.024;
    float freqY = 0.016;
    float waveX = sin(progress * 6.28318 * 1.4 + uTime * 0.45) * 14.0
                + cos(progress * 6.28318 * 0.7 - uTime * 0.25) * 8.0;
    float waveY = sin(progress * 6.28318 * 1.1 + uTime * 0.35) * 2.8;
    return vec3(waveX * uCurveAmp, waveY * uCurveAmp, 0.0) * pow(progress, 1.35);
  }
`;

export const Hyperspeed: React.FC<HyperspeedProps> = ({
  curve = 'winding',
  curvature = 1,
  speed = 1,
  boost = 3,
  fov = 90,
  boostFov = 130,
  lanes = 3,
  roadWidth = 10,
  medianWidth = 2,
  density = 40,
  trailLength = 1,
  lightSize = 1,
  poles = 20,
  dust = 100,
  glow = 0.6,
  reflections = 0.5,
  roadOpacity = 0.1,
  steer = 0.35,
  tailColors = ['#d856bf', '#6750a2', '#c247ac'],
  headColors = ['#03b3c3', '#0e5ea5', '#324555'],
  poleColors = ['#03b3c3'],
  interactive = true,
  roadColor = '#08080a',
  lineColor = '#25252d',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const curveAmp = curve === 'straight' ? 0 : curvature;
    let renderer: THREE.WebGLRenderer | null = null;
    let rafId = 0;

    // State for interactive steer + speed boost
    let targetSteerX = 0;
    let currentSteerX = 0;
    let isBoosting = false;
    let speedMultiplier = 1;
    let currentFov = fov;

    const onPointerMove = (e: PointerEvent) => {
      if (!interactive) return;
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      targetSteerX = nx * steer * 6.0;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!interactive) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('a, button, input, select, textarea, .leaflet-container')) {
        return;
      }
      isBoosting = true;
    };

    const onPointerUp = () => {
      isBoosting = false;
    };

    if (interactive) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
      window.addEventListener('pointerup', onPointerUp, { passive: true });
      window.addEventListener('pointercancel', onPointerUp, { passive: true });
    }

    // Attempt WebGL initialization; gracefully fall back to 2D canvas if WebGL is unavailable
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      renderer = null;
    }

    if (!renderer) {
      // Lightweight 2D Canvas fallback
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      container.appendChild(canvas);

      const resize2D = () => {
        canvas.width = container.clientWidth || window.innerWidth;
        canvas.height = container.clientHeight || 600;
      };
      resize2D();
      window.addEventListener('resize', resize2D);

      const particles = Array.from({ length: density * 2 }, (_, i) => ({
        lane: (i % (lanes * 2)) - lanes + 0.5,
        z: Math.random(),
        color:
          i % 2 === 0
            ? tailColors[i % tailColors.length]
            : headColors[i % headColors.length],
        dir: i % 2 === 0 ? 1 : -1,
      }));

      let last = performance.now();
      const tick2D = (now: number) => {
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        speedMultiplier += ((isBoosting ? boost : 1) - speedMultiplier) * 0.08;
        currentSteerX += (targetSteerX - currentSteerX) * 0.08;

        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);
          const vpX = w * 0.5 + currentSteerX * 18;
          const vpY = h * 0.42;

          for (const p of particles) {
            p.z += p.dir * dt * 0.45 * speed * speedMultiplier;
            if (p.z > 1) p.z = 0.02;
            if (p.z < 0.02) p.z = 1;

            const scale = Math.pow(p.z, 2);
            const curveShift =
              curveAmp * Math.sin(p.z * 4 + now * 0.001) * (1 - p.z) * 140;
            const x = vpX + p.lane * scale * (w * 0.14) + curveShift;
            const y = vpY + scale * (h * 0.6);
            const len = Math.max(4, scale * 60 * trailLength);

            ctx.strokeStyle = p.color;
            ctx.globalAlpha = Math.min(1, scale * 0.9 + 0.15);
            ctx.lineWidth = Math.max(1.2, scale * 3.5 * lightSize);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(
              vpX + p.lane * Math.max(0.01, scale * 0.86) * (w * 0.14) + curveShift,
              vpY + Math.max(0.01, scale * 0.86) * (h * 0.6) - len * 0.1
            );
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
        rafId = requestAnimationFrame(tick2D);
      };
      rafId = requestAnimationFrame(tick2D);

      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize2D);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        if (canvas.parentNode === container) container.removeChild(canvas);
      };
    }

    // Three.js WebGL setup
    const glRenderer = renderer;
    glRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    glRenderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || 600);
    glRenderer.domElement.style.width = '100%';
    glRenderer.domElement.style.height = '100%';
    glRenderer.domElement.style.display = 'block';
    container.appendChild(glRenderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      fov,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || 600),
      0.1,
      1000
    );
    camera.position.set(0, 4.8, 0);
    camera.lookAt(0, 2.2, -80);

    const sharedUniforms = {
      uTime: { value: 0 },
      uCurveAmp: { value: curveAmp },
      uSpeed: { value: speed },
    };

    // 1. Dual Carriageway Road Plane with dashed lane lines & reflections sheen
    const roadGroup = new THREE.Group();
    const totalSpan = roadWidth * 2 + medianWidth;
    const roadGeo = new THREE.PlaneGeometry(totalSpan, ROAD_LENGTH, 24, 160);
    roadGeo.rotateX(-Math.PI / 2);
    roadGeo.translate(0, 0, -ROAD_LENGTH / 2);

    const roadMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...sharedUniforms,
        uRoadColor: { value: new THREE.Color(roadColor) },
        uLineColor: { value: new THREE.Color(lineColor) },
        uRoadOpacity: { value: roadOpacity },
        uReflections: { value: reflections },
        uRoadWidth: { value: roadWidth },
        uMedianWidth: { value: medianWidth },
        uLanes: { value: lanes },
      },
      vertexShader: `
        ${DISTORTION_GLSL}
        varying vec2 vUv;
        varying float vProgress;
        void main() {
          vUv = uv;
          float progress = clamp(-position.z / ${ROAD_LENGTH.toFixed(1)}, 0.0, 1.0);
          vProgress = progress;
          vec3 distorted = position + getDistortion(progress);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(distorted, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uRoadColor;
        uniform vec3 uLineColor;
        uniform float uRoadOpacity;
        uniform float uReflections;
        uniform float uRoadWidth;
        uniform float uMedianWidth;
        uniform float uLanes;
        uniform float uTime;
        varying vec2 vUv;
        varying float vProgress;

        void main() {
          float totalW = uRoadWidth * 2.0 + uMedianWidth;
          float x = (vUv.x - 0.5) * totalW;
          float absX = abs(x);

          // Hide median strip
          if (absX < uMedianWidth * 0.5) {
            discard;
          }

          float lanePos = (absX - uMedianWidth * 0.5) / uRoadWidth;
          float laneGrid = fract(lanePos * uLanes);
          float dash = step(0.45, fract(vProgress * 28.0 - uTime * 2.2));
          float laneLine = (1.0 - smoothstep(0.0, 0.035, abs(laneGrid - 0.5))) * dash;
          float shoulderLine = step(0.97, lanePos) + step(lanePos, 0.03);

          // Subtle asphalt reflection highlight along center of each carriageway
          float sheen = uReflections * 0.14 * exp(-pow((lanePos - 0.5) * 3.0, 2.0));
          vec3 color = mix(uRoadColor, uLineColor, clamp(laneLine + shoulderLine * 0.8, 0.0, 1.0));
          color += vec3(0.85, 0.34, 0.75) * sheen * (1.0 - vProgress);

          float fade = smoothstep(1.0, 0.15, vProgress);
          float alpha = clamp(uRoadOpacity + laneLine * 0.55 + shoulderLine * 0.45 + sheen, 0.0, 0.9) * fade;
          gl_FragColor = vec4(color, alpha);
        }
      `,
    });
    roadGroup.add(new THREE.Mesh(roadGeo, roadMat));
    scene.add(roadGroup);

    // 2. Helper to build Instanced Glowing Car Light Trails
    function createCarTrails(
      count: number,
      palette: string[],
      direction: 1 | -1,
      xSign: 1 | -1
    ): THREE.InstancedMesh {
      const baseGeo = new THREE.BoxGeometry(0.18 * lightSize, 0.14 * lightSize, 12 * trailLength);
      const laneW = roadWidth / Math.max(lanes, 1);

      const offsets = new Float32Array(count * 3); // x, y, initialZ
      const speeds = new Float32Array(count);
      const colors = new Float32Array(count * 3);

      for (let i = 0; i < count; i++) {
        const laneIdx = i % lanes;
        const x =
          xSign * (medianWidth * 0.5 + laneW * (laneIdx + 0.5) + (Math.random() - 0.5) * 0.5);
        const y = 0.45 + Math.random() * 0.15;
        const z = -Math.random() * ROAD_LENGTH;
        offsets[i * 3] = x;
        offsets[i * 3 + 1] = y;
        offsets[i * 3 + 2] = z;
        speeds[i] = (0.7 + Math.random() * 0.7) * direction;

        const c = pickColor(palette, i);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }

      baseGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
      baseGeo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(speeds, 1));
      baseGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          ...sharedUniforms,
          uGlow: { value: glow },
        },
        vertexShader: `
          attribute vec3 aOffset;
          attribute float aSpeed;
          attribute vec3 aColor;
          varying vec3 vColor;
          varying float vProgress;
          varying float vUvZ;
          ${DISTORTION_GLSL}

          void main() {
            vColor = aColor;
            vUvZ = (position.z / ${Math.max(12 * trailLength, 0.1).toFixed(2)}) + 0.5;
            float zPos = mod(aOffset.z + uTime * aSpeed * 42.0, -${ROAD_LENGTH.toFixed(1)});
            if (zPos > 0.0) zPos -= ${ROAD_LENGTH.toFixed(1)};
            float worldZ = position.z + zPos;
            float progress = clamp(-worldZ / ${ROAD_LENGTH.toFixed(1)}, 0.0, 1.0);
            vProgress = progress;

            vec3 distorted = vec3(position.x + aOffset.x, position.y + aOffset.y, worldZ)
                           + getDistortion(progress);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(distorted, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uGlow;
          varying vec3 vColor;
          varying float vProgress;
          varying float vUvZ;
          void main() {
            float fade = smoothstep(1.0, 0.08, vProgress);
            float trailFade = smoothstep(0.0, 1.0, vUvZ);
            float intensity = (0.75 + uGlow * 1.15) * fade * trailFade;
            gl_FragColor = vec4(vColor * (1.0 + uGlow), clamp(intensity, 0.0, 1.0));
          }
        `,
      });

      const mesh = new THREE.InstancedMesh(baseGeo, mat, count);
      mesh.frustumCulled = false;
      return mesh;
    }

    const tailMesh = createCarTrails(Math.max(8, density), tailColors, -1, 1);
    const headMesh = createCarTrails(Math.max(8, density), headColors, 1, -1);
    scene.add(tailMesh);
    scene.add(headMesh);

    // 3. Highway Light Poles along outer edges
    const poleCount = Math.max(4, poles * 2);
    const poleGeo = new THREE.BoxGeometry(0.16, 4.8, 0.16);
    poleGeo.translate(0, 2.4, 0);
    const poleOffsets = new Float32Array(poleCount * 3);
    const poleCols = new Float32Array(poleCount * 3);
    for (let i = 0; i < poleCount; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const stepIdx = Math.floor(i / 2);
      poleOffsets[i * 3] = side * (roadWidth + medianWidth * 0.5 + 1.2);
      poleOffsets[i * 3 + 1] = 0;
      poleOffsets[i * 3 + 2] = -(stepIdx / Math.max(poles, 1)) * ROAD_LENGTH;
      const pc = pickColor(poleColors, i);
      poleCols[i * 3] = pc.r;
      poleCols[i * 3 + 1] = pc.g;
      poleCols[i * 3 + 2] = pc.b;
    }
    poleGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(poleOffsets, 3));
    poleGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(poleCols, 3));

    const poleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: sharedUniforms,
      vertexShader: `
        attribute vec3 aOffset;
        attribute vec3 aColor;
        varying vec3 vColor;
        varying float vProgress;
        varying float vHeight;
        ${DISTORTION_GLSL}
        void main() {
          vColor = aColor;
          vHeight = position.y / 4.8;
          float zPos = mod(aOffset.z + uTime * 36.0, -${ROAD_LENGTH.toFixed(1)});
          if (zPos > 0.0) zPos -= ${ROAD_LENGTH.toFixed(1)};
          float progress = clamp(-zPos / ${ROAD_LENGTH.toFixed(1)}, 0.0, 1.0);
          vProgress = progress;
          vec3 distorted = vec3(position.x + aOffset.x, position.y + aOffset.y, position.z + zPos)
                         + getDistortion(progress);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(distorted, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vProgress;
        varying float vHeight;
        void main() {
          float fade = smoothstep(1.0, 0.1, vProgress);
          float lamp = smoothstep(0.6, 1.0, vHeight) * 0.65 + 0.18;
          gl_FragColor = vec4(vColor, fade * lamp * 0.65);
        }
      `,
    });
    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, poleCount);
    poleMesh.frustumCulled = false;
    scene.add(poleMesh);

    // 4. Floating Speed Dust Particles
    const dustCount = Math.max(10, dust);
    const dustGeo = new THREE.BufferGeometry();
    const dustPos = new Float32Array(dustCount * 3);
    const dustCol = new Float32Array(dustCount * 3);
    const allPalette = [...tailColors, ...headColors];
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * totalSpan * 1.8;
      dustPos[i * 3 + 1] = 0.6 + Math.random() * 10;
      dustPos[i * 3 + 2] = -Math.random() * ROAD_LENGTH;
      const dc = pickColor(allPalette, i);
      dustCol[i * 3] = dc.r;
      dustCol[i * 3 + 1] = dc.g;
      dustCol[i * 3 + 2] = dc.b;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('aColor', new THREE.BufferAttribute(dustCol, 3));
    const dustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: sharedUniforms,
      vertexShader: `
        attribute vec3 aColor;
        varying vec3 vColor;
        varying float vProgress;
        ${DISTORTION_GLSL}
        void main() {
          vColor = aColor;
          float zPos = mod(position.z + uTime * 48.0, -${ROAD_LENGTH.toFixed(1)});
          if (zPos > 0.0) zPos -= ${ROAD_LENGTH.toFixed(1)};
          float progress = clamp(-zPos / ${ROAD_LENGTH.toFixed(1)}, 0.0, 1.0);
          vProgress = progress;
          vec3 distorted = vec3(position.x, position.y, zPos) + getDistortion(progress);
          vec4 mvPosition = modelViewMatrix * vec4(distorted, 1.0);
          gl_PointSize = clamp(24.0 / -mvPosition.z, 1.5, 4.5);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vProgress;
        void main() {
          float fade = smoothstep(1.0, 0.05, vProgress);
          gl_FragColor = vec4(vColor, fade * 0.55);
        }
      `,
    });
    scene.add(new THREE.Points(dustGeo, dustMat));

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      glRenderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let lastTime = performance.now();
    const animate = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      speedMultiplier += ((isBoosting ? boost : 1) - speedMultiplier) * 0.08;
      sharedUniforms.uTime.value += dt * speed * speedMultiplier;

      const targetFov = isBoosting ? boostFov : fov;
      currentFov += (targetFov - currentFov) * 0.08;
      if (Math.abs(camera.fov - currentFov) > 0.05) {
        camera.fov = currentFov;
        camera.updateProjectionMatrix();
      }

      currentSteerX += (targetSteerX - currentSteerX) * 0.06;
      camera.position.x = currentSteerX;
      camera.lookAt(currentSteerX * 0.4, 2.2, -80);

      glRenderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      roadGeo.dispose();
      roadMat.dispose();
      tailMesh.geometry.dispose();
      (tailMesh.material as THREE.Material).dispose();
      headMesh.geometry.dispose();
      (headMesh.material as THREE.Material).dispose();
      poleGeo.dispose();
      poleMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      glRenderer.dispose();
      if (glRenderer.domElement.parentNode === container) {
        container.removeChild(glRenderer.domElement);
      }
    };
  }, [
    boost,
    boostFov,
    curvature,
    curve,
    density,
    dust,
    fov,
    glow,
    headColors,
    interactive,
    lanes,
    lightSize,
    lineColor,
    medianWidth,
    poleColors,
    poles,
    reflections,
    roadColor,
    roadOpacity,
    roadWidth,
    speed,
    steer,
    tailColors,
    trailLength,
  ]);

  return (
    <div
      ref={containerRef}
      className={`w-full h-full pointer-events-none select-none ${className}`}
      aria-hidden="true"
    />
  );
};
