"""Read, check and save config.json."""
import json
from pathlib import Path

CONFIG = Path(__file__).resolve().parent / "config.json"

# Cue names used in config.json -> the letter djcues uses for that cue
CUES = {
    "first beat": "A",
    "loop in": "B",
    "buildup": "C",
    "drop": "D",
    "breakdown": "E",
    "second drop": "F",
    "outro": "G",
    "loop out": "H",
}
PADS = "ABCDEFGH"
OFF = "off"
DEFAULTS = {
    "pads": {pad: cue for cue, pad in CUES.items()},
    "loop_bars": 4,
    "memory_cues": True,
    "memory_cue_bars_before": 16,
}


class Stop(Exception):
    """Something the person has to fix. The message is shown in the app."""


def stop(message):
    raise Stop(f"Problem in config.json: {message}")


def load_settings(path=CONFIG):
    try:
        # utf-8-sig also accepts files saved by Notepad with a BOM
        config = json.loads(path.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        raise Stop(f"Missing {path}") from None
    except json.JSONDecodeError as e:
        stop(f"line {e.lineno} is not valid JSON ({e.msg}). Check for a missing comma or quote.")
    return check_settings(config)


def save_settings(settings, path=CONFIG):
    settings = check_settings(settings)
    path.write_text(json.dumps(settings, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return settings


def check_settings(config):
    if not isinstance(config, dict):
        stop("it should start with { and end with }")
    unknown = sorted(set(config) - {"playlist", *DEFAULTS})
    if unknown:
        stop(f"unknown setting: {', '.join(unknown)}")
    if not isinstance(config.get("playlist"), str) or not config["playlist"].strip():
        stop('it needs a line like "playlist": "--AutoQue"')

    settings = {"playlist": config["playlist"], **DEFAULTS, **config}
    settings["pads"] = check_pads(settings["pads"])
    if not isinstance(settings["memory_cues"], bool):
        stop("memory_cues must be true or false, without quotes")
    for key, low in (("loop_bars", 1), ("memory_cue_bars_before", 0)):
        value = settings[key]
        if type(value) is not int or not low <= value <= 64:
            stop(f"{key} must be a whole number from {low} to 64, without quotes")
    return settings


def check_pads(pads):
    if not isinstance(pads, dict) or set(pads) != set(PADS):
        stop('pads must list A to H once each. Use "off" for a pad you don\'t want.')
    result = {}
    for pad in PADS:
        cue = pads[pad].strip().lower() if isinstance(pads[pad], str) else pads[pad]
        if cue != OFF and cue not in CUES:
            stop(f'pad {pad} is "{pads[pad]}". Choose from: {", ".join([*CUES, OFF])}')
        if cue != OFF and cue in result.values():
            stop(f'"{cue}" is on more than one pad')
        result[pad] = cue
    if set(result.values()) == {OFF}:
        stop("every pad is off")
    return result
