// Sailors waiting in each island's tavern. Each has one stat.
// Rowing: adds steady thrust and stamina on oar boats.
// Sailing: the sail fills faster (grade 3 and up).
// Lookout: hazards show earlier (a warning marker at the screen edge).

/**
 * What a hand is good at. Rowers pull an oar, sailors set and trim a sail, lookouts
 * call hazards early, a helmsman keeps a long boat steady and beam-on to nothing,
 * a carpenter patches sprung planks at sea, and gunners serve a warship's bombards.
 */
export type CrewStat = 'rowing' | 'sailing' | 'lookout' | 'helm' | 'carpenter' | 'gunner';

export interface CrewData {
  id: string;
  name: string;
  stat: CrewStat;
  /** One-time hiring fee. */
  fee: number;
  /** Paid on every landing. If the player cannot pay, one hand leaves. */
  wage: number;
  /** Portrait colours: shirt, hair, skin. */
  look: { shirt: string; hair: string; skin: string };
  line: string;
}

export const CREW: CrewData[] = [
  // Gull Rock tavern
  { id: 'mara', name: 'Mara', stat: 'rowing', fee: 30, wage: 4, look: { shirt: '#3f7fae', hair: '#4a2f1f', skin: '#f0c08a' }, line: 'I can row till sundown.' },
  { id: 'teo', name: 'Teo', stat: 'rowing', fee: 45, wage: 6, look: { shirt: '#5f9e4a', hair: '#14141c', skin: '#c08a55' }, line: 'Strong arms, quiet mouth.' },
  { id: 'old-finn', name: 'Old Finn', stat: 'lookout', fee: 25, wage: 3, look: { shirt: '#7b7f8a', hair: '#d8eef5', skin: '#f0c08a' }, line: 'I see weather a mile off.' },
  // Saltmarsh Key tavern
  { id: 'ines', name: 'Ines', stat: 'sailing', fee: 60, wage: 7, look: { shirt: '#d9534f', hair: '#8a5a33', skin: '#e8cf8e' }, line: 'Give me a sail and some wind.' },
  { id: 'bo', name: 'Bo', stat: 'rowing', fee: 50, wage: 6, look: { shirt: '#c99a1e', hair: '#4a2f1f', skin: '#8a5a33' }, line: 'Point me at the horizon.' },
  { id: 'pell', name: 'Pell', stat: 'sailing', fee: 70, wage: 8, look: { shirt: '#2b6190', hair: '#ffd34d', skin: '#f0c08a' }, line: 'Twelve years on skiffs.' },
  { id: 'hal', name: 'Hal', stat: 'rowing', fee: 65, wage: 7, look: { shirt: '#8a3b2f', hair: '#2b1d14', skin: '#a8703f' }, line: 'Rowed whalers for ten years.' },
  { id: 'sola', name: 'Sola', stat: 'lookout', fee: 55, wage: 6, look: { shirt: '#6a4f8a', hair: '#c9c9c9', skin: '#e8cf8e' }, line: 'I can spot a fin at a mile.' },
  { id: 'kit', name: 'Kit', stat: 'sailing', fee: 85, wage: 9, look: { shirt: '#2f6b5a', hair: '#d06a2a', skin: '#f0c08a' }, line: 'Sails, ropes, knots. All of it.' },
  { id: 'wat', name: 'Wat', stat: 'carpenter', fee: 60, wage: 6, look: { shirt: '#7a5a3a', hair: '#5a3a22', skin: '#e8cf8e' }, line: 'Bring me a plank and a mallet.' },
  { id: 'aldous', name: 'Aldous', stat: 'helm', fee: 90, wage: 9, look: { shirt: '#3a3f5a', hair: '#9a9a9a', skin: '#d8a878' }, line: 'I have held a tiller through worse.' },
  { id: 'joan', name: 'Joan', stat: 'carpenter', fee: 70, wage: 7, look: { shirt: '#5a7a4a', hair: '#8a3a1a', skin: '#f0c08a' }, line: 'No leak I cannot stop.' },
  { id: 'wren', name: 'Wren', stat: 'lookout', fee: 40, wage: 5, look: { shirt: '#4fa354', hair: '#14141c', skin: '#c08a55' }, line: 'Squid leave ripples. I watch.' },
  // Skerry Holm tavern
  { id: 'eirik', name: 'Eirik', stat: 'helm', fee: 110, wage: 10, look: { shirt: '#4a5a6a', hair: '#d8b868', skin: '#f0c8a0' }, line: 'I have steered through ice since I was a boy.' },
  { id: 'gudrun', name: 'Gudrun', stat: 'rowing', fee: 80, wage: 8, look: { shirt: '#7a3a3a', hair: '#e0c080', skin: '#f0c8a0' }, line: 'Cold makes me row harder.' },
  { id: 'brand', name: 'Brand', stat: 'lookout', fee: 70, wage: 7, look: { shirt: '#3a4a3a', hair: '#8a4a2a', skin: '#e8c098' }, line: 'I can tell a berg from a cloud at dusk.' },
  { id: 'agnes', name: 'Agnes', stat: 'sailing', fee: 95, wage: 9, look: { shirt: '#5a4a7a', hair: '#3a2a1a', skin: '#e8cf8e' }, line: 'Ten winters on the Iceland run.' },
  { id: 'osric', name: 'Osric', stat: 'carpenter', fee: 85, wage: 8, look: { shirt: '#6a5a3a', hair: '#bcbcbc', skin: '#d8a878' }, line: 'Ice cracks planks. I mend them.' },
  // Brimstone Isle tavern
  { id: 'rafael', name: 'Rafael', stat: 'helm', fee: 140, wage: 12, look: { shirt: '#8a3a2a', hair: '#1a1410', skin: '#b07848' }, line: 'I steered a galley past the burning mountain twenty times.' },
  { id: 'beatriz', name: 'Beatriz', stat: 'sailing', fee: 120, wage: 11, look: { shirt: '#3a5a7a', hair: '#2a1a10', skin: '#c08a55' }, line: 'I can feel the wind shift before the sail does.' },
  { id: 'tomas', name: 'Tomas', stat: 'rowing', fee: 95, wage: 9, look: { shirt: '#6a6a3a', hair: '#3a2a1a', skin: '#c8905a' }, line: 'Arms like an anchor cable. Try me.' },
  { id: 'yusuf', name: 'Yusuf', stat: 'gunner', fee: 160, wage: 14, look: { shirt: '#4a3a5a', hair: '#141414', skin: '#8a5a33' }, line: 'Give me a bombard and those pirates will think twice.' },
  { id: 'leonor', name: 'Leonor', stat: 'carpenter', fee: 110, wage: 10, look: { shirt: '#7a5a3a', hair: '#5a3a22', skin: '#e0b080' }, line: 'Steam splits planks. I can mend them faster than it splits them.' },
  { id: 'godfrey', name: 'Godfrey', stat: 'gunner', fee: 180, wage: 15, look: { shirt: '#5a2a2a', hair: '#6a6a6a', skin: '#d8a878' }, line: 'Three sloops? Then I want three bombards.' },
  { id: 'maud', name: 'Maud', stat: 'lookout', fee: 120, wage: 10, look: { shirt: '#4a6a4a', hair: '#8a4a22', skin: '#f0c8a0' }, line: 'I see a squall on the water long before it hits you.' },
  { id: 'piers', name: 'Piers', stat: 'sailing', fee: 140, wage: 12, look: { shirt: '#2a4a6a', hair: '#c8a060', skin: '#e8b890' }, line: 'Reef the sail before the gust, not after. That is all sailing is.' },
  { id: 'johanna', name: 'Johanna', stat: 'helm', fee: 150, wage: 13, look: { shirt: '#6a4a2a', hair: '#2a1a10', skin: '#d0a070' }, line: 'I held a cog off the rocks in a gale. I can hold yours.' },
  { id: 'watkin', name: 'Watkin', stat: 'rowing', fee: 105, wage: 9, look: { shirt: '#5a5a4a', hair: '#4a3a2a', skin: '#c89868' }, line: 'Row into the wind all day. Pay me in ale.' },
  { id: 'colm', name: 'Colm', stat: 'rowing', fee: 115, wage: 10, look: { shirt: '#4a5a3a', hair: '#8a3a1a', skin: '#f0c8a8' }, line: 'The monks rowed to this rock in a leather boat. I can row you off it.' },
  { id: 'aine', name: 'Aine', stat: 'lookout', fee: 130, wage: 11, look: { shirt: '#3a4a6a', hair: '#c8a070', skin: '#f2d0b0' }, line: 'I can tell a glacier from a cloud at ten miles.' },
  { id: 'ragnhild', name: 'Ragnhild', stat: 'helm', fee: 165, wage: 14, look: { shirt: '#6a2a2a', hair: '#e0c890', skin: '#f0d0b8' }, line: 'Steer between two moving bergs? I have done it drunk.' },
  { id: 'thorkel', name: 'Thorkel', stat: 'gunner', fee: 190, wage: 16, look: { shirt: '#2a2a3a', hair: '#8a6a4a', skin: '#e0b890' }, line: 'That great black ship? I know how she fights. Hire me.' },
  { id: 'una', name: 'Una', stat: 'carpenter', fee: 125, wage: 11, look: { shirt: '#5a4a2a', hair: '#2a1a10', skin: '#e8c0a0' }, line: 'Ice grinds a hull to splinters. I put the splinters back.' },
  { id: 'niall', name: 'Niall', stat: 'rowing', fee: 125, wage: 11, look: { shirt: '#3a5a3a', hair: '#6a3a1a', skin: '#f0c8a8' }, line: 'I rowed out here looking for this island. I will row you away from it.' },
  { id: 'sorcha', name: 'Sorcha', stat: 'sailing', fee: 160, wage: 13, look: { shirt: '#5a3a5a', hair: '#1a1a1a', skin: '#f2d0b8' }, line: 'I can sail through a squall without spilling the wind.' },
  { id: 'diarmuid', name: 'Diarmuid', stat: 'helm', fee: 175, wage: 15, look: { shirt: '#2a3a5a', hair: '#c8a060', skin: '#e8c0a0' }, line: 'Waves in sets of four? Count them and steer.' },
  { id: 'eithne', name: 'Eithne', stat: 'lookout', fee: 140, wage: 12, look: { shirt: '#4a6a5a', hair: '#a04a2a', skin: '#f4d4bc' }, line: 'I see the dark air on the water before you feel it.' },
  // Antillia tavern: Portuguese sailors whose grandfathers came with the bishops.
  { id: 'vasco', name: 'Vasco', stat: 'helm', fee: 190, wage: 16, look: { shirt: '#7a2a2a', hair: '#1a1410', skin: '#b88050' }, line: 'I steered round the Maelstrom twice. The third time I will charge you double.' },
  { id: 'catarina', name: 'Catarina', stat: 'lookout', fee: 160, wage: 13, look: { shirt: '#2a6a7a', hair: '#2a1a10', skin: '#c8905a' }, line: 'A swordfish fin at half a league. I never miss one.' },
  { id: 'duarte', name: 'Duarte', stat: 'rowing', fee: 140, wage: 12, look: { shirt: '#6a5a2a', hair: '#3a2a1a', skin: '#a87040' }, line: 'Weed grips the oars. My arms grip harder.' },
  { id: 'filipa', name: 'Filipa', stat: 'carpenter', fee: 150, wage: 13, look: { shirt: '#5a3a6a', hair: '#4a2a1a', skin: '#d8a070' }, line: 'A bill through the planks? I have plugged worse.' },
  { id: 'bartolomeu', name: 'Bartolomeu', stat: 'sailing', fee: 185, wage: 15, look: { shirt: '#2a3a6a', hair: '#8a8a8a', skin: '#c08a55' }, line: 'I will round any cape you like. Even the one at the end of the world.' },
  // Frisland tavern: northmen who fish the ice edge.
  { id: 'snorri', name: 'Snorri', stat: 'helm', fee: 200, wage: 17, look: { shirt: '#4a5a6a', hair: '#c8a060', skin: '#f0d0b0' }, line: 'I have steered between glaciers. Your little whirlpools do not scare me.' },
  { id: 'hallveig', name: 'Hallveig', stat: 'lookout', fee: 170, wage: 14, look: { shirt: '#6a4a3a', hair: '#e0c890', skin: '#f4d8c0' }, line: 'A rogue wave shows itself a league off, if you know how to look.' },
  { id: 'torvald', name: 'Torvald', stat: 'rowing', fee: 150, wage: 13, look: { shirt: '#3a4a3a', hair: '#8a5a2a', skin: '#e8c0a0' }, line: 'Hail on my back, oar in my hands. I have rowed through worse.' },
  { id: 'gisla', name: 'Gisla', stat: 'carpenter', fee: 160, wage: 14, look: { shirt: '#5a3a4a', hair: '#d0b070', skin: '#f0d0b8' }, line: 'Ice cracks planks. I mend them faster.' },
  { id: 'ketil', name: 'Ketil', stat: 'gunner', fee: 220, wage: 18, look: { shirt: '#2a2a3a', hair: '#5a5a5a', skin: '#e0b898' }, line: 'The great pirate ships come north for the whale oil. I send them home.' },
  // Icaria tavern: islanders who know the wandering whirlpools.
  { id: 'orm', name: 'Orm', stat: 'helm', fee: 215, wage: 18, look: { shirt: '#3a4a5a', hair: '#a07040', skin: '#ecc8a8' }, line: 'A whirlpool that walks is still a whirlpool. Watch its eye, not its rim.' },
  { id: 'thora', name: 'Thora', stat: 'lookout', fee: 180, wage: 15, look: { shirt: '#5a4a6a', hair: '#e8d0a0', skin: '#f4dcc4' }, line: 'In fog I hear the siren before she sings.' },
  { id: 'grim', name: 'Grim', stat: 'rowing', fee: 160, wage: 14, look: { shirt: '#4a3a2a', hair: '#3a2a1a', skin: '#e0b898' }, line: 'Pull against the wind? I pull against anything.' },
  { id: 'asa', name: 'Asa', stat: 'carpenter', fee: 170, wage: 15, look: { shirt: '#6a5a3a', hair: '#c89060', skin: '#f0d0b0' }, line: 'Swordfish bills, ice, cannon shot. All holes look alike to me.' },
  { id: 'halfdan', name: 'Halfdan', stat: 'gunner', fee: 230, wage: 19, look: { shirt: '#2a3a2a', hair: '#7a7a7a', skin: '#e4bc9c' }, line: 'The pirate ships out here are faster. So I aim further ahead.' },
  // Estotiland tavern: tide-wise folk of the western woods.
  { id: 'aonghus', name: 'Aonghus', stat: 'helm', fee: 225, wage: 19, look: { shirt: '#3a5a3a', hair: '#8a3a1a', skin: '#f0d0b8' }, line: 'Wait for the slack, then go. That is all there is to a tide race.' },
  { id: 'brigid', name: 'Brigid', stat: 'lookout', fee: 190, wage: 16, look: { shirt: '#6a3a3a', hair: '#b05a2a', skin: '#f4dcc8' }, line: 'Whales in the fog show a hump of grey. I see it first.' },
  { id: 'lucan', name: 'Lucan', stat: 'sailing', fee: 200, wage: 17, look: { shirt: '#4a4a6a', hair: '#2a1a10', skin: '#d8a878' }, line: 'I can read the Latin books here. And I can trim a sail.' },
  { id: 'mor', name: 'Mór', stat: 'carpenter', fee: 180, wage: 16, look: { shirt: '#5a4a3a', hair: '#4a2a1a', skin: '#ecc8a8' }, line: 'Oak from these woods. Your planks will hold.' },
  { id: 'dubhghall', name: 'Dubhghall', stat: 'gunner', fee: 240, wage: 20, look: { shirt: '#2a2a2a', hair: '#1a1a1a', skin: '#e0b090' }, line: 'Three great ships at once? Then I fire three times as fast.' },
  // Drogeo tavern: Basque whalers and wanderers at the end of the chart.
  { id: 'inigo', name: 'Iñigo', stat: 'helm', fee: 235, wage: 20, look: { shirt: '#5a2a2a', hair: '#2a1a10', skin: '#d8a070' }, line: 'I have hunted whales from here to the edge of the world.' },
  { id: 'maite', name: 'Maite', stat: 'lookout', fee: 200, wage: 17, look: { shirt: '#2a4a5a', hair: '#1a1a14', skin: '#d8a878' }, line: 'Fire falling from the sky? I watch where it lands.' },
  { id: 'ruadh', name: 'Ruadh', stat: 'rowing', fee: 175, wage: 15, look: { shirt: '#6a4a2a', hair: '#c05a20', skin: '#f4d8c0' }, line: 'Ash in my hair, oar in my hands.' },
  { id: 'eithne', name: 'Eithne', stat: 'carpenter', fee: 190, wage: 17, look: { shirt: '#4a5a4a', hair: '#e0c080', skin: '#f4dcc8' }, line: 'A burnt plank comes out as easy as a cracked one.' },
  { id: 'cadoc', name: 'Cadoc', stat: 'sailing', fee: 210, wage: 18, look: { shirt: '#3a3a5a', hair: '#6a4a2a', skin: '#e8c4a0' }, line: 'I sailed with the great ships once. I can sail yours.' },
  { id: 'fergal', name: 'Fergal', stat: 'gunner', fee: 210, wage: 17, look: { shirt: '#3a2a2a', hair: '#4a4a4a', skin: '#d8a880' }, line: 'Pirates out here are fast. My shot is faster.' },
];

/**
 * Extra hands so each shipwright's island has enough of every kind its biggest ship
 * needs (stefanos: Ben's Island had no carpenter and too few sailors for its ships).
 * [island, stat, how many, fee, wage]; ids are `i<island>-<stat>-<n>`.
 */
const EXTRA_HANDS: [number, CrewStat, number, number, number][] = [
  [3, 'rowing', 1, 60, 6],
  [4, 'rowing', 1, 75, 7],
  [5, 'sailing', 1, 110, 10],
  [5, 'rowing', 1, 90, 8],
  [6, 'sailing', 2, 130, 11],
  [6, 'carpenter', 1, 115, 10],
  [6, 'rowing', 1, 100, 9],
  [7, 'sailing', 3, 150, 12],
  [8, 'sailing', 5, 160, 13],
  [8, 'carpenter', 2, 140, 12],
  [8, 'gunner', 2, 190, 15],
  [9, 'sailing', 5, 175, 14],
  [9, 'carpenter', 1, 150, 13],
  [9, 'gunner', 3, 200, 16],
  // Added later: kept last so the hands above keep their names and looks.
  [7, 'sailing', 1, 165, 12],
  [9, 'sailing', 2, 200, 14],
  [9, 'gunner', 2, 215, 16],
  [10, 'sailing', 8, 190, 15],
  [10, 'carpenter', 1, 160, 14],
  [10, 'gunner', 4, 210, 17],
  [11, 'sailing', 8, 200, 16],
  [11, 'carpenter', 1, 170, 15],
  [11, 'gunner', 4, 220, 18],
  [12, 'sailing', 7, 210, 17],
  [12, 'carpenter', 1, 180, 16],
  [12, 'gunner', 4, 230, 19],
  [13, 'sailing', 7, 220, 18],
  [13, 'carpenter', 1, 190, 17],
  [13, 'gunner', 4, 240, 20],
];

const HAND_NAMES = ['Ralph', 'Amice', 'Hob', 'Isolde', 'Simkin', 'Mabel', 'Gil', 'Alys', 'Jankin', 'Edith', 'Hugh', 'Cecily', 'Roger', 'Emma', 'Dickon', 'Matilda', 'Perkin', 'Joanna', 'Wilkin', 'Avice', 'Geoffrey', 'Margery', 'Lambert', 'Sibyl', 'Nicholas', 'Beatrix', 'Tibbe', 'Rose', 'Adam', 'Elena', 'Ivo', 'Lettice', 'Baldwin'];
const HAND_LINES: Record<CrewStat, string> = {
  rowing: 'Give me an oar and a bench.',
  sailing: 'I have hauled sheets on the big ships.',
  lookout: 'Sharp eyes, me.',
  helm: 'I can hold her steady.',
  carpenter: 'Mallet, oakum, and I stop a leak.',
  gunner: 'I know the bombard and its powder.',
};
const SHIRTS = ['#6a4a3a', '#3a5a6a', '#5a6a3a', '#6a3a4a', '#4a4a6a', '#7a6a4a'];
const HAIRS = ['#2a1a10', '#5a3a22', '#8a5a33', '#c9c9c9', '#14141c', '#a0602a'];
const SKINS = ['#f0c08a', '#e8cf8e', '#d8a878', '#c08a55', '#a8703f', '#e0b080'];

let handNo = 0;
/** Ids of the extra hands waiting in an island's tavern. */
export const EXTRA_TAVERN: Record<number, string[]> = {};
for (const [isle, stat, n, fee, wage] of EXTRA_HANDS) {
  const had = (EXTRA_TAVERN[isle] ?? []).filter((id) => id.startsWith(`i${isle}-${stat}-`)).length;
  for (let k = 1; k <= n; k++) {
    const i = handNo++;
    const id = `i${isle}-${stat}-${had + k}`;
    CREW.push({
      id,
      name: HAND_NAMES[i % HAND_NAMES.length],
      stat,
      fee: fee + 5 * (k - 1),
      wage,
      look: { shirt: SHIRTS[i % SHIRTS.length], hair: HAIRS[(i * 5) % HAIRS.length], skin: SKINS[(i * 7) % SKINS.length] },
      line: HAND_LINES[stat],
    });
    (EXTRA_TAVERN[isle] ??= []).push(id);
  }
}

// Every hand you can hire goes by one of these names (stefanos, Dec 20), handed out in turn.
const DECK_NAMES = ['Henner', 'Chris', 'Peter', 'Bryan', 'Tatyana', 'Deino', 'Iran', 'Salvador', 'Carlos', 'Enrique', 'Sergio', 'Juan', 'Rayon', 'James', 'Mateo', 'Khedrup', 'Sevin', 'Irvin', 'Dino'];
CREW.forEach((c, i) => (c.name = DECK_NAMES[i % DECK_NAMES.length]));

/** How a hand takes the rough and the smooth (see systems/crewlife.ts). */
export interface Temper {
  /** One or two words for the crew page and the tavern. */
  word: string;
  /** How much of each knock to their mood they feel. */
  loss: number;
  /** How much of each lift to their mood they feel. */
  gain: number;
  /** Below this mood they stop working. */
  sulk: number;
}

/**
 * Every sailor has their own temper, by name (stefanos). Before this everyone felt half of
 * each knock and downed tools below 30. Now they all sour more slowly than that and work on
 * for at least as long, except Iran: the quickest to take offence and the first to stop work.
 */
const TEMPERS: Record<string, Temper> = {
  Iran: { word: 'Touchy', loss: 0.8, gain: 0.7, sulk: 45 },
  Salvador: { word: 'Hot-blooded', loss: 0.45, gain: 1.4, sulk: 28 },
  Bryan: { word: 'Restless', loss: 0.44, gain: 1.1, sulk: 30 },
  Sevin: { word: 'Proud', loss: 0.43, gain: 0.9, sulk: 28 },
  Dino: { word: 'Big-hearted', loss: 0.42, gain: 1.4, sulk: 25 },
  Rayon: { word: 'Dreamy', loss: 0.4, gain: 1.1, sulk: 30 },
  Tatyana: { word: 'Strong-willed', loss: 0.4, gain: 0.9, sulk: 22 },
  Enrique: { word: 'Lively', loss: 0.4, gain: 1.3, sulk: 27 },
  Chris: { word: 'Easy-going', loss: 0.38, gain: 1, sulk: 28 },
  Carlos: { word: 'Joker', loss: 0.38, gain: 1.3, sulk: 25 },
  Irvin: { word: 'Dry-witted', loss: 0.36, gain: 0.9, sulk: 25 },
  Juan: { word: 'Cheery', loss: 0.35, gain: 1.3, sulk: 24 },
  Deino: { word: 'Stubborn', loss: 0.34, gain: 0.8, sulk: 18 },
  Mateo: { word: 'Hopeful', loss: 0.34, gain: 1.2, sulk: 24 },
  Peter: { word: 'Patient', loss: 0.32, gain: 1, sulk: 22 },
  Sergio: { word: 'Hard-working', loss: 0.32, gain: 1, sulk: 15 },
  James: { word: 'Loyal', loss: 0.3, gain: 1.1, sulk: 18 },
  Henner: { word: 'Steady', loss: 0.28, gain: 0.9, sulk: 20 },
  Khedrup: { word: 'Serene', loss: 0.25, gain: 1, sulk: 18 },
};
const EVEN: Temper = { word: 'Even-tempered', loss: 0.38, gain: 1, sulk: 25 };

export function temperOf(id: string): Temper {
  return TEMPERS[crewById(id)?.name ?? ''] ?? EVEN;
}

export function crewById(id: string): CrewData | undefined {
  return CREW.find((c) => c.id === id);
}
