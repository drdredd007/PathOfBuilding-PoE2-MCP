"""Stage the runnable Windows build and the small public feed used by its updater."""
import argparse
import hashlib
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FORK = "https://raw.githubusercontent.com/drdredd007/PathOfBuilding-PoE2-MCP/"


def stage(destination, feed, revision):
    destination.mkdir(parents=True, exist_ok=False)
    feed.mkdir(parents=True, exist_ok=False)
    subprocess.run([sys.executable, "update_manifest.py", "--quiet"], cwd=ROOT, check=True)
    manifest = ET.parse(ROOT / "manifest-updated.xml")
    for source in manifest.findall("Source"):
        url = source.attrib["url"].replace("{branch}", revision)
        if not url.startswith(FORK):
            raise ValueError(f"Unexpected update source: {url}")
        source.set("url", url)
    if manifest.find("Source[@part='default']").get("url") != FORK + "pob-updates/":
        raise ValueError("The installed updater needs a stable manifest URL")

    source_dirs = {"default": ROOT, "runtime": ROOT / "runtime",
                   "program": ROOT / "src", "tree": ROOT / "src"}
    for entry in manifest.findall("File"):
        name, part = entry.attrib["name"], entry.attrib["part"]
        target = destination / name.replace("{space}", " ")
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source_dirs[part] / name, target)
        if part == "default":
            shutil.copyfile(target, feed / name)

    # These installed paths differ from the source layout or are built on Windows.
    # Publish exact copies alongside the manifest so they also receive updates.
    extras = {
        "MCP/HeadlessWrapper.lua": ROOT / "src/HeadlessWrapper.lua",
        "_SimpleGraphic.def.lua": ROOT / "src/_SimpleGraphic.def.lua",
        "PoB MCP.cmd": ROOT / "mcp/PoB MCP.cmd",
        "MCP/server.cjs": ROOT / "mcp/dist/server.cjs",
        "MCP/BatchHost.exe": ROOT / "mcp/dist/BatchHost.exe",
    }
    for name, source in extras.items():
        target = destination / name
        shutil.copyfile(source, target)
        published = feed / name
        published.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(target, published)
        ET.SubElement(manifest.getroot(), "File", name=name, part="default",
                      sha1=hashlib.sha1(target.read_bytes()).hexdigest())

    # Update.exe is the separate process used when native runtime files are replaced.
    shutil.copyfile(ROOT / "runtime/Update.exe", destination / "Update.exe")
    manifest.write(feed / "manifest.xml", encoding="utf-8", xml_declaration=True)
    manifest.find("Version").attrib.update(branch="dev", platform="win32")
    manifest.write(destination / "manifest.xml", encoding="utf-8", xml_declaration=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("feed", type=Path)
    args = parser.parse_args()
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    stage(args.destination, args.feed, revision)
