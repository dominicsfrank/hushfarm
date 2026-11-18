"use client";
/**
 * Phase-driven lighting: gradient sky dome, sun/moon, fog, hemisphere light,
 * stars and fireflies all ease towards the preset of the current phase.
 */
import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Sparkles, Stars } from "@react-three/drei";
import * as THREE from "three";
import { useGame, type Phase } from "@/game/store";
import { glowMaterial, runtime } from "@/three/shared";

interface Preset {
  top: number; bottom: number; fog: number;
  sun: number; sunIntensity: number; sunDir: [number, number, number];
  hemiSky: number; hemiGround: number; hemi: number;
  night: number;
}

const PRESETS: Record<Phase, Preset> = {
  DAY: { top: 0x5aa8f0, bottom: 0xd6efff, fog: 0xcfe8f7, sun: 0xfff2d8, sunIntensity: 2.6, sunDir: [0.5, 1, 0.35], hemiSky: 0xcbe6ff, hemiGround: 0x6d8f3a, hemi: 1.1, night: 0 },
  DUSK: { top: 0x4c5f9e, bottom: 0xffad5e, fog: 0xf4b27a, sun: 0xffa24a, sunIntensity: 2.4, sunDir: [-0.9, 0.38, 0.45], hemiSky: 0xffcf9e, hemiGround: 0x5c4a2a, hemi: 0.8, night: 0.3 },
  NIGHT: { top: 0x070d26, bottom: 0x24336b, fog: 0x18224a, sun: 0xa9bfff, sunIntensity: 1.0, sunDir: [-0.3, 1, -0.6], hemiSky: 0x6f88d8, hemiGround: 0x1a2436, hemi: 0.8, night: 1 },
  MORNING: { top: 0x86c2ff, bottom: 0xffd9c4, fog: 0xf6e0d0, sun: 0xffdcb0, sunIntensity: 2.1, sunDir: [0.9, 0.45, -0.2], hemiSky: 0xffe6d6, hemiGround: 0x6d8f3a, hemi: 0.95, night: 0 },
};

const skyVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }`;
const skyFragment = /* glsl */ `
  uniform vec3 top; uniform vec3 bottom;
  varying vec3 vWorld;
  void main() {
    float h = clamp(normalize(vWorld - cameraPosition).y * 1.6 + 0.15, 0.0, 1.0);
    gl_FragColor = vec4(mix(bottom, top, pow(h, 0.8)), 1.0);
    #include <colorspace_fragment>
  }`;

export function DayNight() {
  const phase = useGame((s) => s.phase);
  const scene = useThree((s) => s.scene);
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const disc = useRef<THREE.Mesh>(null);
  /** The sky dome follows the camera, so it also surrounds far-away cutscene sets. */
  const dome = useRef<THREE.Mesh>(null);
  const camera = useThree((s) => s.camera);
  const stars = useRef<THREE.Group>(null);
  const flies = useRef<THREE.Group>(null);

  const cur = useMemo(() => {
    const p = PRESETS.DAY;
    return {
      top: new THREE.Color(p.top), bottom: new THREE.Color(p.bottom), fog: new THREE.Color(p.fog),
      sun: new THREE.Color(p.sun), hemiSky: new THREE.Color(p.hemiSky), hemiGround: new THREE.Color(p.hemiGround),
      sunDir: new THREE.Vector3(...p.sunDir).normalize(), sunIntensity: p.sunIntensity, hemi: p.hemi, night: 0,
    };
  }, []);

  const skyMat = useMemo(
    () => new THREE.ShaderMaterial({
      uniforms: { top: { value: cur.top }, bottom: { value: cur.bottom } },
      vertexShader: skyVertex, fragmentShader: skyFragment,
      side: THREE.BackSide, depthWrite: false, fog: false,
    }),
    [cur],
  );

  useMemo(() => {
    scene.fog = new THREE.Fog(cur.fog, 45, 130);
  }, [scene, cur]);

  const tmp = useMemo(() => new THREE.Color(), []);
  const tmpV = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, dt) => {
    const p = PRESETS[phase];
    const k = 1 - Math.exp(-dt * 1.4);
    cur.top.lerp(tmp.setHex(p.top), k);
    cur.bottom.lerp(tmp.setHex(p.bottom), k);
    cur.fog.lerp(tmp.setHex(p.fog), k);
    cur.sun.lerp(tmp.setHex(p.sun), k);
    cur.hemiSky.lerp(tmp.setHex(p.hemiSky), k);
    cur.hemiGround.lerp(tmp.setHex(p.hemiGround), k);
    cur.sunDir.lerp(tmpV.set(...p.sunDir).normalize(), k).normalize();
    cur.sunIntensity += (p.sunIntensity - cur.sunIntensity) * k;
    cur.hemi += (p.hemi - cur.hemi) * k;
    cur.night += (p.night - cur.night) * k;
    runtime.night = cur.night;

    (scene.fog as THREE.Fog).color.copy(cur.fog);
    glowMaterial.emissiveIntensity = 0.15 + cur.night * 1.6;

    const target = runtime.player;
    if (sun.current) {
      sun.current.color.copy(cur.sun);
      sun.current.intensity = cur.sunIntensity;
      sun.current.position.copy(target).addScaledVector(cur.sunDir, 40);
      sun.current.target.position.copy(target);
      sun.current.target.updateMatrixWorld();
    }
    if (hemi.current) {
      hemi.current.color.copy(cur.hemiSky);
      hemi.current.groundColor.copy(cur.hemiGround);
      hemi.current.intensity = cur.hemi;
    }
    if (dome.current) {
      dome.current.position.copy(camera.position);
      dome.current.scale.setScalar(Math.min(1, ((camera as THREE.PerspectiveCamera).far * 0.9) / 480)); // stay inside the far plane
    }
    if (disc.current) {
      disc.current.position.copy(target).addScaledVector(cur.sunDir, 300);
      disc.current.lookAt(target);
      (disc.current.material as THREE.MeshBasicMaterial).color.copy(cur.sun).multiplyScalar(cur.night > 0.5 ? 1.1 : 1.6);
    }
    if (stars.current) stars.current.visible = cur.night > 0.35;
    if (flies.current) {
      flies.current.visible = cur.night > 0.5;
      flies.current.position.set(target.x, 1.2, target.z);
    }
  });

  return (
    <>
      <mesh ref={dome} material={skyMat} renderOrder={-1}>
        <sphereGeometry args={[480, 32, 16]} />
      </mesh>
      <mesh ref={disc}>
        <circleGeometry args={[14, 24]} />
        <meshBasicMaterial fog={false} toneMapped={false} />
      </mesh>
      <hemisphereLight ref={hemi} />
      <directionalLight
        ref={sun}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-camera-near={1}
        shadow-camera-far={90}
        shadow-bias={-0.0006}
        shadow-normalBias={0.04}
      />
      <group ref={stars} visible={false}>
        <Stars radius={260} depth={60} count={3000} factor={6} saturation={0.3} fade speed={0.6} />
      </group>
      <group ref={flies} visible={false}>
        <Sparkles count={70} scale={[34, 3, 34]} size={4} speed={0.4} color="#ffe27a" />
      </group>
    </>
  );
}
