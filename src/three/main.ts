import * as THREE from 'three';
import { GORGE_WALL, LEGS, currentFlow, gorgeCave, gorgeCentre, gorgeHalf, whirlPull, type Gorge, currentOffset, type Cliff, type CurrentBand, type LegData, type Pickup, type Squid, type StormCell, type WaveTrigger, type Whirlpool } from '../data/legs';
import { ISLANDS, type IslandData } from '../data/islands';
import { installCloud } from '../systems/cloud';
import { clearSave, earn, freshSave, loadSave, throwBackCheapest, writeSave, type SaveData, type SeaSpot } from '../systems/save';
import { BoatModel, type Side } from './boat';
import { hideIdleControls, Hud, screen } from './hud';
import { baseFov, isTouch, keyButton } from './mobile';
import { quality } from './quality';
import { countFrame, fpsButton, installFps } from './fps';
import { Fishing } from './fishing';
import { audio } from './audio';
import { IslandMode } from './island';
import { shipByGrade, shortHanded } from '../data/ships';
import { adjustAll, isSulking, noteMood, resetMood, sulkText } from '../systems/crewlife';
import { OARS_UNDER_SAIL, driveOf, topSpeedPercent } from '../systems/shipspeed';
import { crewById } from '../data/crew';
import { Person, crewLook } from './people';
import { journalOpen, openJournal } from './journal';
import { openRoster, rosterOpen } from './roster';
import { noteCatch, noteCloseCall } from '../systems/journal';
import { contestCatch } from '../data/pastimes';
import { MAX_REQUESTS, newRequest, requestText } from '../data/requests';
import { rollOmens, serpentChance } from '../data/forecast';
import { Encounters, type EncounterHost } from './encounters';
import { CaveMode, type CaveResult } from './cave';
import { DeepSquid } from './leviathan';
import { SeaLife, type LifeHost } from './creatures';
import { afloat } from '../data/escorts';
import { Fleet, type FleetHost } from './fleet';
import { NorthSea } from './northsea';
import { FireSea } from './firesea';
import { WindSea } from './windsea';
import { HailSea } from './hail';
import { excursionById, type Excursion } from '../data/excursions';
import { WarmSea } from './warmsea';
import { Dolphins } from './dolphins';
import { WhalePods } from './whalepod';
import { Gulls } from './gulls';
import { DayNight, daylight, setTimeOfDay } from './daynight';
import { gameMenu } from './gamemenu';
import { checkPlayer, installPlayer, playerOpen, playerReady, playerRow } from './player';
import { Menu } from './ui';
import { post } from './post';
import type { Sky } from 'three/examples/jsm/objects/Sky.js';
import { SeaTown } from './settlement';
import { HORIZON, SeaState, Water, ZENITH, waveHeight, type BandSpec, type Swell, type WhirlSpec } from './water';
import { ISLE_TILE, S, adrift, cliffWall, gorgeWalls, cloudLayer, clouds, flotsam, giantClam, island, islet, rock, shipwreck, sky, spikes, wedgedChest } from './world';

// King Ben's Voyage in 3D: a chase camera behind the boat, cartoon toon shading.
// The simulation runs in the 2D map units the leg data is written in (px, y grows south);
// the renderer maps them to the 3D world with S.

/** The island to carry on from: the last one you were ashore on. 0 before the first landfall. */
const lastAshore = (s: SaveData) => Math.min(s.ashore ?? s.islandReached, s.islandReached);

type State = 'title' | 'sailing' | 'capsized' | 'landing' | 'arrived';

// Tuning in map units. The spec's dinghy "rowed well" is speed 1.0.
/**
 * Overall sea pace (stefanos: base rowing is 20% of the old speed). Every push on
 * the boat (strokes, currents, whirlpools, waves) is scaled by it so the sea stays
 * as hard to row against as before, just slower.
 */
const PACE = 0.2;
/** A pull of 1 in whirlPull (data/legs.ts) is this share of the whirlpool's listed pull. */
const WHIRL_UNIT = 0.3125;
/** Map px of calm water at the start of each crossing, and round an island you fish off (no random swells or roaming storms). */
const CALM_WATER = 1000;
/** Map px from the island's centre that count as its shallows for fishing. */
const SHALLOWS_RANGE = 450;
/** The crevice's hoard, once taken (in save.loot). */
const HOARD_ID = 'crevice-hoard';
/** A hand in the water can be hauled in from this close (px), holding S for HAUL_TIME seconds. */
const HAUL_REACH = 55;
const HAUL_TIME = 3;
/** What to hold to hammer a patch on. */
const PATCH_KEY = isTouch ? 'PATCH' : 'F';

/**
 * Sails are simple (stefanos): when they are down they always push the boat the way she
 * points, at her own fixed speed (sailSpeed in data/ships.ts); up, they do nothing. The oars
 * add to it (stefanos: keep some oar component). The big ships (grade 6 and up) also have a
 * wheel and guns. `turn` is the top rate the
 * wheel turns her, rad/s, by grade.
 */
const SAIL = {
  oarsBurst: 0.55,
  /** A tap on one side still swings her, this share of a small boat's turn. */
  tapTurn: 0.45,
  /** Holding a side longer than this (s) puts the wheel over. */
  hold: 0.16,
  turn: { 6: 0.72, 7: 0.64, 8: 0.6, 9: 0.52, 10: 0.46 } as Record<number, number>,
  /** Seconds to load a broadside; every gunner saves GUNNER of them, down to the floor. */
  reload: 9.5,
  gunner: 1.3,
  reloadMin: 5,
  /** Coin fished out of a sunk pirate's wreckage. */
  plunder: { sloop: 40, big: 120 },
};

const TUNE = {
  strokeImpulse: 24 * PACE,
  goodRhythm: [0.28, 1.1] as const,
  forwardDrag: 0.55,
  sideDrag: 3.2,
  spinDrag: 3.0,
  turnPerStroke: 0.95,
  wobblePerStroke: 0.32,
  // Rowing is free (stefanos decided); stamina only feeds the burst.
  /** Stamina per second while the burst key is held: a full bar lasts about 3.5 s. */
  burstDrain: 28,
  /** A burst rows 2x the base speed (stefanos decided). */
  burstThrust: 2,
  /** Stamina per second while not bursting: empty to full in about 8 s. */
  staminaRegen: 12,
  /** Once the burst empties the bar, it can't be used again until it refills to this. */
  recoverAt: 35,
  tiltDecay: 16,
  maxHull: 4,
};

interface Wave {
  dx: number;
  dy: number;
  pos: number;
  across: number;
  half: number;
  speed: number;
  strength: number;
  hit: boolean;
  hitAt?: number;
  age: number;
  swell: Swell;
  /** Heavy-sea swell: boats below this grade ship water even head-on. */
  rating?: number;
  /** Planks it stoves in side-on (leg 10's three monster rogues), instead of the usual. */
  planks?: number;
}

// Shared soft round sprite for wake foam and spray.
let dot: THREE.CanvasTexture | null = null;
function softDot(): THREE.CanvasTexture {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 7; i++) {
    const x = 20 + Math.random() * 24;
    const y = 20 + Math.random() * 24;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 14 + Math.random() * 10);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  dot = new THREE.CanvasTexture(c);
  return dot;
}
const SPRAY_GEO = new THREE.PlaneGeometry(0.8, 0.8);

class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sunDir = new THREE.Vector3(0.42, 0.33, -0.84).normalize();
  private water = new Water(this.sunDir);
  private sea = new SeaState();
  private boat = new BoatModel({ dog: true });
  private hud = new Hud(TUNE.maxHull);
  private clock = new THREE.Timer();
  private cloudRing = clouds();
  private sun: THREE.DirectionalLight;
  private skyDome: THREE.Object3D;
  private hemi: THREE.HemisphereLight;
  private dayNight!: DayNight;

  private leg!: LegData;
  private isle!: IslandData;
  private islandGroup: THREE.Group | null = null;
  /** Its lighthouse and other buildings, as seen from the boat. */
  private seaTown: SeaTown | null = null;
  private legObjects: THREE.Object3D[] = [];
  /** Squid patches on this leg; `rest` is seconds until a squid can grab again. */
  private squids: { h: Squid; patch: THREE.Mesh; rest: number }[] = [];
  /** Whirlpools that wander east-west (their home x), and tide races that turn (their first run). */
  private wanders: { h: Whirlpool; x: number; spec: WhirlSpec }[] = [];
  private tides: { h: CurrentBand; dx: number; dy: number; strength: number; spec: BandSpec; sign: number }[] = [];
  /** A squid has hold of the boat: strokes rowed so far to break free. */
  private grab: { sq: { h: Squid; patch: THREE.Mesh; rest: number }; strokes: number; t: number } | null = null;
  private tentacles = squidTentacles();
  /** The giant squid that glides by under the boat near the island (once per crossing). */
  private deep = new DeepSquid();
  private deepDone = false;
  private deepLift = 0;
  /** When the giant squid turns on the boat (leg 2), in game seconds; Infinity if it won't. */
  private deepAttackAt = Infinity;
  /** Whales, sirens, the pirate sloop and sharks on this leg. */
  private life = new SeaLife(this.scene);
  private lifeHost!: LifeHost;
  /** The escort ships that sail with you. */
  private fleet = new Fleet(this.scene);
  /** Ice, waterspouts and kelp on the cold northern crossing. */
  private north = new NorthSea();
  private fire = new FireSea();
  /** Gusts of wind that shove the boat about. */
  private wind = new WindSea();
  private hail = new HailSea();
  /** Swordfish that charge the boat (leg 9). */
  private warm = new WarmSea();
  private dolphins = new Dolphins();
  private whalePods = new WhalePods();
  private enc!: Encounters;
  private encHost!: EncounterHost;
  private harpoonBtn: HTMLElement | null = null;
  private patchBtn: HTMLElement | null = null;
  /** The weather's own exposure, that a lightning flash fades back to. */
  private exposure = 0.62;
  /** Pods of gulls over a big fish feeding at the surface. */
  private gulls = new Gulls();
  private rain = rainDrops();
  private storm = false;
  private flash = 0;
  private rockFoam: THREE.Object3D[] = [];
  /** The heavy-sea stretch the boat is in, if any, and when its next big swell comes. */
  private rough: { h: object; next: number } | null = null;
  private cliffLoot: { h: Cliff; chest: THREE.Group }[] = [];
  /** Wreckage and bottles adrift on this leg that haven't been picked up. */
  private adrift: { p: Pickup; g: THREE.Group }[] = [];
  /** How thick the fog bank is around the boat right now, 0..1. */
  private fogAmt = 0;
  private fogShown = false;
  private fogDome: THREE.Mesh | null = null;
  private nextFogCall = 0;
  private fogBase = { near: 180, far: 900, colour: new THREE.Color(HORIZON) };
  /** Drifting storm cells: where each is now, its art, and its lightning clock. */
  private cells: { h: StormCell; x: number; y: number; dir: number; /** Heading (rad) for cells that roam; null = plain east-west drift. */ heading: number | null; turn: number; g: THREE.Group; rain: THREE.LineSegments; bolt: THREE.Line; boltT: number; nextBolt: number; nextSwell: number; warned: boolean }[] = [];
  private inCell = false;
  /** The ship going down at the start, and the wreckage bobbing round it. */
  private wreck: { g: THREE.Group; t: number } | null = null;
  /** Set when you rowed out from an island to fish round it: where the boat starts (and washes back to). */
  private homeWaters: { x: number; y: number } | null = null;
  private flotsam: { m: THREE.Mesh; x: number; z: number; spin: number; vx: number; vz: number }[] = [];
  private save: SaveData = loadSave() ?? freshSave();

  // Boat state (map units)
  private pos = new THREE.Vector2();
  private vel = new THREE.Vector2();
  private heading = 0; // 0 = north, clockwise positive
  private spin = 0;
  private stamina = 100;
  private exhausted = false;
  /** The burst key is held down. */
  private bursting = false;
  /** 1 at the start of a burst, fading out: widens the view and splashes the bow. */
  private burstKick = 0;
  private tilt = 0;
  private hull = TUNE.maxHull;
  private maxHull = TUNE.maxHull;
  /** What the boat carries this crossing: speed from the ship, help from the crew. */
  private outfit = { key: '1|', speedMul: 1, rowMul: 1, grade: 1, gunners: 0, guns: 0, rowers: 0, lookout: false, sail: 0, helm: false, carpenters: 0, turnMul: 1, short: '' };
  /** Where she was at the last reading of the speedometer, and her evened-out speed (px/s). */
  private speedLog = { t: 0, x: 0, y: 0, v: 0 };
  /** Big ships: the wheel (-1 port .. 1 starboard) and the guns. Any boat with a sail: is it down? */
  private wheel = 0;
  private held: Record<Side, number | null> = { left: null, right: null };
  private sailsSet = true;
  private loading = 0;
  private toldGuns = false;
  /** Planks the carpenters can still patch this crossing, and when the next patch is done. */
  private patches = 0;
  /** F held with a hammer: seconds spent mending the hull (10 patches a plank). */
  private hammering = false;
  /** The hull count last written to the save. */
  private savedHull = -1;
  private hammerT = 0;
  private hammerTick = 0;
  /** A hand washed over the side by a rogue wave (stefanos): row back and hold S for 3 s to haul them in. */
  /** Rogue waves that have hit this crossing since the last hand went over the side. */
  private rogueHits = 0;
  private overboard: { id: string; name: string; p: Person; ring: THREE.Mesh; x: number; y: number } | null = null;
  private hauling = false;
  private haulT = 0;
  private haulTick = 0;
  private haulBtn: HTMLElement | null = null;
  /** Names of hands too fed up to work this crossing. */
  private sulking = '';
  private patchAt = Infinity;
  private warnedWhirls = new Set<object>();
  private lastStroke = { side: null as Side | null, time: -10 };
  private strokes = 0;
  private invulnerable = 0;
  private state: State = 'title';
  private firedWaves = new Set<WaveTrigger>();
  private waves: Wave[] = [];
  /** The rest of a set of waves still to come: when each is due (this.elapsed), and how it comes. */
  private waveSet: { at: number; from: 'east' | 'west' | 'north'; speed: number; strength: number }[] = [];
  private nextRandomWave = 0;
  private elapsed = 0;
  private roll = 0;
  private capsizeT = 0;
  private foam: { mesh: THREE.Mesh; life: number }[] = [];
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private shake = 0;
  private overlay: HTMLDivElement | null = null;
  private mode: 'sea' | 'island' | 'cave' = 'sea';
  /** The treasure quest from Ben's Island: rowing out to the crevice's cave, or home again after. */
  private quest: { stage: 'out' | 'home'; h: Gorge } | null = null;
  /** An excursion from the island (data/excursions.ts): rowing out to its islet, or home with the prize. */
  private trip: { ex: Excursion; stage: 'out' | 'home' } | null = null;
  /** The prize waiting on the islet, until you row up and take it. */
  private tripPrize: THREE.Object3D | null = null;
  private caveMode!: CaveMode;
  private isleMode: IslandMode;
  private fishing: Fishing | null = null;
  /** The Escape menu at sea and in the cave (the island has its own). */
  private menu: Menu | null = null;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, stencil: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(quality.pixelRatio());
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.62;
    document.getElementById('game')!.append(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(baseFov(), window.innerWidth / window.innerHeight, 0.3, 3000);
    this.scene.fog = new THREE.Fog(HORIZON, 180, 900);
    this.water.setFog(180, 900);

    this.skyDome = sky(this.scene, this.renderer, this.sunDir);
    this.skyDome.scale.setScalar(2000);
    this.skyDome.add(cloudLayer(this.water.uniforms));
    this.scene.add(this.cloudRing);
    this.tentacles.visible = false;
    this.rain.visible = false;
    this.scene.add(this.tentacles, this.rain, this.deep.group);
    this.hemi = new THREE.HemisphereLight(0xbcd6ee, 0x1d3a52, 0.6);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0dc, 3.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality.detail.shadow);
    this.sun.shadow.radius = 3;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -30;
    sc.right = sc.top = 30;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.water.mesh, this.boat.root);
    this.boat.onDip = (p, k) => this.bladeSplash(p, k);

    this.isleMode = new IslandMode(this.renderer, {
      sail: (id) => this.sailFromIsland(id),
      fishOut: (id) => this.fishAround(id),
      title: () => this.toTitle(),
      quest: () => this.startQuest(),
      log: () => this.openLog(),
      trip: (id) => this.startTrip(id),
    });
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.isleMode.resize();
      this.caveMode?.resize();
      this.renderer.setPixelRatio(quality.pixelRatio());
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      post(this.renderer).resize();
    });
    const applyDetail = () => {
      this.renderer.setPixelRatio(quality.pixelRatio());
      this.sun.shadow.mapSize.setScalar(quality.detail.shadow);
      this.isleMode.applyDetail();
      post(this.renderer).applyDetail();
    };
    applyDetail();
    quality.onChange = applyDetail;
    installFps();
    this.dayNight = new DayNight(this.scene, this.renderer, this.sun, this.hemi, this.skyDome as Sky, this.water, this.sunDir, 1400, this.cloudRing);
    this.lifeHost = {
      pos: this.pos,
      vel: this.vel,
      heading: () => this.heading,
      turn: (rad) => (this.heading += rad),
      // Creatures, ice, fire, wind and the rest can't get at you inside the crevice.
      sailing: () => this.state === 'sailing' && !this.inGorge(),
      hold: () => this.save.hold.length,
      lookout: () => this.outfit.lookout,
      hullSize: () => ({ half: this.boat.length / 2 / S, beam: this.boat.beam / 2 / S }),
      hit: (banner, tilt) => {
        if (this.invulnerable > 0 || this.state !== 'sailing') return;
        this.tilt += tilt;
        // Every hit, pirate shot and rams included, costs exactly one plank on any boat (stefanos).
        this.damage(1);
        if (this.hull > 0 && this.state === 'sailing') this.hud.showBanner(banner, 2200);
      },
      banner: (text, ms) => this.hud.showBanner(text, ms),
      splash: (at, k) => this.bladeSplash(at, k),
      shake: (k) => (this.shake = Math.max(this.shake, k)),
      sheltered: () => this.inGorge(),
      sunk: (big, by) => {
        const coin = big ? SAIL.plunder.big : SAIL.plunder.sloop;
        const what = big ? 'great pirate ship' : 'pirate sloop';
        if (by) {
          this.encHost.reward(coin, `The ${by} sank a ${what}! +${coin} coin from the wreckage`);
          this.logCloseCall(`The ${by} sank a ${what} for you`);
          return;
        }
        this.encHost.reward(coin, big ? `The great pirate ship is going down! +${coin} coin from the wreckage` : `Pirate sloop sunk! +${coin} coin from the wreckage`);
        this.logCloseCall(`Sank a ${what} with a broadside`);
      },
    };
    this.enc = new Encounters(this.scene);
    this.caveMode = new CaveMode(this.renderer);
    this.encHost = {
      life: this.lifeHost,
      reward: (coin, text) => {
        this.save = loadSave() ?? this.save;
        earn(this.save, coin);
        writeSave(this.save);
        audio.sfx('coin');
        this.hud.showBanner(text, 3200);
      },
      note: (what) => {
        this.save = loadSave() ?? this.save;
        const j = this.save.journal;
        if (what === 'ghost') j.ghostShips += 1;
        else if (what === 'serpentSeen') j.serpentsSeen += 1;
        else if (what === 'serpentSlain') j.serpentsSlain += 1;
        writeSave(this.save);
        if (what === 'serpentFled') this.logCloseCall('Outran a sea serpent');
        if (what === 'serpentSlain') this.logCloseCall('Slew a sea serpent with the harpoon');
      },
      hasHarpoon: () => this.save.gear.includes('harpoon'),
    };
    installCloud(() => this.hud.showBanner('You also played on another device. Go to the title screen to pick which voyage to keep.', 6000));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.state === 'title') this.checkOnlineSave();
    });
    installPlayer();
    this.bindInput();
    this.loadLeg(1);
    this.showTitle();
    this.renderer.setAnimationLoop(() => this.frame());
    (window as unknown as { game: Game }).game = this;
    (window as unknown as { quality: typeof quality }).quality = quality;
  }

  // ------------------------------------------------------------- setup

  private loadLeg(id: number, ex?: Excursion): void {
    for (const o of this.legObjects) this.scene.remove(o);
    this.legObjects = [];
    this.squids = [];
    // Wandering whirlpools and turning tides move their own hazard data: put it back first.
    for (const w of this.wanders) w.h.x = w.x;
    for (const t of this.tides) Object.assign(t.h, { dx: t.dx, dy: t.dy, strength: t.strength });
    this.wanders = [];
    this.tides = [];
    this.cliffLoot = [];
    this.adrift = [];
    this.fogAmt = 0;
    this.cells = [];
    this.inCell = false;
    this.deep.stop();
    this.deepDone = false;
    this.wreck = null;
    this.flotsam = [];
    this.rockFoam = [];
    this.sea = new SeaState();
    const base = LEGS.find((l) => l.id === id);
    if (!base) throw new Error(`No leg ${id}`);
    // An excursion lays its own hazards (and its islet) over the waters round the island.
    // Rocks that would sit on the islet's beach are cleared away.
    const clearOf = (hs: LegData['hazards']) =>
      hs.map((h) => (ex && h.kind === 'rocks' ? { ...h, rocks: h.rocks.filter((r) => Math.hypot(r.x - ex.target.x, r.y - ex.target.y) > r.r + ex.target.r + 60) } : h));
    // The excursion brings its own pirates and swordfish; the leg's own packs by the island stay
    // away, or they pile on top of the trip's (stefanos: the Admiral's Wreck was swarming).
    const ownLife = (h: LegData['hazards'][number]) => h.kind !== 'pirate' && h.kind !== 'swordfish';
    const leg: LegData = ex ? { ...base, hazards: [...clearOf(base.hazards.filter(ownLife)), { kind: 'islet', ...ex.target }, ...clearOf(ex.hazards)] } : base;
    this.leg = leg;
    this.tripPrize = null;
    const isle = ISLANDS.find((i) => i.id === leg.islandId);
    if (!isle) throw new Error(`No island ${leg.islandId}`);
    this.isle = isle;
    this.hud.setRoute(leg.from, isle.name);

    const add = (o: THREE.Object3D) => {
      this.scene.add(o);
      this.legObjects.push(o);
    };
    let seed = 1;
    for (let h of leg.hazards) {
      if (h.kind === 'rocks') {
        for (const r of h.rocks) {
          const m = h.spiky ? spikes(r.r * S * 1.2, seed++) : rock(r.r * S * 1.3, seed++);
          m.position.set(r.x * S, -0.2, r.y * S);
          const foam = m.getObjectByName('foam');
          if (foam) this.rockFoam.push(foam);
          add(m);
        }
      } else if (h.kind === 'gorge') {
        add(gorgeWalls(h));
      } else if (h.kind === 'islet') {
        const g = islet(h.r * S, h.look, seed++);
        g.position.set(h.x * S, 0, h.y * S);
        add(g);
        const foam = g.getObjectByName('foam');
        if (foam) this.rockFoam.push(foam);
        // The prize, on the shore facing the way you come in.
        if (ex && this.save.trips?.[ex.id] === undefined) {
          const prize = ex.giver === 'fisher' ? giantClam() : wedgedChest();
          prize.position.set(h.x * S, 0.4, (h.y - h.r * 0.7) * S);
          prize.scale.setScalar(ex.giver === 'fisher' ? 1 : 1.3);
          add(prize);
          this.tripPrize = prize;
        }
      } else if (h.kind === 'whirlpool') {
        const spec = { x: h.x * S, z: h.y * S, radius: h.radius * S * 0.95, depth: 3.2 };
        this.sea.whirls.push(spec);
        if (h.wander) this.wanders.push({ h, x: h.x, spec });
      } else if (h.kind === 'current') {
        const spec: BandSpec = { z0: h.y * S, z1: (h.y + h.height) * S, x0: (h.x0 ?? -1e5) * S, x1: (h.x1 ?? 1e5) * S, dx: h.dx, dz: h.dy, bend: h.bend ? { amp: h.bend.amp * S, len: h.bend.len * S, phase: h.bend.phase ?? 0 } : undefined };
        this.sea.bands.push(spec);
        if (h.tide) this.tides.push({ h, dx: h.dx, dy: h.dy, strength: h.strength, spec, sign: 1 });
      } else if (h.kind === 'stormcell') {
        // On the later legs every crossing brings its storm somewhere else, bigger or smaller.
        if (leg.randomStorms) {
          const speed = (6 + Math.random() * 8) * (Math.random() < 0.5 ? -1 : 1);
          h = { ...h, x: Math.random() * leg.width, y: Math.min(leg.height * (0.12 + Math.random() * 0.76), leg.start.y - CALM_WATER - h.radius * 0.6), radius: Math.round(h.radius * (0.55 + Math.random() * 0.9)), speed };
        }
        const art = stormCellArt(h.radius * S);
        add(art.g);
        this.cells.push({ h, x: h.x, y: h.y, dir: Math.sign(h.speed) || 1, heading: leg.randomStorms ? Math.random() * Math.PI * 2 : null, turn: 0, g: art.g, rain: art.rain, bolt: art.bolt, boltT: 0, nextBolt: 2, nextSwell: 3, warned: false });
      } else if (h.kind === 'cliff') {
        const wall = cliffWall((h.y1 - h.y0) * S, seed++);
        wall.position.set(h.x * S, 0, h.y0 * S);
        add(wall);
        if (!this.save.loot.includes(h.loot.id)) {
          const chest = wedgedChest();
          chest.position.set(h.loot.x * S + 1.2, 0.2, h.loot.y * S);
          chest.rotation.y = -Math.PI / 2;
          add(chest);
          this.cliffLoot.push({ h, chest });
        }
      } else if (h.kind === 'squid') {
        // A dark, slowly heaving patch of water marks where it lurks.
        const patch = new THREE.Mesh(new THREE.CircleGeometry(h.radius * S * 0.8, 40), new THREE.MeshBasicMaterial({ map: softDot(), color: 0x061018, transparent: true, opacity: 0.55, depthWrite: false }));
        patch.rotation.x = -Math.PI / 2;
        patch.position.set(h.x * S, 0.1, h.y * S);
        add(patch);
        this.squids.push({ h, patch, rest: 0 });
      }
    }
    for (const p of leg.pickups ?? []) {
      if (this.save.loot.includes(p.id)) continue;
      const g = adrift(p.kind);
      g.position.set(p.x * S, 0, p.y * S);
      add(g);
      this.adrift.push({ p, g });
    }
    if (leg.wreck) {
      const w = shipwreck();
      w.position.set(leg.wreck.x * S, 0, leg.wreck.y * S);
      w.rotation.set(0, 0.9, 0);
      add(w);
      this.wreck = { g: w, t: 0 };
      // Wreckage scattered between the ship and the rowboat, and drifting.
      for (let i = 0; i < 46; i++) {
        const m = flotsam(i % 4);
        const a = Math.random() * Math.PI * 2;
        const d = 8 + Math.random() * 60;
        const x = (leg.wreck.x + leg.start.x) * 0.5 * S + Math.cos(a) * d;
        const z = (leg.wreck.y + leg.start.y) * 0.5 * S + Math.sin(a) * d;
        m.rotation.y = Math.random() * Math.PI * 2;
        add(m);
        this.flotsam.push({ m, x, z, spin: (Math.random() - 0.5) * 0.2, vx: (Math.random() - 0.5) * 0.3, vz: (Math.random() - 0.5) * 0.3 });
      }
    }
    this.rockFoam.push(...this.life.load(leg, add));
    this.rockFoam.push(...this.north.load(leg, add));
    this.fire.load(leg, add, this.scene);
    this.wind.load(leg, add);
    this.hail.load(leg, add, this.scene);
    this.warm.load(leg, add);
    this.dolphins.load(leg, add);
    this.whalePods.load(leg, add);
    this.gulls.load(leg.width, add);
    this.setWeather(leg.weather ?? 'clear', leg.cold ?? false);
    this.islandGroup = island(isle);
    this.islandGroup.position.set(leg.island.x * S, 0, leg.island.y * S);
    this.seaTown = new SeaTown(isle);
    this.islandGroup.add(this.seaTown.root);
    add(this.islandGroup);
    this.resetToStart(false);
  }

  private bindInput(): void {
    const left = ['KeyA', 'ArrowLeft'];
    const right = ['KeyD', 'ArrowRight'];
    const burstKeys = ['ShiftLeft', 'ShiftRight'];
    // One tap of Shift starts a burst; it runs until the stamina bar is empty.
    window.addEventListener('keydown', (e) => {
      if (!e.repeat && this.mode === 'sea' && burstKeys.includes(e.code)) this.triggerBurst();
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyF') this.stopHammer(false);
      if (e.code === 'KeyS') this.stopHaul();
      if (left.includes(e.code)) this.held.left = null;
      if (right.includes(e.code)) this.held.right = null;
    });
    window.addEventListener('blur', () => (this.held = { left: null, right: null }));
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      // L opens the captain's log, at sea or ashore.
      if (e.code === 'KeyL' && this.state !== 'title' && !journalOpen() && !rosterOpen()) {
        this.openLog();
        return;
      }
      // C opens the crew roster, at sea or ashore.
      if (e.code === 'KeyC' && this.state !== 'title' && !journalOpen() && !rosterOpen()) {
        openRoster(loadSave() ?? this.save, this.overboard?.id, this.mode === 'island' ? (id) => this.isleMode.standDrink(id) : undefined);
        return;
      }
      // Escape opens the menu. A line in the water comes in first; the island has its own handler.
      if (e.code === 'Escape' && !this.fishing && ((this.mode === 'sea' && this.state === 'sailing') || (this.mode === 'cave' && !this.caveMode.leaving))) {
        this.openMenu();
        return;
      }
      if (this.mode !== 'sea') return;
      if (left.includes(e.code)) this.press('left');
      else if (right.includes(e.code)) this.press('right');
      else if ((e.code === 'KeyW' || e.code === 'ArrowUp') && this.state === 'sailing' && !this.fishing && this.hasSail()) this.toggleSails();
      else if (e.code === 'KeyG' && this.state === 'sailing' && this.boat.ship) this.fireGuns();
      else if (e.code === 'KeyJ' && this.state === 'sailing' && !this.fishing) this.startFishing();
      else if (e.code === 'KeyX' && this.state === 'sailing' && !this.fishing) this.throwBack();
      else if (e.code === 'KeyF' && this.state === 'sailing' && !this.fishing) this.startHammer();
      else if (e.code === 'KeyS' && this.state === 'sailing' && this.overboard) this.startHaul();
      else if (e.code === 'KeyT' && this.state === 'sailing') this.treatPenny();
      else if (e.code === 'KeyH' && this.state === 'sailing' && !this.fishing) {
        const msg = this.enc.throwHarpoon(this.encHost, this.boat.root.position);
        if (msg) this.hud.showBanner(msg, 1800);
      }
      else if ((e.code === 'Space' || e.code === 'Enter') && this.overlay) {
        (this.overlay.querySelector('button') as HTMLButtonElement | null)?.click();
      }
    });
    const press = (el: HTMLElement, side: Side) => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.classList.add('press');
        this.press(side);
      });
      const up = () => {
        el.classList.remove('press');
        this.held[side] = null;
      };
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, up);
    };
    const burst = this.hud.burstButton;
    burst.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      burst.classList.add('press');
      this.triggerBurst();
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
      burst.addEventListener(ev, () => burst.classList.remove('press'));
    }
    press(this.hud.oarLeft, 'left');
    press(this.hud.oarRight, 'right');
  }

  /** Bring down a newer save from another device, if there is one, and redraw the title. */
  private checkOnlineSave(): void {
    void checkPlayer(() => this.state === 'title', () => this.state === 'title' && this.drawTitle());
  }

  private showTitle(): void {
    this.state = 'title';
    this.hud.setVisible(false);
    this.drawTitle();
    this.checkOnlineSave();
  }

  private drawTitle(): void {
    this.overlay?.remove();
    this.save = loadSave() ?? freshSave();
    const reached = ISLANDS.find((i) => i.id === lastAshore(this.save));
    const sea = this.save.sea;
    const bound = sea && ISLANDS.find((i) => i.id === LEGS.find((l) => l.id === sea.leg)?.islandId);
    const go = bound ? 'Continue at sea' : reached ? `Continue at ${reached.name}` : 'Take up the oars';
    this.overlay = screen(`
      <div class="top"><h1>King Ben's Voyage</h1></div>
      <div class="bottom">
        <button class="go">${go}</button>
        ${reached || bound ? '<button class="new">New voyage</button>' : ''}
        ${bound ? `<p>${sea.outing ? 'Off' : 'Bound for'} ${bound.name}</p>` : ''}
        <p class="small">${isTouch ? 'Row: tap the LEFT and RIGHT oar buttons in turn. MENU saves and exits.' : 'Row: tap A and D (or Left and Right) in turn. Tap Shift to burst. Esc saves and exits.'}</p>
      </div>
    `);
    this.overlay.querySelector('.small')!.before(playerRow(() => this.state === 'title' && this.drawTitle()));
    this.overlay.querySelector('.bottom')!.append(fpsButton());
    this.overlay.querySelector('.go')!.addEventListener('click', async (e) => {
      const b = e.currentTarget as HTMLButtonElement;
      if (b.disabled) return;
      b.disabled = true;
      const ready = await playerReady();
      b.disabled = false;
      if (!ready || this.state !== 'title') return;
      // Read again: a newer save may just have come down from another device.
      const now = loadSave();
      if (now?.sea && this.resumeAtSea(now.sea)) return;
      const at = now ? lastAshore(now) : 0;
      if (at) this.enterIsland(at, false);
      else this.startSailing();
    });
    // Two taps: this wipes the voyage, online too.
    this.overlay.querySelector('.new')?.addEventListener('click', async (e) => {
      const b = e.currentTarget as HTMLButtonElement;
      if (!b.classList.contains('sure')) {
        b.classList.add('sure');
        b.textContent = 'Tap again to erase and start over';
        return;
      }
      if (!(await playerReady()) || this.state !== 'title') return;
      this.newVoyage();
      this.startSailing();
    });
  }

  /** Rebuild the boat for the current ship and crew, and set the crossing's stats. */
  private fitOut(): void {
    this.save = loadSave() ?? this.save;
    const ship = shipByGrade(this.save.shipGrade);
    // A hand in the water isn't aboard: not in the boat, not pulling an oar.
    const aboard = this.save.crew.filter((id) => id !== this.overboard?.id);
    const crew = aboard.map((id) => crewById(id)).filter((c) => c !== undefined);
    const key = `${ship.grade}|${aboard.join(',')}`;
    if (key !== this.outfit.key) {
      const old = this.boat;
      this.boat = new BoatModel({ grade: ship.grade, crew: crew.map((c) => ({ look: crewLook(c), rowing: c.stat === 'rowing', stat: c.stat })), dog: true });
      this.scene.remove(old.root);
      this.scene.add(this.boat.root);
      this.boat.onDip = (p, k) => this.bladeSplash(p, k);
    }
    // A sulking hand (low morale) sits there and doesn't pull their weight.
    const sulkers = crew.filter((c) => isSulking(this.save, c.id));
    const stats = crew.filter((c) => !sulkers.includes(c)).map((c) => c.stat);
    const count = (k: string) => stats.filter((x) => x === k).length;
    const { missing, speedMul, rowMul, sail } = driveOf(ship, stats);
    this.sulking = sulkText(this.save, aboard);
    this.outfit = {
      key,
      speedMul,
      rowMul,
      grade: ship.grade,
      gunners: count('gunner'),
      guns: ship.guns ?? 0,
      rowers: count('rowing'),
      lookout: stats.includes('lookout'),
      sail,
      helm: stats.includes('helm'),
      carpenters: count('carpenter'),
      turnMul: Math.max(0.6, 1 - 0.08 * missing),
      // Hands she hasn't got. A sulking one is aboard, so is reported as sulking, not missing (stefanos).
      short: shortHanded(ship, crew.map((c) => c.stat)),
    };
    this.maxHull = ship.hull;
    this.hud.setMaxHull(ship.hull);
    this.hud.setShip(this.boat.ship ? (ship.guns ?? 0) : null, !!ship.sailSpeed);
    const hired = this.save.crew.map((id) => crewById(id)?.stat).filter((k) => k !== undefined);
    this.hud.setTopSpeed(topSpeedPercent(ship, hired, stats, TUNE.strokeImpulse / (TUNE.goodRhythm[0] * TUNE.forwardDrag)));
  }

  /** `at`: carrying on from a save made at sea. */
  private startSailing(at?: SeaSpot): void {
    this.fitOut();
    // Carrying on from a save at sea is still the same trip, whichever kind it was.
    if (!this.save.sea) {
      noteMood(this.save);
      writeSave(this.save);
    }
    this.overlay?.remove();
    this.overlay = null;
    this.hud.setVisible(true);
    this.fleet.muster(afloat(this.save.escorts), this.leg);
    this.resetToStart(false);
    this.setAdriftLetter(at);
    this.rollEncounters();
    this.state = 'sailing';
    const ship = shipByGrade(this.save.shipGrade);
    if (this.sulking) {
      // After the short-handed banner, if there is one.
      const wait = this.outfit.short ? 4200 : 300;
      window.setTimeout(() => {
        if (this.state === 'sailing') this.hud.showBanner(`${this.sulking}. A round at a tavern would help.`, 3600);
      }, this.leg.wreck ? wait + 3000 : wait);
    }
    if (this.outfit.short) {
      window.setTimeout(() => {
        if (this.state === 'sailing') this.hud.showBanner(`Short-handed: the ${ship.name} wants ${this.outfit.short}. Slow going.`, 3600);
      }, this.leg.wreck ? 3400 : 300);
    }
  }

  /**
   * Message trades (stefanos): most crossings, a bottle with a letter from island folk
   * floats somewhere along the way. A save at sea keeps it where it is; otherwise a new
   * one may drift by next time.
   */
  private setAdriftLetter(at?: SeaSpot): void {
    for (const a of this.adrift.filter((x) => x.p.letter)) {
      this.scene.remove(a.g);
      this.adrift = this.adrift.filter((x) => x !== a);
    }
    if (at ? !at.letter : this.homeWaters || this.leg.wreck || Math.random() > 0.7) return;
    const span = this.leg.start.y - this.leg.island.y;
    const p: Pickup = { id: 'letter', kind: 'bottle', letter: true, x: 200 + Math.random() * (this.leg.width - 400), y: this.leg.start.y - span * (0.2 + Math.random() * 0.55), ...at?.letter };
    const g = adrift('bottle');
    g.position.set(p.x * S, 0, p.y * S);
    this.scene.add(g);
    this.legObjects.push(g);
    this.adrift.push({ p, g });
  }

  /** The crossing's chance encounters: as the forecaster foretold them, or rolled now. */
  private rollEncounters(): void {
    if (this.trip?.ex.serpent && this.trip.stage === 'out') {
      const t = this.trip.ex.target;
      return this.enc.plan(this.leg, null, { x: t.x, y: t.y, r: this.trip.ex.serpent });
    }
    if (this.homeWaters) return this.enc.plan(this.leg, null);
    this.save = loadSave() ?? this.save;
    const omens = this.save.omens?.leg === this.leg.id ? this.save.omens : rollOmens(this.leg);
    // An omen told before a leg lost its serpent can't bring one back.
    if (serpentChance(this.leg) === 0) omens.serpent = false;
    delete this.save.omens;
    writeSave(this.save);
    this.enc.plan(this.leg, omens);
  }

  private resetToStart(washedBack: boolean): void {
    this.enc?.reset();
    // Whoever went over the side is fished out with the rest of you (the crew is never lost at sea).
    if (this.overboard) this.clearOverboard();
    this.rogueHits = 0;
    const from = this.homeWaters ?? this.leg.start;
    this.pos.set(from.x, from.y);
    this.vel.set(0, 0);
    // Rowing out from an island you face out to sea, the island at your back.
    this.heading = this.homeWaters ? Math.PI : 0;
    this.spin = 0;
    this.stamina = 100;
    this.exhausted = false;
    this.bursting = false;
    this.tilt = 0;
    // Every trip starts with a sound hull, and so does a retry after sinking (stefanos).
    // Only a save made at sea keeps its damage: see resumeAtSea.
    this.hull = this.maxHull;
    this.savedHull = -1;
    // You start under sail, unless you only came out to fish.
    this.sailsSet = !this.homeWaters || !!this.trip || !!this.quest;
    this.wheel = 0;
    this.held = { left: null, right: null };
    this.loading = 0;
    this.toldGuns = false;
    this.patches = this.outfit.carpenters * 2;
    this.patchAt = Infinity;
    this.warnedWhirls.clear();
    this.releaseSquid();
    this.deepAttackAt = Infinity;
    this.life.reset();
    this.north.reset();
    this.fire.reset();
    this.wind.reset();
    this.hail.reset();
    this.warm.reset();
    this.dolphins.reset();
    this.whalePods.reset();
    this.gulls.reset();
    this.rough = null;
    for (const q of this.squids) q.rest = 0;
    if (this.deep.active) {
      this.deep.stop();
      this.deepDone = false;
    }
    this.invulnerable = 1.5;
    this.waves = [];
    this.waveSet = [];
    this.sea.swells = [];
    this.firedWaves.clear();
    // Fishing off an island: the crossing's set-piece waves don't come for you.
    if (this.homeWaters) for (const h of this.leg.hazards) if (h.kind === 'wave') this.firedWaves.add(h);
    this.capsizeT = 0;
    this.boat.body.rotation.set(0, 0, 0);
    this.scheduleRandomWave();
    this.snapCamera();
    if (this.lifeHost) this.fleet.place(this.fleetHost());
    if (washedBack) this.hud.showBanner('Washed back to where you set out', 2400);
    else if (this.homeWaters) this.hud.showBanner(`Fishing off ${this.isle.name}. J to cast`, 3600);
    else if (this.leg.wreck) this.hud.showBanner('Your ship is going down. Row for home!', 3200);
  }

  /**
   * Calm water (stefanos): the first stretch of every crossing, and the sea round an
   * island you rowed out from to fish, get no random swells and no roaming storms.
   */
  private inCalm(x = this.pos.x, y = this.pos.y): boolean {
    if (this.homeWaters && Math.hypot(x - this.homeWaters.x, y - this.homeWaters.y) < CALM_WATER) return true;
    return this.leg.start.y - y < CALM_WATER && !this.homeWaters;
  }

  private scheduleRandomWave(): void {
    const [lo, hi] = this.leg.randomWaveEvery;
    this.nextRandomWave = lo > 0 ? this.elapsed + lo + Math.random() * (hi - lo) : Infinity;
  }

  // ------------------------------------------------------------- rowing

  /** F with a hammer from the tackle shop: hold it 2 seconds to patch a plank yourself (stefanos). */
  private startHammer(): void {
    this.save = loadSave() ?? this.save;
    if (!this.save.gear.includes('hammer')) {
      this.hud.showBanner('You need a hammer and nails. The tackle shop sells them', 2200);
      return;
    }
    if (this.hull >= this.maxHull) {
      this.hud.showBanner('The hull is sound', 1400);
      return;
    }
    this.hammering = true;
    this.hammerT = 0;
    this.hammerTick = 0;
    this.hud.showBanner(`Hammering... hold ${PATCH_KEY} for 2 seconds`, 1600);
  }

  private stopHammer(done: boolean): void {
    if (!this.hammering) return;
    this.hammering = false;
    if (!done && this.hammerT > 0.5) this.hud.showBanner(`Patch not finished. Hold ${PATCH_KEY} for the full 2 seconds`, 1800);
    this.hammerT = 0;
  }

  private tickHammer(dt: number): void {
    if (!this.hammering) return;
    if (this.state !== 'sailing' || this.fishing) return this.stopHammer(false);
    this.hammerT += dt;
    this.hammerTick -= dt;
    if (this.hammerTick <= 0) {
      this.hammerTick = 0.7;
      audio.sfx('rockHit');
      const left = Math.ceil(2 - this.hammerT);
      if (left > 0) this.hud.showBanner(`Hammering a patch... ${left}s`, 900);
    }
    if (this.hammerT >= 2) {
      this.hull = Math.min(this.maxHull, this.hull + 1);
      this.hud.showBanner(`Plank patched! Hull ${this.hull}/${this.maxHull}${this.hull < this.maxHull ? `. Keep holding ${PATCH_KEY} for another` : ''}`, 2200);
      this.hammerT = 0;
      if (this.hull >= this.maxHull) this.stopHammer(true);
    }
  }

  // ------------------------------------------------------------- man overboard

  /** A rogue wave washes one of the crew over the side, downwave of the boat. */
  private throwOverboard(dx: number, dy: number): void {
    if (this.overboard || this.state !== 'sailing') return;
    this.save = loadSave() ?? this.save;
    const crew = this.save.crew.map((id) => crewById(id)).filter((c) => c !== undefined);
    if (!crew.length) return;
    const c = crew[Math.floor(Math.random() * crew.length)];
    const p = new Person(crewLook(c));
    p.setRest('talk');
    this.scene.add(p.root);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 2.4, 32), new THREE.MeshBasicMaterial({ map: softDot(), color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    this.scene.add(ring);
    // Over the gunwale on one side, carried a little way downwave.
    const side = Math.random() < 0.5 ? -1 : 1;
    const ax = Math.cos(this.heading) * side;
    const ay = Math.sin(this.heading) * side;
    const x = THREE.MathUtils.clamp(this.pos.x + ax * 45 + dx * 20, 40, this.leg.width - 40);
    const y = this.pos.y + ay * 45 + dy * 20;
    this.overboard = { id: c.id, name: c.name, p, ring, x, y };
    this.fishing?.finish({ fish: null, cancelled: true });
    this.stopHammer(false);
    this.fitOut();
    this.splash(16);
    audio.sfx('waveHit', { strength: 1 });
    window.setTimeout(() => {
      if (this.overboard?.id === c.id) this.hud.showBanner(isTouch ? `${c.name} overboard! Row close, hold HAUL IN` : `${c.name} went overboard! Row close, hold S for 3 s`, 3600);
    }, 1400);
    if (isTouch) {
      this.haulBtn = keyButton('KeyS', 'HAUL<br/>IN', 'haulb');
      document.getElementById('hud')?.append(this.haulBtn);
    }
  }

  private startHaul(): void {
    if (!this.overboard || this.fishing) return;
    this.hauling = true;
    this.haulT = 0;
    this.haulTick = 0;
  }

  private stopHaul(): void {
    if (!this.hauling) return;
    this.hauling = false;
    if (this.overboard && this.haulT > 0.4) this.hud.showBanner(`Keep hold! It takes 3 seconds to haul ${this.overboard.name} in`, 1800);
    this.haulT = 0;
  }

  private tickHaul(dt: number): void {
    const o = this.overboard;
    if (!o || !this.hauling) return;
    if (this.state !== 'sailing') return this.stopHaul();
    this.haulTick -= dt;
    const d = Math.hypot(o.x - this.pos.x, o.y - this.pos.y);
    if (d > HAUL_REACH) {
      this.haulT = 0;
      if (this.haulTick <= 0) {
        this.haulTick = 1.2;
        this.hud.showBanner(`${o.name} is out of reach. Row closer (they're on the chart)`, 1300);
      }
      return;
    }
    this.haulT += dt;
    if (this.haulTick <= 0) {
      this.haulTick = 0.9;
      this.hud.showBanner(`Hauling ${o.name} aboard... ${Math.max(1, Math.ceil(HAUL_TIME - this.haulT))}s`, 1000);
    }
    if (this.haulT >= HAUL_TIME) {
      const name = o.name;
      this.hauling = false;
      this.haulT = 0;
      this.clearOverboard();
      this.fitOut();
      this.hud.showBanner(`${name} is back aboard, soaked but alive`, 2400);
      this.save = loadSave() ?? this.save;
      this.save.journal.overboard += 1;
      writeSave(this.save);
      this.logCloseCall(`Hauled ${name} back aboard after a rogue wave`);
      audio.sfx('catch');
    }
  }

  /** Take the swimmer out of the sea (hauled in, or the crossing ended). */
  private clearOverboard(): void {
    const o = this.overboard;
    if (!o) return;
    this.scene.remove(o.p.root, o.ring);
    o.ring.geometry.dispose();
    this.overboard = null;
    this.hauling = false;
    this.haulBtn?.remove();
    this.haulBtn = null;
  }

  /** The swimmer bobs chest-deep in the swell, waving, turned towards the boat. */
  private drawSwimmer(dt: number): void {
    const o = this.overboard;
    if (!o) return;
    const x = o.x * S;
    const z = o.y * S;
    const y = waveHeight(x, z, this.elapsed, this.sea);
    o.p.root.position.set(x, y - 0.95, z);
    o.p.root.rotation.y = Math.atan2(this.pos.x - o.x, this.pos.y - o.y);
    o.p.update(dt, false);
    o.ring.position.set(x, y + 0.08, z);
    o.ring.rotation.z += dt * 0.6;
    (o.ring.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.25 * Math.sin(this.elapsed * 4);
  }

  /** Which way the crossing (or trip) wants you to go, rad clockwise from north. */
  /** A side key or button goes down: one pull of the oars, and (on a ship, if held) the wheel. */
  private press(side: Side): void {
    this.held[side] = this.elapsed;
    this.stroke(side);
  }

  /** W on a boat with a sail: let it down to drive her, or haul it up. */
  private toggleSails(): void {
    if (this.outfit.sail <= 0) {
      this.hud.showBanner('No sailor aboard to work the sails. Pull the oars!', 2200);
      return;
    }
    this.sailsSet = !this.sailsSet;
    this.hud.showBanner(this.sailsSet ? 'Sails down!' : 'Sails up. Only the oars move you now', 1500);
    audio.sfx('select');
  }

  /** G on an armed ship: a broadside at the nearest pirate off your beam, or both sides at the empty sea. */
  private fireGuns(): void {
    if (!this.outfit.guns) {
      this.hud.showBanner('She carries no guns', 1400);
      return;
    }
    if (this.loading > 0) return;
    this.loading = 1;
    const at = this.life.target(this.pos.x, this.pos.y, this.heading);
    const aim = this.outfit.gunners ? Math.max(0.6, 0.85 - 0.08 * this.outfit.gunners) : 1.1;
    const sides: Side[] = at?.bears ? [at.side] : ['left', 'right'];
    let guns = 0;
    for (const side of sides) {
      const sgn = side === 'left' ? -1 : 1;
      const muzzles = this.boat.fire(side);
      guns += muzzles.length;
      if (at?.bears) this.life.broadside(muzzles, at, aim);
      else this.life.volley(muzzles, sgn * Math.cos(this.heading), sgn * Math.sin(this.heading), aim);
      muzzles.forEach((_, i) => i < 4 && window.setTimeout(() => audio.sfx('cannon', { pan: sgn * 0.4, strength: 0.8 }), i * 95));
      // The whole ship rolls back from the blow (two sides at once cancel out).
      this.roll += sgn * 0.03 * Math.sqrt(muzzles.length);
    }
    this.shake = Math.max(this.shake, 0.25 + guns * 0.05);
    if (at && !at.bears) this.hud.showBanner('Turn your side to the pirates to aim at them', 1600);
  }

  private hasSail(): boolean {
    return !!shipByGrade(this.outfit.grade).sailSpeed;
  }

  /** Sails down and drawing? Not while you fish, haul a man in or a squid has hold of you. */
  private underSail(): boolean {
    return this.sailsSet && this.outfit.sail > 0 && !this.fishing && !this.grab && !this.hauling;
  }

  /** Sails down push her the way she points, whatever the weather. */
  private tickSail(dt: number, fwdX: number, fwdY: number): void {
    const set = this.underSail();
    this.boat.setSail(set);
    if (set) {
      const push = this.outfit.sail * TUNE.forwardDrag * (1 - this.north.kelpAt(this.pos.x, this.pos.y) * 0.4) * dt;
      this.vel.x += fwdX * push;
      this.vel.y += fwdY * push;
    }
    this.hud.setSails(this.outfit.sail <= 0 ? 'No sailor' : this.sailsSet ? 'Down' : 'Up', set);
  }

  /** Wheel and guns on a big ship. */
  private tickShip(dt: number, along: number): void {
    const ship = this.boat.ship!;
    const lying = !!this.fishing || !!this.grab || this.hauling;
    if (lying) this.vel.multiplyScalar(Math.exp(-0.9 * dt)); // hove to
    // The wheel answers a held side; the rudder needs way on her to bite.
    const over = (s: Side): number => (this.held[s] !== null && this.elapsed - this.held[s]! > SAIL.hold ? 1 : 0);
    const want = lying ? 0 : over('right') - over('left');
    this.wheel += (want - this.wheel) * (1 - Math.exp(-4 * dt));
    const bite = 0.4 + 0.6 * Math.min(1, Math.abs(along) / 16);
    this.spin += this.wheel * SAIL.turn[ship.grade] * TUNE.spinDrag * bite * (this.outfit.helm ? 1.2 : 1) * this.outfit.turnMul * dt;
    this.loading = Math.max(0, this.loading - dt / Math.max(SAIL.reloadMin, SAIL.reload - SAIL.gunner * this.outfit.gunners));
    const target = this.outfit.guns ? this.life.target(this.pos.x, this.pos.y, this.heading) : null;
    if (target?.bears && !this.toldGuns) {
      this.toldGuns = true;
      this.hud.showBanner(isTouch ? 'Pirates off your side. Tap FIRE for a broadside!' : 'Pirates off your side. Press G for a broadside!', 2800);
    }
    this.hud.setGuns(1 - this.loading, !!target);
    // For show: a breeze on the quarter that wanders a little, so the yards swing and the flags stream.
    const set = this.underSail() ? 1 : 0;
    Object.assign(this.boat.trim, { set, fill: 1, wind: 0.5 + 0.3 * Math.sin(this.elapsed * 0.07), wheel: this.wheel });
  }

  private stroke(side: Side): void {
    if (this.state !== 'sailing' || this.fishing || this.hammering || this.hauling) return;
    if (this.grab) {
      // Every stroke tugs against the tentacles; six good ones break free.
      this.grab.strokes += 1;
      this.shake = 0.3;
      if (this.grab.strokes >= 6) {
        this.hud.showBanner('You broke free!', 1600);
        this.logCloseCall('Tore free of a giant squid\'s grip');
        this.grab.sq.rest = 10;
        this.releaseSquid();
        this.vel.x += Math.sin(this.heading) * 30 * PACE;
        this.vel.y += -Math.cos(this.heading) * 30 * PACE;
      }
    }
    const now = this.elapsed;
    const gap = now - this.lastStroke.time;
    const alternate = this.lastStroke.side !== null && this.lastStroke.side !== side;

    let quality: number;
    if (alternate && gap >= TUNE.goodRhythm[0] && gap <= TUNE.goodRhythm[1]) quality = 1;
    else if (alternate && gap < TUNE.goodRhythm[0]) quality = 0.4;
    else if (gap > TUNE.goodRhythm[1]) quality = 0.75;
    else quality = 0.35;

    // Rowing never tires you; a burst makes each stroke much stronger.
    const tired = this.burstOn ? TUNE.burstThrust : 1;
    if (this.burstOn) this.splash(4);
    // A bigger boat glides faster, and every hired rower pulls with you.
    // In kelp the blades foul in the weed: a burst tears through it better.
    const weed = this.north.kelpAt(this.pos.x, this.pos.y) * (this.burstOn ? 0.25 : 0.45);
    this.north.stroke(this.pos.x, this.pos.y);
    // Under sail the oars only add to the push; with the sails up they do it all.
    const ship = this.boat.ship;
    const share = !this.underSail() ? 1 : this.burstOn ? SAIL.oarsBurst : OARS_UNDER_SAIL;
    const thrust = TUNE.strokeImpulse * quality * tired * share * this.outfit.speedMul * this.outfit.rowMul * (1 - weed);
    this.vel.x += Math.sin(this.heading) * thrust;
    this.vel.y += -Math.cos(this.heading) * thrust;

    const dir = side === 'left' ? -1 : 1;
    // A helmsman holds her straight; a short-handed boat answers sluggishly.
    const turn = (quality === 1 ? TUNE.wobblePerStroke * (this.outfit.helm ? 0.5 : 1) : TUNE.turnPerStroke) * this.outfit.turnMul * (ship ? SAIL.tapTurn : 1);
    this.spin += dir * turn;
    this.boat.stroke(side);
    audio.sfx(quality > 0.5 ? 'oar' : 'oarWeak', { pan: side === 'left' ? -0.35 : 0.35 });
    this.lastStroke = { side, time: now };
    this.strokes++;
    if (this.strokes === 12) this.hud.hint.style.opacity = '0';
  }

  // ------------------------------------------------------------- loop

  private frame(): void {
    // Before drawing, so a change of detail never leaves a blank frame.
    const now = performance.now();
    quality.frame(now, this.mode === 'sea' ? `sea ${this.leg.id}` : this.mode);
    countFrame(now);
    this.clock.update();
    // The world holds still while the captain's log or the menu is open.
    const dt = journalOpen() || rosterOpen() || this.menu || playerOpen() ? 0 : Math.min(this.clock.getDelta(), 0.05);
    this.updateAudio();
    if (this.mode === 'island') {
      this.isleMode.update(dt);
      this.isleMode.render();
      return;
    }
    if (this.mode === 'cave') {
      this.caveMode.update(dt);
      if (this.mode === 'cave') this.caveMode.render();
      return;
    }
    this.elapsed += dt;
    this.fishing?.update(dt);
    if (this.state === 'sailing') this.simulate(dt);
    else if (this.state === 'landing') {
      this.vel.multiplyScalar(Math.exp(-2 * dt));
      this.pos.addScaledVector(this.vel, dt);
    } else if (this.state === 'title') {
      this.heading = Math.sin(this.elapsed * 0.2) * 0.2;
    }
    this.updateWaves(dt);
    this.syncBoat(dt);
    this.updateCamera(dt);
    this.updateWorld(dt);
    if (this.state !== 'title') {
      const qt = this.questTarget();
      const target = qt ?? this.islandTarget();
      const total = qt ? qt.total : Math.hypot(this.leg.start.x - target.x, this.leg.start.y - target.y);
      const left = qt ? qt.left : Math.hypot(this.pos.x - target.x, this.pos.y - target.y);
      const bearing = Math.atan2(target.x - this.pos.x, -(target.y - this.pos.y));
      hideIdleControls(this.hud.root, this.save);
      this.hud.setKnots(this.knots());
      this.hud.update({
        stamina: this.stamina,
        tilt: this.tilt,
        hull: this.hull,
        coin: this.save.coin,
        progress: Math.max(0, Math.min(1, 1 - left / total)),
        metres: left * 0.5,
        compass: bearing - this.heading,
        exhausted: this.exhausted,
        bursting: this.burstOn,
        hold: `${this.save.hold.length}/${shipByGrade(this.save.shipGrade).hold}`,
      });
      this.hud.setQuest(this.enc.note(this.pos));
      this.hud.chart.draw(
        {
          x: this.pos.x,
          y: this.pos.y,
          heading: this.heading,
          home: bearing,
          leg: this.leg,
          cells: [...this.cells.map((c) => ({ x: c.x, y: c.y, radius: c.h.radius })), ...this.hail.marks().storms],
          loot: [...this.cliffLoot.map((c) => c.h.loot), ...(this.trip?.stage === 'out' ? [this.trip.ex.target] : [])],
          adrift: this.adrift.map((a) => a.p),
          islandName: this.quest?.stage === 'out' ? "the Devil's Crevice" : this.trip?.stage === 'out' ? this.trip.ex.place : this.isle.name,
          far: this.save.lighthouse === this.leg.id,
          life: this.life.marks(),
          fleet: this.fleet.marks(),
          north: this.north.marks(),
          fire: this.fire.marks(),
          wind: this.wind.marks(),
          warm: this.warm.marks(),
          dolphins: this.dolphins.marks(),
          whalePods: this.whalePods.marks(),
          gulls: this.gulls.marks(),
          swimmer: this.overboard ? { x: this.overboard.x, y: this.overboard.y } : undefined,
          omens: this.enc.marks(),
        },
        this.elapsed,
      );
    }
    this.seaTown?.update(this.elapsed, this.camera.position, (this.scene.fog as THREE.Fog).far, this.fogAmt);
    this.skyDome.position.copy(this.camera.position);
    // Night falls over whatever the weather is doing; a lantern hangs over the boat.
    const lamp = this.boat.lampAt();
    this.boat.ship?.setNight(1 - daylight().day);
    this.dayNight.apply(this.camera, this.state === 'title' ? null : lamp, this.storm);
    post(this.renderer).setMood(Math.max(this.storm ? 1 : 0, this.hail.depth() * 0.8), 1 - daylight().day);
    post(this.renderer).render(this.scene, this.camera);
    this.dayNight.restore();
  }

  /**
   * The speedometer: how fast she really moves over the sea bed, currents and all. True to the
   * game's scale she'd do 60 knots, so it reads a tenth of that, as a ship of 1400 might.
   */
  private knots(): number {
    const log = this.speedLog;
    const dt = this.elapsed - log.t;
    if (dt > 0) {
      const v = Math.hypot(this.pos.x - log.x, this.pos.y - log.y) / dt;
      // A leap is a new crossing or being washed back, not sailing. Oar strokes are evened out.
      if (v < 600) log.v += (v - log.v) * (1 - Math.exp(-dt / 0.5));
      else log.v = 0;
      Object.assign(log, { t: this.elapsed, x: this.pos.x, y: this.pos.y });
    }
    return log.v / 10;
  }

  private simulate(dt: number): void {
    const leg = this.leg;
    this.moveTidesAndWhirls();
    const fwdX = Math.sin(this.heading);
    const fwdY = -Math.cos(this.heading);

    // Keel: water resists sideways motion much more than forward motion.
    const along = this.vel.x * fwdX + this.vel.y * fwdY;
    const sideX = this.vel.x - along * fwdX;
    const sideY = this.vel.y - along * fwdY;
    const a = along * Math.exp(-TUNE.forwardDrag * dt);
    const s = Math.exp(-TUNE.sideDrag * dt);
    this.vel.set(a * fwdX + sideX * s, a * fwdY + sideY * s);
    this.spin *= Math.exp(-TUNE.spinDrag * dt);
    this.heading += this.spin * dt;

    // Burst: hold the key to spend stamina on a surge of speed; it refills when you let go.
    if (this.burstOn) {
      this.stamina = Math.max(0, this.stamina - TUNE.burstDrain * Math.max(0.4, 1 - 0.15 * this.outfit.rowers) * dt);
      if (this.stamina <= 0) {
        this.exhausted = true;
        this.bursting = false;
        this.hud.showBanner('Burst spent', 1200);
        audio.sfx('breath');
      }
    } else {
      this.bursting = false;
      this.stamina = Math.min(100, this.stamina + TUNE.staminaRegen * dt);
      if (this.exhausted && this.stamina >= TUNE.recoverAt) this.exhausted = false;
    }
    this.tilt = Math.max(0, this.tilt - TUNE.tiltDecay * dt);
    this.invulnerable = Math.max(0, this.invulnerable - dt);

    if (this.hasSail()) this.tickSail(dt, fwdX, fwdY);
    if (this.boat.ship) this.tickShip(dt, a);
    this.tickHammer(dt);
    this.tickHaul(dt);
    if (this.hull !== this.savedHull && this.hull > 0) {
      this.savedHull = this.hull;
      const sv = loadSave() ?? this.save;
      if (this.hull >= this.maxHull) delete sv.hull;
      else sv.hull = this.hull;
      writeSave(sv);
      this.save = sv;
    }
    // The carpenter patches a sprung plank a few seconds after it goes.
    if (this.elapsed > this.patchAt) {
      this.patchAt = Infinity;
      if (this.hull < this.maxHull && this.patches > 0) {
        this.patches--;
        this.hull++;
        audio.sfx('dig');
        this.hud.showBanner(`Your carpenter patched the hull (+1). ${this.patches} patch${this.patches === 1 ? '' : 'es'} left this crossing`, 2400);
        if (this.hull < this.maxHull && this.patches > 0) this.patchAt = this.elapsed + 8;
      }
    }

    // Between the crevice cliffs nothing from the open sea reaches you except swells
    // running up the channel from behind (stefanos).
    const sheltered = this.inGorge();
    for (const h of leg.hazards) {
      if (sheltered && h.kind !== 'gorge' && h.kind !== 'rocks' && h.kind !== 'wave' && !(h.kind === 'current' && h.gorgeTide)) continue;
      if (h.kind === 'current') {
        // The water itself moves, so the boat drifts with it whichever way it points.
        // A curved band snakes north and south; its water follows the bend.
        const by = this.pos.y - currentOffset(h, this.pos.x);
        if (by >= h.y && by <= h.y + h.height && this.pos.x >= (h.x0 ?? -Infinity) && this.pos.x <= (h.x1 ?? Infinity)) {
          const hold = this.outfit.helm ? 0.7 : 1;
          const f = currentFlow(h, this.pos.x);
          this.pos.x += f.fx * h.strength * hold * dt;
          this.pos.y += f.fy * h.strength * hold * dt;
          if (!this.warnedWhirls.has(h)) {
            this.warnedWhirls.add(h);
            this.hud.showBanner(h.dy > 0.5 ? 'Strong current against you! Burst through or row round it.' : 'A current is sweeping you sideways!', 2600);
          }
        }
      } else if (h.kind === 'roughsea') {
        const inside = this.pos.y >= h.y0 && this.pos.y <= h.y1;
        if (inside && this.rough?.h !== h) {
          this.rough = { h, next: this.elapsed + 2.5 };
          const grade = shipByGrade(this.save.shipGrade).grade;
          this.hud.showBanner(grade >= h.rating ? 'Heavy seas! She is big enough to ride them. Meet them bow-on.' : 'Heavy seas! Too much for a boat this small. Every swell may swamp her.', 3200);
        } else if (!inside && this.rough?.h === h) this.rough = null;
        if (inside && this.rough && this.elapsed > this.rough.next && this.waves.length < 2) {
          this.rough.next = this.elapsed + h.every[0] + Math.random() * (h.every[1] - h.every[0]);
          const from = Math.random() < 0.7 ? 'north' : Math.random() < 0.5 ? 'east' : 'west';
          this.spawnWave(from, 70, 1.5, h.rating);
        }
      } else if (h.kind === 'gorge') {
        this.bumpGorge(h);
      } else if (h.kind === 'cliff') {
        if (this.pos.y >= h.y0 && this.pos.y <= h.y1) {
          const face = h.x - 8;
          if (this.pos.x > face) {
            this.pos.x = face;
            if (this.vel.x > 0) this.vel.x *= -0.6;
            if (this.invulnerable <= 0) {
              this.damage(1);
              if (this.hull > 0) this.hud.showBanner('Smashed into the cliff!', 1600);
            }
          }
        }
        const loot = this.cliffLoot.find((c) => c.h === h);
        if (loot && Math.hypot(h.loot.x - this.pos.x, h.loot.y - this.pos.y) < 34) this.takeCliffLoot(loot);
      } else if (h.kind === 'whirlpool') {
        const dx = h.x - this.pos.x;
        const dy = h.y - this.pos.y;
        const d = Math.hypot(dx, dy);
        if (this.outfit.lookout && d < h.radius + 380 && !this.warnedWhirls.has(h)) {
          this.warnedWhirls.add(h);
          const rel = Math.atan2(dx, -dy) - this.heading;
          const side = Math.sin(rel) > 0 ? 'right' : 'left';
          this.hud.showBanner(`Lookout: whirlpool ahead, ${side}!`, 2600);
        }
        if (d < h.core) return this.capsize('The whirlpool took you under');
        // It tugs a little before the foam, hard at the rim, and hauls you down near the eye (stefanos).
        const strength = whirlPull(h, d);
        if (strength > 0) {
          const k = Math.max(0, 1 - d / h.radius);
          const pull = h.pull * PACE * WHIRL_UNIT * strength;
          // The swirl dies away in the eye, or it would fling the boat round and round it.
          const swirl = pull * 0.6 * k * Math.min(1, d / (h.radius * 0.32));
          this.vel.x += (dx / d) * pull * dt - (dy / d) * swirl * dt;
          this.vel.y += (dy / d) * pull * dt + (dx / d) * swirl * dt;
          this.tilt += 28 * k * dt;
        }
      } else if (h.kind === 'rocks') {
        for (const r of h.rocks) this.bumpRock(r);
      } else if (h.kind === 'islet') {
        // Run up on the sand: it stops you, it doesn't hole you.
        this.bumpRock({ x: h.x, y: h.y, r: h.r / 1.25 }, false);
      } else if (h.kind === 'squid') {
        const sq = this.squids.find((q) => q.h === h);
        if (!sq) continue;
        sq.rest = Math.max(0, sq.rest - dt);
        const d = Math.hypot(h.x - this.pos.x, h.y - this.pos.y);
        if (this.outfit.lookout && d < h.radius + 320 && !this.warnedWhirls.has(h)) {
          this.warnedWhirls.add(h);
          this.hud.showBanner('Lookout: something big under that dark water!', 2600);
        }
        if (!this.grab && sq.rest <= 0 && d < h.radius && this.useCharm('krakentooth', 'The kraken\'s tooth made a giant squid let go of the boat.')) {
          sq.rest = 8;
          this.hud.showBanner('The kraken\'s tooth burns cold: the squid lets go and sinks away!', 2800);
        } else if (!this.grab && sq.rest <= 0 && d < h.radius) {
          this.grab = { sq, strokes: 0, t: 0 };
          this.tentacles.visible = true;
          this.hud.showBanner('A squid has the boat! Row hard to break free!', 2400);
          this.shake = 0.8;
        }
      } else if (h.kind === 'wave') {
        if (!this.firedWaves.has(h) && this.pos.y < h.triggerY + (this.outfit.lookout ? 260 : 0)) {
          this.firedWaves.add(h);
          this.spawnWave(h.from, h.speed, h.strength ?? 1, undefined, h.far, h.planks);
          this.queueSet(h.from, h.speed, h.strength ?? 1, (h.count ?? 1) - 1, h.gap ?? 3.5);
        }
      }
    }

    // The whole sea heaves in heavy weather.
    this.sea.calm += ((this.rough ? 2.1 : 1) - this.sea.calm) * (1 - Math.exp(-0.6 * dt));

    // Siren rocks are solid too.
    for (const r of this.life.rocks()) this.bumpRock(r);
    // Ice is as hard as rock, and it drifts.
    for (const r of this.north.rocks()) this.bumpRock({ x: r.x, y: r.y, r: r.r / 1.25 });
    // Kelp drags at the hull.
    const kelp = this.north.kelpAt(this.pos.x, this.pos.y);
    if (kelp > 0) this.vel.multiplyScalar(Math.exp(-0.3 * kelp * dt));

    if (this.grab) {
      // Held fast: the boat stops dead and the squid rocks it toward a capsize.
      this.grab.t += dt;
      this.vel.multiplyScalar(Math.exp(-4 * dt));
      this.tilt += 26 * dt; // net +10/s after the tilt decay: about 10 s to break free
      this.spin += Math.sin(this.grab.t * 3) * 0.6 * dt;
    }

    this.updateCells(dt);

    // Row up to wreckage or a bottle to haul it aboard.
    for (const a of this.adrift) {
      if (Math.hypot(a.p.x - this.pos.x, a.p.y - this.pos.y) < (a.p.kind === 'wreck' ? 70 : 24)) {
        this.takePickup(a);
        break;
      }
    }

    // Set piece: past the storm, with the island in sight, something vast glides under the boat.
    if (!this.deepDone && leg.squidPass && this.pos.y < leg.squidPass.y && !this.inCell && !this.inGorge()) this.summonDeep();
    // On leg 2 the giant squid turns on the boat as it comes alongside.
    if (this.elapsed > this.deepAttackAt) {
      this.deepAttackAt = Infinity;
      if (this.deep.active && !this.grab) this.deepAttack();
    }

    // The next wave of a set rolls in on time, whatever else is going on.
    while (this.waveSet.length && this.elapsed >= this.waveSet[0].at) {
      const n = this.waveSet.shift()!;
      if (this.state === 'sailing') this.spawnWave(n.from, n.speed, n.strength);
    }

    if (this.elapsed > this.nextRandomWave) {
      const nearWhirl = leg.hazards.some((h) => h.kind === 'whirlpool' && Math.hypot(h.x - this.pos.x, h.y - this.pos.y) < 450);
      if (!nearWhirl && this.waves.length === 0 && this.waveSet.length === 0 && !this.inCalm()) {
        const from = (['east', 'west', 'north'] as const)[Math.floor(Math.random() * 3)];
        // On the harder crossings some random swells come as full-size waves.
        const big = Math.random() < (leg.waves?.bigShare ?? 0);
        const rogue = big && Math.random() < (leg.waves?.rogueShare ?? 0);
        this.spawnWave(from, big ? 64 : 55, rogue ? (leg.waves?.rogueSize ?? 1.5) : big ? 1 : 0.6);
        // Sometimes the sea sends a whole set: three or four, one after another.
        if (Math.random() < (leg.waves?.setShare ?? 0)) {
          // Leg 9's sets are one wave shorter (stefanos).
          const [lo, hi] = leg.waves?.setSize ?? [3, 4];
          this.queueSet(from, 64, 1, lo - 1 + Math.floor(Math.random() * (hi - lo + 1)), 3.2 + Math.random());
        }
      }
      this.scheduleRandomWave();
    }

    const margin = 24;
    if (this.pos.x < margin) this.vel.x += 120 * PACE * dt;
    if (this.pos.x > leg.width - margin) this.vel.x -= 120 * PACE * dt;
    if (this.pos.y > leg.height - margin) this.vel.y -= 120 * PACE * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, 4, leg.width - 4);
    this.pos.y = THREE.MathUtils.clamp(this.pos.y, 4, leg.height - 4);

    if (this.tilt >= 100) return this.capsize('Capsized!');
    this.checkLanding();
  }

  /** Bounce off a rock, and lose a plank unless just hit. */
  private bumpRock(r: { x: number; y: number; r: number }, hurts = true): void {
    // Rock is hard (stefanos): the stone you see is about 1.25x the rock's radius at the
    // waterline, and the whole hull hits it, bow and stern too, not just the middle.
    const rr = r.r * 1.25 + 5;
    const half = (this.boat.hitLength / S) * 0.45;
    if (Math.hypot(this.pos.x - r.x, this.pos.y - r.y) > rr + half + 4) return;
    const fx = Math.sin(this.heading);
    const fy = -Math.cos(this.heading);
    let worst = 0;
    let nx = 0;
    let ny = 0;
    for (const k of [0, 1, -1, 0.5, -0.5]) {
      const dx = this.pos.x + fx * half * k - r.x;
      const dy = this.pos.y + fy * half * k - r.y;
      const d = Math.hypot(dx, dy) || 1;
      if (rr - d > worst) {
        worst = rr - d;
        nx = dx / d;
        ny = dy / d;
      }
    }
    if (worst <= 0) return;
    this.pos.x += nx * worst;
    this.pos.y += ny * worst;
    const vn = this.vel.x * nx + this.vel.y * ny;
    if (vn < 0) {
      this.vel.x -= 1.6 * vn * nx;
      this.vel.y -= 1.6 * vn * ny;
    }
    if (hurts && this.invulnerable <= 0) this.damage(1);
  }


  /** Queue `more` waves after the one just spawned, `gap` seconds apart, and say a set is coming. */
  private queueSet(from: 'east' | 'west' | 'north', speed: number, strength: number, more: number, gap: number): void {
    if (more <= 0) return;
    for (let i = 1; i <= more; i++) this.waveSet.push({ at: this.elapsed + gap * i, from, speed, strength });
    setTimeout(() => this.hud.showBanner(`A set of ${more + 1} waves! Keep your bow to them!`, 2600), 1400);
  }

  /** In the Devil's Crevice, between its cliff walls? */
  private inGorge(): boolean {
    return this.leg.hazards.some((h) => {
      if (h.kind !== 'gorge' || this.pos.y < h.y0 - 200 || this.pos.y > h.y1 + 60) return false;
      const yy = Math.min(Math.max(this.pos.y, h.y0), h.y1);
      return Math.abs(this.pos.x - gorgeCentre(h, yy)) < gorgeHalf(h, yy) + GORGE_WALL + 120;
    });
  }

  private spawnWave(from: 'east' | 'west' | 'north' | 'south', speed: number, strength: number, rating?: number, far?: number, planks?: number): void {
    // Waves start just inside the fog so the player sees them coming (a monster forms far off).
    const start = far ?? 420;
    const half = 900;
    // The cliffs of the crevice shelter you from the side: a sea can only run up the
    // channel behind you (stefanos).
    if (this.inGorge()) from = -Math.cos(this.heading) > 0 ? 'north' : 'south';
    let w: Omit<Wave, 'swell'>;
    if (from === 'north') w = { dx: 0, dy: 1, pos: this.pos.y - start, across: this.pos.x, half, speed, strength, hit: false, age: 0 };
    else if (from === 'south') w = { dx: 0, dy: -1, pos: this.pos.y + start, across: this.pos.x, half, speed, strength, hit: false, age: 0 };
    else {
      const dx = from === 'east' ? -1 : 1;
      w = { dx, dy: 0, pos: this.pos.x - dx * start, across: this.pos.y, half, speed, strength, hit: false, age: 0 };
    }
    // The wave is a ridge in the sea surface itself (see water.ts).
    const swell: Swell = { dx: w.dx, dz: w.dy, pos: 0, amp: 0 };
    this.sea.swells.push(swell);
    this.waves.push({ ...w, swell, rating, planks });
    // Say where it comes from, relative to the bow, so the player can turn into it.
    const bearing = Math.atan2(-w.dx, w.dy) - this.heading;
    const rel = Math.atan2(Math.sin(bearing), Math.cos(bearing));
    const where = Math.abs(rel) < Math.PI / 4 ? 'ahead' : Math.abs(rel) > (3 * Math.PI) / 4 ? 'behind' : rel > 0 ? 'on your right' : 'on your left';
    this.hud.showBanner(far ? `A monstrous rogue wave is building far off ${where}! Get your bow into it!` : strength > 1.2 ? `Rogue wave ${where}! Bow into it!` : strength >= 1 ? `Big wave ${where}! Turn into it!` : `Swell ${where}`, 2400);
    audio.sfx('waveWarn', { strength: strength >= 1 ? 1 : 0.6, pan: Math.sin(rel) * 0.7 });
  }

  private updateWaves(dt: number): void {
    for (const w of this.waves) {
      w.pos += (w.dx !== 0 ? w.dx : w.dy) * w.speed * dt;
      w.age += dt;
      // The ridge builds up, then flattens out a few seconds after it passes the boat.
      const rise = Math.min(1, w.age / 2) * (w.hit ? Math.max(0, 1 - (w.age - w.hitAt!) / 4) : 1);
      w.swell.pos = (w.dx !== 0 ? w.dx : w.dy) * w.pos * S;
      const big = this.leg.waves ?? { height: 1, damage: 1 };
      w.swell.amp = rise * (w.strength >= 1 ? 3.2 * w.strength : 1.5) * big.height;
      if (w.hit || this.state !== 'sailing') continue;
      const boatAlong = w.dy !== 0 ? this.pos.y * w.dy : this.pos.x * w.dx;
      const crestAlong = w.pos * (w.dy !== 0 ? w.dy : w.dx);
      const boatAcross = w.dy !== 0 ? this.pos.x : this.pos.y;
      if (Math.abs(boatAcross - w.across) > w.half) continue;
      if (crestAlong >= boatAlong - 4) {
        w.hit = true;
        w.hitAt = w.age;
        // The hermit's drowned man's knot lets one rogue wave pass under you.
        if (w.strength > 1.2 && this.state === 'sailing' && this.useCharm('rogueward', 'The drowned man\'s knot let a rogue wave pass harmlessly under the boat.')) {
          this.hud.showBanner('The hermit\'s knot glows: the rogue wave passes harmlessly under you!', 3000);
          continue;
        }
        const sideOn = Math.abs(Math.sin(this.heading) * w.dy - -Math.cos(this.heading) * w.dx);
        const grade = shipByGrade(this.save.shipGrade).grade;
        // Bigger boats are knocked about less.
        this.tilt += (15 + 95 * sideOn * sideOn) * Math.min(1.2, w.strength) * (this.outfit.helm ? 0.6 : 1) * (1 - 0.08 * (grade - 1)) * Math.min(1.5, big.damage);
        // Heavy seas swamp a boat too small for them, even bow-on.
        if (w.rating && grade < w.rating && sideOn <= 0.5 && this.invulnerable <= 0 && Math.random() < Math.min(0.9, (w.rating - grade) * 0.3)) {
          this.damage(big.damage);
          if (this.hull > 0) this.hud.showBanner('Swamped! She is too small for these seas.', 2200);
        }
        const ws = Math.min(2.4, w.strength);
        this.vel.x += w.dx * 40 * PACE * ws * big.damage;
        this.vel.y += w.dy * 40 * PACE * ws * big.damage;
        this.roll += (w.dx || w.dy) * 0.6 * sideOn * ws;
        this.shake = 0.5 + sideOn * ws;
        this.splash(14);
        audio.sfx('waveHit', { strength: 0.5 + 0.5 * sideOn * w.strength });
        // Taking a wave side-on (more than about 30 degrees off the bow or stern) cracks a plank.
        // Rogue waves do real damage to small boats (stefanos): side-on they stave in
        // several planks, and even bow-on they break over a little boat.
        const rogue = w.strength > 1.2;
        if (sideOn > 0.5 && this.invulnerable <= 0) {
          this.damage(w.planks ?? (rogue ? Math.ceil(big.damage * w.strength) + (grade <= 3 ? 1 : 0) : big.damage));
          if (this.hull > 0) this.hud.showBanner(rogue ? 'The rogue wave caught you side-on! Planks stove in.' : 'Hit side-on! The hull took damage. Face the waves.', 2200);
        } else if (rogue && grade <= 4 && this.invulnerable <= 0) {
          this.damage(big.damage);
          if (this.hull > 0) this.hud.showBanner('The rogue wave broke right over her! Planks stove in.', 2200);
        }
        // And it can wash one of the crew over the side.
        if (rogue && this.state === 'sailing') {
          this.save = loadSave() ?? this.save;
          this.save.journal.rogues += 1;
          writeSave(this.save);
          // It takes three rogue hits in a crossing to wash someone over (stefanos).
          this.rogueHits += 1;
          if (this.rogueHits >= 3 && this.save.crew.length && !this.overboard) {
            this.rogueHits = 0;
            this.throwOverboard(w.dx, w.dy);
          }
        }
      }
    }
    this.waves = this.waves.filter((w) => w.age < (w.planks ? 34 : 20));
    this.sea.swells = this.waves.map((w) => w.swell);
  }

  /** Move storm cells, and inside one: heavy swells and lightning that can hit the boat. */
  private updateCells(dt: number): void {
    const leg = this.leg;
    let inside = false;
    for (const c of this.cells) {
      const h = c.h;
      if (c.heading === null) {
        c.x += c.dir * Math.abs(h.speed) * dt;
        if (c.x > leg.width + h.radius * 0.3) c.dir = -1;
        if (c.x < -h.radius * 0.3) c.dir = 1;
      } else {
        // A roaming storm: it wanders in slow curves anywhere on the crossing, turning back at the edges.
        c.turn += (Math.random() - 0.5) * 0.6 * dt;
        c.turn = Math.max(-0.12, Math.min(0.12, c.turn));
        c.heading += c.turn * dt;
        const v = Math.abs(h.speed) * 1.6;
        c.x += Math.cos(c.heading) * v * dt;
        c.y += Math.sin(c.heading) * v * dt;
        const y0 = this.homeWaters ? Math.max(leg.height * 0.1, this.homeWaters.y + CALM_WATER + h.radius * 0.6) : leg.height * 0.1;
        const y1 = Math.min(leg.height * 0.9, leg.start.y - CALM_WATER - h.radius * 0.6);
        if (c.x < 0 || c.x > leg.width) { c.heading = Math.PI - c.heading; c.x = Math.max(0, Math.min(leg.width, c.x)); }
        if (c.y < y0 || c.y > y1) { c.heading = -c.heading; c.y = Math.max(y0, Math.min(y1, c.y)); }
      }
      const d = Math.hypot(c.x - this.pos.x, c.y - this.pos.y);
      if (!c.warned && d < h.radius + 380) {
        c.warned = true;
        this.hud.showBanner('Storm cell ahead! Lightning and big swells inside.', 2600);
      }
      if (d > h.radius + 600) c.warned = false;
      if (d < h.radius && !this.inGorge()) {
        inside = true;
        c.nextSwell -= dt;
        if (c.nextSwell <= 0 && this.waves.length === 0) {
          const from = (['east', 'west', 'north'] as const)[Math.floor(Math.random() * 3)];
          this.spawnWave(from, 65, 0.85);
          c.nextSwell = 5 + Math.random() * 4;
        }
        c.nextBolt -= dt;
        if (c.nextBolt <= 0) {
          c.nextBolt = 3 + Math.random() * 4;
          const hit = Math.random() < 0.3;
          this.lightning(c, hit);
        }
      } else {
        // Bolts inside the cloud, seen from a distance.
        c.nextBolt -= dt;
        if (c.nextBolt <= 0) {
          c.nextBolt = 4 + Math.random() * 5;
          this.lightning(c, false);
        }
      }
    }
    // Inside a cell the sky closes in; outside, the leg's own weather returns.
    if (inside !== this.inCell) {
      this.inCell = inside;
      this.setWeather(inside ? 'storm' : leg.weather ?? 'clear');
    }
  }

  private lightning(c: (typeof this.cells)[number], hitBoat: boolean): void {
    const r = c.h.radius * S;
    let tx: number;
    let tz: number;
    // The hermit's thunderstone draws the bolt into the sea beside you.
    if (hitBoat && this.state === 'sailing' && this.useCharm('stormward', 'The thunderstone drew a lightning bolt into the sea beside the boat.')) {
      hitBoat = false;
      const a = Math.random() * Math.PI * 2;
      tx = (this.pos.x + Math.cos(a) * 40) * S;
      tz = (this.pos.y + Math.sin(a) * 40) * S;
      this.hud.showBanner('The thunderstone hums: the bolt goes into the sea beside you!', 2600);
    } else if (hitBoat) {
      tx = this.pos.x * S;
      tz = this.pos.y * S;
    } else {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * r * 0.9;
      tx = c.x * S + Math.cos(a) * rr;
      tz = c.y * S + Math.sin(a) * rr;
    }
    // A jagged bolt from the cloud base down to the sea.
    const pts: number[] = [];
    let x = tx + (Math.random() - 0.5) * 8;
    let z = tz + (Math.random() - 0.5) * 8;
    for (let i = 0; i <= 10; i++) {
      const y = 46 - i * 4.6;
      const k = i / 10;
      x += (tx - x) * k * 0.5 + (Math.random() - 0.5) * 3;
      z += (tz - z) * k * 0.5 + (Math.random() - 0.5) * 3;
      pts.push(i === 10 ? tx : x, y, i === 10 ? tz : z);
    }
    c.bolt.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    c.bolt.position.set(0, 0, 0);
    c.bolt.visible = true;
    c.boltT = 0.18;
    const d = Math.hypot(tx / S - this.pos.x, tz / S - this.pos.y);
    this.flash = Math.max(this.flash, Math.max(0.25, 1 - d / 900));
    audio.sfx('waveHit', { strength: Math.max(0.2, 1 - d / 700) });
    if (hitBoat && this.state === 'sailing') {
      this.invulnerable = 0;
      this.damage(1);
      this.shake = 1.2;
      if (this.hull > 0) this.hud.showBanner('Lightning struck the boat!', 2000);
    }
  }

  /**
   * Haul wreckage or a bottle aboard. Crates and barrels from your ship hold a
   * few coins, a spare plank to patch the hull, or bait; a bottle holds a torn map.
   */
  private takePickup(a: { p: Pickup; g: THREE.Group }): void {
    this.adrift = this.adrift.filter((x) => x !== a);
    a.g.visible = false;
    this.save = loadSave() ?? this.save;
    if (a.p.kind === 'keg') {
      // A powder keg among the barrels: it goes up as you grab it. It's back next crossing.
      audio.sfx('waveHit', { strength: 1 });
      this.shake = 1.2;
      this.splash(6);
      this.lifeHost.hit('A powder keg! It blew up against the hull.', 20);
      return;
    }
    if (!a.p.letter) this.save.loot.push(a.p.id);
    if (a.p.kind === 'wreck') {
      const coin = 180 + Math.floor(Math.random() * 141);
      this.save.coin += coin;
      this.save.stats.coinEarned += coin;
      if (this.hull < this.maxHull) this.hull += 1;
      writeSave(this.save);
      audio.sfx('treasure');
      this.hud.showBanner(`You strip the drifting wreck before the pirates can: +${coin} coin and good timber for the hull.`, 4200);
      return;
    }
    if (a.p.letter) {
      writeSave(this.save);
      audio.sfx('treasure');
      if (this.save.requests.length >= MAX_REQUESTS) {
        this.hud.showBanner('A letter in a bottle, too smudged to read. (You carry three already.)', 3000);
        return;
      }
      const q = newRequest(this.isle.id);
      this.save.requests.push(q);
      writeSave(this.save);
      this.hud.showBanner(`A letter in a bottle! ${requestText(q)} Hand it to the fishmonger there.`, 5200);
      return;
    }
    if (a.p.kind === 'bottle') {
      if (a.p.map && !this.save.maps.includes(a.p.map)) this.save.maps.push(a.p.map);
      writeSave(this.save);
      audio.sfx('treasure');
      this.hud.showBanner('A message in a bottle: a torn map, an X on the next island!', 3200);
      return;
    }
    const what = a.p.kind === 'crate' ? 'crate' : 'barrel';
    const roll = Math.random();
    if (roll < 0.3 && this.hull < this.maxHull) {
      this.hull += 1;
      audio.sfx('dig');
      this.hud.showBanner(`A spare plank in the ${what}. Hull patched (+1)`, 2400);
    } else if (roll < 0.6) {
      const n = 2 + Math.floor(Math.random() * 2);
      this.save.bait += n;
      audio.sfx('clam');
      this.hud.showBanner(`Bait in the ${what}: ${n} baited casts (fewer empty hooks)`, 2600);
    } else {
      const coin = 5 + Math.floor(Math.random() * 16);
      this.save.coin += coin;
      this.save.stats.coinEarned += coin;
      audio.sfx('coin');
      this.hud.showBanner(`Your ship's ${what}! +${coin} coin`, 2200);
    }
    writeSave(this.save);
  }

  /** Thicken or thin the fog bank and steer the player by sound while inside it. */
  private updateFog(dt: number): void {
    const f = this.leg.fog;
    const inside = !!f && this.state === 'sailing' && this.pos.y < f.y1 && this.pos.y > f.y0;
    // Thickens over a few seconds at the edge of the bank.
    const edge = f ? Math.min(1, Math.min(this.pos.y - f.y0, f.y1 - this.pos.y) / 120) : 0;
    const target = inside ? Math.max(0.15, edge) : 0;
    this.fogAmt += (target - this.fogAmt) * (1 - Math.exp(-1.5 * dt));
    if (this.fogAmt < 0.005 && target === 0) {
      if (this.fogShown) {
        this.fogShown = false;
        this.fogAmt = 0;
        this.setWeather(this.storm ? 'storm' : this.leg.weather ?? 'clear');
        this.hud.chart.setFog(0);
        for (const o of this.legObjects) {
          if (o.userData.fogHidden) {
            o.visible = true;
            o.userData.fogHidden = false;
          }
        }
        if (this.fogDome) this.fogDome.visible = false;
      }
      return;
    }
    if (!this.fogShown) {
      this.fogShown = true;
      this.hud.showBanner('A fog bank. Listen for the gulls and the surf', 3000);
      this.nextFogCall = this.elapsed + 2;
    }
    const a = this.fogAmt;
    const fog = this.scene.fog as THREE.Fog;
    const grey = new THREE.Color(0xb9c2c7);
    fog.near = THREE.MathUtils.lerp(this.fogBase.near, 4, a);
    fog.far = THREE.MathUtils.lerp(this.fogBase.far, 55, a);
    fog.color.copy(this.fogBase.colour).lerp(grey, a);
    const wu = this.water.uniforms;
    wu.uFogNear.value = fog.near;
    wu.uFogFar.value = fog.far;
    (wu.uHorizon.value as THREE.Color).copy(fog.color);
    // The sun is hidden in the murk: no glitter path on the water.
    (wu.uSunColour.value as THREE.Color).setRGB(...((this.storm ? [0.08, 0.08, 0.09] : [1.0, 0.93, 0.8]) as [number, number, number])).multiplyScalar(1 - 0.92 * a);
    this.sun.intensity = (this.storm ? 1.1 : 3.2) * (1 - 0.5 * a);
    // A grey dome behind everything, tone-mapped like the fogged sea so the two meet without
    // a seam. The background clear colour isn't tone-mapped, so it is darkened to match.
    if (!this.fogDome) {
      this.fogDome = new THREE.Mesh(
        new THREE.SphereGeometry(240, 24, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, fog: false, transparent: true, depthWrite: false }),
      );
      this.fogDome.renderOrder = -100;
      this.fogDome.frustumCulled = false;
      this.scene.add(this.fogDome);
    }
    const dm = this.fogDome.material as THREE.MeshBasicMaterial;
    dm.color.copy(fog.color);
    dm.opacity = Math.min(1, a * 1.6);
    this.fogDome.visible = true;
    this.fogDome.position.copy(this.camera.position);
    this.skyDome.visible = !this.storm && a < 0.6;
    this.cloudRing.visible = !this.storm && a < 0.35;
    this.hud.chart.setFog(a);
    // Thick fog swallows everything past arm's length. Far objects are hidden outright:
    // fogged materials are tone-mapped differently from the sea and would show as pale cut-outs.
    const cam = this.camera.position;
    for (const o of this.legObjects) {
      const far = a > 0.5 && Math.hypot(o.position.x - cam.x, o.position.z - cam.z) > 90;
      if (far && o.visible) {
        o.visible = false;
        o.userData.fogHidden = true;
      } else if (!far && o.userData.fogHidden) {
        o.visible = true;
        o.userData.fogHidden = false;
      }
    }
    // Gulls cry over the island and surf breaks on it: pan them toward it.
    if (inside && this.elapsed > this.nextFogCall) {
      const cx = this.leg.island.x + 120;
      const cy = this.leg.island.y + 68;
      const rel = Math.atan2(cx - this.pos.x, -(cy - this.pos.y)) - this.heading;
      const pan = Math.max(-1, Math.min(1, Math.sin(rel)));
      const near = 1 - Math.min(1, Math.hypot(cx - this.pos.x, cy - this.pos.y) / 1800);
      audio.sfx(Math.random() < 0.6 ? 'gull' : 'surf', { pan, strength: 0.5 + near * 0.8 });
      this.nextFogCall = this.elapsed + 1.8 + Math.random() * 1.6;
    }
  }

  /** Prise the wedged chest loose. What's inside is luck. */
  private takeCliffLoot(c: { h: Cliff; chest: THREE.Group }): void {
    this.cliffLoot = this.cliffLoot.filter((x) => x !== c);
    c.chest.visible = false;
    const roll = Math.random();
    const coin = roll < 0.15 ? 0 : roll < 0.7 ? 30 + Math.floor(Math.random() * 31) : roll < 0.95 ? 80 + Math.floor(Math.random() * 61) : 250;
    this.save = loadSave() ?? this.save;
    this.save.loot.push(c.h.loot.id);
    this.save.coin += coin;
    this.save.stats.coinEarned += coin;
    writeSave(this.save);
    if (coin === 0) {
      this.hud.showBanner('The chest is rotten and empty. Just barnacles.', 2400);
      audio.sfx('escape');
    } else {
      this.hud.showBanner(coin >= 250 ? `A captain's hoard! +${coin} coin` : `Prised the chest loose: +${coin} coin`, 2600);
      audio.sfx('treasure');
    }
  }

  private damage(n: number): void {
    this.hull -= n;
    audio.sfx('rockHit');
    this.invulnerable = 1.2;
    this.shake = 0.8;
    this.splash(8);
    if (this.hull <= 0) return this.capsize('Your boat sank');
    if (this.hull === 1) this.logCloseCall('Limped on with a single sound plank');
    if (this.patches > 0 && this.patchAt === Infinity) this.patchAt = this.elapsed + 8;
    // Every lost plank is a 50% chance the catch goes over the side (stefanos decided).
    this.save = loadSave() ?? this.save;
    // And it frightens the crew.
    this.save.crossingHits += 1;
    adjustAll(this.save, -4);
    writeSave(this.save);
    // A fish box from the tackle shop keeps the catch aboard (stefanos).
    if (this.save.hold.length > 0 && !this.save.gear.includes('fishbox') && Math.random() < 0.5) {
      const n = this.save.hold.length;
      this.save.hold = [];
      writeSave(this.save);
      setTimeout(() => this.hud.showBanner(`The hold split open: lost all ${n} fish!`, 2400), 1700);
    }
  }

  /**
   * The crevice's cliffs are solid: scrape one and you lose a plank. Rowing in from the
   * north, the cave mouth at the south end takes you inside (on the treasure quest).
   */
  private bumpGorge(h: Gorge): void {
    const p = this.pos;
    if (p.y < h.y0 || p.y > h.y1 + GORGE_WALL + 10) return;
    const yy = Math.min(p.y, h.y1);
    const c = gorgeCentre(h, yy);
    const half = gorgeHalf(h, yy);
    const east = c + half + GORGE_WALL;
    if (p.x > east + 6) return;
    let hit = false;
    if (p.y > h.y1 - 8) {
      // The south cliff: from inside, it stops you (at the cave mouth, it lets you in).
      if (p.y < h.y1 + GORGE_WALL / 2) {
        const cave = gorgeCave(h);
        if (this.quest && Math.abs(p.x - cave.x) < 40) return this.enterCave();
        p.y = h.y1 - 8;
        if (this.vel.y > 0) this.vel.y *= -0.5;
      } else {
        p.y = h.y1 + GORGE_WALL + 10;
        if (this.vel.y < 0) this.vel.y *= -0.5;
      }
      hit = true;
    } else if (p.x < c - half + 6) {
      p.x = c - half + 6;
      if (this.vel.x < 0) this.vel.x *= -0.5;
      hit = true;
    } else if (p.x > c + half - 6 && p.x < c + half + GORGE_WALL / 2) {
      p.x = c + half - 6;
      if (this.vel.x > 0) this.vel.x *= -0.5;
      hit = true;
    } else if (p.x >= c + half + GORGE_WALL / 2) {
      p.x = east + 6;
      if (this.vel.x < 0) this.vel.x *= -0.5;
      hit = true;
    }
    if (hit && this.invulnerable <= 0 && this.vel.length() > 4) {
      this.damage(1);
      if (this.hull > 0) this.hud.showBanner('Scraped the cliff! Keep off the walls.', 1600);
    }
  }

  /** Write a close call into the captain's log. */
  private logCloseCall(text: string): void {
    this.save = loadSave() ?? this.save;
    noteCloseCall(this.save.journal, text, this.homeWaters ? `off ${this.isle.name}` : `bound for ${this.isle.name}`);
    writeSave(this.save);
  }

  private capsize(reason: string): void {
    if (this.state !== 'sailing') return;
    this.logCloseCall(reason.replace(/!$/, ''));
    this.state = 'capsized';
    this.fishing?.finish({ fish: null, cancelled: true });
    this.save = loadSave() ?? this.save;
    // Sinking costs you the catch, never your coin (stefanos).
    delete this.save.sea; // Washed back: a save from further on is no way out.
    delete this.save.hull; // You set out again with a full hull, even if the page is closed now.
    this.save.capsizes += 1;
    this.save.hold = [];
    resetMood(this.save);
    writeSave(this.save);
    this.hud.showBanner(reason, 1800);
    audio.sfx('capsize');
    this.shake = 1;
    this.capsizeT = 0.001;
    window.setTimeout(() => {
      // Everyone is back aboard, and whoever the trip had soured is working again.
      this.clearOverboard();
      this.fitOut();
      this.resetToStart(true);
    }, 2400);
    window.setTimeout(() => (this.state = 'sailing'), 2400);
  }

  private checkLanding(): void {
    const bx = (this.pos.x + Math.sin(this.heading) * 10) * S - this.leg.island.x * S;
    const bz = (this.pos.y - Math.cos(this.heading) * 10) * S - this.leg.island.y * S;
    const ch = this.isle.map[Math.floor(bz / ISLE_TILE)]?.[Math.floor(bx / ISLE_TILE)];
    if (!ch || ch === '~') return;
    // A line still out would follow you ashore.
    this.fishing?.packUp();
    this.state = 'landing';
    this.vel.multiplyScalar(0.3);
    this.save = loadSave() ?? this.save;
    this.save.islandReached = Math.max(this.save.islandReached, this.isle.id);
    delete this.save.sea;
    writeSave(this.save);
    // A hand still in the water is picked up by the island boats as you come in.
    const swimmer = this.overboard?.name;
    if (swimmer) this.clearOverboard();
    this.hud.showBanner(swimmer ? `You reached ${this.isle.name}! Fishermen picked ${swimmer} out of the water.` : `You reached ${this.isle.name}!`, 3000);
    audio.sfx('arrive');
    window.setTimeout(() => this.showArrived(), 2600);
  }

  private showArrived(): void {
    // Rowing back in from fishing off the island is not a crossing: no wages due.
    this.enterIsland(this.isle.id, true, !!this.homeWaters);
  }

  private enterIsland(id: number, arrived: boolean, outing = false): void {
    this.endQuest();
    this.overlay?.remove();
    this.overlay = null;
    this.state = 'arrived';
    this.hud.setVisible(false);
    this.mode = 'island';
    this.save = loadSave() ?? this.save;
    // The escorts' crews mend them while you are ashore.
    const holed = this.save.escorts?.some((e) => e.hull !== undefined);
    if (this.save.sea || this.save.hull !== undefined || holed) {
      delete this.save.sea;
      delete this.save.hull; // Your own boat is mended ashore too (stefanos).
      for (const e of this.save.escorts ?? []) delete e.hull;
      writeSave(this.save);
    }
    if (this.save.ashore !== id) {
      this.save.ashore = id;
      writeSave(this.save);
    }
    this.isleMode.enter(id, arrived, undefined, outing);
  }

  /** The captain's log, with its map. Fast travel is only from land, so it is never a way out of danger at sea. */
  private openLog(): void {
    const ashore = this.mode === 'island';
    openJournal(loadSave() ?? this.save, {
      here: ashore ? this.isleMode.islandId : null,
      blocked: ashore ? (this.isleMode.busy ? 'Finish what you are doing first, then you can sail.' : null) : 'You can sail to these islands from the map once you are ashore.',
      go: (id) => this.fastTravel(id),
    });
  }

  /** Straight to an island already reached (stefanos). Not a crossing: no wages, no danger, provisions keep. */
  private fastTravel(id: number): void {
    if (this.mode !== 'island' || this.isleMode.busy || id > (loadSave() ?? this.save).islandReached) return;
    this.isleMode.leave();
    this.enterIsland(id, true, true);
    this.isleMode.announce(`You sailed to ${ISLANDS.find((i) => i.id === id)!.name}`);
    audio.sfx('arrive');
  }

  private sailFromIsland(legId: number): void {
    this.endQuest();
    this.homeWaters = null;
    this.isleMode.leave();
    this.mode = 'sea';
    this.save = loadSave() ?? freshSave();
    this.loadLeg(legId);
    this.startSailing();
  }

  /**
   * The treasure quest (stefanos): from Ben's Island, row back down the hard crossing you
   * came by, along its west side, into the Devil's Crevice: 1000 fathoms of channel
   * between cliffs, to a cave where five skeletons guard a pirates' hoard.
   */
  private startQuest(): void {
    const leg = LEGS.find((l) => l.hazards.some((h) => h.kind === 'gorge'));
    if (!leg) return;
    this.fishAround(leg.islandId);
    const h = leg.hazards.find((x): x is Gorge => x.kind === 'gorge')!;
    this.quest = { stage: 'out', h };
    this.sailsSet = true;
    this.hud.setRoute(this.isle.name, "The Devil's Crevice");
    window.setTimeout(() => this.quest?.stage === 'out' && this.state === 'sailing' && this.hud.showBanner("To the Devil's Crevice! Follow the compass south.", 4200), 3800);
  }

  private endQuest(): void {
    this.trip = null;
    if (!this.quest) return;
    this.quest = null;
    this.hud.setRoute(this.leg.from, this.isle.name);
  }

  /**
   * An excursion (stefanos): row out from the island to the islet named by the
   * lighthouse keeper (or Antillia's clam fisher), take what's there, and row it home.
   */
  private startTrip(id: string): void {
    const ex = excursionById(id);
    if (!ex) return;
    this.trip = { ex, stage: 'out' };
    this.fishAround(ex.island, ex);
    this.hud.setRoute(this.isle.name, ex.place[0].toUpperCase() + ex.place.slice(1));
    window.setTimeout(() => this.trip?.stage === 'out' && this.state === 'sailing' && this.hud.showBanner(`To ${ex.place}! Follow the compass.`, 4200), 3800);
  }

  /** Reached the islet: take the prize aboard, then the compass points home. */
  private tickTrip(): void {
    const tr = this.trip;
    if (!tr || tr.stage !== 'out' || this.state !== 'sailing') return;
    const t = tr.ex.target;
    // Alongside the islet: a big ship's bow touches the beach well before her middle does.
    if (Math.hypot(this.pos.x - t.x, this.pos.y - t.y) > t.r + 45 + (this.boat.length / S) * 0.45) return;
    tr.stage = 'home';
    this.save = loadSave() ?? this.save;
    this.save.trips = { ...(this.save.trips ?? {}), [tr.ex.id]: this.save.trips?.[tr.ex.id] ?? 'got' };
    writeSave(this.save);
    if (this.tripPrize) {
      this.scene.remove(this.tripPrize);
      this.tripPrize = null;
    }
    audio.sfx('treasure');
    this.hud.setRoute(tr.ex.place[0].toUpperCase() + tr.ex.place.slice(1), this.isle.name);
    const who = tr.ex.giver === 'keeper' ? 'the lighthouse keeper' : 'the fisher';
    this.hud.showBanner(`You have ${tr.ex.prize}! Row it home to ${this.isle.name} and take it to ${who}.`, 4600);
    noteCloseCall(this.save.journal, `Took ${tr.ex.prize} from ${tr.ex.place}`, tr.ex.place);
    writeSave(this.save);
  }

  /** Where the compass points on the quest: the crevice's mouth, then down it to the cave. */
  private questTarget(): { x: number; y: number; left: number; total: number } | null {
    const tr = this.trip;
    if (tr?.stage === 'out') {
      const t = tr.ex.target;
      const from = this.homeWaters ?? this.leg.start;
      return { x: t.x, y: t.y, left: Math.hypot(t.x - this.pos.x, t.y - this.pos.y), total: Math.hypot(t.x - from.x, t.y - from.y) };
    }
    const q = this.quest;
    if (!q || q.stage !== 'out') return null;
    const h = q.h;
    const mouth = { x: gorgeCentre(h, h.y0), y: h.y0 - 30 };
    const from = this.homeWaters ?? this.leg.start;
    const total = Math.hypot(mouth.x - from.x, mouth.y - from.y) + (h.y1 - h.y0);
    if (this.pos.y < h.y0) return { ...mouth, left: Math.hypot(mouth.x - this.pos.x, mouth.y - this.pos.y) + (h.y1 - h.y0), total };
    const ahead = Math.min(h.y1, this.pos.y + 160);
    return { x: gorgeCentre(h, ahead), y: ahead, left: Math.max(0, h.y1 - this.pos.y), total };
  }

  /** Rowed into the cave mouth: ashore in the dark, sword in hand (if you bought one). */
  private enterCave(): void {
    if (this.state !== 'sailing' || !this.quest) return;
    this.state = 'arrived';
    this.fishing?.finish({ fish: null, cancelled: true });
    this.hud.setVisible(false);
    this.mode = 'cave';
    this.save = loadSave() ?? this.save;
    this.caveMode.enter({ sword: this.save.gear.includes('sword'), looted: this.save.loot.includes(HOARD_ID) }, (r) => this.leaveCave(r));
  }

  private leaveCave(r: CaveResult): void {
    this.save = loadSave() ?? this.save;
    if (r.treasure) {
      earn(this.save, r.treasure);
      this.save.loot.push(HOARD_ID);
      noteCloseCall(this.save.journal, `Took the pirates' hoard from the Devil's Crevice: ${r.treasure} coin`, "the Devil's Crevice");
    } else if (r.ko) noteCloseCall(this.save.journal, 'Cut down by the skeletons of the Devil\'s Crevice', "the Devil's Crevice");
    writeSave(this.save);
    this.mode = 'sea';
    const h = this.quest!.h;
    this.quest = { stage: 'home', h };
    this.hud.setRoute("The Devil's Crevice", this.isle.name);
    // Back in the boat at the cave mouth, bow north, the way you came.
    const cave = gorgeCave(h);
    this.pos.set(cave.x, cave.y - 40);
    this.vel.set(0, 0);
    this.heading = 0;
    this.invulnerable = 2;
    this.state = 'sailing';
    this.hud.setVisible(true);
    this.snapCamera();
    this.hud.showBanner(r.treasure ? `${r.treasure} coin aboard! Now row it home to ${this.isle.name}.` : r.ko ? 'You come to in your boat, bleeding, drifting at the cave mouth. Row home.' : `Back in the boat. Row home to ${this.isle.name}.`, 4200);
  }

  /** Row out from an island you have reached to fish round it, without starting the next leg. */
  private fishAround(islandId: number, ex?: Excursion): void {
    const leg = LEGS.find((l) => l.islandId === islandId);
    if (!leg) return;
    if (!ex) this.trip = null;
    this.isleMode.leave();
    this.mode = 'sea';
    this.save = loadSave() ?? freshSave();
    this.loadLeg(leg.id, ex);
    // Just off the beach where the boat was pulled up, nudged clear of any rock.
    const isle = this.isle;
    const tile = ISLE_TILE / S;
    const bx = leg.island.x + (isle.boat.col + 0.5) * tile;
    const by = leg.island.y + (isle.boat.row + 4) * tile;
    const rocks = leg.hazards.flatMap((h) => (h.kind === 'rocks' ? h.rocks : []));
    const clear = (x: number, y: number) => rocks.every((r) => Math.hypot(r.x - x, r.y - y) > r.r * 1.3 + 45);
    let spot = { x: bx, y: by };
    search: for (let ring = 0; ring < 8; ring++) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI;
        const x = bx + Math.cos(a) * ring * 40;
        const y = by + Math.sin(a) * ring * 40;
        if (clear(x, y)) {
          spot = { x, y };
          break search;
        }
      }
    }
    this.homeWaters = spot;
    // Calmer water off the island: storms keep well away from where you fish.
    for (const c of this.cells) c.y = Math.max(c.y, spot.y + CALM_WATER + c.h.radius * 0.6);
    this.startSailing();
  }

  /** Escape at sea or in the cave: save, exit. */
  private openMenu(): void {
    this.held = { left: null, right: null };
    this.stopHammer(false);
    this.stopHaul();
    const cave = this.mode === 'cave';
    this.menu = new Menu({
      title: 'Paused',
      sub: cave ? "The Devil's Crevice" : `${this.homeWaters ? 'Off' : 'Bound for'} ${this.isle.name}`,
      coin: () => this.save.coin,
      items: gameMenu({
        back: cave ? 'Back to the cave' : 'Back to the oars',
        keeps: cave ? 'Puts you in your boat at the cave mouth. The fight in here starts over.' : 'Keeps your place on the water, your boat and your catch.',
        save: () => this.saveAtSea(),
        map: 'Once ashore, you can sail from it to any you have reached.',
        turnBack: cave ? undefined : this.turnBack(),
        log: () => this.openLog(),
        exit: () => this.toTitle(),
      }),
      onClose: () => (this.menu = null),
    });
  }

  /**
   * Give up the trip and go back to the island it started from (stefanos). Not a landing:
   * no wages, provisions keep, and the crew's mood goes back to what it was when you set out, as
   * after sinking. It costs the catch too, and a prize not yet
   * handed over goes back to its islet, so it's no quick way home with either.
   */
  private turnBack(): { island: string; question: string; go: () => void } | undefined {
    const id = this.homeWaters ? this.isle.id : this.leg.islandId - 1;
    const isle = ISLANDS.find((i) => i.id === id);
    if (!isle) return undefined; // The first crossing starts at the wreck.
    const n = this.save.hold.length;
    const trip = this.trip;
    const prize = trip?.stage === 'home' && this.save.trips?.[trip.ex.id] === 'got' ? trip.ex : null;
    const lost = [n ? `your catch (${n} fish)` : '', prize ? prize.prize : ''].filter(Boolean).join(' and ');
    const question = `Are you sure? ${this.homeWaters ? 'This trip ends' : 'You lose your progress on this crossing and start it again from the beginning'}.${lost ? ` You also lose ${lost}.` : ''}`;
    return {
      island: isle.name,
      question,
      go: () => {
        if (this.mode !== 'sea' || this.state !== 'sailing') return;
        this.save = loadSave() ?? this.save;
        this.save.hold = [];
        resetMood(this.save);
        if (prize) delete this.save.trips![prize.id];
        writeSave(this.save);
        const swimmer = this.overboard?.name;
        this.clearOverboard();
        this.homeWaters = null;
        this.enterIsland(id, true, true);
        this.isleMode.announce(swimmer ? `Back at ${isle.name}, with ${swimmer} fished out of the water` : `Back at ${isle.name}`);
        audio.sfx('arrive');
      },
    };
  }

  /** Save this spot on the water. Returns why not, if this is no moment for it. */
  private saveAtSea(): string | null {
    if (this.grab || this.deepAttackAt < Infinity) return 'Not with a squid after the boat! Shake it off first.';
    const spot: SeaSpot = { leg: this.leg.id, x: this.pos.x, y: this.pos.y, heading: this.heading, sails: this.sailsSet };
    if (this.mode === 'cave' && this.quest) {
      const mouth = gorgeCave(this.quest.h);
      Object.assign(spot, { x: mouth.x, y: mouth.y - 40, heading: Math.PI });
    }
    if (this.trip) Object.assign(spot, { outing: 'trip', trip: this.trip.ex.id, home: this.trip.stage === 'home' });
    else if (this.quest) Object.assign(spot, { outing: 'quest', home: this.quest.stage === 'home' });
    else if (this.homeWaters) spot.outing = 'fish';
    else {
      spot.omens = this.enc.left();
      const letter = this.adrift.find((a) => a.p.letter)?.p;
      if (letter) spot.letter = { x: letter.x, y: letter.y };
    }
    if (afloat(this.save.escorts).length) spot.escorts = this.fleet.spots();
    this.save = loadSave() ?? this.save;
    this.save.sea = spot;
    writeSave(this.save);
    return null;
  }

  /** Carry on from a save made at sea. False if its waters are no longer in the game. */
  private resumeAtSea(at: SeaSpot): boolean {
    const leg = LEGS.find((l) => l.id === at.leg);
    if (!leg || (at.outing === 'trip' && !excursionById(at.trip ?? ''))) return false;
    this.endQuest();
    const planks = loadSave()?.hull;
    if (at.outing === 'trip') this.startTrip(at.trip!);
    else if (at.outing === 'quest') this.startQuest();
    else if (at.outing) this.fishAround(leg.islandId);
    else {
      this.homeWaters = null;
      this.save = loadSave() ?? this.save;
      if (at.omens) this.save.omens = { ...at.omens };
      writeSave(this.save);
      this.loadLeg(at.leg);
      this.startSailing(at);
    }
    if (at.home && this.trip) {
      this.trip.stage = 'home';
      if (this.tripPrize) this.scene.remove(this.tripPrize);
      this.tripPrize = null;
      this.hud.setRoute(this.trip.ex.place[0].toUpperCase() + this.trip.ex.place.slice(1), this.isle.name);
    } else if (at.home && this.quest) {
      this.quest.stage = 'home';
      this.hud.setRoute("The Devil's Crevice", this.isle.name);
    }
    this.pos.set(at.x, at.y);
    this.heading = at.heading;
    this.sailsSet = at.sails;
    // The same trip, so the same damage.
    if (planks !== undefined) this.hull = Math.max(1, Math.min(this.maxHull, planks));
    // What you have already come past doesn't come again.
    for (const h of this.leg.hazards) if (h.kind === 'wave' && at.y < h.triggerY) this.firedWaves.add(h);
    if (this.leg.squidPass && at.y < this.leg.squidPass.y) this.deepDone = true;
    this.invulnerable = 4;
    this.syncBoat(0);
    this.snapCamera();
    this.fleet.place(this.fleetHost(), at.escorts);
    this.hud.showBanner(at.home || !at.outing ? `Back at sea. Row for ${this.isle.name}` : 'Back at sea, where you left off', 3200);
    return true;
  }

  private toTitle(): void {
    if (this.mode === 'island') this.isleMode.leave();
    else {
      if (this.mode === 'cave') this.caveMode.leave();
      // Leave the crossing behind: the title screen has quiet water of its own.
      this.endQuest();
      this.homeWaters = null;
      this.loadLeg(1);
    }
    this.fleet.muster([], this.leg);
    this.mode = 'sea';
    this.showTitle();
  }

  /** At sea: stop rowing and J casts straight away. The boat keeps drifting while the line is out. */
  private startFishing(): void {
    // Cast as soon as you stop rowing (stefanos): the boat may still be gliding.
    if (!this.boat.ship && this.elapsed - this.lastStroke.time < 0.4) {
      this.hud.showBanner('Stop rowing to fish', 1400);
      return;
    }
    this.save = loadSave() ?? this.save;
    const cap = shipByGrade(this.save.shipGrade).hold;
    if (this.save.hold.length >= cap) {
      this.hud.showBanner('Your hold is full. X throws one back', 1800);
      return;
    }
    this.boat.setFishing(true);
    // The sails go up for it, and she stays put until you let them down again.
    const wasUnderWay = this.hasSail() && this.outfit.sail > 0 && this.sailsSet;
    if (wasUnderWay) this.sailsSet = false;
    // Island shallows hold crabs, small fish and the odd bass; tuna and sharks are out in the ocean.
    const shallows = this.inShallows();
    // Under a pod of gulls the big fish they're following takes the hook.
    // Gulls can be over one near an island too (stefanos), so a tuna can come up there.
    const forced = this.gulls.take(this.pos.x, this.pos.y);
    const baited = this.save.bait > 0;
    if (baited) {
      this.save.bait--;
      writeSave(this.save);
    }
    if (forced) this.hud.showBanner('Cast under the gulls. Something big is down there!', 1800);
    else if (shallows) this.hud.showBanner('Shallow water: crabs, small fish, the odd bass', 1800);
    else if (baited) this.hud.showBanner(`Baited hook. ${this.save.bait} bait left`, 1600);
    this.fishing = new Fishing(shallows ? 'island' : 'sea', { baited, gear: this.save.gear, forced: forced ?? undefined }, (r) => {
      this.fishing = null;
      this.boat.setFishing(false);
      if (wasUnderWay && this.state === 'sailing') window.setTimeout(() => !this.fishing && !this.sailsSet && this.state === 'sailing' && this.hud.showBanner(isTouch ? 'Tap SAILS to get under way' : 'W lets the sails down again', 2000), 2600);
      if (r.shark && this.state === 'sailing') {
        this.hud.showBanner('Shark! It rammed the boat', 2000);
        this.damage(1);
        return;
      }
      if (!r.fish || this.state !== 'sailing') return;
      this.save = loadSave() ?? this.save;
      this.save.hold.push(r.fish.id);
      this.save.stats.fish += 1;
      noteCatch(this.save.journal, r.fish.id);
      if (contestCatch(this.save.contest, r.fish.id)) this.hud.showBanner(`${r.fish.name}: your best in the fishing contest so far!`, 2400);
      writeSave(this.save);
    });
  }

  /** Spend one of the hermit's charms, if you carry it. */
  private useCharm(id: string, log: string): boolean {
    this.save = loadSave() ?? this.save;
    const n = this.save.charms?.[id] ?? 0;
    if (n <= 0) return false;
    this.save.charms = { ...this.save.charms, [id]: n - 1 };
    noteCloseCall(this.save.journal, log, this.homeWaters ? `off ${this.isle.name}` : `bound for ${this.isle.name}`);
    writeSave(this.save);
    audio.sfx('treasure');
    return true;
  }

  private tickEncounters(dt: number): void {
    this.tickPatchButton();
    this.tickTrip();
    this.enc.tick(dt, this.elapsed, this.sea, this.encHost, 1 - daylight().day, this.fogAmt);
    // A HARPOON button on touch screens while a serpent is up, if you have one.
    const want = isTouch && this.save.gear.includes('harpoon') && this.enc.serpentUp() && this.state === 'sailing';
    if (want && !this.harpoonBtn) {
      this.harpoonBtn = keyButton('KeyH', 'HAR-<br/>POON', 'harpb');
      document.getElementById('hud')?.append(this.harpoonBtn);
    } else if (!want && this.harpoonBtn) {
      this.harpoonBtn.remove();
      this.harpoonBtn = null;
    }
  }

  /** A PATCH button on touch screens (F on a keyboard) while the hull is hurt and you own the hammer. */
  private tickPatchButton(): void {
    const want = isTouch && this.state === 'sailing' && !this.fishing && this.hull < this.maxHull && this.save.gear.includes('hammer');
    if (want && !this.patchBtn) {
      this.patchBtn = keyButton('KeyF', 'PATCH', 'patchb');
      document.getElementById('hud')?.append(this.patchBtn);
    } else if (!want && this.patchBtn) {
      this.patchBtn.remove();
      this.patchBtn = null;
      this.stopHammer(true);
    }
  }

  private fleetHost(): FleetHost {
    return {
      life: this.lifeHost,
      sea: this.life,
      length: this.boat.length,
      beam: this.boat.beam,
      rocks: [...this.life.rocks(), ...this.north.rocks()],
      fog: this.fogAmt,
      night: 1 - daylight().day,
      camera: this.camera,
    };
  }

  private tickFleet(dt: number): void {
    this.fleet.tick(dt, this.elapsed, this.sea, this.fleetHost());
    const hulls = this.fleet.damage();
    if (!hulls) return;
    this.save = loadSave() ?? this.save;
    for (const e of this.save.escorts ?? []) {
      const left = hulls[e.name];
      if (left === 0) e.lost = true;
      if (!left || left >= shipByGrade(e.grade).hull) delete e.hull;
      else e.hull = left;
    }
    writeSave(this.save);
  }

  /** The island's centre in map px. */
  private isleCentre(): { x: number; y: number } {
    return { x: this.leg.island.x + 120, y: this.leg.island.y + 68 };
  }

  /** Island shallows: no tuna or sharks there (except under gulls). */
  private inShallows(): boolean {
    return Math.hypot(this.pos.x - (this.leg.island.x + 120), this.pos.y - (this.leg.island.y + 68)) < SHALLOWS_RANGE;
  }

  /** X: toss the cheapest catch overboard to make room. */
  private throwBack(): void {
    this.save = loadSave() ?? this.save;
    const name = throwBackCheapest(this.save);
    this.hud.showBanner(name ? `Threw back a ${name.toLowerCase()}` : 'Your hold is empty', 1400);
    if (name) {
      this.splash(3);
      const bx = this.pos.x - Math.sin(this.heading) * 30;
      const by = this.pos.y + Math.cos(this.heading) * 30;
      if (this.life.distract(bx, by)) this.hud.showBanner(`Threw back a ${name.toLowerCase()}. The sharks go after it!`, 2200);
    }
  }

  private islandTarget(): { x: number; y: number } {
    const t = ISLE_TILE / S;
    return { x: this.leg.island.x + (this.isle.boat.col + 0.5) * t, y: this.leg.island.y + this.isle.boat.row * t };
  }

  // ------------------------------------------------------------- drawing

  private splash(n: number): void {
    for (let i = 0; i < n; i++) this.spawnFoam(1.2, 2.5);
  }

  /** A small splash where an oar blade enters or leaves the water. */
  private bladeSplash(at: THREE.Vector3, strength: number): void {
    if (this.state !== 'sailing') return;
    const y = waveHeight(at.x, at.z, this.elapsed, this.sea);
    for (let i = 0; i < Math.round(4 * strength); i++) {
      const m = new THREE.Mesh(SPRAY_GEO, new THREE.MeshBasicMaterial({ map: softDot(), color: 0xffffff, transparent: true, depthWrite: false }));
      m.scale.setScalar((0.25 + Math.random() * 0.3) * strength);
      m.position.set(at.x + (Math.random() - 0.5) * 0.4, y + 0.05, at.z + (Math.random() - 0.5) * 0.4);
      m.userData.v = new THREE.Vector3((Math.random() - 0.5) * 1.2, 1.2 + Math.random() * 1.4 * strength, (Math.random() - 0.5) * 1.2);
      this.scene.add(m);
      this.foam.push({ mesh: m, life: 0.8 });
    }
  }

  private spawnFoam(spread: number, up: number): void {
    const m = new THREE.Mesh(SPRAY_GEO, new THREE.MeshBasicMaterial({ map: softDot(), color: 0xffffff, transparent: true, depthWrite: false }));
    m.scale.setScalar(0.4 + Math.random() * 0.6);
    const p = this.boat.root.position;
    m.position.set(p.x + (Math.random() - 0.5) * spread * 2, p.y + 0.2, p.z + (Math.random() - 0.5) * spread * 2);
    if (this.boat.ship) {
      // Off a big ship's side, not up through her deck.
      const s = Math.random() < 0.5 ? -1 : 1;
      const k = (Math.random() - 0.7) * this.boat.length * 0.7;
      const w = s * this.boat.beam * 0.5;
      const c = Math.cos(this.heading);
      const sn = Math.sin(this.heading);
      m.position.set(p.x + c * w - sn * k, p.y + 0.6, p.z + sn * w + c * k);
      m.scale.multiplyScalar(1.8);
    }
    m.userData.v = new THREE.Vector3((Math.random() - 0.5) * 3, up * (0.5 + Math.random()), (Math.random() - 0.5) * 3);
    this.scene.add(m);
    this.foam.push({ mesh: m, life: 1 });
  }

  private syncBoat(dt: number): void {
    const x = this.pos.x * S;
    const z = this.pos.y * S;
    const t = this.elapsed;
    // Small boats bob on every wave; a big ship spans them and rides slow and steady.
    const fx = Math.sin(this.heading);
    const fz = -Math.cos(this.heading);
    const reach = this.boat.ship ? this.boat.length * 0.32 : 2;
    const wide = this.boat.ship ? this.boat.beam * 0.6 : 1.2;
    const fore = waveHeight(x + fx * reach, z + fz * reach, t, this.sea);
    const aft = waveHeight(x - fx * reach, z - fz * reach, t, this.sea);
    const mid = waveHeight(x, z, t, this.sea);
    const y = this.boat.ship ? mid * 0.4 + (fore + aft) * 0.3 : mid;
    this.boat.root.position.set(x, y - 0.32, z);
    this.boat.root.rotation.y = -this.heading;
    // Pitch and roll follow the sea surface, plus tilt from waves and whirlpools.
    const ahead = fore - aft;
    const side = waveHeight(x - fz * wide, z + fx * wide, t, this.sea) - waveHeight(x + fz * wide, z - fx * wide, t, this.sea);
    this.roll *= Math.exp(-3 * dt);
    const tiltRoll = (this.tilt / 100) * 0.55 * Math.sin(t * 5);
    // Under a press of sail she leans away from the wind.
    const tr = this.boat.trim;
    const heel = this.boat.ship ? -Math.sin(tr.wind) * tr.fill * tr.set * 0.07 : 0;
    if (this.capsizeT > 0) {
      this.capsizeT += dt;
      this.boat.body.rotation.z = Math.min(Math.PI, this.capsizeT * 2.5);
      this.boat.root.position.y -= Math.min(1.2, this.capsizeT * 0.8) * (this.boat.beam / 1.6);
    } else {
      this.boat.body.rotation.x = Math.atan(ahead / (reach * 2)) * 0.8;
      this.boat.body.rotation.z = Math.atan(side / (wide * 2)) * (this.boat.ship ? 0.5 : 0.8) + this.roll + tiltRoll * (this.boat.ship ? 0.6 : 1) + heel;
    }
    const blink = this.invulnerable > 0 && this.state === 'sailing' && this.hull < this.maxHull && Math.floor(t * 10) % 2 === 0;
    this.boat.root.visible = !blink;
    this.boat.update(dt, t, false);
    this.drawSwimmer(dt);

    // The wake (hull foam, bow wave, V and churned trail) is drawn by the sea shader: see Water.setBoat.
    for (const f of this.foam) {
      f.life -= dt * (f.mesh.userData.trail ? 0.55 : 1.2);
      const mat = f.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, f.life) * (f.mesh.userData.trail ? 0.45 : 0.9);
      if (f.mesh.userData.trail) {
        f.mesh.scale.multiplyScalar(1 + dt * 0.9);
        const d = f.mesh.userData.drift as THREE.Vector2;
        f.mesh.position.x += d.x * dt;
        f.mesh.position.z += d.y * dt;
        f.mesh.position.y = waveHeight(f.mesh.position.x, f.mesh.position.z, t, this.sea) + 0.12;
      } else if (f.mesh instanceof THREE.Mesh && f.mesh.geometry === SPRAY_GEO) {
        f.mesh.lookAt(this.camera.position);
        const v = f.mesh.userData.v as THREE.Vector3;
        v.y -= 9 * dt;
        f.mesh.position.addScaledVector(v, dt);
      } else {
        const v = f.mesh.userData.v as THREE.Vector3;
        v.y -= 9 * dt;
        f.mesh.position.addScaledVector(v, dt);
      }
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        mat.dispose();
      }
    }
    this.foam = this.foam.filter((f) => f.life > 0);
  }

  private snapCamera(): void {
    this.updateCamera(1, true);
  }

  private updateCamera(dt: number, snap = false): void {
    const b = this.boat.root.position;
    const fx = Math.sin(this.heading);
    const fz = -Math.cos(this.heading);
    const title = this.state === 'title' || this.state === 'arrived';
    // While the giant squid passes, the view lifts to look down into the water at it.
    this.deepLift += ((this.deep.active ? 1 : 0) - this.deepLift) * (1 - Math.exp(-0.8 * dt));
    // Longer boats (and ones with a mast) pull the camera back and up to keep them in frame.
    const big = Math.max(0, this.boat.length - 4.2);
    const back = 9 + big * 0.6 + this.deepLift * 2;
    const up = 4.2 + big * 0.35 + this.deepLift * 7;
    const desired = new THREE.Vector3(b.x - fx * back, Math.max(b.y, 0) + up, b.z - fz * back);
    // Big ships are seen whole, from off the starboard quarter, so the sails don't hide the
    // sea ahead. A tall phone screen is narrow: stand further back and closer astern.
    const cam = title ? undefined : this.boat.ship?.plan.camera;
    const tall = Math.max(0, 1 - this.camera.aspect);
    if (cam) {
      const k = 1 + tall * 0.35;
      const off = cam.side * (1 - tall * 0.35);
      desired.set(b.x - fx * cam.back * k - fz * off, Math.max(b.y, 0) + cam.up * k + this.deepLift * 7, b.z - fz * cam.back * k + fx * off);
    }
    if (title) {
      // Slow orbit around the boat on the title screen.
      const a = this.elapsed * 0.15 + 2.4;
      desired.set(b.x + Math.sin(a) * 9, 3, b.z + Math.cos(a) * 9);
    }
    const look = title ? new THREE.Vector3(b.x, b.y + 1, b.z) : new THREE.Vector3(b.x + fx * (8 + this.deepLift * 3), b.y + 1.2 - this.deepLift * 2, b.z + fz * (8 + this.deepLift * 3));
    if (cam) look.set(b.x + fx * cam.ahead, b.y + cam.lookUp, b.z + fz * cam.ahead);
    const k = snap ? 1 : 1 - Math.exp(-3.5 * dt);
    this.camPos.lerp(desired, k);
    this.camLook.lerp(look, snap ? 1 : 1 - Math.exp(-5 * dt));
    if (snap) {
      this.camPos.copy(desired);
      this.camLook.copy(look);
    }
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.6);
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.6;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.6;
    }
    this.camera.lookAt(this.camLook);
    // A burst pulls the view wider while it lasts.
    this.burstKick = Math.max(0, this.burstKick - dt * 2);
    const fov = baseFov() + (this.burstOn ? 6 : 0) + this.burstKick * 4;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  /** Bursting right now: key held, stamina left, not waiting for the bar to refill. */
  /** Start a burst: every stroke pulls 2x as hard until the stamina bar runs out. */
  private triggerBurst(): void {
    if (this.state !== 'sailing' || this.fishing || this.bursting) return;
    if (this.exhausted || this.stamina < TUNE.recoverAt) {
      this.hud.showBanner('Burst not ready yet', 1000);
      return;
    }
    this.bursting = true;
    this.burstKick = 1;
    this.hud.showBanner('BURST! Row hard!', 1200);
    audio.sfx('burst');
  }

  private get burstOn(): boolean {
    return this.bursting && !this.exhausted && this.stamina > 0 && this.state === 'sailing' && !this.fishing;
  }

  private summonDeep(): void {
    this.deepDone = true;
    if (this.leg.squidPass?.attack) this.deepAttackAt = this.elapsed + 6;
    this.deep.start(this.pos.x * S, this.pos.y * S, this.heading, Math.random() < 0.5 ? -1 : 1);
    audio.sfx('deep');
    this.hud.showBanner('Something vast is moving beneath the water...', 3200);
    setTimeout(() => {
      if (this.deep.active && !this.leg.squidPass?.attack) this.hud.showBanner('A giant squid! Keep still and let it pass.', 2800);
    }, 5000);
  }

  /** The giant squid lashes the boat (one plank) and wraps its arms round her: row hard to break free. */
  private deepAttack(): void {
    if (this.state !== 'sailing') return;
    if (this.useCharm('krakentooth', 'The kraken\'s tooth drove off the giant squid.')) {
      this.hud.showBanner('The kraken\'s tooth burns cold: the giant squid lets go and sinks away!', 3000);
      return;
    }
    if (this.invulnerable <= 0) this.damage(1);
    if (this.state !== 'sailing') return;
    const h: Squid = { kind: 'squid', x: this.pos.x, y: this.pos.y, radius: 0 };
    this.grab = { sq: { h, patch: new THREE.Mesh(), rest: 0 }, strokes: 0, t: 0 };
    this.tentacles.visible = true;
    this.shake = 1;
    audio.sfx('deep');
    audio.sfx('waveHit', { strength: 0.8 });
    this.hud.showBanner('The giant squid attacks! Row hard to break free!', 2800);
  }

  private releaseSquid(): void {
    this.grab = null;
    this.tentacles.visible = false;
  }

  private setWeather(w: 'clear' | 'storm', cold = this.leg?.cold ?? false): void {
    this.storm = w === 'storm';
    // Cold northern water: a paler, greyer sky, a weaker sun and a nearer haze.
    const chill = cold && !this.storm;
    // Volcanic ash: a brown haze, a coppery sun.
    const ashy = !!this.leg?.ash && !this.storm && !chill;
    // Warm southern water: a hot white sun and a bright blue-green sea.
    const warm = !!this.leg?.warm && !this.storm && !chill && !ashy;
    this.exposure = this.storm ? 0.42 : chill ? 0.58 : ashy ? 0.56 : warm ? 0.66 : 0.62;
    this.renderer.toneMappingExposure = this.exposure;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(this.storm ? 0x5d6b78 : chill ? 0xb8c6cf : ashy ? 0x9a8068 : HORIZON);
    fog.near = this.storm ? 90 : chill ? 140 : ashy ? 130 : 180;
    fog.far = this.storm ? 520 : chill ? 720 : ashy ? 680 : 900;
    // Overcast: a flat grey sky, no sun path on the water, greyer reflections.
    this.skyDome.visible = !this.storm;
    this.scene.background = this.storm ? new THREE.Color(0x5d6b78) : null;
    this.sun.intensity = this.storm ? 1.1 : chill ? 2.4 : ashy ? 2.3 : warm ? 3.7 : 3.2;
    const wu = this.water.uniforms;
    (wu.uSunColour.value as THREE.Color).setRGB(...((this.storm ? [0.08, 0.08, 0.09] : chill ? [0.85, 0.88, 0.9] : ashy ? [1.0, 0.72, 0.48] : [1.0, 0.93, 0.8]) as [number, number, number]));
    (wu.uZenith.value as THREE.Color).set(this.storm ? 0x4a5662 : chill ? 0x4d7896 : ashy ? 0x6a6a72 : ZENITH);
    (wu.uHorizon.value as THREE.Color).set(this.storm ? 0x5d6b78 : chill ? 0xb8c6cf : ashy ? 0x9a8068 : HORIZON);
    (wu.uDeep.value as THREE.Color).set(warm ? 0x03405a : 0x02253d);
    (wu.uShallow.value as THREE.Color).set(warm ? 0x169a98 : 0x0f6a78);
    wu.uFogNear.value = fog.near;
    wu.uFogFar.value = fog.far;
    // Breaking whitecaps: a gale whips the sea white, warm trade-wind seas stay calmer.
    this.water.setWhitecaps(this.storm ? 0.9 : chill ? 0.5 : warm ? 0.22 : 0.32);
    this.fogBase = { near: fog.near, far: fog.far, colour: fog.color.clone() };
    this.rain.visible = this.storm;
    this.cloudRing.visible = !this.storm;
  }

  private updateWorld(dt: number): void {
    const b = this.boat.root.position;
    this.updateFog(dt);
    for (const a of this.adrift) {
      const p = a.g.position;
      if (a.p.kind === 'wreck') {
        // The wreck drifts slowly back and forth across the way.
        const base = (a.g.userData.baseX ??= a.p.x) as number;
        a.p.x = base + Math.sin(this.elapsed * 0.05) * 160;
        p.x = a.p.x * S;
      }
      p.y = waveHeight(p.x, p.z, this.elapsed, this.sea) - 0.15;
      a.g.rotation.y += dt * 0.15;
      const glint = a.g.getObjectByName('glint') as THREE.Sprite | undefined;
      if (glint) glint.scale.setScalar(1.6 + (0.5 + 0.5 * Math.sin(this.elapsed * 2.6 + p.x)) * 2.2);
    }
    // Wedged chests glint so they catch the eye from far off.
    for (const c of this.cliffLoot) {
      const g = c.chest.getObjectByName('glint') as THREE.Sprite | undefined;
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 3.1);
      if (g) g.scale.setScalar(2 + pulse * 2.5);
      const l = c.chest.getObjectByName('glintLight') as THREE.PointLight | undefined;
      if (l) l.intensity = 3 + pulse * 6;
    }
    // The ship settles by the stern and slips under over a couple of minutes; wreckage bobs.
    if (this.wreck) {
      const w = this.wreck;
      if (this.state === 'sailing') w.t += dt;
      const k = Math.min(1, w.t / 140);
      w.g.position.y = -1.2 - k * 13 + Math.sin(this.elapsed * 0.6) * 0.2;
      w.g.rotation.x = 0.12 + k * 0.35;
      w.g.rotation.z = 0.32 + k * 0.1 + Math.sin(this.elapsed * 0.5) * 0.02;
      w.g.visible = k < 1;
    }
    for (const f of this.flotsam) {
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      f.m.position.set(f.x, waveHeight(f.x, f.z, this.elapsed, this.sea) - 0.05, f.z);
      f.m.rotation.y += f.spin * dt;
    }
    // Storm cells drift; their rain falls and bolts fade.
    for (const c of this.cells) {
      c.g.position.set(c.x * S, 0, c.y * S);
      const pos = c.rain.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i += 2) {
        let y = pos.getY(i) - 40 * dt;
        if (y < -1) y += 40;
        pos.setY(i, y);
        pos.setY(i + 1, y + 1.6);
      }
      pos.needsUpdate = true;
      if (c.boltT > 0) {
        c.boltT -= dt;
        // The bolt is in world space; undo the group offset.
        c.bolt.position.set(-c.x * S, 0, -c.y * S);
        if (c.boltT <= 0) c.bolt.visible = false;
      }
    }
    if (!this.storm && this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 3);
      this.renderer.toneMappingExposure = this.exposure + this.flash * 0.6;
    }
    // Squid tentacles curl up around the boat while it holds on.
    if (this.grab) {
      this.tentacles.position.copy(b);
      this.tentacles.rotation.y = this.boat.root.rotation.y;
      const wide = this.boat.beam / 1.6;
      this.tentacles.scale.set(wide, 1 + (wide - 1) * 0.75, this.boat.length / 4.2);
      const rise = Math.min(1, this.grab.t * 2);
      this.tentacles.children.forEach((c, i) => {
        c.position.y = -2.6 + rise * 2.4 + Math.sin(this.elapsed * 2.4 + i) * 0.15;
        c.rotation.z = (c.userData.lean as number) + Math.sin(this.elapsed * 1.8 + i * 1.7) * 0.18;
      });
    }
    this.deep.update(dt, this.elapsed, this.sea, this.pos.x * S, this.pos.y * S);
    this.life.tick(dt, this.elapsed, this.sea, this.lifeHost);
    this.tickFleet(dt);
    this.north.tick(dt, this.elapsed, this.sea, this.lifeHost, this.camera);
    this.fire.tick(dt, this.elapsed, this.sea, this.lifeHost, this.camera);
    this.wind.tick(dt, this.elapsed, this.sea, this.lifeHost);
    this.hail.tick(dt, this.elapsed, this.sea, this.lifeHost);
    this.warm.tick(dt, this.elapsed, this.sea, this.lifeHost);
    this.dolphins.tick(dt, this.elapsed, this.sea, this.lifeHost);
    this.whalePods.tick(dt, this.elapsed, this.sea, this.lifeHost);
    this.gulls.tick(dt, this.elapsed, this.sea, this.lifeHost, this.isleCentre());
    this.tickEncounters(dt);
    for (const q of this.squids) {
      (q.patch.material as THREE.MeshBasicMaterial).opacity = 0.4 + 0.15 * Math.sin(this.elapsed * 0.9 + q.h.x);
      q.patch.position.y = waveHeight(q.patch.position.x, q.patch.position.z, this.elapsed, this.sea) + 0.08;
    }
    if (this.storm && this.state !== 'title') {
      // Rain falls in a box that travels with the camera; lightning now and then.
      this.rain.position.copy(this.camera.position);
      const pos = this.rain.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - 38 * dt;
        if (y < -12) y += 30;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
      this.flash = Math.max(0, this.flash - dt * 3);
      if (Math.random() < dt * 0.06) {
        this.flash = 1;
        audio.sfx('waveHit', { strength: 0.4 });
      }
      this.renderer.toneMappingExposure = 0.42 + this.flash * 0.9;
    }
    // The sea surface only draws the few nearest whirlpools and currents: put those first.
    this.sea.whirls.sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z));
    const bandGap = (q: BandSpec) => (b.z < q.z0 ? q.z0 - b.z : b.z > q.z1 ? b.z - q.z1 : 0);
    this.sea.bands.sort((p, q) => bandGap(p) - bandGap(q));
    this.water.update(this.elapsed, b, this.sea);
    {
      const bp = this.boat.root.position;
      const spd = this.state === 'sailing' ? THREE.MathUtils.clamp((this.vel.length() * S) / 6, 0, 1) : 0;
      this.water.setBoat(bp.x, bp.z, Math.sin(this.heading), -Math.cos(this.heading), this.boat.length / 2, this.boat.beam / 2, spd, dt);
    }
    this.cloudRing.position.set(b.x, 0, b.z);
    this.sun.position.copy(b).addScaledVector(this.sunDir, 120);
    this.sun.target.position.copy(b);
    // Rock foam rises and falls with the swell.
    for (const f of this.rockFoam) {
      const w = new THREE.Vector3();
      f.getWorldPosition(w);
      f.position.y = waveHeight(w.x, w.z, this.elapsed, this.sea) + 0.35;
      (f as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = 0.3 + 0.2 * Math.sin(this.elapsed * 2 + w.x);
    }
  }

  /**
   * Wandering whirlpools swing east and west (their gusts aim at the eye wherever it is),
   * and tide races slacken and turn. Both move the leg's own hazard data, so the physics,
   * the chart and the sea surface all follow; loadLeg puts it back.
   */
  private moveTidesAndWhirls(): void {
    const t = this.elapsed;
    for (const w of this.wanders) {
      const wd = w.h.wander!;
      w.h.x = Math.min(this.leg.width - w.h.radius * 0.4, Math.max(w.h.radius * 0.4, w.x + wd.range * Math.sin((t / wd.period) * Math.PI * 2 + (wd.phase ?? 0))));
      w.spec.x = w.h.x * S;
    }
    for (const td of this.tides) {
      const tide = td.h.tide!;
      const f = Math.sin((t / tide.period) * Math.PI * 2 + (tide.phase ?? 0));
      // Slack water for a few seconds round each turn, then the race builds again.
      const k = Math.min(1, Math.max(0, (Math.abs(f) - 0.12) / 0.5));
      const sign = f >= 0 ? 1 : -1;
      td.h.dx = td.dx * sign;
      td.h.dy = td.dy * sign;
      td.h.strength = td.strength * k;
      td.spec.dx = td.h.dx;
      td.spec.dz = td.h.dy;
      if (sign !== td.sign) {
        td.sign = sign;
        const near = this.pos.y > td.h.y - 700 && this.pos.y < td.h.y + td.h.height + 700;
        if (near && this.state === 'sailing') {
          const way = Math.abs(td.h.dy) > Math.abs(td.h.dx) ? (td.h.dy > 0 ? 'south, against you' : 'north, with you') : td.h.dx > 0 ? 'east' : 'west';
          this.hud.showBanner(`The tide has turned! The race runs ${way} now.`, 2800);
        }
      }
    }
  }

  /** Music follows where you are; the whirlpool rumbles as you near it, wind picks up with big swells. */
  private updateAudio(): void {
    audio.setScene(this.mode === 'island' ? 'island' : this.state === 'title' ? 'title' : 'sea');
    if (this.mode !== 'sea') return;
    let pull = 0;
    for (const h of this.leg.hazards) {
      if (h.kind !== 'whirlpool') continue;
      const d = Math.hypot(h.x - this.pos.x, h.y - this.pos.y);
      pull = Math.max(pull, 1 - d / (h.radius * 1.6));
    }
    audio.setWhirlpool(this.state === 'sailing' ? Math.max(0, pull) : 0);
    audio.setRoughness(Math.min(1, this.waves.reduce((m, w) => Math.max(m, w.swell.amp / 3.2), 0)));
  }

  /** Playtesting helpers from the console: game.teleport(700, 3500). */
  teleport(x: number, y: number): void {
    this.pos.set(x, y);
    this.vel.set(0, 0);
    this.syncBoat(0);
    this.snapCamera();
  }

  /** Run the simulation forward without drawing (for testing on slow machines). */
  /** Playtesting: jump the day clock (0 midnight, 0.5 noon). */
  timeOfDay(f: number): void {
    setTimeOfDay(f);
  }

  advance(seconds: number): void {
    for (let t = 0; t < seconds; t += 1 / 30) {
      this.elapsed += 1 / 30;
      if (this.state === 'sailing') this.simulate(1 / 30);
      this.updateWaves(1 / 30);
      this.life.tick(1 / 30, this.elapsed, this.sea, this.lifeHost);
      this.tickFleet(1 / 30);
      this.north.tick(1 / 30, this.elapsed, this.sea, this.lifeHost, this.camera);
      this.fire.tick(1 / 30, this.elapsed, this.sea, this.lifeHost, this.camera);
      this.wind.tick(1 / 30, this.elapsed, this.sea, this.lifeHost);
      this.hail.tick(1 / 30, this.elapsed, this.sea, this.lifeHost);
      this.warm.tick(1 / 30, this.elapsed, this.sea, this.lifeHost);
      this.dolphins.tick(1 / 30, this.elapsed, this.sea, this.lifeHost);
      this.whalePods.tick(1 / 30, this.elapsed, this.sea, this.lifeHost);
      this.gulls.tick(1 / 30, this.elapsed, this.sea, this.lifeHost, this.isleCentre());
      this.tickEncounters(1 / 30);
      this.syncBoat(1 / 30);
      this.updateCamera(1 / 30);
    }
  }

  debugState(): Record<string, number | string | boolean> {
    return { x: this.pos.x, y: this.pos.y, heading: this.heading, speed: this.vel.length(), stamina: this.stamina, exhausted: this.exhausted, tilt: this.tilt, hull: this.hull, state: this.state };
  }

  newVoyage(): void {
    clearSave();
    this.save = freshSave();
    writeSave(this.save);
  }

  /** A treat for Penny in the boat: she sits up, gulps it and wags (stefanos). */
  private treatPenny(): void {
    const treats = this.save.treats ?? 3;
    if (treats <= 0) {
      this.hud.showBanner('No treats left: the tackle & bait shop sells them', 2000);
      return;
    }
    this.save.treats = treats - 1;
    writeSave(this.save);
    this.boat.dog?.treat();
    this.hud.showBanner(`Penny sits up, gulps it down and wags. ${this.save.treats} left`, 2200);
  }

  /** The island scene, for testing from the console. */
  get island(): IslandMode {
    return this.isleMode;
  }

  goIsland(id = 1): void {
    this.enterIsland(id, false);
  }
}

/** Four curling tentacles that rise out of the sea around a grabbed boat. */
function squidTentacles(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x7a2f3f, roughness: 0.35, metalness: 0 });
  const spots: [number, number, number][] = [
    [-1.2, -1.0, 0.35],
    [1.2, -0.6, -0.35],
    [-1.1, 1.2, 0.25],
    [1.15, 1.4, -0.3],
  ];
  for (const [x, z, lean] of spots) {
    const side = Math.sign(x);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.1 * side, 0.9, 0),
      new THREE.Vector3(-0.15 * side, 1.7, 0.1),
      new THREE.Vector3(-0.55 * side, 2.2, 0.15),
      new THREE.Vector3(-0.8 * side, 2.0, 0.2),
    ]);
    const geo = new THREE.TubeGeometry(curve, 24, 0.13, 8, false);
    // Taper toward the tip.
    const p = geo.attributes.position as THREE.BufferAttribute;
    const pts = curve.getSpacedPoints(24);
    for (let i = 0; i < p.count; i++) {
      const seg = Math.floor(i / 9);
      const k = 1 - Math.min(24, seg) / 24;
      const c = pts[Math.min(24, seg)];
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * (0.25 + 0.75 * k), c.y + (p.getY(i) - c.y) * (0.25 + 0.75 * k), c.z + (p.getZ(i) - c.z) * (0.25 + 0.75 * k));
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, -2.6, z);
    m.userData.lean = lean;
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

/** Rain streaks in a 40 x 30 x 40 box around the camera. */
function rainDrops(): THREE.LineSegments {
  const n = 1400;
  const pos = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const x = (Math.random() - 0.5) * 40;
    const y = Math.random() * 30 - 12;
    const z = (Math.random() - 0.5) * 40;
    pos.set([x, y, z, x - 0.05, y + 0.7, z], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const r = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xb8c4cf, transparent: true, opacity: 0.35 }));
  r.frustumCulled = false;
  return r;
}

let puffTex: THREE.CanvasTexture | null = null;
/** A cauliflower cloud puff: many soft lumps, so a cloud reads as billows, not blobs. */
function cloudPuff(): THREE.CanvasTexture {
  if (puffTex) return puffTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * 38;
    const x = 64 + Math.cos(a) * d;
    const y = 70 + Math.sin(a) * d * 0.75 - (34 - d) * 0.4;
    const r = 14 + rnd() * 18;
    const g = ctx.createRadialGradient(x, y - r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.32)');
    g.addColorStop(0.55, 'rgba(225,228,232,0.2)');
    g.addColorStop(1, 'rgba(200,205,210,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  // Shaded underside on every puff.
  ctx.globalCompositeOperation = 'source-atop';
  const under = ctx.createLinearGradient(0, 50, 0, 110);
  under.addColorStop(0, 'rgba(0,0,0,0)');
  under.addColorStop(1, 'rgba(40,45,55,0.55)');
  ctx.fillStyle = under;
  ctx.fillRect(0, 0, 128, 128);
  puffTex = new THREE.CanvasTexture(c);
  puffTex.colorSpace = THREE.SRGBColorSpace;
  return puffTex;
}

let curtainTex: THREE.CanvasTexture | null = null;
/** A falling-rain curtain: streaky grey, thick under the cloud and thinning to the sea. */
function rainCurtain(): THREE.CanvasTexture {
  if (curtainTex) return curtainTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 420; i++) {
    const x = rnd() * 256;
    const w = 1 + rnd() * 5;
    const a = 0.06 + rnd() * 0.14;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, `rgba(200,208,216,${a * 1.6})`);
    g.addColorStop(0.7, `rgba(200,208,216,${a})`);
    g.addColorStop(1, 'rgba(200,208,216,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, 128);
    ctx.fillRect(x - 256, 0, w, 128);
  }
  curtainTex = new THREE.CanvasTexture(c);
  curtainTex.wrapS = THREE.RepeatWrapping;
  curtainTex.colorSpace = THREE.SRGBColorSpace;
  return curtainTex;
}

/** A storm cell's art: a towering, sunlit thunderhead over a dark base, a grey rain shaft under it, and a bolt line. */
function stormCellArt(r: number): { g: THREE.Group; rain: THREE.LineSegments; bolt: THREE.Line } {
  const g = new THREE.Group();
  const tex = softDot();
  const puff = cloudPuff();
  // Dark, flat base.
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2;
    const rr = Math.sqrt(Math.random()) * r * 0.95;
    const shade = 0.22 + Math.random() * 0.06;
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: new THREE.Color(shade, shade * 1.04, shade * 1.12), transparent: true, opacity: 1, depthWrite: false, fog: false }));
    m.userData.base = m.material.color.clone();
    m.position.set(Math.cos(a) * rr, 42 + Math.random() * 6, Math.sin(a) * rr);
    m.scale.set(r * (0.45 + Math.random() * 0.25), r * (0.22 + Math.random() * 0.1), 1);
    g.add(m);
  }
  // Billowing towers above, lit by the sun from the top.
  for (let i = 0; i < 80; i++) {
    const a = Math.random() * Math.PI * 2;
    const rr = Math.sqrt(Math.random()) * r * 0.7;
    const h = Math.random();
    const shade = 0.36 + h * 0.34 + Math.random() * 0.04;
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: new THREE.Color(shade, shade * 1.02, shade * 1.06), transparent: true, opacity: 1, depthWrite: false, fog: false }));
    m.userData.base = m.material.color.clone();
    m.position.set(Math.cos(a) * rr, 48 + h * r * 0.5, Math.sin(a) * rr);
    const sc = r * (0.5 + Math.random() * 0.3) * (1 - h * 0.35);
    m.scale.set(sc, sc * 0.8, 1);
    g.add(m);
  }
  // The rain shaft: a streaky grey curtain hanging from the base to the sea.
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.72, r * 0.85, 44, 40, 1, true),
    new THREE.MeshBasicMaterial({ map: rainCurtain(), color: 0x8c98a6, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, fog: false }),
  );
  (shaft.material as THREE.MeshBasicMaterial).map!.repeat.set(4, 1);
  shaft.position.y = 21;
  shaft.userData.base = new THREE.Color(0x8c98a6);
  g.add(shaft);
  const n = isTouch ? 2500 : 5000;
  const pts = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const rr = Math.sqrt(Math.random()) * r * 0.85;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    const y = Math.random() * 40;
    pts.set([x, y, z, x - 0.15, y + 1.6, z], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  const rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaab8c4, transparent: true, opacity: 0.22, fog: false }));
  rain.frustumCulled = false;
  g.add(rain);
  // A soft dark shadow on the water under the cloud.
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ map: tex, color: 0x0a1218, transparent: true, opacity: 0.5, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.3;
  shadow.scale.setScalar(1.4);
  g.add(shadow);
  const bolt = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf4f6ff, fog: false }));
  bolt.visible = false;
  bolt.frustumCulled = false;
  g.add(bolt);
  return { g, rain, bolt };
}

// Last in the file on purpose: starting the game builds leg 1 at once, and that uses the
// textures and other `let`s declared above. Anything declared below this line would crash it.
new Game();
