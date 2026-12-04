# Devices and agents

A device in Esvyra is a phone or an emulator the team works with. Each one gets
an internal serial (`ESV-SAM-2612-7KQ4X`), separate from the hardware serial.

## Profiles and paired devices

| State | Meaning |
| --- | --- |
| Not paired | A record only. No agent has paired, so Esvyra can't see or reach it. Its status is set by hand. |
| Online | A paired agent sent a heartbeat in the last 3 minutes. |
| In use | Online and marked busy (by hand, or by a model automation linked to it). |
| Offline | Paired, but no heartbeat for 3 minutes. The scheduler worker marks it. |

Type is either **Physical phone** or **Emulator or simulator**, chosen when the
device is added.

## Pairing protocol

There is no Esvyra agent app yet. Any program you run on, or next to, the device
(for example an Android test harness using ADB) can act as its agent.

1. A Manager or above clicks **Pair** on the device. Esvyra shows a one-time
   code like `7KQ4-X2MP`, valid for 15 minutes. Only its hash is stored.
2. The agent exchanges it for a device token:

   ```http
   POST /api/agent/pair
   Content-Type: application/json

   { "code": "7KQ4-X2MP", "agentVersion": "1.0.0", "osVersion": "Android 15",
     "screen": { "width": 1080, "height": 2400 },
     "capabilities": { "adb": true, "uiautomator": true } }
   ```

   Response `201`: `{ "deviceId", "name", "serial", "token", "heartbeatSeconds": 60 }`.
   The token starts with `esv_dev_` and is shown once; Esvyra stores only its
   SHA-256 hash. The code can't be used again.
3. The agent sends a heartbeat every minute:

   ```http
   POST /api/agent/heartbeat
   Authorization: Bearer esv_dev_...

   { "agentVersion": "1.0.1" }
   ```

   Any of `agentVersion`, `osVersion`, `screen` and `capabilities` may be sent
   to update them. Capability keys Esvyra keeps: `adb`, `uiautomator`,
   `xcuitest`, `appium`, `screenshots`, `installApps`, `launchApps`.

**Unpair** revokes the token at once. Pairing again issues a new token when the
new agent connects. The pairing route allows 10 attempts per minute per IP.

## Scope

Pairing tells Esvyra a device exists and is reachable. It does not run anything
on the device yet; remote execution arrives with workflows (Phase 3) and is
limited to apps you own or are permitted to test. Esvyra does not drive social
apps such as Instagram on devices, and accounts are never assigned to phones.
See `docs/accounts.md`.
