import { TEMPLATE } from "./template";
import type { StudioQuestion, StudioSection } from "./types";

// These labels only help the auditor read and find things during the visit.
// The approved template, saved answers, check numbers and report stay intact.
export const STAFF_STEP = -1;

const sections: Record<number, { title: string; guide: string; keywords?: string }> = {
  1: {
    title: "Visit details",
    guide:
      "Check the date, your name and the store address. You can add a photo of the shop front and the date of the last report.",
    keywords: "auditor store name address code date shop front photo previous report",
  },
  2: {
    title: "Assessment terms",
    guide:
      "The report already includes the standard terms. If you couldn’t check something, say what you missed and why.",
    keywords: "disclaimer limitations missing records locked access",
  },
  3: {
    title: "Store manager Q&A",
    guide:
      "Ask the manager first and write down their answers. Check them against the store’s records. You can look them up during staff interviews.",
    keywords: "manager questions answers name interview building records",
  },
  [STAFF_STEP]: {
    title: "Staff interviews",
    guide:
      "Ask up to two colleagues separately. Let each person answer in their own words before you check the manager’s answer.",
    keywords: "colleague employee interview staff questions answers assembly point evacuation fire",
  },
  4: {
    title: "Health and safety policy",
    guide:
      "Find the policy and the statement on display. Check the date and signature. Note who looks after safety at this store.",
    keywords: "h&s notice board noticeboard signature",
  },
  5: {
    title: "Risk assessments",
    guide:
      "Check the store’s list of risk assessments and when it was updated. Compare the manager’s answers about deliveries and high shelves with what you see.",
    keywords: "local risks changes",
  },
  6: {
    title: "Staff training",
    guide:
      "Compare the staff list with training records. Check who still needs training. The fire questions in Staff interviews fill in 06.03 for you.",
    keywords: "induction starter refresher course",
  },
  7: {
    title: "Equipment tests and repairs",
    guide:
      "For each item, check the store name, date and result on the record. Follow up any repairs. For shared equipment, ask the centre or landlord for their records. A missing record alone doesn’t show that equipment has failed.",
    keywords: "maintenance testing inspection certificates servicing",
  },
  8: {
    title: "Contractors and visitors",
    guide:
      "Check who agreed the work and how people are kept safe. Wait until you leave to answer 08.02. Did staff ask you to sign in and out without a reminder?",
    keywords: "signing in visitor book register",
  },
  9: {
    title: "Moving and storing stock",
    guide:
      "Look at deliveries, crowded aisles and high shelves. Check how staff move and reach boxes. Record a blocked escape route once, under Fire safety.",
    keywords: "manual handling deliveries lifting boxes stockroom",
  },
  10: {
    title: "Cleaning products and chemicals",
    guide:
      "Choose a product in use. Compare the label with its safety data sheet and risk assessment. Check where staff keep it and how they use it. These records may be filed under COSHH.",
    keywords: "coshh cleaning chemicals safety sheets ppe",
  },
  11: {
    title: "Shop floor and staff areas",
    guide:
      "Walk from the entrance through the aisles, displays and seating, then check staff areas. Look for anything that could fall, trip or hurt someone. Record each problem once, with its location.",
    keywords: "premises equipment customers building toilets lights",
  },
  12: {
    title: "Ladders and working at height",
    guide:
      "Choose a high shelf. Check how staff reach it and match the equipment to its inspection record. Never ask someone to climb for a photo.",
    keywords: "steps stepladder high shelves access",
  },
  13: {
    title: "First aid",
    guide:
      "Check where the kit is, what’s in it and when it was last checked. Find out who can help on each shift and how staff contact them.",
    keywords: "first aider firstaid injuries kit",
  },
  14: {
    title: "Accidents and near misses",
    guide:
      "Check a recent accident or a time someone nearly got hurt. Leave names out. Find out what changed and whether it worked. If there are no cases, check how staff would report one.",
    keywords: "reporting incident investigation accident book",
  },
  15: {
    title: "Fire safety",
    guide:
      "Walk each escape route to the final exit. Check the doors, fire equipment and test records. Note any problems and what was done straight away.",
    keywords: "emergency exits drills",
  },
  16: {
    title: "Weekly checks and previous actions",
    guide:
      "Choose three weekly checks from the last eight weeks. Compare them with what you see today. Revisit a previous problem to see if the fix has lasted.",
    keywords: "follow up outstanding old actions previous audit",
  },
  17: {
    title: "Actions and sign-off",
    guide:
      "Check what needs fixing, who will do it and when. Sign the audit and ask someone from the store to sign too. Then choose Review.",
    keywords: "signatures signing staff representative finish complete actions owner due dates",
  },
};

export function sectionTitle(section: Pick<StudioSection, "page" | "title">) {
  return sections[section.page]?.title ?? section.title;
}

export function sectionGuide(section: StudioSection) {
  return sections[section.page]?.guide ?? section.evidence;
}

export function sectionSearch(section: StudioSection) {
  return [sectionTitle(section), section.title, sections[section.page]?.keywords].join(" ");
}

const checks: Record<string, string> = {
  "04.01": "Can staff find the current health and safety policy? Is the statement on display?",
  "04.02":
    "Is the policy signed and still within the company’s review period? Is it clear who does what here?",
  "05.01": "Does the list of risk assessments cover all the tasks people do here and everyone who does them?",
  "05.02": "Can the staff you spoke to explain and show how they deal with the two risks you chose?",
  "05.03":
    "Has the store updated its risk assessments after changes, incidents or problems that keep happening?",
  "06.01": "Have staff finished their starter training, or does someone supervise them until they do?",
  "06.02": "Has everyone who needs refresher training completed it?",
  "06.03": "Can the staff you spoke to explain how to work safely and what to do in an emergency?",
  "07.01": "Does the store look after portable electrical items and stop people using unsafe ones?",
  "07.02":
    "Is the wiring report for this store up to date? Does it show that dangerous faults have been fixed?",
  "07.03": "Are the air conditioning records up to date and for the equipment here?",
  "07.04": "Are the lift inspection and service records up to date? Have all safety faults been fixed?",
  "07.05": "Are records for other lifting equipment up to date? Do staff follow any limits on its use?",
  "07.06":
    "Is the fire alarm service record for this store? Does it show that safety faults have been fixed?",
  "07.07": "Do the records show that emergency lights have been tested and broken lights repaired?",
  "07.08": "Are the sprinkler service records up to date? Have faults been fixed?",
  "07.09": "Are the escalator inspection and service records up to date? Have safety faults been fixed?",
  "07.10": "Have all the required fire extinguishers been serviced and any faults fixed?",
  "08.01": "Does someone approve contractors’ work before it starts and make sure it’s done safely?",
  "08.02": "Did staff ask you to sign in when you arrived and sign out when you left?",
  "09.01": "Can staff move and reach stock safely, with equipment or help when needed?",
  "09.02": "Is stock steady, within the storage limits and safe to reach?",
  "09.03": "Does the store plan deliveries so staff can move and put away stock safely?",
  "10.01": "Does the team only use approved chemicals and use them safely?",
  "10.02": "Are chemicals labelled and stored safely?",
  "10.03":
    "Can staff find and understand the risk assessments and safety data sheets for the chemicals they use?",
  "11.01": "Are the store’s equipment and fittings safe and secure?",
  "11.02":
    "Does the store keep people safe from leaks and building damage and follow up until repairs are finished?",
  "11.03":
    "Are floors, aisles and other walkways safe? Does the team clean them and deal with spills properly?",
  "11.04": "Is the lighting working and bright enough in every area?",
  "11.05": "Are staff break areas, eating areas, toilets and washing facilities clean, usable and stocked?",
  "11.06": "Where asbestos could be present, can people find the records and avoid disturbing it?",
  "11.07": "Are shelves and displays in customer areas safe and secure?",
  "11.08": "Are items above customers secure so they can’t fall?",
  "11.09": "Are customer seats safe and suitable to use?",
  "11.10": "Can customers safely use the entrances, doors, steps and places where the floor level changes?",
  "12.01": "Can staff work at height safely with the ladders or other equipment available?",
  "12.02": "Can you match each ladder or other piece of access equipment to an up-to-date inspection record?",
  "12.03":
    "Has the team stopped using damaged equipment and provided a safe alternative or limited the work?",
  "13.01": "Can staff reach the first aid kits? Are the kits checked and stocked with what’s needed?",
  "13.02": "Is first aid help available when needed, and do staff know how to get it?",
  "14.01": "Can staff report accidents and near misses? Do the records match the dashboard?",
  "14.02": "Has the store looked into the incidents it needed to and checked that the fixes worked?",
  "15.01": "Are all required escape routes and final exits clear and ready to use?",
  "15.02": "Do fire doors close properly, with no wedges or unapproved devices holding them open?",
  "15.03":
    "Are fire doors, required seals and the barriers you can see that stop fire spreading in good condition?",
  "15.04": "Is the fire risk assessment up to date? Is the store following up the important actions?",
  "15.05":
    "Does the store safely manage things that could catch fire, electrical equipment and anything that could start a fire?",
  "15.06": "Can people reach the fire extinguishers and the points where they can raise the alarm?",
  "15.07":
    "Has the team carried out the regular fire alarm and emergency lighting tests and fixed any faults?",
  "15.08": "Has the store practised getting everyone out, including staff and anyone who needs help?",
  "15.09": "Is there enough space between stock and sprinklers to meet the written rules for this system?",
  "15.10":
    "Is the fire alarm panel working normally? If there’s a fault or part is switched off, is the store managing it safely?",
  "16.01":
    "Do the weekly checks you looked at match what you see in the store? Has someone followed up any problems?",
  "16.02": "Does the store carry out the water checks listed in its risk assessment?",
  "16.03": "Have the fixes from previous audits and fire risk assessments lasted?",
  "16.04": "Have you checked all areas and recorded any other serious risks?",
};

// Older visits can reuse a number for a different question. Translate only
// verbatim matches and let unknown versions keep their own wording.
const wording = new Map(
  TEMPLATE.sections.flatMap(section => section.checks.map(q => [q.question, checks[q.id]] as const)),
);

export function checkLabel(check: StudioQuestion) {
  return wording.get(check.question) ?? check.question;
}
