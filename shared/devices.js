// Phone catalogue for the Devices page: pick an OS, then a brand, then a model.
// Recent and common models only; "Other" lets people type their own.

export const OS = [
  { id: "android", name: "Android" },
  { id: "ios", name: "iOS" },
];

export const BRANDS = [
  { id: "apple", name: "Apple", os: "ios", code: "APL", models: ["iPhone 17 Pro Max", "iPhone 17 Pro", "iPhone Air", "iPhone 17", "iPhone 16 Pro Max", "iPhone 16 Pro", "iPhone 16 Plus", "iPhone 16", "iPhone 16e", "iPhone 15 Pro Max", "iPhone 15 Pro", "iPhone 15", "iPhone 14", "iPhone 13", "iPhone SE (3rd gen)"] },
  { id: "samsung", name: "Samsung", os: "android", code: "SAM", models: ["Galaxy S25 Ultra", "Galaxy S25+", "Galaxy S25", "Galaxy S25 Edge", "Galaxy S24 Ultra", "Galaxy S24", "Galaxy Z Fold7", "Galaxy Z Flip7", "Galaxy A56", "Galaxy A36", "Galaxy A16"] },
  { id: "google", name: "Google", os: "android", code: "GOO", models: ["Pixel 10 Pro XL", "Pixel 10 Pro", "Pixel 10", "Pixel 9 Pro XL", "Pixel 9 Pro", "Pixel 9", "Pixel 9a", "Pixel 8a"] },
  { id: "xiaomi", name: "Xiaomi", os: "android", code: "XIA", models: ["Xiaomi 15 Ultra", "Xiaomi 15", "Xiaomi 14T Pro", "Redmi Note 14 Pro+", "Redmi Note 14", "POCO F7 Pro", "POCO X7"] },
  { id: "oneplus", name: "OnePlus", os: "android", code: "ONE", models: ["OnePlus 13", "OnePlus 13R", "OnePlus Nord 5", "OnePlus Nord CE5"] },
  { id: "motorola", name: "Motorola", os: "android", code: "MOT", models: ["edge 60 Pro", "edge 60", "razr 60 ultra", "moto g85", "moto g56"] },
  { id: "oppo", name: "OPPO", os: "android", code: "OPP", models: ["Find X8 Pro", "Find X8", "Reno14 Pro", "Reno14", "A5 Pro"] },
  { id: "vivo", name: "vivo", os: "android", code: "VIV", models: ["X200 Pro", "X200", "V50", "Y29"] },
  { id: "honor", name: "HONOR", os: "android", code: "HON", models: ["Magic7 Pro", "Magic7 Lite", "400 Pro", "400"] },
  { id: "huawei", name: "Huawei", os: "android", code: "HUA", models: ["Pura 80 Pro", "Mate X6", "nova 13"] },
  { id: "sony", name: "Sony", os: "android", code: "SON", models: ["Xperia 1 VII", "Xperia 10 VI"] },
  { id: "nothing", name: "Nothing", os: "android", code: "NTH", models: ["Phone (3)", "Phone (3a) Pro", "Phone (3a)", "CMF Phone 2 Pro"] },
  { id: "realme", name: "realme", os: "android", code: "RLM", models: ["GT 7 Pro", "14 Pro+", "C75"] },
];

export const brandById = (id) => BRANDS.find((b) => b.id === id);
export const brandsFor = (os) => BRANDS.filter((b) => b.os === os);

// Crockford base32: no I, L, O or U, so serials read aloud cleanly.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

// ESV-SAM-2612-7KQ4X: brand code, year and month registered, 5 random characters.
export function makeSerial(brandId, date = new Date(), random = Math.random) {
  const code = brandById(brandId)?.code ?? "DEV";
  const yymm = `${String(date.getUTCFullYear()).slice(2)}${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  let tail = "";
  for (let i = 0; i < 5; i++) tail += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return `ESV-${code}-${yymm}-${tail}`;
}

// ---------- Device identity and agents ----------

export const DEVICE_KINDS = [
  { id: "PHYSICAL", name: "Physical phone" },
  { id: "VIRTUAL", name: "Emulator or simulator" },
];

// A paired device that hasn't sent a heartbeat for this long counts as offline.
export const STALE_AFTER_MS = 3 * 60_000;
export const PAIRING_TTL_MINUTES = 15;

// 8 characters, shown as XXXX-XXXX. Same alphabet as serials.
export function makePairingCode(random = Math.random) {
  let code = "";
  for (let i = 0; i < 8; i++) code += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

// What people type: any case, with or without the dash, O for 0, I or L for 1.
export function normalizePairingCode(input) {
  return String(input ?? "")
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

// How the app should describe a device right now.
//   profile  never paired: a record only, status set by hand
//   online / busy / offline  from the paired agent's heartbeats
export function deviceState(device, now = new Date()) {
  if (!device.pairedAt) return "profile";
  const seen = device.lastSeenAt ? new Date(device.lastSeenAt).getTime() : 0;
  if (now.getTime() - seen > STALE_AFTER_MS) return "offline";
  return device.status === "busy" ? "busy" : "online";
}
