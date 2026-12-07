"""Run one isolated PoE 2 calculation. Uses only Python's standard library."""
import argparse
import base64
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zlib

HERE = Path(__file__).resolve().parent
LIMIT = 16 * 1024 * 1024
BASIC = ("CombinedDPS", "TotalDPS", "FullDPS", "AverageDamage", "Speed", "HitChance",
         "CritChance", "TotalEHP", "Life", "EnergyShield", "Mana", "ManaPerSecondCost",
         "ManaRegenRecovery", "SpiritUnreserved", "Armour", "Evasion", "FireResist",
         "ColdResist", "LightningResist", "ChaosResist")


def runtime():
    return Path(os.environ.get("POB_MCP_RUNTIME", HERE / "engine")).resolve()


def engine_info():
    root = runtime()
    version = ET.parse(root / "manifest.xml").find("Version").attrib["number"]
    versions = sorted(p.parent.name for p in (root / "TreeData").glob("*/tree.lua"))
    if not versions:
        raise ValueError("No passive trees installed")
    return {"pobVersion": version, "treeVersions": versions}


def decode_code(code):
    encoded = code.strip().encode("ascii")
    if len(encoded) > LIMIT:
        raise ValueError("Export code is too large")
    compressed = base64.b64decode(encoded + b"=" * (-len(encoded) % 4), altchars=b"-_", validate=True)
    stream = zlib.decompressobj()
    raw = stream.decompress(compressed, LIMIT + 1)
    if len(raw) > LIMIT or not stream.eof or stream.unused_data:
        raise ValueError("Invalid or oversized compressed build")
    return raw.decode("utf-8-sig")


def calculate(request):
    if not isinstance(request, dict) or set(request) - {"xml", "code", "example", "detail", "edits"}:
        raise ValueError("Expected xml, code or example with optional detail and edits")
    sources = [k for k in ("xml", "code", "example") if k in request]
    if len(sources) != 1:
        raise ValueError("Supply exactly one of xml, code or example")
    if sources == ["example"]:
        if request["example"] != "fireball":
            raise ValueError("Unknown example")
        fixture = HERE / "fireball.xml"
        if not fixture.is_file():
            fixture = HERE.parent / "test" / "fireball.xml"
        xml = fixture.read_text(encoding="utf-8")
    elif sources == ["code"]:
        xml = decode_code(request["code"])
    else:
        xml = request["xml"]
    if not isinstance(xml, str) or len(xml.encode("utf-8")) > LIMIT or "<!DOCTYPE" in xml:
        raise ValueError("Expected PoE 2 XML under 16 MiB without a DTD")
    tree = ET.fromstring(xml)
    if tree.tag != "PathOfBuilding2" or tree.find("Build") is None:
        raise ValueError("Expected a PoE 2 build export with a Build section")
    info = engine_info()
    for spec in tree.findall("./Tree/Spec"):
        version = spec.get("treeVersion")
        if version and version not in info["treeVersions"]:
            raise ValueError(f"Tree {version} unavailable in PoB {info['pobVersion']}")
    detail = request.get("detail", "basic")
    edits = request.get("edits", [])
    if detail not in ("all", "basic") or not isinstance(edits, list) or len(edits) > 100:
        raise ValueError("Invalid detail or edits")
    for edit in edits:
        if (not isinstance(edit, dict) or set(edit) - {"group", "slot", "expectedName", "name", "enabled"}
                or any(type(edit.get(k)) is not int or edit[k] < 1 for k in ("group", "slot"))
                or not isinstance(edit.get("expectedName"), str) or not edit["expectedName"]
                or ("name" not in edit and "enabled" not in edit)
                or ("name" in edit and (not isinstance(edit["name"], str) or not edit["name"]))
                or ("enabled" in edit and type(edit["enabled"]) is not bool)):
            raise ValueError("Invalid gem edit")
    root = runtime()
    inherited = ("SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR", "PATH", "LANG", "LC_ALL")
    env = {key: os.environ[key] for key in inherited if key in os.environ}
    if os.name == "nt":
        command = [str(root / "MCP" / "BatchHost.exe")]
    else:
        if platform.system() != "Linux" or platform.machine() not in ("x86_64", "amd64"):
            raise ValueError("The portable runtime requires Linux x86-64")
        native = root / "native"
        loader = native / "ld-musl-x86_64.so.1"
        # Zip readers may discard the executable bit.
        if not os.access(loader, os.X_OK):
            loader.chmod(0o755)
        command = [str(loader), "--library-path", str(native), str(native / "luajit"),
                   "-joff", "MCP/Batch.lua"]
        env["LUA_CPATH"] = str(native / "?.so")
    with tempfile.TemporaryDirectory(prefix="pob2-cloud-") as profile:
        env["POB_MCP_PROFILE"] = profile
        env["HOME"] = profile
        job = json.dumps({"xml": xml, "edits": edits}, ensure_ascii=False).encode("utf-8") + b"\n"
        process = subprocess.run(command, input=job, cwd=root, env=env, capture_output=True, timeout=70)
    if process.returncode:
        message = process.stderr.decode("utf-8", errors="replace").strip().splitlines()
        raise ValueError("PoB worker failed: " + (message[-1][:400] if message else str(process.returncode)))
    result = json.loads(process.stdout)
    if "error" in result:
        raise ValueError(result["error"])
    build = result["value"]
    warnings = []
    for group in build.get("groups", []):
        for gem in group.get("gems", []):
            if gem.get("enabled") and gem.get("name") and not gem.get("id"):
                warnings.append("Unresolved gem: " + gem["name"])
    if detail == "basic":
        build.pop("groups", None)
        build["stats"] = {k: build["stats"][k] for k in BASIC if k in build["stats"]}
    return {"engine": info, "build": build, "warnings": warnings}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--xml", type=Path)
    source.add_argument("--code-file", type=Path)
    source.add_argument("--example", choices=["fireball"])
    source.add_argument("--request", action="store_true", help="read a JSON request from stdin")
    source.add_argument("--info", action="store_true")
    parser.add_argument("--all", action="store_true", help="include gem groups and all scalar stats")
    parser.add_argument("--edits", help="JSON array of support gem replacements or toggles")
    args = parser.parse_args()
    if args.info:
        return engine_info()
    if args.request:
        data = sys.stdin.buffer.read(2 * LIMIT + 1)
        if len(data) > 2 * LIMIT:
            raise ValueError("Request too large")
        return calculate(json.loads(data))
    if args.xml or args.code_file:
        file = args.xml or args.code_file
        if file.stat().st_size > LIMIT:
            raise ValueError("Input file too large")
        request = {"xml" if args.xml else "code": file.read_text(encoding="utf-8-sig")}
    else:
        request = {"example": args.example}
    request.update(detail="all" if args.all else "basic", edits=json.loads(args.edits or "[]"))
    return calculate(request)


if __name__ == "__main__":
    try:
        print(json.dumps(main(), ensure_ascii=True, allow_nan=False))
    except (ValueError, KeyError, TypeError, OSError, ET.ParseError, zlib.error, subprocess.TimeoutExpired) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
