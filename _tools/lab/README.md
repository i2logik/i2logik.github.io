# Lab

Jekyll copies the prebuilt files in `assets/lab`. There is no extra Pages build step.

## Rebuild the browser assets

Install Clang with wasm-ld (tested with version 18), Git, Python 3, curl and unzip.
From the repository root, or from the extracted source archive, run

```sh
git clone https://github.com/cnlohr/mini-rv32ima.git
git -C mini-rv32ima checkout 84858f58cb41899705e2ff2d6ee3b2d5c0795bfe
curl -fLO https://raw.githubusercontent.com/cnlohr/mini-rv32ima-images/master/images/linux-6.1.14-rv32nommu-cnl-1.zip
unzip linux-6.1.14-rv32nommu-cnl-1.zip Image
sh _tools/lab/build mini-rv32ima Image
```

## Changes by i2logik on 15 December 2026

The build replaces /init and /etc/profile and removes the sample programs in /root.
It patches /bin/busybox with the instructions in rv32.S. The kernel code is unchanged.
Two fixes apply to the C library linked into this specific BusyBox image.
At 0x50dc, ftruncate64 keeps the length in a1 and a2. The original call shifted
it left by 32 bits. At 0x2179c, openat returns EFAULT for a null path before
the kernel tries to read it. BusyBox vi passes a null path on startup without a filename.

To refresh the browser terminal, copy lib/xterm.js without its source map reference,
css/xterm.css and LICENSE from @xterm/xterm 5.5.0.

## Guest sources

For the Linux, BusyBox and C library sources, see `assets/lab/sources.txt`.
The original image used the following Buildroot revision. The configuration
files come from the emulator revision that introduced this image.

```sh
cd mini-rv32ima
git clone https://github.com/cnlohr/buildroot.git
git -C buildroot checkout f6c5488ad2e8e83e69b29dd573edaeea90a640c2
git checkout 71a015eaa05f71ac57f8e29c76dbfa6514f52301
make toolchain
```
