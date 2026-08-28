## gdharness v0.1 — headless scenario runner.
##
## Agent-owned verification tooling. It drives a scene; it never IS the game.
## Launched by tools/gdharness/run.mjs as the engine's main loop:
##
##   godot --path <project> --headless --fixed-fps <fps> --quit-after <n> \
##         --script <absolute path to this file> \
##         -- --scenario=<abs resolved-scenario.json> --result=<abs runner-result.json>
##
## Frame model (measured against the fixture; see tools/gdharness/README.md):
##   iteration 0   the scenario's scene is instanced and added under the root.
##   frame 1..N    one engine iteration each. Physics for frame F has already
##                 run when frame F's inputs are injected and its checkpoints
##                 are read; an input injected at frame F is visible to node
##                 _process in frame F and to _physics_process from frame F+1.
##
## Determinism: the global RNG is seeded from the scenario before the scene
## exists; the seed is also exposed as Engine.get_meta("gdharness_seed") and as
## the user argument --seed=<n> for games that keep their own RNG objects.
extends SceneTree

const HARNESS_VERSION := "0.1.0"
const VERDICT_PASS := "PASS"
const VERDICT_FAIL := "FAIL"
const VERDICT_BLOCKED := "BLOCKED"

var _scenario: Dictionary = {}
var _scenario_path: String = ""
var _result_path: String = ""
var _rng_seed: int = 0
var _max_frames: int = 0
var _stop_on_fail: bool = false
var _frame: int = 0
var _mounted: bool = false
var _finished: bool = false
var _scene_root: Node = null
var _inputs_by_frame: Dictionary = {}
var _checkpoints_by_frame: Dictionary = {}
var _checkpoint_results: Array = []
var _errors: Array = []
var _frame_usec: Array = []
var _last_frame_usec: int = 0
var _segment_start: int = 0
var _start_usec: int = 0


func _initialize() -> void:
	_start_usec = Time.get_ticks_usec()
	var args := _parse_user_args(OS.get_cmdline_user_args())
	_scenario_path = String(args.get("scenario", ""))
	_result_path = String(args.get("result", ""))
	if _scenario_path.is_empty() or _result_path.is_empty():
		push_error("gdharness: expected user args -- --scenario=<path> --result=<path>")
		_finish(VERDICT_BLOCKED, "missing --scenario or --result user argument")
		return
	var loaded: Variant = _load_json(_scenario_path)
	if not (loaded is Dictionary):
		_finish(VERDICT_BLOCKED, "scenario unreadable or not a JSON object: %s" % _scenario_path)
		return
	_scenario = loaded
	_rng_seed = int(_scenario.get("seed", 0))
	_max_frames = int(_scenario.get("max_frames", 0))
	_stop_on_fail = bool(_scenario.get("stop_on_fail", false))
	if _max_frames <= 0:
		_finish(VERDICT_BLOCKED, "scenario.max_frames must be a positive integer")
		return
	seed(_rng_seed)
	Engine.set_meta(&"gdharness_seed", _rng_seed)
	Engine.set_meta(&"gdharness_active", true)
	for raw in _scenario.get("inputs", []):
		var item: Dictionary = raw
		var f := int(item.get("frame", 0))
		if not _inputs_by_frame.has(f):
			_inputs_by_frame[f] = []
		_inputs_by_frame[f].append(item)
	for raw in _scenario.get("checkpoints", []):
		var cp: Dictionary = raw
		var f := int(cp.get("frame", 0))
		if not _checkpoints_by_frame.has(f):
			_checkpoints_by_frame[f] = []
		_checkpoints_by_frame[f].append(cp)
	print("gdharness runner %s: scenario=%s seed=%d max_frames=%d scene=%s" % [
		HARNESS_VERSION, String(_scenario.get("name", "?")), _rng_seed, _max_frames,
		String(_scenario.get("scene", "?"))])


func _process(_delta: float) -> bool:
	if _finished:
		return true
	var now := Time.get_ticks_usec()
	if not _mounted:
		if not _mount_scene():
			_finish(VERDICT_BLOCKED, "scene failed to load: %s" % String(_scenario.get("scene", "")))
			return true
		_mounted = true
		_last_frame_usec = now
		return false
	_frame += 1
	_frame_usec.append(now - _last_frame_usec)
	_last_frame_usec = now
	if _inputs_by_frame.has(_frame):
		for spec in _inputs_by_frame[_frame]:
			_inject_input(spec, _frame)
	if _checkpoints_by_frame.has(_frame):
		for cp in _checkpoints_by_frame[_frame]:
			var outcome := _evaluate_checkpoint(cp, _frame)
			_checkpoint_results.append(outcome)
			if not outcome["passed"] and _stop_on_fail:
				_finish(VERDICT_FAIL, "checkpoint '%s' failed and stop_on_fail is set" % outcome["name"])
				return true
	if _frame >= _max_frames:
		_finish(_compute_verdict(), "")
		return true
	return false


func _mount_scene() -> bool:
	var scene_path := String(_scenario.get("scene", ""))
	if scene_path.is_empty() or not ResourceLoader.exists(scene_path, "PackedScene"):
		_record_error("scene", "scene not found: '%s'" % scene_path)
		return false
	var packed := load(scene_path) as PackedScene
	if packed == null or not packed.can_instantiate():
		_record_error("scene", "scene could not be instantiated: '%s'" % scene_path)
		return false
	_scene_root = packed.instantiate()
	get_root().add_child(_scene_root)
	current_scene = _scene_root
	return true


func _inject_input(spec: Dictionary, frame: int) -> void:
	var event: InputEvent = null
	if spec.has("action"):
		var action := StringName(String(spec["action"]))
		if not InputMap.has_action(action):
			_record_error("input", "frame %d: unknown action '%s' (not in the project's InputMap)" % [frame, action])
			return
		var ev := InputEventAction.new()
		ev.action = action
		ev.pressed = bool(spec.get("pressed", true))
		ev.strength = float(spec.get("strength", 1.0))
		event = ev
	elif spec.has("key"):
		var keycode: Key = OS.find_keycode_from_string(String(spec["key"]))
		if keycode == KEY_NONE:
			_record_error("input", "frame %d: unknown key '%s'" % [frame, String(spec["key"])])
			return
		var ev := InputEventKey.new()
		ev.keycode = keycode
		ev.physical_keycode = keycode
		ev.pressed = bool(spec.get("pressed", true))
		event = ev
	else:
		_record_error("input", "frame %d: input needs 'action' or 'key'" % frame)
		return
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _evaluate_checkpoint(cp: Dictionary, frame: int) -> Dictionary:
	var cp_name := String(cp.get("name", "checkpoint_%d" % frame))
	var node_path := String(cp.get("node", ""))
	var node: Node = null
	if not node_path.is_empty():
		node = get_root().get_node_or_null(NodePath(node_path))
	var checks: Array = []
	var passed := true
	for raw in cp.get("expect", []):
		var e: Dictionary = raw
		var prop := String(e.get("prop", ""))
		var op := String(e.get("op", "=="))
		var expected: Variant = e.get("value")
		var check := {"prop": prop, "op": op, "expected": _json_safe(expected), "ok": false, "actual": null}
		if node == null:
			check["reason"] = "node not found: '%s'" % node_path
			passed = false
		else:
			var actual: Variant = _read_prop(node, prop)
			var verdict := _compare(actual, op, expected, float(e.get("tol", 0.0001)))
			check["ok"] = verdict["ok"]
			check["actual"] = _json_safe(actual)
			if verdict.has("reason"):
				check["reason"] = verdict["reason"]
			if not verdict["ok"]:
				passed = false
		checks.append(check)
	var state := {}
	for raw_p in cp.get("state", []):
		var p := String(raw_p)
		state[p] = _json_safe(_read_prop(node, p)) if node != null else null
	var stats := _frame_stats(_segment_start, _frame_usec.size())
	_segment_start = _frame_usec.size()
	return {
		"name": cp_name,
		"frame": frame,
		"reached": true,
		"passed": passed,
		"node": node_path,
		"node_found": node != null,
		"checks": checks,
		"state": state,
		"wall_ms": (Time.get_ticks_usec() - _start_usec) / 1000.0,
		"frame_time_p50_ms": stats["p50"],
		"frame_time_p95_ms": stats["p95"],
		"frame_time_max_ms": stats["max"],
		"frames_measured": stats["n"],
	}


func _read_prop(node: Node, prop: String) -> Variant:
	if prop.is_empty():
		return null
	return node.get_indexed(NodePath(prop))


func _is_number(v: Variant) -> bool:
	return v is int or v is float


func _compare(actual: Variant, op: String, expected: Variant, tol: float) -> Dictionary:
	var numeric := _is_number(actual) and _is_number(expected)
	match op:
		"==", "approx":
			if numeric:
				return {"ok": absf(float(actual) - float(expected)) <= tol}
			return {"ok": _json_safe(actual) == _json_safe(expected)}
		"!=":
			if numeric:
				return {"ok": absf(float(actual) - float(expected)) > tol}
			return {"ok": _json_safe(actual) != _json_safe(expected)}
		">", ">=", "<", "<=":
			if not numeric:
				return {"ok": false, "reason": "operator '%s' needs numbers; got %s vs %s" % [op, type_string(typeof(actual)), type_string(typeof(expected))]}
			var a := float(actual)
			var b := float(expected)
			match op:
				">":
					return {"ok": a > b}
				">=":
					return {"ok": a >= b}
				"<":
					return {"ok": a < b}
				_:
					return {"ok": a <= b}
		"between":
			if not (_is_number(actual) and expected is Array and expected.size() == 2):
				return {"ok": false, "reason": "'between' needs a numeric actual and value [lo, hi]"}
			var a := float(actual)
			return {"ok": a >= float(expected[0]) and a <= float(expected[1])}
		"truthy":
			return {"ok": bool(actual)}
		"falsy":
			return {"ok": not bool(actual)}
		"is_null":
			return {"ok": actual == null}
		"not_null":
			return {"ok": actual != null}
		_:
			return {"ok": false, "reason": "unknown operator '%s'" % op}


func _json_safe(v: Variant) -> Variant:
	match typeof(v):
		TYPE_NIL, TYPE_BOOL, TYPE_INT, TYPE_FLOAT, TYPE_STRING:
			return v
		TYPE_STRING_NAME, TYPE_NODE_PATH:
			return String(v)
		TYPE_VECTOR2, TYPE_VECTOR2I:
			return {"x": v.x, "y": v.y}
		TYPE_VECTOR3, TYPE_VECTOR3I:
			return {"x": v.x, "y": v.y, "z": v.z}
		TYPE_COLOR:
			return {"r": v.r, "g": v.g, "b": v.b, "a": v.a}
		TYPE_ARRAY, TYPE_PACKED_INT32_ARRAY, TYPE_PACKED_INT64_ARRAY, TYPE_PACKED_FLOAT32_ARRAY, TYPE_PACKED_FLOAT64_ARRAY, TYPE_PACKED_STRING_ARRAY:
			var out: Array = []
			for item in v:
				out.append(_json_safe(item))
			return out
		TYPE_DICTIONARY:
			var out := {}
			for k in v.keys():
				out[String(k)] = _json_safe(v[k])
			return out
		TYPE_OBJECT:
			if v == null:
				return null
			return "<%s>" % v.get_class()
		_:
			return var_to_str(v)


func _frame_stats(from: int, to: int) -> Dictionary:
	var n := to - from
	if n <= 0:
		return {"n": 0, "p50": 0.0, "p95": 0.0, "max": 0.0}
	var slice: Array = _frame_usec.slice(from, to)
	slice.sort()
	var p50_i := clampi(int(ceil(0.50 * n)) - 1, 0, n - 1)
	var p95_i := clampi(int(ceil(0.95 * n)) - 1, 0, n - 1)
	return {
		"n": n,
		"p50": float(slice[p50_i]) / 1000.0,
		"p95": float(slice[p95_i]) / 1000.0,
		"max": float(slice[n - 1]) / 1000.0,
	}


func _record_error(kind: String, message: String) -> void:
	_errors.append({"kind": kind, "message": message, "frame": _frame})
	push_error("gdharness [%s] %s" % [kind, message])


func _compute_verdict() -> String:
	for r in _checkpoint_results:
		if not r["passed"]:
			return VERDICT_FAIL
	if not _errors.is_empty():
		return VERDICT_FAIL
	return VERDICT_PASS


func _finish(verdict: String, reason: String) -> void:
	if _finished:
		return
	_finished = true
	var frames_sorted: Array = _checkpoints_by_frame.keys()
	frames_sorted.sort()
	for f in frames_sorted:
		if int(f) > _frame:
			for cp in _checkpoints_by_frame[f]:
				_checkpoint_results.append({
					"name": String(cp.get("name", "checkpoint_%d" % int(f))),
					"frame": int(f),
					"reached": false,
					"passed": false,
					"node": String(cp.get("node", "")),
					"node_found": false,
					"checks": [],
					"state": {},
				})
	var info := Engine.get_version_info()
	var total := _frame_stats(0, _frame_usec.size())
	var result := {
		"harness": {"name": "gdharness", "version": HARNESS_VERSION, "stage": "runner"},
		"verdict": verdict,
		"reason": reason,
		"scenario": {
			"name": String(_scenario.get("name", "")),
			"path": _scenario_path,
			"scene": String(_scenario.get("scene", "")),
			"seed": _rng_seed,
			"fixed_fps": int(_scenario.get("fixed_fps", 0)),
			"max_frames": _max_frames,
		},
		"engine": {
			"version": String(info.get("string", "")),
			"hash": String(info.get("hash", "")),
			"platform": OS.get_name(),
			"display_server": DisplayServer.get_name(),
			"rendering_method": RenderingServer.get_current_rendering_method(),
			"physics_ticks_per_second": Engine.physics_ticks_per_second,
		},
		"frames": {"run": _frame, "max": _max_frames},
		"timing": {
			"wall_ms": (Time.get_ticks_usec() - _start_usec) / 1000.0,
			"frame_time_p50_ms": total["p50"],
			"frame_time_p95_ms": total["p95"],
			"frame_time_max_ms": total["max"],
			"frames_measured": total["n"],
		},
		"checkpoints": _checkpoint_results,
		"errors": _errors,
	}
	var passed_count := 0
	for r in _checkpoint_results:
		if r["passed"]:
			passed_count += 1
	print("gdharness runner: verdict=%s frames=%d/%d checkpoints=%d/%d errors=%d%s" % [
		verdict, _frame, _max_frames, passed_count, _checkpoint_results.size(), _errors.size(),
		("" if reason.is_empty() else " reason=" + reason)])
	var file := FileAccess.open(_result_path, FileAccess.WRITE)
	if file == null:
		push_error("gdharness: cannot write result to '%s' (error %d)" % [_result_path, FileAccess.get_open_error()])
	else:
		file.store_string(JSON.stringify(result, "  "))
		file.close()
	var code := 0
	match verdict:
		VERDICT_FAIL:
			code = 1
		VERDICT_BLOCKED:
			code = 2
	quit(code)


func _parse_user_args(args: PackedStringArray) -> Dictionary:
	var out := {}
	for arg in args:
		if arg.begins_with("--"):
			var body := arg.substr(2)
			var eq := body.find("=")
			if eq == -1:
				out[body] = true
			else:
				out[body.substr(0, eq)] = body.substr(eq + 1)
	return out


func _load_json(path: String) -> Variant:
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		push_error("gdharness: cannot open '%s' (error %d)" % [path, FileAccess.get_open_error()])
		return null
	var text := file.get_as_text()
	file.close()
	return JSON.parse_string(text)
