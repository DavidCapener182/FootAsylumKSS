import { describe, expect, it } from "vitest";
import { interviewTopics, planInterviews, questionsFor } from "./interview-plan";
import { emptyDocument, TEMPLATE } from "./template";
import {
  emptyInterviewAnswer,
  fromStoredInterviewDocument,
  toStoredInterviewDocument,
  withCurrentInterviewScoring,
} from "./staff-interviews";
import { linkedAnswer } from "./workspace";
import { scoreAudit } from "./scoring";
import { validateDocument } from "./validation";
import type { StaffInterview } from "./types";

const colleague = (n: number): StaffInterview => ({
  id: `${n.toString(16).padStart(8, "0")}-11dc-4f56-b832-fcbe12cf6058`,
  colleague: `Person ${n}`,
  role: "Assistant",
  answers: {},
});
const response = () => ({
  ...emptyInterviewAnswer(),
  asked: "Explain the task",
  reply: "Sample answer",
  assessment: "understood" as const,
});
const sequence = (person: StaffInterview) => questionsFor(TEMPLATE, person).questions.map(p => p.id);

describe("Guided staff interviews", () => {
  it("places the same two fire questions first and never reuses a supporting topic across the two interviews", () => {
    const common = ["assembly", "evacuation"];
    const { supporting } = interviewTopics(TEMPLATE);
    expect(supporting.every(p => p.questionId !== "05.02")).toBe(true);
    const pairs = new Set<string>();
    for (let n = 0; n < supporting.length * (supporting.length - 1); n++) {
      const [a, b] = planInterviews(TEMPLATE, [colleague(n), colleague(n + 1000)]);
      const first = sequence(a);
      const second = sequence(b);
      expect(first.slice(0, 2)).toEqual(common);
      expect(second.slice(0, 2)).toEqual(common);
      expect(first).toHaveLength(4);
      expect(second).toHaveLength(4);
      expect(new Set(first.concat(second)).size).toBe(6);
      pairs.add(first.slice(2).join(","));
    }
    // Every possible ordered pair is reachable, including the last topic.
    expect(pairs.size).toBe(supporting.length * (supporting.length - 1));
  });

  it("keeps assignments across validation, storage, reordering and replacing a colleague without scoring the draw", () => {
    const doc = withCurrentInterviewScoring(emptyDocument());
    const original = scoreAudit(TEMPLATE, doc);
    const staff = planInterviews(TEMPLATE, [colleague(5), colleague(42)]);
    doc.staffInterviews = staff;
    expect(scoreAudit(TEMPLATE, doc)).toEqual(original);
    const restored = validateDocument(
      fromStoredInterviewDocument(toStoredInterviewDocument(doc, TEMPLATE)),
      TEMPLATE,
    );
    expect(restored.staffInterviews).toEqual(staff);
    expect(restored.staffInterviews?.every(s => !Object.keys(s.answers).length)).toBe(true);
    const [b, replacement] = planInterviews(TEMPLATE, [restored.staffInterviews![1], colleague(103)]);
    expect(sequence(b)).toEqual(sequence(staff[1]));
    expect(new Set(sequence(b).concat(sequence(replacement))).size).toBe(6);
  });

  it("keeps all existing answers discoverable, including overlapping legacy interviews, without editing the original", () => {
    const first = colleague(1),
      second = colleague(2);
    first.answers = {
      risks: response(),
      handling: response(),
      height: response(),
      assembly: response(),
      coshh: response(),
    };
    second.answers = { height: response(), reporting: response() };
    const initial = structuredClone([first, second]);
    const result = planInterviews(TEMPLATE, [first, second]);
    expect([first, second]).toEqual(initial);
    expect(planInterviews(TEMPLATE, initial)).toEqual(result);
    expect(new Set(result.flatMap(p => p.supportingTopicIds)).size).toBe(4);
    for (const person of result) {
      const plan = questionsFor(TEMPLATE, person);
      const all = [...plan.questions, ...plan.previous].map(p => p.id);
      expect(all).toEqual(expect.arrayContaining(Object.keys(person.answers)));
      expect(new Set(all).size).toBe(all.length);
    }
    const old = questionsFor(TEMPLATE, first, true);
    expect([...old.questions, ...old.previous].map(p => p.id).sort()).toEqual(
      Object.keys(first.answers).sort(),
    );
  });

  it("rejects a repeated pair, a shared question in a random slot, or an unknown topic", () => {
    const doc = withCurrentInterviewScoring(emptyDocument());
    for (const ids of [
      ["handling", "handling"],
      ["assembly", "height"],
      ["unknown", "height"],
      ["risks", "height"],
    ]) {
      doc.staffInterviews = [{ ...colleague(1), supportingTopicIds: ids }];
      expect(() => validateDocument(doc, TEMPLATE)).toThrow(/Supporting questions/);
    }
    doc.staffInterviews = [
      { ...colleague(1), supportingTopicIds: ["handling", "height"] },
      { ...colleague(2), supportingTopicIds: ["height", "reporting"] },
    ];
    expect(() => validateDocument(doc, TEMPLATE)).toThrow(/Supporting questions/);
  });

  it("translates recorded answers independently of points and separates exclusions, unassessed replies and N/A", () => {
    const doc = withCurrentInterviewScoring(emptyDocument());
    const question = TEMPLATE.sections.flatMap(s => s.checks).find(q => q.id === "06.03")!;
    const current = () => linkedAnswer(TEMPLATE, doc, question);
    const person = colleague(53);
    doc.staffInterviews = [person];
    expect(current()).toBe("Not asked");
    person.answers.assembly = emptyInterviewAnswer();
    expect(current()).toBe("In progress");
    person.answers.assembly.assessment = "not-applicable";
    expect(current()).toBe("N/A");
    person.answers.assembly.assessment = "understood";
    expect(current()).toBe("Yes");
    person.answers.assembly.assessment = "gap";
    person.answers.assembly.gapSeverity = "minor";
    expect(current()).toBe("No");
    person.answers.assembly.askedThisVisit = false;
    expect(current()).toBe("Not asked");
  });
});
