"--- soundcheck -------------------------------------------"
p := Performance uniqueInstance.
p performer: PerformerSuperDirt new.
p freq: 128 bpm.
16 downbeats to: #bd.
p play.

"--- build ------------------------------------------------"
16 claveSon to: #cp.
16 quavers  to: #hh.
(16 tumbao notes: #( 36 43 36 41 )) to: #bass.
p temporarySave.                      "snapshot the groove"

"--- breakdown --------------------------------------------"
p solo: #bass.
p freq: 124 bpm.

"--- drop -------------------------------------------------"
p restore.                            "everything back"
p transpose: 5.
32 jungleKick to: #bd.

"--- out --------------------------------------------------"
p mute: #( #cp #hh ).
p stop.
