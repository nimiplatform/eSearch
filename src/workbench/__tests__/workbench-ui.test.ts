// @vitest-environment jsdom
import {
    NIMI_CONNECTION_REQUIRED_REASON_CODE,
    type NimiAppScope,
    type NimiRequireRuntimeResult,
    type NimiShellElement,
} from "@nimiplatform/app-shell";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClippingsStore } from "../clippings-store";
import { TextDocumentController } from "../editor-panel";
import { setLocale } from "../i18n";
import { mountWorkbench } from "../workbench-app";

function createMemoryStorage(): Pick<Storage, "getItem" | "setItem"> {
    const map = new Map<string, string>();
    return {
        getItem: (key) => map.get(key) ?? null,
        setItem: (key, value) => {
            map.set(key, value);
        },
    };
}

describe("TextDocumentController", () => {
    it("supports diff-based undo/redo, joinLines, and regex replaceAll", () => {
        const doc = new TextDocumentController("");
        doc.setText("First line\nsecond line\n\n中文第一行\n中文第二行");
        doc.joinLines();
        expect(doc.getText()).toBe(
            "First line second line\n\n中文第一行中文第二行",
        );

        doc.undo();
        expect(doc.getText()).toContain("First line\nsecond line");

        doc.redo();
        expect(doc.getText()).toBe(
            "First line second line\n\n中文第一行中文第二行",
        );

        const replaced = doc.replaceAll("line", "LINE", false);
        expect(replaced).toBe(2);
        expect(doc.getText()).toContain("First LINE second LINE");
    });
});

describe("ClippingsStore", () => {
    it("saves, searches, removes, and exports local clippings", () => {
        const store = new ClippingsStore(createMemoryStorage());
        const saved = store.save({
            mode: "translate",
            sourceText: "Hello",
            resultText: "你好",
            targetLang: "zh-Hans",
        });
        expect(store.list()).toHaveLength(1);
        expect(store.search("你好")).toHaveLength(1);
        expect(store.exportJson()).toContain("你好");

        store.remove(saved.id);
        expect(store.list()).toHaveLength(0);
    });
});

describe("eSearch Workbench UI", () => {
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const origToBlob = HTMLCanvasElement.prototype.toBlob;

    beforeEach(() => {
        // Silence jsdom's unimplemented canvas stderr noise while keeping non-canvas paths real.
        HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
        HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => {
            cb(
                new Blob([new Uint8Array([137, 80, 78, 71])], {
                    type: "image/png",
                }),
            );
        });
        document.body.innerHTML = `<div id="app"></div><nimi-shell app-id="io.github.nimiplatform.esearch"></nimi-shell>`;
        setLocale("en");
    });

    afterEach(() => {
        HTMLCanvasElement.prototype.getContext = origGetContext;
        HTMLCanvasElement.prototype.toBlob = origToBlob;
    });

    it("opens directly in guest-preview with zero startup requireRuntime calls and declares both model pills", () => {
        const requireRuntime = vi.fn();
        const root = document.getElementById("app")!;
        const shellEl = document.querySelector(
            "nimi-shell",
        ) as NimiShellElement;

        const mounted = mountWorkbench(root, {
            nimiDeps: {
                requireRuntime,
                getShell: () => shellEl,
            },
            storage: createMemoryStorage(),
        });

        expect(requireRuntime).not.toHaveBeenCalled();
        expect(document.querySelectorAll("nimi-shell")).toHaveLength(1);

        const translatorPill = root.querySelector(
            'nimi-model-pill[slot-id="translator"]',
        );
        const ocrPill = root.querySelector('nimi-model-pill[slot-id="ocr"]');
        expect(translatorPill).not.toBeNull();
        expect(ocrPill).not.toBeNull();
        expect(translatorPill?.getAttribute("slot")).toBeNull();
        expect(ocrPill?.getAttribute("slot")).toBeNull();

        // Zero intrusive Nimi connection banners in header
        const headerText = root.querySelector("header")?.textContent ?? "";
        expect(headerText).not.toMatch(/guest mode|not connected|sign in/iu);

        mounted.dispose();
    });

    it("calls requireRuntime on demand on Translate, cancels silently on NIMI_CONNECTION_REQUIRED, and never wipes editor text on transient disconnect or revocation", async () => {
        const requireRuntime = vi.fn(
            async (): Promise<NimiRequireRuntimeResult> => ({
                ok: false,
                reason: "signed-out",
                reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
                prompted: true,
                slotId: "translator",
            }),
        );
        const root = document.getElementById("app")!;
        const shellEl = document.querySelector(
            "nimi-shell",
        ) as NimiShellElement;

        const mounted = mountWorkbench(root, {
            nimiDeps: {
                requireRuntime,
                getShell: () => shellEl,
            },
            storage: createMemoryStorage(),
        });

        const textarea = root.querySelector<HTMLTextAreaElement>(
            '[data-testid="esearch-editor-textarea"]',
        )!;
        textarea.value = "Captured screenshot note";
        textarea.dispatchEvent(new Event("input"));

        const runBtn = root.querySelector<HTMLButtonElement>(
            '[data-testid="esearch-ai-run"]',
        )!;
        runBtn.click();
        await vi.waitFor(() => {
            expect(requireRuntime).toHaveBeenCalledTimes(1);
        });

        // No duplicate error toast when Nimi Center prompts connection
        const statusEl = root.querySelector<HTMLElement>(
            '[data-testid="esearch-ai-status"]',
        )!;
        expect(statusEl.textContent).toBe("");

        // Transient disconnect (same viewKey, scope=null, revoked=false) must preserve user editor text
        shellEl.dispatchEvent(
            new CustomEvent("nimi:state-change", {
                detail: {
                    snapshot: {
                        identity: {
                            status: "signed-in",
                            user: { displayName: "User", accountId: "u1" },
                            viewKey: "v1",
                            signal: new AbortController().signal,
                        },
                        runtime: { status: "disconnected" },
                        busy: "none",
                        issue: null,
                        pendingRevocation: false,
                        revoked: false,
                        view: { viewKey: "v1", scope: null },
                        webView: { viewKey: "v1", scope: null },
                    },
                },
            }),
        );
        expect(textarea.value).toBe("Captured screenshot note");

        // Even revocation (snapshot.revoked === true) preserves user's local App-owned editor text
        shellEl.dispatchEvent(
            new CustomEvent("nimi:state-change", {
                detail: {
                    snapshot: {
                        identity: { status: "signed-out" },
                        runtime: { status: "disconnected", reason: "signed-out" },
                        busy: "none",
                        issue: null,
                        pendingRevocation: false,
                        revoked: true,
                        view: null,
                        webView: null,
                    },
                },
            }),
        );
        expect(textarea.value).toBe("Captured screenshot note");

        mounted.dispose();
    });

    it("guides the user to Open Image or Paste when screen capture permission is denied or unsupported", async () => {
        const origMediaDevices = navigator.mediaDevices;
        Object.defineProperty(navigator, "mediaDevices", {
            configurable: true,
            value: {
                getDisplayMedia: vi.fn(async () => {
                    throw new DOMException("Not allowed", "NotAllowedError");
                }),
            },
        });

        try {
            const root = document.getElementById("app")!;
            const shellEl = document.querySelector(
                "nimi-shell",
            ) as NimiShellElement;
            const mounted = mountWorkbench(root, {
                nimiDeps: {
                    requireRuntime: vi.fn(),
                    getShell: () => shellEl,
                },
                storage: createMemoryStorage(),
            });

            root.querySelector<HTMLButtonElement>(
                '[data-testid="esearch-capture-screen"]',
            )!.click();

            const statusEl = root.querySelector<HTMLElement>(
                '[data-testid="esearch-ocr-status"]',
            )!;
            await vi.waitFor(() => {
                expect(statusEl.textContent).toMatch(/Open Image|Paste/iu);
            });
            mounted.dispose();
        } finally {
            Object.defineProperty(navigator, "mediaDevices", {
                configurable: true,
                value: origMediaDevices,
            });
        }
    });

    it("streams translation into output, allows cancelling mid-stream, and saves local clipping", async () => {
        const cancelFn = vi.fn(async () => undefined);
        let releaseSecondChunk: (() => void) | null = null;
        const scope = {
            viewKey: "view-1",
            signal: new AbortController().signal,
            features: {},
            client: {
                ai: {
                    text: {
                        streamTurn: async () => ({
                            cancel: cancelFn,
                            async *[Symbol.asyncIterator]() {
                                yield {
                                    type: "delta" as const,
                                    sequence: "1",
                                    traceId: "tr-1",
                                    itemIndex: 0,
                                    text: "已翻译文本",
                                };
                                await new Promise<void>((resolve) => {
                                    releaseSecondChunk = resolve;
                                    cancelFn.mockImplementationOnce(
                                        async () => {
                                            resolve();
                                        },
                                    );
                                });
                                yield {
                                    type: "completed" as const,
                                    sequence: "2",
                                    traceId: "tr-1",
                                    finishReason: "stop" as const,
                                };
                            },
                        }),
                    },
                },
            },
        } as unknown as NimiAppScope;

        const root = document.getElementById("app")!;
        const shellEl = document.querySelector(
            "nimi-shell",
        ) as NimiShellElement;
        const mounted = mountWorkbench(root, {
            nimiDeps: {
                requireRuntime: async () => ({ ok: true, scope }),
                getShell: () => shellEl,
            },
            storage: createMemoryStorage(),
        });

        const textarea = root.querySelector<HTMLTextAreaElement>(
            '[data-testid="esearch-editor-textarea"]',
        )!;
        textarea.value = "Translated text";
        textarea.dispatchEvent(new Event("input"));

        root.querySelector<HTMLButtonElement>(
            '[data-testid="esearch-ai-run"]',
        )!.click();

        const output = root.querySelector<HTMLElement>(
            '[data-testid="esearch-ai-output"]',
        )!;
        await vi.waitFor(() => {
            expect(output.textContent).toContain("已翻译文本");
        });

        // Cancel button stops active stream cleanly while keeping streamed text
        const cancelBtn = root.querySelector<HTMLButtonElement>(
            '[data-testid="esearch-ai-cancel"]',
        )!;
        expect(cancelBtn.style.display).not.toBe("none");
        cancelBtn.click();

        await vi.waitFor(() => {
            expect(cancelFn).toHaveBeenCalledTimes(1);
            expect(cancelBtn.style.display).toBe("none");
        });
        expect(output.textContent).toContain("已翻译文本");
        if (releaseSecondChunk) (releaseSecondChunk as () => void)();

        root.querySelector<HTMLButtonElement>(
            '[data-testid="esearch-clipping-save"]',
        )!.click();
        expect(mounted.clippings.list()).toHaveLength(1);
        expect(mounted.clippings.list()[0].resultText).toBe("已翻译文本");

        mounted.dispose();
    });

    it("loads sample image, enables image attachment, and runs Nimi Document OCR into editor + word boxes", async () => {
        const requireRuntime = vi.fn(async () => ({
            ok: true as const,
            scope: {
                viewKey: "view-ocr-1",
                signal: new AbortController().signal,
                features: {},
                client: {
                    ai: {
                        artifacts: {
                            uploadStream: async () => ({
                                artifactId: "art-sample",
                                sizeBytes: 4,
                                mimeType: "image/png" as const,
                            }),
                        },
                        scenarioJobs: {
                            submit: async () => ({
                                job: {
                                    jobId: "job-sample",
                                    scenarioType: "document-ocr" as const,
                                    status: "completed" as const,
                                    progressPercent: 100,
                                    progressCurrentStep: 1,
                                    progressTotalSteps: 1,
                                    reasonCode: "",
                                    reasonDetail: "",
                                    artifacts: [],
                                    traceId: "tr-1",
                                    createdAt: null,
                                    updatedAt: null,
                                },
                            }),
                            get: async () => ({
                                job: {
                                    jobId: "job-sample",
                                    scenarioType: "document-ocr" as const,
                                    status: "completed" as const,
                                    progressPercent: 100,
                                    progressCurrentStep: 1,
                                    progressTotalSteps: 1,
                                    reasonCode: "",
                                    reasonDetail: "",
                                    artifacts: [],
                                    traceId: "tr-1",
                                    createdAt: null,
                                    updatedAt: null,
                                },
                                documentOcr: {
                                    imageArtifactId: "art-sample",
                                    width: 960,
                                    height: 560,
                                    words: [
                                        {
                                            text: "Release",
                                            box: {
                                                x1: 60,
                                                y1: 100,
                                                x2: 180,
                                                y2: 130,
                                            },
                                            blockIndex: 0,
                                            lineIndex: 0,
                                        },
                                        {
                                            text: "Checklist",
                                            box: {
                                                x1: 190,
                                                y1: 100,
                                                x2: 310,
                                                y2: 130,
                                            },
                                            blockIndex: 0,
                                            lineIndex: 0,
                                        },
                                    ],
                                },
                                asset: null,
                                voiceReference: null,
                            }),
                            subscribe: vi.fn(),
                            cancel: vi.fn(),
                        },
                    },
                },
            } as unknown as NimiAppScope,
        }));

        const root = document.getElementById("app")!;
        const shellEl = document.querySelector(
            "nimi-shell",
        ) as NimiShellElement;
        const mounted = mountWorkbench(root, {
            nimiDeps: {
                requireRuntime,
                getShell: () => shellEl,
            },
            storage: createMemoryStorage(),
        });

        const includeImg = root.querySelector<HTMLInputElement>(
            '[data-testid="esearch-ai-include-image"]',
        )!;
        expect(includeImg.disabled).toBe(true);

        root.querySelector<HTMLButtonElement>(
            '[data-testid="esearch-load-sample"]',
        )!.click();
        expect(includeImg.disabled).toBe(false);

        root.querySelector<HTMLButtonElement>(
            '[data-testid="esearch-ocr-run"]',
        )!.click();

        const textarea = root.querySelector<HTMLTextAreaElement>(
            '[data-testid="esearch-editor-textarea"]',
        )!;
        await vi.waitFor(() => {
            expect(textarea.value).toBe("Release Checklist");
        });
        expect(requireRuntime).toHaveBeenCalledWith({
            feature: "Document OCR",
            action: "ai",
            slotId: "ocr",
        });
        expect(root.querySelectorAll(".es-ocr-word-box")).toHaveLength(2);

        mounted.dispose();
    });
});
