import streamDeck, { action, DialDownEvent, DialRotateEvent, DidReceiveSettingsEvent, SingletonAction, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";
import { request } from "../camilla";

type Connection = { camillaIP?: string; camillaPort?: string };
type Settings = { aux?: string | number };
type Fader = { volume: number; mute: boolean };
type Dial = DialRotateEvent<Settings>["action"];

@action({ UUID: "com.alexander-vyverman.sdcamilladsp.aux-fader" })
export class AuxFader extends SingletonAction<Settings> {
    private dials = new Map<string, { dial: Dial; aux: number }>();
    private url?: string;
    private timer?: NodeJS.Timeout;
    private revision = 0;

    constructor() {
        super();
        streamDeck.settings.onDidReceiveGlobalSettings<Connection>(ev => this.configure(ev.settings));
        streamDeck.settings.getGlobalSettings<Connection>().then(settings => this.configure(settings))
            .catch(error => streamDeck.logger.error(error));
    }

    private configure({ camillaIP, camillaPort }: Connection) {
        const url = camillaIP && camillaPort ? `ws://${camillaIP}:${camillaPort}` : undefined;
        if (this.url === url) return;
        this.url = url;
        this.refresh();
    }

    private select(ev: WillAppearEvent<Settings> | DidReceiveSettingsEvent<Settings>) {
        if (!ev.action.isDial()) return;
        const aux = Number(ev.payload.settings.aux ?? 1);
        if (!Number.isInteger(aux) || aux < 1 || aux > 4) {
            this.dials.delete(ev.action.id);
            return ev.action.setFeedback({ title: "Select Aux", value: "—", indicator: { enabled: false } });
        }
        this.dials.set(ev.action.id, { dial: ev.action, aux });
        this.refresh();
    }

    override onWillAppear(ev: WillAppearEvent<Settings>) { return this.select(ev); }
    override onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>) { return this.select(ev); }
    override onWillDisappear(ev: WillDisappearEvent<Settings>) {
        this.dials.delete(ev.action.id);
        if (!this.dials.size) clearTimeout(this.timer);
    }

    override onDialRotate(ev: DialRotateEvent<Settings>) {
        if (ev.payload.ticks) return this.change(ev.action, ev.payload.ticks);
    }

    override onDialDown(ev: DialDownEvent<Settings>) { return this.change(ev.action); }

    private async change(dial: Dial, ticks?: number) {
        const target = this.dials.get(dial.id);
        const url = this.url;
        if (!url || !target) return dial.showAlert();
        const { aux } = target;
        const reply = await request(url, ticks === undefined ? { ToggleFaderMute: aux } : { AdjustFaderVolume: [aux, ticks] });
        if (url !== this.url || target !== this.dials.get(dial.id)) return;
        if (!Array.isArray(reply) || reply[0] !== aux) await dial.showAlert();
        this.refresh();
    }

    // One snapshot covers every visible dial, including changes from other controllers.
    private async refresh() {
        clearTimeout(this.timer);
        const revision = ++this.revision;
        if (!this.dials.size) return;
        const states = this.url ? await request(this.url, "GetFaders") : undefined;
        if (revision !== this.revision) return;
        for (const { dial, aux } of this.dials.values()) {
            const state: Fader | undefined = Array.isArray(states) ? states[aux] : undefined;
            const valid = state && Number.isFinite(state.volume) && typeof state.mute === "boolean";
            dial.setFeedback({
                title: `Aux ${aux}${valid && state.mute ? " · Muted" : ""}`,
                value: valid ? `${Number(state.volume.toFixed(1))} dB` : this.url ? "Offline" : "Set up",
                indicator: { enabled: !!valid, value: valid ? (state.volume + 150) / 2 : 0 }
            }).catch(error => streamDeck.logger.error(error));
        }
        if (this.url && this.dials.size) this.timer = setTimeout(() => this.refresh(), 1000);
    }
}
