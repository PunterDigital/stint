<script setup lang="ts">
import { Head, usePage } from '@inertiajs/vue3';
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui';
import { computed, ref } from 'vue';
import Heading from '@/components/Heading.vue';
import CopyField from '@/components/settings/CopyField.vue';
import InstallApp from '@/components/settings/InstallApp.vue';
import ShortcutRecipe from '@/components/settings/ShortcutRecipe.vue';
import StepItem from '@/components/settings/StepItem.vue';
import StepList from '@/components/settings/StepList.vue';
import TokenList from '@/components/settings/TokenList.vue';
import type { WidgetToken } from '@/components/settings/TokenList.vue';
import TokenMaker from '@/components/settings/TokenMaker.vue';
import VoiceHelp from '@/components/settings/VoiceHelp.vue';

defineProps<{
    tokens: WidgetToken[];
    apiUrl: string;
}>();

const page = usePage();
const newToken = computed(() => page.flash.newToken ?? null);

const devices = [
    { value: 'iphone', label: 'iPhone' },
    { value: 'mac', label: 'Mac' },
    { value: 'android', label: 'Android' },
    { value: 'windows', label: 'Windows' },
] as const;

type Device = (typeof devices)[number]['value'];

function thisDevice(): Device {
    const agent = navigator.userAgent;

    if (/Android/.test(agent)) {
        return 'android';
    }

    if (/iPhone|iPad|iPod/.test(agent)) {
        return 'iphone';
    }

    if (/Macintosh/.test(agent)) {
        // An iPad says it is a Mac, but no Mac has a touch screen.
        return navigator.maxTouchPoints > 1 ? 'iphone' : 'mac';
    }

    return 'windows';
}

const here = thisDevice();
const device = ref<Device>(here);
</script>

<template>
    <Head title="Widgets" />

    <section class="space-y-6">
        <Heading
            title="Widgets"
            description="A button on your phone or computer that starts the timer without opening Stint first. Pick your device and follow the steps once."
        />

        <TabsRoot v-model="device" class="space-y-8">
            <TabsList
                class="grid grid-cols-4 gap-1 rounded-xl bg-secondary p-1"
                aria-label="Your device"
            >
                <TabsTrigger
                    v-for="item in devices"
                    :key="item.value"
                    :value="item.value"
                    class="min-h-11 rounded-lg px-1 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs"
                >
                    {{ item.label }}
                </TabsTrigger>
            </TabsList>

            <TabsContent
                v-for="apple in ['iphone', 'mac'] as const"
                :key="apple"
                :value="apple"
                class="space-y-6 outline-none"
            >
                <p class="text-sm text-muted-foreground">
                    A web app can't add a widget of its own here, so Apple's
                    Shortcuts app does it: you tap, say the task, and a
                    notification tells you it started.
                </p>

                <StepList>
                    <StepItem
                        :number="1"
                        title="Make a token, the key that lets the shortcut in"
                    >
                        <TokenMaker
                            :new-token="newToken"
                            :device="apple === 'iphone' ? 'iPhone' : 'Mac'"
                        />
                    </StepItem>
                    <StepItem
                        :number="2"
                        title="In Shortcuts, make a new shortcut with these four actions"
                    >
                        <ShortcutRecipe
                            :api-url="apiUrl"
                            :new-token="newToken"
                        />
                    </StepItem>
                    <StepItem
                        :number="3"
                        title="Name it “Start stint” and run it once"
                    >
                        <p class="text-sm">
                            Say “test, hashtag setup”. Allow the microphone and
                            the connection to Stint when it asks.
                        </p>
                    </StepItem>
                    <StepItem
                        v-if="apple === 'iphone'"
                        :number="4"
                        title="Put it where your thumb is"
                    >
                        <dl class="grid gap-3 text-sm">
                            <div>
                                <dt class="font-medium">Home Screen widget</dt>
                                <dd>
                                    Touch and hold an empty spot, tap Edit, then
                                    Add Widget. Pick Shortcuts and the small
                                    size. Touch and hold the new widget, tap
                                    Edit Widget and choose Start stint.
                                </dd>
                            </div>
                            <div>
                                <dt class="font-medium">Action button</dt>
                                <dd>
                                    On an iPhone that has one: Settings, Action
                                    Button, swipe to Shortcut, then Choose a
                                    Shortcut.
                                </dd>
                            </div>
                            <div>
                                <dt class="font-medium">Siri</dt>
                                <dd>Say “Start stint”.</dd>
                            </div>
                        </dl>
                    </StepItem>
                    <StepItem v-else :number="4" title="Put it one click away">
                        <dl class="grid gap-3 text-sm">
                            <div>
                                <dt class="font-medium">Menu bar</dt>
                                <dd>
                                    Open the shortcut, click the info button (i)
                                    and turn on Pin in Menu Bar.
                                </dd>
                            </div>
                            <div>
                                <dt class="font-medium">From any app</dt>
                                <dd>
                                    In the same place, click Add Keyboard
                                    Shortcut and press the keys you want.
                                </dd>
                            </div>
                        </dl>
                    </StepItem>
                    <StepItem :number="5" title="Make a second one to stop">
                        <p class="text-sm">
                            Duplicate the shortcut and name it “Stop stint”.
                            Delete Dictate Text, delete the text field under
                            Request Body, and change the URL to one of these:
                        </p>
                        <CopyField
                            label="Stop what is running"
                            :value="`${apiUrl}/stop`"
                        />
                        <CopyField
                            label="Stop, or start the last task again"
                            :value="`${apiUrl}/toggle`"
                        />
                    </StepItem>
                </StepList>

                <div class="space-y-2 border-t border-border pt-6">
                    <h3 class="font-medium">Stint as an app</h3>
                    <p v-if="apple === 'iphone'" class="text-sm">
                        In Safari, tap Share (it can be behind the ••• button),
                        then Add to Home Screen.
                    </p>
                    <template v-else>
                        <InstallApp :on-this-device="here === 'mac'">
                            In Safari, choose File, then Add to Dock. In Chrome
                            or Edge, use the install icon in the address bar.
                        </InstallApp>
                        <p class="text-sm text-muted-foreground">
                            Right-click its Dock icon for “Start by voice”. In
                            Chrome, Edge and Firefox a running stint can also
                            float above your other windows: press Mini window on
                            the Timer page.
                        </p>
                    </template>
                </div>
            </TabsContent>

            <TabsContent value="android" class="space-y-6 outline-none">
                <StepList>
                    <StepItem :number="1" title="Install Stint">
                        <InstallApp :on-this-device="here === 'android'">
                            Open Stint in Chrome on your phone, tap the ⋮ menu,
                            then Add to Home screen, then Install.
                        </InstallApp>
                    </StepItem>
                    <StepItem
                        :number="2"
                        title="Touch and hold its icon, then tap “Start by voice”"
                    >
                        <p class="text-sm">
                            Stint opens and listens. On most phones you can also
                            drag “Start by voice” out of that menu, so it
                            becomes a button of its own.
                        </p>
                    </StepItem>
                </StepList>

                <div class="space-y-6 border-t border-border pt-6">
                    <div class="space-y-1">
                        <h3 class="font-medium">
                            A button that doesn't open Stint
                        </h3>
                        <p class="text-sm text-muted-foreground">
                            A web app can't add a widget here. The free app HTTP
                            Shortcuts can, and it needs a token.
                        </p>
                    </div>
                    <StepList>
                        <StepItem :number="1" title="Make a token">
                            <TokenMaker
                                :new-token="newToken"
                                device="Android"
                            />
                        </StepItem>
                        <StepItem
                            :number="2"
                            title="In HTTP Shortcuts, make a shortcut with method POST"
                        >
                            <CopyField
                                label="URL: stop, or start the last task again"
                                :value="`${apiUrl}/toggle`"
                            />
                            <p class="text-sm">
                                Add a request header named Authorization with
                                the header value from step 1.
                            </p>
                        </StepItem>
                        <StepItem
                            :number="3"
                            title="Place it on your Home screen as a widget"
                        >
                            <p class="text-sm">
                                For a button that asks what you are starting,
                                make another one that ends in
                                <code class="rounded bg-muted px-1.5 py-0.5"
                                    >/start</code
                                >
                                and has a Text Input variable as its request
                                body.
                            </p>
                        </StepItem>
                    </StepList>
                </div>
            </TabsContent>

            <TabsContent value="windows" class="space-y-6 outline-none">
                <StepList>
                    <StepItem :number="1" title="Install Stint">
                        <InstallApp :on-this-device="here === 'windows'">
                            Open Stint in Chrome or Edge and use the install
                            icon in the address bar.
                        </InstallApp>
                    </StepItem>
                    <StepItem :number="2" title="Pin it to the taskbar">
                        <p class="text-sm">
                            Right-click its icon for “Start by voice”.
                        </p>
                    </StepItem>
                    <StepItem :number="3" title="Keep the clock in sight">
                        <p class="text-sm">
                            While something runs, press Mini window on the Timer
                            page. A small clock with a Stop button stays above
                            your other windows.
                        </p>
                    </StepItem>
                </StepList>
            </TabsContent>
        </TabsRoot>
    </section>

    <section v-if="tokens.length" class="space-y-5">
        <Heading
            title="Your tokens"
            description="One per device, so you can remove a lost phone without touching the rest. A token ends after six months without use."
        />
        <TokenList :tokens="tokens" />
    </section>

    <VoiceHelp :device="here" />
</template>
