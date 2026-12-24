'use strict';

// Answer of the message "help" for AI agents and script authors:
// https://github.com/ioBroker/ioBroker.docs/blob/master/docs/en/dev/adapterhelp.md
// Keep it true for the code: onMessage and onStateChange in main.js, and the objects main.js creates.

/**
 * The commands onMessage answers; write = it changes something
 *
 * @type {{ command: string; write: boolean }[]}
 */
const COMMANDS = [{ command: 'help', write: false }];

const HELP = `ioBroker.blustream-mfp: controls one Blustream presentation switcher, HDMI/HDBaseT matrix, video-wall processor
or USB/KVM matrix (MFP, AMF, WMF, C, CMX, HMX, PRO, SW, MX44VW, MX44KVM series) over telnet or RS232. An agent can
route sources to displays, switch outputs, volume and mute, recall presets, and read back what the device reports.

Commands (sendTo blustream-mfp.0):
- help {}: this text; answer {help, commands}
All control is done by writing states, not by commands.

States (blustream-mfp.0.*). Write with ack false. Which states exist depends on the model (info.model): list the
objects of the instance before acting and use only those. For a string state with common.states, write one of its
keys, e.g. "01" for HDMI 1; the values are the names to show to the user.
- info.connection (boolean, read-only): the device answers; false after 2 unanswered STATUS polls or when the
  connection is lost. info.model (string): the configured model.
  info.lastSent / info.lastReceived / info.rawResponse (string, read-only): last command, last reply line, last
  multi-line reply.
- output.<n>.source (string): the input shown on output <n> (1 to 16; single-output switches have only output.1).
  output.allSource (string, matrices): route one input to every output at once.
- output.<n>.enabled (boolean): output on or off. output.<n>.poc (boolean, HDBaseT matrices): power over cable.
- output.<n>.audioSource, output.<n>.audioVolume (0-100), output.<n>.arcMode, output.<n>.audioMute (HMX-18G
  audio matrix; output.<n>.audioMute also on PRO matrices). input.<n>.audioEmbed (PRO matrices): ORG, ANA or AUTO.
- output.<n>.cecEnabled, input.<n>.cecEnabled (boolean); output.<n>.cecAction, input.<n>.cecAction (string, e.g.
  PON, POFF, VOLUP): sends that CEC key to the display or source once. cec.input<n> (boolean, AMF): CEC on input n.
- input.<n>.edidProfile (number 0-40): EDID preset of input n. input.<n>.edidCopyFrom (number): copy the EDID of
  that output to input n; 0 does nothing. input.<n>.type (string, video wall): HDMI or VGA.
- videowall.mode, videowall.vwSource, videowall.audioSource (string), output.<n>.bezelLeft, output.<n>.bezelRight,
  output.<n>.bezelTop, output.<n>.bezelBottom (number 0-100): video-wall/multi-view layout and bezel correction.
- output.<n>.brightness, output.<n>.contrast (0-99), output.<n>.pictureMode, output.<n>.colourTemp,
  output.<n>.videoMute (boolean), output.<n>.audioMix (AMF picture controls). output.<n>.sidebar (boolean, WMF).
- output.mode, output.bypass (boolean), output.resolution, output.aspectRatio, output.zoom (0-8),
  output.overscan (0-8), output.freqMode, output.displayMode, output.layout: scaler of presentation switchers.
- audio.volume (number 0 to common.max), audio.mute (boolean), audio.source, audio.pcmMode, audio.mode,
  audio.output, audio.hdmi.input<n>, audio.rx.input<n>. On units without a mute command audio.mute stores the
  volume in audio.preMuteVolume and sets the volume to 0. On SW42DA audio.volume/mute/arcMode are read-only.
- microphone.volume (0-100), microphone.mute (boolean), microphone.mixMode, microphone.autoBg (boolean),
  microphone.bgVolume (0-100), microphone.bgDelay (1-20 s), microphone.rampUp, microphone.rampDown (0-20).
- system.power (boolean): device on or standby. system.videoMute (boolean): blank the picture.
  system.ir, system.key, system.lcd, system.osd, system.beep, system.debug, system.autoSwitch (boolean),
  system.ir232, system.standbyMode (boolean), system.standbyDelay (0-30), system.noSignalStandby (boolean),
  system.noSignalDelay (300-10800 s), system.pocOutput (boolean): device settings.
- presets.apply, presets.save, presets.clear (number 1-9): recall, store or delete that preset.
- commands.getStatus, commands.vgaAutoAdjust, commands.homeScreen, system.reboot, network.reboot (button, write
  true): read the status now, auto-adjust VGA, show the home screen, restart the device, restart its network.
- commands.raw (string): sends the text as a device command, unchecked.
- network.dhcp, network.lan<n>.dhcp (boolean), network.ip, network.gateway, network.subnet (string),
  wifi.enabled (boolean), wifi.frequency, wifi.channel, wifi.ssid, wifi.password (string, write-only).
- system.telnetNegotiation (boolean): telnet handling of the adapter itself, not a device setting.
- gpio.*, usb.cascade* (read-only, MX44KVM): GPIO modes and USB cascade.

How to talk to the user:
- If there are several blustream-mfp instances, ask which device (room) is meant. Say input and output names
  from common.states and common.name, not numbers.
- A write is only a request: the STATUS poll (every 30 s by default) and some device replies update the states
  with ack true. Commands written while the device is disconnected are sent when it connects again. Say that the
  command was sent, and check info.connection and the state afterwards before saying it worked.
- Ask before system.power false, system.reboot, network.reboot, presets.save and presets.clear (they overwrite),
  and before changing network.* or wifi.*: a wrong address or turning off DHCP can make the device unreachable.
- Write commands.raw and system.telnetNegotiation only on the user's explicit request.`;

module.exports = { COMMANDS, HELP };
