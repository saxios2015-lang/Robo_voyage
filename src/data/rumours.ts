// Tavern talk and what townsfolk say, per island. The first lines for each island
// warn about the next crossing; the rest is colour. All of it fits about 1400.

export const RUMOURS: Record<number, string[]> = {
  1: [
    'There is a squid off the cliffs on the way to Saltmarsh Key. Six hard strokes will break its grip.',
    'Past the twin whirlpools the sea goes mad. In a cock-boat you will ship water on every swell. A coble would ride it.',
    'A head current runs across the way to Saltmarsh Key. Go round its east end if your arms are weak.',
    'Two pirate crews have been fighting off the west cliffs for a week. Keep clear and let them sink each other.',
    'My grandfather said the gulls always know where the land is. Listen for them in the fog.',
  ],
  2: [
    'Sharks off this shore smell a full hold. Throw them a fish and row on while they fight over it.',
    'A pirate sloop beats back and forth across the way to Whalebone Cay. Its gunner aims where you are, not where you are going.',
    'The sirens sing in the fog. Row against the pull, or you will end on their rock.',
    'The seas past the whirlpool would drown anything smaller than a coble. I would not try it in less.',
    'They say the king is building a great ship at Southampton, bigger than any cog afloat.',
  ],
  3: [
    'North of here the water turns cold. Ice drifts down from the top of the world, and in fog you will not see a berg until it is on you.',
    'Waterspouts come down from the squalls past the kelp. Row across their path, never into it.',
    'The kelp off this shore fouls oars. Keep to the clear channel, or burst through it.',
    'Whales come up under small boats here. Watch for rings of bubbles and row out of them.',
    'A balinger has oars and a sail, and uses both at once. The best boat a free man can own.',
    'Old Aldous held the tiller of a cog through the great storm of ninety-seven.',
    'Feed your crew and pay them on time. I have seen a hungry crew take a man\'s purse and walk.',
  ],
  4: [
    'South of here the sea runs warm and the water boils. Where it bubbles, row away: the steam will split your planks.',
    'There is a burning mountain on Brimstone Isle. In range of it, watch for red rings on the water. Rock falls there.',
    'Two pirate crews hunt the ash between here and Brimstone Isle. They come for anything slow.',
    'A wall of black lava rock runs across the sea down there. Find a gap and row through it.',
    'A good helmsman is worth two rowers among the ice.',
    'They say the pines here were planted by a hermit monk who never spoke a word.',
    'A cog put in last spring from Bergen. Her master swore the sea past here has no end.',
    'Keep your carpenter fed. Ice opens seams that you will not notice till your feet are wet.',
  ],
  5: [
    'North of here is Gale Head. Squalls come down without warning there and throw boats on the rocks. Watch for dark water racing at you.',
    'The pirates up past the vents hunt in threes now. If one of them sees you, they all come.',
    'Waterspouts again on the way north. Row across their path, never into it.',
    'The ash gets in your ale, in your bread, in your hair. You stop noticing after a week.',
    'Hammer and nails, friend. Nobody comes through the vents with a whole hull.',
    'The monks say the mountain is the mouth of hell. The fishermen say it keeps the water warm.',
  ],
  6: [
    'North of here is Saint Brendan\'s Isle. The monks went there in skin boats. It is the longest crossing anyone makes.',
    'Rogue waves out there, twice the height of a mast. Meet them bow on or not at all.',
    'There is a great black pirate ship on the way north. Two masts, guns on both sides. She fires three at a time.',
    'Whole glaciers come down from the north and drift across the sea. Do not get caught between two of them.',
    'The wind here never stops. You learn to lean into it when you walk.',
    'The Teeth have wrecked more boats than every pirate in these waters.',
    'My father saw three sloops take a cog off the point and burn her to the waterline.',
  ],
  7: [
    'West of here is Hy-Brasil, if it is there at all. They say it shows itself one day in seven.',
    'Out west the waves come in sets: three, four, one after another. Do not turn side-on between them.',
    'The pirates out west are the fastest on the sea. You will not outrun them. Out-steer them.',
    'The glaciers out there are as big as towns. Find the gaps early.',
    'You came the whole way in that? Then you can go anywhere.',
    'The ice sings at night when it splits. You get used to it.',
    'A fish box saved my catch more times than I can count. Get one at the tackle shop.',
  ],
  8: [
    'You found Hy-Brasil. Nobody back home will believe you.',
    'The mist comes in every evening and the island goes with it. Be gone before then.',
    'They say the mainland is close now. A few more crossings.',
    'South-west lies Antillia, the isle of the seven cities. Warm water all the way, and weed you could walk on.',
    'Swordfish out there run at boats. See the fin, turn off your line. Don\'t wait to see the sword.',
    'Halfway there is the Maelstrom. It has taken bigger ships than yours. Go round it wide.',
  ],
  9: [
    'You came through the weed sea? Most boats are still in it.',
    'Seven bishops founded seven cities here. Six of them are ruins now. This is the seventh.',
    'Home is not far now. East with the trade wind, they say.',
    'North-east is Frisland. Cold sea, little whirlpools everywhere, and the wind blows you into them.',
    'The great pirate ships hunt the road to Frisland. Not a sloop among them.',
    'There is a hailstorm that sits over the sea out there, among the glaciers. Row round it if you can.',
  ],
  10: [
    'You came through the hail? Then the sea has nothing left to show you.',
    'The Venetian brothers drew this island on their chart. We drew them a better one.',
    'Home is close now. Closer than it has ever been.',
  ],
};

/** Short lines for townsfolk met on the paths. */
export const CHATTER = [
  'Fine weather for drying nets.',
  'Mind the tide line. It comes in faster than you think.',
  'The barkeep waters the ale. Everyone knows.',
  'My boy went to sea at twelve. He has not come back yet.',
  'The shipwright cheats, but his boats float.',
  'Bless you, traveller. You look like you swam here.',
  'There was a wreck to the south last month. Nothing washed up but barrels.',
  'If you see the fishmonger, tell him I want my knife back.',
];
