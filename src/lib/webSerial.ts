export interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable: WritableStream<Uint8Array> | null;
}

interface NavigatorWithSerial {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
  };
}

let activePort: SerialPortLike | null = null;

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as NavigatorWithSerial).serial);
}

export function isSerialPortConnected(): boolean {
  return activePort !== null && activePort.writable !== null;
}

export async function connectSerialPort(baudRate: number = 9600): Promise<void> {
  const nav = navigator as NavigatorWithSerial;
  if (!nav.serial) {
    throw new Error('Web Serial API is unavailable in this browser.');
  }
  if (activePort) {
    await disconnectSerialPort();
  }
  const port = await nav.serial.requestPort();
  await port.open({ baudRate });
  activePort = port;
}

export async function disconnectSerialPort(): Promise<void> {
  if (activePort) {
    try {
      await activePort.close();
    } catch {
      // Ignore close errors
    }
    activePort = null;
  }
}

export async function sendSerialLine(line: string): Promise<boolean> {
  if (!activePort || !activePort.writable) {
    return false;
  }
  const writer = activePort.writable.getWriter();
  try {
    await writer.write(new TextEncoder().encode(`${line}\n`));
    return true;
  } finally {
    writer.releaseLock();
  }
}
