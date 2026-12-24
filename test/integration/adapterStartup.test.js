'use strict';

const assert = require('node:assert/strict');
const path = require('path');
const { tests } = require('@iobroker/testing');

tests.integration(path.join(__dirname, '../..'), {
    defineAdditionalTests({ suite }) {
        suite('message "help"', getHarness => {
            it('answers without a configured device', async () => {
                const harness = getHarness();
                await harness.startAdapterAndWait();
                await harness.enableSendTo();
                /** @type {any} */
                const answer = await new Promise(resolve => harness.sendTo('blustream-mfp.0', 'help', {}, resolve));
                assert.equal(typeof answer.help, 'string');
                assert.ok(answer.help.startsWith('ioBroker.blustream-mfp:'));
                assert.deepEqual(answer.commands, [{ command: 'help', write: false }]);
            }).timeout(60000);

            it('answers an unknown command with an error', async () => {
                const harness = getHarness();
                await harness.startAdapterAndWait();
                await harness.enableSendTo();
                /** @type {any} */
                const answer = await new Promise(resolve => harness.sendTo('blustream-mfp.0', 'foo', {}, resolve));
                assert.equal(answer.error, 'Unknown command: foo');
            }).timeout(60000);
        });
    },
});
