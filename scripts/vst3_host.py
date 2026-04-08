import argparse
import json
import subprocess
import sys
import tempfile
import traceback
from pathlib import Path
from typing import Any

from pedalboard import Pedalboard, load_plugin
from pedalboard.io import AudioFile


MAX_ENUM_VALUES = 64
PROCESS_CHUNK_SIZE = 65536


def to_jsonable(value: Any) -> Any:
	if isinstance(value, (bool, int, float, str)) or value is None:
		return value
	return str(value)


def normalize_parameter_type(parameter: Any, current_value: Any) -> str:
	parameter_type = getattr(parameter, "type", None)
	if parameter_type is bool or isinstance(current_value, bool):
		return "boolean"
	if parameter_type in (int, float) or (
		isinstance(current_value, (int, float)) and not isinstance(current_value, bool)
	):
		return "number"
	return "string"


def serialize_parameter(plugin: Any, parameter_id: str, initial_defaults: dict[str, Any] | None = None) -> dict[str, Any]:
	parameter = plugin.parameters[parameter_id]
	current_value = to_jsonable(getattr(plugin, parameter_id))
	parameter_type = normalize_parameter_type(parameter, current_value)
	if parameter_type == "boolean" and isinstance(current_value, str):
		current_value = current_value.lower() == "true"
	elif parameter_type == "number" and isinstance(current_value, str):
		try:
			current_value = float(current_value)
		except ValueError:
			current_value = 0
	valid_values = None
	raw_valid_values = getattr(parameter, "valid_values", None)
	if isinstance(raw_valid_values, list) and len(raw_valid_values) <= MAX_ENUM_VALUES:
		valid_values = [to_jsonable(item) for item in raw_valid_values]

	default_value = None
	if initial_defaults and parameter_id in initial_defaults:
		default_value = to_jsonable(initial_defaults[parameter_id])
	elif current_value is not None:
		default_value = current_value

	min_value = getattr(parameter, "min_value", None)
	max_value = getattr(parameter, "max_value", None)
	step_size = getattr(parameter, "step_size", None)

	return {
		"id": parameter_id,
		"label": getattr(parameter, "label", None) or parameter_id,
		"type": parameter_type,
		"value": current_value,
		"defaultValue": default_value,
		"minValue": min_value if isinstance(min_value, (int, float)) else None,
		"maxValue": max_value if isinstance(max_value, (int, float)) else None,
		"stepSize": step_size if isinstance(step_size, (int, float)) else None,
		"units": getattr(parameter, "units", None),
		"validValues": valid_values,
	}


def serialize_plugin(plugin_path: str, discovered_from: str = "system") -> dict[str, Any]:
	plugin = load_plugin(plugin_path)
	return {
		"id": str(Path(plugin_path).resolve()),
		"name": getattr(plugin, "name", None) or Path(plugin_path).stem,
		"filePath": str(Path(plugin_path).resolve()),
		"vendor": getattr(plugin, "manufacturer_name", None),
		"version": getattr(plugin, "version", None),
		"discoveredFrom": discovered_from,
		"isEffect": bool(getattr(plugin, "is_effect", False)),
		"isInstrument": bool(getattr(plugin, "is_instrument", False)),
		"supportsEditor": hasattr(plugin, "show_editor"),
		"validationError": None,
	}


def iter_vst3_candidates(roots: list[str]) -> list[str]:
	seen: set[str] = set()
	discovered: list[str] = []
	for root in roots:
		root_path = Path(root)
		if not root_path.exists():
			continue
		for candidate in root_path.rglob("*.vst3"):
			resolved = str(candidate.resolve())
			if resolved in seen:
				continue
			seen.add(resolved)
			discovered.append(resolved)
	return discovered


def scan_effect_plugins(roots: list[str]) -> dict[str, Any]:
	plugins: list[dict[str, Any]] = []
	errors: list[dict[str, str]] = []
	for candidate in iter_vst3_candidates(roots):
		try:
			plugin_data = serialize_plugin(candidate, "system")
			if plugin_data["isEffect"] and not plugin_data["isInstrument"]:
				plugins.append(plugin_data)
		except Exception as exc:  # noqa: BLE001
			errors.append({"filePath": candidate, "message": str(exc)})

	plugins.sort(key=lambda item: item["name"].lower())
	return {"success": True, "plugins": plugins, "errors": errors}


def apply_parameter_state(plugin: Any, parameters: list[dict[str, Any]] | None) -> None:
	if not parameters:
		return

	for parameter_state in parameters:
		parameter_id = parameter_state.get("id")
		if not parameter_id or parameter_id not in plugin.parameters:
			continue

		value = parameter_state.get("value")
		try:
			setattr(plugin, parameter_id, value)
		except Exception:  # noqa: BLE001
			continue


def snapshot_plugin_parameters(plugin: Any, initial_defaults: dict[str, Any] | None = None) -> list[dict[str, Any]]:
	return [
		serialize_parameter(plugin, parameter_id, initial_defaults)
		for parameter_id in plugin.parameters.keys()
	]


def snapshot_changed_plugin_parameters(
	plugin: Any,
	initial_defaults: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
	if not initial_defaults:
		return []

	changed: list[dict[str, Any]] = []
	for parameter_id in plugin.parameters.keys():
		current_value = to_jsonable(getattr(plugin, parameter_id))
		initial_value = initial_defaults.get(parameter_id)
		if current_value != initial_value:
			changed.append(serialize_parameter(plugin, parameter_id, initial_defaults))
	return changed


def inspect_plugin(plugin_path: str, discovered_from: str) -> dict[str, Any]:
	plugin_data = serialize_plugin(plugin_path, discovered_from)
	return {"success": True, "plugin": plugin_data}


def show_plugin_editor(plugin_path: str, parameter_state_json: str | None) -> dict[str, Any]:
	plugin = load_plugin(plugin_path)
	initial_defaults = {
		parameter_id: to_jsonable(getattr(plugin, parameter_id))
		for parameter_id in plugin.parameters.keys()
	}
	parameters = json.loads(parameter_state_json) if parameter_state_json else []
	apply_parameter_state(plugin, parameters)
	plugin.show_editor()
	return {
		"success": True,
		"plugin": {
			**serialize_plugin(plugin_path, "custom"),
			"parameters": snapshot_changed_plugin_parameters(plugin, initial_defaults),
		},
	}


def ensure_wav_input(input_path: str, ffmpeg_path: str) -> tuple[str, Path | None]:
	source = Path(input_path)
	if source.suffix.lower() == ".wav":
		return str(source), None

	temp_dir = Path(tempfile.mkdtemp(prefix="openscreen-vst3-input-"))
	temp_wav = temp_dir / "input.wav"
	command = [
		ffmpeg_path,
		"-y",
		"-i",
		str(source),
		"-vn",
		"-acodec",
		"pcm_f32le",
		"-ar",
		"48000",
		str(temp_wav),
	]
	subprocess.run(command, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
	return str(temp_wav), temp_dir


def process_audio(
	input_path: str,
	output_path: str,
	ffmpeg_path: str,
	plugin_chain_json: str,
) -> dict[str, Any]:
	chain_state = json.loads(plugin_chain_json)
	plugins = []
	for plugin_state in chain_state:
		plugin = load_plugin(plugin_state["filePath"])
		apply_parameter_state(plugin, plugin_state.get("parameters"))
		plugins.append(plugin)

	board = Pedalboard(plugins)
	normalized_input_path, temp_dir = ensure_wav_input(input_path, ffmpeg_path)
	output_file = Path(output_path)
	output_file.parent.mkdir(parents=True, exist_ok=True)

	try:
		with AudioFile(normalized_input_path) as source_file:
			with AudioFile(
				str(output_file),
				"w",
				source_file.samplerate,
				source_file.num_channels,
			) as rendered_file:
				while source_file.tell() < source_file.frames:
					chunk = source_file.read(PROCESS_CHUNK_SIZE)
					if chunk.size == 0:
						break
					rendered = board(chunk, source_file.samplerate, reset=False)
					rendered_file.write(rendered)
	finally:
		if temp_dir:
			for child in temp_dir.glob("*"):
				try:
					child.unlink()
				except OSError:
					pass
			try:
				temp_dir.rmdir()
			except OSError:
				pass

	return {
		"success": True,
		"path": str(output_file.resolve()),
	}


def main() -> None:
	parser = argparse.ArgumentParser()
	subparsers = parser.add_subparsers(dest="command", required=True)

	scan_parser = subparsers.add_parser("scan")
	scan_parser.add_argument("--root", action="append", default=[])

	inspect_parser = subparsers.add_parser("inspect")
	inspect_parser.add_argument("--plugin", required=True)
	inspect_parser.add_argument("--discovered-from", default="custom")

	editor_parser = subparsers.add_parser("show-editor")
	editor_parser.add_argument("--plugin", required=True)
	editor_parser.add_argument("--state-json")

	process_parser = subparsers.add_parser("process")
	process_parser.add_argument("--input", required=True)
	process_parser.add_argument("--output", required=True)
	process_parser.add_argument("--ffmpeg", required=True)
	process_parser.add_argument("--chain-json", required=True)

	args = parser.parse_args()

	try:
		if args.command == "scan":
			result = scan_effect_plugins(args.root)
		elif args.command == "inspect":
			result = inspect_plugin(args.plugin, args.discovered_from)
		elif args.command == "show-editor":
			result = show_plugin_editor(args.plugin, args.state_json)
		elif args.command == "process":
			result = process_audio(args.input, args.output, args.ffmpeg, args.chain_json)
		else:
			raise ValueError(f"Unsupported command: {args.command}")

		print(json.dumps(result, ensure_ascii=False))
	except Exception as exc:  # noqa: BLE001
		error_payload = {
			"success": False,
			"message": str(exc),
			"error": traceback.format_exc(),
		}
		print(json.dumps(error_payload, ensure_ascii=False))
		sys.exit(1)


if __name__ == "__main__":
	main()
