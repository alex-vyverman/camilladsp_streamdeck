import streamDeck, { action, KeyDownEvent, SingletonAction, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";
import { request } from "../camilla";

type Connection = { camillaIP?: string; camillaPort?: string };

@action({ UUID: "com.alexander-vyverman.sdcamilladsp.mute" })
export class Mute extends SingletonAction {
    private keys = new Map<string, WillAppearEvent["action"]>();
    private url?: string;
    private timer?: NodeJS.Timeout;
    private queue = Promise.resolve();
    private lastState?: boolean;

    constructor() {
        super();
        streamDeck.settings.onDidReceiveGlobalSettings<Connection>(ev => this.configure(ev.settings));
        streamDeck.settings.getGlobalSettings<Connection>().then(settings => this.configure(settings))
            .catch(error => streamDeck.logger.error(error));
    }

    private configure({ camillaIP, camillaPort }: Connection) {
        const url = camillaIP && camillaPort ? `ws://${camillaIP}:${camillaPort}` : undefined;
        if (url === this.url) return;
        this.url = url;
        this.refresh();
    }

    override onWillAppear(ev: WillAppearEvent) {
        this.keys.set(ev.action.id, ev.action);
        this.lastState = undefined;
        this.refresh();
    }

    override onWillDisappear(ev: WillDisappearEvent) {
        this.keys.delete(ev.action.id);
        if (!this.keys.size) clearTimeout(this.timer);
    }

    override onKeyDown(ev: KeyDownEvent) {
        if (!this.url) return ev.action.showAlert();
        this.refresh(ev);
    }

    // Serialize presses and reads so a delayed poll cannot overwrite a newer toggle.
    private refresh(press?: KeyDownEvent) {
        clearTimeout(this.timer);
        const url = this.url;
        if (!this.keys.size && !press) return;
        const task = this.queue.then(async () => {
            if (url !== this.url) return;
            const reply = url ? await request(url, press ? { ToggleFaderMute: 0 } : "GetMute") : undefined;
            const value = press && Array.isArray(reply) ? reply[1] : reply;
            const muted = typeof value === "boolean" ? value : undefined;
            if (url !== this.url) return;
            if (muted === undefined && press) await press.action.showAlert();
            if (muted !== undefined && muted === this.lastState) return;
            this.lastState = muted;
            for (const key of this.keys.values()) {
                if (!key.isKey()) continue;
                if (muted !== undefined) await key.setState(muted ? 1 : 0);
                await key.setTitle(!url ? "Set up" : muted === undefined ? "Offline" : muted ? "Muted" : "Mute");
            }
        }).catch(error => { streamDeck.logger.error(error); });
        this.queue = task;
        task.then(() => {
            if (task !== this.queue) return;
            if (this.keys.size && this.url) this.timer = setTimeout(() => this.refresh(), 1000);
        });
    }
}
