// Ricky the beggar (stefanos): on every island, somehow always there before you.
// He makes a lot of money begging and spends every penny at the tavern. He complains.

export const RICKY_GRUMBLES = [
  'My back. My knees. My other knee. Nobody asks about my other knee.',
  'Made eleven coin this morning. Gone by noon. The ale here is robbery, robbery!',
  'The fishmonger looked at me funny. Twice.',
  'Too much sun. Yesterday too much rain. Never once the right amount of weather.',
  'You again. Don\'t suppose you\'ve a coin? I\'ve had a terrible week. Terrible month. Terrible life.',
  'The barkeep cut me off. ME. Her best customer!',
  'Gulls stole my bread. Gulls! I\'ve been robbed by birds.',
  'How did I get here before you? Fish cart. Don\'t ask. It was dreadful.',
  'Begging is honest work and nobody respects it.',
  'I had a boat once. Better than yours. Sank. Not my fault. The sea was in a mood.',
  'Everyone\'s so cheerful here. Makes me sick.',
  'My feet hurt from standing about. My bottom hurts from sitting about. There\'s no winning.',
];

export const RICKY_THANKS = [
  'One coin? ONE? ...Fine. Bless you, I suppose.',
  'That\'ll go straight to the tavern, and don\'t you look at me like that.',
  'Hm. Ale\'s two coin now, you know. Two.',
  'Generous. For a castaway. Barely.',
];

export const RICKY_RICH_THANKS = [
  'Five! Now we\'re talking. Barkeep! BARKEEP!',
  'Five coin! I\'ll remember you. Until about midnight.',
  'You\'re a saint. A saint with a terrible boat, but a saint.',
];

/** What he made today, all spent, as he tells it. */
export function rickyBusiness(rand = Math.random): string {
  const made = 20 + Math.floor(rand() * 60);
  const left = Math.floor(rand() * 2);
  return `Business? Made ${made} coin today, I'll have you know. More than you. And ${left === 0 ? 'not a penny left' : 'one penny left, look'}. Tavern took the rest. That tavern is ruining me. Same time tomorrow.`;
}
