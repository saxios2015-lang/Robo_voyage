// Sailors waiting in each island's tavern. Each has one stat.
// Rowing: adds steady thrust and stamina on oar boats.
// Sailing: the sail fills faster (grade 3 and up).
// Lookout: hazards show earlier (a warning marker at the screen edge).

export type CrewStat = 'rowing' | 'sailing' | 'lookout';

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
  { id: 'wren', name: 'Wren', stat: 'lookout', fee: 40, wage: 5, look: { shirt: '#4fa354', hair: '#14141c', skin: '#c08a55' }, line: 'Squid leave ripples. I watch.' },
];

export function crewById(id: string): CrewData | undefined {
  return CREW.find((c) => c.id === id);
}
