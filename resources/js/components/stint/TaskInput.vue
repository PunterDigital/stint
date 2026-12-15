<script setup lang="ts">
import { computed, ref, useId, useTemplateRef, watch } from 'vue';
import BoxChoices from '@/components/stint/BoxChoices.vue';
import TagChip from '@/components/stint/TagChip.vue';
import {
    changeDraft,
    emptyDraft,
    readDraft,
} from '@/components/stint/taskDraft';
import TaskRow from '@/components/stint/TaskRow.vue';
import { findKnown, normalizeTitle, suggestTasks } from '@/stint/match';
import { useStint } from '@/stint/store';
import type { KnownTask, StintSource } from '@/stint/types';

const props = defineProps<{
    label: string;
    /** On the painted page, where it's the quieter of two things. */
    onTone?: boolean;
}>();
const emit = defineEmits<{
    start: [
        task: {
            title: string;
            tags: string[];
            plannedMinutes: number | null;
            source: StintSource;
        },
    ];
    /** Space on the empty line: nobody starts a title with a space. */
    talk: [];
}>();

const { known, tags, running, colorOf } = useStint();
const id = useId();
const input = useTemplateRef<HTMLInputElement>('input');

const draft = ref(emptyDraft());
/** Something was typed since it was last sent or left: Cmd/Ctrl+Z is the field's own. */
const edited = ref(false);
const task = computed(() =>
    readDraft(
        draft.value,
        known.value,
        tags.value.map((tag) => tag.name),
    ),
);
const typing = computed(() => draft.value.text.trim() !== '');

function onInput(event: Event) {
    const { value } = event.target as HTMLInputElement;
    edited.value = true;

    draft.value =
        value.trim() === ''
            ? emptyDraft(value)
            : { ...draft.value, text: value };
}

const usual = computed(
    () => findKnown(known.value, task.value.title)?.typical ?? null,
);

const box = computed({
    get: () => task.value.plannedMinutes,
    set: (plannedMinutes) => {
        draft.value = changeDraft(task.value, { plannedMinutes });
    },
});

function removeTag(name: string) {
    draft.value = changeDraft(task.value, {
        tags: task.value.tags.filter((tag) => tag !== name),
    });
    input.value?.focus();
}

// --- Suggestions ------------------------------------------------------------------------

const closed = ref(false);
const active = ref(-1);

const matches = computed(() => {
    if (!typing.value || closed.value) {
        return [];
    }

    const current = running.value && normalizeTitle(running.value.title);

    return suggestTasks(known.value, task.value.title, 6)
        .filter((match) => match.key !== current)
        .slice(0, 5);
});

watch(
    () => draft.value.text,
    () => {
        closed.value = false;
        active.value = -1;
    },
);

// The server can send a shorter list while one is picked out.
watch(matches, ({ length }) => {
    active.value = Math.min(active.value, length - 1);
});

function onKeydown(event: KeyboardEvent) {
    if (event.isComposing) {
        return;
    }

    if (event.key === ' ' && !event.repeat && draft.value.text === '') {
        event.preventDefault();
        emit('talk');

        return;
    }

    const count = matches.value.length;

    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && count > 0) {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        // One stop more than there are rows: -1 is the text as typed.
        active.value =
            ((active.value + 1 + step + count + 1) % (count + 1)) - 1;
    } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();

        if (count > 0) {
            closed.value = true;
        } else if (draft.value.text !== '') {
            draft.value = emptyDraft();
        } else {
            input.value?.blur();
        }
    }
}

// --- Starting ---------------------------------------------------------------------------

function start(title: string, withTags: string[]) {
    emit('start', {
        title,
        tags: withTags,
        plannedMinutes: task.value.plannedMinutes,
        source: 'web',
    });
    draft.value = emptyDraft();
    edited.value = false;
}

function pick(match: KnownTask) {
    // Tags typed on purpose win over the ones it usually has.
    start(match.title, task.value.tags.length ? task.value.tags : match.tags);
}

function submit() {
    const picked = matches.value[active.value];

    if (picked) {
        pick(picked);
    } else if (task.value.title !== '') {
        start(task.value.title, task.value.tags);
    } else {
        input.value?.focus();
    }
}

defineExpose({ focus: () => input.value?.focus() });
</script>

<template>
    <form data-test="task-form" @submit.prevent="submit">
        <div class="flex items-baseline justify-between gap-4">
            <label
                :for="id"
                :class="onTone ? 'text-sm font-medium text-white' : 'sr-only'"
                >{{ label }}</label
            >
            <slot name="keys" />
        </div>

        <!-- The line you write on. What stands at its end is what you do next. -->
        <div
            class="flex items-end gap-3 border-b-2 transition-colors"
            :class="
                onTone
                    ? 'border-white/60 focus-within:border-white'
                    : 'border-foreground focus-within:border-primary'
            "
        >
            <input
                :id="id"
                ref="input"
                :value="draft.text"
                type="text"
                role="combobox"
                aria-autocomplete="list"
                :aria-expanded="matches.length > 0"
                :aria-controls="`${id}-list`"
                :aria-activedescendant="
                    active >= 0 ? `${id}-${active}` : undefined
                "
                :placeholder="onTone ? undefined : label"
                autocomplete="off"
                autocapitalize="sentences"
                enterkeyhint="go"
                aria-keyshortcuts="/"
                :data-untouched="edited ? undefined : ''"
                class="w-full min-w-0 flex-1 scroll-mb-48 bg-transparent font-display font-semibold tracking-tight outline-none placeholder:text-muted-foreground"
                :class="
                    onTone
                        ? 'h-12 text-xl'
                        : 'h-16 text-[min(max(1.5rem,6.6vw),8.5vw,2.5rem)] sm:h-20'
                "
                data-test="task-input"
                @input="onInput"
                @keydown="onKeydown"
                @blur="edited = false"
            />
            <button
                v-if="typing"
                type="submit"
                class="shrink-0 rounded-t-xl font-display font-semibold outline-offset-3 transition-colors focus-visible:outline-3"
                :class="
                    onTone
                        ? 'h-11 bg-white px-4 text-base text-tone outline-white'
                        : 'h-14 bg-primary px-5 text-lg text-primary-foreground outline-ring hover:bg-primary/90 sm:h-16 sm:px-7'
                "
                data-test="start"
            >
                {{ onTone ? 'Switch' : 'Start' }}
            </button>
            <slot v-else name="end" />
        </div>

        <!-- Keeps its height while empty, so the list below doesn't jump at the first letter. -->
        <div
            class="flex flex-wrap items-center gap-x-5 gap-y-2"
            :class="[
                onTone ? 'text-white' : 'text-muted-foreground',
                onTone && !typing ? 'min-h-2' : 'min-h-14 py-2.5',
            ]"
        >
            <template v-if="typing">
                <div v-if="task.tags.length" class="flex flex-wrap gap-2">
                    <TagChip
                        v-for="name in task.tags"
                        :key="name"
                        :name="name"
                        :color="colorOf([name])"
                        :on-tone="onTone"
                        removable
                        @remove="removeTag(name)"
                    />
                </div>
                <BoxChoices v-model="box" :usual="usual" :on-tone="onTone" />
            </template>
            <slot v-else name="hint" />
        </div>

        <ul
            v-show="matches.length > 0"
            :id="`${id}-list`"
            role="listbox"
            aria-label="Tasks you’ve done before"
            class="-mx-3"
            data-test="suggestions"
        >
            <!-- Pointer down would take the focus away, and on a phone close the keyboard. -->
            <li
                v-for="(match, index) in matches"
                :id="`${id}-${index}`"
                :key="match.key"
                role="option"
                :aria-selected="index === active"
                class="cursor-pointer rounded-lg"
                :class="
                    onTone
                        ? 'hover:bg-black/15 aria-selected:bg-black/25'
                        : 'hover:bg-secondary aria-selected:bg-secondary aria-selected:ring-2 aria-selected:ring-ring'
                "
                data-test="suggestion"
                @pointerdown.prevent
                @mousedown.prevent
                @click="pick(match)"
            >
                <TaskRow :task="match" :on-tone="onTone" />
            </li>
        </ul>

        <slot v-if="!typing" name="idle" />
    </form>
</template>
