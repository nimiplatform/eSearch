import diff_match_patch from "diff-match-patch";
import xhistory from "../renderer/lib/history";

export interface FindMatch {
    readonly start: number;
    readonly end: number;
}

export class TextDocumentController {
    private readonly dmp = new diff_match_patch();
    private readonly history: xhistory<string>;
    private value = "";

    constructor(initialText = "") {
        this.value = initialText;
        this.history = new xhistory<string>([], initialText, {
            diff: (last, now) => {
                const diff = this.dmp.diff_main(last, now);
                if (diff.length === 1 && diff[0][0] === 0) return null;
                return diff;
            },
            apply: (data, diff) => {
                const patch = this.dmp.patch_make(diff);
                return this.dmp.patch_apply(patch, data)[0];
            },
        });
    }

    getText(): string {
        return this.value;
    }

    setText(next: string, recordHistory = true): string {
        if (next === this.value) return this.value;
        this.value = next;
        if (recordHistory) {
            this.history.setData(next);
            this.history.apply();
        }
        return this.value;
    }

    undo(): string {
        this.history.undo();
        this.value = this.history.getData();
        return this.value;
    }

    redo(): string {
        this.history.unundo();
        this.value = this.history.getData();
        return this.value;
    }

    joinLines(): string {
        const joined = this.value
            .replace(/\r\n/gu, "\n")
            .split(/\n{2,}/u)
            .map((paragraph) =>
                paragraph
                    .split("\n")
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .reduce((acc, line) => {
                        if (!acc) return line;
                        const prev = acc.at(-1) ?? "";
                        const next = line.at(0) ?? "";
                        const cjk =
                            /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/u.test(
                                prev,
                            ) &&
                            /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/u.test(
                                next,
                            );
                        return cjk ? `${acc}${line}` : `${acc} ${line}`;
                    }, ""),
            )
            .join("\n\n");
        return this.setText(joined);
    }

    findMatches(query: string, useRegex: boolean): FindMatch[] {
        if (!query) return [];
        const matches: FindMatch[] = [];
        try {
            const pattern = useRegex
                ? new RegExp(query, "gu")
                : new RegExp(escapeRegex(query), "giu");
            for (const match of this.value.matchAll(pattern)) {
                if (match.index === undefined) continue;
                const length = match[0].length;
                if (length === 0) break;
                matches.push({
                    start: match.index,
                    end: match.index + length,
                });
                if (matches.length >= 2000) break;
            }
        } catch {
            return [];
        }
        return matches;
    }

    replaceAll(query: string, replacement: string, useRegex: boolean): number {
        if (!query) return 0;
        const matches = this.findMatches(query, useRegex);
        if (matches.length === 0) return 0;
        try {
            const pattern = useRegex
                ? new RegExp(query, "gu")
                : new RegExp(escapeRegex(query), "giu");
            const next = this.value.replace(pattern, replacement);
            this.setText(next);
            return matches.length;
        } catch {
            return 0;
        }
    }

    getStats(): { chars: number; lines: number } {
        if (!this.value) return { chars: 0, lines: 1 };
        return {
            chars: this.value.length,
            lines: this.value.split("\n").length,
        };
    }
}

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}
