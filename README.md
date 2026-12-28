# 我的个人交互实验室 (Interactive Lab)

一个纯前端、零构建的个人交互式可视化实验室（当前版本 `v2.8`），涵盖数学与算法直觉、创意工具、嵌入式硬件工具箱以及 BYOK 模式的 AI 灵感对话，共 4 大展区、17 个独立交互模块。

快速体验：[https://npurcx13.github.io/interactive-lab/](https://npurcx13.github.io/interactive-lab/)

项目采用常规 `<script defer>` 与全局命名空间 `window.InteractiveLab` 组织代码，不依赖 Node.js、Vite 或 Webpack，既支持本地双击 `index.html` 直接运行，也可直接部署至 GitHub Pages、Cloudflare Pages 或 Netlify 等静态托管平台。

## 功能展区

### 1. 数学与算法直觉区（7 个模块）
- **泰勒展开动态逼近** (`js/modules/taylor.js`)：支持 1–15 阶自动微分（Jet Arithmetic）与任意展开中心 `a ∈ [-2π, 2π]`，画布实时标注展开点并渲染 `(x - a)^n` KaTeX 公式。
- **排序算法可视化** (`js/modules/sort.js`)：内置冒泡、插入、快速、归并、堆排序 5 种算法，附带比较次数、交换/写入次数与耗时看板。
- **傅里叶旋转圆画波** (`js/modules/fourier.js`)：支持方波、锯齿波、三角波预设及「手绘路径转旋转圆」模式（自由绘制封闭曲线后自动执行 DFT 并用旋转本轮复现）。
- **2D 线性变换与矩阵空间** (`js/modules/linear.js`)：支持拖拽基向量 `î` / `ĵ` 或直接修改 2×2 矩阵，提供预设变换、平滑过渡动画、`det(A)` 面积缩放与实特征方向线。
- **迷宫寻路算法沙盒** (`js/modules/pathfinding.js`)：支持绘制障碍、拖动起终点与随机迷宫生成，对比 A*（曼哈顿/欧几里得）、Dijkstra 与 BFS 搜索过程。
- **混沌系统实验室** (`js/modules/chaos.js`)：包含 RK4 积分的双摆蝴蝶效应对比（初始角差 `0.001 rad`）与可交互 3D 洛伦兹吸引子。
- **高尔顿钉板与蒙特卡洛** (`js/modules/probability.js`)：支持高尔顿钉板正态分布逼近与蒙特卡洛估算圆周率 π 及误差曲线。

### 2. 创意与摸鱼角落（2 个模块）
- **全局音乐频谱播放器** (`js/modules/music.js` + `js/core/audio.js`)：基于 Web Audio API 的频谱可视化，支持 IndexedDB 本地歌单持久化、内置环境音合成、侧边栏迷你控制条，以及隔离无回声的实时系统/麦克风音频频谱采集。
- **星尘粒子画板** (`js/modules/particles.js`)：支持拖尾、烟花、引力模式、多种配色主题及全屏展示。

### 3. 电子与硬件工具箱（7 个模块）
- **128×64 OLED 像素画板 & 取模器** (`js/modules/oled.js`)：提供画笔、几何图形、镜像/反色工具，支持本地图片一键转点阵（阈值二值化 / Floyd-Steinberg 抖动）及横向/纵向/SSD1306 页寻址 C 数组导出。
- **PWM 波形 & 定时器模拟器** (`js/modules/pwm.js`)：可视化示波器波形与 LED/SG90 舵机仿真，支持常用主频切换、目标频率反推最优 `PSC/ARR/CCR` 组合，以及 StdPeriph / HAL 库代码生成。
- **电阻色环计算器** (`js/modules/resistor.js`)：集成四环/五环色环计算与反查、SMD 贴片丝印解码（含 EIA-96 查表）、LED 限流电阻（E24 推荐与功耗评估）及分压计算。
- **32 位位运算调试器** (`js/modules/bitwise.js`)：可点击的 32 位寄存器格，同步 HEX / UINT32 / INT32，支持常用位操作与 C 掩码生成。
- **通信协议时序示波器** (`js/modules/protocol.js`)：深色示波器风格绘制 UART、SPI（Mode 0–3 采样/切换沿标注）、I2C（START/地址/ACK/数据/STOP）时序，支持悬停查看位详情与水平缩放。
- **STM32F103C8T6 交互式引脚速查图** (`js/modules/pinout.js`)：40-pin 核心板布局与 SWD 接口图，支持按外设筛选高亮并查看引脚复用、FT 5V 容忍、ADC/TIM 映射与注意事项。
- **RC 滤波器 & 充放电实验室** (`js/modules/rcfilter.js`)：支持一阶低通/高通切换、参数与单位调节，联动展示时域充放电曲线（`1τ/3τ/5τ`）与对数频域波特图（幅频/相频响应）。

### 4. AI 灵感对话（1 个模块）
- **AI 灵感对话（BYOK 纯前端模式）** (`js/modules/aichat.js`)：
  - 支持多 API Key 管理（自定义名称、新增/编辑/删除、掩码显示），兼容 Gemini 原生与 OpenAI 兼容接口。
  - 支持自动拉取可用模型列表及对话内分组切换。
  - 支持 SSE 流式输出、停止生成、Markdown + KaTeX 公式渲染、代码块一键复制。
  - 支持多模态图片上传（自动压缩）、消息编辑重发、重新生成、多会话持久化与 `.md` 导出。

## 目录结构

```text
.
├── index.html              # 精简 HTML 骨架、CDN 依赖与脚本引入
├── css/
│   ├── base.css            # 全局主题变量、侧边栏、响应式与通用样式
│   └── modules.css         # 各交互模块与 AI 对话专属样式
└── js/
    ├── core/
    │   ├── app.js          # 路由切换、模块生命周期、主题与 Ctrl+K 命令面板
    │   └── audio.js        # 全局音频引擎、Web Audio 分析器与 IndexedDB 歌单
    └── modules/            # 17 个独立功能模块
        ├── home.js
        ├── taylor.js
        ├── sort.js
        ├── fourier.js
        ├── linear.js
        ├── pathfinding.js
        ├── chaos.js
        ├── probability.js
        ├── music.js
        ├── particles.js
        ├── oled.js
        ├── pwm.js
        ├── resistor.js
        ├── bitwise.js
        ├── protocol.js
        ├── pinout.js
        ├── rcfilter.js
        └── aichat.js
```

## 本地运行与部署

### 本地打开
- 直接双击 `index.html` 在浏览器中打开即可使用。
- 若需在局域网或手机上访问，也可在项目目录启动任意静态文件服务，例如：
  ```bash
  python -m http.server 8765
  ```
  然后访问 `http://localhost:8765`。

### 部署到 GitHub Pages
1. 将 `index.html`、`css/` 和 `js/` 上传至 GitHub 仓库（保持目录结构不变）。
2. 进入仓库 **Settings → Pages**。
3. 在 **Source** 中选择 `Deploy from a branch`，分支选择 `main`、目录选择 `/ (root)` 并保存。
4. 等待部署完成后，即可通过分配的 `https://<username>.github.io/<repo>/` 地址访问。

## 隐私与数据存储

- 仓库代码中不包含任何硬编码 API Key。
- 所有用户配置与数据均仅保存在当前浏览器的本地存储中：
  - `localStorage`：`interactive-lab-theme`、`interactive-lab-ai-keys`、`interactive-lab-ai-settings`、`interactive-lab-ai-sessions`、`interactive-lab-last-track`
  - `IndexedDB`：`InteractiveLabMusicDB`（本地歌单缓存）

## 快捷键

- `Ctrl + K`：打开全局快速跳转命令面板
- 深浅色主题切换按钮位于左侧边栏底部，移动端可折叠/展开导航栏

## 外部依赖（CDN）

- Google Fonts (`Inter` / `JetBrains Mono` / `Noto Sans SC`)
- [Tailwind CSS CDN](https://tailwindcss.com/)
- [KaTeX 0.16.11](https://katex.org/)（离线时自动回退至基础 HTML/CSS 排版）
