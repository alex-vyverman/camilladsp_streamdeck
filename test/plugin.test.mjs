import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { WebSocketServer } from 'ws';
import { resolve } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const uuid = 'com.alexander-vyverman.sdcamilladsp';

test('compiled plugin displays status, sends YAML and restores DIM at the volume floor', { timeout: 10000 }, async t => {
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
        plugin: { uuid, version: '0.2.0.0' }, devices: [{ id: 'deck', type: 7, name: 'Test' }]
    };
    const child = spawn(process.execPath, ['bin/plugin.js', '-port', String(deck.address().port),
        '-pluginUUID', 'test', '-registerEvent', 'registerPlugin', '-info', JSON.stringify(info)],
        { cwd: `${uuid}.sdPlugin`, stdio: 'inherit' });
    t.after(() => child.kill());
    const volumes = [];
    let receivedConfig;
    dsp.on('connection', socket => socket.on('message', raw => {
        const command = JSON.parse(raw);
        const name = typeof command === 'string' ? command : Object.keys(command)[0];
        if (name === 'SetVolume') volumes.push(command.SetVolume);
        if (name === 'SetConfigJson') receivedConfig = JSON.parse(command.SetConfigJson);
        const value = name === 'GetVolume' ? -75 : name === 'GetConfigJson' ? JSON.stringify(config) : undefined;
        socket.send(JSON.stringify({ [name]: { result: 'Ok', value } }));
    }));
    const [client] = await once(deck, 'connection');
    const send = (event, key) => client.send(JSON.stringify({ event, device: 'deck', context: key,
        action: `${uuid}.${key}`, payload: { controller: key === 'volume' ? 'Encoder' : 'Keypad',
            coordinates: { column: 0, row: 0 }, settings: { yamlpath } } }));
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
            if (event === 'setTitle' && context === 'status' && payload.title === 'Chunksize:\n256' && receivedConfig) {
                send('willDisappear', 'status');
                send('dialDown', 'volume');
            }
            if (event === 'setFeedback' && payload.title === 'DIM ON') send('dialDown', 'volume');
            if (event === 'setFeedback' && payload.title === 'Volume') resolve();
        });
    });
    assert.deepEqual(volumes, [-80, -75]);
    assert.deepEqual(receivedConfig, config);
});
