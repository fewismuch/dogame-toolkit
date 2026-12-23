# DoGame Toolkit 架构与核心算法说明

本文档记录 `DoGame Toolkit` 的低耦合插件化架构与核心图像处理算法，便于后续快速扩展新工具模块。

## 1. 低耦合插件化架构

- **核心契约（`src/core/toolRegistry.ts`）**：定义 `ToolPlugin` 接口（`id`、`name`、`enName`、`category`、`badge`、`summary`、`features`、`icon`、`component: LazyExoticComponent`）。
- **公共基础层（`src/core/imageUtils.ts`、`src/components/`）**：统一承载 RGB/HEX 转换、PNG 导出、文件读取与通用画布组件（`CanvasStage`、`ControlCard`），各工具模块之间**零相互依赖**。
- **单一注册中心（`src/modules/registry.ts`）**：`App.tsx` 与 `HomePage.tsx` 仅面向 `ToolPlugin[]` 编程，不直接导入任何具体工具实现。新增工具的标准流程：
  1. 在 `src/modules/<new-tool>/` 下编写工具组件与 `index.ts`（导出 `ToolPlugin`，使用 `React.lazy` 懒加载）；
  2. 在 `src/modules/registry.ts` 的 `REGISTERED_TOOLS` 数组中追加该插件；
  3. 首页卡片、分类筛选、关键词搜索与 `#/<new-tool>` Hash 路由自动生效。
- **零路径依赖 Worker**：`gif.js` 的编码 Worker 通过 `gif.js/dist/gif.worker.js?raw` 内联打包并在运行时转为 `Blob URL`，避免子路径（`/dogame-toolkit/`）部署时的 404 或跨域问题。

## 2. 核心算法说明

### 2.1 完美像素与 Sobel 网格校正（`src/lib/pixelPerfect.ts`）

迁移自 `godot-scene-weaver/js/image-processing.js`：

1. **边缘泛洪去背景（`removeSolidBackground`）**：从图像四条边界出发执行 BFS 泛洪，仅移除与边界连通且在 RGB 容差内的背景像素，避免误删主体内部同色高光。
2. **自动空白带网格识别（`detectGridBands`）**：沿 X/Y 轴扫描非透明且非背景色的连续像素区间（`inkRuns`），自动反推四周边距与行列平均间隔；识别数与设定不符时以玫红等分线回退预览。
3. **Sobel 边缘投影网格细化（`refinedGrid`）**：每格 4× 上采样后计算 3×3 Sobel 梯度在 X/Y 轴的投影峰值，在预期网格线 ±25% 半径内寻找最强边缘微调边界。
4. **格内采样（`sampleRefinedGrid`）**：支持 `center`（中心取样）、`median`（中位数降噪）、`majority`（2-均值 RGBA 多数色聚类）。

### 2.2 OKLab 感知减色（`src/lib/reduceColors.ts`）

迁移自 `godot-scene-weaver/js/reduce-colors.js`：

- 将唯一不透明颜色转换至 **OKLab** 空间，并对色度通道施加 `1.6×` 权重，保护小面积高饱和点缀色。
- 使用 `sqrt(pixelCount)` 作为聚类权重 + 固定种子 `mulberry32(12345)` 的 k-means++ 初始化，保证确定性输出；完成后执行 8-邻域孤立像素清理。

### 2.3 色键去背与双背景差值抠图（`src/lib/matting.ts`）

- **单图色键 / 泛洪抠图（`chromaKeyMatte`）**：支持边缘泛洪与全局色键、RGB 欧氏距离容差、羽化、主色通道溢色抑制、4-邻域 Alpha 腐蚀与像素风硬边缘 Alpha 二值化。
- **双背景差值 Alpha 抠图（`doubleBackgroundMatte`）**：对纯黑底与纯白底配对图按闭式解反推半透明 Alpha 与前景色：
  $$\alpha = \text{clamp}\left(1 - \frac{\overline{C_w - C_b}}{255}, 0, 1\right), \quad F = \frac{C_b}{\max(\alpha, \epsilon)}$$

### 2.4 统一帧序列与多源导入（`src/lib/spriteFrames.ts`）

- 将精灵表 N×M 切分、GIF 拆帧（`gifuct-js` 完整还原 `disposalType`）、HTML5 视频抽帧与多图导入统一抽象为 `SpriteFrame[]`。
- 切分网格与重排导出列数完全解耦，支持同步导出 JSON Atlas、动态 GIF 与 PNG 序列帧 ZIP。

### 2.5 2D 精灵法线贴图与点光源预览（`src/lib/normalMap.ts`）

- 支持亮度、双趟曼哈顿距离变换 `alpha-bevel` 及混合高度场，经盒式模糊与 3×3 Sobel 求解切线空间法线（默认 OpenGL `+Y`，兼容 Godot `CanvasTexture`）。
- 预览画布实时运行 Lambert + Blinn-Phong 点光源着色，鼠标拖动即可实时验证立体受光效果。
