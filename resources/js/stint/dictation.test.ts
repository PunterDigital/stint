import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vite-plus/test';
import { joinResults, useDictation } from './dictation';

type Handler<T> = ((event: T) => void) | null;

class FakeRecognition {
    static last: FakeRecognition;
    static answer = 'unavailable';
    static available = () => Promise.resolve(FakeRecognition.answer);

    processLocally = false;
    interimResults = false;
    lang = '';
    stopped = false;
    aborted = false;
    onresult: Handler<{ results: unknown }> = null;
    onerror: Handler<{ error: string }> = null;
    onend: (() => void) | null = null;
    onspeechstart: (() => void) | null = null;

    constructor() {
        FakeRecognition.last = this;
    }

    start() {}

    stop() {
        this.stopped = true;
    }

    abort() {
        this.aborted = true;
    }

    say(...pieces: string[]) {
        this.onresult?.({
            results: pieces.map((transcript) => [{ transcript }]),
        });
    }
}

const done = vi.fn<(text: string) => void>();

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { webkitSpeechRecognition: FakeRecognition });
    vi.stubGlobal('navigator', { language: 'en-GB' });
    FakeRecognition.answer = 'unavailable';
    done.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('joinResults', () => {
    const results = (...pieces: string[]) =>
        pieces.map((transcript) => [{ transcript }]);

    it('joins separate pieces', () => {
        expect(joinResults(results('write report', ' for 20 minutes'))).toBe(
            'write report for 20 minutes',
        );
    });

    it('keeps one copy when the sentence is sent again as it grows', () => {
        expect(joinResults(results('write', 'Write report', ''))).toBe(
            'Write report',
        );
    });
});

describe('useDictation', () => {
    it('shows the words live and hands them over once when the browser ends', () => {
        const voice = useDictation(done);
        voice.start();
        expect(voice.state.value).toBe('listening');
        expect(FakeRecognition.last.interimResults).toBe(true);
        expect(FakeRecognition.last.lang).toBe('en-GB');

        FakeRecognition.last.say('write');
        expect(voice.transcript.value).toBe('write');

        FakeRecognition.last.say('write report');
        FakeRecognition.last.onend?.();
        vi.runAllTimers();

        expect(voice.state.value).toBe('idle');
        expect(done).toHaveBeenCalledTimes(1);
        expect(done).toHaveBeenCalledWith('write report');
    });

    it('uses the last words when silence comes and the final result never does', () => {
        const voice = useDictation(done);
        voice.start();
        FakeRecognition.last.say('write report');

        vi.advanceTimersByTime(1800);
        expect(voice.state.value).toBe('finishing');
        expect(FakeRecognition.last.stopped).toBe(true);
        expect(done).not.toHaveBeenCalled();

        vi.advanceTimersByTime(900);
        expect(done).toHaveBeenCalledWith('write report');
    });

    it('says so when nothing was heard', () => {
        const voice = useDictation(done);
        voice.start();
        vi.advanceTimersByTime(9000);

        expect(voice.state.value).toBe('error');
        expect(voice.message.value).toContain('Nothing heard');
        expect(done).not.toHaveBeenCalled();
    });

    it.each([
        ['not-allowed', 'blocked', true],
        ['audio-capture', 'No microphone', false],
        ['network', 'connection', false],
        ['something-new', 'Try again', false],
    ])('explains %s', (error, words, blocked) => {
        const voice = useDictation(done);
        voice.start();
        FakeRecognition.last.onerror?.({ error });

        expect(voice.state.value).toBe('error');
        expect(voice.message.value).toContain(words);
        expect(voice.blocked.value).toBe(blocked);
    });

    it('keeps the words when the connection drops after them', () => {
        const voice = useDictation(done);
        voice.start();
        FakeRecognition.last.say('write report');
        FakeRecognition.last.onerror?.({ error: 'network' });

        expect(voice.state.value).toBe('idle');
        expect(done).toHaveBeenCalledWith('write report');
    });

    it('forgets everything on cancel, even what comes later', () => {
        const voice = useDictation(done);
        voice.start();
        const { last } = FakeRecognition;
        last.say('write report');
        voice.cancel();
        last.say('write report now');
        last.onend?.();
        vi.runAllTimers();

        expect(last.aborted).toBe(true);
        expect(voice.state.value).toBe('idle');
        expect(voice.transcript.value).toBe('');
        expect(done).not.toHaveBeenCalled();
    });

    it.each([
        ['available', true],
        ['downloadable', false],
        ['unavailable', false],
    ])('on-device speech %s: used %s', async (answer, used) => {
        FakeRecognition.answer = answer;
        const voice = useDictation(done);
        await vi.advanceTimersByTimeAsync(0);
        voice.start();

        expect(FakeRecognition.last.processLocally).toBe(used);
    });

    it('is not supported without a recogniser', () => {
        vi.stubGlobal('window', {});
        const voice = useDictation(done);
        voice.start();

        expect(voice.supported()).toBe(false);
        expect(voice.state.value).toBe('idle');
    });
});
