# DoGame Toolkit

面向 2D 独立游戏与像素美术工作流的**纯浏览器本地工具台**（100% Canvas2D 客户端运行，零后端依赖，资产绝不上传服务器），采用清爽亮色靛蓝工作台风格与低耦合插件化架构，适配 Godot 4 等 2D 引擎管线，支持一键部署至 GitHub Pages。

## 导航与插件化架构

- **首页工具目录（无左侧边栏）**：打开即进入首页工具广场，支持按分类筛选与关键词检索；点击卡片进入全宽工具工作区，顶部面包屑可一键返回首页。
- **Hash 路由**：支持 `#/`（首页）与 `#/<toolId>`（如 `#/pixel`、`#/palette`、`#/spritesheet`、`#/normal`）直达链接与浏览器前进/后退。
- **低耦合插件注册**：每个工具独立封装在 `src/modules/<toolId>/` 并导出标准 `ToolPlugin` 清单，通过 `React.lazy` 按需懒加载；新增工具只需在 `src/modules/registry.ts` 注册一行，无需改动 `App.tsx` 或 `HomePage.tsx`。

## 核心功能模块

| 模块 | 分类 | 核心能力 |
| :--- | :--- | :--- |
| **完美像素** (`#/pixel`) | 像素处理 | 逐格自动/手动网格裁剪与实时 SVG 参考线、边缘对齐重采样、中心/中位数/多数色取样、饱和度/对比度调节、每格减色（128/64/48/32/16 色缓存切换）、导出像素图集 PNG 与分格小图 ZIP |
| **色板与去背** (`#/palette`) | 抠图与色彩 | 单图色键/边缘泛洪去背（吸管取色、容差、羽化、绿/蓝幕溢色抑制、边缘收缩、硬边缘 Alpha 二值化）、双背景差值 Alpha 抠图、调色板量化与孤立像素清理，导出 PNG / `.gpl` / `.json` / PNG 色卡 |
| **精灵表与动画** (`#/spritesheet`) | 动画与图集 | 精灵表 N×M 切分（切块与导出排列解耦）、GIF 动图拆帧、视频纯前端抽帧（区间/FPS/缩放/同步绿幕去背）、多图批量导入；非破坏式帧时间轴、洋葱皮实时播放，一键导出重排精灵表 PNG + Atlas JSON / 动态 GIF / 序列帧 ZIP |
| **法线贴图** (`#/normal`) | 光影与材质 | 基于亮度 / Alpha 倒角 / 混合高度场的 2D 法线贴图生成，支持 OpenGL (`+Y`，Godot 默认) 与 DirectX (`-Y`) 切换；内置鼠标拖动式 2D 点光源实时打光预览 |
| **游戏音效台** (`#/sfx`) | 音效合成 | 内置 1100+ 纯前端合成音效（274 款游戏反馈 SFX + 852 款物理材质 UI 音效），支持 4 变体切换、音高/时长/触发手感微调、实时波形预览以及单条 WAV / 4 变体 WAV ZIP / 收藏批量 WAV ZIP 导出 |

## 技术栈

- **框架与构建**：React 19 + TypeScript + Vite 8 + Tailwind CSS v4（亮色 Slate + Indigo 靛蓝主题）
- **客户端图像处理与编解码**：原生 Canvas2D / `ImageData`、`gifuct-js`（GIF 拆帧）、`gif.js`（内联 Blob Worker GIF 编码）、`jszip`（序列帧与分格小图打包）
- **代码质量**：TypeScript Strict（`noUnusedLocals` / `noUnusedParameters`）+ `oxlint`

## 本地开发与构建

```bash
# 安装依赖（建议 Node >= 22.12）
npm install

# 启动本地开发服务器
npm run dev

# 代码检查
npm run lint

# 类型检查与生产构建（输出至 dist/）
npm run build

# 预览生产构建
npm run preview
```

## 目录结构

```text
dogame-toolkit/
├── .github/workflows/deploy.yml   # GitHub Pages 自动部署
├── docs/ARCHITECTURE.md           # 低耦合插件架构与核心算法说明
├── src/
│   ├── core/
│   │   ├── toolRegistry.ts        # ToolPlugin 插件接口契约
│   │   └── imageUtils.ts          # 跨模块共享的底层图像读写与色彩工具
│   ├── components/
│   │   ├── CanvasStage.tsx        # 统一像素预览画布（缩放/近邻采样/背景切换/拖拽）
│   │   └── ControlCard.tsx        # 可折叠参数控制卡片与表单行组件
│   ├── pages/
│   │   └── HomePage.tsx           # 首页工具列表、分类筛选与关键词检索
│   ├── lib/
│   │   ├── pixelPerfect.ts        # Sobel 网格校正、自动间隔识别与逐格像素化
│   │   ├── reduceColors.ts        # OKLab k-means 减色与 GPL/PNG 色卡生成
│   │   ├── matting.ts             # 色键/泛洪抠图、溢色抑制与双背景差值 Alpha 提取
│   │   ├── spriteFrames.ts        # 精灵表切分/合成、GIF 编解码、视频抽帧与 ZIP 导出
│   │   └── normalMap.ts           # 2D 高度场转法线与实时点光源渲染
│   ├── modules/
│   │   ├── registry.ts            # 唯一工具注册中心
│   │   ├── pixel/                 # index.ts (插件清单) + PixelModule.tsx
│   │   ├── palette/               # index.ts (插件清单) + PaletteMatteModule.tsx
│   │   ├── spritesheet/           # index.ts (插件清单) + SpritesheetModule.tsx
│   │   └── normal/                # index.ts (插件清单) + NormalMapModule.tsx
│   ├── App.tsx                    # 顶部导航与 Hash 动态插件外壳
│   └── index.css                  # 亮色 Indigo 主题变量与基础样式
├── vite.config.ts
└── package.json
```

## 致谢与参考

- [fewismuch/godot-scene-weaver](https://github.com/fewismuch/godot-scene-weaver)：完美像素逐格裁剪、Sobel 边缘校正与 OKLab 减色实现来源
- [theamusing/perfectPixel](https://github.com/theamusing/perfectPixel)：固定网格 Sobel 边缘投影校正算法（MIT）
- [systemchester/FrameRonin](https://github.com/systemchester/FrameRonin)：精灵表切分与导出解耦、GIF 互转、视频抽帧、色键溢色抑制与双背景差值抠图等高价值工作流参考
- [maximilianfeix/plinkfx](https://github.com/maximilianfeix/plinkfx)：274 款 CC0 游戏音效代码配方、Web Audio 合成与 16-bit PCM WAV 编码引擎（MIT / CC0-1.0）
- [uxasim-rgb/sonic](https://github.com/uxasim-rgb/sonic)（`sonic-flow`）：852 款基于物理材质建模的纯 Web Audio UI 交互音效库（MIT）

## License

MIT
