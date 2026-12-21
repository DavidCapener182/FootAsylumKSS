/** Text lives in the app so the instructions still work in a prepared visit.
 * Video files only load for the chapter an auditor chooses while online. */
export const visitChapters = [
  {
    id: "start",
    seconds: 40,
    title: "Start a visit",
    topics: "Planned visits, drafts, practice and terms",
    steps: [
      "Your next planned visit appears first. Tap Open visit or Continue audit for an existing draft. Under New audit, your visits come before the team’s. Choose a store, filter by area or search by name, code or postcode.",
      "Select Practice for training. Choose Store audit only for a real visit. Completing a store audit sends the report, score and actions to the store tracker.",
      "Check your name, the visit date and address. Start the audit, check Visit details and tap Next.",
      "Open the assessment terms to read them. They appear in the report automatically. Record anything you couldn’t check and why.",
    ],
  },
  {
    id: "manager",
    seconds: 58,
    title: "Store manager Q&A",
    topics: "Manager’s name, fire arrangements and local risks",
    steps: [
      "Enter the name of the person answering. Open the topic you need or use Jump to a topic.",
      "Ask for the exact meeting place and what staff do when the alarm sounds. Compare the answers with the store plan. Write the replies down for the interviews.",
      "Choose Yes or No to mark the check shown. Typing alone doesn’t mark it. Leave the choice blank if you need to see more.",
      "Under Local risks, ask the manager to show how the team handles a delivery and reaches high stock. Assess the two tasks together for 05.02.",
      "Complete the other topics, including staffing, first aid, the building and its records. Tap Next for staff interviews.",
    ],
  },
  {
    id: "staff",
    seconds: 69,
    title: "Staff interviews",
    topics: "Four questions each and the practical checklist",
    steps: [
      "Ask up to two colleagues separately. Tap Add colleague, enter their initials or name and role, then Start interview.",
      "Each person gets two fire questions and two extra questions chosen at random. The extra questions are different for each colleague and stay the same when you return.",
      "Read the question aloud. Keep the manager’s answer to yourself. Record the colleague’s own words and choose Yes if correct or No if wrong or unsure.",
      "Leave an unasked question blank. Use N/A if it doesn’t apply to that colleague and explain why. Use Not asked this visit to exclude an answer recorded by mistake.",
      "For a demonstration, choose Use practical checklist. Tick only what you observed, mark missed steps and leave unasked steps blank.",
      "View audit check shows the result. Tap Interview to return to the same question. Tap Done after the last question, then Add second colleague if needed.",
    ],
  },
  {
    id: "incorrect",
    seconds: 37,
    title: "When an answer is wrong",
    topics: "Why a colleague’s No takes priority",
    steps: [
      "If the manager knows the meeting place and a colleague doesn’t, record the colleague’s words and tap No. Check 06.03 becomes No even if everyone else answered correctly.",
      "Tap Add details. Choose what went wrong and explain what the person missed. The points reflect how serious the mistake was. A check can show No and still earn some points.",
      "On an extra question, record what you saw in the store if asked. In place and Problem found describe the store. The colleague’s No still counts.",
      "Open the linked check and add the follow-up action, who will do it and the due date.",
    ],
  },
  {
    id: "evidence",
    seconds: 60,
    title: "Checks and evidence",
    topics: "Yes, No, N/A, photos, files and actions",
    steps: [
      "Use What to check for the section and Help for the individual question. The full report wording is under Help.",
      "Choose Yes when satisfied. Choose No for a problem. If you couldn’t verify required evidence, mark No and tick Evidence unavailable. Use N/A only when a check doesn’t apply, and give a reason.",
      "Use Note for observations. Add what you found, an action, an owner and a due date for each No. An interview may already supply the finding.",
      "Camera takes a new photo. Files adds saved pictures or a PDF. Tap Caption & location on the attachment and open the preview to check it. Leave personal details out of evidence.",
      "You’ll start with 55 checks. The total rises to 57 as the two interview checks are assessed. Check numbers stay the same throughout the visit and report.",
    ],
  },
  {
    id: "navigation",
    seconds: 61,
    title: "Find a check and work offline",
    topics: "Sections, filters, saving and resuming",
    steps: [
      "On a phone, tap Sections. On a larger screen, use the section list. Search for a subject, a person’s role or a check number such as 13.02.",
      "Use All checks to filter the current section. Refresh updates a filtered list. Show all brings every question back.",
      "While online, open the save status at the top. Choose Prepare for offline if needed and wait for Prepared for offline. Do this on the device you’ll take with you.",
      "Offline changes stay in this browser. Leave its data in place and reconnect. Open the save status and wait for Saved online before switching devices or finishing.",
      "Use the top left arrow to leave, then continue from Drafts. If another tab has the audit open, close that tab to edit here. If two versions appear, compare them before choosing which to keep.",
    ],
  },
  {
    id: "store",
    seconds: 83,
    title: "Store walk and previous actions",
    topics: "Store checks, first aid and earlier actions",
    steps: [
      "Follow Next through the store checks. Compare records with what you find. Wait until sign-out to mark 08.02. Check any answer that has already been filled in.",
      "A correct first-aid answer can fill 13.02. You still need to assess the first-aid kit separately at 13.01.",
      "At 16.03, tap Load store actions while online. Select only the actions you’re reviewing. Check earlier reports for anything missing.",
      "Choose the outcome and describe what you found for each selected action. Only selected actions affect 16.03. Removing one from the visit leaves the original in the tracker.",
    ],
  },
  {
    id: "sign",
    seconds: 48,
    title: "Review and signatures",
    topics: "Missing details, signing and unavailable signatures",
    steps: [
      "Check the action list with the store representative. Tap an action to see or change its details.",
      "Review shows what’s missing. Tap Fix next or choose an individual item. After filling it in, tap Review again.",
      "Draw the auditor signature with a finger or mouse. Undo removes the last stroke. Clear lets you start again.",
      "If the manager is signing, reuse their name. Otherwise enter the representative’s name. Let them sign for themselves. If they can’t, open If the representative can’t sign and record why.",
      "Check the score, warnings, action list and optional details. Wait for Saved online and Ready to complete.",
    ],
  },
  {
    id: "finish",
    seconds: 49,
    title: "Finish and find the report",
    topics: "Publication, downloading a PDF and corrections",
    steps: [
      "Tap Finish and check the store and audit type. Use Keep editing if something needs changing.",
      "Complete practice keeps the report in Audit Studio. Complete and publish sends a real visit to the store tracker. If the store update fails, use Retry saving to store.",
      "Saving a planned visit marks that stop complete. Go back to Audit Studio to see the next store at the top of Drafts. Practice visits and corrections leave the plan unchanged.",
      "Turn pages with the arrows or enter a page number. Enlarge the page to check the details. Use Download PDF to save a copy.",
      "Return to Completed to find the report later. Finished visits are read-only. If a correction is needed, Create linked revision starts a separate draft and preserves the original report.",
    ],
  },
] as const;

export function chapterDuration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
export const visitDuration = chapterDuration(visitChapters.reduce((sum, item) => sum + item.seconds, 0));
