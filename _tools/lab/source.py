from pathlib import Path
import subprocess
import sys
import zipfile

revision = '71a015eaa05f71ac57f8e29c76dbfa6514f52301'
with zipfile.ZipFile('assets/lab/lab-source.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
    for name in ['build', 'machine.c', 'rv32.S', 'image.py', 'source.py', 'init', 'profile', 'README.md']:
        archive.write(Path('_tools/lab') / name)
    for name in ['sources.txt', 'worker.js', 'GPL-2.txt', 'LGPL-2.1.txt', 'mini-rv32ima-LICENSE.txt']:
        archive.write(Path('assets/lab') / name)
    for name in ['terminal.js', 'desktop.js', 'serial.js', 'player.js']:
        archive.write(Path('assets/js') / name)
    for name in ['configs/custom_kernel_config', 'configs/busybox_config', 'configs/buildroot_config', 'Makefile']:
        data = subprocess.check_output(['git', '-C', sys.argv[1], 'show', f'{revision}:{name}'])
        archive.writestr('upstream/' + name, data)
