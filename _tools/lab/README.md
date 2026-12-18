# Lab VM

GitHub Pages serves the files in `assets/lab` directly. In Serial, select
`/dev/ttyUSB0 · Devboard` and press Connect. The virtual USB adapter needs
no hardware or browser permission. It stays connected if the board loses power.

Linux starts on the first connection with board power. Closing Serial or
returning to the room leaves the port open. Disconnect releases the port
and leaves the board running. A hidden browser tab pauses Linux.

The simulation uses the 2.7 to 5.5 V range in the
[Uno R3 datasheet](https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf).
Below 2.7 V the board loses power and its temporary files. Above 5.5 V the
simulated supply trips and the board burns out. The damaged board draws no
current and cannot boot. The browser stores this state in local storage under
`lab-board-burned`. The console retains earlier output across boots.

## Rebuild

The build uses Ubuntu 24.04 on x86-64 with Binutils 2.42 and Clang 18.
Install the following packages.

```sh
sudo apt install build-essential clang lld git curl python3 flex bison bc rsync \
  libssl-dev libelf-dev zlib1g-dev libzstd-dev libiberty-dev binutils-dev \
  binutils-multiarch binutils-source gcc-riscv64-unknown-elf binutils-riscv64-unknown-elf
```

The source ZIP includes the two emulator headers. For a Git checkout of the
website, fetch them first.

```sh
git clone https://github.com/cnlohr/mini-rv32ima.git
git -C mini-rv32ima checkout 84858f58cb41899705e2ff2d6ee3b2d5c0795bfe
```

Run these commands from the repository root or the extracted ZIP.
The build verifies the archives against `_tools/lab/sha256sums`.

```sh
mkdir -p downloads
(
  cd downloads
  curl -fLO https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.1.195.tar.xz
  curl -fLO https://busybox.net/downloads/busybox-1.38.0.tar.bz2
  curl -fLO https://downloads.uclibc-ng.org/releases/1.0.60/uClibc-ng-1.0.60.tar.xz
  curl -fLo elf2flt-2024.05.tar.gz https://codeload.github.com/uclinux-dev/elf2flt/tar.gz/refs/tags/v2024.05
  curl -fLO https://registry.npmjs.org/@xterm/xterm/-/xterm-6.0.0.tgz
)
sh _tools/lab/build mini-rv32ima downloads
```

Run `node _tools/lab/vm.test.mjs` with Node 18 or later to test the built
image and its WebAssembly interface.

## Guest changes by i2logik, 15 December 2026

The Linux patch enables 32-bit RISC-V without a memory management unit.
It adapts the Kconfig changes from the patch listed in `assets/lab/sources.txt`.
The kernel omits networking and block devices. The build links BusyBox
with uClibc-ng, converts it to a flat executable and embeds it in the kernel
with the account files, `/init` and `/etc/profile`. The shell runs as user
`lab` with limits on processes, open files and file size.
