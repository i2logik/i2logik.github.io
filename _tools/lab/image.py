import gzip
import hashlib
from pathlib import Path
import sys

source = Path(__file__).parent
kernel = bytearray(Path(sys.argv[1]).read_bytes())
if hashlib.sha256(kernel).hexdigest() != '5f596134705d5aa8e7c8c406695a560d08faaff4a86bc715659e53cbebba6c7e':
    sys.exit('Expected linux-6.1.14-rv32nommu-cnl-1 Image')
fixes = Path(sys.argv[3]).read_bytes()
if len(fixes) != 44:
    sys.exit('Unexpected RV32 system call code size')

start = offset = kernel.index(b'070701')
archive = bytearray()
while kernel[offset:offset+6] == b'070701':
    header = kernel[offset:offset+110]
    size = int(header[54:62], 16)
    name_size = int(header[94:102], 16)
    name = kernel[offset+110:offset+109+name_size].decode()
    data_start = (offset + 110 + name_size + 3) & ~3
    data = kernel[data_start:data_start+size]
    if name == 'bin/busybox':
        data[0x50dc:0x50f4] = fixes[:24]
        data[0x2179c:0x217b0] = fixes[24:]
    if name == 'init':
        data = (source / 'init').read_bytes()
    if name == 'etc/profile':
        data = (source / 'profile').read_bytes()
    if not name.startswith('root/'):
        header[54:62] = f'{len(data):08X}'.encode()
        archive.extend(header)
        archive.extend(kernel[offset+110:data_start])
        archive.extend(data)
        archive.extend(bytes(-len(data) % 4))
    offset = (data_start + size + 3) & ~3

if len(archive) > offset - start:
    sys.exit('Initial filesystem too large')
kernel[start:offset] = archive.ljust(offset - start, b'\0')
Path(sys.argv[2]).write_bytes(gzip.compress(kernel, compresslevel=9, mtime=0))
