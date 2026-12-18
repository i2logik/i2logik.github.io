from pathlib import Path
import sys
import zipfile

with zipfile.ZipFile('assets/lab/lab-source.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
    for name in ['build', 'machine.c', 'rv32.patch', 'kernel.config', 'busybox.config', 'uclibc.config',
                 'sha256sums', 'source.py', 'init', 'profile', 'README.md', 'vm.test.mjs']:
        archive.write(Path('_tools/lab') / name)
    for name in ['sources.txt', 'worker.js', 'console.html', 'console.js', 'console.css', 'GPL-2.txt',
                 'LGPL-2.1.txt', 'mini-rv32ima-LICENSE.txt', 'xterm-LICENSE.txt']:
        archive.write(Path('assets/lab') / name)
    for name in ['terminal.js', 'desktop.js', 'serial.js', 'player.js', 'supply.js', 'lab-sound.js']:
        archive.write(Path('assets/js') / name)
    archive.write('assets/images/block.svg')
    for name in ['mini-rv32ima.h', 'default64mbdtc.h']:
        path = Path('mini-rv32ima') / name
        archive.write(Path(sys.argv[1]) / path, Path('mini-rv32ima') / path)
