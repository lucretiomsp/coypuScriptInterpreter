"--- setup ------------------------------------------------"
p := Performance uniqueInstance.
p performer: PerformerSuperDirt new.
p freq: 124 bpm.
p play.

"--- drums ------------------------------------------------"
16 downbeats to: #bd.
16 rumba     to: #cp.
16 quavers offset: 1; to: #hh.

"--- bass -------------------------------------------------"
(16 tumbao notes: #( 36 36 43 41 ))
  progression: #( 0 0 5 7 ); to: #bass.

"--- melody -----------------------------------------------"
(16 quavers notes: (8 randomWalksOn: Scale pentaMinor octaves: 2 root: 60))
  to: #arpy.

"--- moves ------------------------------------------------"
p temporarySave.
p solo: #bass.
p restore.
p rhythm: 16 tresillo.
p freq: 128 bpm.

"--- out --------------------------------------------------"
p mute: #( #arpy #hh ).
p stop.
