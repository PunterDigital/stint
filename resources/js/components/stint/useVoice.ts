import { computed, effectScope, readonly, ref } from 'vue';
import { sameTask } from '@/components/stint/taskDraft';
import { useTimerActions } from '@/components/stint/useTimerActions';
import { useDictation } from '@/stint/dictation';
import { parseTask } from '@/stint/parse';
import { useStint } from '@/stint/store';

function createVoice() {
    const stint = useStint();
    const { begin } = useTimerActions();

    /** Waiting for a tap: opened from the app icon, but the browser won't listen yet. */
    const invited = ref(false);

    const dictation = useDictation((text) => {
        invited.value = false;

        const task = parseTask(
            text,
            stint.tags.value.map((tag) => tag.name),
        );

        if (task.title === '') {
            return;
        }

        begin({
            ...task,
            tags: task.tags.length
                ? task.tags
                : (sameTask(stint.known.value, task.title)?.tags ?? []),
            source: 'voice',
        });
    });

    /** The app icon's "Start by voice": listen at once when allowed, else show the button. */
    async function open(): Promise<void> {
        if (!dictation.supported()) {
            return;
        }

        invited.value = true;

        try {
            // Not in every browser's list of permissions: those go to the catch.
            const { state } = await navigator.permissions.query({
                name: 'microphone' as PermissionName,
            });

            if (state === 'granted' && invited.value) {
                dictation.start();
            }
        } catch {
            // The big button is already there.
        }
    }

    const state = computed(() => {
        const { value } = dictation.state;

        // Safari can refuse without a tap although the microphone is allowed.
        const wantsTap =
            invited.value && value === 'error' && dictation.blocked.value;

        return invited.value && (value === 'idle' || wantsTap)
            ? 'invited'
            : value;
    });

    return {
        supported: dictation.supported,
        state,
        active: computed(() => state.value !== 'idle'),
        transcript: dictation.transcript,
        hearing: dictation.hearing,
        message: dictation.message,
        invited: readonly(invited),
        open,
        start: () => {
            invited.value = false;
            dictation.start();
        },
        finish: dictation.finish,
        cancel: () => {
            invited.value = false;
            dictation.cancel();
        },
    };
}

let voice: ReturnType<typeof createVoice> | undefined;

/** One microphone for the timer page and the mini window. Outlives both. */
export function useVoice(): ReturnType<typeof createVoice> {
    return (voice ??= effectScope(true).run(createVoice)!);
}
