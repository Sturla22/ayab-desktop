"""Package the shared AYAB converters and flash tools alongside Electron."""
from hashlib import sha256
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.request

out = Path('tools')
out.mkdir(exist_ok=True)
for name, url, digest in [
    ('uno.hex', 'AllYarnsAreBeautiful/ayab-firmware/releases/download/1.0.0/ayab_monolithic_uno.hex',
     '4e620ebf0bc1423117470947cccc138bcc733874022b02b688b79ee86b2b8a6a'),
    ('esp32c3.bin', 'MathKnitting/silverreed-firmware/releases/download/v1.11.1/firmware-esp32c3.bin',
     '0af53faf4f2cb406e378eb707aa70161034a54ccf72f1c83e9c86c84909f0b1f'),
]:
    dest = out / name
    if not dest.exists():
        urllib.request.urlretrieve('https://github.com/' + url, dest)
    if sha256(dest.read_bytes()).hexdigest() != digest:
        sys.exit('Firmware checksum failed for ' + name)
for name in {'win32': ['avrdude.exe', 'avrdude.conf', 'libusb0.dll'],
             'darwin': ['avrdude_mac', 'avrdude_mac.conf']}.get(sys.platform, []):
    shutil.copy2(Path('../src/main/resources/base/ayab/firmware') / name, out)
subprocess.run([sys.executable, '-m', 'PyInstaller', '--noconfirm', '--onefile',
                '--paths', '../src/main/python/main/ayab', '--collect-data', 'esptool',
                '--exclude-module', 'PySide6', '--name', 'ayab-tools', '--distpath', 'tools',
                '--specpath', 'release/helper', '--workpath', 'release/helper', 'companion.py'],
               check=True)
