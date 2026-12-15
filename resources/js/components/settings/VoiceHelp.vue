<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import Heading from '@/components/Heading.vue';
import { isInstalled } from '@/stint/pwa';

const { device } = defineProps<{
    device: 'iphone' | 'mac' | 'android' | 'windows';
}>();

const canDictate =
    'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;

const microphone = ref<PermissionState | null>(null);
let status: PermissionStatus | null = null;
const read = () => {
    microphone.value = status?.state ?? null;
};

onMounted(async () => {
    try {
        status = await navigator.permissions.query({
            name: 'microphone' as PermissionName,
        });
        read();
        status.addEventListener('change', read);
    } catch {
        // Not every browser answers this. Then we say nothing about it.
    }
});
onUnmounted(() => status?.removeEventListener('change', read));
</script>

<template>
    <section class="space-y-5">
        <Heading
            title="Voice"
            description="Tap the microphone on the Timer page, or press Space on the empty line, and say what you are starting."
        />

        <p
            class="rounded-lg bg-secondary px-4 py-3 text-sm font-medium"
            data-test="voice-status"
        >
            <template v-if="!canDictate">
                This browser can't dictate, so Stint hides its microphone
                button. Your keyboard's own microphone key still works.
            </template>
            <template v-else-if="microphone === 'denied'">
                The microphone is blocked for Stint in this browser.
            </template>
            <template v-else-if="microphone === 'granted'">
                This browser can dictate, and Stint may use the microphone.
            </template>
            <template v-else>
                This browser can dictate. It asks for the microphone the first
                time.
            </template>
        </p>

        <dl class="grid gap-5 text-sm">
            <div v-if="canDictate && microphone === 'denied'">
                <dt class="font-medium">How to unblock it</dt>
                <dd class="mt-1 text-muted-foreground">
                    <template v-if="device === 'iphone'">
                        Open the iPhone's Settings, then Apps, Safari,
                        Microphone, and choose Ask or Allow. Then reload Stint.
                    </template>
                    <template v-else>
                        Open the site settings with the icon at the left of the
                        address, set Microphone to Allow, and reload Stint. Also
                        check that your system's privacy settings let this
                        browser use the microphone.
                    </template>
                </dd>
            </div>
            <div v-if="device === 'iphone' && isInstalled">
                <dt class="font-medium">In the Home Screen app</dt>
                <dd class="mt-1 text-muted-foreground">
                    Safari's dictation may not work here. If the microphone
                    button does nothing, use the microphone key on the keyboard,
                    the shortcut above, or Stint in Safari itself.
                </dd>
            </div>
            <div>
                <dt class="font-medium">Where it works</dt>
                <dd class="mt-1 text-muted-foreground">
                    On a computer: Chrome, Edge, Safari and recent Firefox. On a
                    phone: Chrome on Android and Safari on iPhone.
                </dd>
            </div>
            <div>
                <dt class="font-medium">Where the sound goes</dt>
                <dd class="mt-1 text-muted-foreground">
                    The browser turns speech into words, and may send the sound
                    to its maker to do so: Google for Chrome, Microsoft for
                    Edge, Apple for Safari. Where the browser can do it on the
                    device itself, Stint asks for that. Stint only ever gets the
                    words.
                </dd>
            </div>
        </dl>
    </section>
</template>
