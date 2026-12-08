"""Stage the Windows portable layout from the current checkout and its compiled bridge."""
import argparse
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def stage(destination):
    destination.mkdir(parents=True, exist_ok=False)
    # The committed release manifest can lag behind main's files. Reuse PoB's
    # manifest.cfg rules to include the data and native runtime from this commit.
    subprocess.run([sys.executable, "update_manifest.py", "--quiet"], cwd=ROOT, check=True)
    manifest = ET.parse(ROOT / "manifest-updated.xml")
    source_dirs = {"default": ROOT, "runtime": ROOT / "runtime",
                   "program": ROOT / "src", "tree": ROOT / "src"}
    for entry in manifest.findall("File"):
        name = entry.attrib["name"]
        target = destination / name.replace("{space}", " ")
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source_dirs[entry.attrib["part"]] / name, target)
        # Upstream updates must leave the standalone MCP entry point intact.
        if name.startswith("MCP/") or name == "LaunchMCP.lua":
            manifest.getroot().remove(entry)

    # Match the portable updater configuration used by the fork's Windows bridge.
    manifest.find("Version").attrib.update(branch="master", platform="win32")
    manifest.write(destination / "manifest.xml", encoding="utf-8", xml_declaration=True)
    shutil.copyfile(ROOT / "runtime/Update.exe", destination / "Update.exe")
    shutil.copyfile(ROOT / "src/_SimpleGraphic.def.lua", destination / "_SimpleGraphic.def.lua")
    shutil.copyfile(ROOT / "src/HeadlessWrapper.lua", destination / "MCP/HeadlessWrapper.lua")
    shutil.copyfile(ROOT / "mcp/PoB MCP.cmd", destination / "PoB MCP.cmd")
    for name in ("server.cjs", "BatchHost.exe"):
        shutil.copyfile(ROOT / "mcp/dist" / name, destination / "MCP" / name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="New directory for the portable build")
    stage(parser.parse_args().destination)
