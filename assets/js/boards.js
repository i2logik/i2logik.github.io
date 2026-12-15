export const boards = {
  pi: {
    name: "Raspberry Pi · 40-pin",
    orientation: "Top view · GPIO header on the right · pin 1 at the top",
    source: "https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#gpio",
    left: [
      "3V3", "GPIO2 I2C1 SDA", "GPIO3 I2C1 SCL", "GPIO4 GPCLK0", "GND", "GPIO17", "GPIO27",
      "GPIO22", "3V3", "GPIO10 SPI0 MOSI", "GPIO9 SPI0 MISO", "GPIO11 SPI0 SCLK", "GND",
      "GPIO0 ID_SD · EEPROM SDA", "GPIO5", "GPIO6", "GPIO13 PWM1", "GPIO19 PCM FS", "GPIO26", "GND"
    ],
    right: [
      "5V", "5V", "GND", "GPIO14 UART TX", "GPIO15 UART RX", "GPIO18 PCM CLK", "GND", "GPIO23",
      "GPIO24", "GND", "GPIO25", "GPIO8 SPI0 CE0", "GPIO7 SPI0 CE1", "GPIO1 ID_SC · EEPROM SCL",
      "GND", "GPIO12 PWM0", "GND", "GPIO16", "GPIO20 PCM DIN", "GPIO21 PCM DOUT"
    ]
  },
  pico: {
    name: "Raspberry Pi Pico · RP2040",
    orientation: "Top view · USB at the top",
    source: "https://datasheets.raspberrypi.com/pico/Pico-R3-A4-Pinout.pdf",
    left: [
      "GP0 UART0 TX · I2C0 SDA · SPI0 RX", "GP1 UART0 RX · I2C0 SCL · SPI0 CSn", "GND",
      "GP2 I2C1 SDA · SPI0 SCK", "GP3 I2C1 SCL · SPI0 TX", "GP4 UART1 TX · I2C0 SDA · SPI0 RX",
      "GP5 UART1 RX · I2C0 SCL · SPI0 CSn", "GND", "GP6 I2C1 SDA · SPI0 SCK", "GP7 I2C1 SCL · SPI0 TX",
      "GP8 UART1 TX · I2C0 SDA · SPI1 RX", "GP9 UART1 RX · I2C0 SCL · SPI1 CSn", "GND",
      "GP10 I2C1 SDA · SPI1 SCK", "GP11 I2C1 SCL · SPI1 TX", "GP12 UART0 TX · I2C0 SDA · SPI1 RX",
      "GP13 UART0 RX · I2C0 SCL · SPI1 CSn", "GND", "GP14 I2C1 SDA · SPI1 SCK", "GP15 I2C1 SCL · SPI1 TX"
    ],
    right: [
      "VBUS", "VSYS", "GND", "3V3_EN Enable", "3V3 Output", "ADC_VREF", "GP28 ADC2 · I2C0 SDA",
      "AGND Analog ground", "GP27 ADC1 · I2C1 SCL", "GP26 ADC0 · I2C1 SDA", "RUN Reset", "GP22", "GND",
      "GP21 I2C0 SCL", "GP20 I2C0 SDA", "GP19 SPI0 TX · I2C1 SCL", "GP18 SPI0 SCK · I2C1 SDA", "GND",
      "GP17 UART0 RX · SPI0 CSn · I2C0 SCL", "GP16 UART0 TX · SPI0 RX · I2C0 SDA"
    ]
  },
  uno: {
    name: "Arduino Uno R3",
    orientation: "Top view · USB at the top · outer headers",
    source: "https://docs.arduino.cc/resources/pinouts/A000066-full-pinout.pdf",
    left: [
      null, null, null, null, "NC Reserved", "IOREF", "RESET", "3V3", "5V", "GND", "GND", "VIN",
      "A0 ADC0", "A1 ADC1", "A2 ADC2", "A3 ADC3", "A4 ADC4 · I2C SDA", "A5 ADC5 · I2C SCL"
    ],
    right: [
      "SCL I2C · A5", "SDA I2C · A4", "AREF", "GND", "D13 SPI SCK · LED", "D12 SPI CIPO · MISO",
      "D11 SPI COPI · MOSI · PWM", "D10 SPI SS · PWM", "D9 PWM", "D8", "D7", "D6 PWM", "D5 PWM",
      "D4", "D3 PWM", "D2", "D1 UART TX", "D0 UART RX"
    ]
  },
  nano: {
    name: "Arduino Nano · Classic",
    orientation: "Top view · Mini USB at the top · outer headers",
    source: "https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf",
    left: [
      "D13 SPI SCK · LED", "3V3", "AREF", "A0 ADC0", "A1 ADC1", "A2 ADC2", "A3 ADC3",
      "A4 ADC4 · I2C SDA", "A5 ADC5 · I2C SCL", "A6 ADC6 · analog only", "A7 ADC7 · analog only",
      "5V", "RESET", "GND", "VIN"
    ],
    right: [
      "D12 SPI CIPO · MISO", "D11 SPI COPI · MOSI · PWM", "D10 SPI SS · PWM", "D9 PWM", "D8", "D7",
      "D6 PWM", "D5 PWM", "D4", "D3 PWM", "D2", "GND", "RESET", "D0 UART RX", "D1 UART TX"
    ]
  },
  esp32: {
    name: "ESP32-DevKitC V4 · WROOM",
    orientation: "Top view · USB at the bottom · J2 left, J3 right",
    source: "https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html#header-block",
    left: [
      "3V3", "EN Reset", "VP GPIO36 · ADC1_CH0 · input only", "VN GPIO39 · ADC1_CH3 · input only",
      "IO34 GPIO34 · ADC1_CH6 · input only", "IO35 GPIO35 · ADC1_CH7 · input only",
      "IO32 GPIO32 · ADC1_CH4 · touch 9", "IO33 GPIO33 · ADC1_CH5 · touch 8", "IO25 GPIO25 · ADC2_CH8 · DAC1",
      "IO26 GPIO26 · ADC2_CH9 · DAC2", "IO27 GPIO27 · ADC2_CH7 · touch 7", "IO14 GPIO14 · ADC2_CH6 · touch 6",
      "IO12 GPIO12 · ADC2_CH5 · touch 5", "GND", "IO13 GPIO13 · ADC2_CH4 · touch 4",
      "D2 GPIO9 · reserved for flash", "D3 GPIO10 · reserved for flash", "CMD GPIO11 · reserved for flash", "5V"
    ],
    right: [
      "GND", "IO23 GPIO23", "IO22 GPIO22", "TX GPIO1 · UART0 TX", "RX GPIO3 · UART0 RX", "IO21 GPIO21",
      "GND", "IO19 GPIO19", "IO18 GPIO18", "IO5 GPIO5", "IO17 GPIO17", "IO16 GPIO16",
      "IO4 GPIO4 · ADC2_CH0 · touch 0", "IO0 GPIO0 · ADC2_CH1 · touch 1 · boot",
      "IO2 GPIO2 · ADC2_CH2 · touch 2", "IO15 GPIO15 · ADC2_CH3 · touch 3",
      "D1 GPIO8 · reserved for flash", "D0 GPIO7 · reserved for flash", "CLK GPIO6 · reserved for flash"
    ]
  }
};

const picoSource = "https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html";
boards.pico2 = { ...boards.pico, name: "Raspberry Pi Pico 2 · RP2350", source: picoSource };
boards.picow = {
  ...boards.pico,
  name: "Raspberry Pi Pico W · RP2040",
  source: "https://datasheets.raspberrypi.com/picow/PicoW-A4-Pinout.pdf"
};
boards.pico2w = { ...boards.pico, name: "Raspberry Pi Pico 2 W · RP2350", source: picoSource };

const teensy = {
  orientation: "Top view · USB at the top · outer headers only",
  left: [
    "GND", "0 UART RX1 · CAN RX2 · SPI CS1 · PWM", "1 UART TX1 · CAN TX2 · SPI MISO1 · PWM",
    "2 OUT2 · PWM", "3 LRCLK2 · PWM", "4 BCLK2 · PWM", "5 IN2 · PWM", "6 OUT1D · PWM",
    "7 UART RX2 · OUT1A · PWM", "8 UART TX2 · IN1 · PWM", "9 OUT1C · PWM",
    "10 SPI CS · PWM", "11 SPI MOSI · PWM", "12 SPI MISO · PWM"
  ],
  right: [
    "VIN", "GND", "3V3", "23 A9 · CAN RX1 · MCLK1 · PWM", "22 A8 · CAN TX1 · PWM",
    "21 A7 · UART RX5 · BCLK1", "20 A6 · UART TX5 · LRCLK1", "19 A5 · I2C SCL · PWM",
    "18 A4 · I2C SDA · PWM", "17 A3 · UART TX4 · I2C SDA1", "16 A2 · UART RX4 · I2C SCL1",
    "15 A1 · UART RX3 · PWM", "14 A0 · UART TX3 · PWM", "13 SPI SCK · LED · PWM"
  ]
};
boards.teensy41 = {
  name: "Teensy 4.1",
  source: "https://www.pjrc.com/teensy/card11a_rev4_web.pdf",
  orientation: teensy.orientation,
  left: [
    ...teensy.left, "3V3", "24 A10 · I2C SCL2 · UART TX6 · PWM", "25 A11 · I2C SDA2 · UART RX6 · PWM",
    "26 A12 · SPI MOSI1", "27 A13 · SPI SCK1", "28 UART RX7 · PWM", "29 UART TX7 · PWM",
    "30 CAN RX3", "31 CAN TX3", "32 OUT1B"
  ],
  right: [
    ...teensy.right, "GND", "41 A17", "40 A16", "39 A15 · SPI MISO1", "38 A14 · SPI CS1",
    "37 SPI CS · PWM", "36 SPI CS · PWM", "35 UART TX8", "34 UART RX8", "33 MCLK2 · PWM"
  ]
};
boards.teensy40 = {
  ...teensy,
  name: "Teensy 4.0",
  source: "https://www.pjrc.com/teensy/card10a_rev2_web.pdf"
};

const teensy3 = {
  orientation: teensy.orientation,
  left: [
    "GND", "0 UART RX1", "1 UART TX1", "2", "3 CAN TX · PWM", "4 CAN RX · PWM", "5 PWM", "6 PWM",
    "7 UART RX3 · SPI MOSI", "8 UART TX3 · SPI MISO", "9 UART RX2 · PWM", "10 UART TX2 · SPI CS · PWM",
    "11 SPI MOSI", "12 SPI MISO"
  ],
  right: [
    "VIN", "AGND Analog ground", "3V3", "23 A9 · PWM", "22 A8 · PWM", "21 A7 · PWM",
    "20 A6 · PWM", "19 A5 · I2C SCL0", "18 A4 · I2C SDA0", "17 A3 · I2C SDA0", "16 A2 · I2C SCL0",
    "15 A1", "14 A0 · SPI SCK", "13 SPI SCK · LED"
  ]
};
boards.teensy36 = {
  name: "Teensy 3.6",
  source: "https://www.pjrc.com/teensy/card9a_rev2_web.pdf",
  orientation: teensy.orientation,
  left: [
    ...teensy3.left, "3V3", "24", "25", "26 UART TX1 · I2C SCL2", "27 UART RX1 · SPI SCK0",
    "28 SPI MOSI0", "29 PWM", "30 PWM", "31 A12 · UART RX4 · SPI CS1", "32 A13 · UART TX4 · SPI SCK1"
  ],
  right: [
    ...teensy3.right, "GND", "A22 DAC1", "A21 DAC0", "39 A20 · SPI MISO0", "38 A19 · I2C SDA1 · PWM",
    "37 A18 · I2C SCL1 · PWM", "36 A17 · PWM", "35 A16 · PWM", "34 A15 · UART RX5", "33 A14 · UART TX5"
  ]
};
boards.teensy35 = {
  ...boards.teensy36,
  name: "Teensy 3.5",
  source: "https://www.pjrc.com/teensy/card8a_rev3_web.pdf"
};
boards.teensy32 = {
  ...teensy3,
  name: "Teensy 3.2",
  source: "https://www.pjrc.com/teensy/card7a_rev3_web.pdf"
};
boards.teensy31 = {
  ...teensy3,
  name: "Teensy 3.1",
  source: "https://www.pjrc.com/teensy/card5a_rev7.pdf"
};
boards.teensylc = {
  name: "Teensy LC",
  source: "https://www.pjrc.com/teensy/card6a_rev4_web.pdf",
  orientation: teensy.orientation,
  left: [
    "GND", "0 UART RX1", "1 UART TX1", "2", "3 PWM", "4 PWM", "5", "6 PWM",
    "7 UART RX3", "8 UART TX3", "9 UART RX2 · PWM", "10 UART TX2 · SPI CS0 · PWM",
    "11 SPI MOSI0", "12 SPI MISO0"
  ],
  right: [
    "VIN", "GND", "3V3", "23 A9 · I2C SDA1 · PWM", "22 A8 · I2C SCL1 · PWM", "21 A7",
    "20 A6 · SPI SCK1 · PWM", "19 A5 · I2C SCL0", "18 A4 · I2C SDA0", "17 A3 · I2C SDA0",
    "16 A2 · I2C SCL0", "15 A1", "14 A0 · SPI SCK0", "13 SPI SCK0 · LED"
  ]
};

const unoR4 = {
  orientation: boards.uno.orientation,
  left: [
    null, null, null, null, "BOOT", "IOREF", "RESET", "3V3", "5V", "GND", "GND", "VIN",
    "A0 AN009", "A1 AN000", "A2 AN001", "A3 AN002", "A4 I2C SDA", "A5 I2C SCL"
  ],
  right: [
    "SCL I2C · A5", "SDA I2C · A4", "AREF", "GND", "D13 SPI SCK", "D12 SPI CIPO · MISO",
    "D11 SPI COPI · MOSI · PWM", "D10 SPI SS · PWM", "D9 PWM", "D8", "D7", "D6 PWM", "D5 PWM",
    "D4", "D3 PWM", "D2", "D1 UART TX", "D0 UART RX"
  ]
};
boards.unoR4 = {
  ...unoR4,
  name: "Arduino Uno R4 Minima",
  source: "https://docs.arduino.cc/resources/pinouts/ABX00080-full-pinout.pdf"
};
boards.unoR4wifi = {
  ...unoR4,
  name: "Arduino Uno R4 WiFi",
  source: "https://docs.arduino.cc/resources/pinouts/ABX00087-full-pinout.pdf"
};
boards.nanoesp = {
  name: "Arduino Nano ESP32",
  orientation: "Top view · USB-C at the top · outer headers",
  source: "https://docs.arduino.cc/resources/pinouts/ABX00083-full-pinout.pdf",
  left: [
    "D13 GPIO48 · SPI SCK · LED", "3V3", "B0 GPIO46", "A0 GPIO1 · ADC1_CH0", "A1 GPIO2 · ADC1_CH1",
    "A2 GPIO3 · ADC1_CH2", "A3 GPIO4 · ADC1_CH3", "A4 GPIO11 · ADC2_CH0 · I2C SDA",
    "A5 GPIO12 · ADC2_CH1 · I2C SCL", "A6 GPIO13 · ADC2_CH2", "A7 GPIO14 · ADC2_CH3",
    "VUSB", "B1 GPIO0", "GND", "VIN"
  ],
  right: [
    "D12 GPIO47 · SPI MISO", "D11 GPIO38 · SPI MOSI", "D10 GPIO21", "D9 GPIO18", "D8 GPIO17",
    "D7 GPIO10", "D6 GPIO9", "D5 GPIO8", "D4 GPIO7", "D3 GPIO6", "D2 GPIO5", "GND", "RESET",
    "D0 GPIO44 · UART RX0", "D1 GPIO43 · UART TX0"
  ]
};
boards.esp32c3 = {
  name: "ESP32-C3-DevKitM-1",
  orientation: "Top view · USB at the bottom · J1 left, J3 right",
  source: "https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32c3/esp32-c3-devkitm-1/user_guide.html#header-block",
  left: [
    "GND", "3V3", "3V3", "IO2 GPIO2 · ADC1_CH2 · strapping", "IO3 GPIO3 · ADC1_CH3", "GND",
    "RST CHIP_PU", "GND", "IO0 GPIO0 · ADC1_CH0", "IO1 GPIO1 · ADC1_CH1", "IO10 GPIO10 · FSPICS0",
    "GND", "5V", "5V", "GND"
  ],
  right: [
    "GND", "TX GPIO21 · UART0 TX", "RX GPIO20 · UART0 RX", "GND", "IO9 GPIO9 · strapping",
    "IO8 GPIO8 · RGB LED · strapping", "GND", "IO7 GPIO7 · FSPID", "IO6 GPIO6 · FSPICLK",
    "IO5 GPIO5 · ADC2_CH0", "IO4 GPIO4 · ADC1_CH4", "GND", "IO18 GPIO18 · USB D-", "IO19 GPIO19 · USB D+", "GND"
  ]
};
