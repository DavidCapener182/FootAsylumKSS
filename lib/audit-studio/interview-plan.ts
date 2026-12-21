import { interviewPrompts } from "./staff-interviews";
import type { StaffInterview, StudioTemplate } from "./types";

export const SUPPORTING_COUNT = 2;
export type InterviewPrompt = ReturnType<typeof interviewPrompts>[number];

export function interviewTopics(template: StudioTemplate) {
  const prompts = interviewPrompts(template);
  const shared: InterviewPrompt[] = prompts.filter(
    prompt => prompt.id === "assembly" || prompt.id === "evacuation",
  );
  // Keep the previous local-risk definition readable in historical reports,
  // but never assign it to a new staff interview, even as a random topic.
  const supporting = prompts.filter(prompt => prompt.questionId !== "05.02" && !shared.includes(prompt));
  return { shared, supporting };
}

/** Allocate questions without creating a single answer. The colleague's random
 * UUID supplies the draw, so an older draft also gets the same selection on
 * every device before the first edit saves the two selected IDs. */
export function planInterviews(template: StudioTemplate, staff: StaffInterview[]): StaffInterview[] {
  if (staff.every(person => person.supportingTopicIds)) return staff;
  const { supporting } = interviewTopics(template);
  const used = new Set(staff.flatMap(person => person.supportingTopicIds ?? []));
  const recorded = new Set(staff.flatMap(person => Object.keys(person.answers)));
  return staff.map(person => {
    if (person.supportingTopicIds) return person;
    // Retain answers from visits that began with the old topic picker. Extra
    // recorded topics remain accessible outside the guided questions.
    const chosen = supporting
      .filter(p => person.answers[p.id] && !used.has(p.id))
      .sort(
        (a, b) =>
          Number(person.answers[a.id].askedThisVisit === false) -
          Number(person.answers[b.id].askedThisVisit === false),
      )
      .slice(0, SUPPORTING_COUNT)
      .map(p => p.id);
    const pool = supporting.filter(p => !used.has(p.id) && !recorded.has(p.id));
    let draw = Number.parseInt(person.id.slice(0, 8), 16) || 0;
    while (chosen.length < SUPPORTING_COUNT && pool.length) {
      const index = draw % pool.length;
      draw = Math.floor(draw / pool.length);
      chosen.push(pool.splice(index, 1)[0].id);
    }
    chosen.forEach(id => used.add(id));
    return { ...person, supportingTopicIds: chosen };
  });
}

export function questionsFor(template: StudioTemplate, person: StaffInterview, frozen = false) {
  const { shared, supporting } = interviewTopics(template);
  const automatic = frozen && !person.supportingTopicIds ? shared.filter(p => person.answers[p.id]) : shared;
  const selected = (person.supportingTopicIds || []).flatMap(id => supporting.filter(p => p.id === id));
  const previous = interviewPrompts(template).filter(
    p => person.answers[p.id] && !selected.includes(p) && !automatic.includes(p),
  );
  return { automatic, selected, previous, questions: [...automatic, ...selected] };
}
