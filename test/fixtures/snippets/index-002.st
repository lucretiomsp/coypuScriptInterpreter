"the Performance is the singleton holding every running pattern"
p := Performance uniqueInstance.
p freq: 132 bpm.

"four-to-the-floor on the kick, Cuban son clave on the conga"
16 downbeats to: #kick.
16 claveSon  to: #conga.

p play.
