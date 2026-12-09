p := Performance uniqueInstance.
p performer: PerformerSuperDirt new.   "or whichever backend you set up"
p freq: 120 bpm.

16 downbeats to: #bd.

p play.
p stop.
