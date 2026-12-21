/* eslint-disable @next/next/no-img-element -- standalone PDF, with all image requests served in memory */
import React, { type ReactNode } from "react";
import { FraCover, FraReferencePages } from "../fra/fra-shared-pages";
import {
  FRA_RISK_MATRIX,
  FRA_RISK_LIKELIHOOD_ORDER,
  FRA_RISK_CONSEQUENCE_ORDER,
} from "@/lib/fra/risk-rating";
import { visitOccupancy } from "@/lib/fra/occupancy";
import {
  factText,
  fileRole,
  previousLabels,
  siteDetails,
  type FraDraft,
  type FraFile,
} from "@/lib/fra-pilot/model";
import { factStatus } from "@/lib/fra-pilot/capture";
import { evidenceRoles, factFields, type EvidenceRole, type FraFieldId } from "@/lib/fra-pilot/fields";

export const chapters = {
  details: "Assessment Details",
  purpose: "Purpose of This Assessment",
  process: "Five steps of the assessment",
  travel: "Travel Distances",
  category: "Category L Fire Alarm Systems",
  resistance: "Fire Resistance",
  terms: "Terms, Conditions and Limitations",
  property: "About the Property",
  equipment: "Fire Safety Equipment – Visual Record",
  alarm: "Fire Alarm Systems and Call Points",
  lighting: "Emergency Lighting",
  doors: "Fire Doors and Fire Separation",
  electrical: "Electrical Installations and Testing",
  extinguishers: "Portable Fire-Fighting Equipment",
  sprinklers: "Sprinklers and Smoke Control",
  access: "Fire and Rescue Service Access",
  method: "Fire Risk Assessment Methodology",
  hazards: "Stage 1 – Fire Hazards",
  people: "Stage 2 – People at Risk",
  controls: "Stage 3 – Evaluate, remove, reduce and protect from risk",
  plan: "Fire Plan",
  roles: "Evacuation Roles and Responsibilities",
  report: "Fire Risk Assessment Report",
  checks: "Evidence from the H&S Visit",
  advice: "Staff Training Recommendations",
  risk: "7. Risk Rating",
  actions: "8. Action Plan",
  appendix: "Additional Site Pictures and Documents",
  review: "Assessor Review",
};
export type Chapter = keyof typeof chapters;
const empty = "Not recorded";
function Page({ id, children }: { id: Chapter; children: ReactNode }) {
  return (
    <section className="fra-print-page" id={id}>
      <h2>{chapters[id]}</h2>
      {children}
    </section>
  );
}
function Items({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
  // Reference numbers and photo labels take far less space than descriptive headings.
  const longest = Math.max(0, ...rows.map(([label]) => label.length));
  const layout = longest <= 11 ? "summary compact" : longest <= 24 ? "summary short" : "summary";
  return (
    <table className={layout}>
      <tbody>
        {rows.map(([label, detail], i) => (
          <tr key={i}>
            <th scope="row">{label}</th>
            <td>{detail || <span className="missing">{empty}</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Diagram({ name, alt }: { name: string; alt: string }) {
  return (
    <figure className="diagram">
      <img src={"/" + name + ".png"} alt={alt} />
      <figcaption>{alt}</figcaption>
    </figure>
  );
}
function rowCaption(f: FraFile) {
  return [f.caption || f.name, f.location, f.questionId].filter(Boolean).join(" · ");
}
function Photo({ file, index }: { file: FraFile; index: number }) {
  return (
    <figure className="photo">
      <img src={"/evidence/" + file.id} alt={file.caption || file.name} />
      <figcaption>
        <b>Photo {index}</b> · {rowCaption(file)}
      </figcaption>
    </figure>
  );
}
function Matrix({ draft: { review: r } }: { draft: FraDraft }) {
  const overall = r.likelihood && r.consequence ? FRA_RISK_MATRIX[r.likelihood][r.consequence] : null;
  return (
    <>
      <p>
        The assessor considers the likelihood of fire and the potential harm to people. The H&amp;S score and
        the number of incorrect interview responses do not determine this judgement.
      </p>
      <table className="matrix">
        <thead>
          <tr>
            <th>Likelihood</th>
            {FRA_RISK_CONSEQUENCE_ORDER.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {FRA_RISK_LIKELIHOOD_ORDER.map((l) => (
            <tr key={l}>
              <th>{l}</th>
              {FRA_RISK_CONSEQUENCE_ORDER.map((c) => {
                const value = FRA_RISK_MATRIX[l][c];
                return (
                  <td
                    key={c}
                    className={value + (r.likelihood === l && r.consequence === c ? " chosen" : "")}
                  >
                    {value}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <Items
        rows={[
          ["Likelihood", r.likelihood],
          ["Potential harm", r.consequence],
          ["Overall risk", overall || "Awaiting assessor judgement"],
        ]}
      />
      <h3>Assessment rationale and remaining concerns</h3>
      <p>{r.rationale || empty}</p>
      <h3>Review arrangements</h3>
      <Items
        rows={[
          ["Next review", r.reviewDate],
          ["Review sooner if", r.reviewTriggers],
          ["Limitations and their effect", r.limitations || "No additional explanation supplied"],
        ]}
      />
    </>
  );
}

export function VisitReport({ draft: d }: { draft: FraDraft }) {
  const { review: r, source: s, capture: c } = d;
  const { site } = s;
  const selected = s.files.filter((f) => fileRole(c, f) !== "excluded");
  const photos = selected.filter((f) => f.isPhoto);
  const docs = selected.filter((f) => !f.isPhoto);
  const cover = photos.find((f) => fileRole(c, f) === "premises");
  const showSprinklers =
    ["sprinklers", "smokeControl"].some((id) => factStatus(c.facts[id]) !== "not-applicable") ||
    photos.some((f) => ["sprinklers", "smokeControl"].includes(fileRole(c, f)));
  const contents = Object.entries(chapters).filter(([id]) => id !== "sprinklers" || showSprinklers);
  const gallery = (...roles: EvidenceRole[]) => {
    const images = photos.filter((f) => f !== cover && roles.includes(fileRole(c, f)));
    if (!images.length) return null;
    return (
      <div className={images.length > 1 ? "gallery pairs" : "gallery"}>
        {images.map((f) => (
          <Photo key={f.id} file={f} index={photos.indexOf(f) + 1} />
        ))}
      </div>
    );
  };
  const facts = (...ids: FraFieldId[]) => {
    return (
      <Items
        rows={ids.map((id) => {
          const field = factFields.find((f) => f.id === id)!;
          const refs = selected
            .filter((f) => c.facts[id]?.evidenceIds.includes(f.id))
            .map((f) =>
              f.isPhoto ? "Photo " + (photos.indexOf(f) + 1) : "Document " + (docs.indexOf(f) + 1),
            );
          return [field.label, [factText(c, id), refs.join(" · ")].filter(Boolean).join("\n")];
        })}
      />
    );
  };
  const notes = (...ids: string[]) => {
    const rows = s.rows.filter((row) => ids.includes(row.id));
    return rows.length ? <Items rows={rows.map((row) => ["H&S " + row.id, row.detail])} /> : null;
  };
  const rating = r.likelihood && r.consequence ? FRA_RISK_MATRIX[r.likelihood][r.consequence] : null;
  const findings = s.rows.filter((row) => row.finding && row.direct);
  const actions = r.actions.filter((a) => a.include);
  const type = c.facts.type?.value;
  const country = c.facts.jurisdiction?.value;
  const preOpening = type === "Pre-opening";
  const sourceDate = site.visitDate;
  const ref = site.storeCode + " / " + sourceDate + " / " + s.auditId.slice(0, 8);
  const responsibility = c.facts.responsibility;
  const responsibilityShort =
    factStatus(responsibility) === "recorded"
      ? responsibility.value.length > 110
        ? "See people and responsibilities"
        : responsibility.value
      : "Awaiting confirmation";
  return (
    <>
      <FraCover
        data={{
          premises: site.storeName,
          address: site.address,
          assessmentDate: r.assessmentDate,
          assessmentReviewDate: r.reviewDate,
          responsiblePerson: responsibilityShort,
          assessorName: r.assessor || empty,
        }}
        reportTitle={preOpening ? "Pre-Opening Fire Risk Assessment" : "Fire Risk Assessment"}
        reportSubtitle={"Review copy · " + ref}
        isPreOpeningAssessment={preOpening}
        status="For assessor review only · Not issued"
      />
      <Page id="details">
        <Items
          rows={[
            ["Client", "Footasylum"],
            ["Premises", site.storeName + " · " + site.storeCode],
            ["Address", site.address],
            ["Assessment type", type],
            ["Country", country],
            ["Assessment date", r.assessmentDate],
            ["Review date", r.reviewDate],
            ["Assessor", r.assessor],
            ["Store manager", [site.managerName, site.managerRole].filter(Boolean).join(" · ")],
            ["H&S visit", [sourceDate, site.auditor].filter(Boolean).join(" · ")],
            ["Source audit", s.auditId + " · revision " + s.revision],
          ]}
        />
        <h3>Scope and responsibilities</h3>
        {facts("scope", "responsibility")}
        <h3>Access and limitations</h3>
        <Items
          rows={[
            ["Visit notes", site.limitations],
            ["Other restrictions", factText(c, "limitations")],
            ["Effect on assessment", r.limitations],
          ]}
        />
      </Page>
      <section className="fra-print-page directory">
        <h2>Photo of Site / Building / Premises</h2>
        {cover ? (
          <Photo file={cover} index={photos.indexOf(cover) + 1} />
        ) : (
          <p className="notice">No premises photograph selected for this assessment.</p>
        )}
        <h2>Table of Contents</h2>
        <nav>
          {contents.map(([id, label]) => (
            <a key={id} href={"#" + id}>
              <span>{label}</span>
              <i />
              <b data-toc={id}>–</b>
            </a>
          ))}
        </nav>
      </section>
      <Page id="purpose">
        <p>
          This {preOpening ? "pre-opening " : ""}assessment records the fire hazards identified during the
          visit, who may be affected, the safeguards in place and the steps proposed to address remaining
          concerns.
        </p>
        <p>
          It uses the completed store audit, the records made available and the assessor’s observations.
          Manager statements and staff interviews identify what was reported by those asked. The evidence
          covers only the sample and areas recorded.
        </p>
        <Diagram name="fire-safety-process-overview" alt="Fire safety assessment and review process" />
        <h3>How to read this review</h3>
        <p>
          Unverified items and missing records are identified separately. A single answer covering several
          items cannot confirm individual equipment specifications, dates or measured distances.
        </p>
        <p className="notice">
          The following reference pages are from the KSS report template. Confirm the guidance appropriate to
          this site and its use before issue. The site observations and measurements follow the terms and
          limitations.
        </p>
      </Page>
      <FraReferencePages
        isPreOpeningAssessment={preOpening}
        review={{ date: sourceDate, usesOrder: country === "England" || country === "Wales" }}
        data={{
          assessmentDate: r.assessmentDate,
          travelDistancesEvidence:
            "For site measurements and findings, see Stage 3. These tables are reference information only.",
          fireAlarmCategoryEvidence:
            "For the installed system and available records, see Fire Alarm Systems and Call Points.",
        }}
      />
      <Page id="property">
        <Items rows={siteDetails(site, "premises").filter(([label]) => label !== "Visit restrictions")} />
        {facts("building", "buildDate", "adjacent", "openingHours", "sleeping")}
        <h3>Occupancy and capacity</h3>
        <p>{visitOccupancy(site) || "No usable floor area recorded. Occupancy estimates are unavailable."}</p>
        <p className="notice">
          These retail estimates use only the area recorded at the visit. Check the applicable floor areas,
          use, escape arrangements and any documented capacity separately.
        </p>
        {facts("occupancy")}
        {gallery("premises")}
      </Page>
      <Page id="equipment">
        <Diagram name="fire-equipment-systems-icons" alt="Fire safety equipment identification guide" />
        <h3>Systems recorded at the visit</h3>
        <Items rows={siteDetails(site, "systems")} />
        <p>
          Refer to the specific observations and service records that follow. The illustrations show equipment
          types and do not confirm their presence here.
        </p>
        {!showSprinklers && facts("sprinklers", "smokeControl")}
      </Page>
      <Page id="alarm">
        {facts("alarm", "alarmService")}
        {notes("07.06", "15.06", "15.10")}
        {gallery("alarm", "callPoints")}
      </Page>
      <Page id="lighting">
        {facts("lighting")}
        {notes("07.07", "15.07")}
        {gallery("lighting")}
      </Page>
      <Page id="doors">
        {facts("doors")}
        {notes("15.02", "15.03")}
        {gallery("doors")}
      </Page>
      <Page id="electrical">
        {facts("electrical")}
        {notes("07.01", "07.02")}
        {gallery("electrical")}
      </Page>
      <Page id="extinguishers">
        {facts("extinguishers")}
        {notes("07.10", "15.06")}
        {gallery("extinguishers")}
      </Page>
      {showSprinklers && (
        <Page id="sprinklers">
          {facts("sprinklers", "smokeControl")}
          {notes("07.08", "15.09")}
          {gallery("sprinklers", "smokeControl")}
        </Page>
      )}
      <Page id="access">
        <Items
          rows={[
            ["Address for attendance", site.address],
            ["Site access or restrictions", site.limitations],
          ]}
        />
        {facts("access", "adjacent")}
        {gallery("access")}
      </Page>
      <Page id="method">
        <p>
          The assessment brings together observations, conversations with staff and the manager, and records
          available at the visit. The following stages explain how this information is used.
        </p>
        {[
          [
            "Initial assessment and hazard identification",
            "Identify sources of fuel, oxygen and ignition. Consider the layout, the people present and anyone who may need help.",
          ],
          [
            "Evaluation and control measures",
            "Review the precautions and what the evidence shows about their condition. Record any restrictions, interim controls and matters for follow-up.",
          ],
          [
            "Recording, review and management",
            "Record the assessor’s judgement. Set priorities, name each action owner and agree when to review progress.",
          ],
        ].map(([title, text], i) => (
          <article key={title}>
            <Diagram name={"fra-methodology-stage-" + (i + 1)} alt={title} />
            <p>{text}</p>
          </article>
        ))}
      </Page>
      <Page id="hazards">
        {facts("fuel", "chemicals", "oxygen", "ignition", "contractors")}
        <h3>Local arrangements reported at the visit</h3>
        <Items rows={siteDetails(site, "hazards")} />
        {notes("15.05")}
        {gallery("hazards")}
      </Page>
      <Page id="people">
        <Items rows={siteDetails(site, "people")} />
        {facts("occupancy", "history", "training", "drills")}
        {notes("06.01", "06.02")}
        {gallery("people")}
      </Page>
      <Page id="controls">
        <Diagram
          name="fire-safety-measures-posters"
          alt="Fire safety measures and example fire action notices"
        />
        <h3>Means of escape and travel distances</h3>
        <Items rows={[["Exits recorded", site.exits]]} />
        {facts("routes")}
        {notes("15.01")}
        {gallery("routes")}
      </Page>
      <Page id="plan">
        <Diagram
          name="emergency-evacuation-flow"
          alt="Emergency evacuation flow diagram · general reference"
        />
        <h3>Site-specific information</h3>
        <Items rows={siteDetails(site, "escape")} />
        {facts("plan")}
        {!selected.some((f) => fileRole(c, f) === "plan") && (
          <p className="notice">
            No site plan is included. The evacuation flow diagram is general guidance only.
          </p>
        )}
        {gallery("plan")}
      </Page>
      <Page id="roles">
        <Diagram
          name="fire-safety-responsibilities-flow"
          alt="Fire safety responsibilities flow diagram · general reference"
        />
        <h3>Responsibilities at these premises</h3>
        {facts("responsibility", "evacuation")}
        <h3>Staff interviews and evacuation checks</h3>
        {notes("15.08", "06.03")}
      </Page>
      <Page id="report">
        <h3>Assessment overview</h3>
        <Items
          rows={[
            ["Premises", site.storeName],
            ["Assessor", r.assessor],
            ["Date", r.assessmentDate],
            ["Overall risk", rating || "Awaiting assessor judgement"],
            ["Assessor’s reasoning", r.rationale],
            ["Next review", r.reviewDate],
            ["Additional limitations", r.limitations],
          ]}
        />
        <h3>Findings needing attention</h3>
        {findings.length ? (
          <Items
            rows={findings.map((row) => [row.id + (row.danger ? " · Serious danger" : ""), row.detail])}
          />
        ) : (
          <p>
            No separate adverse or unverified result was identified in the linked fire checks. See assessor
            observations, limitations and recommendations.
          </p>
        )}
        {s.recommendations.length > 0 && (
          <p>Staff training recommendations are listed separately in this report.</p>
        )}
        <h3>Previous actions</h3>
        {notes("15.04", "16.03")}
        {s.previous.length ? (
          <Items
            rows={s.previous.map((a) => [
              a.title,
              [a.date, a.detail, a.outcome ? previousLabels[a.outcome] : "Not reviewed", a.note]
                .filter(Boolean)
                .join("\n"),
            ])}
          />
        ) : (
          <p>No previous fire action reviews were recorded in the source visit.</p>
        )}
      </Page>
      <Page id="checks">
        <p>
          Each result is attributed to its original audit check. The section references identify where the
          evidence was collected. Interview recommendations remain separate from site findings.
        </p>
        <table className="checks">
          <thead>
            <tr>
              <th>Check</th>
              <th>Question</th>
              <th>H&amp;S result</th>
            </tr>
          </thead>
          <tbody>
            {s.rows
              .filter((row) => row.direct)
              .map((row) => (
                <tr key={row.id}>
                  <th>{row.id}</th>
                  <td>{row.title}</td>
                  <td>
                    {row.outcome}
                    {row.staffOnly ? " · Advice" : ""}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        {s.rows
          .filter(
            (row) =>
              row.direct && !/^(?:06\.0[1-3]|07\.(?:0[12678]|10)|15\.\d\d|16\.03)$/.test(row.id) && row.notes,
          )
          .map((row) => (
            <div key={row.id}>
              <h3>Check {row.id}</h3>
              <p>{row.notes}</p>
            </div>
          ))}
      </Page>
      <Page id="advice">
        <p>
          Use these recommendations to support the colleagues interviewed. Incorrect or uncertain answers
          alone do not set the fire risk rating. Only the topics actually assessed are included.
        </p>
        {s.recommendations.length ? (
          s.recommendations.map((rec, i) => {
            const action = r.actions.find((a) => a.sourceQuestionId === rec.questionId && !a.include);
            return (
              <article key={i}>
                <h3>
                  {rec.topic} · {rec.staff}
                </h3>
                <Items
                  rows={[
                    ["H&S check", rec.questionId],
                    [
                      "Interview finding",
                      rec.explanation || "The colleague did not demonstrate the expected understanding.",
                    ],
                    ["Recommendation", rec.advice],
                    ...(action
                      ? [
                          [
                            "Linked H&S follow-up",
                            [action.text, action.owner, action.dueDate].filter(Boolean).join(" · "),
                          ] as [string, string],
                        ]
                      : []),
                  ]}
                />
              </article>
            );
          })
        ) : (
          <p>No staff training recommendations were recorded in the interviews.</p>
        )}
        <h3>Training and practice</h3>
        {facts("training", "drills")}
      </Page>
      <Page id="risk">
        <Matrix draft={d} />
      </Page>
      <Page id="actions">
        <p>
          These actions reflect the assessor’s review. Where a check number is shown, use it to follow the
          original H&amp;S action and avoid assigning it twice.
        </p>
        {actions.length ? (
          <table className="fra-action-plan-table">
            <thead>
              <tr>
                <th>Priority</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {actions.map((a, i) => (
                <tr key={i}>
                  <th>{a.priority || "To set"}</th>
                  <td>
                    {a.text || empty}
                    <p>
                      <b>Owner</b> · {a.owner || empty} <b>Due</b> · {a.dueDate || empty}
                    </p>
                    <small>{a.sourceQuestionId ? "H&S check " + a.sourceQuestionId : "FRA action"}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>No actions have been selected for this review.</p>
        )}
        {r.actions
          .filter((a) => !a.include && a.reason?.trim())
          .map((a, i) => (
            <p key={i}>
              Check {a.sourceQuestionId} · Excluded from this plan · {a.reason}
            </p>
          ))}
        <h3>Interim controls and follow-up</h3>
        {facts("controls")}
      </Page>
      <Page id="appendix">
        <p>
          {photos.length} photos and {docs.length} documents selected from the linked visit. Document
          originals are available from the visit record.
        </p>
        {!!docs.length && (
          <Items
            rows={docs.map((file, i) => [
              "Document " + (i + 1),
              [file.name, evidenceRoles[fileRole(c, file)], rowCaption(file)].join("\n"),
            ])}
          />
        )}
        {gallery("appendix")}
        {!!photos.length && (
          <>
            <h3>Photograph index</h3>
            <Items
              rows={photos.map((file, i) => [
                "Photo " + (i + 1),
                evidenceRoles[fileRole(c, file)] + " · " + rowCaption(file),
              ])}
            />
          </>
        )}
      </Page>
      <Page id="review">
        <p>
          This copy records the assessment prepared from the linked store visit. Signing confirms the
          assessor’s review of this version. Issue of an official assessment is a separate step.
        </p>
        <Items
          rows={[
            ["Store", site.storeName + " · " + site.storeCode],
            ["Assessment date", r.assessmentDate],
            ["Assessor", r.assessor],
            ["Next review", r.reviewDate],
            ["H&S reference", s.auditId + " · revision " + s.revision],
            ["FRA reference", d.id + " · revision " + d.revision],
            [
              "Evidence review",
              r.limitationsAccepted ? "Evidence and limitations reviewed" : "Awaiting confirmation",
            ],
          ]}
        />
        <h3>Assessor signature</h3>
        <p>
          Only a copy with the separate FRA signature and time of review below has been signed. The original
          H&amp;S signatures apply to the visit record only.
        </p>
        <div className="signature-box" />
      </Page>
    </>
  );
}
