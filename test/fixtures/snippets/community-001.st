"Integer >> myRhythm"
" a one-line comment describing the rhythm and its origin"

<rhythmCreation>
<onTheFlyEssentials>
| pattern |
pattern := #( 1 0 0 1 0 1 0 0 ).

^ ((0 to: self - 1) collect: [ :i |
     pattern at: (i rem: pattern size) + 1 ]) asRhythm asSeq
