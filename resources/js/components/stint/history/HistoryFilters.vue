<script setup lang="ts">
import { Search, X } from '@lucide/vue';
import { useDebounceFn } from '@vueuse/core';
import { computed, ref, useTemplateRef, watch } from 'vue';
import { RANGES, SORTS } from '@/components/stint/history/filters';
import type { Filters, Range, Sort } from '@/components/stint/history/filters';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { toneStyle } from '@/stint/colors';
import { useStint } from '@/stint/store';

const props = defineProps<{ filters: Filters; today: string }>();
const emit = defineEmits<{
    change: [patch: Partial<Filters>, options?: { replace?: boolean }];
}>();

// A tag name never has an asterisk in it.
const ANY = '*';

const store = useStint();
const tasks = computed(() => props.filters.view === 'tasks');

const search = useTemplateRef<HTMLInputElement>('search');
const text = ref(props.filters.q);
const sendText = useDebounceFn(() => {
    if (text.value !== props.filters.q) {
        emit('change', { q: text.value }, { replace: true });
    }
}, 250);

watch(
    () => props.filters.q,
    (q) => {
        // Not while typing: the address is a moment behind the field.
        if (document.activeElement !== search.value || q === '') {
            text.value = q;
        }
    },
);

function clearText() {
    text.value = '';
    emit('change', { q: '' }, { replace: true });
    search.value?.focus();
}

const trigger =
    'min-w-0 flex-1 basis-32 rounded-lg px-3 text-base data-[size=default]:h-11 sm:w-full';
const item = 'min-h-11 text-base sm:min-h-9 sm:text-sm';
</script>

<template>
    <div class="space-y-3">
        <div
            class="flex flex-wrap gap-2 sm:grid sm:grid-cols-[minmax(0,1fr)_10rem_10rem]"
        >
            <div class="relative w-full">
                <Search
                    class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                />
                <input
                    ref="search"
                    v-model="text"
                    type="text"
                    enterkeyhint="search"
                    autocomplete="off"
                    aria-label="Search titles"
                    placeholder="Search titles"
                    class="h-11 w-full rounded-lg border border-input bg-transparent pr-11 pl-9 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                    data-test="history-search"
                    @input="sendText"
                    @keydown.esc="text !== '' && clearText()"
                />
                <button
                    v-if="text !== ''"
                    type="button"
                    class="absolute top-0 right-0 grid size-11 place-items-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
                    aria-label="Clear search"
                    @click="clearText"
                >
                    <X class="size-4" aria-hidden="true" />
                </button>
            </div>

            <Select
                v-if="tasks"
                :model-value="filters.sort"
                @update:model-value="
                    (value) => emit('change', { sort: value as Sort })
                "
            >
                <SelectTrigger
                    aria-label="Sort by"
                    :class="trigger"
                    data-test="history-sort"
                >
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem
                        v-for="(name, value) in SORTS"
                        :key="value"
                        :value="value"
                        :class="item"
                        >{{ name }}</SelectItem
                    >
                </SelectContent>
            </Select>
            <Select
                v-else
                :model-value="filters.range"
                @update:model-value="
                    (value) => emit('change', { range: value as Range })
                "
            >
                <SelectTrigger
                    aria-label="Dates"
                    :class="trigger"
                    data-test="history-range"
                >
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem
                        v-for="(name, value) in RANGES"
                        :key="value"
                        :value="value"
                        :class="item"
                        >{{ name }}</SelectItem
                    >
                </SelectContent>
            </Select>

            <Select
                :model-value="filters.tag || ANY"
                @update:model-value="
                    (value) =>
                        emit('change', {
                            tag: value === ANY ? '' : String(value),
                        })
                "
            >
                <SelectTrigger
                    aria-label="Tag"
                    :class="trigger"
                    data-test="history-tag"
                >
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem :value="ANY" :class="item">
                        Every tag
                    </SelectItem>
                    <SelectItem
                        v-for="tag in store.tags.value"
                        :key="tag.id"
                        :value="tag.name"
                        :class="item"
                    >
                        <span
                            class="flex min-w-0 items-center gap-2"
                            :style="toneStyle(tag.color)"
                        >
                            <span
                                class="h-3 w-1.5 shrink-0 rounded-full bg-tone-text"
                                aria-hidden="true"
                            />
                            <span class="truncate">{{ tag.name }}</span>
                        </span>
                    </SelectItem>
                </SelectContent>
            </Select>
        </div>

        <div
            v-if="!tasks && filters.range === 'custom'"
            class="grid grid-cols-2 gap-2 sm:max-w-sm"
        >
            <div class="min-w-0">
                <Label for="history-from" class="mb-2">From</Label>
                <Input
                    id="history-from"
                    type="date"
                    :max="today"
                    :model-value="filters.from"
                    class="h-11 rounded-lg px-2 text-base md:text-base dark:[color-scheme:dark]"
                    data-test="history-from"
                    @change="
                        (event: Event) =>
                            emit('change', {
                                from: (event.target as HTMLInputElement).value,
                            })
                    "
                />
            </div>
            <div class="min-w-0">
                <Label for="history-to" class="mb-2">To</Label>
                <Input
                    id="history-to"
                    type="date"
                    :max="today"
                    :model-value="filters.to"
                    class="h-11 rounded-lg px-2 text-base md:text-base dark:[color-scheme:dark]"
                    data-test="history-to"
                    @change="
                        (event: Event) =>
                            emit('change', {
                                to: (event.target as HTMLInputElement).value,
                            })
                    "
                />
            </div>
        </div>
    </div>
</template>
