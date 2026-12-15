<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue';
import TagChip from '@/components/stint/TagChip.vue';
import { Button } from '@/components/ui/button';
import { MAX_TAGS, tagName } from '@/stint/parse';
import { useStint } from '@/stint/store';

const props = defineProps<{ id: string; invalid?: boolean }>();
const tags = defineModel<string[]>({ required: true });

const store = useStint();
const text = ref('');
const input = useTemplateRef<HTMLInputElement>('input');
const full = computed(() => tags.value.length >= MAX_TAGS);

/** Tags to pick from, the ones used last first. */
const offered = computed(() => {
    const typed = tagName(text.value);
    const names = new Set([
        ...store.known.value.flatMap((task) => task.tags),
        ...store.tags.value.map((tag) => tag.name),
    ]);

    return [...names]
        .filter((name) => !tags.value.includes(name) && name.includes(typed))
        .slice(0, 6);
});

function add(value: string) {
    const name = tagName(value);

    if (name !== '' && !tags.value.includes(name) && !full.value) {
        tags.value = [...tags.value, name].sort();
    }

    text.value = '';
}

function pick(name: string) {
    add(name);
    input.value?.focus({ preventScroll: true });
}

function remove(name: string) {
    tags.value = tags.value.filter((tag) => tag !== name);
    input.value?.focus({ preventScroll: true });
}

function onKeydown(event: KeyboardEvent) {
    if (event.isComposing) {
        return;
    }

    if ((event.key === 'Enter' || event.key === ',') && text.value.trim()) {
        event.preventDefault();
        add(text.value);
    } else if (event.key === 'Backspace' && text.value === '') {
        tags.value = tags.value.slice(0, -1);
    }
}

/** A tag typed but not entered still counts when the form is saved. */
defineExpose({ commit: () => add(text.value) });
</script>

<template>
    <div>
        <div
            class="flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-input px-2 py-1.5 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-[[aria-invalid=true]]:border-destructive dark:bg-input/30"
        >
            <TagChip
                v-for="name in tags"
                :key="name"
                :name="name"
                :color="store.colorOf([name])"
                removable
                @remove="remove(name)"
            />
            <input
                :id="props.id"
                ref="input"
                v-model="text"
                type="text"
                autocomplete="off"
                autocapitalize="none"
                spellcheck="false"
                enterkeyhint="done"
                class="h-8 min-w-16 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground"
                :placeholder="tags.length === 0 ? 'Add a tag' : ''"
                :readonly="full"
                :aria-invalid="invalid || undefined"
                :aria-describedby="`${props.id}-help`"
                data-test="editor-tag-input"
                @keydown="onKeydown"
            />
            <Button
                v-if="text.trim() !== '' && !full"
                type="button"
                variant="secondary"
                size="sm"
                @click="pick(text)"
            >
                Add
            </Button>
        </div>
        <p
            :id="`${props.id}-help`"
            :class="full ? 'mt-1.5 text-sm text-muted-foreground' : 'sr-only'"
        >
            {{
                full
                    ? 'Five tags is the most a stint can have.'
                    : 'Type a tag and press Enter.'
            }}
        </p>
        <ul
            v-if="!full && offered.length > 0"
            class="mt-3 flex flex-wrap gap-x-2 gap-y-3"
            aria-label="Tags you use"
        >
            <li v-for="name in offered" :key="name">
                <TagChip
                    :name="name"
                    :color="store.colorOf([name])"
                    as="button"
                    :aria-label="`Add tag ${name}`"
                    @click="pick(name)"
                />
            </li>
        </ul>
    </div>
</template>
