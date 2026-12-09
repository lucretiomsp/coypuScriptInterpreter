"a kit that varies its second beat each cycle"
'bd <sd cp> bd [sd sd]' asMondoSounds to: #drums.

"a melody with nested subdivision"
'c4 e4 [g4 b4] <c5 a4>' asMondoNotes to: #arpy.

"a fill that arrives once every four cycles"
'bd sd bd [sd sd sd]/4' asMondoSounds to: #drums.

"three-against-four inside one cycle"
'[bd bd bd] [hh hh hh hh]' asMondoSounds to: #drums.

p playCyclicFor: 64.
