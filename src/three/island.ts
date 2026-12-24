import * as THREE from 'three';
import { LEGS } from '../data/legs';
import { ISLANDS, isWalkable, type DigSpot, type IslandData, type Npc } from '../data/islands';
import { fishById } from '../data/fish';
import { ESCORTS_FROM, ESCORT_GRADES, MAX_ESCORTS, escortName, raiseFee } from '../data/escorts';
import { ShipModel } from './ship';
import { BAIT_POT, GEAR, TREAT_BAG } from '../data/tackle';
import { SHIPS, STAT_NAME, needsText, shipByGrade, shortHanded, tradeInValue, type ShipData } from '../data/ships';
import { crewById, temperOf, type CrewData, type CrewStat } from '../data/crew';
import { CHATTER, RUMOURS } from '../data/rumours';
import { DRINK_COST, DRINK_LIFT, START_MORALE, adjustMorale, buyDrink, crewLanding, isSulking, moodWord, moraleOf, sulkText } from '../systems/crewlife';
import { earn, freshSave, loadSave, throwBackCheapest, writeSave, type SaveData } from '../systems/save';
import { audio } from './audio';
import { gameMenu } from './gamemenu';
import { BoatModel } from './boat';
import { Fishing, fishIcon } from './fishing';
import { HERO_LOOK, Person, crewLook, type Look, type Pose } from './people';
import { DOG_NAME, Dog } from './dog';
import { buildLighthouse, footing, lighthouseSize, type Lighthouse } from './lighthouse';
import { WIFE_LINES } from '../data/keeper';
import { grainTexture, inked, masonryTexture, roofTileTexture, toon, woodTexture } from './toon';
import { controlsPanel, hideIdleControls } from './hud';
import { baseFov, isTouch, keyButton } from './mobile';
import { quality } from './quality';
import { Menu, Prompt, SpeechBox, type MenuItem, type MenuSection, type MenuTab } from './ui';
import { bounty, excursionFor, type Excursion } from '../data/excursions';
import { RICKY_GRUMBLES, RICKY_RICH_THANKS, RICKY_THANKS, rickyBusiness } from '../data/ricky';
import { FORECAST_PRICE, WEATHER_WISE, forecast, rollOmens } from '../data/forecast';
import { berths, takeBoat } from '../systems/berths';
import { noteCatch, noteCloseCall } from '../systems/journal';
import {
  CHARMS, COMPLIMENTS, CONTEST_FEE, CONTEST_PRIZE, CONTEST_RIVALS, CRABS, CRAB_BET, DINNER_PRICE, HAZARD_BETS, HERMIT_LINES,
  RICKY_SECRET, RICKY_SECRET_TEXT, RICKY_TAB, WENCH_GOSSIP, WENCH_NAMES, WRESTLERS, WRESTLE_MORALE, WRESTLE_STAKE,
  contestCatch, contestLive, contestWon, crabWinner, diceText, playHazard, secondsToDusk,
} from '../data/pastimes';
import { armWrestle, crabRace } from './pastimes';
import { DAY_SECONDS, timeOfDay } from './daynight';
import { Mooring } from './mooring';
import { HORIZON, SeaState, Water } from './water';
import { IsleCamera } from './islecam';
import { ISLE_TILE, cloudLayer, clouds, grassField, grassWind, island, islandHeight, sky } from './world';
import { DayNight, daylight } from './daynight';
import { HandLamp } from './lamp';
import { post } from './post';

// Walking on an island: the hero explores with a camera behind them, talks to
// people, digs for treasure, works a clam shift on the beach, fishes from the dock
// and sells the catch. Landing already saved the game; everything here saves as it happens.

const T = ISLE_TILE;

/** What each kind of hand does, for the tavern's headings. */
const ROLE_NOTE: Record<CrewStat, string> = {
  rowing: 'Pull an oar with you: a faster boat and a longer burst.',
  sailing: 'Set and trim a square sail. Two trim it better.',
  lookout: 'Call out big waves, whirlpools and squid early.',
  helm: 'Hold a long boat steady against waves and currents.',
  carpenter: 'Patch sprung planks at sea, up to two each crossing.',
  gunner: 'Serve a warship\'s bombards.',
};

/** A hand's face, from their portrait colours. */
function portrait(c: CrewData): string {
  const { skin, hair, shirt } = c.look;
  return `<svg width="38" height="38" viewBox="0 0 38 38" style="display:block;border-radius:50%;background:#2c3b49"><path d="M4 38c1-9 7-12 15-12s14 3 15 12z" fill="${shirt}"/><rect x="15" y="21" width="8" height="8" rx="3" fill="${skin}"/><ellipse cx="19" cy="17" rx="7.5" ry="8.5" fill="${skin}"/><path d="M11 18c-1-8 3-12 8-12s9 4 8 12c-1-4-3-6-5-6.5-3 1-7 1-8.5 0.5-1.5 1-2 3-2.5 6z" fill="${hair}"/><circle cx="16.2" cy="18" r="1" fill="#1a1410"/><circle cx="21.8" cy="18" r="1" fill="#1a1410"/></svg>`;
}
/** The keeper's house on the ground, plinth and all (metres). */
const HOUSE = { w: 8.4, d: 5 };
const WALK_SPEED = 5.5;
const DIG_TIME = 2;
const SHIFT_SECONDS = 60;

const LOOKS: Record<Npc['kind'], Look> = {
  fisher: { shirt: '#3d5a6c', hair: 0x9a9a9a, hat: 'straw', beard: true, hairStyle: 'buzzed' },
  shipwright: { shirt: '#5a4a3a', hair: 0x2e1d12, hat: 'cap', hatColour: 0x3a3a3a, beard: true },
  barkeep: { shirt: '#7a3a2a', hair: 0x4a2a16, skin: 0xc08a64, body: 'female', hairStyle: 'long' },
  merchant: { shirt: '#c8b88a', hair: 0x1a1a1a, hat: 'straw', hatColour: 0x9a6a3a, skin: 0x8a5a3a },
  tackle: { shirt: '#4a5a3a', hair: 0x6a4a2a, hat: 'cap', hatColour: 0x2e3a4a, skin: 0xe0b080, beard: true },
  // Ricky: patched and grubby, bare feet, a grey beard he hasn't combed in years.
  beggar: { shirt: '#6e6248', hair: 0x8a8478, beard: true, hairStyle: 'long', skin: 0xd8a878, barefoot: true },
  // The hermit: sackcloth, a white beard to the belt, forty years on his rock.
  hermit: { shirt: '#5a5040', trousers: '#3e3628', hair: 0xe8e4da, beard: true, hairStyle: 'long', skin: 0xc89870, barefoot: true },
  // The serving women at the tavern, in bright kirtles (looks vary per woman, see wenchLook()).
  wench: { shirt: '#e09a6a', hair: 0x5a3a22, body: 'female', hairStyle: 'long', skin: 0xe8b890 },
  // The lighthouse keeper's wife: grey hair in a bun and a sea-green kirtle.
  wife: { shirt: '#5f8f86', hair: 0xb8b2a8, body: 'female', hairStyle: 'buns', skin: 0xe4b894 },
  // The lighthouse keeper: an oilskin coat, a sou'wester's straw-yellow brim and a white sea beard.
  keeper: { shirt: '#24405c', trousers: '#2b2a2c', hair: 0xe4e0d6, beard: true, hat: 'straw', hatColour: 0xd8a52a, skin: 0xd8a27c },
};
/** How each islander stands about. */
const RESTS: Record<Npc['kind'], Pose> = { fisher: 'idle', shipwright: 'arms', barkeep: 'talk', merchant: 'idle', tackle: 'arms', beggar: 'talk', hermit: 'idle', wench: 'talk', keeper: 'arms', wife: 'talk' };

interface Interactable {
  x: number;
  z: number;
  key: 'E' | 'J';
  label: string;
  hold?: boolean;
  act: () => void;
}

interface Spot {
  x: number;
  z: number;
}

interface Clam {
  mesh: THREE.Group;
  x: number;
  z: number;
  age: number;
  gone: boolean;
}

export interface IslandHooks {
  /** Leave the island on the boat, rowing the given leg. */
  sail: (legId: number) => void;
  /** Row out into the waters round this island to fish, then row back and land. */
  fishOut: (islandId: number) => void;
  /** Back to the title screen. */
  title: () => void;
  /** The treasure quest to the Devil's Crevice (from Ben's Island). */
  quest: () => void;
  /** Row out on an excursion (data/excursions.ts) by its id. */
  trip: (id: string) => void;
  /** Open the captain's log. */
  log: () => void;
}

interface Press {
  id: number;
  x: number;
  y: number;
  /** Seconds held: a quick tap walks to the spot instead. */
  held: number;
  /** The way he was sent when the finger was behind him, kept until it moves. */
  back: number | null;
}

/** Hold this long (seconds) and he follows your finger. */
const PRESS_HOLD = 0.25;

export class IslandMode {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private sunDir = new THREE.Vector3(0.42, 0.33, -0.84).normalize();
  private water = new Water(this.sunDir, 900, 180);
  private sea = new SeaState();
  private sun: THREE.DirectionalLight;
  private renderer: THREE.WebGLRenderer;
  private dayNight: DayNight;
  private isle!: IslandData;
  private save: SaveData = freshSave();
  private world: THREE.Group | null = null;
  private props: THREE.Object3D[] = [];
  private hero = new Person(HERO_LOOK);
  /** The hero's lantern, out from dusk to dawn. */
  private lamp = new HandLamp(this.hero);
  /** Your dog, always at your heel. */
  private dog = new Dog();
  private heroPos = new THREE.Vector2();
  private heroFacing = Math.PI;
  private npcs: { npc: Npc; person: Person }[] = [];
  /** Your boat on the beach and your hired hands waiting beside it. */
  private boatProps: THREE.Object3D[] = [];
  private crewAshore: Person[] = [];
  /** Every boat at this island, riding the sea. */
  private moorings: Mooring[] = [];
  /** Islanders strolling about between the huts and the beach. */
  private folk: { person: Person; x: number; z: number; tx: number; tz: number; wait: number; line: string }[] = [];
  private keys = new Set<string>();
  private moveTarget: THREE.Vector2 | null = null;
  private say = new SpeechBox();
  /** This visit: the crew's round is bought, and which rumour to tell next. */
  /** Rounds bought for the crew this visit (as many as you like, stefanos). */
  private rounds = 0;
  /** A mini-game (arm wrestling, crab race) has the screen. */
  private playing = false;
  /** The lighthouse: its middle, how near you can get to it, which way its door faces and the ground before it. */
  private tower: { x: number; z: number; r: number; tile: [number, number]; way: number; door: Spot; keeper: Spot } | null = null;
  private beacon: Lighthouse | null = null;
  /** The middle of the keeper's house. */
  private house: Spot | null = null;
  /** Which of her lines the keeper's wife says next. */
  private wifeLine = 0;
  private wrestledToday = false;
  private compliment = -1;
  private rumour = 0;
  private prompt = new Prompt();
  private menu: Menu | null = null;
  private fishing: Fishing | null = null;
  private digT = 0;
  private digKey = '';
  private holdingPointer = false;
  private grass: THREE.InstancedMesh | null = null;
  private grassFull = 0;
  private holes = new Set<string>();
  private clues = new Map<string, THREE.Object3D>();
  private glints: { spot: DigSpot; mesh: THREE.Mesh; next: number }[] = [];
  private elapsed = 0;
  /** When you came ashore, on the `elapsed` clock. */
  private landedAt = 0;
  /** Low behind the hero, following his turns. */
  private chase: IsleCamera;
  /** The way "up" pointed when the current walking keys went down, and which keys they were. */
  private keyYaw = 0;
  private keyDir = '';
  /** A finger (or the mouse) held on the ground: he keeps walking that way. */
  private press: Press | null = null;
  private hud: HTMLDivElement;
  private active = false;
  /** Messages still to come after landing, dropped if you leave first. */
  private landingTimers: number[] = [];
  private raycaster = new THREE.Raycaster();
  private pops: { el: HTMLDivElement; pos: THREE.Vector3; life: number }[] = [];
  private chest: { mesh: THREE.Group; life: number } | null = null;

  // Clam shift state.
  private shift: { left: number; clams: Clam[]; caught: number; nextClam: number; tide: number; tideT: number; tideReach: number; ui: HTMLDivElement } | null = null;
  private tideSheet: THREE.Mesh;

  constructor(
    renderer: THREE.WebGLRenderer,
    private hooks: IslandHooks,
  ) {
    this.camera = new THREE.PerspectiveCamera(baseFov(), window.innerWidth / window.innerHeight, 0.1, 2000);
    this.chase = new IsleCamera(this.camera);
    this.scene.fog = new THREE.Fog(HORIZON, 160, 700);
    this.water.setFog(160, 700);
    const s = sky(this.scene, renderer, this.sunDir);
    s.scale.setScalar(1500);
    s.add(cloudLayer(this.water.uniforms));
    const cloudSprites = clouds();
    this.scene.add(s, cloudSprites);
    const hemi = new THREE.HemisphereLight(0xbcd6ee, 0x3a3326, 0.6);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff0dc, 3.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality.detail.shadow);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -40;
    sc.right = sc.top = 40;
    sc.far = 300;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.radius = 3;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target, this.water.mesh, this.hero.root, this.lamp.root, this.dog.root, this.dog.ball);
    this.renderer = renderer;
    this.dayNight = new DayNight(this.scene, renderer, this.sun, hemi, s, this.water, this.sunDir, 1200, cloudSprites);
    this.hero.root.traverse((o) => (o.castShadow = true));

    // The tide for the clam job: a thin wash of water that hugs the sand, with foam on its edge.
    const wash = document.createElement('canvas');
    wash.width = 8;
    wash.height = 128;
    const wctx = wash.getContext('2d')!;
    const grad = wctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.06, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.16, 'rgba(235,245,245,0.75)');
    grad.addColorStop(0.35, 'rgba(90,150,160,0.55)');
    grad.addColorStop(1, 'rgba(40,100,120,0.35)');
    wctx.fillStyle = grad;
    wctx.fillRect(0, 0, 8, 128);
    const washTex = new THREE.CanvasTexture(wash);
    washTex.colorSpace = THREE.SRGBColorSpace;
    this.tideSheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 48, 12), new THREE.MeshBasicMaterial({ map: washTex, transparent: true, depthWrite: false }));
    this.tideSheet.frustumCulled = false;
    this.tideSheet.visible = false;
    this.scene.add(this.tideSheet);

    this.hud = document.createElement('div');
    this.hud.className = 'isle-hud';
    const style = document.createElement('style');
    style.textContent = `
      .isle-hud { position: fixed; inset: 0; pointer-events: none; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; color: #f3f1ea; display: none; }
      .isle-hud .panel { position: absolute; background: rgba(12,20,30,0.42); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); border: 1px solid rgba(255,255,255,0.16); border-radius: 10px; padding: 8px 14px; font-size: 11px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; }
      .isle-hud .stats { left: 14px; top: 14px; display: flex; gap: 18px; align-items: center; }
      .isle-hud .stats b { font-size: 14px; letter-spacing: 0; margin-left: 6px; }
      .isle-hud .coin { display: inline-block; width: 11px; height: 11px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #fff1b0, #d4a52c 60%, #8f6b16); vertical-align: -1px; margin-right: 6px; }
      .isle-hud .name { right: 14px; top: 14px; font: italic 400 18px Georgia, serif; letter-spacing: 0.04em; text-transform: none; }
      .isle-hud .controls { top: 62px; }
      .isle-hud .arrive { position: absolute; left: 50%; top: 24%; transform: translate(-50%, -50%); font: italic 400 clamp(26px, 4.5vw, 46px) Georgia, serif; text-shadow: 0 2px 14px rgba(0,0,0,0.55); opacity: 0; transition: opacity 0.8s; white-space: nowrap; }
      .isle-hud .arrive.show { opacity: 1; }
      .shift { position: fixed; left: 50%; top: 14px; transform: translateX(-50%); display: flex; gap: 22px; background: rgba(12,20,30,0.55); backdrop-filter: blur(6px); border: 1px solid rgba(255,255,255,0.2); border-radius: 10px; padding: 10px 18px; font: 600 12px "Segoe UI", Arial, sans-serif; letter-spacing: 1.2px; text-transform: uppercase; color: #f3f1ea; pointer-events: none; }
      .shift b { font-size: 18px; letter-spacing: 0; display: block; text-align: center; }
      .pop { position: fixed; transform: translate(-50%, -100%); font: 700 16px "Segoe UI", Arial, sans-serif; color: #f0cf7a; text-shadow: 0 1px 6px rgba(0,0,0,0.7); pointer-events: none; }
    `;
    document.head.append(style);
    this.hud.innerHTML = `
      <div class="panel stats"><span><span class="coin"></span>Coin<b class="c">0</b></span><span>Hold<b class="h">0/3</b></span></div>
      <div class="panel name"></div>
      ${controlsPanel([
        ['WASD', '', 'Walk (or tap the ground, or hold to lead him)'],
        ['E', '', 'Talk to people'],
        ['E', '', 'Hold to dig'],
        ['J', '', 'Fish at the water'],
        ['X', '', 'Throw back cheapest catch, or stop fishing'],
        ['L', '', "Captain's log"],
        ['C', '', 'Crew roster'],
        ['B', '', 'Your boats: choose which to sail'],
        ['P', '', 'Throw the ball for Penny (tap her to pet her)'],
        ['T', '', 'Give Penny a treat: she sniffs out buried things'],
        ['M', '', 'Sound on / off'],
        ['V', '', 'Frame rate'],
        ['Esc', '', 'Menu: save, exit'],
      ])}
      <div class="arrive"></div>`;
    this.hud.append(keyButton('KeyX', 'THROW<br/>BACK', 'throwb'), keyButton('Escape', 'MENU', 'menub'), keyButton('KeyL', 'LOG', 'logb'), keyButton('KeyC', 'CREW', 'crewb'), keyButton('KeyP', 'BALL', 'ballb'), keyButton('KeyT', 'TREAT', 'treatb'));
    document.body.append(this.hud);

    this.bindInput(renderer.domElement);
  }

  // ---------------------------------------------------------------- enter / leave

  /**
   * `arrived`: you rowed in from sea. `outing`: only back from fishing off this island,
   * not a crossing, so no wages fall due and the crew's mood isn't settled up.
   */
  enter(islandId: number, arrived: boolean, spawn?: 'boat', outing = false): void {
    const isle = ISLANDS.find((i) => i.id === islandId);
    if (!isle) throw new Error(`No island ${islandId}`);
    this.isle = isle;
    this.save = loadSave() ?? freshSave();
    this.active = true;
    this.landedAt = this.elapsed;
    this.rounds = 0;
    this.buildIsland();
    const sp = spawn === 'boat' || arrived ? { col: isle.boat.col, row: isle.boat.row - 1.6 } : isle.spawn;
    this.heroPos.set((sp.col + 0.5) * T, (sp.row + 0.5) * T);
    this.heroFacing = Math.PI;
    this.moveTarget = null;
    this.press = null;
    this.dog.arrive();
    this.updateCamera(1, true);
    this.hud.style.display = 'block';
    this.q('.name').textContent = isle.name;
    this.refreshHud();
    if (arrived && !outing) {
      const wages = this.payWages();
      if (wages) {
        this.placeBoat();
        this.refreshHud();
        this.landingTimers.push(window.setTimeout(() => this.say.say(wages, 4200), 1200));
      }
      this.announce(`You reached ${isle.name}`);
      const mapped = this.spots().find((sp) => sp.needsMap && !this.save.dug.includes(sp.id));
      this.landingTimers.push(
        window.setTimeout(
          () =>
            this.say.say(
              mapped
                ? 'Your torn map marks an <b>X</b> on this island. Find it in the sand and hold <b>E</b> to dig.'
                : 'Look for a cracked <b>X</b> in the sand and hold <b>E</b> to dig. People here have work and wares too.',
              5200,
            ),
          3600,
        ),
      );
    }
  }

  /** Large words across the island for a few seconds, as on landing. */
  announce(text: string): void {
    const a = this.q('.arrive');
    a.textContent = text;
    a.classList.add('show');
    window.setTimeout(() => a.classList.remove('show'), 3200);
  }

  get islandId(): number {
    return this.isle.id;
  }

  /** In the middle of a job, a game or a cast. */
  get busy(): boolean {
    return this.playing || !!this.shift || !!this.fishing;
  }

  /** Draw the island at the current hour of the day. */
  render(): void {
    this.dayNight.apply(this.camera, this.lamp.lightAt, false, this.lamp.power);
    post(this.renderer).setMood(0, 1 - daylight().day);
    post(this.renderer).render(this.scene, this.camera);
    this.dayNight.restore();
  }

  leave(): void {
    this.active = false;
    for (const t of this.landingTimers) clearTimeout(t);
    this.landingTimers = [];
    this.hud.style.display = 'none';
    this.prompt.hide();
    this.say.hide();
    this.menu?.close();
    this.fishing?.finish({ fish: null, cancelled: true });
    this.endShift(false);
  }

  private buildIsland(): void {
    for (const o of this.props) this.scene.remove(o);
    this.props = [];
    this.npcs = [];
    this.clues.clear();
    this.glints = [];
    this.holes.clear();
    const isle = this.isle;
    this.world = island(isle);
    // Wind-blown grass over the green: fewer tufts on phones.
    this.grass = grassField(isle, isTouch ? 14000 : 40000);
    this.grassFull = this.grass.count;
    this.world.add(this.grass);
    this.applyDetail();
    this.addProp(this.world);
    const solid: THREE.Object3D[] = [];
    const build = (o: THREE.Object3D) => {
      this.addProp(o);
      solid.push(o);
    };

    this.placeBoat();

    for (const spot of this.spots()) {
      if (this.save.dug.includes(spot.id)) {
        this.addHole(spot.col, spot.row);
        continue;
      }
      const { x, z } = this.tileCentre(spot.col, spot.row);
      if (spot.clue === 'x') {
        const g = new THREE.Group();
        const mat = toon(0x6b5236, { roughness: 1 });
        for (const a of [Math.PI / 4, -Math.PI / 4]) {
          // Two scuffed strokes with a crack in the middle of one.
          for (const half of [-1, 1]) {
            const stroke = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.22), mat);
            stroke.rotation.set(-Math.PI / 2, 0, a);
            stroke.position.set(Math.cos(a) * 0.5 * half, 0.03, -Math.sin(a) * 0.5 * half);
            if (a > 0 && half > 0) stroke.scale.x = 0.7;
            g.add(stroke);
          }
        }
        g.position.set(x, this.groundY(x, z), z);
        this.clues.set(spot.id, g);
        this.addProp(g);
      } else {
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }));
        star.position.set(x + 0.4, this.groundY(x, z) + 0.15, z + 0.3);
        this.glints.push({ spot, mesh: star, next: 1 + Math.random() * 3 });
        this.addProp(star);
      }
    }

    this.placeLighthouse(isle);
    const extras = [...this.tackleShop(isle), ...this.ricky(isle)];
    extras.push(...this.hermit(isle, [...isle.npcs, ...extras]));
    extras.push(...this.wenches(isle, [...isle.npcs, ...extras]));
    this.house = null;
    extras.push(...this.keeper(isle));
    extras.push(...this.wife(isle, [...isle.npcs, ...extras]));
    for (const npc of [...isle.npcs, ...extras]) {
      const p = new Person(npc.kind === 'wench' ? this.wenchLook(npc) : LOOKS[npc.kind]);
      p.setRest(RESTS[npc.kind]);
      const { x, z } = this.tileCentre(npc.col, npc.row);
      p.root.position.set(x, this.groundY(x, z), z);
      // The keeper looks out from his door, the way you come.
      if (npc.kind === 'keeper' && this.tower) p.root.rotation.y = this.tower.way;
      p.root.traverse((o) => (o.castShadow = true));
      this.npcs.push({ npc, person: p });
      this.addProp(p.root);
      if (npc.kind === 'hermit') build(this.hut(npc));
      if (npc.kind === 'wife') build(this.mansion(npc));
    }
    // Townsfolk who wander the paths and pass the time of day.
    this.folk = [];
    const shirts = ['#8a5a3a', '#4a6a8a', '#7a7a4a', '#9a4a4a', '#5a7a5a', '#6a5a8a', '#a08a5a'];
    const skins = ['#f0c08a', '#c08a55', '#8a5a33', '#e8cf8e', '#a8703f'];
    const hairs = ['#2b1d14', '#5a3a22', '#14141c', '#8a5a33', '#c9c9c9', '#d06a2a'];
    const ids = ['mara', 'ines', 'wren', '', '', ''];
    for (let i = 0; i < 5; i++) {
      const at = this.randomStand();
      if (!at) break;
      const look = crewLook({ id: ids[i % ids.length] || undefined, look: { shirt: shirts[(i * 3 + isle.id) % shirts.length], hair: hairs[(i * 5 + isle.id) % hairs.length], skin: skins[(i * 2 + isle.id) % skins.length] } });
      const p = new Person({ ...look, barefoot: i % 2 === 0 });
      p.root.position.set(at.x, this.groundY(at.x, at.z), at.z);
      p.root.traverse((o) => (o.castShadow = true));
      this.addProp(p.root);
      this.folk.push({ person: p, x: at.x, z: at.z, tx: at.x, tz: at.z, wait: Math.random() * 3, line: CHATTER[(i * 3 + isle.id * 2) % CHATTER.length] });
    }
    // A little market stall by the fishmonger.
    const m = isle.npcs.find((n) => n.kind === 'merchant');
    if (m) build(this.stall(m));
    const t = this.npcs.find((n) => n.npc.kind === 'tackle');
    if (t) build(this.stall(t.npc));
    this.chase.setIsland(isle, solid, this.tower ? [{ x: this.tower.x, z: this.tower.z, r: this.tower.r, height: lighthouseSize(isle.id).height }] : []);
  }

  /**
   * Every island has a tackle and bait shop (stefanos). Its keeper sets up on open
   * ground a few steps from the fishmonger, clear of the other islanders and the boat.
   */
  private tackleShop(isle: IslandData): Npc[] {
    if (isle.npcs.some((n) => n.kind === 'tackle')) return [];
    const m = isle.npcs.find((n) => n.kind === 'merchant') ?? isle.npcs[0];
    if (!m) return [];
    const busy = (c: number, r: number) =>
      isle.npcs.some((n) => Math.abs(n.col - c) < 3 && Math.abs(n.row - r) < 2) ||
      isle.digSpots.some((d) => d.col === c && d.row === r) ||
      (Math.abs(isle.boat.col - c) < 3 && Math.abs(isle.boat.row - r) < 3);
    const ok = (c: number, r: number) => {
      // The keeper and the stall beside it both stand on land.
      for (const [dc, dr] of [[0, 0], [1, 0], [0, -1], [1, -1], [-1, 0]]) if (!isWalkable(isle.map[r + dr]?.[c + dc])) return false;
      return !busy(c, r);
    };
    const spots: [number, number][] = [];
    for (let dr = -3; dr <= 2; dr++) for (let dc = -8; dc <= 8; dc++) spots.push([m.col + dc, m.row + dr]);
    spots.sort((a, b) => Math.hypot(a[0] - m.col, (a[1] - m.row) * 2) - Math.hypot(b[0] - m.col, (b[1] - m.row) * 2));
    const at = spots.find(([c, r]) => ok(c, r));
    if (!at) return [];
    return [{ id: `tackle${isle.id}`, col: at[0], row: at[1], kind: 'tackle', lines: ['Tackle seller: Hooks, line and bait.'] }];
  }

  /** Ricky the beggar loiters near the tavern door on every island (stefanos). */
  private ricky(isle: IslandData): Npc[] {
    const b = isle.npcs.find((n) => n.kind === 'barkeep') ?? isle.npcs[0];
    if (!b) return [];
    const taken = [...isle.npcs, ...this.tackleShop(isle)];
    const ok = (c: number, r: number) =>
      isWalkable(isle.map[r]?.[c]) &&
      !taken.some((n) => Math.abs(n.col - c) < 2 && Math.abs(n.row - r) < 2) &&
      !isle.digSpots.some((d) => d.col === c && d.row === r) &&
      !(Math.abs(isle.boat.col - c) < 3 && Math.abs(isle.boat.row - r) < 3);
    const spots: [number, number][] = [];
    for (let dr = -3; dr <= 3; dr++) for (let dc = -5; dc <= 5; dc++) spots.push([b.col + dc, b.row + dr]);
    spots.sort((a, c) => Math.hypot(a[0] - b.col, a[1] - b.row) - Math.hypot(c[0] - b.col, c[1] - b.row));
    const at = spots.find(([c, r]) => (c !== b.col || r !== b.row) && ok(c, r));
    if (!at) return [];
    return [{ id: `ricky${isle.id}`, col: at[0], row: at[1], kind: 'beggar', lines: ['Ricky: Spare a coin?'] }];
  }

  /** Free land for an extra islander: walkable, clear of people, dig spots and the boat. */
  private freeTile(isle: IslandData, taken: Npc[], c: number, r: number, gap = 2): boolean {
    return (
      isWalkable(isle.map[r]?.[c]) &&
      !taken.some((n) => Math.abs(n.col - c) < gap && Math.abs(n.row - r) < gap) &&
      !isle.digSpots.some((d) => Math.abs(d.col - c) < 2 && Math.abs(d.row - r) < 2) &&
      !(Math.abs(isle.boat.col - c) < 3 && Math.abs(isle.boat.row - r) < 3)
    );
  }

  /** The hermit lives out at the far end of every island, as far from the tavern as he can get (stefanos). */
  private hermit(isle: IslandData, taken: Npc[]): Npc[] {
    const b = isle.npcs.find((n) => n.kind === 'barkeep') ?? isle.npcs[0];
    if (!b) return [];
    let best: [number, number] | null = null;
    let bestD = -1;
    for (let r = 1; r < isle.map.length - 1; r++) {
      for (let c = 1; c < isle.map[r].length - 1; c++) {
        if (!this.freeTile(isle, taken, c, r, 4)) continue;
        // Room for his hut beside him.
        if (![[1, 0], [0, -1], [1, -1], [-1, 0], [0, 1]].every(([dc, dr]) => isWalkable(isle.map[r + dr]?.[c + dc]))) continue;
        if (this.tower && Math.abs(this.tower.tile[0] - c) < 4 && Math.abs(this.tower.tile[1] - r) < 4) continue;
        const d = Math.hypot(c - b.col, r - b.row);
        if (d > bestD) {
          bestD = d;
          best = [c, r];
        }
      }
    }
    if (!best) return [];
    return [{ id: `hermit${isle.id}`, col: best[0], row: best[1], kind: 'hermit', lines: ['Hermit: Hm?'] }];
  }

  /** Two serving women work the tavern on every island (stefanos). */
  private wenches(isle: IslandData, taken: Npc[]): Npc[] {
    const b = isle.npcs.find((n) => n.kind === 'barkeep') ?? isle.npcs[0];
    if (!b) return [];
    const spots: [number, number][] = [];
    for (let dr = -4; dr <= 4; dr++) for (let dc = -6; dc <= 6; dc++) spots.push([b.col + dc, b.row + dr]);
    spots.sort((a, c) => Math.hypot(a[0] - b.col, a[1] - b.row) - Math.hypot(c[0] - b.col, c[1] - b.row));
    const out: Npc[] = [];
    for (let i = 0; i < 2; i++) {
      const at = spots.find(([c, r]) => this.freeTile(isle, [...taken, ...out], c, r));
      if (!at) break;
      const name = WENCH_NAMES[(isle.id * 2 + i) % WENCH_NAMES.length];
      out.push({ id: `wench${isle.id}-${i}`, col: at[0], row: at[1], kind: 'wench', lines: [`${name}: What'll it be?`], name });
    }
    return out;
  }

  private wenchLook(npc: Npc): Look {
    const i = WENCH_NAMES.indexOf(npc.name ?? '');
    const shirts = ['#e09a6a', '#9ac0e0', '#e8d0a0', '#e09090', '#b8d090'];
    const hairs = [0x5a3a22, 0xc06a2a, 0x2a1a12, 0xd8b870, 0x7a4a2a];
    const skins = [0xe8b890, 0xd09a70, 0xf0c8a0, 0xa8703f];
    return { ...LOOKS.wench, shirt: shirts[i % shirts.length], hair: hairs[(i * 3) % hairs.length], skin: skins[(i * 7) % skins.length] };
  }

  /**
   * Every island with a crossing ahead has a stone light-tower on the shore. Climb it and
   * you see much farther out on the chart for the next leg (stefanos).
   */
  private placeLighthouse(isle: IslandData): void {
    this.tower = null;
    this.beacon = null;
    if (isle.nextLeg === null) return;
    const r0 = footing(lighthouseSize(isle.id));
    const shore: { tile: [number, number]; d: number }[] = [];
    for (let r = 1; r < isle.map.length - 1; r++) {
      for (let c = 1; c < isle.map[r].length - 1; c++) {
        const ch = isle.map[r][c];
        if (ch !== '.' && ch !== ',') continue;
        if (!this.freeTile(isle, isle.npcs, c, r, 4)) continue;
        // On the shore: sea within two tiles.
        let sea = false;
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) if (isle.map[r + dr]?.[c + dc] === '~') sea = true;
        if (sea) shore.push({ tile: [c, r], d: Math.hypot(c - isle.boat.col, r - isle.boat.row) });
      }
    }
    // Away from the boat, so the tower stands out on its own headland.
    shore.sort((a, b) => b.d - a.d);
    for (const { tile } of shore) {
      const { x, z } = this.tileCentre(tile[0], tile[1]);
      const way = this.doorWay(x, z, r0);
      if (way === null) continue;
      const at = (out: number, side: number): Spot => ({ x: x + Math.sin(way) * out + Math.cos(way) * side, z: z + Math.cos(way) * out - Math.sin(way) * side });
      this.tower = { x, z, r: r0, tile, way, door: at(r0 + 0.9, 0), keeper: at(r0 + 1.1, 2.6) };
      this.beacon = buildLighthouse(isle);
      const g = this.beacon.root;
      g.rotation.y = way;
      g.position.set(x, this.groundY(this.tower.door.x, this.tower.door.z), z);
      this.addProp(g);
      return;
    }
  }

  /** Which way a tower's door should face: open ground before it, as near to inland as can be. */
  private doorWay(x: number, z: number, r: number): number | null {
    const inland = Math.atan2((this.isle.map[0].length / 2) * T - x, (this.isle.map.length / 2) * T - z);
    for (let i = 0; i < 16; i++) {
      const a = inland + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8);
      let open = true;
      for (const out of [0.9, 2.5, 4.5]) for (const side of [-2.6, 0, 2.6]) {
        if (!this.canStand(x + Math.sin(a) * (r + out) + Math.cos(a) * side, z + Math.cos(a) * (r + out) - Math.sin(a) * side)) open = false;
      }
      if (open) return a;
    }
    return null;
  }

  private openRicky(): void {
    let grumble = Math.floor(Math.random() * RICKY_GRUMBLES.length);
    this.openMenu('Ricky the beggar', `“${RICKY_GRUMBLES[grumble]}”`, () => [
      {
        title: 'Give Ricky a coin',
        detail: 'He will only spend it at the tavern.',
        price: '1 coin',
        disabled: this.save.coin < 1,
        pick: () => {
          this.save.coin -= 1;
          this.save.rickyGiven = (this.save.rickyGiven ?? 0) + 1;
          writeSave(this.save);
          this.refreshHud();
          audio.sfx('coin');
          return `Ricky: “${RICKY_THANKS[Math.floor(Math.random() * RICKY_THANKS.length)]}”`;
        },
      },
      {
        title: 'Give Ricky five coin',
        detail: 'He will definitely spend it at the tavern.',
        price: '5 coin',
        disabled: this.save.coin < 5,
        pick: () => {
          this.save.coin -= 5;
          this.save.rickyGiven = (this.save.rickyGiven ?? 0) + 5;
          writeSave(this.save);
          this.refreshHud();
          audio.sfx('coin');
          return `Ricky: “${RICKY_RICH_THANKS[Math.floor(Math.random() * RICKY_RICH_THANKS.length)]}”${(this.save.rickyGiven ?? 0) >= 20 ? ` (You've given him ${this.save.rickyGiven} coin in all. He has never once said thank you properly.)` : ''}`;
        },
      },
      { title: 'Ask how business is', pick: () => `Ricky: “${rickyBusiness()}”` },
      ...(this.rickyTabItem() ? [this.rickyTabItem()!] : []),
      {
        title: 'Let him complain',
        pick: () => {
          grumble = (grumble + 1 + Math.floor(Math.random() * (RICKY_GRUMBLES.length - 1))) % RICKY_GRUMBLES.length;
          return `Ricky: “${RICKY_GRUMBLES[grumble]}”`;
        },
      },
      { title: 'Walk away', pick: () => 'close' },
    ]);
  }

  /**
   * The lighthouse keeper (stefanos; he used to be a governor): he stands
   * by the door of his tower and has one mission for you (data/excursions.ts).
   */
  private keeper(isle: IslandData): Npc[] {
    if (!this.tower) return [];
    const { x, z } = this.tower.keeper;
    return [{ id: `keeper${isle.id}`, col: x / T - 0.5, row: z / T - 0.5, kind: 'keeper', lines: ['Lighthouse keeper: Climb up and look, if you like. You can see your whole crossing from the top.'] }];
  }

  /**
   * The keeper's wife (stefanos) stands at the door of their house, the old governor's
   * mansion, as near to the lighthouse as there is room for it.
   */
  private wife(isle: IslandData, taken: Npc[]): Npc[] {
    if (!this.tower) return [];
    const [tc, tr] = this.tower.tile;
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let r = 2; r < isle.map.length - 2; r++) {
      for (let c = 2; c < isle.map[r].length - 2; c++) {
        if (!this.freeTile(isle, taken, c, r, 3)) continue;
        // Room for the house behind her (north), clear of the tavern walls.
        if (![[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0]].every(([dc, dr]) => isWalkable(isle.map[r + dr]?.[c + dc]) && isle.map[r + dr]?.[c + dc] !== '=')) continue;
        if (Math.abs(tc - c) < 4 && Math.abs(tr - r) < 4) continue;
        // As near as may be, but level: on a slope one end hangs in the air.
        const { x, z } = this.tileCentre(c, r - 1);
        const corners = [-1, 1].flatMap((i) => [-1, 1].map((j) => this.groundY(x + (i * HOUSE.w) / 2, z - 1 + (j * HOUSE.d) / 2)));
        const slope = Math.max(...corners) - Math.min(...corners);
        const d = Math.hypot(c - tc, r - tr) + Math.max(0, slope - 0.5) * 12;
        if (d < bestD) {
          bestD = d;
          best = [c, r];
        }
      }
    }
    if (!best) return [];
    return [{ id: `wife${isle.id}`, col: best[0], row: best[1], kind: 'wife', lines: WIFE_LINES }];
  }

  /** The keeper's house: whitewashed stone, two storeys, a red-tiled roof and a banner. */
  private mansion(n: Npc): THREE.Group {
    const g = new THREE.Group();
    const { x, z } = this.tileCentre(n.col, n.row - 1);
    const north = this.isle.climate === 'north';
    const ashlar = masonryTexture(north ? '#9a958a' : '#ddd3bd', north ? 'mansion-grey' : 'mansion-white').clone();
    ashlar.repeat.set(2, 1.3);
    ashlar.needsUpdate = true;
    const stone = new THREE.MeshStandardMaterial({ map: ashlar, bumpMap: ashlar, bumpScale: 2.5, roughness: 0.92 });
    const dressed = new THREE.MeshStandardMaterial({ color: north ? 0x77726a : 0xb8ad96, map: masonryTexture(north ? '#9a958a' : '#ddd3bd', 'quoin'), roughness: 0.9 });
    const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTexture('#4a2e1a', 5, 'mansion-door'), roughness: 0.8 });
    const body = inked(new THREE.BoxGeometry(8, 5.2, 4.6), stone);
    body.position.y = 2.6;
    g.add(body);
    // A darker plinth and corner quoins, so the house sits on the ground and has edges.
    const plinth = inked(new THREE.BoxGeometry(8.3, 0.6, 4.9), dressed);
    plinth.position.y = 0.3;
    g.add(plinth);
    for (const qx of [-4.02, 4.02]) {
      for (const qz of [-2.32, 2.32]) {
        const q = inked(new THREE.BoxGeometry(0.4, 5.2, 0.4), dressed);
        q.position.set(qx, 2.6, qz);
        g.add(q);
      }
    }
    // A string course between the floors and a cornice under the eaves.
    for (const [cy, ch] of [[2.75, 0.18], [5.15, 0.3]] as const) {
      const band = inked(new THREE.BoxGeometry(8.4, ch, 5.0), dressed);
      band.position.y = cy;
      g.add(band);
    }
    // A hipped roof (a squashed four-sided pyramid), red tile or dark slate.
    const tiles = roofTileTexture(north ? '#4a4e56' : '#a8482c', north ? 'slate' : 'tiles').clone();
    tiles.repeat.set(3, 2);
    tiles.needsUpdate = true;
    const roof = inked(new THREE.ConeGeometry(5.6, 2.4, 4), new THREE.MeshStandardMaterial({ map: tiles, bumpMap: tiles, bumpScale: 2, roughness: 0.8 }));
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.05, 1, 0.62);
    roof.position.y = 5.2 + 1.2;
    g.add(roof);
    // Door, steps and windows on the front (south, toward his wife).
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.1), wood);
    door.position.set(0, 1.05, 2.31);
    g.add(door);
    const step = inked(new THREE.BoxGeometry(2.2, 0.3, 0.8), stone);
    step.position.set(0, 0.15, 2.6);
    g.add(step);
    // Leaded glass that reflects the sky, in a stone surround with a mullion and shutters.
    const glass = new THREE.MeshStandardMaterial({ color: 0x1c242c, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.6 });
    const shutter = new THREE.MeshStandardMaterial({ color: [0x3f5a46, 0x4a5a78, 0x7a4430, 0x4a5a3a][this.isle.id % 4], map: woodTexture('#9a9a9a', 4, 'shutter'), roughness: 0.75 });
    for (const [wx, wy] of [[-2.6, 1.6], [2.6, 1.6], [-2.6, 3.8], [0, 3.8], [2.6, 3.8]]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1), glass);
      // Just proud of the stone surround, or the surround hides it.
      w.position.set(wx, wy, 2.35);
      g.add(w);
      const frame = inked(new THREE.BoxGeometry(1.15, 1.35, 0.1), dressed);
      frame.position.set(wx, wy, 2.29);
      g.add(frame);
      const mull = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.1, 0.06), dressed);
      mull.position.set(wx, wy, 2.33);
      g.add(mull);
      const tran = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), dressed);
      tran.position.set(wx, wy + 0.15, 2.33);
      g.add(tran);
      for (const sd of [-1, 1]) {
        const sh = inked(new THREE.BoxGeometry(0.48, 1.15, 0.06), shutter);
        sh.position.set(wx + sd * 0.82, wy, 2.36);
        g.add(sh);
      }
      const sill = inked(new THREE.BoxGeometry(1.25, 0.14, 0.3), dressed);
      sill.position.set(wx, wy - 0.66, 2.4);
      g.add(sill);
    }
    // A chimney stack.
    const chim = inked(new THREE.BoxGeometry(0.8, 2.2, 0.8), stone);
    chim.position.set(2.6, 6.4, -0.6);
    g.add(chim);
    // A flagpole on the roof with the island's banner.
    const pole = inked(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), wood);
    pole.position.set(0, 7.4 + 1.5, 0);
    g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1), toon([0xb02a2a, 0x2a4ab0, 0xd8b030, 0x2a8a4a][this.isle.id % 4], { roughness: 0.9, side: THREE.DoubleSide }));
    flag.position.set(0.8, 7.4 + 2.5, 0);
    g.add(flag);
    g.traverse((o) => (o.castShadow = true));
    g.position.set(x, this.groundY(x, z), z - 1);
    this.house = { x, z: z - 1 };
    return g;
  }

  /** The keeper's mission: go, then hand over what you brought back for a bounty of twice your purse. */
  private openKeeper(npc: Npc): void {
    const ex = excursionFor(this.isle.id, 'keeper');
    if (ex) this.openTripMenu(ex, 'The lighthouse keeper', `“${ex.ask}”`);
    else this.say.say(npc.lines[0]);
  }

  /** A menu for an excursion: set off, hand over the prize, or hear it's done. */
  private openTripMenu(ex: Excursion, title: string, sub: string, more: MenuItem[] = []): void {
    this.openMenu(title, sub, () => {
      const st = this.save.trips?.[ex.id];
      const items: MenuItem[] = [];
      const pay = () => (ex.reward === 'double' ? `a bounty of twice the coin you hold (${bounty(ex, this.save.coin)} coin now)` : `${ex.reward} coin`);
      if (st === 'got') {
        items.push({
          title: `Hand over ${ex.prize}`,
          detail: `Paid ${pay()}.`,
          pick: () => {
            const coin = bounty(ex, this.save.coin);
            earn(this.save, coin);
            this.save.trips = { ...(this.save.trips ?? {}), [ex.id]: 'done' };
            noteCloseCall(this.save.journal, `Handed ${ex.prize} to ${ex.giver === 'keeper' ? `the lighthouse keeper of ${this.isle.name}` : 'the fisher'}: ${coin} coin`, this.isle.name);
            writeSave(this.save);
            this.refreshHud();
            audio.sfx('treasure');
            return ex.giver === 'keeper' ? `“Splendid. As promised.” He counts out ${coin} coin.` : `“That's her! Look at the size of that pearl.” He pays you ${coin} coin.`;
          },
        });
      } else if (st === 'done') {
        items.push({ title: 'Mission done', detail: `You brought back ${ex.prize}.`, disabled: true, pick: () => undefined });
      } else {
        items.push({
          title: `Row out to ${ex.place}`,
          detail: `Bring back ${ex.prize}. Treacherous water on the way. Reward: ${pay()}. Follow the compass; row back to the beach to land.`,
          pick: () => {
            window.setTimeout(() => this.hooks.trip(ex.id), 50);
            return 'close';
          },
        });
      }
      items.push(...more);
      items.push({ title: 'Leave', pick: () => 'close' });
      return items;
    });
  }

  private hut(n: Npc): THREE.Group {
    const g = new THREE.Group();
    const { x, z } = this.tileCentre(n.col + 1, n.row - 1);
    const stone = toon(0xffffff, { map: grainTexture('#7e786a', 22, 'hut-stone'), roughness: 1 });
    const wall = inked(new THREE.CylinderGeometry(1.5, 1.6, 1.6, 12), stone);
    wall.position.y = 0.8;
    g.add(wall);
    const roof = inked(new THREE.ConeGeometry(1.9, 1.5, 12), toon(0x6a6a3a, { roughness: 1 }));
    roof.position.y = 2.3;
    g.add(roof);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.1), toon(0x1e140c, { roughness: 1 }));
    door.position.set(0, 0.55, 1.58);
    g.add(door);
    // Charms on strings by the door.
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), toon([0xd8c89a, 0x9ab0c8, 0xc87a5a][i], { roughness: 0.5 }));
      c.position.set(-0.7 + i * 0.18, 1.2 - i * 0.08, 1.62);
      g.add(c);
    }
    g.traverse((o) => (o.castShadow = true));
    g.position.set(x, this.groundY(x, z), z);
    return g;
  }

  private stall(m: Npc): THREE.Group {
    const tackle = m.kind === 'tackle';
    const g = new THREE.Group();
    const { x, z } = this.tileCentre(m.col, m.row);
    const wood = toon(0xffffff, { map: grainTexture('#7a5a3a', 30, 'stall'), roughness: 0.9 });
    const table = inked(new THREE.BoxGeometry(2.2, 0.08, 0.9), wood);
    table.position.y = 0.85;
    for (const dx of [-1, 1]) {
      for (const dz of [-1, 1]) {
        const leg = inked(new THREE.BoxGeometry(0.08, 0.85, 0.08), wood);
        leg.position.set(dx * 1.0, 0.42, dz * 0.38);
        g.add(leg);
      }
    }
    const awning = inked(new THREE.BoxGeometry(2.5, 0.05, 1.3), toon(0xffffff, { map: grainTexture(tackle ? '#3a6a7a' : '#b04a3a', 25, tackle ? 'awning-tackle' : 'awning'), roughness: 0.95 }));
    awning.position.set(0, 2.1, -0.15);
    awning.rotation.x = 0.2;
    for (const dx of [-1.15, 1.15]) {
      const pole = inked(new THREE.CylinderGeometry(0.04, 0.04, 2.1, 6), wood);
      pole.position.set(dx, 1.05, -0.6);
      g.add(pole);
    }
    if (tackle) {
      // Pots of bait, coils of tarred line and a rack of hooks.
      for (let i = 0; i < 3; i++) {
        const pot = inked(new THREE.CylinderGeometry(0.13, 0.11, 0.22, 12), toon(0x8a5a3a, { roughness: 0.8 }));
        pot.position.set(-0.8 + i * 0.3, 1.0, 0.15);
        g.add(pot);
      }
      for (let i = 0; i < 2; i++) {
        const coil = inked(new THREE.TorusGeometry(0.16, 0.05, 6, 16), toon(0x3a3026, { roughness: 1 }));
        coil.rotation.x = Math.PI / 2;
        coil.position.set(0.25 + i * 0.4, 0.92, -0.05);
        g.add(coil);
      }
      const rack = inked(new THREE.BoxGeometry(0.6, 0.5, 0.04), wood);
      rack.position.set(0.85, 1.15, -0.3);
      g.add(rack);
      g.add(table, awning);
      g.position.set(x + 1.6, this.groundY(x + 1.6, z - 1), z - 1);
      return g;
    }
    // A few fish on the table.
    for (let i = 0; i < 4; i++) {
      const f = inked(new THREE.SphereGeometry(0.12, 10, 6), toon([0xa3a7b0, 0x3f7fae, 0xc0503a, 0xa3a7b0][i], { roughness: 0.3, metalness: 0.3 }));
      f.scale.set(2.4, 0.6, 1);
      f.position.set(-0.7 + i * 0.45, 0.93, 0.1 * (i % 2));
      g.add(f);
    }
    g.add(table, awning);
    g.position.set(x + 1.6, this.groundY(x + 1.6, z - 1), z - 1);
    return g;
  }

  private addProp(o: THREE.Object3D): void {
    this.scene.add(o);
    this.props.push(o);
  }

  private addHole(col: number, row: number, x?: number, z?: number): void {
    const c = this.tileCentre(col, row);
    const hx = x ?? c.x;
    const hz = z ?? c.z;
    const hole = new THREE.Group();
    const pit = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), toon(0x4a3a26, { roughness: 1 }));
    pit.rotation.x = -Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.85, 20), toon(0xb09a72, { roughness: 1 }));
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.02;
    hole.add(pit, rim);
    hole.position.set(hx, this.groundY(hx, hz) + 0.04, hz);
    this.addProp(hole);
    this.holes.add(`${col},${row}`);
  }

  // ---------------------------------------------------------------- helpers

  private q(sel: string): HTMLElement {
    return this.hud.querySelector(sel) as HTMLElement;
  }

  private tileCentre(col: number, row: number): { x: number; z: number } {
    return { x: (col + 0.5) * T, z: (row + 0.5) * T };
  }

  private tileAt(x: number, z: number): { col: number; row: number; ch: string | undefined } {
    const col = Math.floor(x / T);
    const row = Math.floor(z / T);
    return { col, row, ch: this.isle.map[row]?.[col] };
  }

  private groundY(x: number, z: number): number {
    const t = this.tileAt(x, z);
    if (t.ch === '=') return 1.62;
    return islandHeight(this.isle, x, z);
  }

  /** A random spot someone can stand on, or null. */
  private randomStand(near?: { x: number; z: number }, range = 9): { x: number; z: number } | null {
    for (let i = 0; i < 40; i++) {
      const x = near ? near.x + (Math.random() - 0.5) * 2 * range * T : Math.random() * (this.isle.map[0].length * T);
      const z = near ? near.z + (Math.random() - 0.5) * 2 * range * T : Math.random() * (this.isle.map.length * T);
      if (this.canStand(x, z)) return { x, z };
    }
    return null;
  }

  private canStand(x: number, z: number): boolean {
    const r = 0.35;
    if (this.tower && Math.hypot(x - this.tower.x, z - this.tower.z) < this.tower.r + r) return false;
    if (this.house && Math.abs(x - this.house.x) < HOUSE.w / 2 + r && Math.abs(z - this.house.z) < HOUSE.d / 2 + r) return false;
    const pts = [
      [x - r, z - r],
      [x + r, z - r],
      [x - r, z + r],
      [x + r, z + r],
    ];
    return pts.every(([px, pz]) => isWalkable(this.tileAt(px, pz).ch));
  }

  private holdCap(): number {
    return shipByGrade(this.save.shipGrade).hold;
  }

  private refreshHud(): void {
    this.q('.c').textContent = `${this.save.coin}`;
    this.q('.h').textContent = `${this.save.hold.length}/${this.holdCap()}`;
  }

  private popText(text: string, pos: THREE.Vector3): void {
    const el = document.createElement('div');
    el.className = 'pop';
    el.textContent = text;
    document.body.append(el);
    this.pops.push({ el, pos: pos.clone(), life: 1.4 });
  }

  // ---------------------------------------------------------------- input

  private bindInput(canvas: HTMLCanvasElement): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active || this.menu || this.fishing || this.playing) return;
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'KeyE') {
        const it = this.nearest('E');
        if (it && !it.hold) it.act();
      } else if (e.code === 'KeyX') {
        const name = throwBackCheapest(this.save);
        this.refreshHud();
        this.say.say(name ? `You threw a ${name.toLowerCase()} back into the sea. <b>${this.save.hold.length}/${this.holdCap()}</b>` : 'Your hold is empty.', 2200);
      } else if (e.code === 'KeyJ') {
        this.nearest('J')?.act();
      } else if (e.code === 'KeyB') {
        this.openFleet();
      } else if (e.code === 'KeyP') {
        this.throwBall();
      } else if (e.code === 'KeyT') {
        this.giveTreat();
      } else if (e.code === 'Escape') {
        this.openPause();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.press = null;
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || this.menu || this.fishing || this.playing) return;
      this.aim(e.clientX, e.clientY);
      // Tapping a clam grabs it if you're close enough to reach it.
      if (this.shift) {
        const hits = this.raycaster.intersectObjects(this.shift.clams.filter((c) => !c.gone).map((c) => c.mesh), true);
        if (hits.length) {
          const clam = this.shift.clams.find((c) => c.mesh === hits[0].object.parent || c.mesh === hits[0].object.parent?.parent);
          if (clam && Math.hypot(clam.x - this.heroPos.x, clam.z - this.heroPos.y) < 4) {
            this.collectClam(clam);
            return;
          }
        }
      }
      // Tapping Penny gives her a pat (if she's close enough to reach).
      if (this.raycaster.intersectObject(this.dog.root, true).length && this.petDog()) return;
      const ground = this.world?.getObjectByName('ground');
      if (!ground) return;
      const hit = this.raycaster.intersectObject(ground, false)[0];
      if (hit) this.moveTarget = new THREE.Vector2(hit.point.x - this.world!.position.x, hit.point.z - this.world!.position.z);
      // Above the skyline there's no ground to hit: walk that way a little.
      else this.walkToward(this.pointerYaw());
      this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, held: 0, back: this.behind(this.pointerYaw()) };
    });
    window.addEventListener('pointermove', (e) => {
      const p = this.press;
      if (!p || p.id !== e.pointerId) return;
      // A resting finger trembles; only a real move picks a new way to go.
      if (p.back !== null && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 20) return;
      p.x = e.clientX;
      p.y = e.clientY;
      p.back = null;
    });
    for (const ev of ['pointerup', 'pointercancel'] as const) {
      window.addEventListener(ev, (e) => {
        if (this.press?.id !== e.pointerId) return;
        // Let go after leading him along, and he stops. A quick tap walks on to the spot.
        if (this.press.held > PRESS_HOLD) this.moveTarget = null;
        this.press = null;
      });
    }
    this.prompt.onClick = () => {
      const it = this.nearestAny();
      if (!it) return;
      if (it.hold) this.holdingPointer = true;
      else it.act();
    };
    window.addEventListener('pointerup', () => (this.holdingPointer = false));
  }

  /** Point the raycaster through a spot on the screen. */
  private aim(x: number, y: number): void {
    this.raycaster.setFromCamera(new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1), this.camera);
  }

  /** Which way from the hero the raycaster points, on the level he stands on. */
  private pointerYaw(): number {
    const { origin, direction } = this.raycaster.ray;
    const drop = origin.y - this.hero.root.position.y;
    const t = direction.y < -0.01 ? Math.min(60, drop / -direction.y) : 60;
    return Math.atan2(origin.x + direction.x * t - this.heroPos.x, origin.z + direction.z * t - this.heroPos.y);
  }

  /** `yaw` if it leads back toward the camera, else null. */
  private behind(yaw: number): number | null {
    return Math.cos(yaw - this.chase.yaw) > 0.2 ? yaw : null;
  }

  private walkToward(yaw: number): void {
    this.moveTarget = new THREE.Vector2(this.heroPos.x + Math.sin(yaw) * 10, this.heroPos.y + Math.cos(yaw) * 10);
  }

  /**
   * Lead the hero with a held finger. The camera turns with him, so holding to one side
   * keeps him curving that way. Behind him, he turns round once and walks on, or he'd
   * spin after a finger that is always at his back.
   */
  private followPress(dt: number): void {
    const p = this.press;
    if (!p) return;
    p.held += dt;
    if (p.held <= PRESS_HOLD) return;
    if (p.back === null) {
      this.aim(p.x, p.y);
      const yaw = this.pointerYaw();
      p.back = this.behind(yaw);
      this.walkToward(yaw);
    } else this.walkToward(p.back);
  }

  private interactables(): Interactable[] {
    const list: Interactable[] = [];
    if (this.shift) return list;
    for (const { npc } of this.npcs) {
      const { x, z } = this.tileCentre(npc.col, npc.row);
      list.push({ x, z, key: 'E', label: npc.kind === 'tackle' ? 'tackle & bait shop' : npc.kind === 'beggar' ? 'talk to Ricky' : npc.kind === 'hermit' ? 'visit the hermit' : npc.kind === 'wench' ? `talk to ${npc.name}` : `talk to the ${npc.kind === 'merchant' ? 'fishmonger' : npc.kind === 'keeper' ? 'lighthouse keeper' : npc.kind === 'wife' ? "keeper's wife" : npc.kind}`, act: () => this.talk(npc) });
    }
    for (const f of this.folk) {
      list.push({ x: f.x, z: f.z, key: 'E', label: 'talk', act: () => {
        audio.sfx('talk');
        f.wait = 4;
        this.say.say(`“${f.line}”`, 3000);
      } });
    }
    if (this.tower) {
      const { x, z } = this.tower.door;
      list.push({ x, z, key: 'E', label: 'climb the lighthouse', act: () => this.climbLighthouse() });
    }
    const b = this.isle.boat;
    list.push({ x: (b.col + 0.5) * T, z: (b.row - 0.5) * T, key: 'E', label: 'your boat', act: () => this.openBoat() });
    // Digging: anywhere on sand or grass; the prompt only shows on a hidden spot.
    const tile = this.tileAt(this.heroPos.x, this.heroPos.y);
    if ((tile.ch === '.' || tile.ch === ',') && !this.holes.has(`${tile.col},${tile.row}`)) {
      list.push({ x: this.heroPos.x, z: this.heroPos.y, key: 'E', label: 'hold to dig', hold: true, act: () => this.finishDig(tile.col, tile.row) });
    }
    // Fishing from the dock, or from the beach at the water's edge.
    const nearWater = [-1, 0, 1].some((dc) => [-1, 0, 1].some((dr) => this.isle.map[tile.row + dr]?.[tile.col + dc] === '~'));
    if (tile.ch === '=' || (tile.ch === '.' && nearWater)) {
      list.push({ x: this.heroPos.x, z: this.heroPos.y, key: 'J', label: 'fish', act: () => this.startFishing() });
    }
    return list;
  }

  /** Throw the ball for Penny to fetch (once she's brought the last one back). */
  private throwBall(): void {
    if (this.menu || this.fishing || this.playing || this.shift) return;
    const h = this.hero.root.position;
    if (!this.dog.throwBall(h.x, h.y + 1.55, h.z, this.heroFacing)) {
      this.say.say(`${DOG_NAME} is still fetching the ball.`, 1400);
      return;
    }
    this.hero.gesture('cast');
    audio.sfx('cast');
    if (Math.random() < 0.3) this.say.say(`Go on, ${DOG_NAME}, fetch!`, 1400);
  }

  /**
   * Give Penny a treat (stefanos): she sits and wags while she eats it, then puts her
   * nose down and runs to the nearest thing still buried within 40 m, and digs there
   * until you come and dig it up.
   */
  private giveTreat(): void {
    if (this.menu || this.fishing || this.playing || this.shift) return;
    if (this.dog.fetching) {
      this.say.say(`${DOG_NAME} is busy. Wait till she's back.`, 1400);
      return;
    }
    const treats = this.save.treats ?? 3;
    if (treats <= 0) {
      this.say.say(`No treats left. The tackle & bait shop sells them.`, 2000);
      return;
    }
    this.save.treats = treats - 1;
    writeSave(this.save);
    this.hero.gesture('pick');
    let best: { x: number; z: number } | null = null;
    let bestD = 40;
    for (const s of this.spots()) {
      if (this.save.dug.includes(s.id)) continue;
      const c = this.tileCentre(s.col, s.row);
      const d = Math.hypot(c.x - this.heroPos.x, c.z - this.heroPos.y);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    this.dog.treat(best ?? undefined);
    const left = `${this.save.treats} treat${this.save.treats === 1 ? '' : 's'} left.`;
    this.say.say(best ? `${DOG_NAME} sits, gulps it down... then her nose goes to the ground. Follow her! ${left}` : `${DOG_NAME} sits pretty and wolfs it down, tail going like mad. Nothing buried near here, it seems. ${left}`, 3200);
  }

  /** Give the dog a pat, if she's within reach. */
  private petDog(): boolean {
    if (Math.hypot(this.dog.x - this.heroPos.x, this.dog.z - this.heroPos.y) > 3) return false;
    this.dog.pet();
    this.hero.gesture('chest');
    const lines = [`${DOG_NAME} wags her whole body.`, `${DOG_NAME} leans into your hand.`, `Good girl, ${DOG_NAME}!`, `${DOG_NAME} gives your hand a lick.`];
    this.say.say(lines[Math.floor(Math.random() * lines.length)], 1800);
    return true;
  }

  /**
   * What the prompt offers. Any sand can be dug, so plain digging gives way to fishing at
   * the water's edge (on a phone the prompt is the only way to cast from the beach).
   */
  private nearestAny(): Interactable | null {
    const e = this.nearest('E');
    if (e && (!e.hold || this.onDigSpot())) return e;
    return this.nearest('J') ?? e;
  }

  /**
   * The closest thing to use with this key. People and the boat win over digging, except
   * right on a treasure spot: townsfolk who stop to look at you mustn't block the dig.
   */
  private nearest(key: 'E' | 'J'): Interactable | null {
    const list = this.interactables().filter((it) => it.key === key);
    const dig = list.find((it) => it.hold);
    if (dig && this.onDigSpot()) return dig;
    let best: Interactable | null = null;
    let bestD = 4.2;
    for (const it of list) {
      if (it.hold) continue;
      const d = Math.hypot(it.x - this.heroPos.x, it.z - this.heroPos.y);
      if (d < bestD) {
        bestD = d;
        best = it;
      }
    }
    return best ?? dig ?? null;
  }

  private onDigSpot(): boolean {
    const t = this.tileAt(this.heroPos.x, this.heroPos.y);
    return this.spots().some((s) => s.col === t.col && s.row === t.row && !this.save.dug.includes(s.id));
  }

  /**
   * Your boat at the edge of the beach, bow to the sand, with your crew standing by. Nobody is
   * aboard any of the boats here.
   */
  private placeBoat(): void {
    for (const o of this.boatProps) {
      this.scene.remove(o);
      this.props = this.props.filter((p) => p !== o);
    }
    this.boatProps = [];
    this.crewAshore = [];
    this.moorings = [];
    const isle = this.isle;
    const moor = (b: BoatModel | ShipModel, x: number, z: number, yaw: number) => {
      const m = new Mooring(b);
      m.root.position.set(x, 0, z);
      m.root.rotation.y = yaw;
      m.float(this.elapsed, this.sea, (gx, gz) => islandHeight(isle, gx, gz));
      this.moorings.push(m);
      this.boatProps.push(m.root);
    };
    const emptyBoat = (grade: number) => {
      const b = new BoatModel({ grade, empty: true });
      b.update(1, 0, false);
      return b;
    };
    const boat = emptyBoat(this.save.shipGrade);
    // A ship is too big for the beach: she rides at anchor off to one side, and you come
    // ashore in her little boat.
    const out = (b: BoatModel) => (b.ship ? b.length / 2 + 2 : 0);
    moor(boat.ship ? emptyBoat(1) : boat, (isle.boat.col + 0.5) * T, (isle.boat.row + 0.15) * T, 0);
    if (boat.ship) moor(boat, (isle.boat.col + 0.5) * T + 9 + boat.beam / 2, (isle.boat.row + 1) * T + out(boat), -0.2);
    // Your other boats, drawn up on the beach either side. A ship's little boat is your cock-boat.
    this.owned()
      .filter((g) => g !== this.save.shipGrade && !(boat.ship && g === 1))
      .forEach((g, i) => {
        const other = emptyBoat(g);
        const side = i % 2 === 0 ? -1 : 1;
        moor(other, (isle.boat.col + 0.5 + side * (4 + Math.floor(i / 2) * 4 + (boat.ship && side > 0 ? 1 : 0))) * T, (isle.boat.row + 0.4) * T + out(other), side * 0.25);
      });
    // Your escorts ride at anchor further out, either side of the bay.
    (this.save.escorts ?? []).forEach((e, i) => {
      if (e.lost) return;
      const ship = new ShipModel(e.grade);
      ship.escort();
      ship.update(1, 0, { swing: { left: 1, right: 1 }, idle: 9, set: 0, fill: 0, wind: 0.5, wheel: 0 });
      moor(ship, (isle.boat.col + 0.5 + (i ? -7 : 8)) * T, (isle.boat.row + 5) * T + ship.plan.length / 2, i ? 0.7 : -0.7);
    });
    this.chase.setBoats(this.boatProps);
    this.save.crew.forEach((id, i) => {
      const c = crewById(id);
      if (!c) return;
      const p = new Person(crewLook(c));
      const x = (isle.boat.col + 0.5 + (i % 2 === 0 ? -0.7 : 0.7)) * T;
      const z = (isle.boat.row - 0.9 - Math.floor(i / 2) * 0.4) * T;
      p.root.position.set(x, this.groundY(x, z), z);
      p.root.traverse((o) => (o.castShadow = true));
      this.crewAshore.push(p);
      this.boatProps.push(p.root);
    });
    for (const o of this.boatProps) this.addProp(o);
  }

  /** Wages fall due on every landing. A hand you cannot pay goes ashore for good. */
  private payWages(): string | null {
    if (this.save.crew.length === 0) return null;
    let paid = 0;
    const left: string[] = [];
    this.save.crew = this.save.crew.filter((id) => {
      const c = crewById(id);
      if (!c) return false;
      if (this.save.coin >= c.wage) {
        this.save.coin -= c.wage;
        paid += c.wage;
        adjustMorale(this.save, id, 5);
        return true;
      }
      left.push(c.name);
      return false;
    });
    let msg = paid > 0 ? `You paid your crew <b>${paid} coin</b> in wages.` : '';
    if (left.length) msg += ` You couldn't pay ${left.join(' and ')}, so they stayed ashore.`;
    for (const line of crewLanding(this.save)) msg += ` ${line}`;
    writeSave(this.save);
    return msg.trim();
  }

  // ---------------------------------------------------------------- people and menus

  private talk(npc: Npc): void {
    audio.sfx('talk');
    if (npc.kind === 'fisher') return this.openFisher();
    if (npc.kind === 'merchant') return this.openMarket();
    if (npc.kind === 'shipwright') return this.openShipwright();
    if (npc.kind === 'barkeep') return this.openTavern();
    if (npc.kind === 'tackle') return this.openTackle();
    if (npc.kind === 'beggar') return this.openRicky();
    if (npc.kind === 'hermit') return this.openHermit();
    if (npc.kind === 'wench') return this.openWench(npc);
    if (npc.kind === 'keeper') return this.openKeeper(npc);
    if (npc.kind === 'wife') return this.say.say(`“${npc.lines[this.wifeLine++ % npc.lines.length]}”`, 4200);
    this.say.say(npc.lines[0]);
  }

  // ---------------------------------------------------------------- pastimes (stefanos)

  /** Run a full-screen mini-game with the island paused underneath. */
  private play<T>(game: () => Promise<T>, then: (r: T) => void): void {
    this.playing = true;
    this.prompt.hide();
    this.keys.clear();
    window.setTimeout(() => {
      game().then((r) => {
        this.playing = false;
        then(r);
        writeSave(this.save);
        this.refreshHud();
      });
    }, 60);
  }

  private openHazard(): void {
    this.openMenu('Hazard', '“Main is seven. Seven or eleven wins on the first throw; two, three or twelve loses. Anything else is your chance: throw it again before a seven.”', () => [
      ...HAZARD_BETS.map((bet): MenuItem => ({
        title: `Throw for ${bet} coin`,
        detail: 'Even money.',
        price: `${bet} coin`,
        disabled: this.save.coin < bet,
        pick: () => {
          const r = playHazard();
          audio.sfx(r.win ? 'coin' : 'talk');
          if (r.win) earn(this.save, bet);
          else this.save.coin -= bet;
          writeSave(this.save);
          this.refreshHud();
          return `${diceText(r.throws)}. ${r.win ? `<b>You win ${bet} coin.</b>` : `You lose ${bet} coin.`}`;
        },
      })),
      { title: 'Back to the bar', pick: () => { window.setTimeout(() => this.openTavern('bar'), 30); return 'close'; } },
    ]);
  }

  private startWrestle(): void {
    const who = WRESTLERS[(this.isle.id * 2 + Math.floor(Math.random() * 3)) % WRESTLERS.length];
    this.save.coin -= WRESTLE_STAKE;
    writeSave(this.save);
    this.play(() => armWrestle(who), (win) => {
      if (!win) {
        this.say.say(`${who} slams your hand to the table. The stake is gone.`, 3000);
        return;
      }
      earn(this.save, WRESTLE_STAKE * 2);
      audio.sfx('coin');
      let msg = `You beat ${who}! <b>+${WRESTLE_STAKE * 2} coin</b>.`;
      if (this.save.crew.length && !this.wrestledToday) {
        for (const id of this.save.crew) adjustMorale(this.save, id, WRESTLE_MORALE);
        msg += ' Your crew roar. Their spirits lift.';
      }
      this.wrestledToday = true;
      this.say.say(msg, 3200);
    });
  }

  /** Pay Ricky's tavern tab and he tells you where a purse is buried (stefanos). */
  private rickyTabItem(): MenuItem | null {
    if (this.save.rickyTab) return null;
    return {
      title: 'Pay off Ricky\'s tab',
      detail: 'He owes the house a small fortune. He might be grateful. Once.',
      price: `${RICKY_TAB} coin`,
      disabled: this.save.coin < RICKY_TAB,
      pick: () => {
        this.save.coin -= RICKY_TAB;
        this.save.rickyTab = true;
        if (!this.save.maps.includes(RICKY_SECRET)) this.save.maps = [...this.save.maps, RICKY_SECRET];
        noteCloseCall(this.save.journal, 'Paid Ricky\'s tab. He told of a purse buried on Ben\'s Island, by the lone tree south of the ruin.', this.isle.name);
        audio.sfx('treasure');
        writeSave(this.save);
        this.refreshHud();
        return RICKY_SECRET_TEXT;
      },
    };
  }

  private openWench(npc: Npc): void {
    const name = npc.name ?? 'The serving woman';
    let gossip = Math.floor(Math.random() * WENCH_GOSSIP.length);
    this.openMenu(name, `“Sit yourself down, love. What'll it be?”`, () => [
      {
        title: `Pay for ${name}'s dinner`,
        detail: 'Pottage, bread and a cup of wine. She has been on her feet since dawn.',
        price: `${DINNER_PRICE} coin`,
        disabled: this.save.coin < DINNER_PRICE,
        pick: () => {
          this.save.coin -= DINNER_PRICE;
          this.compliment = (this.compliment + 1 + Math.floor(Math.random() * (COMPLIMENTS.length - 1))) % COMPLIMENTS.length;
          audio.sfx('coin');
          writeSave(this.save);
          this.refreshHud();
          return `${name} sits a moment and eats. “${COMPLIMENTS[this.compliment]}”`;
        },
      },
      {
        title: 'Ask what she\'s heard',
        pick: () => {
          gossip = (gossip + 1) % WENCH_GOSSIP.length;
          return `${name}: “${WENCH_GOSSIP[gossip]}”`;
        },
      },
      { title: 'Leave', pick: () => 'close' },
    ]);
  }

  private openHermit(): void {
    const line = HERMIT_LINES[Math.floor(Math.random() * HERMIT_LINES.length)];
    this.openMenu('The hermit', `“${line}”`, () => {
      const items: MenuItem[] = CHARMS.map((c) => {
        const have = this.save.charms?.[c.id] ?? 0;
        const lack = this.save.coin < c.price;
        return {
          title: c.name,
          detail: `${c.blurb} Works once.${have ? ` You carry ${have}.` : ''}${lack ? ` You need ${c.price - this.save.coin} more coin.` : ''}`,
          price: `${c.price} coin`,
          disabled: lack,
          pick: () => {
            this.save.coin -= c.price;
            this.save.charms = { ...(this.save.charms ?? {}), [c.id]: have + 1 };
            audio.sfx('coin');
            writeSave(this.save);
            this.refreshHud();
            return `The hermit hangs the ${c.name.toLowerCase()} round your neck. “Don't lose it. It only works the once.”`;
          },
        };
      });
      items.push({ title: 'Ask about the sea', pick: () => `“${HERMIT_LINES[Math.floor(Math.random() * HERMIT_LINES.length)]}”` });
      items.push({ title: 'Leave', pick: () => 'close' });
      return items;
    });
  }

  private climbLighthouse(): void {
    const next = this.isle.nextLeg;
    if (next === null) return;
    audio.sfx('talk');
    if (this.save.lighthouse === next) {
      this.say.say('You have climbed it already. The far sea is fixed in your mind.', 2600);
      return;
    }
    this.save.lighthouse = next;
    writeSave(this.save);
    this.say.say('You climb the tower stair to the beacon. From the top you see far out over the next crossing: <b>your chart will show twice as far</b>.', 4200);
  }

  private contestItems(): MenuItem[] {
    const c = this.save.contest;
    const rival = CONTEST_RIVALS[(this.isle.id - 1) % CONTEST_RIVALS.length];
    const rivalFish = fishById(rival.fish);
    if (c && c.island === this.isle.id && contestLive(c)) {
      const mins = Math.max(1, Math.round((c.endsAt - Date.now()) / 60000));
      const best = c.best ? fishById(c.best)?.name.toLowerCase() : null;
      return [{
        title: 'Fishing contest under way',
        detail: `${rival.name} landed a ${rivalFish?.name.toLowerCase()}. Your best: ${best ?? 'nothing yet'}. Judged at dusk, about ${mins} min. Fish from the dock, the beach or row out.`,
        disabled: true,
        pick: () => undefined,
      }];
    }
    if (c && c.island === this.isle.id) return [{ title: 'Hear the contest result', pick: () => this.judgeContest() ?? 'close' }];
    return [{
      title: 'Enter the fishing contest',
      detail: `Biggest catch by dusk wins ${CONTEST_PRIZE} coin. ${rival.name} has landed a ${rivalFish?.name.toLowerCase()}: beat it.`,
      price: `${CONTEST_FEE} coin`,
      disabled: this.save.coin < CONTEST_FEE,
      pick: () => {
        this.save.coin -= CONTEST_FEE;
        this.save.contest = { island: this.isle.id, endsAt: Date.now() + secondsToDusk(timeOfDay(), DAY_SECONDS) * 1000, best: null };
        audio.sfx('coin');
        writeSave(this.save);
        this.refreshHud();
        return `You're in. Catch something bigger than ${rival.name}'s ${rivalFish?.name.toLowerCase()} before dusk.`;
      },
    }];
  }

  /** Dusk has come: the fisher weighs the catches. Returns what was said. */
  private judgeContest(): string | null {
    const c = this.save.contest;
    if (!c || contestLive(c)) return null;
    this.save.contest = null;
    const rival = CONTEST_RIVALS[(c.island - 1) % CONTEST_RIVALS.length];
    let msg: string;
    if (contestWon(c)) {
      earn(this.save, CONTEST_PRIZE);
      audio.sfx('treasure');
      noteCloseCall(this.save.journal, `Won the fishing contest with a ${fishById(c.best!)?.name.toLowerCase()}.`, this.isle.name);
      msg = `Dusk. The fisher holds up your ${fishById(c.best!)?.name.toLowerCase()}: <b>you win the contest! +${CONTEST_PRIZE} coin</b>.`;
    } else {
      msg = `Dusk. ${rival.name}'s ${fishById(rival.fish)?.name.toLowerCase()} wins the contest${c.best ? `; your ${fishById(c.best)?.name.toLowerCase()} wasn't enough` : ''}.`;
    }
    writeSave(this.save);
    this.refreshHud();
    return msg;
  }

  private openCrabs(): void {
    this.openMenu('Crab races', `“Four crabs, one plank. ${CRAB_BET} coin a bet. Pick your crab.”`, () => [
      ...CRABS.map((c, i): MenuItem => ({
        title: `Bet on ${c.name}`,
        detail: `Pays ${c.odds} to 1.`,
        price: `${CRAB_BET} coin`,
        disabled: this.save.coin < CRAB_BET,
        pick: () => {
          this.save.coin -= CRAB_BET;
          writeSave(this.save);
          const w = crabWinner();
          this.play(() => crabRace(i, w), () => {
            if (w === i) {
              earn(this.save, CRAB_BET * c.odds);
              audio.sfx('coin');
              this.say.say(`${c.name} wins! <b>+${CRAB_BET * c.odds} coin</b>.`, 3000);
            } else this.say.say(`${CRABS[w].name} wins. ${c.name} wandered off sideways.`, 3000);
          });
          return 'close';
        },
      })),
      { title: 'Leave', pick: () => 'close' },
    ]);
  }

  private openMenu(title: string, sub: string, items: (tab: string) => MenuItem[], tabs?: () => MenuTab[], tab?: string): void {
    this.prompt.hide();
    this.keys.clear();
    this.menu = new Menu({
      title,
      sub,
      coin: () => this.save.coin,
      items,
      tabs,
      tab,
      onClose: () => {
        this.menu = null;
        this.refreshHud();
      },
    });
  }

  private openFisher(): void {
    const wage = this.isle.clamWage;
    this.openMenu('The fisher', '“Clams wash up between the waves. Want a shift?”', () => [
      {
        title: 'Take a clam shift',
        detail: `60 seconds on the beach. ${clamRate(wage)}. Grab them before the tide does.`,
        pick: () => {
          window.setTimeout(() => this.startShift(), 50);
          return 'close';
        },
      },
      {
        title: 'Ask about fishing',
        detail: 'Where are the fish?',
        pick: () => 'Stand on the dock or at the water’s edge and press J (or tap the prompt). At sea, stop rowing and press J (or FISH). Rarer fish live out in open water.',
      },
      ...this.clamQuest(),
      ...this.contestItems(),
      { title: 'Bet on the crab races', detail: 'Four crabs race down a plank.', pick: () => { window.setTimeout(() => this.openCrabs(), 30); return 'close'; } },
      { title: 'Leave', pick: () => 'close' },
    ]);
  }

  /** Antillia's fisher wants the giant clam from Pearl Key (stefanos). */
  private clamQuest(): MenuItem[] {
    const ex = excursionFor(this.isle.id, 'fisher');
    if (!ex) return [];
    const st = this.save.trips?.[ex.id];
    return [
      {
        title: st === 'got' ? 'Hand over the giant clam' : st === 'done' ? 'The giant clam' : 'Hunt the giant clam',
        detail: st === 'done' ? 'Done: the pearl sits on his mantel.' : st === 'got' ? `He'll pay ${ex.reward} coin.` : `A treacherous row to ${ex.place}. He pays ${ex.reward} coin.`,
        pick: () => {
          window.setTimeout(() => this.openTripMenu(ex, 'The fisher', `“${ex.ask}”`), 30);
          return 'close';
        },
      },
    ];
  }

  private openTackle(): void {
    this.openMenu('Tackle & bait', '“Hooks, line, bait, a box for your catch, and a hammer for your planks.”', () => {
      const items: MenuItem[] = [];
      const short = this.save.coin < BAIT_POT.price;
      items.push({
        title: `Pot of bait (${BAIT_POT.casts} casts)`,
        detail: `Lugworm and squid. A baited cast that comes up empty gets a second try. You have ${this.save.bait}.${short ? ` You need ${BAIT_POT.price - this.save.coin} more coin.` : ''}`,
        price: `${BAIT_POT.price} coin`,
        disabled: short,
        pick: () => {
          this.save.coin -= BAIT_POT.price;
          this.save.bait += BAIT_POT.casts;
          writeSave(this.save);
          audio.sfx('coin');
          return `${this.save.bait} baited casts ready.`;
        },
      });
      const treats = this.save.treats ?? 3;
      const broke = this.save.coin < TREAT_BAG.price;
      items.push({
        title: `Bag of dog treats (${TREAT_BAG.treats})`,
        detail: `Dried fish and mutton scraps for ${DOG_NAME}. Press T to give her one: she sits pretty for it, and then she'll sniff out anything buried nearby. You have ${treats}.${broke ? ` You need ${TREAT_BAG.price - this.save.coin} more coin.` : ''}`,
        price: `${TREAT_BAG.price} coin`,
        disabled: broke,
        pick: () => {
          this.save.coin -= TREAT_BAG.price;
          this.save.treats = treats + TREAT_BAG.treats;
          writeSave(this.save);
          audio.sfx('coin');
          return `${this.save.treats} treats in your pocket. ${DOG_NAME} has noticed.`;
        },
      });
      for (const g of GEAR.filter((x) => !x.onlyAt || x.onlyAt.includes(this.isle.id))) {
        const owned = this.save.gear.includes(g.id);
        const lack = this.save.coin < g.price;
        items.push({
          title: g.name,
          detail: owned ? `${g.blurb} Yours already.` : `${g.blurb}${lack ? ` You need ${g.price - this.save.coin} more coin.` : ''}`,
          price: owned ? 'owned' : `${g.price} coin`,
          disabled: owned || lack,
          pick: () => {
            this.save.coin -= g.price;
            this.save.gear = [...this.save.gear, g.id];
            writeSave(this.save);
            audio.sfx('coin');
            return `${g.name} bought. It's in your kit for good.`;
          },
        });
      }
      return items;
    });
  }

  private openMarket(): void {
    this.openMenu('Fish market', '“Same price on every island. I buy it all.”', () => {
      const counts = new Map<string, number>();
      for (const id of this.save.hold) counts.set(id, (counts.get(id) ?? 0) + 1);
      const total = this.save.hold.reduce((s, id) => s + (fishById(id)?.price ?? 0), 0);
      const items: MenuItem[] = [];
      // Message trades: letters from bottles asking for a fish, to be handed over here.
      for (const q of this.save.requests.filter((r) => r.island === this.isle.id)) {
        const fish = fishById(q.fish);
        const have = this.save.hold.includes(q.fish);
        const pay = q.lure && !this.save.gear.includes('silverlure') ? 'a silver lure' : `${q.coin} coin`;
        items.push({
          title: `Deliver a ${fish?.name.toLowerCase() ?? q.fish} for ${q.from}`,
          detail: have ? `The letter from the bottle. ${q.from} pays ${pay}.` : `${q.from} is waiting for a ${fish?.name.toLowerCase() ?? q.fish}. You have none in the hold.`,
          price: pay,
          disabled: !have,
          pick: () => {
            this.save.hold.splice(this.save.hold.indexOf(q.fish), 1);
            this.save.requests = this.save.requests.filter((r) => r.id !== q.id);
            this.save.journal.deliveries += 1;
            let said: string;
            if (pay === 'a silver lure') {
              this.save.gear = [...this.save.gear, 'silverlure'];
              audio.sfx('treasure');
              said = `${q.from} presses a silver lure into your hand. “My husband's. It never failed him.” At sea, big fish come to it.`;
            } else {
              earn(this.save, q.coin);
              audio.sfx('coin');
              said = `${q.from} counts out ${q.coin} coin. “God bless you, sailor.”`;
            }
            writeSave(this.save);
            this.refreshHud();
            return said;
          },
        });
      }
      if (counts.size === 0) {
        items.push({ title: 'Your hold is empty', detail: 'Fish from the dock with J, or at sea when you stop rowing.', disabled: true, pick: () => undefined });
      } else {
        items.push({
          title: `Sell everything (${this.save.hold.length} fish)`,
          price: `${total} coin`,
          pick: () => {
            earn(this.save, total);
            audio.sfx('coin');
            this.save.hold = [];
            writeSave(this.save);
            return `Sold for ${total} coin.`;
          },
        });
        for (const [id, n] of counts) {
          const f = fishById(id);
          if (!f) continue;
          items.push({
            title: `${f.name} ×${n}`,
            detail: `${f.price} coin each`,
            price: `${f.price * n} coin`,
            icon: fishIcon(f.colour, 34),
            pick: () => {
              earn(this.save, f.price * n);
              audio.sfx('coin');
              this.save.hold = this.save.hold.filter((h) => h !== id);
              writeSave(this.save);
              return `Sold ${n} ${f.name} for ${f.price * n} coin.`;
            },
          });
        }
      }
      items.push({ title: 'Leave', pick: () => 'close' });
      return items;
    });
  }

  private owned(): number[] {
    const o = this.save.owned ?? [];
    return o.includes(this.save.shipGrade) ? o : [...o, this.save.shipGrade];
  }

  private openShipwright(): void {
    this.openMenu('The shipwright', '“Bigger boat, more seats, more hold. Keep your old one on the beach, or sell it to me.”', () => {
      const cur = shipByGrade(this.save.shipGrade);
      const owned = this.owned();
      const items: MenuItem[] = [
        {
          title: `You sail: ${cur.name}`,
          detail: `${cur.seats} seat${cur.seats > 1 ? 's' : ''} · hold ${cur.hold} fish · hull ${cur.hull}${owned.length > 1 ? ` · you own ${owned.length} boats: change at your boat` : ''}`,
          disabled: true,
          pick: () => undefined,
        },
      ];
      for (const grade of this.isle.shipsForSale) {
        const ship = SHIPS.find((sh) => sh.grade === grade);
        if (!ship) continue;
        if (owned.includes(ship.grade)) {
          items.push({ title: ship.name, detail: 'You own her already. Choose her at your boat.', disabled: true, pick: () => undefined });
          continue;
        }
        const short = this.save.coin < ship.price;
        items.push({
          title: `Buy the ${ship.name}`,
          detail: `${ship.blurb} ${ship.seats} seats · hold ${ship.hold} fish · hull ${ship.hull}${ship.sail ? ' · square sail' : ''}${ship.needs ? ` · needs ${needsText(ship.needs)}` : ''}. You keep your ${cur.name}.${short ? ` You need ${ship.price - this.save.coin} more coin: sell a boat you don't use?` : ''}`,
          price: `${ship.price} coin`,
          disabled: short,
          pick: () => {
            this.save.coin -= ship.price;
            audio.sfx('coin');
            this.save.owned = [...owned, ship.grade];
            const small = !!this.squeeze(ship);
            const moved = small ? '' : this.layUp(ship.grade);
            writeSave(this.save);
            this.placeBoat();
            this.refreshHud();
            if (small) return `She's yours, and waits on the beach. You still sail the ${cur.name}, which has more room. Change at your boat.`;
            return `She's yours. The ${ship.name} is on the beach, and your old boat is drawn up beside her.${moved} The barkeep knows sailors who want a seat.`;
          },
        });
      }
      // Sell a boat you aren't sailing.
      for (const grade of owned) {
        // The cock-boat is worth nothing and is always yours to fall back on.
        if (grade === this.save.shipGrade || grade === 1) continue;
        const ship = shipByGrade(grade);
        const credit = tradeInValue(ship.price);
        items.push({
          title: `Sell your ${ship.name}`,
          detail: 'The shipwright buys her at half what she cost.',
          price: `+${credit} coin`,
          pick: () => {
            this.save.owned = owned.filter((g) => g !== grade);
            earn(this.save, credit);
            audio.sfx('coin');
            writeSave(this.save);
            this.refreshHud();
            return `Sold the ${ship.name} for ${credit} coin.`;
          },
        });
      }
      items.push(...this.escortShop());
      items.push({ title: 'Leave', pick: () => 'close' });
      return items;
    });
  }

  /**
   * Escort ships (stefanos): every shipwright from Frisland on sells them, whatever else the
   * island offers. On earlier islands you can only sell the ones you have, or raise one
   * that was sunk.
   */
  private escortShop(): MenuItem[] {
    const mine = this.save.escorts ?? [];
    const selling = this.isle.id >= ESCORTS_FROM;
    if (!selling && !mine.length) return [];
    const section: MenuSection = {
      title: 'Escort ships',
      note: 'They sail beside you with their own captain and crew, no wages to pay, and fight pirates that come after you. The faster the ship, the better she keeps up. Damage is mended whenever you land, but a badly holed ship can be sunk. Any shipwright can raise her for a third of her price.',
      badge: `You have ${mine.length} of ${MAX_ESCORTS}${mine.some((e) => e.lost) ? `, ${mine.filter((e) => e.lost).length} sunk` : ''}`,
    };
    const items: MenuItem[] = [];
    for (const grade of selling && mine.length < MAX_ESCORTS ? ESCORT_GRADES : []) {
      const ship = shipByGrade(grade);
      const short = this.save.coin < ship.price;
      items.push({
        title: `Buy a ${ship.name} as escort`,
        detail: `${ship.guns} guns a side · hull ${ship.hull} · sails at ${Math.round((100 * ship.sailSpeed!) / shipByGrade(10).sailSpeed!)}% of a Great ship's speed.${short ? ` You need ${ship.price - this.save.coin} more coin.` : ''}`,
        price: `${ship.price} coin`,
        disabled: short,
        section,
        pick: () => {
          const name = escortName(mine);
          this.save.coin -= ship.price;
          this.save.escorts = [...mine, { name, grade }];
          audio.sfx('coin');
          writeSave(this.save);
          this.placeBoat();
          this.refreshHud();
          return `The ${name} is yours. Her captain will follow you out of harbour.`;
        },
      });
    }
    mine.forEach((e, i) => {
      const ship = shipByGrade(e.grade);
      if (e.lost) {
        const fee = raiseFee(e.grade);
        const short = fee - this.save.coin;
        items.push({
          title: `Raise the ${e.name}`,
          detail: `Your ${ship.name} escort was sunk. For this fee she is raised, mended and crewed again.${short > 0 ? ` You need ${short} more coin.` : ''}`,
          price: `${fee} coin`,
          disabled: short > 0,
          section,
          pick: () => {
            this.save.coin -= fee;
            this.save.escorts = mine.map((o) => (o === e ? { name: e.name, grade: e.grade } : o));
            audio.sfx('coin');
            writeSave(this.save);
            this.placeBoat();
            this.refreshHud();
            return `The ${e.name} is afloat again and ready to sail with you.`;
          },
        });
        items.push({
          title: `Give up the ${e.name}`,
          detail: 'Leave her on the bottom and free her place for another ship. You get nothing for her.',
          confirm: 'Give her up for good?',
          section,
          pick: () => {
            this.save.escorts = mine.filter((o) => o !== e);
            writeSave(this.save);
            return `The ${e.name} is left to the sea.`;
          },
        });
        return;
      }
      const credit = tradeInValue(ship.price);
      items.push({
        title: `Sell the ${e.name}`,
        detail: `Your ${ship.name} escort. Her crew go with her.`,
        price: `+${credit} coin`,
        confirm: 'Sell her?',
        section,
        pick: () => {
          this.save.escorts = mine.filter((_, k) => k !== i);
          earn(this.save, credit);
          audio.sfx('coin');
          writeSave(this.save);
          this.placeBoat();
          this.refreshHud();
          return `Sold the ${e.name} for ${credit} coin.`;
        },
      });
    });
    return items;
  }

  /** Haul the boat you sail up the beach and take another. Returns who stays ashore or comes back, or ''. */
  private layUp(grade: number): string {
    const { off, back } = takeBoat(this.save, grade);
    const names = (ids: string[]) => ids.map((id) => crewById(id)?.name).filter((n) => !!n).join(', ').replace(/, ([^,]*)$/, ' and $1');
    return `${off.length ? ` No berth for ${names(off)}: they wait ashore, unpaid, until you have room.` : ''}${back.length ? ` ${names(back)} ${back.length > 1 ? 'are' : 'is'} back aboard.` : ''}`;
  }

  /** What happens to a crew or catch too big for this boat, or '' if all of it fits. Never stops you taking her. */
  private squeeze(ship: ShipData): string {
    const over = this.save.crew.length - berths(ship);
    return `${over > 0 ? ` ${over} of your crew will wait ashore.` : ''}${this.save.hold.length > ship.hold ? ` Your ${this.save.hold.length} fish come along, but you can't catch more until you sell some.` : ''}`;
  }

  /** Choose which of your boats to sail (stefanos). */
  private openFleet(): void {
    this.openMenu('Your boats', this.owned().length > 1 ? 'Pick the one to sail. The others wait on the beach.' : 'You own one boat. Buy another at the shipwright and keep both.', () => {
      const items: MenuItem[] = this.owned()
        .slice()
        .sort((a, b) => a - b)
        .map((grade): MenuItem => {
          const ship = shipByGrade(grade);
          const sailing = grade === this.save.shipGrade;
          const note = sailing ? '' : this.squeeze(ship);
          return {
            title: sailing ? `${ship.name} (sailing her)` : `Sail the ${ship.name}`,
            detail: `${ship.seats} seat${ship.seats > 1 ? 's' : ''} · hold ${ship.hold} fish · hull ${ship.hull}${ship.sail ? ' · square sail' : ''}${ship.needs ? ` · needs ${needsText(ship.needs)}` : ''}.${note}`,
            disabled: sailing,
            pick: () => {
              const moved = this.layUp(grade);
              audio.sfx('select');
              writeSave(this.save);
              this.placeBoat();
              this.refreshHud();
              return `You'll sail the ${ship.name}.${moved || (this.save.crew.length ? ' Your crew carry the gear across.' : '')}`;
            },
          };
        });
      items.push({ title: 'Back', pick: () => { window.setTimeout(() => this.openBoat(), 30); return 'close'; } });
      return items;
    });
  }

  /**
   * The tavern, in three tabs (stefanos: people were hard to find in one long list): hands for hire
   * grouped by trade, your own crew, and the bar's games and talk. The round and the provisions
   * stay pinned above the tabs.
   */
  private openTavern(tab: 'hire' | 'crew' | 'bar' = 'hire'): void {
    const ship = shipByGrade(this.save.shipGrade);
    const berths = ship.seats - 1;
    const free = () => berths - this.save.crew.length;
    const crew = () => this.save.crew.map(crewById).filter((c) => !!c);
    const have = (stat: CrewStat) => crew().filter((c) => c.stat === stat).length;
    const short = (stat: CrewStat) => Math.max(0, (ship.needs?.[stat] ?? 0) - have(stat));
    // Trades the ship is short of come first. Settled on the way in, so rows don't jump about as you hire.
    const trades = (Object.keys(STAT_NAME) as CrewStat[]).sort((a, b) => Number(short(b) > 0) - Number(short(a) > 0));
    const section = (stat: CrewStat): MenuSection => {
      const want = ship.needs?.[stat] ?? 0;
      const missing = short(stat);
      const name = STAT_NAME[stat][1];
      const sulking = crew().filter((c) => c.stat === stat && isSulking(this.save, c.id)).length;
      const count = missing ? `You need ${missing} more` : want ? `Enough: ${have(stat)} of ${want}` : have(stat) ? `${have(stat)} aboard` : '';
      return {
        title: name[0].toUpperCase() + name.slice(1),
        note: ROLE_NOTE[stat],
        badge: count ? `${count}${sulking ? `, ${sulking} sulking` : ''}` : undefined,
        want: missing > 0,
      };
    };
    const pages: Record<string, () => MenuItem[]> = {
      hire: () => this.hireItems(trades, section, free()),
      crew: () => this.crewItems(trades, section),
      bar: () => this.barItems(),
    };
    this.openMenu(
      'The tavern',
      '“Pay a hand\'s fee now, and their wage every time you land.”',
      (open) => [...this.roundItems(), ...pages[open]()],
      () => {
        const n = this.save.crew.length;
        const missing = shortHanded(ship, crew().map((c) => c.stat));
        const wages = crew().reduce((sum, c) => sum + c.wage, 0);
        const sulk = sulkText(this.save, this.save.crew);
        const sulkNote = sulk ? ` <b>${sulk}</b>: buy a drink or a round.` : '';
        const room = berths === 0
          ? `Your ${ship.name} has no berth for a hand. The shipwright sells bigger boats.`
          : free() <= 0
            ? `All ${berths} berth${berths > 1 ? 's are' : ' is'} taken. To hire someone new, let a hand go under Your crew.`
            : `<b>${free()} free berth${free() > 1 ? 's' : ''}</b> on your ${ship.name}.`;
        return [
          { id: 'hire', label: 'Hire', note: `${room}${missing ? ` She still needs <b>${missing}</b>.` : ''}${sulkNote}` },
          {
            id: 'crew',
            label: `Your crew ${n}/${berths}`,
            note: n ? `Wages: <b>${wages} coin</b> each landing.${sulkNote}` : 'Nobody aboard but you and Penny.',
          },
          { id: 'bar', label: 'Games & talk' },
        ];
      },
      tab,
    );
  }

  /** Ale and provisions for the crew. The round comes first (stefanos: no scrolling for it every visit). */
  private roundItems(): MenuItem[] {
    const n = this.save.crew.length;
    if (n === 0) return [];
    return [
      {
        quick: true,
        title: this.rounds ? 'Buy your crew another round' : 'Buy your crew a round',
        detail: 'Lifts every hand\'s mood.',
        price: `${DRINK_COST * n} coin`,
        disabled: this.save.coin < DRINK_COST * n,
        pick: () => {
          this.save.coin -= DRINK_COST * n;
          this.rounds++;
          for (const id of this.save.crew) adjustMorale(this.save, id, DRINK_LIFT);
          audio.sfx('coin');
          writeSave(this.save);
          this.refreshHud();
          const cheers = ['Cheers go up round the table. Your crew\'s spirits lift.', 'Another round! Someone starts a sea shanty.', 'The crew bang their cups on the table and roar your name.', 'Your crew are singing now, badly. They love you for it.', 'The barkeep rolls out a fresh cask. Your crew cheer.'];
          return cheers[(this.rounds - 1) % cheers.length];
        },
      },
      {
        quick: true,
        title: this.save.provisioned ? 'Provisions are aboard' : 'Buy provisions',
        detail: 'Food and ale for the crossing.',
        price: this.save.provisioned ? 'Paid' : `${3 * n} coin`,
        disabled: this.save.provisioned || this.save.coin < 3 * n,
        pick: () => {
          this.save.coin -= 3 * n;
          this.save.provisioned = true;
          audio.sfx('coin');
          writeSave(this.save);
          this.refreshHud();
          return 'The barkeep\'s boy carries a sack and a cask down to your boat.';
        },
      },
    ];
  }

  /** Hands waiting for a berth, by trade, cheapest first. */
  private hireItems(trades: CrewStat[], section: (s: CrewStat) => MenuSection, free: number): MenuItem[] {
    // Your own hands who had no berth come back free, on any island.
    const waiting = this.save.waiting ?? [];
    const hands = [...new Set([...waiting, ...this.isle.tavern])].filter((id) => !this.save.crew.includes(id)).map(crewById).filter((c) => !!c);
    return trades.flatMap((stat) =>
      hands
        .filter((c) => c.stat === stat)
        .sort((a, b) => a.fee - b.fee)
        .map((c): MenuItem => {
          if (waiting.includes(c.id)) {
            return {
              section: section(stat),
              icon: portrait(c),
              title: c.name,
              detail: `${temperOf(c.id).word}. One of yours, waiting ashore for a berth.`,
              price: 'Come aboard',
              priceNote: `wage ${c.wage}`,
              disabled: free <= 0,
              pick: () => {
                this.save.waiting = waiting.filter((id) => id !== c.id);
                this.save.crew.push(c.id);
                writeSave(this.save);
                this.placeBoat();
                return `${c.name} is back aboard.`;
              },
            };
          }
          const lack = c.fee - this.save.coin;
          return {
            section: section(stat),
            icon: portrait(c),
            title: c.name,
            detail: `${temperOf(c.id).word}. “${c.line}”`,
            price: `${c.fee} coin`,
            priceNote: free > 0 && lack > 0 ? `${lack} coin short` : `wage ${c.wage}`,
            disabled: free <= 0 || lack > 0,
            pick: () => {
              this.save.coin -= c.fee;
              audio.sfx('coin');
              this.save.crew.push(c.id);
              this.save.morale[c.id] = START_MORALE;
              writeSave(this.save);
              this.placeBoat();
              this.refreshHud();
              return `${c.name} grabs their bag and heads for your boat.`;
            },
          };
        }),
    );
  }

  /** A drink for one hand, from the tavern or the crew page. Null if you can't pay. */
  standDrink(id: string): string | null {
    const said = buyDrink(this.save, id);
    if (said === null) return null;
    audio.sfx('coin');
    writeSave(this.save);
    this.refreshHud();
    return said;
  }

  /** Your own hands, by trade, with their mood. */
  private crewItems(trades: CrewStat[], section: (s: CrewStat) => MenuSection): MenuItem[] {
    const crew = this.save.crew.map(crewById).filter((c) => !!c);
    return trades.flatMap((stat) =>
      crew
        .filter((c) => c.stat === stat)
        .map((c): MenuItem => {
          const m = Math.round(moraleOf(this.save, c.id));
          return {
            section: section(stat),
            icon: portrait(c),
            title: c.name,
            detail: `${temperOf(c.id).word}. Mood: ${moodWord(this.save, c.id)}, ${m} of 100 · wage ${c.wage}`,
            actions: [
              { label: `Buy a drink · ${DRINK_COST}`, disabled: this.save.coin < DRINK_COST || m >= 100, pick: () => this.standDrink(c.id) ?? '' },
              {
                label: 'Let go',
                confirm: { question: `Are you sure you want to let ${c.name} go?`, yes: 'Yes, let go', no: 'No, keep' },
                pick: () => {
                  this.save.crew = this.save.crew.filter((x) => x !== c.id);
                  delete this.save.morale[c.id];
                  writeSave(this.save);
                  this.placeBoat();
                  return `${c.name} shakes your hand and goes back to the bar.`;
                },
              },
            ],
          };
        }),
    );
  }

  /** Dice, arm-wrestling, rumours and the forecast. */
  private barItems(): MenuItem[] {
    const games: MenuSection = { title: 'Games' };
    const talk: MenuSection = { title: 'Talk' };
    const items: MenuItem[] = [
      {
        section: games,
        title: 'Play hazard',
        detail: 'Dice with the sailors at the back table.',
        pick: () => { window.setTimeout(() => this.openHazard(), 30); return 'close'; },
      },
      {
        section: games,
        title: 'Arm-wrestle a local',
        detail: `Stake ${WRESTLE_STAKE} coin, win double. Your crew love a winner.`,
        price: `${WRESTLE_STAKE} coin`,
        disabled: this.save.coin < WRESTLE_STAKE,
        pick: () => { window.setTimeout(() => this.startWrestle(), 30); return 'close'; },
      },
      {
        section: talk,
        title: 'Ask what folk are saying',
        detail: 'Sailors\' talk about the sea ahead.',
        pick: () => {
          const lines = RUMOURS[this.isle.id] ?? [];
          const line = lines[this.rumour++ % Math.max(1, lines.length)] ?? 'Nobody says much tonight.';
          return `“${line}”`;
        },
      },
    ];
    // Weather lore (stefanos): an old sailor sells a forecast of the next crossing.
    const next = LEGS.find((l) => l.id === this.isle.nextLeg);
    if (next) {
      const who = WEATHER_WISE[this.isle.id] ?? 'An old sailor';
      const told = this.save.omens?.leg === next.id;
      items.push({
        section: talk,
        title: `${who} reads the sky`,
        detail: told ? 'You have paid already. Ask again and hear it again.' : 'A forecast of the next crossing: squalls, rogue sets, pirates, and stranger things.',
        price: told ? 'paid' : `${FORECAST_PRICE} coin`,
        disabled: !told && this.save.coin < FORECAST_PRICE,
        pick: () => {
          if (!told) {
            this.save.coin -= FORECAST_PRICE;
            this.save.omens = rollOmens(next);
            this.save.journal.forecasts += 1;
            audio.sfx('coin');
            writeSave(this.save);
            this.refreshHud();
          }
          return `${who}: “${forecast(next, this.save.omens!)}”`;
        },
      });
    }
    const tab = this.rickyTabItem();
    if (tab) items.push({ ...tab, section: talk });
    return items;
  }

  private openBoat(): void {
    const next = LEGS.find((l) => l.id === this.isle.nextLeg);
    const nextIsle = next ? ISLANDS.find((i) => i.id === next.islandId) : undefined;
    const last = LEGS.find((l) => l.islandId === this.isle.id);
    const items = (): MenuItem[] => {
      const list: MenuItem[] = [];
      if (next && nextIsle) {
        list.push({
          title: `Set off for ${nextIsle.name}`,
          detail: next.brief ? next.brief : next.weather === 'storm' ? 'A storm is brewing out there, and fishermen talk of giant squid. Row hard to break free if one grabs you.' : 'The next crossing.',
          pick: () => {
            window.setTimeout(() => this.hooks.sail(next.id), 50);
            return 'close';
          },
        });
      } else {
        list.push({ title: 'Set off for the next island', detail: 'The route beyond here is still being charted. It opens in a later build.', disabled: true, pick: () => undefined });
      }
      // The treasure quest (stefanos): back down the crossing you came by, into the crevice.
      if (last?.hazards.some((h) => h.kind === 'gorge')) {
        const looted = this.save.loot.includes('crevice-hoard');
        list.push({
          title: looted ? "Row back to the Devil's Crevice" : "Seek the treasure of the Devil's Crevice",
          detail: looted
            ? 'The hoard is taken. Only bones are left in the cave.'
            : `Row back south down the west side of the crossing, then 1000 fathoms between two cliffs to a cave. Five skeletons guard a pirates' hoard.${this.save.gear.includes('sword') ? ' Your sword is in the boat.' : ' Take a sword: the tackle shop sells one.'}`,
          pick: () => {
            window.setTimeout(() => this.hooks.quest(), 50);
            return 'close';
          },
        });
      }
      if (last) {
        list.push({
          title: 'Row out and fish',
          detail: 'Fish the waters round the island: crabs, small fish and the odd bass in the shallows, bigger ones further out. Row back to the beach to land.',
          pick: () => {
            window.setTimeout(() => this.hooks.fishOut(this.isle.id), 50);
            return 'close';
          },
        });
        list.push({
          title: 'Row the last leg again',
          detail: 'Practice the crossing. Your coin and finds are kept.',
          pick: () => {
            window.setTimeout(() => this.hooks.sail(last.id), 50);
            return 'close';
          },
        });
      }
      if (this.owned().length > 1) {
        list.push({
          title: 'Change boat',
          detail: `You own ${this.owned().length} boats. Choose which one to sail.`,
          pick: () => {
            window.setTimeout(() => this.openFleet(), 30);
            return 'close';
          },
        });
      }
      list.push({ title: 'Stay on the island', pick: () => 'close' });
      return list;
    };
    this.openMenu('Your boat', `${shipByGrade(this.save.shipGrade).name} · hold ${this.save.hold.length}/${this.holdCap()}`, items);
  }

  private openPause(): void {
    this.openMenu('Paused', this.isle.name,
      gameMenu({
        back: 'Back to the island',
        keeps: `Keeps everything you have, here at ${this.isle.name}.`,
        save: () => {
          writeSave(this.save);
          return null;
        },
        map: 'Sail back to any you have reached.',
        log: () => this.hooks.log(),
        exit: () => this.hooks.title(),
      }),
    );
  }

  // ---------------------------------------------------------------- digging

  /** Dig spots on this island, leaving out any marked only on a torn map not yet found. */
  private spots(): DigSpot[] {
    return this.isle.digSpots.filter((s) => !s.needsMap || this.save.maps.includes(s.needsMap));
  }

  private finishDig(col: number, row: number): void {
    const spot = this.spots().find((s) => s.col === col && s.row === row && !this.save.dug.includes(s.id));
    const { x, z } = spot ? this.tileCentre(col, row) : { x: this.heroPos.x, z: this.heroPos.y };
    this.addHole(col, row, x, z);
    audio.sfx('sand');
    if (!spot) {
      this.say.say('Just sand.', 1600);
      return;
    }
    this.clues.get(spot.id)?.removeFromParent();
    this.glints = this.glints.filter((g) => {
      if (g.spot.id === spot.id) g.mesh.removeFromParent();
      return g.spot.id !== spot.id;
    });
    this.save.dug.push(spot.id);
    earn(this.save, spot.coin);
    audio.sfx('treasure');
    writeSave(this.save);
    this.refreshHud();
    // A small chest rises out of the hole.
    const chest = new THREE.Group();
    const wood = toon(0xffffff, { map: grainTexture('#6b4426', 30, 'chest'), roughness: 0.8 });
    const brass = toon(0xb08a3a, { roughness: 0.35, metalness: 0.85 });
    const box = inked(new THREE.BoxGeometry(0.8, 0.45, 0.5), wood);
    const lid = inked(new THREE.CylinderGeometry(0.25, 0.25, 0.8, 12, 1, false, 0, Math.PI), wood);
    lid.rotation.z = Math.PI / 2;
    lid.position.y = 0.22;
    const band = inked(new THREE.BoxGeometry(0.82, 0.06, 0.52), brass);
    band.position.y = 0.12;
    const lock = inked(new THREE.BoxGeometry(0.1, 0.12, 0.04), brass);
    lock.position.set(0, 0.2, 0.27);
    chest.add(box, lid, band, lock);
    chest.position.set(x, this.groundY(x, z) - 0.4, z);
    this.scene.add(chest);
    this.chest = { mesh: chest, life: 2.4 };
    this.hero.gesture('chest');
    this.popText(`+${spot.coin} coin`, new THREE.Vector3(x, this.groundY(x, z) + 1.6, z));
    const left = this.spots().filter((s) => !this.save.dug.includes(s.id)).length;
    if (spot.needsMap) {
      this.say.say(`The spot on the torn map! <b>${spot.coin} coin</b> in an old chest.`);
      return;
    }
    this.say.say(left > 0 ? `Treasure! <b>${spot.coin} coin</b>. There may be more hidden here.` : `Treasure! <b>${spot.coin} coin</b>. That feels like all of it.`);
  }

  // ---------------------------------------------------------------- fishing

  private startFishing(): void {
    if (this.save.hold.length >= this.holdCap()) {
      this.say.say(`Your hold is full (${this.holdCap()} fish). Sell your catch at the fish market, or press <b>X</b> to throw the cheapest one back.`);
      return;
    }
    this.prompt.hide();
    this.keys.clear();
    this.hero.fish(true);
    const baited = this.save.bait > 0;
    if (baited) {
      this.save.bait--;
      writeSave(this.save);
      this.say.say(`Baited hook. ${this.save.bait} bait left.`, 1600);
    }
    this.fishing = new Fishing('island', { baited, gear: this.save.gear }, (r) => {
      this.fishing = null;
      this.hero.fish(false);
      if (r.shark) {
        // A shark bite costs a visit to the island's healer.
        const fee = Math.min(this.save.coin, 10);
        this.save.coin -= fee;
        writeSave(this.save);
        this.refreshHud();
        this.say.say(`The shark bit you. The healer patches you up${fee ? ` for <b>${fee} coin</b>` : ''}.`, 3200);
        return;
      }
      if (!r.fish) return;
      this.save.hold.push(r.fish.id);
      this.save.stats.fish += 1;
      noteCatch(this.save.journal, r.fish.id);
      const best = contestCatch(this.save.contest, r.fish.id);
      writeSave(this.save);
      this.refreshHud();
      if (best) return this.say.say(`${r.fish.name}: your best in the contest so far! <b>${this.save.hold.length}/${this.holdCap()}</b>`, 2600);
      this.say.say(`${r.fish.name} in the hold. <b>${this.save.hold.length}/${this.holdCap()}</b>`, 2200);
    });
  }

  // ---------------------------------------------------------------- clam shift

  private startShift(): void {
    const ui = document.createElement('div');
    ui.className = 'shift';
    document.body.append(ui);
    this.shift = { left: SHIFT_SECONDS, clams: [], caught: 0, nextClam: 1.5, tide: 0, tideT: 2, tideReach: 0, ui };
    const b = this.isle.clamBeach;
    this.heroPos.set(((b.c0 + b.c1 + 1) / 2) * T, (b.r0 + 0.3) * T);
    this.heroFacing = 0;
    this.moveTarget = null;
    this.tideSheet.visible = true;
    this.say.say('Grab the clams before the tide takes them. Walk over them, or tap them.', 3000);
  }

  private spawnClam(): void {
    const s = this.shift!;
    const b = this.isle.clamBeach;
    for (let tries = 0; tries < 10; tries++) {
      const x = (b.c0 + Math.random() * (b.c1 - b.c0 + 1)) * T;
      const z = (b.r0 + 0.2 + Math.random() * (b.r1 - b.r0 + 0.6)) * T;
      // Only on wet sand that's actually above the sea.
      if (this.tileAt(x, z).ch !== '.' || this.groundY(x, z) < 0.2 || z > this.shoreZ(x) - 0.4) continue;
      const g = new THREE.Group();
      const shell = toon(0xe8dcc4, { roughness: 0.55 });
      for (const sgn of [-1, 1]) {
        const half = inked(new THREE.SphereGeometry(0.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), shell);
        half.scale.set(1, 0.35, 0.85);
        half.rotation.x = sgn > 0 ? 0 : Math.PI;
        half.position.y = sgn > 0 ? 0.02 : 0.02;
        g.add(half);
      }
      // A ring of wet sand and bubbles around a fresh clam.
      const wet = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), new THREE.MeshStandardMaterial({ color: 0x6f5f45, roughness: 0.25, transparent: true, opacity: 0.6 }));
      wet.rotation.x = -Math.PI / 2;
      wet.position.y = -0.03;
      g.add(wet);
      g.position.set(x, this.groundY(x, z) + 0.05, z);
      g.rotation.y = Math.random() * Math.PI;
      g.scale.setScalar(0.01);
      this.scene.add(g);
      s.clams.push({ mesh: g, x, z, age: 0, gone: false });
      return;
    }
  }

  /** Where the sea meets the sand, walking south from the clam beach at this x. */
  private shoreZ(x: number): number {
    const b = this.isle.clamBeach;
    for (let z = b.r0 * T; z < (b.r1 + 2) * T; z += 0.25) if (this.groundY(x, z) < 0.05) return z;
    return (b.r1 + 1) * T;
  }

  private collectClam(c: Clam): void {
    if (c.gone || !this.shift) return;
    c.gone = true;
    c.mesh.removeFromParent();
    this.shift.caught += 1;
    audio.sfx('clam', { pan: Math.max(-0.6, Math.min(0.6, (c.x - this.heroPos.x) * 0.3)) });
    this.popText(this.isle.clamWage === 0.5 ? '+½' : `+${this.isle.clamWage}`, new THREE.Vector3(c.x, this.groundY(c.x, c.z) + 1, c.z));
  }

  private updateShift(dt: number): void {
    const s = this.shift!;
    const b = this.isle.clamBeach;
    s.left -= dt;
    // Tide: every few seconds a wave runs up the beach and takes the clams it covers.
    const cxs = ((b.c0 + b.c1 + 1) / 2) * T;
    const shore = this.shoreZ(cxs);
    const top = Math.max(b.r0 * T + 1, shore - 9);
    s.tideT -= dt;
    if (s.tideT <= 0 && s.tide === 0) {
      s.tideReach = top + Math.random() * (shore - top) * 0.55;
      s.tide = 0.0001;
      audio.sfx('tide');
    }
    if (s.tide > 0) {
      s.tide += dt / 3.2;
      if (s.tide >= 1) {
        s.tide = 0;
        s.tideT = 2.5 + Math.random() * 2.5;
      }
    }
    const run = s.tide > 0 ? Math.sin(Math.min(1, s.tide) * Math.PI) : 0;
    const front = shore - (shore - s.tideReach) * run;
    // Drape the wash over the sand from its front edge down to the sea.
    const x0 = (b.c0 - 1) * T;
    const x1 = (b.c1 + 2) * T;
    const z1 = shore + 2;
    const pos = this.tideSheet.geometry.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j <= 12; j++) {
      for (let i = 0; i <= 48; i++) {
        const x = x0 + ((x1 - x0) * i) / 48;
        // A wavy front edge so it doesn't look like a ruler.
        const z = front + Math.sin(x * 0.35 + this.elapsed) * 0.5 * run + ((z1 - front) * j) / 12;
        pos.setXYZ(j * 49 + i, x, Math.max(this.groundY(x, z), 0) + 0.05, z);
      }
    }
    pos.needsUpdate = true;
    this.tideSheet.geometry.computeBoundingSphere();
    (this.tideSheet.material as THREE.MeshBasicMaterial).opacity = Math.min(1, run * 3);
    this.tideSheet.visible = run > 0.02;

    // Clams pop up between waves, and only where the water has just been.
    s.nextClam -= dt;
    if (s.nextClam <= 0 && s.left > 1) {
      s.nextClam = 0.9 + Math.random() * 0.9;
      this.spawnClam();
    }
    for (const c of s.clams) {
      if (c.gone) continue;
      c.age += dt;
      c.mesh.scale.setScalar(Math.min(1, c.age * 4));
      if (Math.hypot(c.x - this.heroPos.x, c.z - this.heroPos.y) < 0.9) this.collectClam(c);
      else if (run > 0.05 && c.z > front + 0.3 && c.age > 0.6) {
        c.gone = true;
        c.mesh.removeFromParent();
      }
    }
    s.clams = s.clams.filter((c) => !c.gone);
    const secs = Math.max(0, Math.ceil(s.left));
    s.ui.innerHTML = `<span>Time<b>0:${String(secs).padStart(2, '0')}</b></span><span>Clams<b>${s.caught}</b></span><span>Coin<b>${Math.floor(s.caught * this.isle.clamWage)}</b></span>`;
    if (s.left <= 0) this.endShift(true);
  }

  private endShift(pay: boolean): void {
    const s = this.shift;
    if (!s) return;
    this.shift = null;
    s.ui.remove();
    for (const c of s.clams) c.mesh.removeFromParent();
    this.tideSheet.visible = false;
    if (!pay) return;
    // Half a coin a clam: paid in whole coins, odd clams round down.
    const coin = Math.floor(s.caught * this.isle.clamWage);
    earn(this.save, coin);
    if (coin > 0) audio.sfx('coin');
    this.save.stats.clams += s.caught;
    writeSave(this.save);
    this.refreshHud();
    this.openMenu('Shift over', `${s.caught} clams at ${clamRate(this.isle.clamWage)} = ${coin} coin`, () => [
      {
        title: 'Back to the boat?',
        detail: 'Head back up the beach.',
        pick: () => 'close',
      },
      {
        title: 'Another shift',
        detail: '60 more seconds on the beach.',
        pick: () => {
          window.setTimeout(() => this.startShift(), 50);
          return 'close';
        },
      },
    ]);
  }

  // ---------------------------------------------------------------- update

  private tickPastimes(t: number): void {
    if (this.beacon) {
      const flick = 0.85 + Math.sin(t * 11) * 0.08 + Math.sin(t * 23.7) * 0.06;
      this.beacon.light.intensity = this.beacon.glow * flick;
      this.beacon.fire.scale.setScalar(flick);
    }
    // The contest is judged at dusk, wherever you are on the island.
    const c = this.save.contest;
    if (c && !contestLive(c) && !this.menu && !this.fishing && !this.playing) {
      if (c.island === this.isle.id) {
        const said = this.judgeContest();
        if (said) this.say.say(said, 4200);
      } else this.save.contest = null;
    }
  }

  update(dt: number): void {
    this.elapsed += dt;
    const t = this.elapsed;
    hideIdleControls(this.hud, this.save);
    this.fishing?.update(dt);
    if (this.shift && !this.menu) this.updateShift(dt);
    const busy = !!this.menu || !!this.fishing || this.playing;
    this.tickPastimes(t);

    // Digging: hold E (or hold the prompt) on sand or grass.
    const near = busy ? null : this.nearestAny();
    const dig = busy ? null : this.nearest('E');
    const holding = this.keys.has('KeyE') || this.holdingPointer;
    let digging = false;
    if (!busy && dig?.hold && holding) {
      const key = `${Math.floor(this.heroPos.x / T)},${Math.floor(this.heroPos.y / T)}`;
      if (key !== this.digKey) this.digT = 0;
      this.digKey = key;
      this.digT += dt;
      digging = true;
      audio.digging(dt);
      if (this.digT >= DIG_TIME) {
        this.digT = 0;
        this.holdingPointer = false;
        dig.act();
      }
    } else this.digT = 0;

    let moving = false;
    if (busy) this.press = null;
    else this.followPress(dt);
    if (!busy && !digging) moving = this.move(dt);
    audio.walking(dt, moving);
    this.hero.update(dt, moving, t);
    if (digging) this.hero.dig(t);
    else if (this.shift && !moving) this.hero.crouch(0.25);
    const hx = this.heroPos.x;
    const hz = this.heroPos.y;
    this.hero.root.position.set(hx, this.groundY(hx, hz), hz);
    this.hero.root.rotation.y += Math.atan2(Math.sin(this.heroFacing - this.hero.root.rotation.y), Math.cos(this.heroFacing - this.hero.root.rotation.y)) * Math.min(1, dt * 12);
    this.dog.follow(dt, t, hx, hz, this.hero.root.rotation.y, (x, z) => this.groundY(x, z), (x, z) => this.canStand(x, z));

    const wasLit = this.lamp.lit;
    this.lamp.update(dt, t, moving, !!this.shift && !moving, this.hero.handsFull && !moving, (x, z) => (this.canStand(x, z) ? this.groundY(x, z) : null));
    // Dusk falls while you're ashore (landing in the dark goes without saying).
    if (this.lamp.lit && !wasLit && t - this.landedAt > 6 && !busy && !this.shift && !digging) this.say.say('It grows dark. You light your oil lantern.', 2600);

    // NPCs idle and turn to face you when you come close.
    for (const { npc, person } of this.npcs) {
      const p = person.root.position;
      const rest = npc.kind === 'keeper' && this.tower ? this.tower.way : 0;
      const d = Math.hypot(p.x - hx, p.z - hz);
      const want = d < 8 ? Math.atan2(hx - p.x, hz - p.z) : rest;
      person.root.rotation.y += Math.atan2(Math.sin(want - person.root.rotation.y), Math.cos(want - person.root.rotation.y)) * Math.min(1, dt * 4);
      person.update(dt, false, t + p.x);
    }
    // Townsfolk stroll to a spot, stop a while, and stroll on. They stop to face you up close.
    for (const f of this.folk) {
      const near = Math.hypot(f.x - hx, f.z - hz) < 2.5;
      let moving = false;
      if (f.wait > 0 || near) f.wait = Math.max(0, f.wait - dt);
      else {
        const dx = f.tx - f.x;
        const dz = f.tz - f.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.3) {
          f.wait = 2 + Math.random() * 5;
          const next = this.randomStand({ x: f.x, z: f.z }, 6);
          if (next) {
            f.tx = next.x;
            f.tz = next.z;
          }
        } else {
          const step = Math.min(d, 1.3 * dt);
          const nx = f.x + (dx / d) * step;
          const nz = f.z + (dz / d) * step;
          if (this.canStand(nx, nz)) {
            f.x = nx;
            f.z = nz;
            moving = true;
            const want = Math.atan2(dx, dz);
            f.person.root.rotation.y += Math.atan2(Math.sin(want - f.person.root.rotation.y), Math.cos(want - f.person.root.rotation.y)) * Math.min(1, dt * 6);
          } else f.wait = 1;
        }
      }
      if (near) {
        const want = Math.atan2(hx - f.x, hz - f.z);
        f.person.root.rotation.y += Math.atan2(Math.sin(want - f.person.root.rotation.y), Math.cos(want - f.person.root.rotation.y)) * Math.min(1, dt * 4);
      }
      f.person.root.position.set(f.x, this.groundY(f.x, f.z), f.z);
      f.person.update(dt, moving, t, 1.3);
    }
    for (const person of this.crewAshore) {
      const p = person.root.position;
      const want = Math.atan2(hx - p.x, hz - p.z);
      person.root.rotation.y += Math.atan2(Math.sin(want - person.root.rotation.y), Math.cos(want - person.root.rotation.y)) * Math.min(1, dt * 3);
      person.update(dt, false, t + p.z);
    }

    // Glints on hidden treasure catch the sun now and then.
    for (const g of this.glints) {
      g.next -= dt;
      const m = g.mesh.material as THREE.MeshBasicMaterial;
      if (g.next < 0) {
        m.opacity = Math.max(0, Math.sin((-g.next / 0.5) * Math.PI));
        g.mesh.rotation.y += dt * 6;
        if (g.next < -0.5) g.next = 3 + Math.random() * 3;
      } else m.opacity = 0;
    }

    if (this.chest) {
      this.chest.life -= dt;
      const m = this.chest.mesh;
      m.position.y += Math.max(0, (this.chest.life - 1.6) * 1.2) * dt * 2;
      m.rotation.y += dt;
      if (this.chest.life <= 0) {
        m.removeFromParent();
        this.chest = null;
      }
    }

    this.updateCamera(dt);
    this.water.update(t, this.camera.position, this.sea);
    for (const m of this.moorings) m.float(t, this.sea, (gx, gz) => islandHeight(this.isle, gx, gz));
    grassWind.value = t;
    this.sun.position.set(hx, 0, hz).addScaledVector(this.sunDir, 120);
    this.sun.target.position.set(hx, 0, hz);

    // Prompt above the hero.
    if (near && !busy && (!near.hold || this.onDigSpot())) {
      const p = new THREE.Vector3(hx, this.groundY(hx, hz) + 2.2, hz).project(this.camera);
      const label = near.hold && digging ? `Digging… ${Math.round((this.digT / DIG_TIME) * 100)}%` : `<kbd>${near.key}</kbd>${near.label}`;
      this.prompt.show(((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight, label);
    } else if (digging) {
      const p = new THREE.Vector3(hx, this.groundY(hx, hz) + 2.2, hz).project(this.camera);
      this.prompt.show(((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight, `Digging… ${Math.round((this.digT / DIG_TIME) * 100)}%`);
    } else this.prompt.hide();

    for (const pop of this.pops) {
      pop.life -= dt;
      pop.pos.y += dt * 0.8;
      const p = pop.pos.clone().project(this.camera);
      pop.el.style.left = `${((p.x + 1) / 2) * window.innerWidth}px`;
      pop.el.style.top = `${((1 - p.y) / 2) * window.innerHeight}px`;
      pop.el.style.opacity = `${Math.min(1, pop.life)}`;
      if (pop.life <= 0) pop.el.remove();
    }
    this.pops = this.pops.filter((p) => p.life > 0);
  }

  /** Move with keys (camera-relative: up is away from the camera) or toward a tapped point. */
  private move(dt: number): boolean {
    const k = this.keys;
    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let mz = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    const dir = `${mx},${mz}`;
    // Toward the camera, he turns round once and keeps going while it comes about behind him.
    // Any other way follows the camera as it swings, so holding left or right walks a curve.
    if (dir !== this.keyDir || mz <= 0) this.keyYaw = this.chase.yaw;
    this.keyDir = dir;
    if (mx !== 0 || mz !== 0) this.moveTarget = null;
    else if (this.moveTarget) {
      const dx = this.moveTarget.x - this.heroPos.x;
      const dz = this.moveTarget.y - this.heroPos.y;
      const d = Math.hypot(dx, dz);
      if (d < 0.3) {
        this.moveTarget = null;
        return false;
      }
      mx = dx / d;
      mz = dz / d;
    }
    if (mx === 0 && mz === 0) return false;
    if (!this.moveTarget) {
      // Keys move relative to the camera: up is always away from it.
      const c = Math.cos(this.keyYaw);
      const sn = Math.sin(this.keyYaw);
      [mx, mz] = [mx * c + mz * sn, -mx * sn + mz * c];
    }
    const len = Math.hypot(mx, mz);
    const step = (WALK_SPEED * dt) / len;
    const nx = this.heroPos.x + mx * step;
    const nz = this.heroPos.y + mz * step;
    let moved = false;
    // Each axis separately, so you slide along coastlines and walls.
    if (this.canStand(nx, this.heroPos.y)) {
      this.heroPos.x = nx;
      moved = true;
    }
    if (this.canStand(this.heroPos.x, nz)) {
      this.heroPos.y = nz;
      moved = true;
    }
    if (!moved) this.moveTarget = null;
    this.heroFacing = Math.atan2(mx, mz);
    return moved;
  }

  private updateCamera(dt: number, snap = false): void {
    const { x, y: z } = this.heroPos;
    // On a clam shift the camera swings round to look down the beach at the sea.
    this.chase.update(dt, x, this.groundY(x, z), z, this.heroFacing, !!this.shift, snap, (gx, gz) => this.groundY(gx, gz));
  }

  resize(): void {
    this.camera.fov = baseFov();
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Match the current picture quality: shadow sharpness and how thick the grass is. */
  applyDetail(): void {
    this.sun.shadow.mapSize.setScalar(quality.detail.shadow);
    // The tufts are in random order, so drawing fewer thins the whole lawn evenly.
    if (this.grass) this.grass.count = Math.round(this.grassFull * quality.detail.grass);
  }

  /** Testing helper: run game time without drawing. */
  advance(seconds: number): void {
    for (let t = 0; t < seconds; t += 1 / 30) this.update(1 / 30);
  }

  debugState(): Record<string, unknown> {
    return { x: this.heroPos.x, z: this.heroPos.y, tile: this.tileAt(this.heroPos.x, this.heroPos.y), coin: this.save.coin, hold: this.save.hold, shift: this.shift ? { left: this.shift.left, caught: this.shift.caught, clams: this.shift.clams.length } : null };
  }

  /** Testing helper: put the hero on a tile. */
  teleport(col: number, row: number): void {
    this.heroPos.set(col * T, row * T);
    this.updateCamera(1, true);
  }

  /** Testing helper: press or release a key as if from the keyboard. */
  key(code: string, down: boolean): void {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }
}

/** "half a coin a clam" or "2 coin a clam". */
function clamRate(wage: number): string {
  return wage === 0.5 ? 'half a coin a clam' : `${wage} coin a clam`;
}
