# Audio

All music and sound effects are synthesised at runtime with the Web Audio API in
`src/three/audio.ts`. The game ships **no audio files**, so there are no third-party
licenses to track. The two tunes ("Across the Grey", the sea shanty, and "Gull Rock",
the island tune) are original compositions written for this game and are covered by
the repository's own license.

- Music: title (slow shanty), sea (6/8 shanty with drums), island (marimba tune).
- Ambience: surf, wind that rises with big swells, a whirlpool rumble that grows as
  you get close, gulls on the island.
- Effects: oar strokes, swell warning, wave crash, rock hit, capsize, land-ho fanfare,
  fishing (cast, bite, hook, reel clicks, catch, escape), digging, treasure chest,
  clams, tide wash, coins, footsteps, menu clicks and chatter.
- Mute: press **M** or click the speaker button. The choice is saved in localStorage.

Game code calls the `audio` singleton through one-line hooks (`audio.sfx('oar')`,
`audio.setScene('island')`, ...). To add a sound, add a name to the `Sfx` type and a
case in `AudioEngine.sfx`.
