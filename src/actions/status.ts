import streamDeck, { action, KeyDownEvent, SingletonAction, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";
import WebSocket from "ws";

type Connection = { camillaIP?: string; camillaPort?: string };
const views = [
    { command: "GetConfigJson", label: "Chunksize:" },
    { command: "GetBufferLevel", label: "Buffer" },
    { command: "GetClippedSamples", label: "Clipped" },
    { command: "GetProcessingLoad", label: "Load" },
    { command: "GetRateAdjust", label: "Rate adj." }
] as const;
type View = typeof views[number];
type Settings = { statusCommand?: string };

function formatTitle(view: View, value: unknown): string {
    if (view.command === "GetConfigJson") {
        try {
            const size = JSON.parse(String(value))?.devices?.chunksize;
            if (Number.isFinite(size)) return `${view.label}\n${size}`;
        } catch { /* No active configuration. */ }
        return "No config";
    }
    if (typeof value !== "number" || !Number.isFinite(value)) return `${view.label}\nN/A`;
    if (view.command === "GetProcessingLoad") return `${view.label}\n${value.toFixed(1)}%`;
    if (view.command === "GetRateAdjust") return `${view.label}\n${value.toFixed(6)}`;
    return `${view.label}\n${value}`;
}

@action({ UUID: "com.alexander-vyverman.sdcamilladsp.status" })
export class Status extends SingletonAction<Settings> {
    private keys = new Map<string, { key: WillAppearEvent<Settings>["action"]; view: View }>();
    private url?: string;
    private timer?: NodeJS.Timeout;
    private socket?: WebSocket;

    constructor() {
        super();
        streamDeck.settings.onDidReceiveGlobalSettings<Connection>(ev => this.configure(ev.settings));
        streamDeck.settings.getGlobalSettings<Connection>().then(settings => this.configure(settings))
            .catch(error => streamDeck.logger.error(error));
    }

    private configure({ camillaIP, camillaPort }: Connection) {
        const url = camillaIP && camillaPort ? `ws://${camillaIP}:${camillaPort}` : undefined;
        if (this.url === url) return;
        this.stop();
        this.url = url;
        this.poll();
    }

    override onWillAppear(ev: WillAppearEvent<Settings>) {
        const view = views.find(v => v.command === ev.payload.settings.statusCommand) ?? views[0];
        this.keys.set(ev.action.id, { key: ev.action, view });
        this.stop();
        this.poll();
    }

    override async onKeyDown(ev: KeyDownEvent<Settings>) {
        const entry = this.keys.get(ev.action.id);
        if (!entry) return;
        entry.view = views[(views.indexOf(entry.view) + 1) % views.length];
        this.stop();
        this.poll();
        await ev.action.setSettings({ ...ev.payload.settings, statusCommand: entry.view.command });
    }

    override onWillDisappear(ev: WillDisappearEvent<Settings>) {
        this.keys.delete(ev.action.id);
        if (!this.keys.size) this.stop();
    }

    private stop() {
        clearTimeout(this.timer);
        const socket = this.socket;
        this.socket = undefined;
        socket?.terminate();
    }

    private poll() {
        if (!this.keys.size || !this.url || this.socket) return;
        let ws: WebSocket;
        try {
            ws = new WebSocket(this.url);
        } catch (error) {
            streamDeck.logger.error(error);
            return;
        }
        this.socket = ws;
        // Share a single request between keys displaying the same reading.
        const pending = new Set(Array.from(this.keys.values(), entry => entry.view));
        const display = (view: View, title: string) => {
            for (const entry of this.keys.values()) {
                if (entry.view === view) entry.key.setTitle(title).catch(error => streamDeck.logger.error(error));
            }
        };
        const finish = () => {
            if (ws !== this.socket) return;
            this.stop();
            for (const view of pending) display(view, "Offline");
            this.timer = setTimeout(() => this.poll(), 500);
        };
        this.timer = setTimeout(finish, 5000);
        ws.once("open", () => {
            for (const view of pending) ws.send(JSON.stringify(view.command));
        });
        ws.once("error", finish);
        ws.once("close", finish);
        ws.on("message", data => {
            if (ws !== this.socket) return;
            try {
                const reply = JSON.parse(data.toString());
                for (const view of pending) {
                    if (!Object.hasOwn(reply, view.command)) continue;
                    pending.delete(view);
                    display(view, formatTitle(view, reply[view.command]?.value));
                }
                if (!pending.size) finish();
            } catch {
                finish();
            }
        });
    }
}
