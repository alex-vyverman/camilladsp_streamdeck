import WebSocket from "ws";

type Command = "GetMute" | "GetFaders" | { ToggleFaderMute: number } | { AdjustFaderVolume: [number, number] };

export function request(url: string, command: Command): Promise<unknown> {
    const name = typeof command === "string" ? command : Object.keys(command)[0];
    return new Promise(resolve => {
        let ws: WebSocket;
        try {
            ws = new WebSocket(url);
        } catch {
            return resolve(undefined);
        }
        const finish = (value?: unknown) => {
            clearTimeout(timeout);
            resolve(value);
            ws.terminate();
        };
        const timeout = setTimeout(finish, 3000);
        ws.once("open", () => ws.send(JSON.stringify(command)));
        ws.once("error", () => finish());
        ws.once("close", () => finish());
        ws.once("message", raw => {
            try {
                const reply = JSON.parse(raw.toString())[name];
                finish(reply?.result === "Ok" ? reply.value : undefined);
            } catch {
                finish();
            }
        });
    });
}
