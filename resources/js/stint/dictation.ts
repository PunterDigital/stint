import { onScopeDispose, readonly, ref } from 'vue';
import type { Ref } from 'vue';

// Speech to text through the browser's own recogniser. TypeScript's DOM types leave the
// API out, so the parts used here are written down.

export type RecognitionResults = ArrayLike<
    ArrayLike<{ transcript: string }> & { isFinal?: boolean }
>;

type Recognition = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    maxAlternatives: number;
    processLocally?: boolean;
    onresult: ((event: { results: RecognitionResults }) => void) | null;
    onspeechstart: (() => void) | null;
    onspeechend: (() => void) | null;
    onerror: ((event: { error: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
    abort: () => void;
};

type RecognitionClass = {
    new (): Recognition;
    available?: (options: {
        langs: string[];
        processLocally: boolean;
        quality?: 'command' | 'dictation' | 'conversation';
    }) => Promise<string>;
};

/** Read every time, never kept: a browser test replaces the global. */
function recognitionClass(): RecognitionClass | undefined {
    if (typeof window === 'undefined') {
        return undefined;
    }

    const scope = window as {
        SpeechRecognition?: RecognitionClass;
        webkitSpeechRecognition?: RecognitionClass;
    };

    return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

export type DictationState = 'idle' | 'listening' | 'finishing' | 'error';

export type Dictation = {
    supported: () => boolean;
    state: Readonly<Ref<DictationState>>;
    /** The words so far, changing while the person speaks. */
    transcript: Readonly<Ref<string>>;
    /** The browser hears speech at this moment. */
    hearing: Readonly<Ref<boolean>>;
    /** What went wrong, in words to show; null otherwise. */
    message: Readonly<Ref<string | null>>;
    /** The microphone is blocked, or the browser wants a tap first. */
    blocked: Readonly<Ref<boolean>>;
    /** Call it straight from a tap: Safari refuses to start any later. */
    start: () => void;
    /** Stop listening and use what was heard. */
    finish: () => void;
    /** Stop listening and forget it. */
    cancel: () => void;
};

/** Nothing said at all. */
const NOTHING_HEARD_MS = 8_000;
/** Quiet after words. Chrome ends by itself sooner; Safari may never. */
const SILENCE_MS = 1_800;
/** Safari can leave out the final result: how long to wait for it. */
const FINAL_RESULT_MS = 900;
const LONGEST_MS = 60_000;

const NOTHING_HEARD = 'Nothing heard. Try again, a little closer.';

const MESSAGES: Record<string, string> = {
    'not-allowed':
        'The microphone is blocked. Allow it for this site in your browser, then try again.',
    'service-not-allowed':
        'Speech is switched off in this browser. Turn on dictation in your device’s settings, or use the microphone on your keyboard.',
    'audio-capture': 'No microphone found. Plug one in, then try again.',
    network: 'Turning speech into words needs a connection. Type it instead.',
    'language-not-supported':
        'This browser can’t listen in your language. Type it instead.',
    'no-speech': NOTHING_HEARD,
};

/**
 * All results as one line. Chrome on Android sends the growing sentence again as a new
 * result ("write", "write report"), so a piece that repeats everything so far replaces it.
 */
export function joinResults(results: RecognitionResults): string {
    let text = '';

    for (const result of Array.from(results)) {
        const piece = (result[0]?.transcript ?? '').trim();
        const repeats = piece.toLowerCase().startsWith(text.toLowerCase());

        text = repeats ? piece : `${text} ${piece}`.trim();
    }

    return text;
}

export function useDictation(onDone: (text: string) => void): Dictation {
    const state = ref<DictationState>('idle');
    const transcript = ref('');
    const hearing = ref(false);
    const message = ref<string | null>(null);
    const blocked = ref(false);

    let recognition: Recognition | null = null;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let limit: ReturnType<typeof setTimeout> | undefined;
    /** The language the browser can hear without sending the sound anywhere. */
    let onDevice: string | null = null;

    // Only ever uses a language that is already installed: asking never downloads one. It's
    // asked ahead of time because waiting for the answer after the tap loses the first words.
    function checkOnDevice(): void {
        const lang = navigator.language;

        recognitionClass()
            ?.available?.({
                langs: [lang],
                processLocally: true,
                quality: 'dictation',
            })
            .then((answer) => {
                onDevice = answer === 'available' ? lang : null;
            })
            .catch(() => {
                onDevice = null;
            });
    }

    /** Lets go of the recogniser, so nothing it says later is heard. */
    function release(): void {
        clearTimeout(quiet);
        clearTimeout(limit);
        hearing.value = false;

        if (recognition) {
            recognition.onresult = null;
            recognition.onspeechstart = null;
            recognition.onspeechend = null;
            recognition.onerror = null;
            recognition.onend = null;

            try {
                recognition.abort();
            } catch {
                // It had already ended.
            }

            recognition = null;
        }
    }

    function fail(code: string): void {
        release();
        blocked.value = code === 'not-allowed';
        message.value =
            MESSAGES[code] ?? 'Listening stopped by itself. Try again.';
        state.value = 'error';
    }

    function settle(): void {
        const text = transcript.value;

        if (text === '') {
            fail('no-speech');

            return;
        }

        release();
        state.value = 'idle';
        onDone(text);
    }

    function finish(): void {
        if (state.value !== 'listening') {
            return;
        }

        state.value = 'finishing';
        hearing.value = false;
        clearTimeout(quiet);
        clearTimeout(limit);
        limit = setTimeout(settle, FINAL_RESULT_MS);

        try {
            recognition?.stop();
        } catch {
            settle();
        }
    }

    function start(): void {
        const Recogniser = recognitionClass();

        if (!Recogniser) {
            return;
        }

        release();
        transcript.value = '';
        message.value = null;
        blocked.value = false;

        const lang = navigator.language || 'en-GB';

        try {
            recognition = new Recogniser();
            recognition.lang = lang;
            recognition.continuous = false;
            recognition.interimResults = true;
            recognition.maxAlternatives = 1;

            if (onDevice === lang) {
                recognition.processLocally = true;
            }

            recognition.onresult = ({ results }) => {
                transcript.value = joinResults(results);

                if (state.value === 'listening' && transcript.value !== '') {
                    clearTimeout(quiet);
                    quiet = setTimeout(finish, SILENCE_MS);
                }
            };
            recognition.onspeechstart = () => {
                hearing.value = true;
            };
            recognition.onspeechend = () => {
                hearing.value = false;
            };
            recognition.onerror = ({ error }) => {
                if (error === 'language-not-supported') {
                    // The next try may go through the browser's own service.
                    onDevice = null;
                }

                // Words already on the screen are worth more than the error.
                if (transcript.value !== '') {
                    settle();
                } else {
                    fail(error);
                }
            };
            recognition.onend = settle;
            recognition.start();
        } catch {
            fail('start');

            return;
        }

        state.value = 'listening';
        quiet = setTimeout(finish, NOTHING_HEARD_MS);
        limit = setTimeout(finish, LONGEST_MS);
    }

    function cancel(): void {
        release();
        transcript.value = '';
        message.value = null;
        blocked.value = false;
        state.value = 'idle';
    }

    if (typeof window !== 'undefined') {
        checkOnDevice();
    }

    onScopeDispose(release, true);

    return {
        supported: () => recognitionClass() !== undefined,
        state: readonly(state),
        transcript: readonly(transcript),
        hearing: readonly(hearing),
        message: readonly(message),
        blocked: readonly(blocked),
        start,
        finish,
        cancel,
    };
}
