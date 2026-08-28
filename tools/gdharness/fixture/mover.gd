## gdharness fixture — agent-owned, NOT merkhet the game.
## One node that moves under input. It exists only so the harness has something
## deterministic to drive and assert against. Do not grow it into gameplay.
extends Node2D

@export var speed: float = 120.0  ## pixels per second

var lucky: int = -1        ## first draw from the (scenario-seeded) global RNG
var physics_ticks: int = 0 ## how many _physics_process calls have run
var process_frames: int = 0
var jumps: int = 0         ## counts "jump" just-pressed edges


func _ready() -> void:
	lucky = randi() % 1000


func _physics_process(delta: float) -> void:
	physics_ticks += 1
	var dir: Vector2 = Input.get_vector("move_left", "move_right", "move_up", "move_down")
	position += dir * speed * delta


func _process(_delta: float) -> void:
	process_frames += 1
	if Input.is_action_just_pressed("jump"):
		jumps += 1
