import { action, KeyDownEvent, SingletonAction, DialRotateEvent, DidReceiveSettingsEvent, DialDownEvent, DidReceiveGlobalSettingsEvent, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";
import streamDeck from '@elgato/streamdeck';
import WebSocket from 'ws';


// / <reference path="@elgato/streamdeck" />

// let defVal = 50;
// let reconnectInterval = 5000;
let camIp: string | null = null;
let camPort: number | null = null;
let volValue: number | null = null;
let dimAmount: number | null = null;
let camSocketOpen: boolean = false;
let globSettings: GlobalSettings = {};

interface GlobalSettings {
	camillaIP?: string;
	camillaPort?: string;
	camSocketOpen?: boolean;
	[key: string]: any;
}

interface VolumeResponse {
	SetVolume?: { result: string };
	GetVolume?: {
		value: number;
	};
	AdjustVolume?: {
		value: number;
	};
}

interface WebSocketResponse {
	success: boolean;
	data?: VolumeResponse;
	error?: string;
}


async function handleGlobalSettings(settings: GlobalSettings) {
    streamDeck.logger.info('Received global settings:', JSON.stringify(settings, null, 2));
    globSettings = settings;

    const previousIp = camIp;
    const previousPort = camPort;

    if (settings.camillaIP) {
		camIp = settings.camillaIP;
		streamDeck.logger.info(`Camilla IP: ${camIp}`);
	} else {
		streamDeck.logger.warn('Missing Camilla IP configuration');
	}
    if (settings.camillaPort)  {
		camPort = parseInt(settings.camillaPort);
		streamDeck.logger.info(`Camilla Port: ${camPort}`);
	} else {
		streamDeck.logger.warn('Missing Camilla Port configuration');
	}
    
    if (previousIp !== camIp || previousPort !== camPort) {
        volValue = null;
        dimAmount = null;
    }
    streamDeck.logger.info(`IP: ${previousIp} -> ${camIp}`);
    streamDeck.logger.info(`Port: ${previousPort} -> ${camPort}`);

    if (camIp && camPort) {
        try {
            streamDeck.logger.info(`Attempting to connect to WebSocket at ws://${camIp}:${camPort}`);
            const response = await sendWebSocketMessage(
                camIp,
                camPort,
                '"GetVolume"'
            );

            if (response.success && response.data) {
				camSocketOpen = true;
				if (globSettings.camSocketOpen !== camSocketOpen) {
					globSettings.camSocketOpen = camSocketOpen;
					streamDeck.logger.info('Successfully connected to WebSocket');
					await streamDeck.settings.setGlobalSettings(globSettings);
					streamDeck.logger.info('Updated global settings with connection status');
				}
			
				if ('GetVolume' in response.data && response.data.GetVolume?.value !== undefined) {
					const previousVolume = volValue;
					volValue = Math.round(response.data.GetVolume.value);
					streamDeck.logger.info(`Volume updated: ${previousVolume} -> ${volValue}`);
				} else {
					streamDeck.logger.warn('Invalid GetVolume response structure:', JSON.stringify(response.data, null, 2));
					throw new Error('Invalid response structure from CamillaDSP');
				}
			} else {
				streamDeck.logger.error(`Failed to get initial volume: ${response.error}`);
			}
        } catch (error) {
            streamDeck.logger.error('Failed to initialize connection:', error instanceof Error ? error.message : String(error));
        }
    } else {
        streamDeck.logger.warn('Missing IP or Port configuration:', JSON.stringify({ camIp, camPort }));
    }
}

// Initial settings load
streamDeck.logger.info('Loading initial global settings...');
streamDeck.settings.getGlobalSettings()
    .then(handleGlobalSettings)
    .catch((error) => {
        streamDeck.logger.error('Failed to get global settings:', error instanceof Error ? error.message : String(error));
    });

// Settings change handler
streamDeck.settings.onDidReceiveGlobalSettings((ev: DidReceiveGlobalSettingsEvent<GlobalSettings>) => {
    streamDeck.logger.info('Received settings update event');
	handleGlobalSettings(ev.settings)
        .catch((error) => {
            streamDeck.logger.error('Failed to handle global settings update:', error instanceof Error ? error.message : String(error));
        });
});

async function sendWebSocketMessage(
	ip: string,
	port: number,
	message: string | object
): Promise<WebSocketResponse> {
	return new Promise((resolve) => {
		try {
			const ws = new WebSocket(`ws://${ip}:${port}`);

			const timeoutId = setTimeout(() => {
				ws.close();
				resolve({
					success: false,
					error: 'Connection timeout after 5 seconds'
				});
			}, 5000);

			ws.onopen = () => {
				const messageString = typeof message === 'string'
					? message
					: JSON.stringify(message);

				ws.send(messageString);
			};

			ws.onmessage = (event) => {
				clearTimeout(timeoutId);
				try {
					const data = JSON.parse(event.data.toString());
					resolve({
						success: true,
						data: data
					});
				} catch (e) {
					resolve({
						success: false,
						error: 'Failed to parse response data'
					});
				}
				ws.close();
			};

			ws.onerror = (error) => {
				clearTimeout(timeoutId);
				resolve({
					success: false,
					error: `WebSocket error: ${error}`
				});
				ws.close();
			};

		} catch (error) {
			resolve({
				success: false,
				error: `Failed to create WebSocket connection: ${error}`
			});
		}
	});
}



@action({ UUID: "com.alexander-vyverman.sdcamilladsp.volume" })
export class Volume extends SingletonAction {
	private keys = new Map<string, { label: string; reset?: NodeJS.Timeout }>();

	private async showDirection(ev: WillAppearEvent | DidReceiveSettingsEvent) {
		if (!ev.action.isKey()) return;
		const down = ev.payload.settings.upDown === 'down';
		const label = down ? 'Down' : 'Up';
		clearTimeout(this.keys.get(ev.action.id)?.reset);
		this.keys.set(ev.action.id, { label });
		await Promise.all([
			ev.action.setImage(`imgs/actions/volume/${down ? 'down' : 'up'}.svg`),
			ev.action.setTitle(label)
		]);
	}

	override onWillAppear(ev: WillAppearEvent) { return this.showDirection(ev); }
	override onDidReceiveSettings(ev: DidReceiveSettingsEvent) { return this.showDirection(ev); }

	override onWillDisappear(ev: WillDisappearEvent) {
		clearTimeout(this.keys.get(ev.action.id)?.reset);
		this.keys.delete(ev.action.id);
	}

	override async onKeyDown(ev: KeyDownEvent<Record<string, any>>){
		if (!camIp || !camPort) {
			streamDeck.logger.error('Missing IP or Port configuration');
			return;
		}
		const key = this.keys.get(ev.action.id);
		const step = Math.abs(ev.payload.settings.volumeStep || 1);
		const incrdB = ev.payload.settings.upDown === 'down' ? -step : step;
		const response = await sendWebSocketMessage(
			camIp,
			camPort,
			{ "AdjustVolume": incrdB }
		);
		const level = response.data?.AdjustVolume?.value;
		if (typeof level !== 'number' || !Number.isFinite(level)) return;
		volValue = Math.round(level);
		if (!key || key !== this.keys.get(ev.action.id)) return;
		clearTimeout(key.reset);
		key.reset = setTimeout(() => {
			ev.action.setTitle(key.label).catch(error => streamDeck.logger.error(error));
		}, 3000);
		await ev.action.setTitle(`${volValue} dB`);
	}

	override async onDialRotate(ev: DialRotateEvent<Record<string, any>>) {
		if (!camIp || !camPort) {
			streamDeck.logger.error('Missing IP or Port configuration');
			return;
		}
		if (volValue === null) {
			streamDeck.logger.warn('Volume not yet initialized, skipping dial rotate');
			return;
		}

		const dialVal = volValue + ev.payload.ticks;
		if (dialVal <= 0 && dialVal >= -80) {
			const response = await sendWebSocketMessage(
				camIp,
				camPort,
				{ "AdjustVolume": ev.payload.ticks }
			);

			if (response.success) {
				// Handle successful response
				const data = response.data;
				if (data && data.AdjustVolume) {
					volValue = Math.round(data.AdjustVolume.value);
					ev.action.setFeedback({
						value: volValue,
						indicator: {
							value: ((volValue + 80) / 80) * 100,
							enabled: true
						}
					});
				}
			} else {
				streamDeck.logger.error(response.error);
			}
		}
	}

	override async onDialDown(ev: DialDownEvent<Record<string, any>>) {
		if (!camIp || !camPort) return;
		if (volValue === null) {
			streamDeck.logger.warn('Volume not yet initialized, skipping dial down');
			return;
		}
		
		const dimOn = dimAmount === null;
		const amount = dimAmount ?? Math.min(20, Math.max(0, volValue + 80));
		const target = dimOn ? volValue - amount : Math.min(0, volValue + amount);
		
		const response = await sendWebSocketMessage(
			camIp,
			camPort,
			{ "SetVolume": target }
		);
	
		if (response.data?.SetVolume?.result === "Ok") {
			dimAmount = dimOn ? amount : null;
			volValue = target;
			ev.action.setFeedback({ 
				title: dimOn ? "DIM ON" : "Volume",
				value: volValue,
				indicator: {
					value: ((volValue + 80) / 80) * 100,
					enabled: true
				}
			});
		} else {
			streamDeck.logger.error('Failed to set volume:', response.error);
		}
	}



}
