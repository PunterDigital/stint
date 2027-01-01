import type { Directive } from 'vue';
import type { StintState } from '@/stint/types';
import type { Auth } from '@/types/auth';

// Extend ImportMeta interface for Vite...
declare global {
    /** Changes with public/sw.js and offline.html (vite.config.ts). */
    const __SW_VERSION__: string;
}

declare module 'vite/client' {
    interface ImportMetaEnv {
        readonly VITE_APP_NAME: string;
        [key: string]: string | boolean | undefined;
    }

    interface ImportMeta {
        readonly env: ImportMetaEnv;
        readonly glob: <T>(pattern: string) => Record<string, () => Promise<T>>;
    }
}

declare module '@inertiajs/core' {
    export interface InertiaConfig {
        sharedPageProps: {
            name: string;
            auth: Auth;
            /** Null for guests. */
            stint: StintState | null;
            [key: string]: unknown;
        };
        flashDataType: {
            toast?: FlashToast;
            /** A widget token just made, shown once. */
            newToken?: string;
        };
    }
}

declare module 'vue' {
    interface GlobalDirectives {
        vFocus: Directive<HTMLElement, boolean | undefined>;
    }

    interface ComponentCustomProperties {
        $inertia: typeof Router;
        $page: Page;
        $headManager: ReturnType<typeof createHeadManager>;
    }
}
