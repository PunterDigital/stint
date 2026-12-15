<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core';
import { X } from '@lucide/vue';
import {
    computed,
    nextTick,
    onBeforeUnmount,
    reactive,
    ref,
    useId,
    useTemplateRef,
    watch,
} from 'vue';
import { noteChange } from '@/components/stint/history/changes';
import { fieldErrors, problemText } from '@/components/stint/history/errors';
import { dayInText } from '@/components/stint/history/stats';
import TagField from '@/components/stint/history/TagField.vue';
import { useClock } from '@/components/stint/history/useClock';
import { notify } from '@/components/stint/notify';
import { useTimerActions } from '@/components/stint/useTimerActions';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { normalizeTitle, suggestTasks } from '@/stint/match';
import { newUuid, useStint } from '@/stint/store';
import {
    addDays,
    formatDuration,
    fromLocalInput,
    localDay,
    toIso,
    toLocalInput,
} from '@/stint/time';
import type { KnownTask, Stint, StintPatch } from '@/stint/types';

const props = defineProps<{
    /** Null adds a stint by hand. */
    stint: Stint | null;
    /** The local day a new stint starts out on. */
    day?: string;
}>();
const open = defineModel<boolean>('open', { required: true });
const emit = defineEmits<{ saved: [stint: Stint]; removed: [stint: Stint] }>();

const store = useStint();
const { throwAway } = useTimerActions();
const { nowMs, today } = useClock();
const id = useId();
const touch = useMediaQuery('(pointer: coarse)');

// A copy, so the form doesn't change under your hands (or go empty while it closes).
const original = ref<Stint | null>(null);
const running = computed(() => original.value?.ended_at === null);

const form = reactive({
    title: '',
    tags: [] as string[],
    day: '',
    from: '',
    to: '',
    box: '',
});
const errors = ref<Record<string, string>>({});
let before = '';

const titleInput = useTemplateRef<HTMLInputElement>('titleInput');
const heading = useTemplateRef<HTMLElement>('heading');
const tagField = useTemplateRef<InstanceType<typeof TagField>>('tagField');

function fill() {
    const tz = store.timezone.value;
    const stint = props.stint;
    original.value = stint ? { ...stint, tags: [...stint.tags] } : null;

    let start = `${props.day}T09:00`;
    let end = `${props.day}T09:30`;

    if (stint) {
        start = toLocalInput(stint.started_at, tz);
        end = stint.ended_at ? toLocalInput(stint.ended_at, tz) : '';
    } else if (props.day === undefined || props.day >= today.value) {
        start = toLocalInput(toIso(Date.now() - 30 * 60_000), tz);
        end = toLocalInput(toIso(Date.now()), tz);
    }

    form.title = stint?.title ?? '';
    form.tags = [...(stint?.tags ?? [])];
    form.day = start.slice(0, 10);
    form.from = start.slice(11);
    form.to = end.slice(11);
    form.box = stint?.planned_minutes?.toString() ?? '';
    before = JSON.stringify(form);
    errors.value = {};
    suggesting.value = false;
}

watch(
    () => [form.day, form.from, form.to],
    () => {
        delete errors.value.started_at;
        delete errors.value.ended_at;
    },
);
watch(
    () => form.box,
    () => delete errors.value.planned_minutes,
);
watch(
    () => form.tags,
    () => delete errors.value.tags,
);

const dirty = () => JSON.stringify(form) !== before;

// --- Times -----------------------------------------------------------------------------

const initial = computed(() => {
    const tz = store.timezone.value;
    const stint = original.value;
    const start = stint ? toLocalInput(stint.started_at, tz) : '';

    return {
        day: start.slice(0, 10),
        from: start.slice(11),
        to: stint?.ended_at ? toLocalInput(stint.ended_at, tz).slice(11) : '',
    };
});

/** The fields have no seconds; `like` is a stored time that gives them. */
function moment(day: string, time: string, like?: string | null): string {
    const iso = fromLocalInput(`${day}T${time}`, store.timezone.value, like);

    if (iso === '') {
        return '';
    }

    const minute = Math.floor(Date.parse(iso) / 60_000) * 60_000;
    const seconds = like ? new Date(like).getUTCSeconds() * 1000 : 0;

    // This very minute is fine to pick, also before those seconds have passed.
    return toIso(
        Math.max(minute, Math.min(minute + seconds, Math.floor(Date.now()))),
    );
}

// When one time is typed, it takes the seconds of the other: 10:00 to 10:30 is 30 minutes,
// not 29 because the timer started at 10:00:40.
const startedAt = computed(() => {
    const stint = original.value;
    const same = form.from === initial.value.from;
    const endSame = !running.value && form.to === initial.value.to;

    return moment(
        form.day,
        form.from,
        same ? stint?.started_at : endSame ? stint?.ended_at : null,
    );
});

const endedAt = computed(() => {
    if (running.value) {
        return null;
    }

    const stint = original.value;
    const same = form.to === initial.value.to;

    if (stint && same && form.day === initial.value.day) {
        return stint.ended_at;
    }

    if (form.day === '' || form.to === '') {
        return '';
    }

    return moment(
        // Earlier on the clock than the start is on the next day.
        form.to < form.from ? addDays(form.day, 1) : form.day,
        form.to,
        same ? stint?.ended_at : startedAt.value || null,
    );
});

const overnight = computed(
    () =>
        Boolean(startedAt.value && endedAt.value) &&
        localDay(endedAt.value ?? '', store.timezone.value) !==
            localDay(startedAt.value, store.timezone.value),
);

const timeProblem = computed<{ at: 'from' | 'to'; text: string } | null>(() => {
    const start = Date.parse(startedAt.value);

    if (start > Date.now()) {
        return { at: 'from', text: 'The start is still to come.' };
    }

    if (!endedAt.value) {
        return null;
    }

    const end = Date.parse(endedAt.value);

    if (end <= start) {
        return { at: 'to', text: 'The end has to be after the start.' };
    }

    return end > Date.now()
        ? { at: 'to', text: 'The end is still to come.' }
        : null;
});

const seconds = computed(() => {
    const start = Date.parse(startedAt.value);
    const end = running.value ? nowMs.value : Date.parse(endedAt.value ?? '');

    return Number.isNaN(start) || Number.isNaN(end) || end <= start
        ? null
        : Math.floor((end - start) / 1000);
});

// --- Title suggestions -----------------------------------------------------------------

const suggesting = ref(false);
const active = ref(-1);
const listId = `${id}-titles`;

const suggestions = computed(() => {
    const key = normalizeTitle(form.title);

    return suggesting.value && key !== ''
        ? suggestTasks(store.known.value, form.title, 5).filter(
              (task) => task.title !== form.title,
          )
        : [];
});

function onTitleInput() {
    suggesting.value = true;
    active.value = -1;
    delete errors.value.title;
}

function pick(task: KnownTask) {
    form.title = task.title;

    if (form.tags.length === 0) {
        form.tags = [...task.tags];
    }

    suggesting.value = false;
    titleInput.value?.focus();
}

function onTitleKeydown(event: KeyboardEvent) {
    const count = suggestions.value.length;

    if (count === 0 || event.isComposing) {
        return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        // One extra place, where nothing is chosen and the text stays as typed.
        active.value =
            ((active.value + 1 + step + count + 1) % (count + 1)) - 1;
    } else if (event.key === 'Enter' && active.value >= 0) {
        event.preventDefault();
        pick(suggestions.value[active.value]);
    } else if (event.key === 'Tab') {
        suggesting.value = false;
    }
}

function onEscape(event: KeyboardEvent) {
    if (suggestions.value.length > 0) {
        event.preventDefault();
        suggesting.value = false;
    }
}

// --- Open, save, delete ----------------------------------------------------------------

/** What the server refused, to open the form again the way it was sent. */
type Refused = {
    stint: Stint | null;
    values: typeof form;
    errors: Record<string, string>;
};

let refused: Refused | null = null;
let gone = false;
onBeforeUnmount(() => (gone = true));

watch(
    open,
    async (isOpen) => {
        if (!isOpen) {
            return;
        }

        fill();

        if (refused) {
            const { stint, values, errors: found } = refused;
            refused = null;
            original.value = stint;
            Object.assign(form, values);
            // Changing the fields clears their errors first.
            await nextTick();
            errors.value = found;
        }
    },
    { immediate: true },
);

function onOpenFocus(event: Event) {
    event.preventDefault();

    // On a phone the keyboard would cover what you came to change.
    if (touch.value && props.stint) {
        heading.value?.focus();
    } else {
        titleInput.value?.focus();
    }
}

/** A tap beside the sheet shouldn't throw away what was typed. */
function onOutside(event: Event) {
    const target = event.target;
    const onToast =
        target instanceof Element &&
        target.closest('[data-sonner-toaster]') !== null;

    if (onToast || dirty()) {
        event.preventDefault();
    }
}

function check(): Record<string, string> {
    const found: Record<string, string> = {};
    const box = Number(form.box);

    if (form.title.trim() === '') {
        found.title = 'Give it a name.';
    }

    if (startedAt.value === '') {
        found.started_at = 'Fill in the day and the start.';
    } else if (endedAt.value === '') {
        found.ended_at = 'Fill in the end.';
    }

    if (
        form.box.trim() !== '' &&
        !(Number.isInteger(box) && box >= 1 && box <= 720)
    ) {
        found.planned_minutes = 'Use whole minutes, from 1 to 720.';
    }

    return found;
}

const order = [
    ['title', 'title'],
    ['tags', 'tags'],
    ['started_at', 'from'],
    ['ended_at', 'to'],
    ['planned_minutes', 'box'],
] as const;

function showErrors(found: Record<string, string>) {
    errors.value = found;
    const first = order.find(([field]) => field in found);

    if (first) {
        document.getElementById(`${id}-${first[1]}`)?.focus();
    }
}

function save() {
    // Enter twice: the first one closed it.
    if (!open.value) {
        return;
    }

    tagField.value?.commit();
    const found = check();

    if (Object.keys(found).length > 0) {
        showErrors(found);

        return;
    }

    if (timeProblem.value) {
        document.getElementById(`${id}-${timeProblem.value.at}`)?.focus();

        return;
    }

    const values = {
        title: form.title.trim(),
        tags: [...form.tags],
        started_at: startedAt.value,
        planned_minutes: form.box.trim() === '' ? null : Number(form.box),
        ended_at: endedAt.value,
    };
    const stint = original.value;
    const patch = stint && changed(stint, values);
    const saved: Stint = {
        ...(stint ?? { id: newUuid(), source: 'web' }),
        ...values,
    };
    const sent = { ...form, tags: [...form.tags] };

    // Everything that can be wrong here has been checked, so nobody waits for the server.
    open.value = false;
    emit('saved', saved);

    if (patch && Object.keys(patch).length === 0) {
        return;
    }

    noteChange(saved.id, saved);

    if (!stint) {
        notify(
            `Added to ${dayInText(localDay(saved.started_at, store.timezone.value), today.value)}`,
        );
    }

    // restore() takes a whole stint with its id, so a new one is in the lists at once too.
    (patch ? store.update(saved.id, patch) : store.restore(saved)).catch(
        (error: unknown) => {
            noteChange(saved.id, stint);
            sayRefused(saved.title, error, { stint, values: sent });
        },
    );
}

function sayRefused(
    title: string,
    error: unknown,
    form: Omit<Refused, 'errors'>,
) {
    const found = fieldErrors(error);

    notify(`${title} wasn’t saved`, {
        description: Object.values(found)[0] ?? problemText(error),
        keep: true,
        action: {
            label: 'Edit',
            run: () => {
                if (!gone && !open.value) {
                    refused = { ...form, errors: found };
                    open.value = true;
                }
            },
        },
    });
}

/** Only what's different, so a change made on another device stays. */
function changed(stint: Stint, values: StintPatch): StintPatch {
    return Object.fromEntries(
        Object.entries(values).filter(
            ([key, value]) =>
                JSON.stringify(value) !==
                JSON.stringify(stint[key as keyof StintPatch]),
        ),
    );
}

function remove() {
    const stint = original.value;

    if (!stint) {
        return;
    }

    open.value = false;
    throwAway(stint, 'Deleted');
    emit('removed', stint);
}

const field =
    'h-11 rounded-lg px-3 text-base tabular-nums md:text-base dark:[color-scheme:dark]';
</script>

<template>
    <Dialog v-model:open="open">
        <DialogContent
            :show-close-button="false"
            class="top-auto bottom-0 left-0 block max-h-[92dvh] max-w-none translate-x-0 translate-y-0 overflow-y-auto rounded-t-2xl rounded-b-none border-x-0 border-b-0 p-0 max-sm:data-[state=closed]:zoom-out-100 max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=open]:zoom-in-100 max-sm:data-[state=open]:slide-in-from-bottom sm:top-[50%] sm:bottom-auto sm:left-[50%] sm:max-w-md sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-2xl sm:border"
            data-test="stint-editor"
            @open-auto-focus="onOpenFocus"
            @escape-key-down="onEscape"
            @pointer-down-outside="onOutside"
        >
            <form novalidate @submit.prevent="save">
                <div class="flex items-center justify-between pt-3 pr-2 pl-5">
                    <DialogTitle class="font-display text-xl tracking-tight">
                        <span
                            ref="heading"
                            tabindex="-1"
                            class="outline-none"
                            >{{ original ? 'Edit stint' : 'Add a stint' }}</span
                        >
                    </DialogTitle>
                    <DialogClose as-child>
                        <Button
                            type="button"
                            variant="ghost"
                            class="size-11 rounded-full"
                            aria-label="Close"
                        >
                            <X class="size-5" aria-hidden="true" />
                        </Button>
                    </DialogClose>
                </div>
                <DialogDescription class="sr-only">
                    {{
                        running
                            ? 'This one is still running. Change its title, tags, start or box.'
                            : 'Title, tags, times and box.'
                    }}
                </DialogDescription>

                <div class="space-y-5 px-5 pt-3 pb-5">
                    <p
                        v-if="errors.other"
                        role="alert"
                        class="text-sm text-destructive-foreground"
                    >
                        {{ errors.other }}
                    </p>

                    <div class="relative">
                        <Label :for="`${id}-title`" class="mb-2">Title</Label>
                        <input
                            :id="`${id}-title`"
                            ref="titleInput"
                            v-model="form.title"
                            type="text"
                            role="combobox"
                            autocomplete="off"
                            maxlength="200"
                            aria-autocomplete="list"
                            :aria-expanded="suggestions.length > 0"
                            :aria-controls="listId"
                            :aria-activedescendant="
                                active >= 0 && suggestions.length > 0
                                    ? `${listId}-${active}`
                                    : undefined
                            "
                            :aria-invalid="errors.title ? true : undefined"
                            :aria-describedby="`${id}-title-error`"
                            class="h-12 w-full rounded-lg border border-input bg-transparent px-3 text-lg font-medium outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30"
                            data-test="editor-title"
                            @input="onTitleInput"
                            @keydown="onTitleKeydown"
                            @blur="suggesting = false"
                        />
                        <ul
                            v-show="suggestions.length > 0"
                            :id="listId"
                            role="listbox"
                            aria-label="Things you've done before"
                            class="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-lg border bg-popover py-1 shadow-lg"
                        >
                            <li
                                v-for="(task, index) in suggestions"
                                :id="`${listId}-${index}`"
                                :key="task.key"
                                role="option"
                                :aria-selected="index === active"
                                class="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 aria-selected:bg-accent"
                                @pointerdown.prevent
                                @pointermove="active = index"
                                @click="pick(task)"
                            >
                                <span class="min-w-0 truncate">{{
                                    task.title
                                }}</span>
                                <span
                                    v-if="task.typical !== null"
                                    class="shrink-0 text-sm text-muted-foreground"
                                    >{{ formatDuration(task.typical) }}</span
                                >
                            </li>
                        </ul>
                        <p
                            :id="`${id}-title-error`"
                            class="text-sm text-destructive-foreground"
                            :class="{ 'mt-1.5': errors.title }"
                        >
                            {{ errors.title }}
                        </p>
                    </div>

                    <div>
                        <Label :for="`${id}-tags`" class="mb-2">Tags</Label>
                        <TagField
                            :id="`${id}-tags`"
                            ref="tagField"
                            v-model="form.tags"
                            :invalid="'tags' in errors"
                        />
                        <p
                            v-if="errors.tags"
                            role="alert"
                            class="mt-1.5 text-sm text-destructive-foreground"
                        >
                            {{ errors.tags }}
                        </p>
                    </div>

                    <div>
                        <div
                            class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-3 sm:grid-cols-[1.35fr_1fr_1fr]"
                        >
                            <div class="col-span-full min-w-0 sm:col-span-1">
                                <Label :for="`${id}-day`" class="mb-2"
                                    >Day</Label
                                >
                                <Input
                                    :id="`${id}-day`"
                                    v-model="form.day"
                                    type="date"
                                    :max="today"
                                    :class="field"
                                    data-test="editor-day"
                                />
                            </div>
                            <div class="min-w-0">
                                <Label :for="`${id}-from`" class="mb-2"
                                    >Start</Label
                                >
                                <Input
                                    :id="`${id}-from`"
                                    v-model="form.from"
                                    type="time"
                                    :class="field"
                                    :aria-invalid="
                                        errors.started_at ||
                                        timeProblem?.at === 'from'
                                            ? true
                                            : undefined
                                    "
                                    :aria-describedby="`${id}-time`"
                                    data-test="editor-start"
                                />
                            </div>
                            <div v-if="running" class="min-w-0">
                                <p
                                    class="mb-2 text-sm leading-none font-medium"
                                >
                                    End
                                </p>
                                <p
                                    class="flex h-11 items-center text-muted-foreground"
                                >
                                    Still running
                                </p>
                            </div>
                            <div v-else class="min-w-0">
                                <Label :for="`${id}-to`" class="mb-2"
                                    >End</Label
                                >
                                <Input
                                    :id="`${id}-to`"
                                    v-model="form.to"
                                    type="time"
                                    :class="field"
                                    :aria-invalid="
                                        errors.ended_at ||
                                        timeProblem?.at === 'to'
                                            ? true
                                            : undefined
                                    "
                                    :aria-describedby="`${id}-time`"
                                    data-test="editor-end"
                                />
                            </div>
                        </div>
                        <p
                            :id="`${id}-time`"
                            class="mt-2 min-h-6"
                            data-test="editor-duration"
                        >
                            <span
                                v-if="
                                    errors.started_at ||
                                    errors.ended_at ||
                                    timeProblem
                                "
                                class="text-sm text-destructive-foreground"
                                >{{
                                    timeProblem?.text ??
                                    errors.started_at ??
                                    errors.ended_at
                                }}</span
                            >
                            <template v-else-if="seconds !== null">
                                <span class="font-semibold">{{
                                    formatDuration(seconds)
                                }}</span>
                                <span
                                    v-if="overnight"
                                    class="text-muted-foreground"
                                >
                                    until the next day</span
                                >
                                <span
                                    v-else-if="running"
                                    class="text-muted-foreground"
                                >
                                    so far</span
                                >
                            </template>
                        </p>
                    </div>

                    <div>
                        <Label :for="`${id}-box`" class="mb-2">
                            Box
                            <span class="font-normal text-muted-foreground"
                                >the minutes you planned, if you did</span
                            >
                        </Label>
                        <div class="flex items-center gap-2">
                            <Input
                                :id="`${id}-box`"
                                v-model="form.box"
                                type="text"
                                inputmode="numeric"
                                maxlength="3"
                                autocomplete="off"
                                :class="[field, 'w-24']"
                                :aria-invalid="
                                    errors.planned_minutes ? true : undefined
                                "
                                :aria-describedby="`${id}-box-error`"
                                data-test="editor-box"
                            />
                            <span aria-hidden="true">min</span>
                        </div>
                        <p
                            :id="`${id}-box-error`"
                            class="text-sm text-destructive-foreground"
                            :class="{ 'mt-1.5': errors.planned_minutes }"
                        >
                            {{ errors.planned_minutes }}
                        </p>
                    </div>
                </div>

                <div
                    class="sticky bottom-0 flex flex-wrap items-center justify-between gap-x-3 border-t bg-background px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                >
                    <Button
                        v-if="original"
                        type="button"
                        variant="ghost"
                        class="-ml-3 h-11 px-3 text-destructive-foreground hover:text-destructive-foreground"
                        data-test="editor-delete"
                        @click="remove"
                    >
                        Delete
                    </Button>
                    <Button
                        type="submit"
                        class="ml-auto h-11 min-w-[min(7rem,35vw)] rounded-lg px-6 text-base"
                        data-test="editor-save"
                    >
                        {{ original ? 'Save' : 'Add' }}
                    </Button>
                </div>
            </form>
        </DialogContent>
    </Dialog>
</template>
