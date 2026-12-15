// Small answers kept on this device. Private windows can refuse storage: then they last
// until the page closes.

const fallback = new Map<string, string>();

export function recall(key: string): string | null {
    try {
        return localStorage.getItem(`stint.${key}`) ?? null;
    } catch {
        return fallback.get(key) ?? null;
    }
}

export function remember(key: string, value: string): void {
    try {
        localStorage.setItem(`stint.${key}`, value);
    } catch {
        fallback.set(key, value);
    }
}
