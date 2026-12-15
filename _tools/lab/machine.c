#include <stdint.h>
#include "default64mbdtc.h"

#define MINI_RV32_RAM_SIZE (16 * 1024 * 1024)
#define MINIRV32_IMPLEMENTATION
#define MINIRV32_HANDLE_MEM_LOAD_CONTROL(addr, val) val = readDevice(addr)
#define MINIRV32_HANDLE_MEM_STORE_CONTROL(addr, val) writeDevice(addr, val)

extern uint32_t pending(void);
extern uint32_t receive(void);
extern void transmit(uint32_t value);
extern void shutdown(void);

static uint32_t readDevice(uint32_t address);
static void writeDevice(uint32_t address, uint32_t value);

#include "mini-rv32ima.h"

static struct MiniRV32IMAState cpu;
static uint8_t ram[MINI_RV32_RAM_SIZE];

static uint32_t readDevice(uint32_t address)
{
    switch (address) {
    case 0x10000005: return 0x60 | pending();
    case 0x10000000: return receive();
    case 0x1100bffc: return cpu.timerh;
    case 0x1100bff8: return cpu.timerl;
    default: return 0;
    }
}

static void writeDevice(uint32_t address, uint32_t value)
{
    switch (address) {
    case 0x10000000: transmit(value & 255); break;
    case 0x11004004: cpu.timermatchh = value; break;
    case 0x11004000: cpu.timermatchl = value; break;
    case 0x11100000: shutdown(); break;
    }
}

uint8_t *boot(void)
{
    uint32_t offset = sizeof(ram) - 0x4000;
    uint8_t *tree = ram + offset;
    for (unsigned i = 0; i < sizeof(default64mbdtb); i++)
        tree[i] = default64mbdtb[i];
    *(uint32_t *)(tree + 0x13c) = __builtin_bswap32(offset);
    cpu.pc = MINIRV32_RAM_IMAGE_OFFSET;
    cpu.regs[11] = cpu.pc + offset;
    cpu.extraflags = 3;
    return ram;
}

int32_t step(uint32_t microseconds)
{
    return MiniRV32IMAStep(&cpu, ram, 0, microseconds, 20000);
}
