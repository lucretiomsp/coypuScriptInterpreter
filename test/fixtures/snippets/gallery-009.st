"a slowly opening filter over a dense hat"
(16 semiquavers
  djf: #( 0.1 0.2 0.3 0.4 0.5 0.6 0.7 0.8 );
  gain: 0.5) to: #hh.

"tempo-locked delay on a sparse percussion line"
((16 randomTrigsWithProbability: 20)
  delay: 0.6; delayTime: 0.125; delayFb: 0.7; lock: 1) to: #perc.

"pitched-down samples as a drone"
(16 wholes speed: 0.25; room: 0.9; size: 0.9; gain: 0.7) to: #pad.

"the whole kit onto one rhythm — a section marker"
p rhythm: 16 tresillo.
