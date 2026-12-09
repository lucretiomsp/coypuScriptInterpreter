gen := JazzMarkovMelody new.
melody := gen
  generateMelodyFromScaleDegrees: Scale bebop
  root: 60
  startDegree: 0
  length: 32.

(32 quavers notes: melody) to: #arpy.
