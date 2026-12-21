import { describe, it, expect } from "vitest";
import { emptyDocument, emptyResponse, TEMPLATE } from "./template";
import { validateDocument } from "./validation";
import { changesBetween } from "./conflicts";
import { randomUUID } from "node:crypto";
import { type StaffInterviewAnswer } from "./types";
import {
  effectiveResponse,
  withCurrentInterviewScoring,
  interviewPrompts,
  fromStoredInterviewDocument,
  toStoredInterviewDocument,
  questionEarned,
} from "./staff-interviews";
import { managerReferences, managerReferenceNotes, MANAGER_MARKS } from "./manager-questions";
import { scoreAudit } from "./scoring";

describe("Manager Q&A and independent staff checks", () => {
  it("saves the manager's arrangements without supplying staff answers or changing the score", () => {
    const doc = emptyDocument();
    doc.responses["06.03"] = emptyResponse();
    const before = scoreAudit(TEMPLATE, doc);
    Object.assign(doc.site, {
      managerName: "Example manager",
      assemblyPoint: "MOCK: sign A beside the far car park gate",
      assemblyPointEvidence: "MOCK: checked against the fire action notice",
      evacuationProcedure: "MOCK: leave by a safe exit and account for staff",
      firstAidArrangements: "MOCK: contact the duty first aider",
    });
    const saved = validateDocument(JSON.parse(JSON.stringify(doc)), TEMPLATE);
    expect(saved.site.assemblyPoint).toBe(doc.site.assemblyPoint);
    expect(saved.responses["06.03"]).toEqual(emptyResponse());
    expect(scoreAudit(TEMPLATE, saved)).toEqual(before);
    expect(managerReferences(saved.site, "06.03").find(q => q.key === "assemblyPoint")?.answer).toBe(
      doc.site.assemblyPoint,
    );
    expect(
      managerReferences(saved.site, "13.02").find(q => q.key === "firstAidArrangements")?.answer,
    ).toContain("duty first aider");
    expect(managerReferences(saved.site, "07.01")).toEqual([]);
    expect(managerReferenceNotes(saved.site, "06.03")).toContain("not proof of staff understanding");
  });

  it("keeps older audits readable and detects newly added answers from another device", () => {
    const local = emptyDocument();
    expect(validateDocument(local, TEMPLATE).site.assemblyPoint).toBeUndefined();
    expect(managerReferenceNotes(local.site, "06.03")).toBe("");
    const online = structuredClone(local);
    online.site.assemblyPoint = "Alternative assembly point";
    const differences = changesBetween(local, online, TEMPLATE);
    expect(differences).toHaveLength(1);
    expect(differences[0].online).toBe("Alternative assembly point");
    expect(differences[0].local).toBe("Not recorded");
    expect(changesBetween(online, local, TEMPLATE)).toHaveLength(1);
  });
});
describe("Linked answers in current visits", () => {
  const correct = (): StaffInterviewAnswer => ({
    asked: "Where?",
    reply: "By the gate",
    assessment: "understood",
    outcome: "",
  });
  const wrong = (): StaffInterviewAnswer => ({
    asked: "Where?",
    reply: "I don't know",
    assessment: "gap",
    outcome: "Check the meeting point",
    gapSeverity: "incorrect",
  });
  const colleague = (name: string, topic: string, answer: StaffInterviewAnswer) => ({
    id: randomUUID(),
    colleague: name,
    role: "Assistant",
    answers: { [topic]: answer },
  });

  it.each(Object.entries(MANAGER_MARKS))("maps an explicit manager mark for %s only to %s", (field, id) => {
    const doc = withCurrentInterviewScoring(emptyDocument());
    doc.managerMarks = { [field]: "yes" };
    const stored = toStoredInterviewDocument(doc, TEMPLATE);
    expect(stored.responses[id].answer).toBe("yes");
    expect(Object.values(stored.responses).filter(r => r.answer === "yes")).toHaveLength(1);
    expect(fromStoredInterviewDocument(stored).responses).toEqual(doc.responses);
    doc.managerMarks = { [field]: "no" };
    expect(effectiveResponse(doc, TEMPLATE, id).answer).toBe("no");
  });

  it("keeps a staff No for the meeting place through saving and later manager edits", () => {
    const doc = withCurrentInterviewScoring(emptyDocument());
    doc.site.assemblyPoint = "By the gate";
    doc.managerMarks = { assemblyPoint: "yes", evacuationProcedure: "yes", highStockControls: "yes" };
    doc.staffInterviews = [colleague("AB", "assembly", correct()), colleague("CD", "assembly", wrong())];
    const stored = toStoredInterviewDocument(validateDocument(doc, TEMPLATE), TEMPLATE);
    expect(stored.responses["06.03"].answer).toBe("no");
    expect(stored.responses["05.02"].answer).toBe("yes");
    const restored = fromStoredInterviewDocument(stored);
    expect(restored.site.assemblyPoint).toBe("By the gate");
    expect(restored.managerMarks?.assemblyPoint).toBe("yes");
    restored.managerMarks = { assemblyPoint: "yes" };
    expect(effectiveResponse(restored, TEMPLATE, "06.03").answer).toBe("no");
    expect(questionEarned(restored, TEMPLATE, "06.03", 2)).toBe(1.5);
    restored.staffInterviews![1].answers.assembly.askedThisVisit = false;
    expect(effectiveResponse(restored, TEMPLATE, "06.03").answer).toBe("yes");
    expect(questionEarned(restored, TEMPLATE, "06.03", 2)).toBe(2);
  });

  it.each(interviewPrompts(TEMPLATE).filter(p => p.id !== "risks"))(
    "uses a staff mark for $id but never fills a neighbouring check",
    ({ id, questionId }) => {
      const doc = withCurrentInterviewScoring(emptyDocument());
      doc.staffInterviews = [colleague("A", id, correct())];
      const stored = toStoredInterviewDocument(doc, TEMPLATE);
      expect(stored.responses[questionId].answer).toBe("yes");
      expect(Object.values(stored.responses).filter(r => r.answer === "yes")).toHaveLength(1);
      doc.staffInterviews.push(colleague("B", id, wrong()));
      expect(effectiveResponse(doc, TEMPLATE, questionId).answer).toBe("no");
      doc.staffInterviews.reverse();
      expect(effectiveResponse(doc, TEMPLATE, questionId).answer).toBe("no");
      expect(effectiveResponse(doc, TEMPLATE, "05.02").answer).toBe("na");
    },
  );

  it("keeps the store evidence flag and original finding even when a staff answer changes", () => {
    const doc = withCurrentInterviewScoring(emptyDocument());
    doc.managerMarks = { firstAidArrangements: "yes" };
    doc.staffInterviews = [colleague("AB", "first-aid", correct())];
    expect(effectiveResponse(doc, TEMPLATE, "13.02").answer).toBe("yes");
    expect(effectiveResponse(doc, TEMPLATE, "13.01").answer).toBeNull();
    doc.responses["13.02"] = {
      ...emptyResponse(),
      answer: "no",
      verified: false,
      note: "Cover records unavailable",
    };
    for (const reply of [correct(), wrong()]) {
      doc.staffInterviews[0].answers["first-aid"] = reply;
      expect(effectiveResponse(doc, TEMPLATE, "13.02")).toMatchObject({
        answer: "no",
        verified: false,
        note: "Cover records unavailable",
      });
      expect(questionEarned(doc, TEMPLATE, "13.02", 2)).toBe(0);
    }
  });
});
