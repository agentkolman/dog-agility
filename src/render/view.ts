import * as THREE from 'three';
import type { Breed } from '../sim/breeds.ts';
import { COURSE, RING, aFrameAngle, defPose, isJump, railPoint } from '../sim/course.ts';
import { clamp, lerp, toLocal, toWorld, wrap } from '../sim/math.ts';
import type { Frame, Run } from '../sim/run.ts';
import { pathFor } from '../sim/run.ts';
import { buildArena } from './arena.ts';
import { Bake } from './bake.ts';
import { DogModel, type DogPose } from './dogmodel.ts';
import { Equipment } from './equipment.ts';
import { HandlerModel } from './humanmodel.ts';
import { C } from './palette.ts';

export type CameraMode = 'chase' | 'dog' | 'tv';
const TV = [[-14, 4.2, -17.2], [2, 4.6, -17.4], [17, 4.2, -13], [19.6, 4.4, 4], [8, 4.4, 17.4], [-8, 4.4, 17.4], [-20, 4.2, 5], [-20, 4.2, -8]];

export function poseOf(run: Run, idle: number): DogPose {
  const d = run.dog, r = d.rail;
  return {
    x: d.x, y: d.y, z: d.z, yaw: d.yaw, pitch: d.pitch, lean: d.lean, bend: d.bend, phase: d.phase, speed: r ? r.v : d.speed,
    tuck: d.air ? d.pawLift(0) : 0, airborne: !!d.air || !!r?.float, weaving: !!r && run.world.obs[r.ob].def.type === 'weave', idle, headTurn: 0,
  };
}

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.08, 90);
  mode: CameraMode = 'chase';
  scale = 1;
  software: boolean;
  equipment: Equipment | null = null;
  private dog: DogModel | null = null;
  private ghost: DogModel | null = null;
  private handler = new HandlerModel();
  private zone: THREE.Mesh;
  private line: THREE.Mesh | null = null;
  private camYaw = 0;
  private camPos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private tv = 0;
  private fresh = true;
  private slow = 0;
  private fast = 0;
  private v = new THREE.Vector3();
  private host: HTMLElement;

  constructor(host: HTMLElement) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    const gl = this.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    this.software = /swiftshader|llvmpipe|software|basic render/i.test(name);
    this.renderer.domElement.className = 'stage';
    host.prepend(this.renderer.domElement);
    this.scene.background = new THREE.Color(C.hall);
    this.scene.add(buildArena(), new THREE.HemisphereLight('#dfeaff', '#3d6a55', 2.1));
    const sun = new THREE.DirectionalLight('#fff3dd', 1.9); sun.position.set(0.35, 0.85, -0.4); this.scene.add(sun);
    this.handler.addTo(this.scene);
    this.zone = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#c8ff7a', transparent: true, opacity: 0.4, depthWrite: false }));
    this.zone.visible = false; this.scene.add(this.zone);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight;
    this.renderer.setPixelRatio(this.scale * (this.software ? 1 : Math.min(devicePixelRatio, 2)));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  /** Trade sharpness for smoothness when frames run long, and take it back when there is room. */
  adapt(frameMs: number) {
    if (frameMs > 24) { this.slow++; this.fast = 0; } else if (frameMs < 17.5) { this.fast++; this.slow = Math.max(0, this.slow - 1); }
    if (this.slow > 24 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale - 0.125); this.slow = 0; this.resize(); }
    else if (this.fast > 900 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.125); this.fast = 0; this.resize(); }
  }

  setRun(run: Run, ghost: boolean) {
    this.equipment?.group.removeFromParent(); this.equipment?.dispose();
    this.equipment = new Equipment(run.world); this.scene.add(this.equipment.group);
    this.setDog(run.breed);
    this.ghost?.remove(); this.ghost = null;
    if (ghost) { this.ghost = new DogModel(run.breed, true); this.ghost.addTo(this.scene); this.ghost.visible = false; }
    this.setLine(run.breed);
    this.fresh = true;
  }
  setDog(b: Breed) { this.dog?.remove(); this.dog = new DogModel(b); this.dog.addTo(this.scene); }

  private setLine(b: Breed) {
    if (this.line) { this.line.removeFromParent(); this.line.geometry.dispose(); }
    const k = new Bake(), path = pathFor(b.heightClass);
    for (let i = 0; i < path.length; i += 5) if (!path[i].rail) k.at(path[i].x, 0.014, path[i].z, path[i].yaw).patch(0, 0, 0.26, 0.05, 0, '#8fd0b0');
    this.line = k.mesh(); this.scene.add(this.line);
  }
  showLine(v: boolean) { if (this.line) this.line.visible = v; }

  /** Highlight the stretch of turf from which a take-off would be well timed. */
  showZone(ob: number, near: number, far: number) {
    const o = COURSE[ob];
    if (!o || !isJump(o.type) || !(far > near)) { this.zone.visible = false; return; }
    const p = defPose(o), mid = toWorld(p, -(near + far) / 2, 0);
    this.zone.visible = true; this.zone.position.set(mid.x, 0.018, mid.z); this.zone.rotation.y = -p.yaw; this.zone.scale.set(far - near, 1, 1.3);
  }

  cut() { this.fresh = true; }

  drawRun(run: Run, alpha: number, dt: number, idle: number, prev: DogPose | null) {
    const now = poseOf(run, idle), p = { ...now };
    if (prev) {
      p.x = lerp(prev.x, now.x, alpha); p.y = lerp(prev.y, now.y, alpha); p.z = lerp(prev.z, now.z, alpha);
      p.yaw = prev.yaw + wrap(now.yaw - prev.yaw) * alpha; p.pitch = lerp(prev.pitch, now.pitch, alpha);
    }
    const h = run.handler;
    this.dog!.update(p);
    this.handler.group.visible = this.handler.shadow.visible = true;
    this.handler.update(h.x, h.z, h.yaw, h.speed, h.phase, wrap(h.point - h.yaw), h.armUp);
    const r = run.dog.rail;
    this.equipment!.update(r && run.world.obs[r.ob].def.type === 'tunnel' ? r.ob : -1);
    this.follow(run, p, dt);
    this.dog!.group.visible = this.mode !== 'dog';
    this.render();
  }

  drawGhost(f: Frame | null, g: Frame | null, t: number) {
    if (!this.ghost) return;
    if (!f || !g) { this.ghost.visible = false; return; }
    const speed = Math.hypot(g[0] - f[0], g[2] - f[2]) * 30;
    this.ghost.group.visible = true;
    this.ghost.update({
      x: lerp(f[0], g[0], t), y: lerp(f[1], g[1], t), z: lerp(f[2], g[2], t), yaw: f[3] + wrap(g[3] - f[3]) * t, pitch: lerp(f[4], g[4], t),
      phase: f[5] + (((g[5] - f[5]) % 1) + 1) % 1 * t, bend: lerp(f[6], g[6], t), tuck: f[7], airborne: f[7] > 0.01, lean: 0, speed, weaving: false, idle: 0, headTurn: 0,
    });
  }

  private follow(run: Run, p: DogPose, dt: number) {
    const cam = this.camera, b = run.breed, W = b.withers;
    if (this.mode === 'dog') {
      const e = this.dog!.eye(this.v);
      cam.position.copy(e);
      const k = this.fresh ? 1 : 1 - Math.exp(-dt * 16);
      this.camYaw += wrap(p.yaw + p.bend * 0.5 - this.camYaw) * k;
      this.look.set(e.x + Math.cos(this.camYaw) * 4, e.y + Math.sin(p.pitch * 0.5) * 4 + 0.15, e.z + Math.sin(this.camYaw) * 4);
      this.setFov(80);
    } else if (this.mode === 'tv') {
      const score = (i: number) => Math.hypot(TV[i][0] - p.x, TV[i][2] - p.z);
      let best = this.tv;
      TV.forEach((_, i) => { if (score(i) < score(best) - (i === this.tv ? 0 : 3.5)) best = i; });
      const k = this.fresh || best !== this.tv ? 1 : 1 - Math.exp(-dt * 7);
      this.tv = best;
      cam.position.set(TV[best][0], TV[best][1], TV[best][2]);
      this.look.lerp(this.v.set(p.x + Math.cos(p.yaw) * 1.2, p.y + W * 0.7, p.z + Math.sin(p.yaw) * 1.2), k);
      this.setFov(clamp(430 / Math.max(6, score(best)), 24, 58));
    } else {
      const next = COURSE[run.judge.expected];
      let want = p.yaw;
      if (next) {
        // Lean the view toward the next obstacle so the turn can be read early.
        const d = Math.hypot(next.x - p.x, next.z - p.z);
        if (d > 1.5) want += clamp(wrap(Math.atan2(next.z - p.z, next.x - p.x) - p.yaw), -0.9, 0.9) * 0.34;
      }
      const k = this.fresh ? 1 : 1 - Math.exp(-dt * 5.2);
      this.camYaw += wrap(want - this.camYaw) * k;
      const back = 2.15 + W * 2.6, speedBack = p.speed * 0.05;
      const tunnel = run.dog.rail && run.world.obs[run.dog.rail.ob].def.type === 'tunnel' ? 0.7 : 0;
      let hgt = 1.0 + W * 1.25 + tunnel + p.y * 0.75;
      const cx = p.x - Math.cos(this.camYaw) * (back + speedBack), cz = p.z - Math.sin(this.camYaw) * (back + speedBack);
      // Ride over the A-frame instead of through it.
      const af = COURSE.find((o) => o.type === 'aframe')!, l = toLocal(defPose(af), cx, cz), a = aFrameAngle(b.heightClass), run2 = 2.743 * Math.cos(a);
      if (l.along > -1 && l.along < 2 * run2 + 1 && Math.abs(l.side) < 1.2) hgt = Math.max(hgt, railPoint(af, 2.743, b.heightClass).y + 0.75 - Math.abs(l.along - run2) * 0.35);
      const ky = this.fresh ? 1 : 1 - Math.exp(-dt * 6);
      this.camPos.set(clamp(cx, -RING.hx - 2.8, RING.hx + 2.8), lerp(this.camPos.y, hgt, ky), clamp(cz, -RING.hz - 2.8, RING.hz + 2.8));
      cam.position.copy(this.camPos);
      this.look.set(p.x + Math.cos(this.camYaw) * 1.9, lerp(this.look.y, p.y * 0.7 + W * 0.95, ky), p.z + Math.sin(this.camYaw) * 1.9);
      this.setFov(60 + p.speed * 0.9);
    }
    this.fresh = false;
    cam.lookAt(this.look);
  }
  private setFov(f: number) { if (Math.abs(this.camera.fov - f) > 0.2) { this.camera.fov = f; this.camera.updateProjectionMatrix(); } }

  /** Walk-through: eye level, no dog. */
  drawWalk(x: number, z: number, yaw: number, pitch: number) {
    if (this.dog) this.dog.visible = false;
    this.handler.group.visible = this.handler.shadow.visible = false;
    this.equipment!.update();
    this.camera.position.set(x, 1.62, z);
    this.camera.lookAt(x + Math.cos(yaw), 1.62 + pitch, z + Math.sin(yaw));
    this.setFov(64); this.render();
  }

  /** Title and kennel: the chosen dog standing in the ring, shifted left of the menu. */
  drawPortrait(b: Breed, idle: number) {
    this.handler.group.visible = this.handler.shadow.visible = false;
    if (this.ghost) this.ghost.visible = false;
    this.zone.visible = false; this.showLine(false);
    const W = b.withers, at = { x: -4.5, z: -1.2 }, yaw = 0.5;
    this.dog!.visible = true;
    this.dog!.update({ x: at.x, y: 0, z: at.z, yaw, pitch: 0, lean: 0, bend: Math.sin(idle * 0.5) * 0.06, phase: 0, speed: 0, tuck: 0, airborne: false, weaving: false, idle, headTurn: -0.35 + Math.sin(idle * 0.7) * 0.25 });
    this.equipment!.update();
    const d = 1.12 + W * 2.35, a = 1.12 + Math.sin(idle * 0.16) * 0.1;
    this.camera.position.set(at.x + Math.cos(a) * d, W * 0.95, at.z + Math.sin(a) * d);
    const side = this.camera.aspect > 1.2 ? 0.27 * d : 0;
    this.camera.lookAt(at.x + Math.cos(a - Math.PI / 2) * side, W * 1.02, at.z + Math.sin(a - Math.PI / 2) * side);
    this.setFov(42); this.render();
  }

  /** Screen position of a world point, for labels that follow things in the ring. */
  project(x: number, y: number, z: number) {
    this.v.set(x, y, z).project(this.camera);
    const c = this.renderer.domElement;
    return { x: ((this.v.x + 1) / 2) * c.clientWidth, y: ((1 - this.v.y) / 2) * c.clientHeight, ok: this.v.z < 1 && Math.abs(this.v.x) < 0.95 && Math.abs(this.v.y) < 0.95 };
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
