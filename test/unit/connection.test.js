'use strict';

// Connection liveness (info.connection follows the device's STATUS answers), reconnect backoff,
// log-once, and the model rebuild that keeps the user's common.custom settings.

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { expect } = require('chai');
const { MODEL_DEFINITIONS } = require('../../lib/models');

// Same loader as mfpStatus.test.js: stub adapter-core and export the class.
function loadAdapterClass() {
    const mainPath = path.join(__dirname, '..', '..', 'main.js');
    const src = fs
        .readFileSync(mainPath, 'utf8')
        .replace(/if \(require\.main !== module\)[\s\S]*$/, 'module.exports = BlustreamAdapter;');
    const origLoad = Module._load;
    Module._load = function (request, ...rest) {
        if (request === '@iobroker/adapter-core') {
            return { Adapter: class {} };
        }
        return origLoad.call(this, request, ...rest);
    };
    try {
        const m = new Module(mainPath, module);
        m.filename = mainPath;
        m.paths = Module._nodeModulePaths(path.dirname(mainPath));
        m._compile(src, mainPath);
        return m.exports;
    } finally {
        Module._load = origLoad;
    }
}

const Adapter = loadAdapterClass();

function makeAdapter(config = {}) {
    const adapter = Object.create(Adapter.prototype);
    const states = {};
    const logs = [];
    const timers = [];
    const written = [];
    Object.assign(adapter, {
        namespace: 'blustream-mfp.0',
        config: { connectionType: 'ip', reconnectInterval: 10000, pollingInterval: 30000, ...config },
        modelDef: MODEL_DEFINITIONS.mfp72,
        connected: true,
        socket: { write: cmd => written.push(cmd) },
        commandQueue: [],
        isProcessingQueue: false,
        currentCommand: null,
        commandTimeout: null,
        reconnectTimer: null,
        pollingTimer: null,
        receiveBuffer: '',
        _deviceAnswering: null,
        _missedPolls: 0,
        _connectFailures: 0,
        _lastError: '',
        log: {
            debug: m => logs.push(['debug', m]),
            info: m => logs.push(['info', m]),
            warn: m => logs.push(['warn', m]),
            error: m => logs.push(['error', m]),
        },
        setState: (id, val) => {
            states[id] = val;
            return Promise.resolve();
        },
        setTimeout: (fn, ms) => {
            timers.push({ fn, ms });
            return timers.length;
        },
        clearTimeout() {},
        clearInterval() {},
        connect() {},
    });
    return { adapter, states, logs, timers, written };
}

describe('connection liveness', () => {
    it('sets info.connection when the device answers, not when the transport opens', () => {
        const { adapter, states } = makeAdapter();
        adapter.markDeviceAnswering();
        expect(states['info.connection']).to.equal(true);
    });

    it('clears info.connection after 2 unanswered STATUS polls and warns once', () => {
        const { adapter, states, logs, timers } = makeAdapter();
        adapter.markDeviceAnswering();
        for (let i = 0; i < 4; i++) {
            adapter.sendCommand('STATUS');
            timers.pop().fn(); // the 5 s command timeout fires: no answer
        }
        expect(states['info.connection']).to.equal(false);
        expect(logs.filter(l => l[0] === 'warn' && l[1].startsWith('Device has not answered'))).to.have.length(1);
        // timeouts after the device is known to be silent are debug only
        expect(logs.filter(l => l[0] === 'warn' && l[1].startsWith('Command timeout'))).to.have.length(2);

        adapter.markDeviceAnswering();
        expect(states['info.connection']).to.equal(true);
        expect(logs.some(l => l[0] === 'info' && l[1] === 'Device is answering again')).to.equal(true);
    });

    it('logs the return of a device after the connection was lost', () => {
        const { adapter, states, logs } = makeAdapter();
        adapter.markDeviceAnswering();
        adapter.connectionLost();
        expect(states['info.connection']).to.equal(false);
        adapter.markDeviceAnswering();
        expect(states['info.connection']).to.equal(true);
        expect(logs.some(l => l[0] === 'info' && l[1] === 'Device is answering again')).to.equal(true);
    });

    it('does not count a single lost answer', () => {
        const { adapter, states, timers } = makeAdapter();
        adapter.markDeviceAnswering();
        adapter.sendCommand('STATUS');
        timers.pop().fn();
        adapter.markDeviceAnswering();
        adapter.sendCommand('STATUS');
        timers.pop().fn();
        expect(states['info.connection']).to.equal(true);
    });

    it('treats any received line as an answer', () => {
        const { adapter, states } = makeAdapter();
        adapter._matrixParser = { feed: () => [] };
        adapter.handleData('Please Input Your Command :\r\n');
        expect(states['info.connection']).to.equal(true);
    });
});

describe('reconnect', () => {
    it('backs off exponentially up to 5 minutes and resets when the device answers', () => {
        const { adapter, timers } = makeAdapter();
        const delays = [];
        for (let i = 0; i < 8; i++) {
            adapter.scheduleReconnect();
            delays.push(timers.at(-1).ms);
            adapter.reconnectTimer = null; // the timer fired
        }
        expect(delays).to.deep.equal([10000, 20000, 40000, 80000, 160000, 300000, 300000, 300000]);
        adapter.markDeviceAnswering();
        adapter.scheduleReconnect();
        expect(timers.at(-1).ms).to.equal(10000);
    });

    it('schedules once when error and close both report one failure', () => {
        const { adapter, timers } = makeAdapter();
        adapter.connectionLost();
        adapter.connectionLost();
        expect(timers).to.have.length(1);
        expect(adapter._connectFailures).to.equal(1);
    });

    it('logs an outage once, then at debug until the device answers', () => {
        const { adapter, logs } = makeAdapter();
        adapter.logConn('Socket error: ECONNREFUSED', 'error');
        adapter.scheduleReconnect();
        adapter.reconnectTimer = null;
        adapter.logConn('Socket error: ECONNREFUSED', 'error');
        expect(logs.filter(l => l[0] === 'error')).to.have.length(1);
        expect(logs.filter(l => l[0] === 'debug' && l[1].startsWith('Socket error'))).to.have.length(1);
    });

    it('keeps the socket idle timeout longer than the polling interval', () => {
        const { adapter } = makeAdapter({ pollingInterval: 300000 });
        expect(adapter.pollIntervalMs()).to.equal(300000);
        expect(makeAdapter({ pollingInterval: 1 }).adapter.pollIntervalMs()).to.equal(5000);
        const src = fs.readFileSync(path.join(__dirname, '..', '..', 'main.js'), 'utf8');
        expect(src).to.include('this.socket.setTimeout(this.pollIntervalMs() + 30000)');
    });
});

describe('model rebuild', () => {
    /**
     * A fake objects DB around the adapter, running setupModelStates for a model change.
     *
     * @param {Record<string, any>} existing objects before the start, by relative id
     */
    async function rebuild(existing) {
        const { adapter, logs } = makeAdapter();
        const db = { ...existing };
        const deleted = [];
        Object.assign(adapter, {
            modelDef: MODEL_DEFINITIONS.mfp72,
            getObjectAsync: id => Promise.resolve(db[id] || null),
            setObject: (id, obj) => {
                db[id] = obj;
                return Promise.resolve();
            },
            setObjectNotExistsAsync: (id, obj) => {
                db[id] = db[id] || obj;
                return Promise.resolve();
            },
            getAdapterObjectsAsync: () =>
                Promise.resolve(Object.fromEntries(Object.entries(db).map(([id, o]) => [`blustream-mfp.0.${id}`, o]))),
            delObjectAsync: id => {
                deleted.push(id);
                delete db[id];
                return Promise.resolve();
            },
            getStateAsync: () => Promise.resolve(null),
        });
        adapter.config.deviceModel = 'mfp72';
        await adapter.setupModelStates('C66', 3);
        return { db, deleted, logs };
    }

    const history = { 'history.0': { enabled: true } };

    it('replaces the objects the new model creates and keeps common.custom and common.smartName', async () => {
        const smartName = { en: 'Projector switcher', smartType: 'SWITCH' };
        const { db } = await rebuild({
            'system.power': { type: 'state', common: { role: 'state', name: 'old', custom: history, smartName } },
        });
        expect(db['system.power'].common.role).to.equal('switch.power');
        expect(db['system.power'].common.custom).to.deep.equal(history);
        expect(db['system.power'].common.smartName).to.deep.equal(smartName);
        expect(db['system.power'].common.name).to.not.equal('old');
    });

    it('deletes objects the new model no longer creates, but keeps those with common.custom', async () => {
        const { db, deleted, logs } = await rebuild({
            'output.9': { type: 'channel', common: { name: 'Output 9' } },
            'output.9.source': { type: 'state', common: { name: 'x' } },
            'output.10': { type: 'channel', common: { name: 'Output 10' } },
            'output.10.source': { type: 'state', common: { name: 'x', custom: history } },
            'commands.raw': { type: 'state', common: { name: 'raw' } },
        });
        expect(deleted).to.include.members(['output.9.source', 'output.9']);
        expect(db['output.10.source']).to.exist;
        expect(db['output.10'], 'the channel above a kept state').to.exist;
        expect(db['commands.raw'], 'outside the model tree').to.exist;
        expect(logs.some(l => l[0] === 'warn' && l[1].startsWith('Keeping output.10.source'))).to.equal(true);
    });

    it('sets the corrected roles', async () => {
        const { db } = await rebuild({});
        expect(db['audio.preMuteVolume'].common.role).to.equal('value.volume');
    });
});
