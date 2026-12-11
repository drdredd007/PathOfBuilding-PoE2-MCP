"""Package the checkout and the upstream CI runtime as an offline Linux x86-64 zip."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
IMAGE = "ghcr.io/pathofbuildingcommunity/pathofbuilding-tests@sha256:7330c28adb8673e1d37ad6a05bf4d07855de1020c40d8da57234bd067c7ed0f2"
NATIVE = {
    "ld-musl-x86_64.so.1": ("/lib/ld-musl-x86_64.so.1", "42c6bdb3768c0a87d3412ca96a060f35efa77f1c17e51822273546f5910d9d46"),
    "luajit": ("/usr/local/bin/luajit", "11261c386c2cad302b9363359132517a0e7ecf8364635fff123572071058660a"),
    "libgcc_s.so.1": ("/usr/lib/libgcc_s.so.1", "fd2fd9f296ea16052681d3192e7356f28e2fc916c5b5220610b86af03688ef17"),
    "lua-utf8.so": ("/usr/local/lib/lua/5.1/lua-utf8.so", "359fc6a51adfa264a837b471e4c0c9afd907609a9af76f3ad9eb0d1b8ff761f2"),
}


def collect_native(directory):
    container = subprocess.check_output(["docker", "create", "--platform=linux/amd64", IMAGE], text=True).strip()
    try:
        for name, (source, _) in NATIVE.items():
            subprocess.run(["docker", "cp", "-L", container + ":" + source, str(directory / name)], check=True)
    finally:
        subprocess.run(["docker", "rm", container], check=True, stdout=subprocess.DEVNULL)


def release_source(directory):
    revision = (REPO / "mcp/engine-revision").read_text().strip()
    archive = directory / "source.zip"
    subprocess.run(["git", "archive", "--format=zip", "-o", str(archive), revision, "--",
                    "LICENSE.md", "manifest.xml", "runtime/lua", "src/*.lua"], cwd=REPO, check=True)
    with zipfile.ZipFile(archive) as source:
        source.extractall(directory / "source")
    return directory / "source"


def package(output, source, native):
    files = {"pob.py": HERE / "pob.py", "README.md": HERE / "portable.ru.md",
             "starter.md": REPO / "docs/league-start-1.0-duelist.ru.md",
             "fireball.xml": HERE.parent / "test/fireball.xml", "LICENSE.md": source / "LICENSE.md",
             "engine/MCP/HeadlessWrapper.lua": REPO / "src/HeadlessWrapper.lua",
             "engine/Launch.lua": REPO / "src/Launch.lua",
             "engine/MCP/Batch.lua": REPO / "src/MCP/Batch.lua",
             "engine/MCP/BuildAccess.lua": REPO / "src/MCP/BuildAccess.lua"}
    for subdir in ("Classes", "Data", "Modules", "TreeData"):
        root = source / "src" / subdir
        if not root.is_dir():
            raise ValueError(f"Missing {root}. Use a full checkout of the matching release.")
        for file in root.rglob("*.lua"):
            files["engine/" + file.relative_to(source / "src").as_posix()] = file
    for name in ("GameVersions.lua", "_SimpleGraphic.def.lua", "UpdateCheck.lua"):
        files["engine/" + name] = source / "src" / name
    for file in (source / "runtime/lua").rglob("*.lua"):
        files["engine/lua/" + file.relative_to(source / "runtime/lua").as_posix()] = file
    for relative in ("engine/lua/dkjson.lua", "engine/Data/Gems.lua", "engine/TreeData/1_0/tree.lua"):
        if relative not in files:
            raise ValueError("Incomplete checkout: missing " + relative)
    for file in (HERE / "licenses").iterdir():
        files["licenses/" + file.name] = file
    for name, (_, digest) in NATIVE.items():
        file = native / name
        if hashlib.sha256(file.read_bytes()).hexdigest() != digest:
            raise ValueError("Unexpected upstream binary: " + name)
        files["engine/native/" + name] = file
    version = ET.parse(source / "manifest.xml").find("Version").attrib["number"]
    manifest = f'<PoBVersion><Version number="{version}" branch="master" platform="linux"/></PoBVersion>'
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=output.parent, delete=False) as tmp:
        temp = Path(tmp.name)
    try:
        with zipfile.ZipFile(temp, "w", zipfile.ZIP_DEFLATED, compresslevel=8) as archive:
            for name in sorted([*files, "engine/manifest.xml"]):
                entry = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = (0o100755 if name.startswith("engine/native/") else 0o100644) << 16
                data = manifest.encode() if name == "engine/manifest.xml" else files[name].read_bytes()
                if not name.startswith("engine/native/"):
                    data = data.replace(b"\r\n", b"\n")
                archive.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=8)
        os.replace(temp, output)
    finally:
        temp.unlink(missing_ok=True)
    print(output, output.stat().st_size, hashlib.sha256(output.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source", type=Path, help="existing checkout of the pinned PoB engine")
    parser.add_argument("--native-dir", type=Path, help="directory of verified upstream binaries instead of Docker")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as work:
        native = args.native_dir or Path(work)
        if not args.native_dir:
            collect_native(native)
        package(args.output.resolve(), args.source or release_source(Path(work)), native)
