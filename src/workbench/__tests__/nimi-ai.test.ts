import {
    NIMI_CONNECTION_REQUIRED_REASON_CODE,
    type NimiAppScope,
    type NimiAppSessionSnapshot,
    type NimiRequireRuntimeOptions,
    type NimiRequireRuntimeResult,
    type NimiShellElement,
} from "@nimiplatform/app-shell";
import type {
    NimiDocumentOcr,
    NimiLocalAppScenarioJobEvent,
    NimiLocalAppTextTurnEvent,
} from "@nimiplatform/sdk/app";
import { describe, expect, it, vi } from "vitest";
import {
    buildAssistMessages,
    ESearchNimiBridge,
    formatDocumentOcrText,
} from "../nimi-ai";

function makeSnapshot(options: {
    identityStatus?: "checking" | "signed-out" | "unavailable" | "signed-in";
    viewKey?: string | null;
    scope?: NimiAppScope | null;
    revoked?: boolean;
}): NimiAppSessionSnapshot {
    const identityStatus = options.identityStatus ?? "signed-out";
    const viewKey = options.viewKey ?? null;
    const scope = options.scope ?? null;
    const revoked = options.revoked ?? false;
    return {
        identity:
            identityStatus === "signed-in"
                ? {
                      status: "signed-in",
                      user: {
                          displayName: "Tester",
                          accountId: viewKey ?? "acct-1",
                      },
                      viewKey: viewKey ?? "view-1",
                      signal: new AbortController().signal,
                  }
                : { status: identityStatus },
        runtime: scope
            ? { status: "connected", scope }
            : { status: "disconnected" },
        busy: "none",
        issue: null,
        pendingRevocation: false,
        revoked,
        view: viewKey ? { viewKey, scope } : null,
        webView: viewKey ? { viewKey, scope } : null,
    };
}

function createFakeShellElement(initialSnapshot?: NimiAppSessionSnapshot): EventTarget & {
    snapshot?: NimiAppSessionSnapshot;
    dispatchSnapshot(snapshot: NimiAppSessionSnapshot): void;
} {
    const target = new EventTarget();
    const shell = Object.assign(target, {
        snapshot: initialSnapshot,
        dispatchSnapshot(snapshot: NimiAppSessionSnapshot) {
            shell.snapshot = snapshot;
            target.dispatchEvent(
                new CustomEvent("nimi:state-change", {
                    detail: { snapshot },
                }),
            );
        },
    });
    return shell;
}

function createFakeScope(options?: {
    textEvents?: NimiLocalAppTextTurnEvent[];
    ocrResult?: NimiDocumentOcr;
    holdStreamOpen?: boolean;
}) {
    const scopeAbort = new AbortController();
    const cancelStream = vi.fn(async () => undefined);
    const cancelSub = vi.fn(async () => undefined);
    const cancelJob = vi.fn(async () => ({
        job: { jobId: "job-1", status: "canceled" as const },
    }));
    const uploadStream = vi.fn(async () => ({
        artifactId: "art-123",
        sizeBytes: 4,
        mimeType: "image/png" as const,
    }));

    const streamTurn = vi.fn(async () => {
        const events = options?.textEvents ?? [
            {
                type: "delta" as const,
                sequence: "1",
                traceId: "t1",
                itemIndex: 0,
                text: "你好，",
            },
            {
                type: "delta" as const,
                sequence: "2",
                traceId: "t1",
                itemIndex: 0,
                text: "世界！",
            },
            {
                type: "completed" as const,
                sequence: "3",
                traceId: "t1",
                finishReason: "stop" as const,
            },
        ];
        return {
            cancel: cancelStream,
            async *[Symbol.asyncIterator]() {
                for (const ev of events) {
                    yield ev;
                    if (options?.holdStreamOpen && ev.type === "delta") {
                        await new Promise<void>((resolve) => {
                            const timer = setTimeout(resolve, 2000);
                            cancelStream.mockImplementationOnce(async () => {
                                clearTimeout(timer);
                                resolve();
                            });
                        });
                    }
                }
            },
        };
    });

    const submitJob = vi.fn(async () => ({
        job: {
            jobId: "job-ocr-1",
            scenarioType: "document-ocr" as const,
            status: "running" as const,
            progressPercent: 10,
            progressCurrentStep: 0,
            progressTotalSteps: 1,
            reasonCode: "",
            reasonDetail: "",
            artifacts: [],
            traceId: "tr-ocr",
            createdAt: null,
            updatedAt: null,
        },
    }));

    const subscribeJob = vi.fn(async () => {
        const events: NimiLocalAppScenarioJobEvent[] = [
            {
                eventType: "running",
                sequence: "1",
                traceId: "tr-ocr",
                timestamp: null,
                job: {
                    jobId: "job-ocr-1",
                    scenarioType: "document-ocr",
                    status: "running",
                    progressPercent: 60,
                    progressCurrentStep: 1,
                    progressTotalSteps: 2,
                    reasonCode: "",
                    reasonDetail: "",
                    artifacts: [],
                    traceId: "tr-ocr",
                    createdAt: null,
                    updatedAt: null,
                },
            },
            {
                eventType: "completed",
                sequence: "2",
                traceId: "tr-ocr",
                timestamp: null,
                job: {
                    jobId: "job-ocr-1",
                    scenarioType: "document-ocr",
                    status: "completed",
                    progressPercent: 100,
                    progressCurrentStep: 2,
                    progressTotalSteps: 2,
                    reasonCode: "",
                    reasonDetail: "",
                    artifacts: [],
                    traceId: "tr-ocr",
                    createdAt: null,
                    updatedAt: null,
                },
            },
        ];
        return {
            cancel: cancelSub,
            async *[Symbol.asyncIterator]() {
                for (const ev of events) {
                    yield ev;
                }
            },
        };
    });

    const getJob = vi.fn(async () => ({
        job: {
            jobId: "job-ocr-1",
            scenarioType: "document-ocr" as const,
            status: "completed" as const,
            progressPercent: 100,
            progressCurrentStep: 2,
            progressTotalSteps: 2,
            reasonCode: "",
            reasonDetail: "",
            artifacts: [],
            traceId: "tr-ocr",
            createdAt: null,
            updatedAt: null,
        },
        documentOcr: options?.ocrResult ?? {
            imageArtifactId: "art-123",
            width: 800,
            height: 600,
            words: [
                {
                    text: "Hello",
                    box: { x1: 10, y1: 10, x2: 60, y2: 30 },
                    blockIndex: 0,
                    lineIndex: 0,
                },
                {
                    text: "World",
                    box: { x1: 70, y1: 10, x2: 120, y2: 30 },
                    blockIndex: 0,
                    lineIndex: 0,
                },
            ],
        },
        asset: null,
        voiceReference: null,
    }));

    const scope = {
        viewKey: "view-account-1",
        signal: scopeAbort.signal,
        features: {},
        client: {
            ai: {
                text: { streamTurn },
                artifacts: { uploadStream },
                scenarioJobs: {
                    submit: submitJob,
                    subscribe: subscribeJob,
                    get: getJob,
                    cancel: cancelJob,
                },
            },
        },
    } as unknown as NimiAppScope;

    return {
        scope,
        scopeAbort,
        streamTurn,
        cancelStream,
        uploadStream,
        submitJob,
        subscribeJob,
        getJob,
        cancelJob,
        cancelSub,
    };
}

describe("formatDocumentOcrText", () => {
    it("sorts blocks, lines, and x-coordinates and joins CJK without extra spaces", () => {
        const ocr: NimiDocumentOcr = {
            imageArtifactId: "art-1",
            width: 1000,
            height: 600,
            words: [
                {
                    text: "world!",
                    box: { x1: 90, y1: 20, x2: 150, y2: 40 },
                    blockIndex: 0,
                    lineIndex: 0,
                },
                {
                    text: "Hello",
                    box: { x1: 10, y1: 20, x2: 80, y2: 40 },
                    blockIndex: 0,
                    lineIndex: 0,
                },
                {
                    text: "识屏",
                    box: { x1: 10, y1: 80, x2: 50, y2: 100 },
                    blockIndex: 1,
                    lineIndex: 0,
                },
                {
                    text: "搜索",
                    box: { x1: 55, y1: 80, x2: 95, y2: 100 },
                    blockIndex: 1,
                    lineIndex: 0,
                },
            ],
        };
        expect(formatDocumentOcrText(ocr)).toBe("Hello world!\n\n识屏搜索");
    });

    it("returns empty string for empty OCR word list", () => {
        expect(
            formatDocumentOcrText({
                imageArtifactId: "art-empty",
                width: 100,
                height: 100,
                words: [],
            }),
        ).toBe("");
    });
});

describe("buildAssistMessages", () => {
    it("attaches artifact-ref parts when an imageArtifactId is provided", () => {
        const messages = buildAssistMessages(
            {
                mode: "explain",
                text: "const x = 1;",
                targetLang: "en",
            },
            "art-999",
        );
        expect(messages).toHaveLength(2);
        expect(messages[1].parts).toEqual([
            expect.objectContaining({ type: "text" }),
            {
                type: "artifact-ref",
                artifactId: "art-999",
                mediaType: "image/png",
                displayName: "capture.png",
            },
        ]);
    });
});

describe("ESearchNimiBridge", () => {
    it("does not invoke requireRuntime during passive lifecycle attachment", () => {
        const fakeShell = createFakeShellElement();
        const requireRuntime = vi.fn();
        const bridge = new ESearchNimiBridge({
            requireRuntime,
            getShell: () => fakeShell as unknown as NimiShellElement,
        });

        const detach = bridge.attachPassiveLifecycle();
        expect(requireRuntime).not.toHaveBeenCalled();
        detach();
    });

    it("returns connection-required cleanly when runtime or slot is blocked", async () => {
        const requireRuntime = vi.fn(
            async (): Promise<NimiRequireRuntimeResult> => ({
                ok: false,
                reason: "signed-out",
                reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
                prompted: true,
                slotId: "translator",
            }),
        );
        const bridge = new ESearchNimiBridge({ requireRuntime });

        const result = await bridge.runTextAssist({
            mode: "translate",
            text: "Hello",
            targetLang: "zh-Hans",
        });

        expect(result).toEqual({ status: "connection-required" });
        expect(requireRuntime).toHaveBeenCalledWith({
            feature: "AI Translation",
            action: "ai",
            slotId: "translator",
        });
    });

    it("streams translator deltas and completes cleanly", async () => {
        const fake = createFakeScope();
        const requireRuntime = vi.fn(
            async (
                _opts?: NimiRequireRuntimeOptions,
            ): Promise<NimiRequireRuntimeResult> => ({
                ok: true,
                scope: fake.scope,
            }),
        );
        const bridge = new ESearchNimiBridge({ requireRuntime });
        const deltas: string[] = [];

        const result = await bridge.runTextAssist({
            mode: "translate",
            text: "Hello, world!",
            targetLang: "zh-Hans",
            onDelta: (chunk) => deltas.push(chunk),
        });

        expect(result).toEqual({ status: "completed", text: "你好，世界！" });
        expect(deltas).toEqual(["你好，", "世界！"]);
        expect(fake.streamTurn).toHaveBeenCalledWith(
            expect.objectContaining({
                selection: { slotId: "translator" },
            }),
        );
    });

    it("cancels active text stream when AbortSignal aborts", async () => {
        const fake = createFakeScope({ holdStreamOpen: true });
        const bridge = new ESearchNimiBridge({
            requireRuntime: async () => ({ ok: true, scope: fake.scope }),
        });

        const abortController = new AbortController();
        const runPromise = bridge.runTextAssist({
            mode: "summarize",
            text: "Long captured paragraph",
            targetLang: "en",
            signal: abortController.signal,
            onDelta: () => {
                abortController.abort();
            },
        });

        const result = await runPromise;
        expect(result.status).toBe("cancelled");
        expect(fake.cancelStream).toHaveBeenCalled();
    });

    it("fails explicitly instead of marking truncated streams as completed", async () => {
        const fake = createFakeScope({
            textEvents: [
                {
                    type: "delta",
                    sequence: "1",
                    traceId: "t-trunc",
                    itemIndex: 0,
                    text: "Partial translation",
                },
            ],
        });
        const bridge = new ESearchNimiBridge({
            requireRuntime: async () => ({ ok: true, scope: fake.scope }),
        });

        const result = await bridge.runTextAssist({
            mode: "translate",
            text: "Hello",
            targetLang: "zh-Hans",
        });

        expect(result).toEqual({
            status: "failed",
            message: "Model stream ended before completing a response.",
            partialText: "Partial translation",
        });
    });

    it("runs document.ocr job, caches uploaded artifact, preserves cache on transient disconnect/view-null-unavailable, and invalidates on revocation, sign-out, or account switch", async () => {
        const fake = createFakeScope();
        const fakeShell = createFakeShellElement(
            makeSnapshot({
                identityStatus: "signed-in",
                viewKey: "view-account-1",
                scope: fake.scope,
            }),
        );
        const onSessionInvalidated = vi.fn();

        const bridge = new ESearchNimiBridge({
            requireRuntime: async () => ({ ok: true, scope: fake.scope }),
            getShell: () => fakeShell as unknown as NimiShellElement,
        });
        const detach = bridge.attachPassiveLifecycle({ onSessionInvalidated });

        const progressValues: number[] = [];
        const ocrRes = await bridge.runDocumentOcr({
            imagePngBytes: new Uint8Array([137, 80, 78, 71]),
            imageKey: "img-v1",
            languages: ["en"],
            onProgress: (p) => progressValues.push(p),
        });

        expect(ocrRes.status).toBe("completed");
        if (ocrRes.status === "completed") {
            expect(ocrRes.text).toBe("Hello World");
            expect(ocrRes.wordCount).toBe(2);
        }
        expect(fake.uploadStream).toHaveBeenCalledTimes(1);
        expect(fake.submitJob).toHaveBeenCalledWith(
            {
                type: "document-ocr",
                imageArtifactId: "art-123",
                languages: ["en"],
            },
            { selection: { slotId: "ocr" } },
        );
        expect(progressValues.at(-1)).toBe(100);
        expect(bridge.getCachedArtifactCount()).toBe(1);

        // Same-view transient disconnect (viewKey stable, scope=null, revoked=false) preserves cache.
        fakeShell.dispatchSnapshot(
            makeSnapshot({
                identityStatus: "signed-in",
                viewKey: "view-account-1",
                scope: null,
                revoked: false,
            }),
        );
        expect(onSessionInvalidated).not.toHaveBeenCalled();
        expect(bridge.getCachedArtifactCount()).toBe(1);

        // snapshot.view === null with identity unavailable must NOT be treated as revocation.
        fakeShell.dispatchSnapshot(
            makeSnapshot({
                identityStatus: "unavailable",
                viewKey: null,
                scope: null,
                revoked: false,
            }),
        );
        expect(onSessionInvalidated).not.toHaveBeenCalled();
        expect(bridge.getCachedArtifactCount()).toBe(1);

        // Account switch (view-account-1 -> view-account-2) invalidates old cache immediately.
        fakeShell.dispatchSnapshot(
            makeSnapshot({
                identityStatus: "signed-in",
                viewKey: "view-account-2",
                scope: null,
                revoked: false,
            }),
        );
        expect(onSessionInvalidated).toHaveBeenCalledTimes(1);
        expect(bridge.getCachedArtifactCount()).toBe(0);

        // Re-populate cache under view-account-1 and test true sign-out.
        await bridge.runDocumentOcr({
            imagePngBytes: new Uint8Array([137, 80, 78, 71]),
            imageKey: "img-v2",
            languages: ["en"],
        });
        expect(bridge.getCachedArtifactCount()).toBe(1);

        fakeShell.dispatchSnapshot(
            makeSnapshot({
                identityStatus: "signed-out",
                viewKey: null,
                scope: null,
                revoked: false,
            }),
        );
        expect(onSessionInvalidated).toHaveBeenCalledTimes(2);
        expect(bridge.getCachedArtifactCount()).toBe(0);

        // Re-populate cache and test genuine revocation (snapshot.revoked === true).
        await bridge.runDocumentOcr({
            imagePngBytes: new Uint8Array([137, 80, 78, 71]),
            imageKey: "img-v3",
            languages: ["en"],
        });
        expect(bridge.getCachedArtifactCount()).toBe(1);

        fakeShell.dispatchSnapshot(
            makeSnapshot({
                identityStatus: "signed-out",
                viewKey: null,
                scope: null,
                revoked: true,
            }),
        );
        expect(onSessionInvalidated).toHaveBeenCalledTimes(3);
        expect(bridge.getCachedArtifactCount()).toBe(0);

        detach();
    });
});
