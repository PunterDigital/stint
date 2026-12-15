// Runs in the page before its own scripts (fixtures.ts): a microphone that hears
// window.heard. The words arrive in two steps, like the real thing, and it ends by itself.
(() => {
    class FakeSpeechRecognition {
        constructor() {
            this.timers = [];
        }

        start() {
            const { heard } = window;
            const say = (text, isFinal) =>
                this.onresult?.({
                    results: [
                        Object.assign([{ transcript: text }], { isFinal }),
                    ],
                });

            this.after(100, () => {
                this.onspeechstart?.();

                if (heard === undefined) {
                    return; // Nothing to say: it keeps listening until it is told to stop.
                }

                say(heard.split(' ').slice(0, 2).join(' '), false);
            });
            if (heard === undefined) {
                return;
            }

            this.after(1200, () => {
                say(heard, true);
                this.onspeechend?.();
            });
            this.after(1300, () => this.onend?.());
        }

        stop() {
            this.abort();
            this.onend?.();
        }

        abort() {
            this.timers.forEach(clearTimeout);
        }

        after(ms, run) {
            this.timers.push(setTimeout(() => run(), ms));
        }
    }

    Object.assign(window, {
        SpeechRecognition: FakeSpeechRecognition,
        webkitSpeechRecognition: FakeSpeechRecognition,
    });
})();
