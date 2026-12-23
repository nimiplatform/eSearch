import { Remarkable } from "remarkable";
import logoUrl from "../../assets/logo/32x32.png";
import iconArrow from "../renderer/assets/icons/arrow.svg";
import iconCircle from "../renderer/assets/icons/circle.svg";
import iconClear from "../renderer/assets/icons/clear.svg";
import iconClose from "../renderer/assets/icons/close.svg";
import iconCopy from "../renderer/assets/icons/copy.svg";
import iconDeleteEnter from "../renderer/assets/icons/delete_enter.svg";
import iconDraw from "../renderer/assets/icons/draw.svg";
import iconDrawSelect from "../renderer/assets/icons/draw_select.svg";
import iconFrame from "../renderer/assets/icons/frame.svg";
import iconHistory from "../renderer/assets/icons/history.svg";
import iconImg from "../renderer/assets/icons/img.svg";
import iconLeft from "../renderer/assets/icons/left.svg";
import iconNumber from "../renderer/assets/icons/number.svg";
import iconOcr from "../renderer/assets/icons/ocr.svg";
import iconPaste from "../renderer/assets/icons/paste.svg";
import iconPixelate from "../renderer/assets/icons/pixelate.svg";
import iconRect from "../renderer/assets/icons/rect.svg";
import iconReload from "../renderer/assets/icons/reload.svg";
import iconReplace from "../renderer/assets/icons/replace.svg";
import iconRight from "../renderer/assets/icons/right.svg";
import iconSave from "../renderer/assets/icons/save.svg";
import iconScreen from "../renderer/assets/icons/screen.svg";
import iconSearch from "../renderer/assets/icons/search.svg";
import iconStar from "../renderer/assets/icons/star.svg";
import iconText from "../renderer/assets/icons/text.svg";
import iconTranslate from "../renderer/assets/icons/translate.svg";
import {
    type AnnotationTool,
    captureScreenFrame,
    createSampleCaptureCanvas,
    ESearchCanvasEditor,
    type ExportFormat,
} from "./canvas-editor";
import { type ClippingEntry, ClippingsStore } from "./clippings-store";
import { TextDocumentController } from "./editor-panel";
import { getLocale, setLocale, tr } from "./i18n";
import {
    type AiAssistMode,
    ESearchNimiBridge,
    type NimiRuntimeDeps,
    OCR_LANGUAGE_PRESETS,
    TARGET_LANGUAGES,
} from "./nimi-ai";

export interface MountWorkbenchOptions {
    readonly nimiDeps?: NimiRuntimeDeps;
    readonly storage?: Pick<Storage, "getItem" | "setItem"> | null;
}

export interface MountedWorkbench {
    readonly bridge: ESearchNimiBridge;
    readonly clippings: ClippingsStore;
    readonly editorDoc: TextDocumentController;
    readonly canvas: ESearchCanvasEditor;
    dispose(): void;
}

const markdown = new Remarkable({
    html: false,
    breaks: true,
});

function imgIcon(src: string, alt = ""): HTMLImageElement {
    const el = document.createElement("img");
    el.src = src;
    el.alt = alt;
    el.className = "es-icon";
    return el;
}

function makeButton(options: {
    icon?: string;
    label?: string;
    title?: string;
    testId?: string;
    variant?: "default" | "primary" | "danger";
    size?: "md" | "sm";
    iconOnly?: boolean;
}): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "es-btn";
    if (options.size === "sm") btn.classList.add("es-btn-sm");
    if (options.iconOnly) btn.classList.add("es-btn-icon");
    if (options.variant === "primary") btn.classList.add("es-btn-primary");
    if (options.variant === "danger") btn.classList.add("es-btn-danger");
    if (options.testId) btn.dataset.testid = options.testId;
    if (options.title) {
        btn.title = options.title;
        btn.setAttribute("aria-label", options.title);
    }
    if (options.icon) {
        btn.append(imgIcon(options.icon));
    }
    if (options.label && !options.iconOnly) {
        const span = document.createElement("span");
        span.textContent = options.label;
        btn.append(span);
    }
    return btn;
}

function createModelPillMarkup(slotId: "translator" | "ocr"): DocumentFragment {
    const template = document.createElement("template");
    if (slotId === "translator") {
        template.innerHTML = `<nimi-model-pill slot-id="translator"></nimi-model-pill>`;
    } else {
        template.innerHTML = `<nimi-model-pill slot-id="ocr"></nimi-model-pill>`;
    }
    return template.content;
}

export function mountWorkbench(
    container: HTMLElement,
    options: MountWorkbenchOptions = {},
): MountedWorkbench {
    const bridge = new ESearchNimiBridge(options.nimiDeps);
    const clippings = new ClippingsStore(options.storage);
    const editorDoc = new TextDocumentController("");

    let activeMode: AiAssistMode = "translate";
    let activeTool: AnnotationTool = "select";
    let aiAbortController: AbortController | null = null;
    let ocrAbortController: AbortController | null = null;
    let lastAiText = "";
    let backTranslationText = "";
    let findVisible = false;
    let findRegex = false;
    let findMatchIndex = 0;

    container.replaceChildren();
    const shell = document.createElement("div");
    shell.className = "es-shell";
    shell.dataset.testid = "esearch-workbench";
    container.append(shell);

    // --- Header (strictly App controls, zero Nimi chrome) ---
    const header = document.createElement("header");
    header.className = "es-header";

    const brand = document.createElement("div");
    brand.className = "es-brand";
    const brandImg = document.createElement("img");
    brandImg.src = logoUrl;
    brandImg.alt = "eSearch";
    const brandTitle = document.createElement("span");
    brand.append(brandImg, brandTitle);

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.className = "es-hidden-input";
    fileInput.dataset.testid = "esearch-upload-image";

    const captureBtn = makeButton({
        icon: iconScreen,
        label: tr("capture.screen"),
        testId: "esearch-capture-screen",
    });
    const uploadBtn = makeButton({
        icon: iconImg,
        label: tr("capture.upload"),
        testId: "esearch-upload-button",
    });
    const pasteBtn = makeButton({
        icon: iconPaste,
        label: tr("capture.paste"),
        testId: "esearch-paste-image",
    });
    const sampleBtn = makeButton({
        icon: iconFrame,
        label: tr("capture.sample"),
        testId: "esearch-load-sample",
    });

    const captureGroup = document.createElement("div");
    captureGroup.className = "es-header-group";
    captureGroup.append(captureBtn, uploadBtn, pasteBtn, sampleBtn, fileInput);

    const headerSpacer = document.createElement("div");
    headerSpacer.className = "es-spacer";

    const clippingsBtn = makeButton({
        icon: iconHistory,
        label: tr("clippings.title"),
        testId: "esearch-clippings-toggle",
    });
    const langBtn = makeButton({
        label: getLocale() === "zh-HANS" ? "EN" : "中文",
        testId: "esearch-lang-toggle",
    });

    const rightHeaderGroup = document.createElement("div");
    rightHeaderGroup.className = "es-header-group";
    rightHeaderGroup.append(clippingsBtn, langBtn);

    header.append(brand, captureGroup, headerSpacer, rightHeaderGroup);
    shell.append(header);

    // --- Main Workspace ---
    const mainGrid = document.createElement("main");
    mainGrid.className = "es-main";
    shell.append(mainGrid);

    // ================= LEFT PANE: Image & Annotation =================
    const leftPane = document.createElement("section");
    leftPane.className = "es-pane";
    mainGrid.append(leftPane);

    const drawToolbar = document.createElement("div");
    drawToolbar.className = "es-toolbar";

    const toolDefs: {
        id: AnnotationTool;
        icon: string;
        labelKey: string;
        testId: string;
    }[] = [
        {
            id: "select",
            icon: iconDrawSelect,
            labelKey: "tool.select",
            testId: "esearch-tool-select",
        },
        {
            id: "draw",
            icon: iconDraw,
            labelKey: "tool.draw",
            testId: "esearch-tool-draw",
        },
        {
            id: "arrow",
            icon: iconArrow,
            labelKey: "tool.arrow",
            testId: "esearch-tool-arrow",
        },
        {
            id: "rect",
            icon: iconRect,
            labelKey: "tool.rect",
            testId: "esearch-tool-rect",
        },
        {
            id: "circle",
            icon: iconCircle,
            labelKey: "tool.circle",
            testId: "esearch-tool-circle",
        },
        {
            id: "text",
            icon: iconText,
            labelKey: "tool.text",
            testId: "esearch-tool-text",
        },
        {
            id: "number",
            icon: iconNumber,
            labelKey: "tool.number",
            testId: "esearch-tool-number",
        },
        {
            id: "mosaic",
            icon: iconPixelate,
            labelKey: "tool.mosaic",
            testId: "esearch-tool-mosaic",
        },
    ];

    const toolButtons = new Map<AnnotationTool, HTMLButtonElement>();
    for (const def of toolDefs) {
        const btn = makeButton({
            icon: def.icon,
            title: tr(def.labelKey),
            testId: def.testId,
            size: "sm",
            iconOnly: true,
        });
        if (def.id === activeTool) btn.classList.add("is-active");
        btn.addEventListener("click", () => {
            activeTool = def.id;
            canvas.setTool(def.id);
            updateToolActiveState();
        });
        toolButtons.set(def.id, btn);
        drawToolbar.append(btn);
    }

    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.value = "#e5484d";
    colorInput.className = "es-color-input";
    colorInput.title = "Color";
    colorInput.addEventListener("input", () => {
        canvas.setStrokeColor(colorInput.value);
    });

    const widthSelect = document.createElement("select");
    widthSelect.className = "es-select";
    widthSelect.style.height = "26px";
    for (const size of [2, 3, 5, 8, 12]) {
        const opt = document.createElement("option");
        opt.value = String(size);
        opt.textContent = `${size}px`;
        if (size === 3) opt.selected = true;
        widthSelect.append(opt);
    }
    widthSelect.addEventListener("change", () => {
        canvas.setStrokeWidth(Number(widthSelect.value));
    });

    const drawDivider1 = document.createElement("div");
    drawDivider1.className = "es-divider";

    const undoMarkBtn = makeButton({
        icon: iconLeft,
        title: tr("tool.undo"),
        testId: "esearch-tool-undo",
        size: "sm",
        iconOnly: true,
    });
    const clearMarkBtn = makeButton({
        icon: iconClear,
        title: tr("tool.clear"),
        testId: "esearch-tool-clear",
        size: "sm",
        iconOnly: true,
    });
    const rotateBtn = makeButton({
        icon: iconReload,
        title: tr("tool.rotate"),
        testId: "esearch-tool-rotate",
        size: "sm",
        iconOnly: true,
    });
    const frameBtn = makeButton({
        icon: iconFrame,
        title: tr("tool.frame"),
        testId: "esearch-tool-frame",
        size: "sm",
        iconOnly: true,
    });

    const drawSpacer = document.createElement("div");
    drawSpacer.className = "es-spacer";

    const formatSelect = document.createElement("select");
    formatSelect.className = "es-select";
    formatSelect.style.height = "26px";
    for (const fmt of ["png", "jpeg", "webp"] as const) {
        const opt = document.createElement("option");
        opt.value = fmt;
        opt.textContent = fmt.toUpperCase();
        formatSelect.append(opt);
    }

    const exportBtn = makeButton({
        icon: iconSave,
        label: tr("tool.export"),
        testId: "esearch-export-image",
        size: "sm",
    });

    drawToolbar.append(
        colorInput,
        widthSelect,
        drawDivider1,
        undoMarkBtn,
        clearMarkBtn,
        rotateBtn,
        frameBtn,
        drawSpacer,
        formatSelect,
        exportBtn,
    );
    leftPane.append(drawToolbar);

    // Canvas stage
    const stageEl = document.createElement("div");
    stageEl.className = "es-stage";

    const emptyStage = document.createElement("div");
    emptyStage.className = "es-empty-stage";
    const emptyHint = document.createElement("div");
    emptyHint.textContent = tr("capture.dropHint");
    const emptyActions = document.createElement("div");
    emptyActions.className = "es-empty-actions";
    const emptySampleBtn = makeButton({
        icon: iconFrame,
        label: tr("capture.sample"),
        variant: "primary",
    });
    const emptyUploadBtn = makeButton({
        icon: iconImg,
        label: tr("capture.upload"),
    });
    emptyActions.append(emptySampleBtn, emptyUploadBtn);
    emptyStage.append(emptyHint, emptyActions);
    stageEl.append(emptyStage);
    leftPane.append(stageEl);

    // OCR Action Footer Bar
    const ocrFooter = document.createElement("div");
    ocrFooter.className = "es-toolbar es-toolbar-footer";

    const ocrLangSelect = document.createElement("select");
    ocrLangSelect.className = "es-select";
    ocrLangSelect.style.height = "26px";
    ocrLangSelect.dataset.testid = "esearch-ocr-lang";
    for (const preset of OCR_LANGUAGE_PRESETS) {
        const opt = document.createElement("option");
        opt.value = preset.value;
        opt.textContent = preset.label;
        ocrLangSelect.append(opt);
    }

    const ocrRunBtn = makeButton({
        icon: iconOcr,
        label: tr("ocr.run"),
        testId: "esearch-ocr-run",
        variant: "primary",
        size: "sm",
    });
    const ocrCancelBtn = makeButton({
        icon: iconClose,
        label: tr("ocr.stop"),
        testId: "esearch-ocr-cancel",
        variant: "danger",
        size: "sm",
    });
    ocrCancelBtn.style.display = "none";

    const ocrBoxesBtn = makeButton({
        label: tr("ocr.boxes"),
        testId: "esearch-ocr-boxes",
        size: "sm",
    });
    ocrBoxesBtn.style.display = "none";

    const ocrStatusEl = document.createElement("span");
    ocrStatusEl.className = "es-status-inline";
    ocrStatusEl.dataset.testid = "esearch-ocr-status";

    const ocrSpacer = document.createElement("div");
    ocrSpacer.className = "es-spacer";

    ocrFooter.append(
        ocrLangSelect,
        createModelPillMarkup("ocr"),
        ocrRunBtn,
        ocrCancelBtn,
        ocrBoxesBtn,
        ocrSpacer,
        ocrStatusEl,
    );
    leftPane.append(ocrFooter);

    // ================= RIGHT COLUMN: Editor + AI Translate =================
    const rightColumn = document.createElement("div");
    rightColumn.className = "es-right-column";
    mainGrid.append(rightColumn);

    // --- Top Right: Text Editor ---
    const editorPane = document.createElement("section");
    editorPane.className = "es-pane";
    rightColumn.append(editorPane);

    const editorToolbar = document.createElement("div");
    editorToolbar.className = "es-toolbar";

    const editorHeading = document.createElement("span");
    editorHeading.className = "es-toolbar-title";

    const textUndoBtn = makeButton({
        icon: iconLeft,
        title: tr("tool.undo"),
        size: "sm",
        iconOnly: true,
    });
    const textRedoBtn = makeButton({
        icon: iconRight,
        title: "Redo",
        size: "sm",
        iconOnly: true,
    });
    const joinLinesBtn = makeButton({
        icon: iconDeleteEnter,
        title: tr("editor.joinLines"),
        testId: "esearch-join-lines",
        size: "sm",
        iconOnly: true,
    });
    const findToggleBtn = makeButton({
        icon: iconSearch,
        title: tr("editor.find"),
        testId: "esearch-find-toggle",
        size: "sm",
        iconOnly: true,
    });
    const copyEditorBtn = makeButton({
        icon: iconCopy,
        label: tr("editor.copy"),
        testId: "esearch-editor-copy",
        size: "sm",
    });
    const downloadTextBtn = makeButton({
        icon: iconSave,
        title: tr("editor.download"),
        size: "sm",
        iconOnly: true,
    });
    const saveClippingBtn = makeButton({
        icon: iconStar,
        label: tr("clippings.save"),
        testId: "esearch-clipping-save",
        size: "sm",
    });
    const editorStatsEl = document.createElement("span");
    editorStatsEl.className = "es-status-inline";

    const editorSpacer = document.createElement("div");
    editorSpacer.className = "es-spacer";

    editorToolbar.append(
        editorHeading,
        textUndoBtn,
        textRedoBtn,
        joinLinesBtn,
        findToggleBtn,
        copyEditorBtn,
        downloadTextBtn,
        saveClippingBtn,
        editorSpacer,
        editorStatsEl,
    );
    editorPane.append(editorToolbar);

    // Find & Replace Bar
    const findBar = document.createElement("div");
    findBar.className = "es-find-bar is-hidden";

    const findInput = document.createElement("input");
    findInput.className = "es-input";
    findInput.placeholder = tr("editor.findPlaceholder");
    findInput.dataset.testid = "esearch-find-input";

    const replaceInput = document.createElement("input");
    replaceInput.className = "es-input";
    replaceInput.placeholder = tr("editor.replacePlaceholder");
    replaceInput.dataset.testid = "esearch-replace-input";

    const regexBtn = makeButton({
        label: ".*",
        title: tr("editor.regex"),
        size: "sm",
    });
    const findNextBtn = makeButton({
        label: "↓",
        size: "sm",
    });
    const replaceAllBtn = makeButton({
        icon: iconReplace,
        label: tr("editor.replaceAll"),
        testId: "esearch-replace-all",
        size: "sm",
    });
    const findCountEl = document.createElement("span");
    findCountEl.className = "es-status-inline";

    findBar.append(
        findInput,
        replaceInput,
        regexBtn,
        findNextBtn,
        replaceAllBtn,
        findCountEl,
    );
    editorPane.append(findBar);

    const editorBody = document.createElement("div");
    editorBody.className = "es-editor-body";

    const lineNumbersEl = document.createElement("div");
    lineNumbersEl.className = "es-line-numbers";
    lineNumbersEl.textContent = "1";

    const editorTextarea = document.createElement("textarea");
    editorTextarea.className = "es-textarea";
    editorTextarea.dataset.testid = "esearch-editor-textarea";
    editorTextarea.placeholder = tr("editor.placeholder");

    editorBody.append(lineNumbersEl, editorTextarea);
    editorPane.append(editorBody);

    // --- Bottom Right: AI Translate & Assistant ---
    const aiPane = document.createElement("section");
    aiPane.className = "es-pane";
    rightColumn.append(aiPane);

    const aiHeaderBar = document.createElement("div");
    aiHeaderBar.className = "es-toolbar";

    const modeDefs: {
        id: AiAssistMode;
        labelKey: string;
        testId: string;
    }[] = [
        {
            id: "translate",
            labelKey: "ai.mode.translate",
            testId: "esearch-ai-mode-translate",
        },
        {
            id: "clean",
            labelKey: "ai.mode.clean",
            testId: "esearch-ai-mode-clean",
        },
        {
            id: "explain",
            labelKey: "ai.mode.explain",
            testId: "esearch-ai-mode-explain",
        },
        {
            id: "summarize",
            labelKey: "ai.mode.summarize",
            testId: "esearch-ai-mode-summarize",
        },
        {
            id: "ask",
            labelKey: "ai.mode.ask",
            testId: "esearch-ai-mode-ask",
        },
    ];

    const modeTabsEl = document.createElement("div");
    modeTabsEl.className = "es-tabs";
    const modeTabButtons = new Map<AiAssistMode, HTMLButtonElement>();
    for (const def of modeDefs) {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.className = "es-tab";
        tab.dataset.testid = def.testId;
        tab.textContent = tr(def.labelKey);
        if (def.id === activeMode) tab.classList.add("is-active");
        tab.addEventListener("click", () => {
            activeMode = def.id;
            updateAiModeUi();
        });
        modeTabButtons.set(def.id, tab);
        modeTabsEl.append(tab);
    }

    const aiHeaderSpacer = document.createElement("div");
    aiHeaderSpacer.className = "es-spacer";
    aiHeaderBar.append(
        modeTabsEl,
        aiHeaderSpacer,
        createModelPillMarkup("translator"),
    );
    aiPane.append(aiHeaderBar);

    const aiControlsBar = document.createElement("div");
    aiControlsBar.className = "es-ai-controls";

    const targetLangSelect = document.createElement("select");
    targetLangSelect.className = "es-select";
    targetLangSelect.style.height = "26px";
    targetLangSelect.dataset.testid = "esearch-target-lang";
    for (const lang of TARGET_LANGUAGES) {
        const opt = document.createElement("option");
        opt.value = lang.code;
        opt.textContent = lang.label;
        targetLangSelect.append(opt);
    }
    targetLangSelect.value = getLocale() === "zh-HANS" ? "en" : "zh-Hans";

    const includeImageLabel = document.createElement("label");
    includeImageLabel.className = "es-checkbox-label";
    const includeImageCheckbox = document.createElement("input");
    includeImageCheckbox.type = "checkbox";
    includeImageCheckbox.dataset.testid = "esearch-ai-include-image";
    includeImageCheckbox.disabled = true;
    const includeImageText = document.createElement("span");
    includeImageLabel.append(includeImageCheckbox, includeImageText);

    const aiRunBtn = makeButton({
        icon: iconTranslate,
        label: tr("ai.translateRun"),
        testId: "esearch-ai-run",
        variant: "primary",
        size: "sm",
    });
    const aiCancelBtn = makeButton({
        icon: iconClose,
        label: tr("ai.stop"),
        testId: "esearch-ai-cancel",
        variant: "danger",
        size: "sm",
    });
    aiCancelBtn.style.display = "none";

    const aiStatusEl = document.createElement("span");
    aiStatusEl.className = "es-status-inline";
    aiStatusEl.dataset.testid = "esearch-ai-status";

    const aiControlsSpacer = document.createElement("div");
    aiControlsSpacer.className = "es-spacer";

    aiControlsBar.append(
        targetLangSelect,
        includeImageLabel,
        aiRunBtn,
        aiCancelBtn,
        aiControlsSpacer,
        aiStatusEl,
    );
    aiPane.append(aiControlsBar);

    const promptRow = document.createElement("div");
    promptRow.className = "es-prompt-row is-hidden";
    const promptInput = document.createElement("input");
    promptInput.className = "es-input";
    promptInput.dataset.testid = "esearch-ai-prompt";
    promptInput.placeholder = tr("ai.promptPlaceholder");
    promptRow.append(promptInput);
    aiPane.append(promptRow);

    const aiOutputEl = document.createElement("div");
    aiOutputEl.className = "es-ai-output is-empty";
    aiOutputEl.dataset.testid = "esearch-ai-output";
    aiOutputEl.textContent = tr("ai.emptyOutput");
    aiPane.append(aiOutputEl);

    const aiFooterBar = document.createElement("div");
    aiFooterBar.className = "es-toolbar es-toolbar-footer";

    const aiCopyBtn = makeButton({
        icon: iconCopy,
        label: tr("editor.copy"),
        testId: "esearch-ai-copy",
        size: "sm",
    });
    const aiReplaceBtn = makeButton({
        label: tr("ai.applyReplace"),
        testId: "esearch-ai-apply-editor",
        size: "sm",
    });
    const aiAppendBtn = makeButton({
        label: tr("ai.applyAppend"),
        testId: "esearch-ai-append-editor",
        size: "sm",
    });
    const backTranslateBtn = makeButton({
        icon: iconReplace,
        label: tr("ai.backTranslate"),
        testId: "esearch-ai-back-translate",
        size: "sm",
    });

    aiFooterBar.append(aiCopyBtn, aiReplaceBtn, aiAppendBtn, backTranslateBtn);
    aiPane.append(aiFooterBar);

    // ================= SLIDE-OVER CLIPPINGS DRAWER =================
    const drawerBackdrop = document.createElement("div");
    drawerBackdrop.className = "es-drawer-backdrop is-hidden";
    drawerBackdrop.dataset.testid = "esearch-clippings-drawer";

    const drawer = document.createElement("aside");
    drawer.className = "es-drawer";

    const drawerHeader = document.createElement("div");
    drawerHeader.className = "es-toolbar";
    const drawerTitle = document.createElement("span");
    drawerTitle.className = "es-toolbar-title";
    const drawerSpacer = document.createElement("div");
    drawerSpacer.className = "es-spacer";
    const exportClippingsBtn = makeButton({
        icon: iconSave,
        label: tr("clippings.exportJson"),
        size: "sm",
    });
    const closeDrawerBtn = makeButton({
        icon: iconClose,
        title: "Close",
        size: "sm",
        iconOnly: true,
    });
    drawerHeader.append(
        drawerTitle,
        drawerSpacer,
        exportClippingsBtn,
        closeDrawerBtn,
    );

    const drawerSearchRow = document.createElement("div");
    drawerSearchRow.className = "es-prompt-row";
    const drawerSearchInput = document.createElement("input");
    drawerSearchInput.className = "es-input";
    drawerSearchInput.placeholder = tr("clippings.search");
    drawerSearchRow.append(drawerSearchInput);

    const drawerList = document.createElement("div");
    drawerList.className = "es-drawer-list";
    drawerList.dataset.testid = "esearch-clippings-list";

    drawer.append(drawerHeader, drawerSearchRow, drawerList);
    drawerBackdrop.append(drawer);
    shell.append(drawerBackdrop);

    // ================= CANVAS CONTROLLER =================
    const canvas = new ESearchCanvasEditor(stageEl, {
        onStateChange: (snapshot) => {
            stageEl.dataset.hasImage = String(snapshot.hasImage);
            stageEl.dataset.annotationCount = String(snapshot.annotationCount);
            stageEl.dataset.imageSize = snapshot.hasImage
                ? `${snapshot.width}x${snapshot.height}`
                : "";
            emptyStage.classList.toggle("is-hidden", snapshot.hasImage);
            includeImageCheckbox.disabled = !snapshot.hasImage;
            if (!snapshot.hasImage) {
                includeImageCheckbox.checked = false;
            }
            frameBtn.classList.toggle("is-active", snapshot.frameEnabled);
            ocrBoxesBtn.style.display = snapshot.ocrWordCount > 0 ? "" : "none";
            ocrBoxesBtn.classList.toggle("is-active", snapshot.showOcrBoxes);
        },
        onWordClick: (word) => {
            void copyTextToClipboard(word);
            setStatus(ocrStatusEl, `${tr("editor.copied")}: ${word}`, false);
        },
    });

    // ================= HELPER UPDATERS =================
    function setStatus(el: HTMLElement, text: string, isError: boolean): void {
        el.textContent = text;
        el.classList.toggle("is-error", isError);
    }

    function updateToolActiveState(): void {
        for (const [id, btn] of toolButtons) {
            btn.classList.toggle("is-active", id === activeTool);
        }
    }

    function updateEditorNumbersAndStats(): void {
        const text = editorDoc.getText();
        const stats = editorDoc.getStats();
        const nums: string[] = [];
        for (let i = 1; i <= stats.lines; i += 1) {
            nums.push(String(i));
        }
        lineNumbersEl.textContent = nums.join("\n");
        editorStatsEl.textContent = tr("editor.stats", {
            chars: stats.chars,
            lines: stats.lines,
        });
        if (editorTextarea.value !== text) {
            editorTextarea.value = text;
        }
        if (findVisible) {
            updateFindCount();
        }
    }

    function updateFindCount(): void {
        const matches = editorDoc.findMatches(findInput.value, findRegex);
        if (!findInput.value) {
            findCountEl.textContent = "";
            return;
        }
        if (matches.length === 0) {
            findCountEl.textContent = "0 / 0";
            return;
        }
        const current = (findMatchIndex % matches.length) + 1;
        findCountEl.textContent = `${current} / ${matches.length}`;
    }

    function updateAiModeUi(): void {
        for (const [id, tab] of modeTabButtons) {
            tab.classList.toggle("is-active", id === activeMode);
        }
        const isTranslate = activeMode === "translate";
        targetLangSelect.style.display = isTranslate ? "" : "none";
        backTranslateBtn.style.display = isTranslate ? "" : "none";
        promptRow.classList.toggle("is-hidden", activeMode !== "ask");
        const runSpan = aiRunBtn.querySelector("span");
        if (runSpan) {
            runSpan.textContent = isTranslate
                ? tr("ai.translateRun")
                : tr("ai.run");
        }
    }

    function renderAiOutput(text: string, reTrans = ""): void {
        lastAiText = text;
        backTranslationText = reTrans;
        if (!text.trim()) {
            aiOutputEl.classList.add("is-empty");
            aiOutputEl.textContent = tr("ai.emptyOutput");
            aiCopyBtn.disabled = true;
            aiReplaceBtn.disabled = true;
            aiAppendBtn.disabled = true;
            backTranslateBtn.disabled = true;
            return;
        }
        aiOutputEl.classList.remove("is-empty");
        aiOutputEl.innerHTML = markdown.render(text);
        if (reTrans.trim()) {
            const backEl = document.createElement("div");
            backEl.className = "es-ai-retrans";
            backEl.textContent = `${tr("ai.backTranslate")}: ${reTrans.trim()}`;
            aiOutputEl.append(backEl);
        }
        aiCopyBtn.disabled = false;
        aiReplaceBtn.disabled = false;
        aiAppendBtn.disabled = false;
        backTranslateBtn.disabled = activeMode !== "translate";
    }

    function renderClippingsList(): void {
        const items = clippings.search(drawerSearchInput.value);
        drawerList.replaceChildren();
        if (items.length === 0) {
            const empty = document.createElement("div");
            empty.className = "es-status-inline";
            empty.style.padding = "12px";
            empty.textContent = tr("clippings.empty");
            drawerList.append(empty);
            return;
        }
        for (const item of items) {
            drawerList.append(createClippingCard(item));
        }
    }

    function createClippingCard(item: ClippingEntry): HTMLElement {
        const card = document.createElement("div");
        card.className = "es-clipping-card";

        const meta = document.createElement("div");
        meta.className = "es-clipping-meta";
        const tag = document.createElement("span");
        tag.textContent = item.targetLang
            ? `${item.mode} → ${item.targetLang}`
            : item.mode;
        const stamp = document.createElement("span");
        stamp.textContent = new Date(item.createdAt).toLocaleString();
        meta.append(tag, stamp);

        const preview = document.createElement("div");
        preview.className = "es-clipping-preview";
        preview.textContent = item.resultText || item.sourceText;

        const actions = document.createElement("div");
        actions.className = "es-clipping-actions";
        const loadBtn = makeButton({
            label: tr("clippings.load"),
            size: "sm",
        });
        loadBtn.addEventListener("click", () => {
            if (item.sourceText) {
                editorDoc.setText(item.sourceText);
                updateEditorNumbersAndStats();
            }
            if (item.resultText) {
                renderAiOutput(item.resultText);
            }
            drawerBackdrop.classList.add("is-hidden");
        });
        const delBtn = makeButton({
            label: tr("clippings.delete"),
            size: "sm",
            variant: "danger",
        });
        delBtn.addEventListener("click", () => {
            clippings.remove(item.id);
            renderClippingsList();
        });
        actions.append(loadBtn, delBtn);

        card.append(meta, preview, actions);
        return card;
    }

    function applyLocaleLabels(): void {
        document.title = tr("workbench.title");
        brandTitle.textContent = tr("workbench.title");
        setButtonLabel(captureBtn, tr("capture.screen"));
        setButtonLabel(uploadBtn, tr("capture.upload"));
        setButtonLabel(pasteBtn, tr("capture.paste"));
        setButtonLabel(sampleBtn, tr("capture.sample"));
        setButtonLabel(clippingsBtn, tr("clippings.title"));
        setButtonLabel(langBtn, getLocale() === "zh-HANS" ? "EN" : "中文");

        emptyHint.textContent = tr("capture.dropHint");
        setButtonLabel(emptySampleBtn, tr("capture.sample"));
        setButtonLabel(emptyUploadBtn, tr("capture.upload"));

        for (const def of toolDefs) {
            const btn = toolButtons.get(def.id);
            if (btn) {
                const label = tr(def.labelKey);
                btn.title = label;
                btn.setAttribute("aria-label", label);
            }
        }
        undoMarkBtn.title = tr("tool.undo");
        clearMarkBtn.title = tr("tool.clear");
        rotateBtn.title = tr("tool.rotate");
        frameBtn.title = tr("tool.frame");
        setButtonLabel(exportBtn, tr("tool.export"));

        setButtonLabel(ocrRunBtn, tr("ocr.run"));
        setButtonLabel(ocrCancelBtn, tr("ocr.stop"));
        setButtonLabel(ocrBoxesBtn, tr("ocr.boxes"));

        editorHeading.textContent = tr("editor.heading");
        editorTextarea.placeholder = tr("editor.placeholder");
        joinLinesBtn.title = tr("editor.joinLines");
        findToggleBtn.title = tr("editor.find");
        setButtonLabel(copyEditorBtn, tr("editor.copy"));
        downloadTextBtn.title = tr("editor.download");
        setButtonLabel(saveClippingBtn, tr("clippings.save"));

        findInput.placeholder = tr("editor.findPlaceholder");
        replaceInput.placeholder = tr("editor.replacePlaceholder");
        setButtonLabel(replaceAllBtn, tr("editor.replaceAll"));

        for (const def of modeDefs) {
            const tab = modeTabButtons.get(def.id);
            if (tab) tab.textContent = tr(def.labelKey);
        }
        includeImageText.textContent = tr("ai.includeImage");
        setButtonLabel(aiCancelBtn, tr("ai.stop"));
        promptInput.placeholder = tr("ai.promptPlaceholder");
        setButtonLabel(aiCopyBtn, tr("editor.copy"));
        setButtonLabel(aiReplaceBtn, tr("ai.applyReplace"));
        setButtonLabel(aiAppendBtn, tr("ai.applyAppend"));
        setButtonLabel(backTranslateBtn, tr("ai.backTranslate"));

        drawerTitle.textContent = tr("clippings.title");
        drawerSearchInput.placeholder = tr("clippings.search");
        setButtonLabel(exportClippingsBtn, tr("clippings.exportJson"));

        updateAiModeUi();
        updateEditorNumbersAndStats();
        renderAiOutput(lastAiText, backTranslationText);
    }

    // ================= ACTIONS =================
    async function handleLoadFile(file: File | Blob): Promise<void> {
        try {
            await canvas.loadBlob(file);
            setStatus(ocrStatusEl, "", false);
        } catch (err) {
            setStatus(
                ocrStatusEl,
                err instanceof Error ? err.message : String(err),
                true,
            );
        }
    }

    function loadSampleImage(): void {
        const sample = createSampleCaptureCanvas();
        canvas.loadSyntheticCanvas(sample);
        setStatus(ocrStatusEl, "", false);
    }

    async function handleScreenCapture(): Promise<void> {
        try {
            const frame = await captureScreenFrame();
            canvas.loadSyntheticCanvas(frame);
            setStatus(ocrStatusEl, "", false);
        } catch (err) {
            const name =
                err && typeof err === "object" && "name" in err
                    ? String((err as { name?: unknown }).name ?? "")
                    : "";
            const message = err instanceof Error ? err.message : String(err);
            if (
                message === "SCREEN_CAPTURE_UNSUPPORTED" ||
                name === "NotSupportedError"
            ) {
                setStatus(ocrStatusEl, tr("capture.screenUnsupported"), false);
                return;
            }
            if (name === "NotAllowedError" || name === "SecurityError") {
                setStatus(ocrStatusEl, tr("capture.screenDenied"), false);
                return;
            }
            if (name === "AbortError") {
                return;
            }
            setStatus(ocrStatusEl, tr("capture.screenUnsupported"), false);
        }
    }

    async function handleClipboardPasteButton(): Promise<void> {
        if (!navigator.clipboard?.read) {
            setStatus(ocrStatusEl, tr("capture.pasteEmpty"), false);
            return;
        }
        try {
            const items = await navigator.clipboard.read();
            for (const item of items) {
                const imgType = item.types.find((type) =>
                    type.startsWith("image/"),
                );
                if (imgType) {
                    const blob = await item.getType(imgType);
                    await handleLoadFile(blob);
                    return;
                }
            }
            setStatus(ocrStatusEl, tr("capture.pasteEmpty"), false);
        } catch {
            setStatus(ocrStatusEl, tr("capture.pasteEmpty"), false);
        }
    }

    async function handleRunOcr(): Promise<void> {
        if (!canvas.hasImage()) {
            setStatus(ocrStatusEl, tr("ocr.noImage"), false);
            return;
        }
        ocrAbortController?.abort();
        const controller = new AbortController();
        ocrAbortController = controller;

        ocrRunBtn.disabled = true;
        ocrCancelBtn.style.display = "";
        setStatus(ocrStatusEl, tr("ocr.uploading"), false);

        try {
            const pngBytes = await canvas.exportPngBytes();
            if (!pngBytes) {
                setStatus(ocrStatusEl, tr("ocr.noImage"), true);
                return;
            }
            const preset =
                OCR_LANGUAGE_PRESETS.find(
                    (p) => p.value === ocrLangSelect.value,
                ) ?? OCR_LANGUAGE_PRESETS[0];

            const result = await bridge.runDocumentOcr({
                imagePngBytes: pngBytes,
                imageKey: canvas.getImageKey(),
                languages: preset.languages,
                signal: controller.signal,
                onProgress: (percent, stage) => {
                    if (stage === "uploading") {
                        setStatus(ocrStatusEl, tr("ocr.uploading"), false);
                    } else {
                        setStatus(
                            ocrStatusEl,
                            `${tr("ocr.running")} ${percent}%`,
                            false,
                        );
                    }
                },
            });

            if (result.status === "connection-required") {
                // <nimi-shell> opened Nimi Center; clear inline status without duplicate error toast.
                setStatus(ocrStatusEl, "", false);
                return;
            }
            if (result.status === "cancelled") {
                setStatus(ocrStatusEl, tr("ocr.cancelled"), false);
                return;
            }
            if (result.status === "failed") {
                setStatus(ocrStatusEl, result.message, true);
                return;
            }

            canvas.setOcrResult(result.documentOcr);
            if (result.text.trim()) {
                editorDoc.setText(result.text);
                updateEditorNumbersAndStats();
                setStatus(
                    ocrStatusEl,
                    tr("ocr.done", { count: result.wordCount }),
                    false,
                );
            } else {
                setStatus(ocrStatusEl, tr("ocr.empty"), false);
            }
        } finally {
            if (ocrAbortController === controller) {
                ocrAbortController = null;
            }
            ocrRunBtn.disabled = false;
            ocrCancelBtn.style.display = "none";
        }
    }

    async function handleRunAi(backTranslate = false): Promise<void> {
        const sourceText = backTranslate
            ? lastAiText.trim()
            : editorTextarea.value.trim();
        const customPrompt = promptInput.value.trim();
        const attachImage =
            !backTranslate && includeImageCheckbox.checked && canvas.hasImage();

        if (!sourceText && !customPrompt && !attachImage) {
            setStatus(aiStatusEl, tr("ai.emptyInput"), false);
            return;
        }

        aiAbortController?.abort();
        const controller = new AbortController();
        aiAbortController = controller;

        aiRunBtn.disabled = true;
        backTranslateBtn.disabled = true;
        aiCancelBtn.style.display = "";
        setStatus(aiStatusEl, "", false);

        try {
            let imagePngBytes: Uint8Array | null = null;
            if (attachImage) {
                imagePngBytes = await canvas.exportPngBytes();
            }

            const targetLang = backTranslate
                ? getLocale() === "zh-HANS"
                    ? "zh-Hans"
                    : "en"
                : targetLangSelect.value;

            if (!backTranslate) {
                renderAiOutput("");
            }

            const result = await bridge.runTextAssist({
                mode: backTranslate ? "translate" : activeMode,
                text: sourceText,
                targetLang,
                customPrompt: backTranslate ? undefined : customPrompt,
                backTranslate,
                imagePngBytes,
                imageKey: attachImage ? canvas.getImageKey() : null,
                signal: controller.signal,
                onDelta: (_chunk, accumulated) => {
                    if (backTranslate) {
                        renderAiOutput(lastAiText, accumulated);
                    } else {
                        renderAiOutput(accumulated);
                    }
                },
            });

            if (result.status === "connection-required") {
                setStatus(aiStatusEl, "", false);
                return;
            }
            if (result.status === "cancelled") {
                if (!backTranslate && result.partialText) {
                    renderAiOutput(result.partialText);
                }
                setStatus(aiStatusEl, tr("ai.cancelled"), false);
                return;
            }
            if (result.status === "failed") {
                if (result.partialText) {
                    if (backTranslate) {
                        renderAiOutput(lastAiText, result.partialText);
                    } else {
                        renderAiOutput(result.partialText);
                    }
                }
                setStatus(aiStatusEl, result.message, true);
                return;
            }

            if (backTranslate) {
                renderAiOutput(lastAiText, result.text);
            } else {
                renderAiOutput(result.text);
            }
            setStatus(aiStatusEl, "", false);
        } finally {
            if (aiAbortController === controller) {
                aiAbortController = null;
            }
            aiRunBtn.disabled = false;
            aiCancelBtn.style.display = "none";
            backTranslateBtn.disabled =
                activeMode !== "translate" || !lastAiText.trim();
        }
    }

    // ================= EVENT WIRING =================
    captureBtn.addEventListener("click", () => void handleScreenCapture());
    uploadBtn.addEventListener("click", () => fileInput.click());
    emptyUploadBtn.addEventListener("click", () => fileInput.click());
    pasteBtn.addEventListener("click", () => void handleClipboardPasteButton());
    sampleBtn.addEventListener("click", loadSampleImage);
    emptySampleBtn.addEventListener("click", loadSampleImage);

    fileInput.addEventListener("change", () => {
        const file = fileInput.files?.[0];
        if (file) {
            void handleLoadFile(file);
        }
        fileInput.value = "";
    });

    stageEl.addEventListener("dragover", (e) => {
        e.preventDefault();
        stageEl.classList.add("is-dragover");
    });
    stageEl.addEventListener("dragleave", () => {
        stageEl.classList.remove("is-dragover");
    });
    stageEl.addEventListener("drop", (e) => {
        e.preventDefault();
        stageEl.classList.remove("is-dragover");
        const file = e.dataTransfer?.files?.[0];
        if (file?.type.startsWith("image/")) {
            void handleLoadFile(file);
        }
    });

    undoMarkBtn.addEventListener("click", () => void canvas.undo());
    clearMarkBtn.addEventListener("click", () => canvas.clearAnnotations());
    rotateBtn.addEventListener("click", () => canvas.rotate90());
    frameBtn.addEventListener("click", () => {
        canvas.toggleFrame();
    });
    exportBtn.addEventListener("click", async () => {
        const fmt = formatSelect.value as ExportFormat;
        const blob = await canvas.exportBlob(fmt);
        if (!blob) return;
        downloadBlob(blob, `esearch-${Date.now()}.${fmt}`);
    });

    ocrRunBtn.addEventListener("click", () => void handleRunOcr());
    ocrCancelBtn.addEventListener("click", () => {
        ocrAbortController?.abort();
    });
    ocrBoxesBtn.addEventListener("click", () => {
        canvas.toggleOcrBoxes();
    });

    editorTextarea.addEventListener("input", () => {
        editorDoc.setText(editorTextarea.value);
        updateEditorNumbersAndStats();
    });
    editorTextarea.addEventListener("scroll", () => {
        lineNumbersEl.scrollTop = editorTextarea.scrollTop;
    });
    textUndoBtn.addEventListener("click", () => {
        editorDoc.undo();
        updateEditorNumbersAndStats();
    });
    textRedoBtn.addEventListener("click", () => {
        editorDoc.redo();
        updateEditorNumbersAndStats();
    });
    joinLinesBtn.addEventListener("click", () => {
        editorDoc.joinLines();
        updateEditorNumbersAndStats();
    });
    findToggleBtn.addEventListener("click", () => {
        findVisible = !findVisible;
        findBar.classList.toggle("is-hidden", !findVisible);
        findToggleBtn.classList.toggle("is-active", findVisible);
        if (findVisible) {
            findInput.focus();
            updateFindCount();
        }
    });
    findInput.addEventListener("input", () => {
        findMatchIndex = 0;
        updateFindCount();
    });
    regexBtn.addEventListener("click", () => {
        findRegex = !findRegex;
        regexBtn.classList.toggle("is-active", findRegex);
        findMatchIndex = 0;
        updateFindCount();
    });
    findNextBtn.addEventListener("click", () => {
        const matches = editorDoc.findMatches(findInput.value, findRegex);
        if (matches.length === 0) return;
        const target = matches[findMatchIndex % matches.length];
        findMatchIndex += 1;
        editorTextarea.focus();
        editorTextarea.setSelectionRange(target.start, target.end);
        updateFindCount();
    });
    replaceAllBtn.addEventListener("click", () => {
        editorDoc.replaceAll(findInput.value, replaceInput.value, findRegex);
        updateEditorNumbersAndStats();
    });
    copyEditorBtn.addEventListener("click", async () => {
        if (!editorTextarea.value) return;
        await copyTextToClipboard(editorTextarea.value);
        setButtonLabel(copyEditorBtn, tr("editor.copied"));
        setTimeout(
            () => setButtonLabel(copyEditorBtn, tr("editor.copy")),
            1200,
        );
    });
    downloadTextBtn.addEventListener("click", () => {
        const blob = new Blob([editorTextarea.value], {
            type: "text/plain;charset=utf-8",
        });
        downloadBlob(blob, `esearch-text-${Date.now()}.txt`);
    });
    saveClippingBtn.addEventListener("click", () => {
        const src = editorTextarea.value.trim();
        const res = lastAiText.trim();
        if (!src && !res) {
            setStatus(aiStatusEl, tr("clippings.nothingToSave"), false);
            return;
        }
        clippings.save({
            mode: activeMode,
            sourceText: src,
            resultText: res,
            ...(activeMode === "translate"
                ? { targetLang: targetLangSelect.value }
                : {}),
        });
        setButtonLabel(saveClippingBtn, tr("clippings.saved"));
        setTimeout(
            () => setButtonLabel(saveClippingBtn, tr("clippings.save")),
            1200,
        );
        renderClippingsList();
    });

    aiRunBtn.addEventListener("click", () => void handleRunAi(false));
    aiCancelBtn.addEventListener("click", () => {
        aiAbortController?.abort();
    });
    promptInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void handleRunAi(false);
        }
    });
    aiCopyBtn.addEventListener("click", async () => {
        if (!lastAiText) return;
        await copyTextToClipboard(lastAiText);
        setButtonLabel(aiCopyBtn, tr("editor.copied"));
        setTimeout(() => setButtonLabel(aiCopyBtn, tr("editor.copy")), 1200);
    });
    aiReplaceBtn.addEventListener("click", () => {
        if (!lastAiText) return;
        editorDoc.setText(lastAiText);
        updateEditorNumbersAndStats();
    });
    aiAppendBtn.addEventListener("click", () => {
        if (!lastAiText) return;
        const current = editorDoc.getText();
        const next = current ? `${current}\n\n${lastAiText}` : lastAiText;
        editorDoc.setText(next);
        updateEditorNumbersAndStats();
    });
    backTranslateBtn.addEventListener("click", () => void handleRunAi(true));

    clippingsBtn.addEventListener("click", () => {
        renderClippingsList();
        drawerBackdrop.classList.remove("is-hidden");
    });
    closeDrawerBtn.addEventListener("click", () => {
        drawerBackdrop.classList.add("is-hidden");
    });
    drawerBackdrop.addEventListener("click", (e) => {
        if (e.target === drawerBackdrop) {
            drawerBackdrop.classList.add("is-hidden");
        }
    });
    drawerSearchInput.addEventListener("input", () => renderClippingsList());
    exportClippingsBtn.addEventListener("click", () => {
        const blob = new Blob([clippings.exportJson()], {
            type: "application/json;charset=utf-8",
        });
        downloadBlob(blob, `esearch-clippings-${Date.now()}.json`);
    });

    langBtn.addEventListener("click", () => {
        setLocale(getLocale() === "zh-HANS" ? "en" : "zh-HANS");
        applyLocaleLabels();
    });

    const onWindowPaste = (e: ClipboardEvent) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const item of items) {
            if (item.type.startsWith("image/")) {
                const file = item.getAsFile();
                if (file) {
                    e.preventDefault();
                    void handleLoadFile(file);
                    return;
                }
            }
        }
    };

    const onWindowKeydown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        const isTyping =
            target?.tagName === "TEXTAREA" || target?.tagName === "INPUT";
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
            e.preventDefault();
            findVisible = true;
            findBar.classList.remove("is-hidden");
            findToggleBtn.classList.add("is-active");
            findInput.focus();
            updateFindCount();
            return;
        }
        if (!isTyping && (e.key === "Delete" || e.key === "Backspace")) {
            canvas.deleteSelected();
        }
    };

    window.addEventListener("paste", onWindowPaste);
    window.addEventListener("keydown", onWindowKeydown);

    // Passive lifecycle listener ONLY — never prompts on mount, never wipes user drafts on transient disconnects.
    const detachLifecycle = bridge.attachPassiveLifecycle({
        onSessionInvalidated: () => {
            aiAbortController?.abort();
            ocrAbortController?.abort();
        },
    });

    applyLocaleLabels();

    return {
        bridge,
        clippings,
        editorDoc,
        canvas,
        dispose() {
            detachLifecycle();
            aiAbortController?.abort();
            ocrAbortController?.abort();
            window.removeEventListener("paste", onWindowPaste);
            window.removeEventListener("keydown", onWindowKeydown);
            canvas.dispose();
        },
    };
}

function setButtonLabel(btn: HTMLButtonElement, text: string): void {
    const span = btn.querySelector("span");
    if (span) {
        span.textContent = text;
    } else if (!btn.querySelector("img")) {
        btn.textContent = text;
    }
}

async function copyTextToClipboard(text: string): Promise<void> {
    if (navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return;
        } catch {
            // Fall back to execCommand copy below.
        }
    }
    const tmp = document.createElement("textarea");
    tmp.value = text;
    tmp.style.position = "fixed";
    tmp.style.opacity = "0";
    document.body.append(tmp);
    tmp.select();
    try {
        document.execCommand("copy");
    } finally {
        tmp.remove();
    }
}

function downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
