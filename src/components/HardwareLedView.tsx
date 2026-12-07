import { useState, useRef, useEffect, type FormEvent } from 'react';
import { Usb, Power, Mic, Square, Lightbulb, PlugZap, Send, Copy, Check } from 'lucide-react';
import type { LedState } from '../types/NEHA';
import { ApiError, nehaApi } from '../lib/api';
import {
  isSpeechRecognitionSupported,
  listenOnce,
  speakText,
  stopSpeaking,
} from '../lib/voiceEngine';
import {
  connectSerialPort,
  disconnectSerialPort,
  isSerialPortConnected,
  isWebSerialSupported,
  sendSerialLine,
} from '../lib/webSerial';

interface HardwareLedViewProps {
  token: string;
  ledState: LedState | null;
  onRefresh: () => Promise<void>;
  onUnauthorized: () => void;
}

type HardwareVoiceStatus = 'idle' | 'ready' | 'listening' | 'speaking';

const ARDUINO_SKETCH = `int ledPin = 13;  // Built-in LED on pin 13

void setup() {
  pinMode(ledPin, OUTPUT); // Set LED pin as output
  Serial.begin(9600);      // Start serial communication at 9600 bps
}

void loop() {
  if (Serial.available() > 0) {
    String command = Serial.readStringUntil('\\n'); // Read the incoming command
    command.trim();

    if (command == "turn on the led") {
      digitalWrite(ledPin, HIGH);  // Turn LED ON
    }
    else if (command == "turn off the led") {
      digitalWrite(ledPin, LOW);   // Turn LED OFF
    }
  }
}`;

export function HardwareLedView({
  token,
  ledState,
  onRefresh,
  onUnauthorized,
}: HardwareLedViewProps) {
  const [portConnected, setPortConnected] = useState(() => isSerialPortConnected());
  const [busy, setBusy] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<HardwareVoiceStatus>('idle');
  const [lastHeard, setLastHeard] = useState<string | null>(null);
  const [commandInput, setCommandInput] = useState('');
  const [copiedSketch, setCopiedSketch] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const serialSupported = isWebSerialSupported();

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopSpeaking();
    };
  }, []);

  async function connectArduinoSerial() {
    setFeedback(null);
    if (!serialSupported) {
      setFeedback({
        kind: 'err',
        text: 'Web Serial API is unavailable in this browser. Commands will still update the server hardware state.',
      });
      return;
    }

    try {
      await connectSerialPort(9600);
      setPortConnected(true);
      setFeedback({
        kind: 'ok',
        text: 'Connected to USB Serial port at 9600 baud.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text:
          err instanceof Error
            ? `Serial port connection cancelled or blocked: ${err.message}`
            : 'Unable to open USB Serial port.',
      });
    }
  }

  async function disconnectArduinoSerial() {
    await disconnectSerialPort();
    setPortConnected(false);
    setFeedback({ kind: 'ok', text: 'Disconnected USB Serial port.' });
  }

  async function writeSerialLine(command: 'turn on the led' | 'turn off the led'): Promise<boolean> {
    return sendSerialLine(command);
  }

  async function dispatchLedCommand(
    command: 'turn on the led' | 'turn off the led',
    speakFeedback: boolean,
  ) {
    setBusy(true);
    setFeedback(null);
    try {
      const sentOverUsb = await writeSerialLine(command);
      await nehaApi.sendLedCommand(
        token,
        command,
        sentOverUsb ? 'web-serial' : 'relay',
        sentOverUsb ? 'USB-Serial' : 'COM3',
      );
      await onRefresh();
      const spoken = command === 'turn on the led' ? 'Turning on the LED.' : 'Turning off the LED.';
      setFeedback({
        kind: 'ok',
        text: sentOverUsb
          ? `${spoken} Sent "${command}\\n" over USB Serial (9600 baud).`
          : `${spoken} Logged "${command}\\n" on COM3 relay.`,
      });
      if (speakFeedback) {
        setVoiceStatus('speaking');
        await speakText(spoken, 'en-IN');
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to send LED command.',
      });
    } finally {
      setBusy(false);
    }
  }

  function stopVoiceController() {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    stopSpeaking();
    setVoiceStatus('idle');
  }

  async function startVoiceController() {
    if (voiceStatus !== 'idle') {
      stopVoiceController();
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      setFeedback({
        kind: 'err',
        text: 'Browser speech recognition is unavailable here. Use Chrome/Edge or click the LED buttons directly.',
      });
      return;
    }

    setFeedback(null);
    const controller = new AbortController();
    abortRef.current = controller;

    setVoiceStatus('ready');
    await speakText('I am ready to control the LED.', 'en-IN');

    while (!controller.signal.aborted) {
      setVoiceStatus('listening');
      let heard: string | null = null;
      try {
        heard = await listenOnce('en-IN', controller.signal);
      } catch (err) {
        setFeedback({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Microphone access failed.',
        });
        break;
      }

      if (controller.signal.aborted) break;
      if (!heard) continue;

      const lower = heard.toLowerCase();
      setLastHeard(heard);

      if (lower.includes('turn on the led')) {
        await dispatchLedCommand('turn on the led', true);
      } else if (lower.includes('turn off the led')) {
        await dispatchLedCommand('turn off the led', true);
      } else if (lower.includes('stop') || lower.includes('exit')) {
        setVoiceStatus('speaking');
        await speakText('Goodbye!', 'en-IN');
        break;
      } else {
        setVoiceStatus('speaking');
        await speakText("Sorry, I didn't understand that command.", 'en-IN');
      }
    }

    abortRef.current = null;
    setVoiceStatus('idle');
  }

  const isLedOn = ledState?.ledOn ?? false;
  const logs = ledState?.logs ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Arduino Serial & Voice LED Controller
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            9600 baud Serial TX · Web Serial USB bridge + en-IN Voice Command Loop
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {portConnected ? (
            <button
              type="button"
              onClick={() => void disconnectArduinoSerial()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <PlugZap className="h-4 w-4 text-emerald-500" />
              Disconnect Serial
            </button>
          ) : (
            <button
              type="button"
              disabled={!serialSupported}
              onClick={() => void connectArduinoSerial()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Usb className="h-4 w-4" />
              {serialSupported ? 'Connect Arduino USB' : 'Web Serial Unavailable'}
            </button>
          )}

          <button
            type="button"
            onClick={() => void startVoiceController()}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              voiceStatus === 'idle'
                ? 'bg-sky-600 text-white hover:bg-sky-700'
                : 'bg-red-600 text-white hover:bg-red-700'
            }`}
          >
            {voiceStatus === 'idle' ? (
              <>
                <Mic className="h-4 w-4" />
                Start LED Voice Control
              </>
            ) : (
              <>
                <Square className="h-4 w-4" />
                Stop Voice ({voiceStatus})
              </>
            )}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-xs ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Hardware Instrument Panel */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pin 13 LED Output
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {portConnected ? 'Web Serial · 9600 baud' : `${ledState?.portLabel ?? 'COM3'} · 9600 baud`}
              </p>
            </div>
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-xl border transition-colors ${
                isLedOn
                  ? 'border-amber-400 bg-amber-500/15 text-amber-500'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-400'
              }`}
            >
              <Lightbulb className="h-6 w-6" />
            </div>
          </div>

          <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">Hardware State</dt>
              <dd
                className={`font-mono font-semibold ${
                  isLedOn
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {isLedOn ? 'HIGH (LED ON)' : 'LOW (LED OFF)'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">Voice Phrases</dt>
              <dd className="font-mono text-slate-700 dark:text-slate-300">
                turn on / off the led · stop
              </dd>
            </div>
            {lastHeard && (
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Last Recognized</dt>
                <dd className="font-mono text-slate-900 dark:text-slate-100">{lastHeard}</dd>
              </div>
            )}
          </dl>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void dispatchLedCommand('turn on the led', true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Power className="h-4 w-4" />
              Turn On LED
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void dispatchLedCommand('turn off the led', true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Power className="h-4 w-4" />
              Turn Off LED
            </button>
          </div>

          <form
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              const lower = commandInput.trim().toLowerCase();
              if (!lower || busy) return;
              setLastHeard(commandInput.trim());
              setCommandInput('');
              if (lower.includes('turn on the led')) {
                await dispatchLedCommand('turn on the led', true);
              } else if (lower.includes('turn off the led')) {
                await dispatchLedCommand('turn off the led', true);
              } else if (lower.includes('stop') || lower.includes('exit')) {
                stopVoiceController();
                setFeedback({ kind: 'ok', text: 'Goodbye!' });
                await speakText('Goodbye!', 'en-IN');
              } else {
                setFeedback({ kind: 'err', text: "Sorry, I didn't understand that command." });
                await speakText("Sorry, I didn't understand that command.", 'en-IN');
              }
            }}
            className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder='Type "turn on the led" or "turn off the led"...'
              aria-label="Test LED command phrase"
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !commandInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </section>

        {/* Serial TX Frame Log */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Serial TX Frames
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {logs.length} frames
            </span>
          </div>

          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No serial frames transmitted yet. Click Turn On LED or start Voice Control above.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Payload</th>
                    <th className="px-4 py-2.5 font-medium">Transport</th>
                    <th className="px-4 py-2.5 font-medium">Result</th>
                    <th className="px-4 py-2.5 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {logs.slice(0, 12).map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-2.5 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {item.payload}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {item.transport}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={
                            item.ledOn
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-slate-600 dark:text-slate-400'
                          }
                        >
                          {item.ledOn ? 'LED ON' : 'LED OFF'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(item.timestamp).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Arduino Sketch Reference */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Arduino Pin 13 Firmware Sketch (9600 bps)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Upload this sketch to your board to respond to "turn on the led" and "turn off the led".
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(ARDUINO_SKETCH);
                setCopiedSketch(true);
                setTimeout(() => setCopiedSketch(false), 1800);
              } catch {
                // Ignore clipboard restriction
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedSketch ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Sketch
              </>
            )}
          </button>
        </div>
        <pre className="overflow-x-auto bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-100">
          <code>{ARDUINO_SKETCH}</code>
        </pre>
      </section>
    </div>
  );
}
