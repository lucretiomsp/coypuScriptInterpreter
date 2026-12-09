TurboPhausto start.
tp := TurboPhausto new.

p := Performance uniqueInstance.
p performer: PerformerPhausto new.
p activeDSP: tp.
