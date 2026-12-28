/* =========================================================
   js/modules/pinout.js - STM32F103C8T6 Blue Pill 40-Pin Interactive Pinout
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

  const PinoutLab = (() => {
    const FILTER_TAGS = ['ALL', 'TIM', 'USART', 'I2C', 'SPI', 'ADC', 'FT', 'SWD'];

    // Left 20 pins (top to bottom)
    const LEFT_PINS = [
      {
        id: 'VBAT', name: 'VBAT', side: 'left', row: 0, kind: 'power',
        defaultFn: 'RTC 与后备寄存器供电',
        altFn: '无',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '可接 1.8V~3.6V 纽扣电池，用于在主电源掉电时维持 RTC 计时与后备寄存器数据。'
      },
      {
        id: 'PC13', name: 'PC13', side: 'left', row: 1, kind: 'gpio',
        defaultFn: 'GPIO / 板载用户 LED (低电平点亮)',
        altFn: 'TAMPER-RTC',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '仅支持低电流输出 (最大吸收 3mA，不建议直接驱动大负载或作高频 PWM)。Blue Pill 板载 LED 接在此脚，低电平亮。'
      },
      {
        id: 'PC14', name: 'PC14', side: 'left', row: 2, kind: 'gpio',
        defaultFn: 'OSC32_IN (32.768 kHz 晶振输入)',
        altFn: 'GPIO',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '连接板载 32.768kHz 低速外部晶振 (LSE)。作为普通 IO 时驱动能力极弱 (最大 3mA)。'
      },
      {
        id: 'PC15', name: 'PC15', side: 'left', row: 3, kind: 'gpio',
        defaultFn: 'OSC32_OUT (32.768 kHz 晶振输出)',
        altFn: 'GPIO',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '连接板载 32.768kHz 低速外部晶振 (LSE)。不耐 5V，作普通 IO 时注意负载能力。'
      },
      {
        id: 'PA0', name: 'PA0', side: 'left', row: 4, kind: 'gpio',
        defaultFn: 'GPIO / WKUP (唤醒)',
        altFn: 'USART2_CTS',
        tim: 'TIM2_CH1_ETR',
        adc: 'ADC12_IN0',
        ft: false,
        tags: ['ADC', 'TIM', 'USART'],
        note: '支持待机模式 WKUP 上升沿唤醒，也可作为 12 位 ADC 通道 0 或 TIM2_CH1/ETR。输入耐压仅 3.3V。'
      },
      {
        id: 'PA1', name: 'PA1', side: 'left', row: 5, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'USART2_RTS',
        tim: 'TIM2_CH2',
        adc: 'ADC12_IN1',
        ft: false,
        tags: ['ADC', 'TIM', 'USART'],
        note: '常用作 ADC 采样或 TIM2 通道 2 PWM 输出。输入耐压仅 3.3V。'
      },
      {
        id: 'PA2', name: 'PA2', side: 'left', row: 6, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'USART2_TX',
        tim: 'TIM2_CH3',
        adc: 'ADC12_IN2',
        ft: false,
        tags: ['ADC', 'TIM', 'USART'],
        note: 'USART2 默认发送引脚，同时支持 TIM2_CH3 和 ADC 通道 2。'
      },
      {
        id: 'PA3', name: 'PA3', side: 'left', row: 7, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'USART2_RX',
        tim: 'TIM2_CH4',
        adc: 'ADC12_IN3',
        ft: false,
        tags: ['ADC', 'TIM', 'USART'],
        note: 'USART2 默认接收引脚，同时支持 TIM2_CH4 和 ADC 通道 3。'
      },
      {
        id: 'PA4', name: 'PA4', side: 'left', row: 8, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'SPI1_NSS / USART2_CK',
        tim: '无',
        adc: 'ADC12_IN4',
        ft: false,
        tags: ['ADC', 'SPI', 'USART'],
        note: 'SPI1 默认硬件片选脚 (NSS)，也可作为 ADC 通道 4。'
      },
      {
        id: 'PA5', name: 'PA5', side: 'left', row: 9, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'SPI1_SCK',
        tim: '无',
        adc: 'ADC12_IN5',
        ft: false,
        tags: ['ADC', 'SPI'],
        note: 'SPI1 默认时钟引脚 (SCK)，常用于驱动 OLED/TFT 屏幕或外部 Flash。'
      },
      {
        id: 'PA6', name: 'PA6', side: 'left', row: 10, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'SPI1_MISO',
        tim: 'TIM3_CH1 / TIM1_BKIN (部分重映射)',
        adc: 'ADC12_IN6',
        ft: false,
        tags: ['ADC', 'SPI', 'TIM'],
        note: 'SPI1 默认主入从出引脚 (MISO)，同时支持 TIM3 通道 1。'
      },
      {
        id: 'PA7', name: 'PA7', side: 'left', row: 11, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'SPI1_MOSI',
        tim: 'TIM3_CH2 / TIM1_CH1N (部分重映射)',
        adc: 'ADC12_IN7',
        ft: false,
        tags: ['ADC', 'SPI', 'TIM'],
        note: 'SPI1 默认主出从入引脚 (MOSI)，同时支持 TIM3 通道 2。'
      },
      {
        id: 'PB0', name: 'PB0', side: 'left', row: 12, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: '无',
        tim: 'TIM3_CH3 / TIM1_CH2N (部分重映射)',
        adc: 'ADC12_IN8',
        ft: false,
        tags: ['ADC', 'TIM'],
        note: '支持 ADC 通道 8 与 TIM3 通道 3 PWM，注意输入耐压仅 3.3V。'
      },
      {
        id: 'PB1', name: 'PB1', side: 'left', row: 13, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: '无',
        tim: 'TIM3_CH4 / TIM1_CH3N (部分重映射)',
        adc: 'ADC12_IN9',
        ft: false,
        tags: ['ADC', 'TIM'],
        note: 'STM32F103C8T6 最后一个外部 ADC 通道 (IN9)，支持 TIM3 通道 4。'
      },
      {
        id: 'PB10', name: 'PB10', side: 'left', row: 14, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'I2C2_SCL / USART3_TX',
        tim: 'TIM2_CH3 (重映射)',
        adc: '无',
        ft: true,
        tags: ['I2C', 'USART', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。常用作 I2C2 时钟或 USART3 发送。使用 I2C 时需接上拉电阻 (如 4.7kΩ)。'
      },
      {
        id: 'PB11', name: 'PB11', side: 'left', row: 15, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'I2C2_SDA / USART3_RX',
        tim: 'TIM2_CH4 (重映射)',
        adc: '无',
        ft: true,
        tags: ['I2C', 'USART', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。常用作 I2C2 数据或 USART3 接收。'
      },
      {
        id: 'NRST', name: 'NRST', side: 'left', row: 16, kind: 'reset',
        defaultFn: '外部复位输入/输出 (低电平有效)',
        altFn: '无',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '芯片内部已弱上拉，连接到板载 Reset 按键。拉低超过约 20μs 可复位 MCU。'
      },
      {
        id: '3V3_L', name: '3V3', side: 'left', row: 17, kind: 'power',
        defaultFn: '3.3V 稳压电源输出/输入',
        altFn: '无',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '由板载 LDO (如 RT9193/AMS1117) 从 5V 降压获得，对外供电余量有限 (一般建议不超过 150~300mA)。'
      },
      {
        id: 'GND_L1', name: 'GND', side: 'left', row: 18, kind: 'gnd',
        defaultFn: '参考地 (0V)',
        altFn: '无',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '系统公共参考地，与其他外设/串口模块通信时必须共地。'
      },
      {
        id: 'GND_L2', name: 'GND', side: 'left', row: 19, kind: 'gnd',
        defaultFn: '参考地 (0V)',
        altFn: '无',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '系统公共参考地，与排针另一侧的 GND 内部相连。'
      }
    ];

    // Right 20 pins (top to bottom)
    const RIGHT_PINS = [
      {
        id: 'PB12', name: 'PB12', side: 'right', row: 0, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'SPI2_NSS / I2C2_SMBA / USART3_CK',
        tim: 'TIM1_BKIN',
        adc: '无',
        ft: true,
        tags: ['SPI', 'I2C', 'USART', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。SPI2 默认硬件片选脚。'
      },
      {
        id: 'PB13', name: 'PB13', side: 'right', row: 1, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'SPI2_SCK / USART3_CTS',
        tim: 'TIM1_CH1N',
        adc: '无',
        ft: true,
        tags: ['SPI', 'USART', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。SPI2 默认时钟脚，支持高级定时器 TIM1 互补输出 CH1N。'
      },
      {
        id: 'PB14', name: 'PB14', side: 'right', row: 2, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'SPI2_MISO / USART3_RTS',
        tim: 'TIM1_CH2N',
        adc: '无',
        ft: true,
        tags: ['SPI', 'USART', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。SPI2 默认 MISO 脚，支持 TIM1 互补输出 CH2N。'
      },
      {
        id: 'PB15', name: 'PB15', side: 'right', row: 3, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'SPI2_MOSI',
        tim: 'TIM1_CH3N',
        adc: '无',
        ft: true,
        tags: ['SPI', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。SPI2 默认 MOSI 脚，支持 TIM1 互补输出 CH3N。'
      },
      {
        id: 'PA8', name: 'PA8', side: 'right', row: 4, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'USART1_CK / MCO (时钟输出)',
        tim: 'TIM1_CH1',
        adc: '无',
        ft: true,
        tags: ['USART', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。支持高级定时器 TIM1_CH1 与 MCO 主时钟输出调试。'
      },
      {
        id: 'PA9', name: 'PA9', side: 'right', row: 5, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'USART1_TX',
        tim: 'TIM1_CH2',
        adc: '无',
        ft: true,
        tags: ['USART', 'TIM', 'FT'],
        note: '最常用的串口1发送引脚 (USART1_TX)，也是 ISP 串口下载的 TX 引脚。5V 容忍 (FT)。'
      },
      {
        id: 'PA10', name: 'PA10', side: 'right', row: 6, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'USART1_RX',
        tim: 'TIM1_CH3',
        adc: '无',
        ft: true,
        tags: ['USART', 'TIM', 'FT'],
        note: '最常用的串口1接收引脚 (USART1_RX)，也是 ISP 串口下载的 RX 引脚。5V 容忍 (FT)。'
      },
      {
        id: 'PA11', name: 'PA11', side: 'right', row: 7, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'USB_DM (D-) / CAN_RX / USART1_CTS',
        tim: 'TIM1_CH4',
        adc: '无',
        ft: true,
        tags: ['USART', 'TIM', 'FT'],
        note: '连接板载 Micro-USB D- 数据线。与 CAN_RX 共享引脚，USB 与 CAN 不能同时使用。5V 容忍 (FT)。'
      },
      {
        id: 'PA12', name: 'PA12', side: 'right', row: 8, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'USB_DP (D+) / CAN_TX / USART1_RTS',
        tim: 'TIM1_ETR',
        adc: '无',
        ft: true,
        tags: ['USART', 'TIM', 'FT'],
        note: '连接板载 Micro-USB D+ 数据线 (通常带 1.5kΩ 上拉电阻，部分板子焊为 4.7kΩ/10kΩ)。5V 容忍 (FT)。'
      },
      {
        id: 'PA15', name: 'PA15', side: 'right', row: 9, kind: 'gpio',
        defaultFn: 'JTDI (上电默认为 JTAG 引脚)',
        altFn: 'SPI1_NSS (重映射)',
        tim: 'TIM2_CH1_ETR (重映射)',
        adc: '无',
        ft: true,
        tags: ['SPI', 'TIM', 'FT'],
        note: '上电默认为 JTAG 的 JTDI。作普通 IO 或重映射外设前，需在 AFIO 中关闭 JTAG (保留 SWD)。5V 容忍 (FT)。'
      },
      {
        id: 'PB3', name: 'PB3', side: 'right', row: 10, kind: 'gpio',
        defaultFn: 'JTDO (上电默认为 JTAG 引脚)',
        altFn: 'SPI1_SCK (重映射)',
        tim: 'TIM2_CH2 (重映射)',
        adc: '无',
        ft: true,
        tags: ['SPI', 'TIM', 'FT'],
        note: '上电默认为 JTAG 的 JTDO。必须配置 AFIO_MAPR 禁用 JTAG 后才能作为普通 GPIO 使用。5V 容忍 (FT)。'
      },
      {
        id: 'PB4', name: 'PB4', side: 'right', row: 11, kind: 'gpio',
        defaultFn: 'JNTRST (上电默认为 JTAG 引脚)',
        altFn: 'SPI1_MISO (重映射)',
        tim: 'TIM3_CH1 (重映射)',
        adc: '无',
        ft: true,
        tags: ['SPI', 'TIM', 'FT'],
        note: '上电默认为 JTAG 的 JNTRST。需禁用 JTAG 仅保留 SWD 方可释放为普通 GPIO。5V 容忍 (FT)。'
      },
      {
        id: 'PB5', name: 'PB5', side: 'right', row: 12, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'I2C1_SMBA / SPI1_MOSI (重映射)',
        tim: 'TIM3_CH2 (重映射)',
        adc: '无',
        ft: false,
        tags: ['I2C', 'SPI', 'TIM'],
        note: '注意: PB5 不是 5V 容忍引脚 (与 PB3/PB4/PB6 不同)，仅支持 3.3V 逻辑电平。'
      },
      {
        id: 'PB6', name: 'PB6', side: 'right', row: 13, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'I2C1_SCL / USART1_TX (重映射)',
        tim: 'TIM4_CH1',
        adc: '无',
        ft: true,
        tags: ['I2C', 'USART', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。最常用的 I2C1 时钟引脚 (SCL)，也可输出 TIM4_CH1 PWM。'
      },
      {
        id: 'PB7', name: 'PB7', side: 'right', row: 14, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'I2C1_SDA / USART1_RX (重映射)',
        tim: 'TIM4_CH2',
        adc: '无',
        ft: true,
        tags: ['I2C', 'USART', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。最常用的 I2C1 数据引脚 (SDA)，也可输出 TIM4_CH2 PWM。'
      },
      {
        id: 'PB8', name: 'PB8', side: 'right', row: 15, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'I2C1_SCL (重映射) / CAN_RX (重映射)',
        tim: 'TIM4_CH3',
        adc: '无',
        ft: true,
        tags: ['I2C', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。可重映射为 I2C1_SCL 或 CAN_RX，常在 USB 与 CAN 共存时使用。'
      },
      {
        id: 'PB9', name: 'PB9', side: 'right', row: 16, kind: 'gpio',
        defaultFn: 'GPIO',
        altFn: 'I2C1_SDA (重映射) / CAN_TX (重映射)',
        tim: 'TIM4_CH4',
        adc: '无',
        ft: true,
        tags: ['I2C', 'TIM', 'FT'],
        note: '5V 容忍 (FT) 引脚。可重映射为 I2C1_SDA 或 CAN_TX。'
      },
      {
        id: '5V', name: '5V', side: 'right', row: 17, kind: 'power5v',
        defaultFn: '5V 电源输入/输出 (与 USB VBUS 相连)',
        altFn: '无',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '直接来自 Micro-USB 供电 (经二极管或直通)，也可由外部 5V 稳压源向开发板供电。'
      },
      {
        id: 'GND_R', name: 'GND', side: 'right', row: 18, kind: 'gnd',
        defaultFn: '参考地 (0V)',
        altFn: '无',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '系统公共参考地，与左侧排针 GND 内部相连。'
      },
      {
        id: '3V3_R', name: '3V3', side: 'right', row: 19, kind: 'power',
        defaultFn: '3.3V 稳压电源输出/输入',
        altFn: '无',
        tim: '无',
        adc: '无',
        ft: false,
        tags: [],
        note: '3.3V 电源轨，切勿与 5V 短接。'
      }
    ];

    // Bottom 4-pin SWD header
    const SWD_PINS = [
      {
        id: 'SWD_3V3', name: '3V3', side: 'swd', col: 0, kind: 'power',
        defaultFn: 'SWD 调试供电 / 参考电平',
        altFn: '无',
        tim: '无',
        adc: '无',
        ft: false,
        tags: ['SWD'],
        note: '给 ST-Link / J-Link 提供目标板电压参考，或由调试器给板子 3.3V 供电。'
      },
      {
        id: 'PA13', name: 'PA13', shortLabel: 'SWDIO', side: 'swd', col: 1, kind: 'swd',
        defaultFn: 'SWDIO (SWD 数据) / JTMS',
        altFn: 'GPIO (不建议占用)',
        tim: '无',
        adc: '无',
        ft: true,
        tags: ['SWD', 'FT'],
        note: '核心调试引脚 SWDIO。一旦在程序中被重配为普通 GPIO 将导致无法通过 SWD 下载，需按住复位或 BOOT0=1 恢复。5V 容忍 (FT)。'
      },
      {
        id: 'PA14', name: 'PA14', shortLabel: 'SWCLK', side: 'swd', col: 2, kind: 'swd',
        defaultFn: 'SWCLK (SWD 时钟) / JTCK',
        altFn: 'GPIO (不建议占用)',
        tim: '无',
        adc: '无',
        ft: true,
        tags: ['SWD', 'FT'],
        note: '核心调试引脚 SWCLK。切勿随意复用为普通 IO，否则在线仿真与烧录会断开。5V 容忍 (FT)。'
      },
      {
        id: 'SWD_GND', name: 'GND', side: 'swd', col: 3, kind: 'gnd',
        defaultFn: 'SWD 参考地 (0V)',
        altFn: '无',
        tim: '无',
        adc: '无',
        ft: false,
        tags: ['SWD'],
        note: '连接调试器 GND 引脚，保证 SWD 信号参考地一致。'
      }
    ];

    const ALL_PINS = [...LEFT_PINS, ...RIGHT_PINS, ...SWD_PINS];

    const TAG_COLORS = {
      TIM:   { bg: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30', fill: '#0ea5e9' },
      USART: { bg: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30', fill: '#8b5cf6' },
      I2C:   { bg: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30', fill: '#f59e0b' },
      SPI:   { bg: 'bg-pink-500/15 text-pink-600 dark:text-pink-300 border-pink-500/30', fill: '#ec4899' },
      ADC:   { bg: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30', fill: '#10b981' },
      FT:    { bg: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30', fill: '#14b8a6' },
      SWD:   { bg: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30', fill: '#f43f5e' }
    };

    let activeFilter = 'ALL';
    let selectedPinId = 'PA9';
    let svgContainer = null;

    function findPin(pinNameOrId) {
      return ALL_PINS.find(p => p.id === pinNameOrId) || ALL_PINS.find(p => p.name === pinNameOrId) || null;
    }

    function matchesFilter(pin, tag) {
      if (tag === 'ALL') return true;
      return pin.tags.includes(tag);
    }

    function getPinAccent(pin, filterTag) {
      if (filterTag !== 'ALL' && pin.tags.includes(filterTag)) {
        return TAG_COLORS[filterTag].fill;
      }
      if (pin.kind === 'power') return '#f59e0b';
      if (pin.kind === 'power5v') return '#ef4444';
      if (pin.kind === 'gnd') return '#64748b';
      if (pin.kind === 'reset') return '#fb7185';
      if (pin.kind === 'swd') return '#f43f5e';
      if (pin.ft) return '#14b8a6';
      return '#38bdf8';
    }

    function getPinBrief(pin) {
      if (pin.id === 'VBAT') return 'VBAT';
      if (pin.id === 'NRST') return 'RESET';
      if (pin.kind === 'power') return '3.3V';
      if (pin.kind === 'power5v') return '5V';
      if (pin.kind === 'gnd') return 'GND';
      if (pin.id === 'PC13') return 'LED';
      if (pin.id === 'PA13') return 'SWDIO';
      if (pin.id === 'PA14') return 'SWCLK';
      if (pin.id === 'PA9') return 'TX1';
      if (pin.id === 'PA10') return 'RX1';
      if (pin.id === 'PA11') return 'USB-';
      if (pin.id === 'PA12') return 'USB+';
      if (pin.id === 'PB6') return 'SCL1';
      if (pin.id === 'PB7') return 'SDA1';
      if (pin.id === 'PB10') return 'SCL2';
      if (pin.id === 'PB11') return 'SDA2';
      if (pin.tags.includes('ADC')) return pin.adc.replace('ADC12_', 'A');
      if (pin.ft) return '5V FT';
      return '';
    }

    function renderSvg() {
      if (!svgContainer) return;

      const W = 540;
      const H = 640;
      const boardX = 148;
      const boardY = 34;
      const boardW = 244;
      const boardH = 548;
      const pinStartY = 66;
      const pinStep = 25;

      const parts = [];
      parts.push(`<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto max-w-[560px] mx-auto select-none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="STM32F103C8T6 Blue Pill 40-Pin 交互式引脚图">`);

      parts.push(`<defs>
        <linearGradient id="bp-pcb-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#17468a"/>
          <stop offset="55%" stop-color="#0f3266"/>
          <stop offset="100%" stop-color="#0b244a"/>
        </linearGradient>
        <linearGradient id="bp-mcu-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="100%" stop-color="#0f172a"/>
        </linearGradient>
        <linearGradient id="bp-usb-grad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#cbd5e1"/>
          <stop offset="100%" stop-color="#64748b"/>
        </linearGradient>
        <filter id="bp-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.5" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>`);

      // PCB Shadow & body
      parts.push(`<rect x="${boardX + 4}" y="${boardY + 6}" width="${boardW}" height="${boardH}" rx="12" fill="rgba(2,6,23,0.38)"/>`);
      parts.push(`<rect x="${boardX}" y="${boardY}" width="${boardW}" height="${boardH}" rx="12" fill="url(#bp-pcb-grad)" stroke="#3b82f6" stroke-opacity="0.45" stroke-width="1.5"/>`);

      // Inner silkscreen border
      parts.push(`<rect x="${boardX + 8}" y="${boardY + 8}" width="${boardW - 16}" height="${boardH - 16}" rx="8" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>`);

      // Micro-USB silhouette at top
      parts.push(`<rect x="${boardX + boardW / 2 - 34}" y="${boardY - 12}" width="68" height="32" rx="4" fill="url(#bp-usb-grad)" stroke="#334155" stroke-width="1.2"/>`);
      parts.push(`<rect x="${boardX + boardW / 2 - 24}" y="${boardY - 6}" width="48" height="10" rx="2" fill="#334155"/>`);
      parts.push(`<text x="${boardX + boardW / 2}" y="${boardY + 34}" text-anchor="middle" fill="rgba(226,232,240,0.8)" font-family="JetBrains Mono, monospace" font-size="9" font-weight="700">MICRO-USB</text>`);

      // Board title & LEDs
      parts.push(`<text x="${boardX + boardW / 2}" y="${boardY + 64}" text-anchor="middle" fill="#f8fafc" font-family="JetBrains Mono, monospace" font-size="11" font-weight="800" letter-spacing="0.8">STM32F103C8T6</text>`);
      parts.push(`<text x="${boardX + boardW / 2}" y="${boardY + 78}" text-anchor="middle" fill="rgba(186,230,253,0.85)" font-family="JetBrains Mono, monospace" font-size="9" font-weight="600">BLUE PILL · 72MHz</text>`);

      // Small PWR / PC13 LEDs
      parts.push(`<circle cx="${boardX + 88}" cy="${boardY + 106}" r="4" fill="#ef4444" stroke="#7f1d1d" stroke-width="1"/>`);
      parts.push(`<text x="${boardX + 88}" y="${boardY + 120}" text-anchor="middle" fill="rgba(255,255,255,0.65)" font-family="JetBrains Mono, monospace" font-size="8">PWR</text>`);
      parts.push(`<circle cx="${boardX + 156}" cy="${boardY + 106}" r="4" fill="#22c55e" stroke="#14532d" stroke-width="1"/>`);
      parts.push(`<text x="${boardX + 156}" y="${boardY + 120}" text-anchor="middle" fill="rgba(255,255,255,0.65)" font-family="JetBrains Mono, monospace" font-size="8">PC13</text>`);

      // Rotated 45-deg LQFP48 MCU Chip in center
      const mcx = boardX + boardW / 2;
      const mcy = boardY + 286;
      parts.push(`<g transform="translate(${mcx}, ${mcy}) rotate(45)">`);
      // Metal pins around chip
      for (let i = -5; i <= 5; i++) {
        const off = i * 7.2;
        parts.push(`<rect x="${off - 1.5}" y="-53" width="3" height="8" fill="#cbd5e1"/>`);
        parts.push(`<rect x="${off - 1.5}" y="45" width="3" height="8" fill="#cbd5e1"/>`);
        parts.push(`<rect x="-53" y="${off - 1.5}" width="8" height="3" fill="#cbd5e1"/>`);
        parts.push(`<rect x="45" y="${off - 1.5}" width="8" height="3" fill="#cbd5e1"/>`);
      }
      parts.push(`<rect x="-46" y="-46" width="92" height="92" rx="5" fill="url(#bp-mcu-grad)" stroke="#475569" stroke-width="1.5"/>`);
      parts.push(`<circle cx="-34" cy="-34" r="3" fill="#94a3b8"/>`);
      parts.push(`</g>`);
      parts.push(`<text x="${mcx}" y="${mcy - 6}" text-anchor="middle" fill="#e2e8f0" font-family="JetBrains Mono, monospace" font-size="10" font-weight="800">STM32</text>`);
      parts.push(`<text x="${mcx}" y="${mcy + 8}" text-anchor="middle" fill="#94a3b8" font-family="JetBrains Mono, monospace" font-size="8.5" font-weight="600">F103C8T6</text>`);
      parts.push(`<text x="${mcx}" y="${mcy + 20}" text-anchor="middle" fill="#64748b" font-family="JetBrains Mono, monospace" font-size="7.5">ARM Cortex-M3</text>`);

      // Reset Button silhouette
      parts.push(`<rect x="${mcx - 16}" y="${boardY + 412}" width="32" height="22" rx="4" fill="#cbd5e1" stroke="#475569" stroke-width="1"/>`);
      parts.push(`<circle cx="${mcx}" cy="${boardY + 423}" r="6" fill="#f8fafc" stroke="#64748b" stroke-width="1"/>`);
      parts.push(`<text x="${mcx}" y="${boardY + 448}" text-anchor="middle" fill="rgba(255,255,255,0.65)" font-family="JetBrains Mono, monospace" font-size="8">RESET</text>`);

      // Crystal hint
      parts.push(`<rect x="${mcx - 28}" y="${boardY + 150}" width="56" height="16" rx="8" fill="#94a3b8" stroke="#475569" stroke-width="1"/>`);
      parts.push(`<text x="${mcx}" y="${boardY + 161}" text-anchor="middle" fill="#0f172a" font-family="JetBrains Mono, monospace" font-size="7.5" font-weight="700">8 MHz</text>`);

      // Bottom SWD silkscreen label
      parts.push(`<text x="${mcx}" y="${boardY + boardH - 42}" text-anchor="middle" fill="rgba(226,232,240,0.75)" font-family="JetBrains Mono, monospace" font-size="8.5" font-weight="700">SWD DEBUG</text>`);

      // Draw Left Header Pins
      LEFT_PINS.forEach(pin => {
        const y = pinStartY + pin.row * pinStep;
        const padX = boardX + 16;
        const matched = matchesFilter(pin, activeFilter);
        const selected = pin.id === selectedPinId;
        const accent = getPinAccent(pin, activeFilter);
        const op = matched ? 1 : 0.22;
        const brief = getPinBrief(pin);

        parts.push(`<g class="bp-pin-node" data-pin-id="${pin.id}" style="cursor:pointer; opacity:${op}; transition: opacity 180ms ease;">`);

        // Connecting lead
        parts.push(`<line x1="126" y1="${y}" x2="${padX}" y2="${y}" stroke="${selected ? '#facc15' : accent}" stroke-opacity="${selected ? 1 : 0.6}" stroke-width="${selected ? 2.2 : 1.3}"/>`);

        // Gold PCB pad
        if (selected) {
          parts.push(`<circle cx="${padX}" cy="${y}" r="9.5" fill="none" stroke="#facc15" stroke-width="2.2" filter="url(#bp-glow)"/>`);
        }
        parts.push(`<circle cx="${padX}" cy="${y}" r="6.2" fill="#eab308" stroke="${selected ? '#ffffff' : '#713f12'}" stroke-width="1.3"/>`);
        parts.push(`<circle cx="${padX}" cy="${y}" r="2.6" fill="#0b244a"/>`);

        // Pin pill
        const pillFill = selected ? '#facc15' : (activeFilter !== 'ALL' && matched ? accent : '#0f172a');
        const pillText = selected ? '#0f172a' : '#f8fafc';
        parts.push(`<rect x="70" y="${y - 9.5}" width="56" height="19" rx="5" fill="${pillFill}" stroke="${selected ? '#ffffff' : accent}" stroke-width="${selected ? 1.8 : 1.2}"/>`);
        parts.push(`<text x="98" y="${y + 3.5}" text-anchor="middle" fill="${pillText}" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="700">${pin.name}</text>`);

        // Outer brief badge
        if (brief) {
          parts.push(`<text x="64" y="${y + 3.5}" text-anchor="end" fill="${matched ? accent : '#64748b'}" font-family="JetBrains Mono, monospace" font-size="9.2" font-weight="600">${brief}</text>`);
        }

        // Invisible larger hit target
        parts.push(`<rect x="8" y="${y - 12}" width="168" height="24" fill="transparent"/>`);
        parts.push(`</g>`);
      });

      // Draw Right Header Pins
      RIGHT_PINS.forEach(pin => {
        const y = pinStartY + pin.row * pinStep;
        const padX = boardX + boardW - 16;
        const matched = matchesFilter(pin, activeFilter);
        const selected = pin.id === selectedPinId;
        const accent = getPinAccent(pin, activeFilter);
        const op = matched ? 1 : 0.22;
        const brief = getPinBrief(pin);

        parts.push(`<g class="bp-pin-node" data-pin-id="${pin.id}" style="cursor:pointer; opacity:${op}; transition: opacity 180ms ease;">`);

        // Connecting lead
        parts.push(`<line x1="${padX}" y1="${y}" x2="414" y2="${y}" stroke="${selected ? '#facc15' : accent}" stroke-opacity="${selected ? 1 : 0.6}" stroke-width="${selected ? 2.2 : 1.3}"/>`);

        // Gold PCB pad
        if (selected) {
          parts.push(`<circle cx="${padX}" cy="${y}" r="9.5" fill="none" stroke="#facc15" stroke-width="2.2" filter="url(#bp-glow)"/>`);
        }
        parts.push(`<circle cx="${padX}" cy="${y}" r="6.2" fill="#eab308" stroke="${selected ? '#ffffff' : '#713f12'}" stroke-width="1.3"/>`);
        parts.push(`<circle cx="${padX}" cy="${y}" r="2.6" fill="#0b244a"/>`);

        // Pin pill
        const pillFill = selected ? '#facc15' : (activeFilter !== 'ALL' && matched ? accent : '#0f172a');
        const pillText = selected ? '#0f172a' : '#f8fafc';
        parts.push(`<rect x="414" y="${y - 9.5}" width="56" height="19" rx="5" fill="${pillFill}" stroke="${selected ? '#ffffff' : accent}" stroke-width="${selected ? 1.8 : 1.2}"/>`);
        parts.push(`<text x="442" y="${y + 3.5}" text-anchor="middle" fill="${pillText}" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="700">${pin.name}</text>`);

        // Outer brief badge
        if (brief) {
          parts.push(`<text x="476" y="${y + 3.5}" text-anchor="start" fill="${matched ? accent : '#64748b'}" font-family="JetBrains Mono, monospace" font-size="9.2" font-weight="600">${brief}</text>`);
        }

        // Invisible hit target
        parts.push(`<rect x="364" y="${y - 12}" width="168" height="24" fill="transparent"/>`);
        parts.push(`</g>`);
      });

      // Draw Bottom 4-pin SWD Header
      const swdY = boardY + boardH - 20;
      const swdStartX = mcx - 57;
      const swdStep = 38;
      SWD_PINS.forEach(pin => {
        const cx = swdStartX + pin.col * swdStep;
        const matched = matchesFilter(pin, activeFilter);
        const selected = pin.id === selectedPinId;
        const accent = getPinAccent(pin, activeFilter);
        const op = matched ? 1 : 0.22;
        const label = pin.shortLabel || pin.name;

        parts.push(`<g class="bp-pin-node" data-pin-id="${pin.id}" style="cursor:pointer; opacity:${op}; transition: opacity 180ms ease;">`);
        if (selected) {
          parts.push(`<circle cx="${cx}" cy="${swdY}" r="9.5" fill="none" stroke="#facc15" stroke-width="2.2" filter="url(#bp-glow)"/>`);
        }
        parts.push(`<circle cx="${cx}" cy="${swdY}" r="6" fill="#eab308" stroke="${selected ? '#ffffff' : '#713f12'}" stroke-width="1.3"/>`);
        parts.push(`<circle cx="${cx}" cy="${swdY}" r="2.5" fill="#0b244a"/>`);

        parts.push(`<line x1="${cx}" y1="${swdY + 6}" x2="${cx}" y2="${boardY + boardH + 20}" stroke="${selected ? '#facc15' : accent}" stroke-opacity="0.7" stroke-width="1.3"/>`);

        const pillFill = selected ? '#facc15' : (activeFilter !== 'ALL' && matched ? accent : '#0f172a');
        const pillText = selected ? '#0f172a' : '#f8fafc';
        parts.push(`<rect x="${cx - 18}" y="${boardY + boardH + 18}" width="36" height="19" rx="4" fill="${pillFill}" stroke="${selected ? '#ffffff' : accent}" stroke-width="${selected ? 1.6 : 1.1}"/>`);
        parts.push(`<text x="${cx}" y="${boardY + boardH + 31}" text-anchor="middle" fill="${pillText}" font-family="JetBrains Mono, monospace" font-size="8.2" font-weight="700">${label}</text>`);
        if (pin.shortLabel) {
          parts.push(`<text x="${cx}" y="${boardY + boardH + 49}" text-anchor="middle" fill="#94a3b8" font-family="JetBrains Mono, monospace" font-size="8">${pin.name}</text>`);
        }

        // Hit target
        parts.push(`<rect x="${cx - 19}" y="${swdY - 12}" width="38" height="72" fill="transparent"/>`);
        parts.push(`</g>`);
      });

      parts.push(`</svg>`);
      svgContainer.innerHTML = parts.join('');

      svgContainer.querySelectorAll('.bp-pin-node').forEach(node => {
        node.addEventListener('click', () => {
          selectPin(node.dataset.pinId);
        });
      });
    }

    function updateDetail(pin) {
      if (!pin) return;

      const nameEl = document.getElementById('pinout-detail-name');
      const badgesEl = document.getElementById('pinout-detail-badges');
      const defaultEl = document.getElementById('pinout-detail-default');
      const altEl = document.getElementById('pinout-detail-alt');
      const timEl = document.getElementById('pinout-detail-tim');
      const adcEl = document.getElementById('pinout-detail-adc');
      const noteEl = document.getElementById('pinout-detail-note');

      if (nameEl) {
        nameEl.textContent = pin.shortLabel ? `${pin.name} (${pin.shortLabel})` : pin.name;
      }

      if (badgesEl) {
        const badgeList = [];
        if (pin.kind === 'power') {
          badgeList.push('<span class="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30">3.3V 电源</span>');
        } else if (pin.kind === 'power5v') {
          badgeList.push('<span class="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-red-500/15 text-red-600 dark:text-red-300 border-red-500/30">5V 电源</span>');
        } else if (pin.kind === 'gnd') {
          badgeList.push('<span class="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30">GND</span>');
        } else if (pin.kind === 'reset') {
          badgeList.push('<span class="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30">NRST</span>');
        } else {
          if (pin.ft) {
            badgeList.push('<span class="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30">5V 容忍 (FT)</span>');
          } else {
            badgeList.push('<span class="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30">仅 3.3V</span>');
          }
        }
        pin.tags.forEach(t => {
          if (t === 'FT') return;
          const style = TAG_COLORS[t] ? TAG_COLORS[t].bg : 'bg-slate-500/15 text-slate-600 border-slate-500/30';
          badgeList.push(`<span class="px-2 py-0.5 rounded-md text-[11px] font-bold border ${style}">${t}</span>`);
        });
        badgesEl.innerHTML = badgeList.join(' ');
      }

      if (defaultEl) defaultEl.textContent = pin.defaultFn;
      if (altEl) altEl.textContent = pin.altFn;
      if (timEl) timEl.textContent = pin.tim;
      if (adcEl) adcEl.textContent = pin.adc;
      if (noteEl) noteEl.textContent = pin.note;
    }

    function setFilter(tag) {
      const normalized = String(tag || 'ALL').toUpperCase();
      if (!FILTER_TAGS.includes(normalized)) return;
      activeFilter = normalized;

      document.querySelectorAll('.pin-filter-btn').forEach(btn => {
        const isActive = (btn.dataset.pfilter || '').toUpperCase() === activeFilter;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        if (isActive) {
          btn.className = 'pin-filter-btn active px-3 py-1.5 rounded-xl text-xs font-bold transition-all bg-sky-600 text-white shadow-xs';
        } else {
          btn.className = 'pin-filter-btn px-3 py-1.5 rounded-xl text-xs font-semibold transition-all bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700';
        }
      });

      renderSvg();
    }

    function selectPin(pinName) {
      const pin = findPin(pinName);
      if (!pin) return;
      selectedPinId = pin.id;
      updateDetail(pin);
      renderSvg();
    }

    function init() {
      svgContainer = document.getElementById('pinout-svg-container');
      document.querySelectorAll('.pin-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          setFilter(btn.dataset.pfilter);
        });
      });

      setFilter('ALL');
      selectPin('PA9');
    }

    function onShow() {
      if (svgContainer && !svgContainer.innerHTML.trim()) {
        renderSvg();
        updateDetail(findPin(selectedPinId));
      }
    }

    function cleanup() {}

    return { init, onShow, cleanup, setFilter, selectPin };
  })();

  global.PinoutLab = PinoutLab;
  Lab.register('pinout', {
    init: PinoutLab.init,
    mount: PinoutLab.onShow,
    unmount: PinoutLab.cleanup
  });
})(window);
