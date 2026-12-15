import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { WebSocketServer } from 'ws';
import { resolve } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const uuid = 'com.alexander-vyverman.sdcamilladsp';

test('compiled plugin cycles status, sends YAML, restores DIM and tracks main mute', { timeout: 10000 }, async t => {
    const deck = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    const dsp = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    t.after(() => {
        for (const server of [deck, dsp]) {
            for (const socket of server.clients) socket.terminate();
            server.close();
        }
    });
    await Promise.all([once(deck, 'listening'), once(dsp, 'listening')]);
    const config = { devices: { chunksize: 256 } };
    const dir = mkdtempSync(resolve(tmpdir(), 'camilla-test-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const yamlpath = resolve(dir, 'example.yaml');
    writeFileSync(yamlpath, 'devices:\n  chunksize: 256\n');
    const settings = { camillaIP: '127.0.0.1', camillaPort: String(dsp.address().port), camSocketOpen: true };
    const info = {
        application: { version: '6.9.0.0', platform: 'mac', language: 'en' },
        plugin: { uuid, version: '0.3.0.0' }, devices: [{ id: 'deck', type: 7, name: 'Test' }]
    };
    const child = spawn(process.execPath, ['bin/plugin.js', '-port', String(deck.address().port),
        '-pluginUUID', 'test', '-registerEvent', 'registerPlugin', '-info', JSON.stringify(info)],
        { cwd: `${uuid}.sdPlugin`, stdio: 'inherit' });
    t.after(() => child.kill());
    const volumes = [];
    let receivedConfig;
    const toggles = [];
    const faders = Array.from({ length: 5 }, (_, index) => ({ volume: -index, mute: false }));
    const auxWrites = [];
    const levels = { playback_rms: [-21, -1000, -7, -4], playback_peak: [-12.5, -1000, -3, 0.4],
        capture_rms: [-40], capture_peak: [-30.2] };
    const meterSockets = new Set();
    const readings = { GetMute: false, GetVolume: -75, GetConfigJson: JSON.stringify(config), GetBufferLevel: 128,
        GetClippedSamples: 0, GetProcessingLoad: 21.5496, GetRateAdjust: 1.000012 };
    dsp.on('connection', socket => socket.on('message', raw => {
        const command = JSON.parse(raw);
        const name = typeof command === 'string' ? command : Object.keys(command)[0];
        if (name === 'SetVolume') volumes.push(command.SetVolume);
        if (name === 'SetConfigJson') receivedConfig = JSON.parse(command.SetConfigJson);
        let value = readings[name];
        if (name === 'AdjustVolume') {
            readings.GetVolume += command.AdjustVolume;
            value = readings.GetVolume;
        }
        if (name === 'GetSignalLevelsSinceLast') {
            meterSockets.add(socket);
            value = levels;
        }
        if (name === 'GetFaders') value = faders;
        if (name === 'AdjustFaderVolume') {
            const [aux, ticks] = command.AdjustFaderVolume;
            auxWrites.push(command);
            faders[aux].volume += ticks;
            value = [aux, faders[aux].volume];
        }
        if (name === 'ToggleFaderMute' && command.ToggleFaderMute !== 0) {
            const aux = command.ToggleFaderMute;
            auxWrites.push(command);
            faders[aux].mute = !faders[aux].mute;
            value = [aux, faders[aux].mute];
        } else if (name === 'ToggleFaderMute') {
            toggles.push(command.ToggleFaderMute);
            readings.GetMute = !readings.GetMute;
            value = [0, readings.GetMute];
        }
        socket.send(JSON.stringify({ [name]: { result: 'Ok', value } }));
    }));
    const [client] = await once(deck, 'connection');
    const send = (event, key) => client.send(JSON.stringify({ event, device: 'deck', context: key,
        action: `${uuid}.${key}`, payload: { controller: key === 'volume' ? 'Encoder' : 'Keypad',
            coordinates: { column: 0, row: 0 }, settings: { yamlpath } } }));
    const titles = ['Chunksize:\n256', 'Buffer\n128', 'Clipped\n0', 'Load\n21.5%', 'Rate adj.\n1.000012', 'Chunksize:\n256'];
    const saved = [];
    const muteStates = [];
    await new Promise(resolve => {
        let started = false;
        client.on('message', raw => {
            const { event, context, payload } = JSON.parse(raw);
            if (event === 'getGlobalSettings') {
                client.send(JSON.stringify({ event: 'didReceiveGlobalSettings', payload: { settings } }));
                if (started) return;
                started = true;
                for (const key of ['status', 'volume', 'change-config']) send('willAppear', key);
                send('keyDown', 'change-config');
            }
            if (event === 'setSettings' && context === 'status') saved.push(payload.statusCommand);
            if (event === 'setTitle' && context === 'status' && receivedConfig) {
                assert.equal(payload.title, titles.shift());
                if (titles.length) return send('keyDown', 'status');
                send('willDisappear', 'status');
                send('dialDown', 'volume');
            }
            if (event === 'setFeedback' && payload.title === 'DIM ON') send('dialDown', 'volume');
            if (event === 'setFeedback' && payload.title === 'Volume') send('willAppear', 'mute');
            if (event === 'setState' && context === 'mute') {
                muteStates.push(payload.state);
                if (muteStates.length <= 2) send('keyDown', 'mute');
                else if (muteStates.length === 3) readings.GetMute = true; // Another controller mutes.
                else resolve();
            }
        });
    });
    assert.deepEqual(volumes, [-80, -75]);
    assert.deepEqual(toggles, [0, 0]);
    assert.deepEqual(muteStates, [0, 1, 0, 1]);
    assert.deepEqual(saved, ['GetBufferLevel', 'GetClippedSamples', 'GetProcessingLoad', 'GetRateAdjust', 'GetConfigJson']);
    assert.deepEqual(receivedConfig, config);

    await t.test('volume keys change direction immediately and keep the icon during feedback', async () => {
        const key = (event, upDown) => client.send(JSON.stringify({ event, context: 'volume-key',
            device: 'deck', action: `${uuid}.volume`, payload: { controller: 'Keypad',
                coordinates: { column: 1, row: 0 }, settings: { upDown, volumeStep: 2 } } }));
        const images = [];
        await new Promise(resolve => {
            function check(raw) {
                const { context, event, payload } = JSON.parse(raw);
                if (context !== 'volume-key') return;
                if (event === 'setImage') images.push(payload.image);
                if (event !== 'setTitle') return;
                if (payload.title === 'Up') key('didReceiveSettings', 'down');
                if (payload.title === 'Down') key('keyDown', 'down');
                if (payload.title === '-77 dB') {
                    client.off('message', check);
                    key('willDisappear', 'down');
                    resolve();
                }
            }
            client.on('message', check);
            key('willAppear', 'up');
        });
        assert.deepEqual(images, ['imgs/actions/volume/up.svg', 'imgs/actions/volume/down.svg']);
    });

    await t.test('two aux dials stay independent when the dropdown changes', async () => {
        const dial = (event, context, aux, ticks) => client.send(JSON.stringify({ event, context,
            device: 'deck', action: `${uuid}.aux-fader`, payload: { controller: 'Encoder',
                coordinates: { column: context === 'left' ? 0 : 1, row: 0 }, settings: { aux }, ticks } }));
        const displays = new Map();
        const waitFor = (context, title, value) => new Promise(resolve => {
            function check(raw) {
                const msg = JSON.parse(raw);
                if (msg.event !== 'setFeedback') return;
                displays.set(msg.context, msg.payload.title);
                if (msg.context === context && msg.payload.title === title && msg.payload.value === value) {
                    client.off('message', check);
                    resolve();
                }
            }
            client.on('message', check);
        });
        dial('willAppear', 'left', '2');
        dial('willAppear', 'right', '3');
        await waitFor('right', 'Aux 3', '-3 dB');
        dial('dialRotate', 'left', '2', -3);
        await waitFor('left', 'Aux 2', '-5 dB');
        dial('didReceiveSettings', 'left', '4');
        await waitFor('left', 'Aux 4', '-4 dB');
        dial('dialDown', 'left', '4');
        await waitFor('left', 'Aux 4 · Muted', '-4 dB');
        dial('dialRotate', 'right', '3', 2);
        await waitFor('right', 'Aux 3', '-1 dB');
        assert.equal(displays.get('left'), 'Aux 4 · Muted');
        assert.deepEqual(auxWrites, [{ AdjustFaderVolume: [2, -3] }, { ToggleFaderMute: 4 }, { AdjustFaderVolume: [3, 2] }]);
    });

    await t.test('live meters share a connection, wrap pairs and switch to mono input', async () => {
        const meter = (event, context, ticks) => client.send(JSON.stringify({ event, context,
            device: 'deck', action: `${uuid}.level-meter`, payload: { controller: 'Encoder',
                coordinates: { column: context === 'a' ? 2 : 3, row: 0 }, settings: {}, ticks } }));
        const nextFrame = context => new Promise(resolve => {
            function check(raw) {
                const msg = JSON.parse(raw);
                if (msg.event !== 'setFeedback' || msg.context !== context || !msg.payload.meter) return;
                const svg = Buffer.from(msg.payload.meter.split(',')[1], 'base64').toString();
                if (svg.includes('Connecting')) return;
                client.off('message', check);
                resolve(svg);
            }
            client.on('message', check);
        });
        meter('willAppear', 'a');
        const first = await nextFrame('a');
        assert.match(first, /OUTPUT/);
        assert.match(first, /-12\.5/);
        assert.match(first, /−∞/);
        meter('willAppear', 'b');
        assert.equal(await nextFrame('b'), first);
        meter('dialRotate', 'a', -1);
        assert.match(await nextFrame('a'), />0\.4</);
        meter('dialDown', 'a');
        const mono = await nextFrame('a');
        assert.match(mono, /INPUT/);
        assert.match(mono, /-30\.2/);
        levels.playback_peak[0] = -5.1;
        assert.match(await nextFrame('b'), /-5\.1/);
        assert.equal(meterSockets.size, 1);
        const closed = once([...meterSockets][0], 'close');
        meter('willDisappear', 'a');
        meter('willDisappear', 'b');
        await closed;
    });
});
