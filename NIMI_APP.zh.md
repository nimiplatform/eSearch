# eSearch · 识屏搜索

eSearch 是一款本地优先的截图捕获、画布标注、OCR 识字与 AI 翻译解释工作台，基于开源项目 [xushengfeng/eSearch](https://github.com/xushengfeng/eSearch) 适配。

## 现在可以做什么

1. **获取图片** — 使用屏幕捕获、剪贴板粘贴（`Ctrl+V`）、上传/拖放图片，或一键加载内置示例截图。
2. **本地标注与导出** — 直接在画布上使用画笔、箭头、矩形、椭圆、文字、步骤编号与马赛克打码工具，支持旋转翻转和留白圆角相框，并导出为 PNG、JPEG、WebP 或 BMP，无需登录。
3. **本地文本编辑与剪藏** — 在编辑器中整理文本、正则查找替换、撤销/重做，并将常用片段保存在本地剪藏记录中。
4. **Nimi 文档 OCR 识字** — 使用可选的 `ocr`（`document.ocr`）模型槽位高精度提取图片文字，并在画布上叠加识别框高亮。
5. **Nimi AI 翻译、校对与解释** — 通过已配置的 `translator` 文本模型流式翻译（支持回译校验）、清理 OCR 断行、解释代码或界面截图、提炼摘要或自由提问，支持随时中断。

## 配置与登录

- **打开即用，无需登录墙。** 截图导入、标注、编辑、查找替换与图片导出均可离线直接使用。
- **按需连接 Nimi Runtime。** 仅在点击 **OCR 识字** 或 **AI 翻译 / 助手** 时按需检查连接与模型槽位；未连接或未选模型时会滑出 Nimi Center 供你选择 `translator` 或可选的 `ocr` 模型。

## 数据与存储

- 画布图片、文本草稿、偏好设置与剪藏记录均保存在本地设备（浏览器/桌面端本地存储，导出文件由用户自行保存）。
- 仅在用户主动触发 OCR 或 AI 翻译/解释时，才将对应文本（及 OCR 或勾选「附带图片」时的当前画布图片）发送至 Nimi Runtime 中你所选定的模型。

## 使用说明与限制

- 原版 Electron 桌面壳层的全局系统快捷键、托盘驻留与后台录屏不在受管网页/网页工作台中运行，请使用界面内的「屏幕捕获」「粘贴」或「上传图片」入口。
- 高精度文档 OCR 需在 Nimi Center 为可选槽位 `ocr` 配置支持 `document.ocr` 的模型。

## 帮助与源码

- 适配仓库：https://github.com/nimiplatform/eSearch
- 问题反馈：[Nimi Issues](https://github.com/nimiplatform/nimi/issues)
- 上游项目（GPL-3.0）：https://github.com/xushengfeng/eSearch
