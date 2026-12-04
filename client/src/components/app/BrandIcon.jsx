import {
  siAndroid,
  siApple,
  siDiscord,
  siDropbox,
  siFacebook,
  siGoogle,
  siGoogleanalytics,
  siGoogledrive,
  siHonor,
  siHuawei,
  siInstagram,
  siMotorola,
  siNotion,
  siOneplus,
  siOnlyfans,
  siOppo,
  siPaypal,
  siReddit,
  siSamsung,
  siSony,
  siStripe,
  siTelegram,
  siThreads,
  siTiktok,
  siVivo,
  siX,
  siXiaomi,
  siYoutube,
  siZapier,
} from "simple-icons";

// Brand marks from Simple Icons (CC0), imported one by one so the bundle only
// carries these. Simple Icons doesn't ship Microsoft or Slack marks, so those
// two are drawn here in their brand colours.
const SI = {
  instagram: siInstagram,
  facebook: siFacebook,
  tiktok: siTiktok,
  x: siX,
  youtube: siYoutube,
  reddit: siReddit,
  threads: siThreads,
  onlyfans: siOnlyfans,
  telegram: siTelegram,
  discord: siDiscord,
  stripe: siStripe,
  paypal: siPaypal,
  "google-analytics": siGoogleanalytics,
  "google-drive": siGoogledrive,
  notion: siNotion,
  zapier: siZapier,
  dropbox: siDropbox,
  android: siAndroid,
  ios: siApple,
  apple: siApple,
  samsung: siSamsung,
  google: siGoogle,
  xiaomi: siXiaomi,
  oneplus: siOneplus,
  motorola: siMotorola,
  oppo: siOppo,
  vivo: siVivo,
  honor: siHonor,
  huawei: siHuawei,
  sony: siSony,
};

// Marks that are white, black or very dark (Samsung navy, Sony) get the current text
// colour, so they stay visible on both the dark and the light theme.
function isNeutral(hex) {
  if (hex === "FFFFFF") return true;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.2;
}

function OneDrive({ size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#0364B8" d="M14.5 15.5l4.9-4.7A6.2 6.2 0 0 0 9.3 8.2l.1.1z" />
      <path fill="#0078D4" d="M9.4 8.3A5 5 0 0 0 6.7 7.5a5 5 0 0 0-4.4 7.4l7.2 3z" />
      <path fill="#1490DF" d="M19.4 10.8h-.4a4.4 4.4 0 0 0-1.8.4l-2.7 1.1 3 3.8 5.4 2.5a3.9 3.9 0 0 0-3.5-7.8z" />
      <path fill="#28A8EA" d="M2.3 14.9A5 5 0 0 0 6.7 17.5h12.7a3.9 3.9 0 0 0 3.5-2.4l-8.4-5z" />
    </svg>
  );
}

function Slack({ size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#E01E5A" d="M5 15.1a2.5 2.5 0 1 1-2.5-2.5H5zm1.3 0a2.5 2.5 0 0 1 5 0v6.3a2.5 2.5 0 0 1-5 0z" />
      <path fill="#36C5F0" d="M8.9 5a2.5 2.5 0 1 1 2.5-2.5V5zm0 1.3a2.5 2.5 0 0 1 0 5H2.5a2.5 2.5 0 0 1 0-5z" />
      <path fill="#2EB67D" d="M19 8.9a2.5 2.5 0 1 1 2.5 2.5H19zm-1.3 0a2.5 2.5 0 0 1-5 0V2.5a2.5 2.5 0 0 1 5 0z" />
      <path fill="#ECB22E" d="M15.1 19a2.5 2.5 0 1 1-2.5 2.5V19zm0-1.3a2.5 2.5 0 0 1 0-5h6.4a2.5 2.5 0 0 1 0 5z" />
    </svg>
  );
}

const CUSTOM = { onedrive: OneDrive, slack: Slack };

export function hasBrandIcon(id) {
  return Boolean(SI[id] || CUSTOM[id]);
}

export default function BrandIcon({ id, size = 20, title }) {
  const Custom = CUSTOM[id];
  if (Custom) return <Custom size={size} />;
  const icon = SI[id];
  if (!icon) {
    return (
      <span className="brand-fallback" style={{ width: size, height: size, fontSize: size * 0.5 }} aria-hidden="true">
        {(title ?? id ?? "?")[0].toUpperCase()}
      </span>
    );
  }
  const fill = isNeutral(icon.hex) ? "currentColor" : `#${icon.hex}`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d={icon.path} fill={fill} />
    </svg>
  );
}
