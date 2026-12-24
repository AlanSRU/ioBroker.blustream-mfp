'use strict';

// Keeps the answer of the message "help" (lib/help.js) in step with the code it describes
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { COMMANDS, HELP } = require('../../lib/help');

// Windows checkouts have CRLF line endings
const mainSource = fs.readFileSync(path.join(__dirname, '../../main.js'), 'utf8').replace(/\r\n/g, '\n');

/**
 * @param {string} signature the first line of the method, with its indentation
 * @returns {string} the source of that method of main.js
 */
function methodOfMain(signature) {
    const start = mainSource.indexOf(signature);
    const end = mainSource.indexOf('\n    }\n', start);
    assert.ok(start >= 0 && end > start, `${signature.trim()} not found in main.js`);
    return mainSource.slice(start, end);
}

/** @returns {string[]} the commands of the switch in onMessage of main.js */
function commandsOfMain() {
    return [...methodOfMain('    onMessage(obj) {').matchAll(/case '([^']+)':/g)].map(m => m[1]);
}

/**
 * Turns a state pattern of onStateChange into the ids the help text uses, e.g.
 * ^output\.(\d+)\.bezel(Left|Right)$ into output.<n>.bezelLeft and output.<n>.bezelRight
 *
 * @param {string} pattern the source of the regular expression
 * @returns {string[]} the ids
 */
function idsOfPattern(pattern) {
    let ids = [
        pattern
            .replace(/^\^|\$$/g, '')
            .replace(/\(\\d\+?\)/g, '<n>')
            .replace(/\\\./g, '.'),
    ];
    for (;;) {
        const group = /\(([^()]+)\)/.exec(ids[0]);
        if (!group) {
            return ids;
        }
        ids = ids.flatMap(id => group[1].split('|').map(alt => id.replace(group[0], alt)));
    }
}

/** @returns {string[]} every state id onStateChange of main.js acts on */
function statesOfMain() {
    const source = methodOfMain('    async onStateChange(id, state) {');
    const cases = [...source.matchAll(/case '([^']+\.[^']+)':/g)].map(m => m[1]);
    const equals = [...source.matchAll(/stateId === '([^']+)'/g)].map(m => m[1]);
    const patterns = [...source.matchAll(/stateId\.match\(\s*\/(.+?)\/,?\s*\)/g)].flatMap(m => idsOfPattern(m[1]));
    return [...cases, ...equals, ...patterns];
}

describe('help message', () => {
    it('lists exactly the commands onMessage answers', () => {
        const fromMain = commandsOfMain();
        assert.ok(fromMain.length > 0, 'no case found in onMessage');
        assert.deepEqual(COMMANDS.map(c => c.command).sort(), fromMain.sort());
    });

    it('names every command', () => {
        for (const { command } of COMMANDS) {
            assert.ok(HELP.includes(`- ${command} `), command);
        }
    });

    it('names every state onStateChange acts on', () => {
        const states = statesOfMain();
        assert.ok(states.length > 50, `only ${states.length} states found in onStateChange`);
        assert.ok(states.includes('output.<n>.bezelLeft'), 'the patterns were not expanded');
        for (const id of states) {
            assert.ok(HELP.includes(id), id);
        }
    });

    it('keeps the lines short', () => {
        for (const line of HELP.split('\n')) {
            assert.ok(line.length <= 120, line);
        }
    });
});
