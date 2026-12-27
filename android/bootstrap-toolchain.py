"""Download the pinned Android SDK platform, build tools and ECJ from official distribution repositories."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import urllib.request
import zipfile

root = Path(__file__).resolve().parent / "toolchain"
root.mkdir(exist_ok=True)
packages = [
    ("https://dl.google.com/android/repository/platform-35_r02.zip", "platform.zip", "0bb560a90a7a2cbd0dd8348224d518b638fe7949", "platform"),
    ("https://dl.google.com/android/repository/build-tools_r35.0.1_linux.zip", "build-tools.zip", "e009a9b188cfeb1d2b4c318ab5cb4f1ddc368861", "build-tools"),
    ("https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.39.0/ecj-3.39.0.jar", "ecj.jar", None, None),
]

def download(entry):
    url, name, expected, directory = entry
    if expected is None:
        expected = urllib.request.urlopen(url + ".sha1", timeout=20).read().decode().strip().split()[0]
    target = root / name
    partial = target.with_suffix(target.suffix + ".tmp")
    digest = hashlib.sha1()
    with urllib.request.urlopen(url, timeout=90) as response, partial.open("wb") as out:
        while chunk := response.read(1024 * 1024):
            out.write(chunk)
            digest.update(chunk)
    if digest.hexdigest() != expected:
        partial.unlink(missing_ok=True)
        raise RuntimeError("Archive checksum mismatch: " + name)
    partial.replace(target)
    if directory:
        import subprocess
        dest = root / directory
        dest.mkdir(exist_ok=True)
        subprocess.run(["unzip", "-o", "-q", str(target), "-d", str(dest)], check=True)
    print(name + " verified")

with ThreadPoolExecutor(max_workers=3) as pool:
    list(pool.map(download, packages))
