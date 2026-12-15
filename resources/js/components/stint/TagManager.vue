<script setup lang="ts">
import { Check } from '@lucide/vue';
import { computed, nextTick, ref, useId } from 'vue';
import { toast } from 'vue-sonner';
import { fieldErrors, problemText } from '@/components/stint/history/errors';
import { forgetHistory } from '@/components/stint/history/useHistoryList';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TAG_COLORS, toneStyle } from '@/stint/colors';
import { tagName } from '@/stint/parse';
import { useStint } from '@/stint/store';
import type { Tag, TagColor } from '@/stint/types';

const store = useStint();
const id = useId();

// By name, not by id: a tag made a moment ago gets its real id while this is open.
const open = ref<string | null>(null);
const asking = ref(false);
const name = ref('');
const color = ref<TagColor>('cobalt');
const error = ref('');
const saving = ref(false);

const colorNames: Record<TagColor, string> = {
    cobalt: 'Cobalt blue',
    teal: 'Teal',
    coral: 'Coral red',
    plum: 'Plum purple',
    moss: 'Moss green',
    rose: 'Rose pink',
    ochre: 'Ochre yellow',
    slate: 'Slate grey',
};

const cleanName = computed(() => tagName(name.value));
/** Another tag that already has the typed name: saving puts the two together. */
const twin = computed(() =>
    cleanName.value === open.value
        ? undefined
        : store.tags.value.find((tag) => tag.name === cleanName.value),
);

const focus = (element: string): void =>
    document.getElementById(`${id}-${element}`)?.focus();

async function edit(tag: Tag) {
    open.value = tag.name;
    asking.value = false;
    name.value = tag.name;
    color.value = tag.color;
    error.value = '';
    await nextTick();
    focus('name');
}

async function close(focusOn?: string) {
    open.value = null;
    asking.value = false;
    await nextTick();

    if (focusOn !== undefined) {
        focus(`edit-${focusOn}`);
    }
}

async function ask(asks: boolean) {
    asking.value = asks;
    error.value = '';
    await nextTick();
    focus(asks ? 'keep' : 'delete');
}

async function run(work: () => Promise<void>) {
    if (saving.value) {
        return;
    }

    saving.value = true;
    error.value = '';

    try {
        await work();
    } catch (problem) {
        error.value =
            Object.values(fieldErrors(problem))[0] ?? problemText(problem);
    } finally {
        saving.value = false;
    }
}

function save(tag: Tag) {
    if (cleanName.value === '') {
        error.value = 'A tag needs at least one letter or digit.';
        focus('name');

        return;
    }

    const next = cleanName.value;
    const merged = twin.value !== undefined;
    const patch = {
        ...(next !== tag.name && { name: next }),
        // The tag that stays keeps its own colour.
        ...(!merged && color.value !== tag.color && { color: color.value }),
    };

    if (Object.keys(patch).length === 0) {
        void close(tag.name);

        return;
    }

    void run(async () => {
        await store.saveTag(tag.id, patch);
        forgetHistory();

        if (merged) {
            toast.success(`${tag.name} is now part of ${next}`);
        }

        await close(next);
    });
}

function remove(tag: Tag) {
    void run(async () => {
        await store.removeTag(tag.id);
        forgetHistory();
        toast.success(`Deleted the tag ${tag.name}`);
        await close();
        focus('list');
    });
}
</script>

<template>
    <p
        v-if="store.tags.value.length === 0"
        class="text-muted-foreground"
        data-test="tags-empty"
    >
        No tags yet. Write one when you start something, like “Write report
        #admin”.
    </p>

    <ul
        v-else
        :id="`${id}-list`"
        tabindex="-1"
        class="divide-y border-y outline-none"
        aria-label="Your tags"
    >
        <li
            v-for="tag in store.tags.value"
            :key="tag.name"
            :style="toneStyle(open === tag.name ? color : tag.color)"
            data-test="tag-row"
        >
            <div
                v-if="open !== tag.name"
                class="flex min-h-14 items-center gap-3"
            >
                <span
                    class="h-5 w-2 shrink-0 rounded-full bg-tone-text"
                    aria-hidden="true"
                />
                <span class="min-w-0 flex-1 truncate font-medium">{{
                    tag.name
                }}</span>
                <Button
                    :id="`${id}-edit-${tag.name}`"
                    variant="ghost"
                    class="-mr-3 h-11 px-3 text-muted-foreground"
                    :aria-label="`Edit ${tag.name}`"
                    data-test="tag-edit"
                    @click="edit(tag)"
                >
                    Edit
                </Button>
            </div>

            <form
                v-else
                class="space-y-5 py-5"
                novalidate
                :aria-label="`Edit ${tag.name}`"
                @submit.prevent="save(tag)"
                @keydown.esc.stop="close(tag.name)"
            >
                <div>
                    <Label :for="`${id}-name`" class="mb-2">Name</Label>
                    <Input
                        :id="`${id}-name`"
                        v-model="name"
                        autocomplete="off"
                        autocapitalize="none"
                        spellcheck="false"
                        maxlength="60"
                        class="h-11 rounded-lg text-base md:text-base"
                        :aria-describedby="`${id}-note`"
                        :aria-invalid="
                            error !== '' && !asking ? true : undefined
                        "
                        data-test="tag-name"
                    />
                    <p
                        :id="`${id}-note`"
                        class="mt-1.5 min-h-5 text-sm"
                        aria-live="polite"
                    >
                        <span
                            v-if="error !== ''"
                            class="text-destructive-foreground"
                            >{{ error }}</span
                        >
                        <span v-else-if="twin" data-test="tag-merge-note">
                            You already have {{ twin.name }}. Saving puts the
                            two together, and that can't be undone.
                        </span>
                        <span
                            v-else-if="cleanName !== '' && cleanName !== name"
                            class="text-muted-foreground"
                            >Saved as {{ cleanName }}</span
                        >
                    </p>
                </div>

                <fieldset v-if="!twin">
                    <legend class="text-sm leading-none font-medium">
                        Colour
                        <span
                            class="ml-1 font-normal text-muted-foreground"
                            aria-hidden="true"
                            >{{ colorNames[color] }}</span
                        >
                    </legend>
                    <div class="mt-1.5 -ml-1 flex flex-wrap">
                        <label
                            v-for="option in TAG_COLORS"
                            :key="option"
                            :style="toneStyle(option)"
                            class="relative grid size-11 cursor-pointer place-items-center"
                        >
                            <input
                                v-model="color"
                                type="radio"
                                :name="`${id}-color`"
                                :value="option"
                                :aria-label="colorNames[option]"
                                class="peer absolute inset-0 cursor-pointer opacity-0"
                                :data-test="`tag-color-${option}`"
                            />
                            <span
                                class="grid size-9 place-items-center rounded-lg bg-tone text-white ring-ring ring-offset-2 ring-offset-background peer-focus-visible:ring-[3px]"
                                aria-hidden="true"
                            >
                                <Check
                                    v-if="color === option"
                                    class="size-5"
                                    stroke-width="3"
                                />
                            </span>
                        </label>
                    </div>
                </fieldset>

                <div
                    v-if="asking"
                    role="group"
                    :aria-label="`Delete ${tag.name}`"
                >
                    <p>
                        Delete {{ tag.name }}? Your stints and their times stay,
                        only without this tag.
                    </p>
                    <div class="mt-3 flex flex-wrap gap-2">
                        <Button
                            type="button"
                            variant="destructive"
                            class="h-11 rounded-lg px-5 dark:bg-destructive"
                            :aria-disabled="saving"
                            data-test="tag-delete-confirm"
                            @click="remove(tag)"
                        >
                            Delete the tag
                        </Button>
                        <Button
                            :id="`${id}-keep`"
                            type="button"
                            variant="ghost"
                            class="h-11 rounded-lg px-5"
                            @click="ask(false)"
                        >
                            Keep it
                        </Button>
                    </div>
                </div>
                <div v-else class="flex flex-wrap items-center gap-2">
                    <Button
                        type="submit"
                        class="h-11 rounded-lg px-5"
                        :aria-disabled="saving"
                        data-test="tag-save"
                    >
                        {{ twin ? 'Put them together' : 'Save' }}
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        class="h-11 rounded-lg px-5"
                        @click="close(tag.name)"
                    >
                        Cancel
                    </Button>
                    <Button
                        :id="`${id}-delete`"
                        type="button"
                        variant="ghost"
                        class="-mr-3 ml-auto h-11 rounded-lg px-3 text-destructive-foreground hover:text-destructive-foreground"
                        data-test="tag-delete"
                        @click="ask(true)"
                    >
                        Delete
                    </Button>
                </div>
            </form>
        </li>
    </ul>
</template>
