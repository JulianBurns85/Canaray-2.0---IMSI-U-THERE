import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { CollectError, snapshotFromTelephonyDump } from "./dumpsys";
import type { Snapshot } from "../src/lib/engine/types";

const execFileAsync = promisify(execFile);

export type CollectResult =
  | { ok: true; snapshots: Snapshot[]; device: string }
  | { ok: false; reason: string };

function argValue(flag: string): string | null {
  const index = process.argv.indexOf(flag);
  if (index < 0 || index + 1 >= process.argv.length) return null;
  return process.argv[index + 1];
}

async function adb(args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("adb", args, {
      timeout: 15000,
      maxBuffer: 2_000_000,
    });
    return stdout;
  } catch (error) {
    const message = error instanceof Error ? error.message : "adb failed";
    if (/ENOENT/.test(message)) {
      throw new CollectError("adb is not installed on this machine.");
    }
    throw new CollectError(`adb could not read the phone: ${message}`);
  }
}

export async function phoneStatus(): Promise<CollectResult> {
  try {
    const listing = await adb(["devices"]);
    const devices = listing
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("List of devices"))
      .filter((line) => /\tdevice$/.test(line) || / device /.test(line) || line.endsWith("\tdevice"));
    if (devices.length === 0) {
      return {
        ok: false,
        reason: "No phone is connected over adb. This machine cannot read a phone radio.",
      };
    }
    return { ok: true, snapshots: [], device: devices[0].split(/\s+/)[0] };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof CollectError ? error.message : "The phone status could not be read.",
    };
  }
}

async function readDump(serial: string): Promise<string> {
  return adb(["-s", serial, "shell", "dumpsys", "telephony.registry"]);
}

export async function collectSnapshots(options: {
  count?: number;
  intervalMs?: number;
  dumpPath?: string;
}): Promise<CollectResult> {
  const count = Math.min(Math.max(options.count ?? 1, 1), 20);
  const intervalMs = Math.max(options.intervalMs ?? 2500, 500);

  try {
    if (options.dumpPath) {
      const dump = await readFile(options.dumpPath, "utf8");
      return {
        ok: true,
        device: "dump-file",
        snapshots: [snapshotFromTelephonyDump(dump)],
      };
    }

    const status = await phoneStatus();
    if (!status.ok) return status;

    const snapshots: Snapshot[] = [];
    for (let index = 0; index < count; index += 1) {
      const dump = await readDump(status.device);
      snapshots.push(snapshotFromTelephonyDump(dump));
      if (index + 1 < count) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
    }
    return { ok: true, device: status.device, snapshots };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof CollectError ? error.message : "The phone observations could not be read.",
    };
  }
}

async function main() {
  const dumpPath = argValue("--from-dump") ?? undefined;
  const outPath = argValue("--out");
  const count = Number(argValue("--count") ?? "1");
  const statusOnly = process.argv.includes("--status");

  const result = statusOnly
    ? await phoneStatus()
    : await collectSnapshots({
        count: Number.isFinite(count) ? count : 1,
        dumpPath,
      });

  if (!result.ok) {
    console.error(result.reason);
    process.exitCode = 1;
    return;
  }

  if (statusOnly) {
    console.log(`Phone connected over adb: ${result.device}`);
    return;
  }

  const payload = {
    collector: "canary-readonly",
    source: "phone",
    snapshots: result.snapshots,
  };
  const text = `${JSON.stringify(payload, null, 2)}\n`;
  if (outPath) await writeFile(outPath, text);
  else process.stdout.write(text);
}

const invokedDirectly = process.argv[1]?.includes("collector/collect");
if (invokedDirectly) {
  void main();
}
