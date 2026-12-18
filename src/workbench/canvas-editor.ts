import type { NimiDocumentOcr } from "@nimiplatform/sdk/app";
import {
    Canvas,
    Circle,
    Ellipse,
    type FabricObject,
    FabricText,
    Group,
    IText,
    Line,
    PencilBrush,
    Rect,
    Triangle,
} from "fabric";

export type AnnotationTool =
    | "select"
    | "draw"
    | "arrow"
    | "rect"
    | "circle"
    | "text"
    | "number"
    | "mosaic";

export type ExportFormat = "png" | "jpeg" | "webp";

export interface CanvasStateSnapshot {
    readonly hasImage: boolean;
    readonly width: number;
    readonly height: number;
    readonly annotationCount: number;
    readonly frameEnabled: boolean;
    readonly ocrWordCount: number;
    readonly showOcrBoxes: boolean;
}

export class ESearchCanvasEditor {
    private readonly stageEl: HTMLElement;
    private readonly baseCanvas: HTMLCanvasElement;
    private readonly fabricHost: HTMLCanvasElement;
    private readonly ocrLayer: HTMLDivElement;
    private fabricCanvas: Canvas | null = null;
    private sourceCanvas: HTMLCanvasElement | null = null;
    private imageWidth = 0;
    private imageHeight = 0;
    private displayScale = 1;
    private imageVersion = 0;
    private frameEnabled = false;

    private activeTool: AnnotationTool = "select";
    private strokeColor = "#e5484d";
    private strokeWidth = 3;
    private stepCounter = 1;

    private isDrawingShape = false;
    private startX = 0;
    private startY = 0;
    private draftObject: FabricObject | null = null;
    private historyStack: string[] = [];
    private isRestoringHistory = false;

    private currentOcr: NimiDocumentOcr | null = null;
    private showOcrBoxes = true;
    private readonly onStateChange: (snapshot: CanvasStateSnapshot) => void;
    private readonly onWordClick?: (word: string) => void;
    private resizeObserver: ResizeObserver | null = null;

    constructor(
        stageEl: HTMLElement,
        options: {
            onStateChange: (snapshot: CanvasStateSnapshot) => void;
            onWordClick?: (word: string) => void;
        },
    ) {
        this.stageEl = stageEl;
        this.onStateChange = options.onStateChange;
        this.onWordClick = options.onWordClick;

        this.baseCanvas = document.createElement("canvas");
        this.baseCanvas.className = "es-canvas-base";

        this.fabricHost = document.createElement("canvas");
        this.fabricHost.className = "es-canvas-fabric";

        this.ocrLayer = document.createElement("div");
        this.ocrLayer.className = "es-ocr-overlay";

        const wrapper = document.createElement("div");
        wrapper.className = "es-canvas-stack";
        wrapper.append(this.baseCanvas, this.fabricHost, this.ocrLayer);
        this.stageEl.append(wrapper);

        this.initFabric();
        if (typeof ResizeObserver !== "undefined") {
            this.resizeObserver = new ResizeObserver(() => {
                if (this.sourceCanvas) {
                    this.fitToContainer();
                }
            });
            this.resizeObserver.observe(this.stageEl);
        }
    }

    private initFabric(): void {
        try {
            const ctx = this.fabricHost.getContext("2d");
            if (!ctx) return;
        } catch {
            return;
        }

        const fc = new Canvas(this.fabricHost, {
            selection: true,
            preserveObjectStacking: true,
            width: 640,
            height: 360,
        });
        const brush = new PencilBrush(fc);
        brush.color = this.strokeColor;
        brush.width = this.strokeWidth;
        fc.freeDrawingBrush = brush;

        fc.on("path:created", () => {
            this.pushHistory();
            this.emitState();
        });

        fc.on("object:modified", () => {
            this.pushHistory();
            this.emitState();
        });

        fc.on("mouse:down", (opt) => {
            if (this.activeTool === "select" || this.activeTool === "draw") {
                return;
            }
            const pt = fc.getScenePoint(opt.e);
            this.startX = pt.x;
            this.startY = pt.y;

            if (this.activeTool === "text") {
                const label = new IText("Note", {
                    left: pt.x,
                    top: pt.y,
                    fill: this.strokeColor,
                    fontSize: Math.max(16, this.strokeWidth * 5),
                    fontFamily: "system-ui, sans-serif",
                    fontWeight: "600",
                });
                fc.add(label);
                fc.setActiveObject(label);
                label.enterEditing();
                this.pushHistory();
                this.setTool("select");
                this.emitState();
                return;
            }

            if (this.activeTool === "number") {
                const badge = this.createStepBadge(
                    pt.x,
                    pt.y,
                    this.stepCounter++,
                );
                fc.add(badge);
                fc.setActiveObject(badge);
                this.pushHistory();
                this.emitState();
                return;
            }

            this.isDrawingShape = true;
            if (this.activeTool === "rect") {
                this.draftObject = new Rect({
                    left: pt.x,
                    top: pt.y,
                    width: 1,
                    height: 1,
                    fill: "transparent",
                    stroke: this.strokeColor,
                    strokeWidth: this.strokeWidth,
                    rx: 4,
                    ry: 4,
                    selectable: false,
                });
            } else if (this.activeTool === "circle") {
                this.draftObject = new Ellipse({
                    left: pt.x,
                    top: pt.y,
                    rx: 1,
                    ry: 1,
                    fill: "transparent",
                    stroke: this.strokeColor,
                    strokeWidth: this.strokeWidth,
                    selectable: false,
                });
            } else if (this.activeTool === "mosaic") {
                this.draftObject = new Rect({
                    left: pt.x,
                    top: pt.y,
                    width: 1,
                    height: 1,
                    fill: "rgba(30, 34, 42, 0.92)",
                    stroke: "rgba(255,255,255,0.22)",
                    strokeWidth: 1,
                    rx: 3,
                    ry: 3,
                    selectable: false,
                });
            } else if (this.activeTool === "arrow") {
                this.draftObject = new Line([pt.x, pt.y, pt.x + 1, pt.y + 1], {
                    stroke: this.strokeColor,
                    strokeWidth: this.strokeWidth,
                    strokeLineCap: "round",
                    selectable: false,
                });
            }
            if (this.draftObject) {
                fc.add(this.draftObject);
            }
        });

        fc.on("mouse:move", (opt) => {
            if (!this.isDrawingShape || !this.draftObject) return;
            const pt = fc.getScenePoint(opt.e);
            if (this.activeTool === "rect" || this.activeTool === "mosaic") {
                const left = Math.min(this.startX, pt.x);
                const top = Math.min(this.startY, pt.y);
                this.draftObject.set({
                    left,
                    top,
                    width: Math.max(2, Math.abs(pt.x - this.startX)),
                    height: Math.max(2, Math.abs(pt.y - this.startY)),
                });
            } else if (this.activeTool === "circle") {
                const left = Math.min(this.startX, pt.x);
                const top = Math.min(this.startY, pt.y);
                (this.draftObject as Ellipse).set({
                    left,
                    top,
                    rx: Math.max(2, Math.abs(pt.x - this.startX) / 2),
                    ry: Math.max(2, Math.abs(pt.y - this.startY) / 2),
                });
            } else if (this.activeTool === "arrow") {
                (this.draftObject as Line).set({ x2: pt.x, y2: pt.y });
            }
            fc.requestRenderAll();
        });

        fc.on("mouse:up", (opt) => {
            if (!this.isDrawingShape || !this.draftObject) return;
            this.isDrawingShape = false;
            const pt = fc.getScenePoint(opt.e);

            if (this.activeTool === "arrow") {
                fc.remove(this.draftObject);
                const dx = pt.x - this.startX;
                const dy = pt.y - this.startY;
                if (Math.hypot(dx, dy) > 8) {
                    const arrow = this.createArrowGroup(
                        this.startX,
                        this.startY,
                        pt.x,
                        pt.y,
                    );
                    fc.add(arrow);
                }
            } else {
                this.draftObject.set({ selectable: true });
                this.draftObject.setCoords();
            }
            this.draftObject = null;
            this.pushHistory();
            this.emitState();
        });

        this.fabricCanvas = fc;
        this.pushHistory();
    }

    private createStepBadge(x: number, y: number, num: number): Group {
        const radius = 13;
        const circle = new Circle({
            radius,
            fill: this.strokeColor,
            originX: "center",
            originY: "center",
        });
        const label = new FabricText(String(num), {
            fontSize: 13,
            fontWeight: "700",
            fontFamily: "system-ui, sans-serif",
            fill: "#ffffff",
            originX: "center",
            originY: "center",
        });
        return new Group([circle, label], {
            left: x - radius,
            top: y - radius,
        });
    }

    private createArrowGroup(
        x1: number,
        y1: number,
        x2: number,
        y2: number,
    ): Group {
        const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI + 90;
        const line = new Line([x1, y1, x2, y2], {
            stroke: this.strokeColor,
            strokeWidth: this.strokeWidth,
            strokeLineCap: "round",
        });
        const headSize = Math.max(12, this.strokeWidth * 4);
        const head = new Triangle({
            left: x2,
            top: y2,
            width: headSize,
            height: headSize,
            fill: this.strokeColor,
            angle,
            originX: "center",
            originY: "center",
        });
        return new Group([line, head]);
    }

    setTool(tool: AnnotationTool): void {
        this.activeTool = tool;
        if (!this.fabricCanvas) return;
        this.fabricCanvas.isDrawingMode = tool === "draw";
        this.fabricCanvas.selection = tool === "select";
        this.fabricCanvas.defaultCursor =
            tool === "select" ? "default" : "crosshair";
        if (this.fabricCanvas.freeDrawingBrush) {
            this.fabricCanvas.freeDrawingBrush.color = this.strokeColor;
            this.fabricCanvas.freeDrawingBrush.width = this.strokeWidth;
        }
    }

    setStrokeColor(color: string): void {
        this.strokeColor = color;
        if (this.fabricCanvas?.freeDrawingBrush) {
            this.fabricCanvas.freeDrawingBrush.color = color;
        }
    }

    setStrokeWidth(width: number): void {
        this.strokeWidth = Math.max(1, Math.min(24, width));
        if (this.fabricCanvas?.freeDrawingBrush) {
            this.fabricCanvas.freeDrawingBrush.width = this.strokeWidth;
        }
    }

    deleteSelected(): void {
        if (!this.fabricCanvas) return;
        const active = this.fabricCanvas.getActiveObjects();
        if (active.length === 0) return;
        for (const obj of active) {
            this.fabricCanvas.remove(obj);
        }
        this.fabricCanvas.discardActiveObject();
        this.fabricCanvas.requestRenderAll();
        this.pushHistory();
        this.emitState();
    }

    async undo(): Promise<void> {
        if (!this.fabricCanvas || this.historyStack.length <= 1) return;
        this.historyStack.pop();
        const prev = this.historyStack.at(-1);
        if (!prev) return;
        this.isRestoringHistory = true;
        try {
            await this.fabricCanvas.loadFromJSON(JSON.parse(prev));
            this.fabricCanvas.requestRenderAll();
        } finally {
            this.isRestoringHistory = false;
            this.emitState();
        }
    }

    clearAnnotations(): void {
        if (!this.fabricCanvas) return;
        this.fabricCanvas.clear();
        this.stepCounter = 1;
        this.pushHistory();
        this.emitState();
    }

    async loadDataUrl(dataUrl: string): Promise<void> {
        const img = new Image();
        img.decoding = "async";
        await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error("Failed to decode image"));
            img.src = dataUrl;
        });
        const offscreen = document.createElement("canvas");
        offscreen.width = img.naturalWidth || img.width || 800;
        offscreen.height = img.naturalHeight || img.height || 500;
        const ctx = offscreen.getContext("2d");
        ctx?.drawImage(img, 0, 0);
        this.applySourceCanvas(offscreen);
    }

    async loadBlob(blob: Blob): Promise<void> {
        const dataUrl = await blobToDataUrl(blob);
        await this.loadDataUrl(dataUrl);
    }

    loadSyntheticCanvas(canvas: HTMLCanvasElement): void {
        this.applySourceCanvas(canvas);
    }

    rotate90(): void {
        if (!this.sourceCanvas) return;
        const next = document.createElement("canvas");
        next.width = this.sourceCanvas.height;
        next.height = this.sourceCanvas.width;
        const ctx = next.getContext("2d");
        if (ctx) {
            ctx.translate(next.width / 2, next.height / 2);
            ctx.rotate(Math.PI / 2);
            ctx.drawImage(
                this.sourceCanvas,
                -this.sourceCanvas.width / 2,
                -this.sourceCanvas.height / 2,
            );
        }
        this.applySourceCanvas(next);
    }

    flipHorizontal(): void {
        if (!this.sourceCanvas) return;
        const next = document.createElement("canvas");
        next.width = this.sourceCanvas.width;
        next.height = this.sourceCanvas.height;
        const ctx = next.getContext("2d");
        if (ctx) {
            ctx.translate(next.width, 0);
            ctx.scale(-1, 1);
            ctx.drawImage(this.sourceCanvas, 0, 0);
        }
        this.applySourceCanvas(next);
    }

    toggleFrame(): boolean {
        this.frameEnabled = !this.frameEnabled;
        if (this.sourceCanvas) {
            this.renderBaseCanvas();
        }
        this.emitState();
        return this.frameEnabled;
    }

    setOcrResult(ocr: NimiDocumentOcr | null): void {
        this.currentOcr = ocr;
        this.renderOcrBoxes();
        this.emitState();
    }

    toggleOcrBoxes(): boolean {
        this.showOcrBoxes = !this.showOcrBoxes;
        this.renderOcrBoxes();
        this.emitState();
        return this.showOcrBoxes;
    }

    hasImage(): boolean {
        return this.sourceCanvas !== null;
    }

    getImageKey(): string {
        const annotations = this.fabricCanvas?.getObjects().length ?? 0;
        return `img-v${this.imageVersion}-f${this.frameEnabled ? 1 : 0}-a${annotations}`;
    }

    async exportPngBytes(): Promise<Uint8Array | null> {
        const blob = await this.exportBlob("png", 1);
        if (!blob) return null;
        if (typeof blob.arrayBuffer === "function") {
            return new Uint8Array(await blob.arrayBuffer());
        }
        return await blobToUint8Array(blob);
    }

    async exportBlob(
        format: ExportFormat = "png",
        quality = 0.92,
    ): Promise<Blob | null> {
        if (!this.sourceCanvas) return null;
        const composite = this.renderCompositeCanvas();
        const mime =
            format === "jpeg"
                ? "image/jpeg"
                : format === "webp"
                  ? "image/webp"
                  : "image/png";
        return await new Promise<Blob | null>((resolve) => {
            if (typeof composite.toBlob !== "function") {
                resolve(null);
                return;
            }
            composite.toBlob((blob) => resolve(blob), mime, quality);
        });
    }

    dispose(): void {
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        if (this.fabricCanvas) {
            void this.fabricCanvas.dispose();
            this.fabricCanvas = null;
        }
    }

    private applySourceCanvas(canvas: HTMLCanvasElement): void {
        this.sourceCanvas = canvas;
        this.imageWidth = canvas.width;
        this.imageHeight = canvas.height;
        this.imageVersion += 1;
        this.currentOcr = null;
        if (this.fabricCanvas) {
            this.fabricCanvas.clear();
            this.stepCounter = 1;
            this.historyStack = [];
            this.pushHistory();
        }
        this.fitToContainer();
        this.renderOcrBoxes();
        this.emitState();
    }

    private fitToContainer(): void {
        if (!this.sourceCanvas) return;
        const pad = this.frameEnabled ? 36 : 0;
        const logicalW = this.imageWidth + pad * 2;
        const logicalH = this.imageHeight + pad * 2;
        const rect = this.stageEl.getBoundingClientRect();
        const availW = Math.max(320, rect.width - 24);
        const availH = Math.max(240, rect.height - 24);
        const scale = Math.min(1, availW / logicalW, availH / logicalH);
        this.displayScale = scale;

        const dispW = Math.max(1, Math.round(logicalW * scale));
        const dispH = Math.max(1, Math.round(logicalH * scale));

        this.baseCanvas.width = dispW;
        this.baseCanvas.height = dispH;
        this.baseCanvas.style.width = `${dispW}px`;
        this.baseCanvas.style.height = `${dispH}px`;

        this.ocrLayer.style.width = `${dispW}px`;
        this.ocrLayer.style.height = `${dispH}px`;

        if (this.fabricCanvas) {
            this.fabricCanvas.setDimensions({ width: dispW, height: dispH });
            this.fabricCanvas.requestRenderAll();
        }

        this.renderBaseCanvas();
        this.renderOcrBoxes();
    }

    private renderBaseCanvas(): void {
        if (!this.sourceCanvas) return;
        const ctx = this.baseCanvas.getContext("2d");
        if (!ctx) return;

        const w = this.baseCanvas.width;
        const h = this.baseCanvas.height;
        ctx.clearRect(0, 0, w, h);

        if (this.frameEnabled) {
            const grad = ctx.createLinearGradient(0, 0, w, h);
            grad.addColorStop(0, "#1f2937");
            grad.addColorStop(1, "#3b82f6");
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, w, h);

            const pad = Math.round(36 * this.displayScale);
            const imgW = Math.max(1, w - pad * 2);
            const imgH = Math.max(1, h - pad * 2);
            ctx.save();
            ctx.shadowColor = "rgba(0, 0, 0, 0.32)";
            ctx.shadowBlur = 18;
            ctx.shadowOffsetY = 8;
            roundRectPath(ctx, pad, pad, imgW, imgH, 10);
            ctx.fillStyle = "#ffffff";
            ctx.fill();
            ctx.restore();

            ctx.save();
            roundRectPath(ctx, pad, pad, imgW, imgH, 10);
            ctx.clip();
            ctx.drawImage(this.sourceCanvas, pad, pad, imgW, imgH);
            ctx.restore();
        } else {
            ctx.drawImage(this.sourceCanvas, 0, 0, w, h);
        }
    }

    private renderCompositeCanvas(): HTMLCanvasElement {
        const out = document.createElement("canvas");
        if (!this.sourceCanvas) return out;
        const pad = this.frameEnabled ? 36 : 0;
        out.width = this.imageWidth + pad * 2;
        out.height = this.imageHeight + pad * 2;
        const ctx = out.getContext("2d");
        if (!ctx) return out;

        if (this.frameEnabled) {
            const grad = ctx.createLinearGradient(0, 0, out.width, out.height);
            grad.addColorStop(0, "#1f2937");
            grad.addColorStop(1, "#3b82f6");
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, out.width, out.height);
            ctx.save();
            roundRectPath(ctx, pad, pad, this.imageWidth, this.imageHeight, 12);
            ctx.clip();
            ctx.drawImage(this.sourceCanvas, pad, pad);
            ctx.restore();
        } else {
            ctx.drawImage(this.sourceCanvas, 0, 0);
        }

        if (this.fabricCanvas) {
            const fabricEl = this.fabricCanvas.toCanvasElement(
                1 / Math.max(0.05, this.displayScale),
            );
            ctx.drawImage(fabricEl, 0, 0, out.width, out.height);
        }
        return out;
    }

    private renderOcrBoxes(): void {
        this.ocrLayer.replaceChildren();
        if (
            !this.currentOcr ||
            !this.showOcrBoxes ||
            this.currentOcr.words.length === 0 ||
            !this.sourceCanvas
        ) {
            this.ocrLayer.style.pointerEvents = "none";
            return;
        }
        const srcW = this.currentOcr.width || this.imageWidth;
        const srcH = this.currentOcr.height || this.imageHeight;
        if (srcW <= 0 || srcH <= 0) return;

        const padPx = this.frameEnabled
            ? Math.round(36 * this.displayScale)
            : 0;
        const imgDispW = this.baseCanvas.width - padPx * 2;
        const imgDispH = this.baseCanvas.height - padPx * 2;

        for (const word of this.currentOcr.words) {
            const box = document.createElement("button");
            box.type = "button";
            box.className = "es-ocr-word-box";
            box.title = word.text;
            box.setAttribute("aria-label", word.text);
            const left = padPx + (word.box.x1 / srcW) * imgDispW;
            const top = padPx + (word.box.y1 / srcH) * imgDispH;
            const width = Math.max(
                6,
                ((word.box.x2 - word.box.x1) / srcW) * imgDispW,
            );
            const height = Math.max(
                6,
                ((word.box.y2 - word.box.y1) / srcH) * imgDispH,
            );
            box.style.left = `${left}px`;
            box.style.top = `${top}px`;
            box.style.width = `${width}px`;
            box.style.height = `${height}px`;
            box.addEventListener("click", (e) => {
                e.stopPropagation();
                this.onWordClick?.(word.text);
            });
            this.ocrLayer.append(box);
        }
    }

    private pushHistory(): void {
        if (!this.fabricCanvas || this.isRestoringHistory) return;
        const json = JSON.stringify(this.fabricCanvas.toJSON());
        if (this.historyStack.at(-1) === json) return;
        this.historyStack.push(json);
        if (this.historyStack.length > 40) {
            this.historyStack.shift();
        }
    }

    private emitState(): void {
        this.onStateChange({
            hasImage: this.sourceCanvas !== null,
            width: this.imageWidth,
            height: this.imageHeight,
            annotationCount: this.fabricCanvas?.getObjects().length ?? 0,
            frameEnabled: this.frameEnabled,
            ocrWordCount: this.currentOcr?.words.length ?? 0,
            showOcrBoxes: this.showOcrBoxes,
        });
    }
}

export async function captureScreenFrame(): Promise<HTMLCanvasElement> {
    if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getDisplayMedia
    ) {
        throw new Error("SCREEN_CAPTURE_UNSUPPORTED");
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: "never" } as MediaTrackConstraints,
        audio: false,
    });
    try {
        const video = document.createElement("video");
        video.srcObject = stream;
        video.muted = true;
        await video.play();
        await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve()),
        );
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 720;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
        return canvas;
    } finally {
        for (const track of stream.getTracks()) {
            track.stop();
        }
    }
}

export function createSampleCaptureCanvas(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 560;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    // Dark IDE-like card background
    ctx.fillStyle = "#11161f";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Window header
    ctx.fillStyle = "#1b2332";
    ctx.fillRect(0, 0, canvas.width, 48);
    for (const [idx, color] of ["#ef4444", "#f59e0b", "#22c55e"].entries()) {
        ctx.beginPath();
        ctx.arc(28 + idx * 22, 24, 6, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    }
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(
        "eSearch Capture Sample — Release Checklist & Snippet",
        110,
        29,
    );

    // Content card
    ctx.fillStyle = "#172030";
    roundRectPath(ctx, 36, 74, 888, 450, 14);
    ctx.fill();
    ctx.strokeStyle = "#2b3952";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 24px system-ui, -apple-system, sans-serif";
    ctx.fillText("Quarterly Sync Notes · 跨团队发布清单", 64, 126);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "400 17px system-ui, -apple-system, sans-serif";
    ctx.fillText(
        "1. Verify offline canvas annotation exports crisp PNG & WebP snapshots.",
        64,
        172,
    );
    ctx.fillText(
        "2. Run Document OCR on multilingual screenshots to extract editable text.",
        64,
        208,
    );
    ctx.fillText(
        "3. Stream AI translations and code explanations with instant cancel.",
        64,
        244,
    );

    // Code block
    ctx.fillStyle = "#0b1018";
    roundRectPath(ctx, 64, 276, 832, 168, 10);
    ctx.fill();
    ctx.strokeStyle = "#243045";
    ctx.stroke();

    ctx.font = "500 16px Consolas, Monaco, monospace";
    const lines = [
        "export async function translateSnippet(text: string, targetLang: string) {",
        "  const response = await runtime.ai.text.streamTurn({",
        '    selection: { slotId: "translator" },',
        '    messages: [{ role: "user", text: `Translate to ${targetLang}: ${text}` }],',
        "  });",
        "  return response;",
        "}",
    ];
    lines.forEach((line, index) => {
        ctx.fillStyle = index === 0 || index === 6 ? "#38bdf8" : "#e2e8f0";
        ctx.fillText(line, 86, 310 + index * 21);
    });

    ctx.fillStyle = "#64748b";
    ctx.font = "400 14px system-ui, -apple-system, sans-serif";
    ctx.fillText(
        "Tip: Draw annotations on this capture, run OCR, or translate selected text.",
        64,
        490,
    );

    return canvas;
}

function roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

function blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("Failed to read image blob"));
        reader.readAsDataURL(blob);
    });
}

function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            if (reader.result instanceof ArrayBuffer) {
                resolve(new Uint8Array(reader.result));
            } else {
                reject(new Error("Failed to decode blob bytes"));
            }
        };
        reader.onerror = () => reject(new Error("Failed to read blob bytes"));
        reader.readAsArrayBuffer(blob);
    });
}
