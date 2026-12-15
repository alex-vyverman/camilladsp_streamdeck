import streamDeck, { action, SingletonAction, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";
import WebSocket from "ws";

type Connection = { camillaIP?: string; camillaPort?: string };

@action({ UUID: "com.alexander-vyverman.sdcamilladsp.status" })
export class Status extends SingletonAction {
    private keys = new Map<string, WillAppearEvent["action"]>();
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

    override onWillAppear(ev: WillAppearEvent) {
        this.keys.set(ev.action.id, ev.action);
        if (this.keys.size === 1) this.poll();
    }

    override onWillDisappear(ev: WillDisappearEvent) {
        this.keys.delete(ev.action.id);
        if (!this.keys.size) this.stop();
    }

    private stop() {
        clearTimeout(this.timer);
        this.socket?.terminate();
        this.socket = undefined;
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
        const finish = (title = "Offline") => {
            if (ws !== this.socket) return;
            clearTimeout(this.timer);
            this.socket = undefined;
            ws.terminate();
            for (const key of this.keys.values()) {
                key.setTitle(title).catch(error => streamDeck.logger.error(error));
            }
            this.timer = setTimeout(() => this.poll(), 500);
        };
        this.timer = setTimeout(finish, 5000);
        ws.once("open", () => ws.send(JSON.stringify("GetConfigJson")));
        ws.once("error", () => finish());
        ws.once("close", () => finish());
        ws.once("message", data => {
            try {
                const reply = JSON.parse(data.toString()).GetConfigJson;
                const size = JSON.parse(reply.value)?.devices?.chunksize;
                finish(Number.isFinite(size) ? `Chunksize:\n${size}` : "No config");
            } catch {
                finish("No config");
            }
        });
    }
}
