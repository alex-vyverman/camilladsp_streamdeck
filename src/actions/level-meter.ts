import streamDeck, { action, DialDownEvent, DialRotateEvent, SingletonAction, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";
import WebSocket from "ws";

type Connection = { camillaIP?: string; camillaPort?: string };
type Source = "capture" | "playback";
type Settings = { source?: Source; pair?: number };
type Levels = Record<`${Source}_${"rms" | "peak"}`, number[]>;
type Meter = {
    dial: DialRotateEvent<Settings>["action"];
    source: Source;
    pair: number;
    lastFrame?: string;
};

// The 120 px scale spans -60 to 0 dBFS. CamillaDSP reports silence as -1000.
function width(db: number) {
    return Math.round(Math.max(0, Math.min(120, (db + 60) * 2)));
}

function row(channel: number, y: number, rms: number, peak: number): string {
    if (!Number.isFinite(peak) || !Number.isFinite(rms)) return "";
    const fill = width(rms);
    const marker = width(peak);
    const label = peak <= -1000 ? "−∞" : peak.toFixed(1);
    const color = peak >= 0 ? "#ff515c" : peak >= -6 ? "#ffca50" : "#ffffff";
    return `<g transform="translate(0 ${y})">
        <text x="13" y="15" text-anchor="middle">${channel}</text>
        <rect x="26" width="120" height="18" rx="3" fill="#24303d"/>
        <rect x="26" width="${fill}" height="18" rx="2" fill="url(#scale)"/>
        ${marker ? `<rect x="${24 + marker}" width="2" height="18" fill="${color}"/>` : ""}
        <text x="196" y="15" text-anchor="end" fill="${color}">${label}</text>
    </g>`;
}

function frame(meter: Meter, levels: Levels | undefined, message: string): string {
    const { source, pair } = meter;
    const peak = levels?.[`${source}_peak`] ?? [];
    const rms = levels?.[`${source}_rms`] ?? [];
    const first = pair * 2;
    const bars = row(first + 1, 28, rms[first], peak[first]) + row(first + 2, 55, rms[first + 1], peak[first + 1]);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
        <defs><linearGradient id="scale" gradientUnits="userSpaceOnUse" x1="26" x2="146" y1="0" y2="0">
            <stop stop-color="#16bd99"/><stop offset="0.78" stop-color="#54ed8c"/>
            <stop offset="0.8" stop-color="#ffd34f"/><stop offset="1" stop-color="#ff414d"/>
        </linearGradient></defs>
        <rect width="200" height="100" fill="#090e15"/>
        <g font-family="Arial" font-size="16" font-weight="bold" fill="white">
            <text x="6" y="18" fill="#65d7ff">${source === "capture" ? "INPUT" : "OUTPUT"}</text>
            <text x="195" y="18" text-anchor="end" font-size="13" fill="#bbc9d8">PEAK dBFS</text>
            ${bars || `<text x="100" y="59" text-anchor="middle">${levels ? "No channels" : message}</text>`}
            <g fill="#bbc9d8" font-size="12" text-anchor="middle">
                <text x="26" y="92">-60</text><text x="74" y="92">-36</text>
                <text x="122" y="92">-12</text><text x="146" y="92">0</text>
            </g>
        </g>
    </svg>`;
}

@action({ UUID: "com.alexander-vyverman.sdcamilladsp.level-meter" })
export class LevelMeter extends SingletonAction<Settings> {
    private meters = new Map<string, Meter>();
    private url?: string;
    private socket?: WebSocket;
    private timer?: NodeJS.Timeout;
    private levels?: Levels;

    constructor() {
        super();
        streamDeck.settings.onDidReceiveGlobalSettings<Connection>(ev => this.configure(ev.settings));
        streamDeck.settings.getGlobalSettings<Connection>().then(settings => this.configure(settings))
            .catch(error => streamDeck.logger.error(error));
    }

    private configure({ camillaIP, camillaPort }: Connection) {
        const url = camillaIP && camillaPort ? `ws://${camillaIP}:${camillaPort}` : undefined;
        if (url === this.url) return;
        this.stop();
        this.url = url;
        this.start();
    }

    override onWillAppear(ev: WillAppearEvent<Settings>) {
        if (!ev.action.isDial()) return;
        const { source, pair } = ev.payload.settings;
        this.meters.set(ev.action.id, {
            dial: ev.action, source: source === "capture" ? "capture" : "playback",
            pair: typeof pair === "number" && Number.isInteger(pair) && pair >= 0 ? pair : 0
        });
        if (this.meters.size === 1) this.start();
        else this.draw();
    }

    override onWillDisappear(ev: WillDisappearEvent<Settings>) {
        this.meters.delete(ev.action.id);
        if (!this.meters.size) this.stop();
    }

    override onDialRotate(ev: DialRotateEvent<Settings>) {
        const meter = this.meters.get(ev.action.id);
        if (!meter || !this.levels) return;
        const count = Math.ceil(this.levels[`${meter.source}_peak`].length / 2);
        if (count < 2) return;
        meter.pair = ((meter.pair + ev.payload.ticks) % count + count) % count;
        this.draw();
        return ev.action.setSettings({ source: meter.source, pair: meter.pair });
    }

    override onDialDown(ev: DialDownEvent<Settings>) {
        const meter = this.meters.get(ev.action.id);
        if (!meter) return;
        meter.source = meter.source === "capture" ? "playback" : "capture";
        this.draw();
        return ev.action.setSettings({ source: meter.source, pair: meter.pair });
    }

    private draw(message = "Connecting…") {
        for (const meter of this.meters.values()) {
            const channels = this.levels?.[`${meter.source}_peak`].length;
            if (channels && meter.pair * 2 >= channels) meter.pair = 0;
            const svg = frame(meter, this.levels, message);
            if (svg === meter.lastFrame) continue;
            meter.lastFrame = svg;
            meter.dial.setFeedback({ meter: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` })
                .catch(error => { meter.lastFrame = undefined; streamDeck.logger.error(error); });
        }
    }

    private stop() {
        clearTimeout(this.timer);
        const socket = this.socket;
        this.socket = undefined;
        this.levels = undefined;
        socket?.terminate();
    }

    // SinceLast accumulates peaks per connection. Share one socket across all visible meters.
    private start() {
        if (!this.meters.size || this.socket) return;
        if (!this.url) return this.draw("Set up");
        let ws: WebSocket;
        try {
            ws = new WebSocket(this.url, { handshakeTimeout: 3000 });
        } catch {
            return this.draw("Check address");
        }
        this.socket = ws;
        this.draw();
        const retry = () => {
            if (this.socket !== ws) return;
            this.stop();
            this.draw("Offline");
            this.timer = setTimeout(() => this.start(), 2000);
        };
        const read = () => {
            if (this.socket !== ws || ws.readyState !== WebSocket.OPEN) return;
            ws.send(JSON.stringify("GetSignalLevelsSinceLast"));
            this.timer = setTimeout(retry, 3000);
        };
        ws.once("open", read);
        ws.once("error", retry);
        ws.once("close", retry);
        ws.on("message", raw => {
            if (this.socket !== ws) return;
            clearTimeout(this.timer);
            try {
                const reply = JSON.parse(raw.toString()).GetSignalLevelsSinceLast;
                const data = reply?.value;
                if (reply?.result !== "Ok" || ![data.capture_peak, data.capture_rms, data.playback_peak, data.playback_rms].every(Array.isArray)) {
                    return retry();
                }
                this.levels = data;
                this.draw();
                this.timer = setTimeout(read, 100);
            } catch {
                retry();
            }
        });
    }
}
