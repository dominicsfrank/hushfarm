"use client";
/**
 * The player's farmer: WASD / click-to-move, simple collisions, a tool in
 * hand, and three cameras:
 *  - iso: cozy isometric follow (default, best for reading the 4x4 boards)
 *  - tps: GTA-style over-the-shoulder orbit with mouse look
 *  - fps: first person with the tool as a view-model (great for night raids)
 * In tps/fps a click locks the mouse; clicking then interacts with whatever
 * bed is under the crosshair.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { type ActionKind, Crop, type GameState, isRipe, MILK_SQUEEZES, useGame } from "@/game/store";
import { DOCK, FARMS, FENCE_COLLIDERS, type Collider, type FarmId, farmColliders, groundHeight, onBridge, onDock, PARCELS, parcelBeds, PLOT_SIZE, plotLabel, plotPosition, RIVER_HALF_WIDTH, riverZ, FARM_BY_ID, FARM_VIDEOTRON, VILLAGE_COLLIDERS, WATERS, WORLD_HALF } from "@/game/world";
import { sfx } from "@/game/audio";
import { OUTFITS, PORCH, RIDES, type RideId, useLife } from "@/game/life";
import { hasUpgrade, useProgress, XP } from "@/game/progress";
import { bicycle, handTool, scooter, type ToolKind } from "@/three/models";
import { glowMaterial, runtime, voxelMaterial } from "@/three/shared";
import { ActionFx } from "./ActionFx";
import { AnimatedModel, type Motion } from "./Assets3D";

const WALK = 5.2;
const RUN = 8.5;
const RADIUS = 0.45;
const EYE = 1.72;
const ISO_OFFSET = new THREE.Vector3(12.5, 11, 12.5);
const UP = new THREE.Vector3(0, 1, 0);
/** The homestead videotron: the title shot keeps it in frame and the intro starts on it. */
const VID_NORMAL = new THREE.Vector3(Math.sin(FARM_VIDEOTRON.rotY), 0, Math.cos(FARM_VIDEOTRON.rotY));
const VID_SCREEN = new THREE.Vector3(FARM_VIDEOTRON.pos[0], 4.9, FARM_VIDEOTRON.pos[1]);
const INTRO_SECONDS = 3.2;

/** Buildings, walls, gates and every wooden fence. */
const COLLIDERS: Collider[] = [...FARMS.flatMap(farmColliders), ...VILLAGE_COLLIDERS, ...FENCE_COLLIDERS];

function collide(p: THREE.Vector3) {
  for (const [x0, z0, x1, z1] of COLLIDERS) {
    const cx = THREE.MathUtils.clamp(p.x, x0, x1);
    const cz = THREE.MathUtils.clamp(p.z, z0, z1);
    const dx = p.x - cx, dz = p.z - cz;
    const d = Math.hypot(dx, dz);
    if (d < RADIUS) {
      if (d > 1e-4) {
        p.x = cx + (dx / d) * RADIUS;
        p.z = cz + (dz / d) * RADIUS;
      } else {
        p.z = z1 + RADIUS; // inside: pop out the front
      }
    }
  }
  // the river can only be crossed on a bridge
  const dz = p.z - riverZ(p.x);
  if (Math.abs(dz) < RIVER_HALF_WIDTH + 0.25 && !onBridge(p.x)) p.z = riverZ(p.x) + Math.sign(dz || 1) * (RIVER_HALF_WIDTH + 0.25);
  // ponds and the lake: walk around them, or out along the jetty
  for (const [wx, wz, r] of WATERS) {
    const d = Math.hypot(p.x - wx, p.z - wz);
    if (d >= r + 0.2 || onDock(p.x, p.z)) continue;
    if (p.x > DOCK[0] && p.x < DOCK[2] && Math.abs(p.z - (DOCK[1] + DOCK[3]) / 2) < 3) p.z = THREE.MathUtils.clamp(p.z, DOCK[1] + 0.2, DOCK[3] - 0.2);
    else {
      p.x = wx + ((p.x - wx) / d) * (r + 0.2);
      p.z = wz + ((p.z - wz) / d) * (r + 0.2);
    }
  }
  p.x = THREE.MathUtils.clamp(p.x, -WORLD_HALF, WORLD_HALF);
  p.z = THREE.MathUtils.clamp(p.z, -WORLD_HALF, WORLD_HALF);
}

/**
 * What the farmer carries: a lantern at night, the hammer when hiding traps, and
 * by day the tool the bed under the cursor needs (seeds, watering can or sickle).
 */
function idleTool(s: GameState): ToolKind {
  if (s.phase === "NIGHT") return "lantern";
  if (s.tool === "trap") return "hammer";
  const h = s.hovered;
  if (h?.farm === "player") {
    const p = s.plots[h.index];
    return p.wild ? "hoe" : p.crop === Crop.Empty ? "seeds" : isRipe(p) ? "sickle" : "can";
  }
  return "can";
}
const ACTION_TOOL: Record<ActionKind, ToolKind> = { plant: "seeds", water: "can", harvest: "sickle", trap: "hammer", steal: "lantern", ship: "basket", refill: "can", milk: "basket", clear: "hoe" };
/** How long each action's animation runs (seconds). */
const ACTION_TIME: Record<ActionKind, number> = { plant: 1, water: 1.3, harvest: 0.8, trap: 0.9, steal: 0.9, ship: 0.7, refill: 1.6, milk: 0.3, clear: 1.1 };

/** The tool in the farmer's hand. The hand bone's forward is the model's back, hence the half turn. */
function HeldTool({ kind, inHand = true, visible = true }: { kind: ToolKind; inHand?: boolean; visible?: boolean }) {
  const t = handTool(kind);
  return (
    <group name="held-tool" rotation-y={inHand ? Math.PI : 0} visible={visible}>
      <group name={`tilt-${kind}`} rotation-x={kind === "hoe" || kind === "hammer" ? -0.5 : 0}>
        <mesh geometry={t.main} material={voxelMaterial} castShadow />
        {t.glow && <mesh geometry={t.glow} material={glowMaterial} />}
      </group>
    </group>
  );
}
const TOOL_KINDS: ToolKind[] = ["can", "hammer", "lantern", "basket", "seeds", "sickle", "hoe"];

/** Every tool is mounted in the hand at once and only the held one is shown: switching never mounts anything. */
function ToolRack({ held, inHand = true }: { held: ToolKind | null; inHand?: boolean }) {
  return <>{TOOL_KINDS.map((k) => <HeldTool key={k} kind={k} inHand={inHand} visible={k === held} />)}</>;
}
/** How high the farmer sits above the ground on each ride, and how far the ride sits ahead of the hips. */
const RIDE_SEAT: Record<RideId, number> = { bike: 0.4, scooter: 0.2 };
const RIDE_FORWARD: Record<RideId, number> = { bike: 0.32, scooter: 0.5 };
/** The voxel rides are modelled at real size; the chunky BlockImagine farmer needs them a little bigger. */
const RIDE_SCALE: Record<RideId, number> = { bike: 1.25, scooter: 1.3 };
/** On the tractor: the seat height, where the seat sits relative to the model, and how fast it crawls. */
const TRACTOR = { seat: 0.62, forward: 0.15, speed: 1.3, plough: 1.5 };
/** Where the tractor waits by the barn (it drives itself back there when you climb down). */
const TRACTOR_HOME: [number, number] = [FARM_BY_ID.player.center[0] + 6.6, FARM_BY_ID.player.center[1] - 2.7];

/** The vehicles you own, each in its chosen paint (only the active one is shown). */
function Rides() {
  const rides = useLife((s) => s.rides);
  return (
    <>
      {rides.bike && <mesh name="bike" geometry={bicycle(rides.bike)} material={voxelMaterial} scale={RIDE_SCALE.bike} castShadow />}
      {rides.scooter && <mesh name="scooter" geometry={scooter(rides.scooter)} material={voxelMaterial} scale={RIDE_SCALE.scooter} castShadow />}
    </>
  );
}
const env = (k: number, edge = 0.18) => Math.max(0, Math.min(1, k / edge, (1 - k) / edge)); // ease in, hold, ease out

export function Player() {
  const idle = useGame(idleTool);
  const lastAction = useGame((s) => s.lastAction);
  const [acting, setActing] = useState<ActionKind | null>(null);
  useEffect(() => {
    if (lastAction) setActing(lastAction.kind);
  }, [lastAction]);
  const milkingNow = useGame((s) => !!s.milking);
  const onBike = useLife((s) => !!s.riding);
  const onTractor = useProgress((s) => s.driving);
  const onRide = onBike || onTractor;
  const held: ToolKind | null = milkingNow || onRide ? null : acting ? ACTION_TOOL[acting] : idle;
  const mode = useGame((s) => s.cameraMode);
  const outfit = useLife((s) => OUTFITS.find((o) => o.id === s.outfit)?.model ?? "farmer");
  /** The running action; `elapsed` grows by (capped) frame time, so a slow frame never skips the animation. */
  const action = useRef<{ kind: ActionKind; elapsed: number; pos: [number, number] } | null>(null);
  const clock = useRef(0);
  const group = useRef<THREE.Group>(null);
  const viewModel = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: 0 });
  const keys = useRef(new Set<string>());
  const yaw = useRef(Math.PI / 4);
  const pitch = useRef(0.35);
  const zoom = useRef(1);
  const heading = useRef(0);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const marker = useRef<THREE.Mesh>(null);
  const milkProps = useRef<THREE.Group>(null);
  const milkWalk = useRef(0);
  const ride = useRef<THREE.Group>(null);
  const parkedRide = useRef<THREE.Group>(null);
  const tractor = useRef<THREE.Group>(null);
  const pedal = useRef(0);
  // Always mounted, only its intensity changes: adding/removing a light makes three.js recompile every shader.
  const handLight = useRef<THREE.PointLight>(null);

  // sensible pitch whenever the view changes
  useEffect(() => {
    pitch.current = mode === "fps" ? 0 : 0.35;
    if (mode === "iso" && document.pointerLockElement) document.exitPointerLock();
  }, [mode]);

  useEffect(() => {
    const el = gl.domElement;
    const raycaster = new THREE.Raycaster();
    const locked = () => document.pointerLockElement === el;

    /** Interact with the bed under the crosshair (tps / fps). */
    const interact = () => {
      raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
      raycaster.far = 40;
      for (const hit of raycaster.intersectObjects(scene.children, true)) {
        const plot = hit.object.userData.plot as { farm: FarmId; index: number; x: number; z: number } | undefined;
        if (plot) {
          useGame.getState().clickPlot(plot.farm, plot.index, [plot.x, plot.z]);
          return;
        }
        for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
          if (o.userData.well) {
            useGame.getState().goRefill();
            return;
          }
          if (typeof o.userData.cow === "number") {
            useGame.getState().goMilk(o.userData.cow);
            return;
          }
        }
        if (hit.object.userData.ground) return;
      }
    };

    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (!useGame.getState().started) return; // on the title screen the arrows and W/S move the menu cursor, not the farmer
      const key = e.key.toLowerCase();
      if (key === "v" && !e.repeat) useGame.getState().cycleCamera();
      if (key === "r" && !e.repeat && !useProgress.getState().driving) useLife.getState().toggleRide();
      if (key === "t" && !e.repeat) {
        const p = runtime.player;
        const prog = useProgress.getState();
        if (!prog.driving && Math.hypot(p.x - TRACTOR_HOME[0], p.z - TRACTOR_HOME[1]) > 4.5) useGame.getState().whisper("Walk over to the tractor by the barn, then press **T**.", "system");
        else {
          if (useLife.getState().riding) useLife.getState().toggleRide();
          prog.toggleDrive();
        }
      }
      keys.current.add(key);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const wheel = (e: WheelEvent) => {
      zoom.current = THREE.MathUtils.clamp(zoom.current * (1 + e.deltaY * 0.001), 0.45, 1.8);
    };
    let dragging = false;
    let lastX = 0, lastY = 0;
    const pd = (e: PointerEvent) => {
      const m = useGame.getState().cameraMode;
      if (m !== "iso" && e.button === 0) {
        if (locked()) interact();
        else el.requestPointerLock?.();
        return;
      }
      if (e.button === 2) {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
      }
    };
    const look = (dx: number, dy: number) => {
      const m = useGame.getState().cameraMode;
      yaw.current -= dx * 0.0035;
      if (m === "fps") pitch.current = THREE.MathUtils.clamp(pitch.current - dy * 0.003, -1.2, 1.2);
      else pitch.current = THREE.MathUtils.clamp(pitch.current + dy * 0.003, -0.15, 1.2);
    };
    const pm = (e: PointerEvent) => {
      if (locked()) look(e.movementX, e.movementY);
      else if (dragging) {
        look((e.clientX - lastX) * 2.2, (e.clientY - lastY) * 2.2);
        lastX = e.clientX;
        lastY = e.clientY;
      }
    };
    const pu = () => (dragging = false);
    const ctx = (e: Event) => e.preventDefault();
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    el.addEventListener("wheel", wheel, { passive: true });
    el.addEventListener("pointerdown", pd);
    window.addEventListener("pointermove", pm);
    window.addEventListener("pointerup", pu);
    el.addEventListener("contextmenu", ctx);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", pd);
      window.removeEventListener("pointermove", pm);
      window.removeEventListener("pointerup", pu);
      el.removeEventListener("contextmenu", ctx);
    };
  }, [gl, camera, scene]);

  const tmp = useMemo(() => ({ dir: new THREE.Vector3(), desired: new THREE.Vector3(), look: new THREE.Vector3(), fwd: new THREE.Vector3() }), []);
  // crosshair hover (tps / fps): cheap raycast against the beds only, a few times per second
  const aim = useMemo(() => ({ ray: new THREE.Raycaster(), beds: [] as THREE.Object3D[], next: 0, refresh: 0 }), []);
  const updateAim = (now: number) => {
    if (now < aim.next) return;
    aim.next = now + 0.1;
    if (now > aim.refresh) {
      aim.refresh = now + 3;
      aim.beds = [];
      scene.traverse((o) => o.userData.plot && aim.beds.push(o));
    }
    aim.ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    aim.ray.far = 40;
    const hit = aim.ray.intersectObjects(aim.beds, false)[0];
    const plot = hit?.object.userData.plot as { farm: FarmId; index: number } | undefined;
    const cur = useGame.getState().hovered;
    if (plot?.farm !== cur?.farm || plot?.index !== cur?.index) useGame.getState().setHovered(plot ? { farm: plot.farm, index: plot.index } : null);
  };
  const lookAt = useRef(new THREE.Vector3().copy(runtime.player));
  const introAt = useRef<number | null>(null);

  // start the matching animation whenever an action is performed
  useEffect(() => {
    let last = useGame.getState().lastAction;
    return useGame.subscribe((st) => {
      if (st.lastAction && st.lastAction !== last) {
        last = st.lastAction;
        action.current = { kind: last.kind, elapsed: 0, pos: last.pos };
        if (useLife.getState().riding) useLife.getState().toggleRide(); // hop off to work the bed
        if (useProgress.getState().driving) useProgress.setState({ driving: false });
      }
    });
  }, []);
  /** 0..1 progress of the running action, or -1. */
  const progress = () => {
    const a = action.current;
    if (!a) return -1;
    const k = a.elapsed / ACTION_TIME[a.kind];
    if (k > 1) {
      action.current = null;
      setActing(null); // put the action's tool away only once its animation has really played
    }
    return k > 1 ? -1 : k;
  };
  const swing = () => {
    const k = progress();
    return k < 0 ? 0 : Math.sin(k * Math.PI);
  };
  /** Rest pose of every bone we bend, captured when an action starts and put back when it ends. */
  const rest = useRef<Map<THREE.Object3D, THREE.Euler> | null>(null);
  /** Per-tool arm poses, added on top of the rest pose. */
  const milkRest = useRef<Map<THREE.Object3D, THREE.Euler> | null>(null);
  /** Sitting on the milking stool, both hands at the udder; each squeeze pulls one hand down. */
  const milkingPose = (model: THREE.Object3D) => {
    const st = useGame.getState();
    const names = ["leg_upper_right_bone", "leg_upper_left_bone", "leg_lower_right_bone", "leg_lower_left_bone", "arm_upper_right_bone", "arm_upper_left_bone", "arm_lower_right_bone", "arm_lower_left_bone", "head_bone"];
    if (!st.milking) {
      if (milkRest.current) {
        milkRest.current.forEach((e, b) => b.rotation.copy(e));
        milkRest.current = null;
      }
      return false;
    }
    if (!milkRest.current) {
      milkRest.current = new Map();
      for (const n of names) {
        const b = model.getObjectByName(n);
        if (b) milkRest.current.set(b, b.rotation.clone());
      }
    }
    const since = (Date.now() - (st.lastAction?.kind === "milk" ? st.lastAction.at : 0)) / 1000;
    const pull = since < 0.35 ? Math.sin((since / 0.35) * Math.PI) : 0; // a squeeze-and-release on every try
    const right = (st.milking.squeezes + st.milking.misses) % 2 === 1; // the hands take turns
    const t = performance.now() / 1000;
    const knead = Math.sin(t * 5) * 0.05; // hands never quite still at the udder
    const set = (n: string, x: number) => {
      const b = model.getObjectByName(n);
      const r = b && milkRest.current!.get(b);
      if (b && r) b.rotation.set(r.x + x, r.y, r.z);
    };
    // thighs forward (positive x, like the arms), shins back down to the ground
    set("leg_upper_right_bone", Math.PI / 2);
    set("leg_upper_left_bone", Math.PI / 2);
    set("leg_lower_right_bone", -Math.PI / 2);
    set("leg_lower_left_bone", -Math.PI / 2);
    set("arm_upper_right_bone", 1.05 + knead - (right ? pull * 0.4 : 0));
    set("arm_upper_left_bone", 1.05 - knead - (!right ? pull * 0.4 : 0));
    set("arm_lower_right_bone", 0.35 + (right ? pull * 0.25 : 0));
    set("arm_lower_left_bone", 0.35 + (!right ? pull * 0.25 : 0));
    set("head_bone", 0.38 + Math.sin(t * 0.7) * 0.03);
    return true;
  };
  const drove = useRef(false);
  /**
   * The plough behind the tractor turns any wild bed of a parcel you own into
   * tilled soil. Rows driven straight along the field (heading close to the
   * grid axes) earn a harvest bonus: an encrypted euint8 in the contract.
   */
  const plough = (pos: THREE.Vector3, h: number) => {
    const st = useGame.getState();
    const owned = useProgress.getState().parcels;
    const half = PLOT_SIZE / 2 + 0.1;
    // the double plough (upgrade) cuts a second furrow one bed to the side
    const shares = hasUpgrade("plough2") ? [-1.03, 1.03] : [0];
    const hits = new Set<number>();
    for (const side of shares) {
      const bx = pos.x - Math.sin(h) * TRACTOR.plough + Math.cos(h) * side, bz = pos.z - Math.cos(h) * TRACTOR.plough - Math.sin(h) * side;
      for (const parcel of PARCELS) {
        if (!owned.includes(parcel.id)) continue;
        for (const i of parcelBeds(parcel)) {
          if (!st.plots[i].wild) continue;
          const [x, z] = plotPosition("player", i);
          if (Math.abs(bx - x) < half && Math.abs(bz - z) < half) hits.add(i);
        }
      }
    }
    if (!hits.size) return;
    const straight = 1 - Math.abs(Math.sin(2 * h));
    const bonus = straight > 0.97 ? 2 : straight > 0.85 ? 1 : 0;
    useGame.setState({ plots: st.plots.map((p, i) => (hits.has(i) ? { ...p, wild: false, bonus } : p)) });
    useProgress.getState().addXp(XP.clear * hits.size, "");
    sfx("hoe-dig", { volume: 0.7 });
    if (bonus === 2) st.whisper(`Ploughed ${[...hits].map(plotLabel).join(" + ")} dead straight: **+2 harvest bonus** (encrypted).`, "system");
  };
  const rideRest = useRef<Map<THREE.Object3D, THREE.Euler> | null>(null);
  /** On the scooter: sitting tall, hands on the bars. On the bike: pedalling. */
  const ridingPose = (model: THREE.Object3D) => {
    const riding = useProgress.getState().driving ? "tractor" : useLife.getState().riding;
    const names = ["leg_upper_right_bone", "leg_upper_left_bone", "leg_lower_right_bone", "leg_lower_left_bone", "arm_upper_right_bone", "arm_upper_left_bone", "arm_lower_right_bone", "arm_lower_left_bone"];
    if (!riding) {
      if (rideRest.current) {
        rideRest.current.forEach((e, b) => b.rotation.copy(e));
        rideRest.current = null;
      }
      return false;
    }
    if (!rideRest.current) {
      rideRest.current = new Map();
      for (const n of names) {
        const b = model.getObjectByName(n);
        if (b) rideRest.current.set(b, b.rotation.clone());
      }
    }
    const set = (n: string, x: number) => {
      const b = model.getObjectByName(n);
      const r = b && rideRest.current!.get(b);
      if (b && r) b.rotation.set(r.x + x, r.y, r.z);
    };
    if (riding === "bike") {
      const a = pedal.current;
      set("leg_upper_right_bone", 1.0 + Math.sin(a) * 0.38);
      set("leg_upper_left_bone", 1.0 - Math.sin(a) * 0.38);
      set("leg_lower_right_bone", -1.05 + Math.cos(a) * 0.35);
      set("leg_lower_left_bone", -1.05 - Math.cos(a) * 0.35);
      set("arm_upper_right_bone", 1.05);
      set("arm_upper_left_bone", 1.05);
      set("arm_lower_right_bone", 0.35);
      set("arm_lower_left_bone", 0.35);
    } else {
      set("leg_upper_right_bone", 1.45);
      set("leg_upper_left_bone", 1.45);
      set("leg_lower_right_bone", -1.3);
      set("leg_lower_left_bone", -1.3);
      set("arm_upper_right_bone", 1.2);
      set("arm_upper_left_bone", 1.2);
      set("arm_lower_right_bone", 0.3);
      set("arm_lower_left_bone", 0.3);
    }
    return true;
  };
  const afterAnimate = (model: THREE.Object3D) => {
    if (milkingPose(model)) return;
    if (ridingPose(model)) return;
    const k = progress();
    const a = action.current;
    const arm = model.getObjectByName("arm_upper_right_bone");
    const fore = model.getObjectByName("arm_lower_right_bone");
    const tilt = model.getObjectByName(`tilt-${a?.kind === "water" ? "can" : "none"}`);
    if (!a || k < 0 || !arm) {
      if (rest.current) {
        rest.current.forEach((e, bone) => bone.rotation.copy(e));
        rest.current = null;
      }
      return;
    }
    rest.current ??= new Map();
    // remember each bone's rest the first time it's bent (an action can start while another is still playing)
    for (const b of [arm, fore, tilt]) if (b && !rest.current.has(b)) rest.current.set(b, b.rotation.clone());
    const base = (b: THREE.Object3D) => rest.current!.get(b)!;
    const pose = (b: THREE.Object3D | undefined, dx: number, dz = 0) => {
      if (!b) return;
      b.rotation.x = base(b).x + dx;
      b.rotation.z = base(b).z + dz;
    };
    const e = env(k);
    switch (a.kind) {
      case "plant": // reach out over the bed and scatter seeds with little flicks
        pose(arm, (0.95 + Math.sin(k * Math.PI * 6) * 0.18) * e);
        pose(fore, 0.4 * e);
        break;
      case "water": // hold the can out and tip it so the spout points at the bed
        pose(arm, 1.15 * e);
        // the can sits half-turned in the hand, so its tilt counters the arm: level it, then tip the spout down
        pose(tilt, 2.45 * e + Math.sin(k * Math.PI * 8) * 0.05 * e);
        break;
      case "harvest": // raise the sickle, then sweep it across the crop
        pose(arm, 1.35 * e, (0.9 - 1.9 * k) * e);
        break;
      case "refill": // lower the can over the well's rim and lift it back up, full
        pose(arm, 0.75 * e);
        pose(fore, 0.5 * e);
        break;
      case "clear": // two big hoe chops into the turf
        pose(arm, 2.3 * Math.abs(Math.sin(k * Math.PI * 2)));
        pose(fore, 0.3 * e);
        break;
      case "trap": // two hammer taps to drive the stake in
        pose(arm, 2.1 * Math.abs(Math.sin(k * Math.PI * 2)));
        break;
      default: // steal / ship: reach down and grab or drop
        pose(arm, 1.3 * Math.sin(k * Math.PI));
    }
  };

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    clock.current = state.clock.elapsedTime;
    if (action.current) action.current.elapsed += dt;
    const g = group.current;
    if (!g) return;
    const s = useGame.getState();
    if (s.cutscene) {
      // the cutscene owns the camera and has its own actors
      g.visible = false;
      if (viewModel.current) viewModel.current.visible = false;
      if (handLight.current) handLight.current.intensity = 0;
      return;
    }
    const pos = runtime.player;
    const m = s.cameraMode;

    if (s.teleportTo) {
      pos.set(s.teleportTo[0], 0, s.teleportTo[1]);
      s.consumeTeleport();
    }

    // walking over to a cow: aim for her side, start milking on arrival (or after a few seconds if fences are in the way)
    const cowAt = (i: number) => runtime.cows[i];
    if (s.pendingMilk !== null && !s.milking) {
      const c = cowAt(s.pendingMilk);
      if (c) {
        const side: [number, number] = [c.x + Math.cos(c.yaw) * 1.15, c.z - Math.sin(c.yaw) * 1.15];
        if (!s.moveTarget || Math.hypot(s.moveTarget[0] - side[0], s.moveTarget[1] - side[1]) > 0.3) useGame.setState({ moveTarget: side });
        milkWalk.current += dt;
        if (Math.hypot(pos.x - side[0], pos.z - side[1]) < 0.6 || milkWalk.current > 5) {
          milkWalk.current = 0;
          s.startMilking(s.pendingMilk);
        }
      }
    } else milkWalk.current = 0;
    if (s.milking) {
      // seated at the cow's side, facing her flank
      const c = cowAt(s.milking.cow);
      if (c) {
        pos.set(c.x + Math.cos(c.yaw) * 1.05 - Math.sin(c.yaw) * 0.2, 0, c.z - Math.sin(c.yaw) * 1.05 - Math.cos(c.yaw) * 0.2);
        heading.current = c.yaw - Math.PI / 2;
        g.position.set(pos.x, -0.12, pos.z);
        g.rotation.y = heading.current;
        g.visible = true;
        motion.current.speed = 0;
        if (keys.current.has("escape")) s.stopMilking();
        // the milking shot: low, over the farmer's shoulder, onto the udder and the pail
        const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
        const camK = 1 - Math.exp(-dt * 4);
        tmp.desired.set(c.x + rx * 2.6 - fx * 4.2, 2.3, c.z + rz * 2.6 - fz * 4.2); // from behind the cow: the farmer in profile, the udder and pail between them
        tmp.look.set(c.x + rx * 0.45 - fx * 0.15, 0.6, c.z + rz * 0.45 - fz * 0.15);
        camera.position.lerp(tmp.desired, camK);
        lookAt.current.lerp(tmp.look, camK);
        camera.lookAt(lookAt.current);
        if (milkProps.current) {
          milkProps.current.visible = true;
          milkProps.current.position.set(pos.x, 0, pos.z);
          milkProps.current.rotation.y = heading.current;
          const milkTop = milkProps.current.getObjectByName("milk-level");
          if (milkTop) milkTop.position.y = 0.06 + (s.milking.squeezes / MILK_SQUEEZES) * 0.34;
        }
        return;
      }
    }
    if (milkProps.current) milkProps.current.visible = false;

    // camera-relative input
    const k = keys.current;
    const ix = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0);
    const iz = (k.has("s") || k.has("arrowdown") ? 1 : 0) - (k.has("w") || k.has("arrowup") ? 1 : 0);
    if (k.has("q")) yaw.current += dt * 1.8;
    if (k.has("e")) yaw.current -= dt * 1.8;
    const camYaw = m === "iso" ? Math.PI / 4 : yaw.current;
    runtime.camYaw = camYaw;
    const dir = tmp.dir.set(0, 0, 0);
    if (ix || iz) {
      dir.set(ix, 0, iz).normalize().applyAxisAngle(UP, camYaw);
      if (s.moveTarget) useGame.setState({ moveTarget: null, pendingAction: null, pendingMilk: null });
    } else if (s.moveTarget) {
      dir.set(s.moveTarget[0] - pos.x, 0, s.moveTarget[1] - pos.z);
      const dist = dir.length();
      const arrive = s.pendingAction ? 1.15 : s.pendingRefill ? 0.4 : 0.12;
      if (dist < arrive) {
        dir.set(0, 0, 0);
        const action = s.pendingAction;
        useGame.setState({ moveTarget: null });
        if (action) s.performAction(action);
        else if (s.pendingRefill) s.refillCan();
      } else dir.divideScalar(dist);
    }

    const running = k.has("shift") || (s.moveTarget && Math.hypot(s.moveTarget[0] - pos.x, s.moveTarget[1] - pos.z) > 12);
    const life = useLife.getState();
    const riding = life.riding;
    if (riding && (s.pendingMilk !== null || s.pendingRefill)) life.toggleRide(); // off the saddle to milk or fetch water
    const driving = useProgress.getState().driving;
    if (driving && (s.pendingMilk !== null || s.pendingRefill)) useProgress.setState({ driving: false });
    if (driving && !drove.current) pos.set(TRACTOR_HOME[0], 0, TRACTOR_HOME[1] + 0.6); // climb into the seat
    drove.current = driving;
    const speed = dir.lengthSq() > 0 ? (driving ? WALK * TRACTOR.speed : riding ? WALK * RIDES[riding].speed * (running ? 1.25 : 1) : running ? RUN : WALK) : 0;
    pos.addScaledVector(dir, speed * dt);
    collide(pos);
    pos.y = groundHeight(pos.x, pos.z);
    motion.current.speed = riding || driving || speed === 0 ? 0 : running ? 1.7 : 1.1;
    if (driving && speed > 0) plough(pos, heading.current);
    pedal.current += speed * dt * 1.6;

    // face where we walk (fps: always face where we look)
    // during an action, turn to face the bed being worked on
    const act = action.current;
    const facing = act && speed === 0 && Math.hypot(act.pos[0] - pos.x, act.pos[1] - pos.z) > 0.2 ? Math.atan2(act.pos[0] - pos.x, act.pos[1] - pos.z) : null;
    const targetHeading = m === "fps" ? camYaw + Math.PI : speed > 0 ? Math.atan2(dir.x, dir.z) : facing ?? heading.current;
    let diff = targetHeading - heading.current;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    heading.current += diff * Math.min(1, dt * 12);
    g.position.copy(pos);
    if (riding) g.position.y += RIDE_SEAT[riding];
    if (driving) g.position.y += TRACTOR.seat;
    if (tractor.current) {
      tractor.current.visible = driving;
      if (driving) {
        tractor.current.position.set(pos.x - Math.sin(heading.current) * TRACTOR.forward, pos.y, pos.z - Math.cos(heading.current) * TRACTOR.forward);
        tractor.current.rotation.y = heading.current;
      }
    }
    g.rotation.y = heading.current;
    g.visible = m !== "fps";
    // the bike / scooter under the farmer, or parked where they got off
    if (ride.current) {
      ride.current.visible = !!riding;
      if (riding) {
        ride.current.position.set(pos.x + Math.sin(heading.current) * RIDE_FORWARD[riding], pos.y, pos.z + Math.cos(heading.current) * RIDE_FORWARD[riding]);
        ride.current.rotation.y = heading.current;
        ride.current.children.forEach((c) => (c.visible = c.name === riding));
      }
    }
    if (parkedRide.current) {
      const parked = !riding && life.parked;
      parkedRide.current.visible = !!parked;
      if (parked) {
        const at = life.parkedAt ?? PORCH;
        parkedRide.current.position.set(at[0], groundHeight(at[0], at[1]), at[1]);
        parkedRide.current.children.forEach((c) => (c.visible = c.name === parked));
      }
    }
    if (handLight.current) {
      handLight.current.intensity = s.phase === "NIGHT" ? 6 : 0;
      handLight.current.position.set(pos.x, pos.y + 1.1, pos.z);
    }

    // click marker
    if (marker.current) {
      marker.current.visible = !!s.moveTarget;
      if (s.moveTarget) {
        marker.current.position.set(s.moveTarget[0], 0.06, s.moveTarget[1]);
        marker.current.scale.setScalar(1 + Math.sin(state.clock.elapsedTime * 6) * 0.15);
      }
    }

    // dev only: park the camera for screenshots (window.__camOverride = { pos: [x,y,z], look: [x,y,z] })
    const ov = process.env.NODE_ENV !== "production" ? (window as unknown as { __camOverride?: { pos: number[]; look: number[] } }).__camOverride : undefined;
    if (ov) {
      camera.position.set(ov.pos[0], ov.pos[1], ov.pos[2]);
      camera.lookAt(ov.look[0], ov.look[1], ov.look[2]);
      return;
    }

    // title screen: slow cinematic sweep over the homestead, the Zama videotron rising behind it
    if (!s.started) {
      const [hx, hz] = FARM_BY_ID.player.center;
      const a = Math.PI / 2 - 0.35 + Math.sin(state.clock.elapsedTime * 0.06) * 0.75;
      camera.position.set(hx + 2 + Math.cos(a) * 30, 13 + Math.sin(state.clock.elapsedTime * 0.12) * 2, hz - 4 + Math.sin(a) * 30);
      lookAt.current.set(hx + 5, 2.5, hz - 6);
      camera.lookAt(lookAt.current);
      return;
    }

    const ck = 1 - Math.exp(-dt * (m === "iso" ? 5 : 12));
    const desired = tmp.desired;
    if (m === "iso") {
      desired.copy(pos).addScaledVector(ISO_OFFSET, zoom.current);
      tmp.look.set(pos.x + 1.4 * zoom.current, pos.y, pos.z + 1.4 * zoom.current);
    } else if (m === "tps") {
      // GTA-style: orbit behind the shoulder
      const d = 6 * zoom.current;
      const p = pitch.current;
      desired.set(pos.x + Math.sin(camYaw) * Math.cos(p) * d, pos.y + 1.7 + Math.sin(p) * d, pos.z + Math.cos(camYaw) * Math.cos(p) * d);
      tmp.look.set(pos.x - Math.cos(camYaw) * 0.6, pos.y + 1.6, pos.z + Math.sin(camYaw) * 0.6); // slight shoulder offset
    } else {
      const bob = speed > 0 ? Math.sin(state.clock.elapsedTime * (running ? 14 : 10)) * 0.05 : 0;
      desired.set(pos.x, pos.y + EYE + bob, pos.z);
      const f = tmp.fwd.set(-Math.sin(camYaw) * Math.cos(pitch.current), Math.sin(pitch.current), -Math.cos(camYaw) * Math.cos(pitch.current));
      tmp.look.copy(desired).add(f);
    }
    if (m === "fps") {
      camera.position.copy(desired);
      lookAt.current.copy(tmp.look);
    } else {
      camera.position.lerp(desired, ck);
      lookAt.current.lerp(tmp.look, ck);
    }
    // intro right after Start: hold on the videotron, then glide home to the farmer
    introAt.current ??= state.clock.elapsedTime;
    const ik = (state.clock.elapsedTime - introAt.current) / INTRO_SECONDS;
    if (ik < 1) {
      const e = THREE.MathUtils.smootherstep(ik, 0.3, 1);
      const from = tmp.dir.copy(VID_SCREEN).addScaledVector(VID_NORMAL, 10).setY(6.2);
      camera.position.lerpVectors(from, desired, e);
      camera.position.y += Math.sin(e * Math.PI) * 5; // gentle arc over the farmhouse roof
      lookAt.current.lerpVectors(VID_SCREEN, tmp.look, e);
    }
    camera.lookAt(lookAt.current);
    if (m !== "iso") updateAim(state.clock.elapsedTime);

    // first-person view-model: the tool floats bottom-right, bobbing and swinging
    const vm = viewModel.current;
    if (vm) {
      vm.visible = m === "fps";
      if (m === "fps") {
        vm.position.copy(camera.position);
        vm.quaternion.copy(camera.quaternion);
        const sw = swing();
        const sway = speed > 0 ? Math.sin(state.clock.elapsedTime * 10) * 0.02 : 0;
        const tool = vm.children[0];
        const hang = s.phase === "NIGHT" ? 0.3 : 0; // the lantern hangs lower
        tool.position.set(0.34 + sway, -0.36 + hang + Math.abs(sway) - sw * 0.1, -0.75);
        tool.rotation.set(-0.15 - sw * 1.4, Math.PI + 0.25, 0);
      }
    }
  });

  return (
    <>
      <group ref={group}>
        <AnimatedModel key={outfit} name={outfit} motion={motion} hold={<ToolRack held={held} />} afterAnimate={afterAnimate} lod={false} />
      </group>
      <group ref={ride} visible={false}>
        <Rides />
      </group>
      <group ref={tractor} visible={false}>
        <AnimatedModel name="tractor" lod={false} />
      </group>
      <group ref={parkedRide} visible={false} rotation-y={-0.6}>
        <Rides />
      </group>
      <ActionFx />
      <group ref={viewModel} visible={false}>
        <group scale={1.3}>
          <ToolRack held={held} inHand={false} />
        </group>
      </group>
      <group ref={milkProps} visible={false}>
        {/* three-legged milking stool under the farmer */}
        <mesh position={[0, 0.62, -0.15]} castShadow>
          <cylinderGeometry args={[0.28, 0.28, 0.08, 8]} />
          <meshLambertMaterial color="#8b5a2b" />
        </mesh>
        {[0, 2.1, 4.2].map((a) => (
          <mesh key={a} position={[Math.sin(a) * 0.17, 0.3, -0.15 + Math.cos(a) * 0.17]} castShadow>
            <boxGeometry args={[0.06, 0.6, 0.06]} />
            <meshLambertMaterial color="#5a3a1f" />
          </mesh>
        ))}
        {/* the pail, under the udder, filling up with every good squeeze */}
        <group position={[0, 0, 0.62]}>
          <mesh position={[0, 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.24, 0.2, 0.44, 10, 1, true]} />
            <meshLambertMaterial color="#9aa3ad" side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0.01, 0]}>
            <cylinderGeometry args={[0.2, 0.2, 0.02, 10]} />
            <meshLambertMaterial color="#7c848d" />
          </mesh>
          <mesh name="milk-level" position={[0, 0.06, 0]}>
            <cylinderGeometry args={[0.215, 0.215, 0.02, 10]} />
            <meshLambertMaterial color="#fbf8ef" />
          </mesh>
        </group>
      </group>
      <pointLight ref={handLight} color="#ffb04a" intensity={0} distance={7} decay={1.6} />
      <mesh ref={marker} rotation-x={-Math.PI / 2} visible={false}>
        <ringGeometry args={[0.28, 0.4, 20]} />
        <meshBasicMaterial color="#ffe08a" toneMapped={false} transparent opacity={0.9} />
      </mesh>
    </>
  );
}
