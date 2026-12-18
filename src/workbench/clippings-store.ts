export interface ClippingEntry {
    readonly id: string;
    readonly createdAt: string;
    readonly mode: string;
    readonly sourceText: string;
    readonly resultText: string;
    readonly targetLang?: string;
}

const CLIPPINGS_KEY = "esearch.nimi.clippings.v1";
const MAX_CLIPPINGS = 100;

export class ClippingsStore {
    private readonly storage: Pick<Storage, "getItem" | "setItem"> | null;

    constructor(storage?: Pick<Storage, "getItem" | "setItem"> | null) {
        if (storage !== undefined) {
            this.storage = storage;
        } else {
            try {
                this.storage = globalThis.localStorage ?? null;
            } catch {
                this.storage = null;
            }
        }
    }

    list(): ClippingEntry[] {
        if (!this.storage) return [];
        try {
            const raw = this.storage.getItem(CLIPPINGS_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw) as unknown;
            if (!Array.isArray(parsed)) return [];
            return parsed.filter(isValidClipping);
        } catch {
            return [];
        }
    }

    save(entry: Omit<ClippingEntry, "id" | "createdAt">): ClippingEntry {
        const record: ClippingEntry = {
            id:
                typeof crypto !== "undefined" && "randomUUID" in crypto
                    ? crypto.randomUUID()
                    : `clip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            createdAt: new Date().toISOString(),
            mode: entry.mode,
            sourceText: entry.sourceText,
            resultText: entry.resultText,
            ...(entry.targetLang ? { targetLang: entry.targetLang } : {}),
        };
        const next = [record, ...this.list()].slice(0, MAX_CLIPPINGS);
        this.persist(next);
        return record;
    }

    remove(id: string): ClippingEntry[] {
        const next = this.list().filter((item) => item.id !== id);
        this.persist(next);
        return next;
    }

    search(query: string): ClippingEntry[] {
        const q = query.trim().toLowerCase();
        const items = this.list();
        if (!q) return items;
        return items.filter(
            (item) =>
                item.sourceText.toLowerCase().includes(q) ||
                item.resultText.toLowerCase().includes(q) ||
                item.mode.toLowerCase().includes(q),
        );
    }

    exportJson(): string {
        return `${JSON.stringify({ version: 1, clippings: this.list() }, null, 2)}\n`;
    }

    private persist(items: ClippingEntry[]): void {
        if (!this.storage) return;
        try {
            this.storage.setItem(CLIPPINGS_KEY, JSON.stringify(items));
        } catch {
            // Gracefully ignore storage quota limits.
        }
    }
}

function isValidClipping(value: unknown): value is ClippingEntry {
    if (!value || typeof value !== "object") return false;
    const rec = value as Record<string, unknown>;
    return (
        typeof rec.id === "string" &&
        typeof rec.createdAt === "string" &&
        typeof rec.mode === "string" &&
        typeof rec.sourceText === "string" &&
        typeof rec.resultText === "string"
    );
}
