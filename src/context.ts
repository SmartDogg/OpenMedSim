import { z } from "zod";

export const countryCode = z.enum(["INT", "US", "GB", "BR"]);
export type Country = z.infer<typeof countryCode>;
export const seedSchema = z.int().min(0).max(4294967295);
export const simulationOptions = z.strictObject({
  country: countryCode.default("INT"),
  seed: seedSchema.default(0),
});
export type Options = z.input<typeof simulationOptions>;
export const profiles = {
  INT: {
    region: "International",
    emergency: "Local emergency medical service",
    urgent: "Urgent clinical assessment",
    routine: "Primary care review",
    units: "metric",
  },
  US: {
    region: "United States",
    emergency: "EMS via 911",
    urgent: "Same-day medical assessment",
    routine: "Primary care follow-up",
    units: "US",
  },
  GB: {
    region: "England (NHS)",
    emergency: "Ambulance service via 999",
    urgent: "Urgent assessment through NHS 111 where appropriate",
    routine: "GP review",
    units: "metric",
  },
  BR: {
    region: "Brazil (SUS)",
    emergency: "SAMU via 192",
    urgent: "Urgent assessment at a UPA where available",
    routine: "Primary care at a UBS",
    units: "Brazil",
  },
} as const;
export function getContext(country: Country) {
  const p = profiles[country];
  return {
    country,
    language: "English",
    region: p.region,
    setting: "Synthetic adult first-contact assessment",
    routes: {
      emergency_response: p.emergency,
      urgent_evaluation: p.urgent,
      outpatient_review: p.routine,
      no_follow_up: "No further review",
    },
    units: p.units,
  };
}

export function displayMetric(country: Country, value: number, unit: string) {
  if (country === "US" && unit === "degC")
    return { value: value * 1.8 + 32, unit: "degF" };
  if ((country === "BR" || country === "US") && unit === "mmol/L glucose")
    return { value: value * 18, unit: "mg/dL glucose" };
  return { value, unit };
}

// An independent reproducible draw per channel avoids action-order artifacts.
export function variation(seed: number, key: string) {
  if (!seed) return 0;
  let n = seed;
  for (const ch of key) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
}
