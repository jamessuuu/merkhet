## gdharness fixture — a deliberate soft-lock. _ready() never returns, so the
## engine never completes a frame. Used only by scenarios/hang.json to prove the
## CLI's wall-clock bound kills a hung process and reports BLOCKED.
extends Node

var spins: int = 0


func _ready() -> void:
	while true:
		spins += 1
