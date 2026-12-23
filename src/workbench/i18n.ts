import enDict from "../../lib/translate/en.json";
import sourceDict from "../../lib/translate/source.json";

export type WorkbenchLocale = "en" | "zh-HANS";

const LOCALE_STORAGE_KEY = "esearch.nimi.locale.v1";

const extraStrings: Record<string, { en: string; "zh-HANS": string }> = {
    "workbench.title": {
        en: "eSearch",
        "zh-HANS": "eSearch · 识屏搜索",
    },
    "capture.screen": {
        en: "Capture Screen",
        "zh-HANS": "屏幕捕获",
    },
    "capture.upload": {
        en: "Open Image",
        "zh-HANS": "打开图片",
    },
    "capture.paste": {
        en: "Paste",
        "zh-HANS": "粘贴图片",
    },
    "capture.sample": {
        en: "Sample",
        "zh-HANS": "示例截图",
    },
    "capture.dropHint": {
        en: "Capture a screen, paste an image (Ctrl+V), drop a file here, or load a sample screenshot.",
        "zh-HANS":
            "点击屏幕捕获、按 Ctrl+V 粘贴图片、拖入文件，或加载示例截图。",
    },
    "capture.screenUnsupported": {
        en: "Screen capture is unavailable in this environment. Open an image file, paste (Ctrl+V), or drag & drop instead.",
        "zh-HANS":
            "当前环境不支持屏幕捕获，请改用打开图片、粘贴（Ctrl+V）或拖入文件。",
    },
    "capture.screenDenied": {
        en: "Screen capture permission was denied or unavailable. Use Open Image, Paste (Ctrl+V), or drag & drop instead.",
        "zh-HANS":
            "屏幕捕获权限被拒绝或当前宿主未开启，请改用打开图片、粘贴（Ctrl+V）或拖入文件。",
    },
    "capture.pasteEmpty": {
        en: "No image found in clipboard. Copy an image or press Ctrl+V directly.",
        "zh-HANS": "剪贴板中未检测到图片，请先复制图片或直接按 Ctrl+V。",
    },
    "tool.select": { en: "Select", "zh-HANS": "选择" },
    "tool.draw": { en: "Pen", "zh-HANS": "画笔" },
    "tool.arrow": { en: "Arrow", "zh-HANS": "箭头" },
    "tool.rect": { en: "Rectangle", "zh-HANS": "矩形" },
    "tool.circle": { en: "Ellipse", "zh-HANS": "椭圆" },
    "tool.text": { en: "Text", "zh-HANS": "文字" },
    "tool.number": { en: "Step #", "zh-HANS": "序号" },
    "tool.mosaic": { en: "Mosaic", "zh-HANS": "马赛克" },
    "tool.undo": { en: "Undo", "zh-HANS": "撤销" },
    "tool.clear": { en: "Clear Marks", "zh-HANS": "清空标注" },
    "tool.rotate": { en: "Rotate 90°", "zh-HANS": "旋转 90°" },
    "tool.flip": { en: "Flip X", "zh-HANS": "水平翻转" },
    "tool.frame": { en: "Frame", "zh-HANS": "相框留白" },
    "tool.export": { en: "Export", "zh-HANS": "导出图片" },
    "tool.copyImage": { en: "Copy Image", "zh-HANS": "复制图片" },
    "ocr.run": { en: "OCR", "zh-HANS": "OCR 识字" },
    "ocr.stop": { en: "Stop", "zh-HANS": "停止" },
    "ocr.boxes": { en: "Boxes", "zh-HANS": "识别框" },
    "ocr.noImage": {
        en: "Load or capture an image before running OCR.",
        "zh-HANS": "请先加载或捕获一张图片再运行 OCR。",
    },
    "ocr.uploading": { en: "Uploading image…", "zh-HANS": "正在上传图片…" },
    "ocr.running": { en: "Recognizing text…", "zh-HANS": "正在识别文字…" },
    "ocr.empty": {
        en: "No text detected in this image.",
        "zh-HANS": "图片中未识别到文字。",
    },
    "ocr.done": {
        en: "Extracted {count} words",
        "zh-HANS": "已识别 {count} 个词块",
    },
    "ocr.cancelled": { en: "OCR stopped.", "zh-HANS": "已停止 OCR。" },
    "editor.heading": { en: "Text Editor", "zh-HANS": "文本编辑" },
    "editor.placeholder": {
        en: "Extracted OCR text or pasted text appears here. Edit, search/replace, or send directly to Translate & AI Assistant.",
        "zh-HANS":
            "OCR 识别结果或粘贴文本会显示在此处，可直接编辑、查找替换，或发送至 AI 翻译与助手。",
    },
    "editor.joinLines": { en: "Join Lines", "zh-HANS": "合并换行" },
    "editor.find": { en: "Find & Replace", "zh-HANS": "查找替换" },
    "editor.findPlaceholder": { en: "Find…", "zh-HANS": "查找内容…" },
    "editor.replacePlaceholder": { en: "Replace…", "zh-HANS": "替换为…" },
    "editor.regex": { en: "Regex", "zh-HANS": "正则" },
    "editor.replaceAll": { en: "Replace All", "zh-HANS": "全部替换" },
    "editor.copy": { en: "Copy", "zh-HANS": "复制" },
    "editor.copied": { en: "Copied", "zh-HANS": "已复制" },
    "editor.download": { en: "Save .txt", "zh-HANS": "导出 .txt" },
    "editor.clear": { en: "Clear", "zh-HANS": "清空" },
    "editor.stats": {
        en: "{chars} chars · {lines} lines",
        "zh-HANS": "{chars} 字 · {lines} 行",
    },
    "ai.heading": { en: "Translate & AI", "zh-HANS": "翻译与 AI 助手" },
    "ai.mode.translate": { en: "Translate", "zh-HANS": "翻译" },
    "ai.mode.clean": { en: "Clean OCR", "zh-HANS": "整理 OCR" },
    "ai.mode.explain": { en: "Explain", "zh-HANS": "解释" },
    "ai.mode.summarize": { en: "Summarize", "zh-HANS": "摘要" },
    "ai.mode.ask": { en: "Ask AI", "zh-HANS": "提问" },
    "ai.targetLang": { en: "Target", "zh-HANS": "目标语言" },
    "ai.includeImage": { en: "Include image", "zh-HANS": "附带图片" },
    "ai.promptPlaceholder": {
        en: "Ask a question about the text or screenshot…",
        "zh-HANS": "输入关于文本或截图的问题…",
    },
    "ai.run": { en: "Run", "zh-HANS": "执行" },
    "ai.translateRun": { en: "Translate", "zh-HANS": "开始翻译" },
    "ai.stop": { en: "Stop", "zh-HANS": "停止" },
    "ai.emptyInput": {
        en: "Enter text in the editor or attach an image first.",
        "zh-HANS": "请先在编辑器输入文本或附带图片。",
    },
    "ai.emptyOutput": {
        en: "AI translation or explanation output will stream here.",
        "zh-HANS": "AI 翻译或分析结果会实时流式显示在这里。",
    },
    "ai.applyReplace": { en: "Replace Editor", "zh-HANS": "替换编辑器" },
    "ai.applyAppend": { en: "Append", "zh-HANS": "追加到编辑器" },
    "ai.backTranslate": { en: "Back-Translate", "zh-HANS": "回译校验" },
    "ai.cancelled": { en: "Generation stopped.", "zh-HANS": "已停止生成。" },
    "clippings.title": { en: "Clippings", "zh-HANS": "本地剪藏" },
    "clippings.save": { en: "Save Clipping", "zh-HANS": "存为剪藏" },
    "clippings.saved": { en: "Saved", "zh-HANS": "已保存" },
    "clippings.search": { en: "Search clippings…", "zh-HANS": "搜索剪藏…" },
    "clippings.empty": {
        en: "No local clippings saved yet.",
        "zh-HANS": "暂无本地剪藏记录。",
    },
    "clippings.load": { en: "Open", "zh-HANS": "载入" },
    "clippings.delete": { en: "Delete", "zh-HANS": "删除" },
    "clippings.exportJson": { en: "Export JSON", "zh-HANS": "导出 JSON" },
    "clippings.nothingToSave": {
        en: "Add text or generate an AI result before saving a clipping.",
        "zh-HANS": "请先输入文本或生成结果后再保存剪藏。",
    },
};

const upstreamSource = sourceDict as Record<string, string>;
const upstreamEn = enDict as Record<string, string>;

let currentLocale: WorkbenchLocale = detectInitialLocale();

function detectInitialLocale(): WorkbenchLocale {
    try {
        const stored = globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY);
        if (stored === "en" || stored === "zh-HANS") return stored;
    } catch {
        // Ignore storage unavailability in sandboxed contexts.
    }
    const navLang =
        typeof navigator !== "undefined"
            ? navigator.language.toLowerCase()
            : "";
    return navLang.startsWith("zh") ? "zh-HANS" : "en";
}

export function getLocale(): WorkbenchLocale {
    return currentLocale;
}

export function setLocale(locale: WorkbenchLocale): void {
    currentLocale = locale;
    try {
        globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
        // Ignore storage unavailability.
    }
    if (typeof document !== "undefined") {
        document.documentElement.lang = locale === "zh-HANS" ? "zh-CN" : "en";
    }
}

export function tr(
    key: string,
    vars?: Record<string, string | number>,
): string {
    let resolved: string | undefined = extraStrings[key]?.[currentLocale];
    if (!resolved) {
        if (currentLocale === "en") {
            const upstreamId = upstreamSource[key];
            resolved = (upstreamId && upstreamEn[upstreamId]) || key;
        } else {
            resolved = key;
        }
    }
    if (!vars) return resolved;
    let out = resolved;
    for (const [varName, value] of Object.entries(vars)) {
        out = out.replaceAll(`{${varName}}`, String(value));
    }
    return out;
}
