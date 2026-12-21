import type { AuditDocument, SiteDetails } from "./types";

type ManagerQuestion = {
  key: keyof SiteDetails;
  question: string;
  hint: string;
  checks?: string[];
};

export const MANAGER_RISK_QUESTIONS: ManagerQuestion[] = [
  {
    key: "deliveryControls",
    question:
      "A delivery arrives while the shop is busy. Where do you put the boxes? How do you move them safely?",
    hint: "Ask the manager to show you the route and the space they use. What happens if the stockroom is full?",
    checks: ["05.01", "05.02", "05.03", "09.01", "09.02", "09.03"],
  },
  {
    key: "highStockControls",
    question:
      "A customer wants a box from the top shelf. How would your team get it down? What would they check first?",
    hint: "Ask the manager to show you the equipment they use. What would they do if it was damaged or unavailable?",
    checks: ["05.01", "05.02", "05.03", "12.01", "12.03"],
  },
];

// A written reply is context. Only an explicit decision by the auditor on
// the named check supplies a score. Never tick every related check at once.
export const MANAGER_MARKS: Partial<Record<keyof SiteDetails, string>> = {
  assemblyPoint: "06.03",
  evacuationProcedure: "06.03",
  evacuationAssistance: "15.08",
  highStockControls: "05.02",
  inductionArrangements: "06.01",
  cleaningProducts: "10.01",
  spillProcedure: "11.03",
  contractorArrangements: "08.01",
  firstAidArrangements: "13.02",
  incidentReporting: "14.01",
  responsibilities: "16.01",
};

export const MANAGER_QUESTION_GROUPS: { title: string; questions: ManagerQuestion[] }[] = [
  {
    title: "Store manager",
    questions: [
      {
        key: "managerName",
        question: "Store manager’s name",
        hint: "Enter the full name of the person answering these questions.",
      },
      {
        key: "managerRole",
        question: "Job title (optional)",
        hint: "Include their role if someone is covering for the manager.",
      },
    ],
  },
  {
    title: "Fire and evacuation",
    questions: [
      {
        key: "assemblyPoint",
        question: "Where should everyone meet after leaving the store in a fire?",
        hint: "Write the exact meeting place, a nearby landmark and any backup meeting place.",
        checks: ["06.03", "15.08"],
      },
      {
        key: "evacuationProcedure",
        question: "What should staff do when the fire alarm sounds?",
        hint: "Ask how staff raise the alarm, help customers leave and check everyone is out.",
        checks: ["06.03", "15.08"],
      },
      {
        key: "assemblyPointEvidence",
        question: "Can you show me where the meeting place is written down?",
        hint: "Check the fire notice or plan. Note where you looked and any difference from the manager’s answer.",
        checks: ["06.03", "15.08"],
      },
      {
        key: "evacuationAssistance",
        question: "Who helps people who need a hand getting out, and how?",
        hint: "Describe the help available. Leave out personal medical details.",
        checks: ["05.01", "06.03", "15.08"],
      },
    ],
  },
  { title: "Local risks", questions: MANAGER_RISK_QUESTIONS },
  {
    title: "Staff and training",
    questions: [
      {
        key: "staff",
        question: "How many people work at this store?",
        hint: "Include part-time and temporary staff.",
        checks: ["06.01", "06.02"],
      },
      {
        key: "maxStaff",
        question: "At your busiest time, how many staff are here together?",
        hint: "Include deliveries and stocktakes.",
        checks: ["13.02", "15.08"],
      },
      {
        key: "youngPersons",
        question: "How many staff are under 18? What can they do and who supervises them?",
        hint: "Enter None if everyone is 18 or over. Leave out personal medical details.",
        checks: ["05.01", "06.01"],
      },
      {
        key: "inductionArrangements",
        question: "How do you train new starters and decide when they can work on their own?",
        hint: "Ask who checks their training and where the records are kept.",
        checks: ["06.01", "06.02"],
      },
    ],
  },
  {
    title: "Cleaning, spills and visitors",
    questions: [
      {
        key: "cleaningProducts",
        question: "Where do you keep cleaning products? How do staff check how to use them safely?",
        hint: "Ask to see the instructions and any protective equipment.",
        checks: ["10.01", "10.02", "10.03"],
      },
      {
        key: "spillProcedure",
        question:
          "Someone spills a drink near the till. What should staff do before customers can walk there again?",
        hint: "Ask how the team keeps people clear and checks the floor.",
        checks: ["11.03"],
      },
      {
        key: "contractorArrangements",
        question:
          "Someone arrives to do repairs. What should staff check before work starts, and how do they keep people safe?",
        hint: "Ask who approves the work and how people sign in and out.",
        checks: ["08.01", "08.02"],
      },
    ],
  },
  {
    title: "First aid, accidents and safety checks",
    questions: [
      {
        key: "firstAidArrangements",
        question: "If someone gets hurt, how do staff get help and where is the first aid kit?",
        hint: "Ask who can help on each shift and how to contact them.",
        checks: ["13.01", "13.02"],
      },
      {
        key: "incidentReporting",
        question: "How do staff report an accident or a near miss? Who do they tell?",
        hint: "Ask where staff record it and how they get urgent help.",
        checks: ["14.01", "14.02"],
      },
      {
        key: "responsibilities",
        question: "Who does the weekly safety checks? What happens if they find a problem?",
        hint: "Ask who covers absences and checks that problems have been fixed.",
        checks: ["04.02", "16.01", "16.04"],
      },
      {
        key: "localRisks",
        question:
          "Is there anything else people need to take care with at this store? What do you do about it?",
        hint: "Include any recent changes the manager mentions.",
        checks: ["05.01", "05.02", "05.03", "09.01", "12.01"],
      },
    ],
  },
];

export const MANAGER_QUESTIONS = MANAGER_QUESTION_GROUPS.flatMap(g => g.questions);

export function managerMarksFor(doc: AuditDocument, questionId: string) {
  if (!doc.managerMarks) return [];
  return MANAGER_QUESTIONS.flatMap(({ key, question }) => {
    const mark = doc.managerMarks?.[key];
    if (!mark || MANAGER_MARKS[key] !== questionId) return [];
    const title =
      key === "assemblyPoint"
        ? "Assembly point"
        : key === "evacuationProcedure"
          ? "Evacuating the store"
          : key === "highStockControls"
            ? "Both local risks"
            : question;
    return [{ key, title, mark }];
  });
}

export function managerResult(doc: AuditDocument, questionId: string) {
  const marks = managerMarksFor(doc, questionId);
  return marks.some(m => m.mark === "no") ? "no" : marks.length ? "yes" : null;
}

export function managerReferences(site: SiteDetails, questionId: string) {
  return MANAGER_QUESTIONS.filter(q => q.checks?.includes(questionId)).map(q => ({
    key: q.key,
    question: q.question,
    answer: site[q.key]?.trim() || "",
  }));
}

export function managerReferenceNotes(site: SiteDetails, questionId: string) {
  const recorded = managerReferences(site, questionId).filter(q => q.answer);
  if (!recorded.length) return "";
  return `Manager Q&A reference${site.managerName ? ` (${site.managerName})` : ""} — check against the site records; not proof of staff understanding.\n${recorded.map(q => `${q.question}\n${q.answer}`).join("\n")}`;
}
/** Only show the answers relevant to the current interview question. */
export function interviewReferences(site: SiteDetails, prompt: { id: string; questionId: string }) {
  const references = managerReferences(site, prompt.questionId);
  const byTopic: Record<string, (keyof SiteDetails)[]> = {
    assembly: ["assemblyPoint", "assemblyPointEvidence"],
    evacuation: ["evacuationProcedure", "evacuationAssistance"],
    induction: ["inductionArrangements"],
    "first-aid": ["firstAidArrangements"],
    handling: ["deliveryControls", "localRisks"],
    height: ["highStockControls", "localRisks"],
  };
  const keys = byTopic[prompt.id];
  return keys ? references.filter(r => keys.includes(r.key)) : references;
}
