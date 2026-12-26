/**
 * Owns the three.js scene, the OrthographicCamera, and the WebGL renderer. The
 * camera views its focus from a classic ISOMETRIC offset (equal offsetX/offsetZ
 * for a 45° yaw, +offsetY for the downward pitch) — so it looks down the body
 * diagonal: the ground renders as a 45° DIAMOND and boxes show three faces (top
 * + two sides), i.e. true 3D height, not flat top-down. PORTED from the
 * rogue-descent setup — do not reinvent the angle.
 *
 * The focus smoothly FOLLOWS the player: each frame it eases toward the player's
 * interpolated position at TUNING.camLerp, but only once the player leaves a
 * dead-zone (so the marker has its own on-screen motion). This layer only READS
 * game state; world coordinates map to three.js as (game x -> three x, game y ->
 * three z).
 */

import {
  AmbientLight,
  Color,
  DirectionalLight,
  HemisphereLight,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { GameState } from '../game/GameState';
import { CAMERA, CATCH, KEY_LIGHT_POS, LIGHTING, PALETTE, TUNING } from '../utils/constants';
import { deadZoneFollow, followDeadZone, lerp, type Vec2 } from '../utils/math';
import type { Light } from './daylight';

export class SceneManager {
  readonly scene = new Scene();
  readonly camera: OrthographicCamera;
  private readonly renderer: WebGLRenderer;
  private readonly container: HTMLElement;
  private readonly target = new Vector3(0, 0, 0);
  /** Camera focus point on the ground plane (game x, game y). */
  private focusX = 0;
  private focusY = 0;
  private deadZone: number = TUNING.deadZone;
  /** Last applied canvas size — lets resize() skip redundant setSize() (the WebGL
   *  buffer realloc) when a trigger fires with unchanged dimensions (e.g. the many
   *  visualViewport events during an iOS URL-bar animation). */
  private lastW = 0;
  private lastH = 0;
  /** The share of full sharpness now drawn at (see setSharpness). */
  private sharpness = 1;
  private readonly background = new Color(PALETTE.background);
  /** Every colour that daylight changes, beside its own full-daylight value. */
  private readonly lit: { color: Color; full: Color }[] = [];
  /** Reused scratch for the dead-zone follow result (no per-frame allocation). */
  private readonly _focusOut: Vec2 = { x: 0, y: 0 };

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene.background = this.background;

    const { offsetX, offsetY, offsetZ, near, far } = CAMERA;
    this.camera = new OrthographicCamera(-1, 1, 1, -1, near, far);
    this.camera.position.set(offsetX, offsetY, offsetZ);

    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);

    // Low-poly lighting: a modest ambient base, a directional KEY from above/one
    // side (so flat-shaded facets read as 3D), and a hemisphere fill (warm sky
    // over meadow-green ground) for a soft Monument-Valley gradient.
    const ambient = new AmbientLight(0xffffff, LIGHTING.ambient);
    const sky = new HemisphereLight(LIGHTING.hemiSky, LIGHTING.hemiGround, LIGHTING.hemiIntensity);
    const key = new DirectionalLight(0xffffff, LIGHTING.keyIntensity);
    key.position.set(KEY_LIGHT_POS.x, KEY_LIGHT_POS.y, KEY_LIGHT_POS.z);
    this.scene.add(ambient, sky, key);
    for (const color of [ambient.color, sky.color, sky.groundColor, key.color, this.background]) this.lit.push({ color, full: color.clone() });

    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', this.resize);
    // iOS Safari fragility: `window 'resize'` does NOT reliably fire as the layout
    // viewport settles after boot (or on URL-bar show/hide), so a first measurement
    // that caught a transient/short viewport can STICK — leaving the canvas filling
    // only the top of the screen while the position:fixed HUD/controls span the full
    // page (the "world squashed into the top, dark band below the controls" symptom).
    // visualViewport DOES fire through those transitions; use it (plus a deferred
    // post-load pass) purely as a TRIGGER to re-measure — the size we apply is still
    // the LAYOUT viewport (below), so the world and the fixed controls stay in sync.
    window.visualViewport?.addEventListener('resize', this.resize);
    window.addEventListener('load', this.resize);
    // Deferred re-measures catch the post-boot viewport settle without any per-frame
    // work (one next-frame, one after the URL-bar animation typically completes).
    requestAnimationFrame(this.resize);
    setTimeout(this.resize, 300);
  }

  /** Jump the focus to a world position with no easing (use at init so the
   *  first frame isn't a slide-in from the origin). */
  snapFocus(worldX: number, worldY: number): void {
    this.focusX = worldX;
    this.focusY = worldY;
    this.place();
  }

  /** Ease the focus toward the player's interpolated position, but only once the
   *  player leaves the dead-zone — within it the focus holds still so the marker
   *  drifts on screen. `dt` is the real frame delta (camera smoothing is a
   *  render-side effect, not a sim step). */
  updateFollow(state: GameState, alpha: number, dt: number, snap = false): void {
    const p = state.player;
    const px = lerp(p.prevX, p.x, alpha);
    const py = lerp(p.prevY, p.y, alpha);
    // L2 ?freeze determinism: the focus eases EXPONENTIALLY toward the player (`k` never reaches 1),
    // so even a frozen scene drifts sub-pixel every frame forever — a screenshot never settles to
    // two identical frames (the capture hangs). When `snap`, centre the focus on the player
    // immediately so the frozen frame is byte-stable. Gameplay is never `snap` (no visual change).
    if (snap) {
      this.focusX = px;
      this.focusY = py;
      this.place();
      return;
    }
    const k = 1 - Math.exp(-TUNING.camLerp * dt);
    const f = deadZoneFollow(this.focusX, this.focusY, px, py, this.deadZone, k, this._focusOut);
    this.focusX = f.x;
    this.focusY = f.y;
    this.place();
  }

  /** Colour every light by the time of day (daylight.ts). No allocation. */
  setDaylight(light: Light): void {
    for (const { color, full } of this.lit) color.setRGB(full.r * light.r, full.g * light.g, full.b * light.b);
  }

  /** Draw at a share of full sharpness (rendering/sharpness.ts). The pixel ratio becomes min(devicePixelRatio, 2) * share,
   *  but never below 1 on a screen whose own ratio is 1 or more. Nothing happens when the share has not changed. */
  setSharpness(share: number): void {
    if (share === this.sharpness) return;
    this.sharpness = share;
    const full = Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(full >= 1 ? Math.max(1, full * share) : full * share);
    if (this.lastW > 0 && this.lastH > 0) this.renderer.setSize(this.lastW, this.lastH);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  /** §HUD catch-target — read-only access to the WebGL renderer so the thumbnail RTT reuses the ONE GL
   *  context (a render target, not a 2nd renderer). The thumbnail render restores the main target after. */
  get glRenderer(): WebGLRenderer {
    return this.renderer;
  }

  /** Reposition the camera so it views the current focus from the iso offset
   *  (equal x/z for the 45° yaw, +y above for the downward pitch). */
  private place(): void {
    const { offsetX, offsetY, offsetZ } = CAMERA;
    this.target.set(this.focusX, 0, this.focusY);
    this.camera.position.set(this.focusX + offsetX, offsetY, this.focusY + offsetZ);
    this.camera.lookAt(this.target);
  }

  private resize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    // No-op if nothing changed — the new visualViewport/deferred triggers can fire
    // repeatedly with identical dimensions; skip the redundant buffer realloc.
    if (w === this.lastW && h === this.lastH) return;
    this.lastW = w;
    this.lastH = h;
    const aspect = w / h;
    const v = CAMERA.viewSize;
    const halfWidth = v * aspect;
    this.deadZone = followDeadZone(halfWidth, TUNING.deadZone, CATCH.attemptRadius, TUNING.deadZoneEdgeMargin);
    // Shift the frustum window up by frameBiasY*v so the focus (player) renders
    // BELOW screen centre — a pure vertical pan of the orthographic image. The
    // view direction / up vector are untouched, so the iso ANGLE is preserved.
    const bias = CAMERA.frameBiasY * v;
    this.camera.left = -halfWidth;
    this.camera.right = halfWidth;
    this.camera.top = v + bias;
    this.camera.bottom = -v + bias;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };
}
