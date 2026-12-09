"a bass line with a harmonic cycle"
(16 tumbao notes: #( 36 36 43 41 ))
  progression: #( 0 0 5 7 ); to: #bass.

"a pentatonic line that is different every time you evaluate it"
(16 quavers notes: (8 randomWalksOn: Scale pentaMinor octaves: 2 root: 60))
  to: #arpy.

"an arpeggio over two chords"
(16 semiquavers arpeggiate: '0-min7 5-maj7'; gain: 0.7) to: #psg.

"a sparse, wide melody from a Japanese scale"
((16 randomTrigsWithProbability: 35)
  notes: (6 randomWalksOn: Scale sakura octaves: 3 root: 48);
  room: 0.5) to: #arpy.
