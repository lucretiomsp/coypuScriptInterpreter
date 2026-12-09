"driving Coypu directly — works with any backend"
p := Performance uniqueInstance.
p freq: 132 bpm.
p play.

"driving a Phausto rack, which forwards to the same Performance"
EcoPhausto start.
ep := EcoPhausto new.
ep bpm: 132.
ep playFor: 128 bars.
