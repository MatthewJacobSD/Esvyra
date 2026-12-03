import { metaConfigured, publishWithMeta } from "./meta.js";
import { metricoolConfigured, metricoolStatus, PublishError, scheduleWithMetricool } from "./metricool.js";

export { PublishError };

// How each publisher works:
// - METRICOOL takes the post ahead of time with its slot; Metricool publishes it.
// - META and DRY_RUN wait in Esvyra; the worker publishes them when they fall due.
export const PUBLISHERS = {
  DRY_RUN: { label: "Dry run", handsOffEarly: false, configured: () => true },
  METRICOOL: { label: "Metricool", handsOffEarly: true, configured: () => metricoolConfigured },
  META: { label: "Meta Graph API", handsOffEarly: false, configured: () => metaConfigured },
};

export async function handOff(brand, args) {
  if (brand.publisher === "METRICOOL") return scheduleWithMetricool({ brand, ...args });
  throw new Error(`${brand.publisher} doesn't take posts ahead of time`);
}

export async function publishNow(brand, args) {
  if (brand.publisher === "META") return publishWithMeta({ brand, ...args });
  if (brand.publisher === "DRY_RUN") return { externalId: `dry_${args.post.id}` };
  throw new Error(`${brand.publisher} publishes on its own`);
}

export async function checkStatus(brand, post) {
  if (brand.publisher === "METRICOOL") return metricoolStatus({ brand, externalId: post.externalId });
  return { status: "PUBLISHED" };
}
