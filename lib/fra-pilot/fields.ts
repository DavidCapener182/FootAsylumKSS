// Unscored prompts, shared by the visit and the review. The page numbers
// refer to the source template, independent of the visit navigation order.
export const FRA_GROUPS = {
  premises: "Visit and premises",
  people: "People and responsibilities",
  systems: "Fire protection and records",
  escape: "Escape and emergency arrangements",
  hazards: "Hazards and other findings",
} as const;
export type FraGroup = keyof typeof FRA_GROUPS;
type Field = {
  id: string;
  group: FraGroup;
  page: number;
  label: string;
  hint: string;
  options?: readonly string[];
  repeat?: "Service" | "Route" | "Door";
};

export const FRA_FIELDS = [
  {
    id: "jurisdiction",
    group: "premises",
    page: 1,
    label: "Where is the store?",
    hint: "Confirm the country before choosing which guidance applies.",
    options: ["England", "Wales", "Scotland", "Northern Ireland", "Other"],
  },
  {
    id: "type",
    group: "premises",
    page: 1,
    label: "Type of assessment",
    hint: "Confirm how the site is used at the time of the assessment.",
    options: ["Trading store", "Pre-opening", "Warehouse", "Other"],
  },
  {
    id: "scope",
    group: "premises",
    page: 1,
    label: "Visit times and areas checked",
    hint: "Include start and finish times, floors and any back rooms covered.",
  },
  {
    id: "limitations",
    group: "premises",
    page: 2,
    label: "Shared areas and access restrictions",
    hint: "Add anything outside the visit notes, including who controls shared areas and where specialist advice is needed.",
  },
  {
    id: "building",
    group: "premises",
    page: 3,
    label: "Building and layout",
    hint: "What is it built from? How is each floor used, including any basement or mezzanine?",
  },
  {
    id: "buildDate",
    group: "premises",
    page: 3,
    label: "Approximate building age",
    hint: "Give the year or age and where you found it. Use Not verified if unknown.",
  },
  {
    id: "adjacent",
    group: "premises",
    page: 3,
    label: "Neighbouring premises",
    hint: "What is next door, above and below? Are escape routes shared?",
  },
  {
    id: "openingHours",
    group: "premises",
    page: 3,
    label: "Opening hours",
    hint: "Include any days when hours differ.",
  },
  {
    id: "sleeping",
    group: "people",
    page: 3,
    label: "Sleeping accommodation",
    hint: "Could anyone be asleep here or in neighbouring premises? Include what you could check.",
  },
  {
    id: "occupancy",
    group: "people",
    page: 3,
    label: "Occupancy limit and people at risk",
    hint: "Record maximum customers, visitors and others at risk. Give any confirmed limit, its date and the basis for it. The area figures are only estimates.",
  },
  {
    id: "responsibility",
    group: "people",
    page: 3,
    label: "Who is responsible for fire safety?",
    hint: "Name the organisation or person, who oversees this locally, and what the landlord or centre handles.",
  },
  {
    id: "history",
    group: "people",
    page: 3,
    label: "Fires and near misses",
    hint: "What has happened in the last 12 months? Record none reported only if confirmed.",
  },
  {
    id: "training",
    group: "people",
    page: 6,
    label: "Fire training records",
    hint: "When was training checked, who needs it and who has completed it? Include refreshers and roles.",
  },
  {
    id: "drills",
    group: "people",
    page: 6,
    label: "Last fire drill",
    hint: "Include the date, who took part, issues and actions.",
  },
  {
    id: "alarm",
    group: "systems",
    page: 7,
    label: "Fire alarm and panel",
    hint: "Give the documented category, coverage, panel location, faults, monitoring and any connection to the centre.",
  },
  {
    id: "alarmService",
    group: "systems",
    page: 7,
    label: "Alarm servicing",
    hint: "Add the service record, location and any outstanding repairs.",
    repeat: "Service",
  },
  {
    id: "lighting",
    group: "systems",
    page: 7,
    label: "Emergency lighting",
    hint: "Which areas are covered? Where is the test switch? Include routine tests, full duration tests and repairs.",
    repeat: "Service",
  },
  {
    id: "extinguishers",
    group: "systems",
    page: 7,
    label: "Fire extinguishers",
    hint: "Give the types, locations, suitability and service details.",
    repeat: "Service",
  },
  {
    id: "sprinklers",
    group: "systems",
    page: 7,
    label: "Sprinklers",
    hint: "Give locations, responsibility, service records, clearances and any restrictions. If absent, mark Not applicable.",
    repeat: "Service",
  },
  {
    id: "smokeControl",
    group: "systems",
    page: 7,
    label: "Smoke control",
    hint: "Record separately from sprinklers. Include coverage, servicing and faults.",
    repeat: "Service",
  },
  {
    id: "electrical",
    group: "systems",
    page: 7,
    label: "Electrical safety records",
    hint: "Include fixed wiring and portable appliances, the results and any repairs needed.",
    repeat: "Service",
  },
  {
    id: "contractors",
    group: "hazards",
    page: 8,
    label: "Contractor fire precautions",
    hint: "How are permits, hot work and work outside trading hours managed?",
  },
  {
    id: "fuel",
    group: "hazards",
    page: 9,
    label: "Materials that can burn",
    hint: "Where are stock, packaging and waste stored? What prevents a fire spreading?",
  },
  {
    id: "chemicals",
    group: "hazards",
    page: 10,
    label: "Flammable substances",
    hint: "Include liquids, aerosols, gases and how they are stored and used.",
  },
  {
    id: "oxygen",
    group: "hazards",
    page: 10,
    label: "Sources of oxygen",
    hint: "What ventilation, airflow or other oxygen sources did you identify?",
  },
  {
    id: "ignition",
    group: "hazards",
    page: 11,
    label: "What could start a fire?",
    hint: "Check heating, cooking, charging, smoking, deliberate fires and other possible sources.",
  },
  {
    id: "routes",
    group: "escape",
    page: 15,
    label: "Escape routes and travel distances",
    hint: "For each route give the area served, any dead end, locks, signs, final discharge, measurements and your conclusion.",
    repeat: "Route",
  },
  {
    id: "doors",
    group: "escape",
    page: 15,
    label: "Fire doors and fire separation",
    hint: "Identify each door or area checked. Include closers, seals, gaps, openings and any hidden areas you could not inspect.",
    repeat: "Door",
  },
  {
    id: "access",
    group: "escape",
    page: 15,
    label: "Fire and Rescue Service access",
    hint: "Which entrances can crews use? Note restrictions, facilities and who will meet them.",
  },
  {
    id: "evacuation",
    group: "escape",
    page: 15,
    label: "Evacuation roles and checks",
    hint: "Confirm the meeting place and how staff warn people, call for help, sweep the site, account for visitors and assist anyone who needs help.",
  },
  {
    id: "plan",
    group: "escape",
    page: 15,
    label: "Site plan",
    hint: "Record the date and whether the plan matches the store. Link a photo or plan from the visit, or explain why it is unavailable.",
  },
  {
    id: "controls",
    group: "hazards",
    page: 16,
    label: "Interim controls and previous actions",
    hint: "Record who is affected, what is in place now, remaining concerns and any follow-up needed.",
  },
] as const satisfies readonly Field[];
export type FraFieldId = (typeof FRA_FIELDS)[number]["id"];
export type FraField = Field & { id: FraFieldId };
export const evidenceRoles = {
  premises: "Premises",
  alarm: "Alarm and panel",
  callPoints: "Alarm call points",
  lighting: "Emergency lighting",
  extinguishers: "Extinguishers",
  sprinklers: "Sprinklers",
  smokeControl: "Smoke control",
  electrical: "Electrical records",
  routes: "Escape routes",
  doors: "Fire doors and seals",
  access: "Fire service access",
  plan: "Site and fire plans",
  hazards: "Fire hazards",
  people: "Training and evacuation",
  appendix: "Additional site evidence",
  excluded: "H&S only",
} as const;
export type EvidenceRole = keyof typeof evidenceRoles;
export const sources = {
  observation: "Seen on site",
  measurement: "Measured",
  document: "Document checked",
  manager: "Manager’s answer",
  "prior-assessment": "Previous assessment",
} as const;
export const states = {
  recorded: "Recorded",
  "not-verified": "Not verified",
  "not-applicable": "Not applicable",
} as const;
export const fieldIds = new Set<string>(FRA_FIELDS.map((f) => f.id));
export const factFields: readonly FraField[] = FRA_FIELDS;
