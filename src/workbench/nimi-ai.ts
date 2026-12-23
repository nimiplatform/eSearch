import {
    getNimiShell,
    isNimiConnectionRequiredResult,
    type NimiAppScope,
    type NimiAppSessionSnapshot,
    type NimiRequireRuntimeOptions,
    type NimiRequireRuntimeResult,
    type NimiShellElement,
    requireNimiRuntime,
    waitForNimiShell,
} from "@nimiplatform/app-shell";
import type {
    NimiDocumentOcr,
    NimiLocalAppTextMessage,
    NimiLocalAppTextPart,
    NimiLocalAppTextTurnEvent,
} from "@nimiplatform/sdk/app";

export type AiAssistMode =
    | "translate"
    | "clean"
    | "explain"
    | "summarize"
    | "ask";

export type TargetLanguageOption = {
    readonly code: string;
    readonly label: string;
    readonly promptName: string;
};

export const TARGET_LANGUAGES: readonly TargetLanguageOption[] = [
    { code: "zh-Hans", label: "简体中文", promptName: "Simplified Chinese" },
    { code: "en", label: "English", promptName: "English" },
    { code: "ja", label: "日本語", promptName: "Japanese" },
    { code: "ko", label: "한국어", promptName: "Korean" },
    { code: "fr", label: "Français", promptName: "French" },
    { code: "de", label: "Deutsch", promptName: "German" },
    { code: "es", label: "Español", promptName: "Spanish" },
    { code: "ru", label: "Русский", promptName: "Russian" },
    { code: "zh-Hant", label: "繁體中文", promptName: "Traditional Chinese" },
];

export const OCR_LANGUAGE_PRESETS = [
    { value: "zh,en", label: "中文 + English", languages: ["zh", "en"] },
    { value: "en", label: "English", languages: ["en"] },
    { value: "zh", label: "中文", languages: ["zh"] },
    { value: "ja,en", label: "日本語 + English", languages: ["ja", "en"] },
    { value: "ko,en", label: "한국어 + English", languages: ["ko", "en"] },
    { value: "auto", label: "Auto", languages: [] as string[] },
] as const;

export interface NimiRuntimeDeps {
    readonly requireRuntime?: (
        options?: NimiRequireRuntimeOptions,
    ) => Promise<NimiRequireRuntimeResult>;
    readonly getShell?: () => NimiShellElement | null;
    readonly waitForShell?: () => Promise<NimiShellElement>;
}

export interface TextAssistInput {
    readonly mode: AiAssistMode;
    readonly text: string;
    readonly targetLang: string;
    readonly customPrompt?: string;
    readonly backTranslate?: boolean;
    readonly sourceLangHint?: string;
    readonly imagePngBytes?: Uint8Array | null;
    readonly imageKey?: string | null;
    readonly signal?: AbortSignal;
    readonly onDelta?: (chunk: string, accumulated: string) => void;
    readonly onStatus?: (status: string) => void;
}

export type TextAssistResult =
    | { readonly status: "completed"; readonly text: string }
    | { readonly status: "cancelled"; readonly partialText: string }
    | { readonly status: "connection-required" }
    | {
          readonly status: "failed";
          readonly message: string;
          readonly partialText: string;
      };

export interface DocumentOcrInput {
    readonly imagePngBytes: Uint8Array;
    readonly imageKey: string;
    readonly languages: readonly string[];
    readonly signal?: AbortSignal;
    readonly onProgress?: (percent: number, stage: string) => void;
}

export type DocumentOcrResult =
    | {
          readonly status: "completed";
          readonly text: string;
          readonly documentOcr: NimiDocumentOcr;
          readonly wordCount: number;
      }
    | { readonly status: "cancelled" }
    | { readonly status: "connection-required" }
    | { readonly status: "failed"; readonly message: string };

export interface NimiLifecycleCallbacks {
    readonly onSessionInvalidated: () => void;
}

export class ESearchNimiBridge {
    private readonly requireRuntimeFn: (
        options?: NimiRequireRuntimeOptions,
    ) => Promise<NimiRequireRuntimeResult>;
    private readonly getShellFn: () => NimiShellElement | null;
    private readonly waitForShellFn: () => Promise<NimiShellElement>;
    private readonly artifactCache = new Map<string, string>();
    private cachedViewKey: string | null = null;
    private activeViewKey: string | null = null;
    private readonly activeCancels = new Set<() => void>();

    constructor(deps: NimiRuntimeDeps = {}) {
        this.requireRuntimeFn = deps.requireRuntime ?? requireNimiRuntime;
        this.getShellFn = deps.getShell ?? (() => getNimiShell());
        this.waitForShellFn =
            deps.waitForShell ?? (() => waitForNimiShell({ timeoutMs: 8000 }));
    }

    /**
     * Passively tracks App Shell 0.28.0 session snapshots via `snapshot.revoked`
     * and `snapshot.view?.viewKey`. Never invokes requireNimiRuntime() on startup,
     * never treats `snapshot.view === null` alone as revocation, and preserves
     * active work/cache across same-view transient disconnects.
     */
    attachPassiveLifecycle(callbacks?: NimiLifecycleCallbacks): () => void {
        let disposed = false;
        let boundShell: NimiShellElement | null = null;

        const clearSessionCacheAndAbort = () => {
            this.abortAllActive();
            this.clearArtifactCache();
            callbacks?.onSessionInvalidated();
        };

        const applySnapshot = (snapshot: NimiAppSessionSnapshot) => {
            const nextViewKey = snapshot.view?.viewKey ?? null;

            if (snapshot.revoked) {
                this.activeViewKey = null;
                clearSessionCacheAndAbort();
                return;
            }

            if (
                this.activeViewKey !== null &&
                nextViewKey !== this.activeViewKey
            ) {
                if (nextViewKey !== null) {
                    // Account or view switch (A -> B): stop old work and isolate cache.
                    this.activeViewKey = nextViewKey;
                    clearSessionCacheAndAbort();
                    return;
                }
                // `snapshot.view === null` is NOT revocation by itself.
                // Only invalidate when transitioning to an explicit signed-out state.
                if (snapshot.identity.status === "signed-out") {
                    this.activeViewKey = null;
                    clearSessionCacheAndAbort();
                }
                return;
            }

            if (this.activeViewKey === null && nextViewKey !== null) {
                this.activeViewKey = nextViewKey;
            }
        };

        const onStateChange = (event: Event) => {
            const snapshot = (
                event as CustomEvent<{ snapshot?: NimiAppSessionSnapshot }>
            ).detail?.snapshot;
            if (snapshot) {
                applySnapshot(snapshot);
            }
        };

        const onReady = (event: Event) => {
            const snapshot =
                (event as CustomEvent<{ snapshot?: NimiAppSessionSnapshot }>)
                    .detail?.snapshot ?? boundShell?.snapshot;
            if (snapshot) {
                applySnapshot(snapshot);
            }
        };

        const bind = (shell: NimiShellElement) => {
            if (disposed || boundShell === shell) return;
            boundShell = shell;
            shell.addEventListener("nimi:state-change", onStateChange);
            shell.addEventListener("nimi:ready", onReady);
            if (shell.snapshot) {
                applySnapshot(shell.snapshot);
            }
        };

        const existing = this.getShellFn();
        if (existing) {
            bind(existing);
        } else {
            void this.waitForShellFn()
                .then((shell) => bind(shell))
                .catch(() => {
                    // Shell not present (e.g., standalone unit test or offline preview).
                });
        }

        return () => {
            disposed = true;
            if (boundShell) {
                boundShell.removeEventListener(
                    "nimi:state-change",
                    onStateChange,
                );
                boundShell.removeEventListener("nimi:ready", onReady);
                boundShell = null;
            }
        };
    }

    abortAllActive(): void {
        const cancels = [...this.activeCancels];
        this.activeCancels.clear();
        for (const cancel of cancels) {
            try {
                cancel();
            } catch {
                // Best-effort abort.
            }
        }
    }

    clearArtifactCache(): void {
        this.artifactCache.clear();
        this.cachedViewKey = null;
    }

    getCachedArtifactCount(): number {
        return this.artifactCache.size;
    }

    async runTextAssist(input: TextAssistInput): Promise<TextAssistResult> {
        const guard = await this.requireRuntimeFn({
            feature: featureLabelForMode(input.mode),
            action: "ai",
            slotId: "translator",
        });
        if (!guard.ok || isNimiConnectionRequiredResult(guard)) {
            return { status: "connection-required" };
        }

        const scope = guard.scope;
        this.syncActiveViewKey(scope.viewKey);
        if (scope.signal.aborted || input.signal?.aborted) {
            return { status: "cancelled", partialText: "" };
        }

        const controller = new AbortController();
        let streamCancel: (() => Promise<void>) | null = null;
        let cancelled = false;

        const invokeStreamCancelOnce = async () => {
            const fn = streamCancel;
            streamCancel = null;
            if (fn) {
                await fn().catch(() => undefined);
            }
        };

        const cancelAll = () => {
            if (cancelled) return;
            cancelled = true;
            controller.abort();
            void invokeStreamCancelOnce();
        };

        this.activeCancels.add(cancelAll);
        const onExternalAbort = () => cancelAll();
        input.signal?.addEventListener("abort", onExternalAbort, {
            once: true,
        });
        scope.signal.addEventListener("abort", onExternalAbort, { once: true });

        let accumulated = "";
        try {
            let imageArtifactId: string | null = null;
            if (input.imagePngBytes && input.imagePngBytes.byteLength > 0) {
                input.onStatus?.("uploading");
                imageArtifactId = await this.ensureImageArtifact(
                    scope,
                    input.imagePngBytes,
                    input.imageKey ?? `img-${input.imagePngBytes.byteLength}`,
                    controller.signal,
                );
                if (cancelled) {
                    return { status: "cancelled", partialText: "" };
                }
            }

            const messages = buildAssistMessages(input, imageArtifactId);
            input.onStatus?.("streaming");
            const stream = await scope.client.ai.text.streamTurn({
                selection: { slotId: "translator" },
                messages,
            });
            streamCancel = () => stream.cancel();

            if (cancelled || scope.signal.aborted) {
                await invokeStreamCancelOnce();
                return { status: "cancelled", partialText: accumulated };
            }

            let terminalReason: "completed" | "failed" | null = null;
            let failureMessage = "";

            for await (const event of stream) {
                if (cancelled || scope.signal.aborted) {
                    await invokeStreamCancelOnce();
                    return { status: "cancelled", partialText: accumulated };
                }
                const handled = handleTextEvent(event, (chunk) => {
                    accumulated += chunk;
                    input.onDelta?.(chunk, accumulated);
                });
                if (handled.terminal === "completed") {
                    terminalReason = "completed";
                    break;
                }
                if (handled.terminal === "failed") {
                    terminalReason = "failed";
                    failureMessage = handled.message;
                    break;
                }
            }

            if (cancelled) {
                return { status: "cancelled", partialText: accumulated };
            }
            if (terminalReason === "failed") {
                return {
                    status: "failed",
                    message: failureMessage,
                    partialText: accumulated,
                };
            }
            if (terminalReason === "completed") {
                return { status: "completed", text: accumulated };
            }
            return {
                status: "failed",
                message: "Model stream ended before completing a response.",
                partialText: accumulated,
            };
        } catch (error) {
            if (cancelled || isAbortLikeError(error)) {
                return { status: "cancelled", partialText: accumulated };
            }
            return {
                status: "failed",
                message: extractErrorMessage(error),
                partialText: accumulated,
            };
        } finally {
            input.signal?.removeEventListener("abort", onExternalAbort);
            scope.signal.removeEventListener("abort", onExternalAbort);
            this.activeCancels.delete(cancelAll);
        }
    }

    async runDocumentOcr(input: DocumentOcrInput): Promise<DocumentOcrResult> {
        const guard = await this.requireRuntimeFn({
            feature: "Document OCR",
            action: "ai",
            slotId: "ocr",
        });
        if (!guard.ok || isNimiConnectionRequiredResult(guard)) {
            return { status: "connection-required" };
        }

        const scope = guard.scope;
        this.syncActiveViewKey(scope.viewKey);
        if (scope.signal.aborted || input.signal?.aborted) {
            return { status: "cancelled" };
        }

        const controller = new AbortController();
        let activeJobId: string | null = null;
        let subCancel: (() => Promise<void>) | null = null;
        let cancelled = false;

        const cancelAll = () => {
            if (cancelled) return;
            cancelled = true;
            controller.abort();
            void subCancel?.().catch(() => undefined);
            if (activeJobId) {
                const jobId = activeJobId;
                void scope.client.ai.scenarioJobs
                    .cancel(jobId, "user_cancelled")
                    .catch(() => undefined);
            }
        };

        this.activeCancels.add(cancelAll);
        const onExternalAbort = () => cancelAll();
        input.signal?.addEventListener("abort", onExternalAbort, {
            once: true,
        });
        scope.signal.addEventListener("abort", onExternalAbort, { once: true });

        try {
            input.onProgress?.(10, "uploading");
            const imageArtifactId = await this.ensureImageArtifact(
                scope,
                input.imagePngBytes,
                input.imageKey,
                controller.signal,
            );
            if (cancelled) return { status: "cancelled" };

            input.onProgress?.(25, "running");
            const submitted = await scope.client.ai.scenarioJobs.submit(
                {
                    type: "document-ocr",
                    imageArtifactId,
                    languages: [...input.languages],
                },
                {
                    selection: { slotId: "ocr" },
                },
            );
            activeJobId = submitted.job.jobId;
            if (cancelled) {
                await scope.client.ai.scenarioJobs
                    .cancel(activeJobId, "user_cancelled")
                    .catch(() => undefined);
                return { status: "cancelled" };
            }

            let finalStatus = submitted.job.status;
            let failureDetail =
                submitted.job.reasonDetail || submitted.job.reasonCode || "";

            if (
                finalStatus === "submitted" ||
                finalStatus === "queued" ||
                finalStatus === "running"
            ) {
                const subscription =
                    await scope.client.ai.scenarioJobs.subscribe(activeJobId);
                subCancel = () => subscription.cancel();

                for await (const event of subscription) {
                    if (cancelled || scope.signal.aborted) {
                        await subscription.cancel().catch(() => undefined);
                        return { status: "cancelled" };
                    }
                    finalStatus = event.job.status;
                    if (
                        typeof event.job.progressPercent === "number" &&
                        event.job.progressPercent > 0
                    ) {
                        input.onProgress?.(
                            Math.min(
                                95,
                                Math.max(25, event.job.progressPercent),
                            ),
                            "running",
                        );
                    }
                    if (
                        event.eventType === "completed" ||
                        event.job.status === "completed"
                    ) {
                        finalStatus = "completed";
                        break;
                    }
                    if (
                        event.eventType === "failed" ||
                        event.eventType === "timeout" ||
                        event.job.status === "failed" ||
                        event.job.status === "timeout"
                    ) {
                        finalStatus = event.job.status;
                        failureDetail =
                            event.job.reasonDetail ||
                            event.job.reasonCode ||
                            "Document OCR failed";
                        break;
                    }
                    if (
                        event.eventType === "canceled" ||
                        event.job.status === "canceled"
                    ) {
                        return { status: "cancelled" };
                    }
                }
            }

            if (cancelled) return { status: "cancelled" };
            if (finalStatus !== "completed") {
                return {
                    status: "failed",
                    message:
                        failureDetail || `Document OCR ended (${finalStatus})`,
                };
            }

            const result = await scope.client.ai.scenarioJobs.get(activeJobId);
            if (!result.documentOcr) {
                return {
                    status: "failed",
                    message: "Document OCR completed without word output.",
                };
            }
            const text = formatDocumentOcrText(result.documentOcr);
            input.onProgress?.(100, "completed");
            return {
                status: "completed",
                text,
                documentOcr: result.documentOcr,
                wordCount: result.documentOcr.words.length,
            };
        } catch (error) {
            if (cancelled || isAbortLikeError(error)) {
                return { status: "cancelled" };
            }
            return {
                status: "failed",
                message: extractErrorMessage(error),
            };
        } finally {
            input.signal?.removeEventListener("abort", onExternalAbort);
            scope.signal.removeEventListener("abort", onExternalAbort);
            this.activeCancels.delete(cancelAll);
        }
    }

    private syncActiveViewKey(viewKey: string): void {
        if (this.activeViewKey !== null && this.activeViewKey !== viewKey) {
            this.artifactCache.clear();
            this.cachedViewKey = null;
        }
        this.activeViewKey = viewKey;
    }

    private async ensureImageArtifact(
        scope: NimiAppScope,
        bytes: Uint8Array,
        imageKey: string,
        signal: AbortSignal,
    ): Promise<string> {
        if (this.cachedViewKey !== scope.viewKey) {
            this.artifactCache.clear();
            this.cachedViewKey = scope.viewKey;
        }
        this.activeViewKey = scope.viewKey;
        const existing = this.artifactCache.get(imageKey);
        if (existing) return existing;

        const uploaded = await scope.client.ai.artifacts.uploadStream({
            body: bytes,
            mimeType: "image/png",
            signal,
        });
        this.artifactCache.set(imageKey, uploaded.artifactId);
        return uploaded.artifactId;
    }
}

export function buildAssistMessages(
    input: TextAssistInput,
    imageArtifactId: string | null,
): NimiLocalAppTextMessage[] {
    const target =
        TARGET_LANGUAGES.find((lang) => lang.code === input.targetLang)
            ?.promptName ?? input.targetLang;
    const trimmedText = input.text.trim();
    const extraPrompt = input.customPrompt?.trim() ?? "";

    let systemPrompt =
        "You are eSearch's concise text and screenshot assistant. Output clean, directly usable text without unnecessary preamble.";
    let userText = "";

    switch (input.mode) {
        case "translate": {
            if (input.backTranslate) {
                systemPrompt =
                    "You are an accurate translator. Translate the given text back to its original language to verify fidelity. Return only the translation.";
                userText = `Translate the following text into ${target}:\n\n${trimmedText}`;
            } else {
                systemPrompt =
                    "You are a precise translator for screenshots, UI labels, technical passages, and documents. Preserve formatting, code identifiers, and line breaks. Return only the translated text.";
                userText = trimmedText
                    ? `Translate the following text into ${target}:\n\n${trimmedText}`
                    : `Read any visible text in the attached image and translate it into ${target}.`;
            }
            if (extraPrompt) {
                userText += `\n\nAdditional instructions: ${extraPrompt}`;
            }
            break;
        }
        case "clean": {
            systemPrompt =
                "You clean up raw OCR text. Fix broken line wraps, obvious OCR character mistakes, and stray spaces while strictly preserving original meaning, language, code snippets, and paragraph boundaries. Return only the cleaned text.";
            userText = trimmedText
                ? `Clean up this OCR text:\n\n${trimmedText}`
                : "Extract and clean the text from the attached screenshot.";
            if (extraPrompt) {
                userText += `\n\nAdditional instructions: ${extraPrompt}`;
            }
            break;
        }
        case "explain": {
            systemPrompt =
                "You explain code snippets, error logs, UI screenshots, and technical passages clearly and concisely using structured bullet points.";
            userText = trimmedText
                ? `Explain the following content clearly:\n\n${trimmedText}`
                : "Explain what is shown in this screenshot, including any key text, code, or UI elements.";
            if (extraPrompt) {
                userText += `\n\nFocus on: ${extraPrompt}`;
            }
            break;
        }
        case "summarize": {
            systemPrompt =
                "You summarize captured text or screenshots into crisp bullet points highlighting key takeaways and action items.";
            userText = trimmedText
                ? `Summarize the following text:\n\n${trimmedText}`
                : "Summarize the key information visible in this screenshot.";
            if (extraPrompt) {
                userText += `\n\nFocus on: ${extraPrompt}`;
            }
            break;
        }
        case "ask": {
            systemPrompt =
                "You are eSearch's helpful assistant for captured screenshots and text. Answer concisely and accurately.";
            if (extraPrompt && trimmedText) {
                userText = `${extraPrompt}\n\nReference text:\n${trimmedText}`;
            } else if (extraPrompt) {
                userText = extraPrompt;
            } else if (trimmedText) {
                userText = trimmedText;
            } else {
                userText =
                    "Describe and extract the text from this screenshot.";
            }
            break;
        }
    }

    const userParts: NimiLocalAppTextPart[] | undefined = imageArtifactId
        ? [
              { type: "text", text: userText },
              {
                  type: "artifact-ref",
                  artifactId: imageArtifactId,
                  mediaType: "image/png",
                  displayName: "capture.png",
              },
          ]
        : undefined;

    return [
        { role: "system", text: systemPrompt },
        {
            role: "user",
            text: userText,
            ...(userParts ? { parts: userParts } : {}),
        },
    ];
}

export function formatDocumentOcrText(ocr: NimiDocumentOcr): string {
    if (!ocr.words || ocr.words.length === 0) return "";

    const blocks = new Map<
        number,
        Map<number, { text: string; x1: number; y1: number }[]>
    >();

    for (const word of ocr.words) {
        const text = word.text.trim();
        if (!text) continue;
        let block = blocks.get(word.blockIndex);
        if (!block) {
            block = new Map();
            blocks.set(word.blockIndex, block);
        }
        let line = block.get(word.lineIndex);
        if (!line) {
            line = [];
            block.set(word.lineIndex, line);
        }
        line.push({
            text,
            x1: word.box.x1,
            y1: word.box.y1,
        });
    }

    const sortedBlocks = [...blocks.entries()].sort((a, b) => a[0] - b[0]);
    const blockTexts: string[] = [];

    for (const [, lineMap] of sortedBlocks) {
        const sortedLines = [...lineMap.entries()].sort((a, b) => a[0] - b[0]);
        const lineTexts: string[] = [];
        for (const [, words] of sortedLines) {
            words.sort((a, b) => a.x1 - b.x1);
            lineTexts.push(joinLineWords(words.map((w) => w.text)));
        }
        if (lineTexts.length > 0) {
            blockTexts.push(lineTexts.join("\n"));
        }
    }

    return blockTexts.join("\n\n");
}

function joinLineWords(words: string[]): string {
    let result = "";
    for (const word of words) {
        if (!result) {
            result = word;
            continue;
        }
        const prevChar = result.at(-1) ?? "";
        const nextChar = word.at(0) ?? "";
        const bothCjk = isCjkChar(prevChar) && isCjkChar(nextChar);
        const noSpaceBefore = /^[,.;:!?)\]}>。，；：！？）】》]/u.test(
            nextChar,
        );
        const noSpaceAfter = /^[([{<（【《]/u.test(prevChar);
        result += bothCjk || noSpaceBefore || noSpaceAfter ? word : ` ${word}`;
    }
    return result;
}

function isCjkChar(char: string): boolean {
    return /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/u.test(
        char,
    );
}

function handleTextEvent(
    event: NimiLocalAppTextTurnEvent,
    onDelta: (text: string) => void,
):
    | { terminal: "completed" }
    | { terminal: "failed"; message: string }
    | { terminal: null } {
    switch (event.type) {
        case "delta":
            if (event.text) onDelta(event.text);
            return { terminal: null };
        case "completed":
            return { terminal: "completed" };
        case "failed":
            return {
                terminal: "failed",
                message: event.actionHint
                    ? `${event.reasonCode}: ${event.actionHint}`
                    : `AI request failed (${event.reasonCode})`,
            };
        default:
            return { terminal: null };
    }
}

function featureLabelForMode(mode: AiAssistMode): string {
    switch (mode) {
        case "translate":
            return "AI Translation";
        case "clean":
            return "OCR Text Cleanup";
        case "explain":
            return "AI Explanation";
        case "summarize":
            return "AI Summary";
        case "ask":
            return "AI Assistant";
    }
}

function isAbortLikeError(error: unknown): boolean {
    if (!error || typeof error !== "object") return false;
    const record = error as {
        name?: unknown;
        code?: unknown;
        message?: unknown;
    };
    const name = String(record.name ?? "");
    const message = String(record.message ?? "");
    return name === "AbortError" || /abort|cancel/iu.test(message);
}

function extractErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;
    if (error && typeof error === "object" && "message" in error) {
        return String((error as { message: unknown }).message);
    }
    return String(error);
}
