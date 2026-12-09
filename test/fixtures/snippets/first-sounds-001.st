"1. get the Performance"
p := Performance uniqueInstance.

"2. choose where sound goes"
p performer: PerformerSuperDirt new.

"3. set a tempo"
p freq: 120 bpm.

"4. put a pattern on an instrument"
16 downbeats to: #bd.

"5. start the transport"
p play.
