/* eslint-disable @next/next/no-img-element -- the same local images are used in standalone PDFs */
import React, { type ReactNode } from 'react'

type Cover = {
  premises: string
  address: string
  assessmentDate: string | null
  assessmentReviewDate: string | null
  responsiblePerson: string
  assessorName: string
}

export function FraCover({data, reportTitle, reportSubtitle, logoError, onLogoError, isPreOpeningAssessment, status}:{
  data: Cover
  reportTitle:string
  reportSubtitle:string
  logoError?:boolean
  onLogoError?:()=>void
  isPreOpeningAssessment:boolean
  status?:string
}){
  return <>
      {/* Front Page – top: branding/title, middle: site (largest), lower: boxed details, footer */}
      <div className="fra-a4-page fra-print-page fra-front-page page-break-after-always p-12 max-w-4xl mx-auto">
        <div className="fra-front-page-body flex flex-col min-h-[calc(100vh-120px)] print:min-h-[267mm]">
          {/* Top third: document type */}
          <div className="fra-front-page-title-band text-center mb-6 py-2">
            {logoError ? (
              <p className="text-lg font-semibold text-slate-700">KSS NW Ltd</p>
            ) : (
              <img
                src="/kss-logo.png"
                alt="KSS NW Ltd"
                className="fra-kss-logo fra-kss-logo-cover h-10 w-auto max-w-[42mm] mx-auto object-contain"
                onError={onLogoError}
              />
            )}
            <h1 className="text-2xl font-bold text-slate-900 mt-4">{reportTitle}</h1>
            <p className="text-base font-medium text-slate-600 mt-2">{reportSubtitle}</p>
            <hr className="mt-3 w-24 mx-auto border-slate-300" />
          </div>

          {/* Middle: premises + address (largest text), very light grey behind for restraint */}
          <div className="fra-front-page-address-block flex-1 flex flex-col justify-center text-center mb-6 py-4 px-4 rounded-lg">
            <p className="fra-front-page-premises text-2xl md:text-3xl font-bold text-slate-900 leading-tight">{data.premises}</p>
            <p className="mt-3 text-lg text-slate-700 whitespace-pre-line max-w-xl mx-auto">{data.address}</p>
          </div>

          {/* Lower: boxed assessment details */}
          <div className="fra-front-page-details border border-slate-200 rounded-lg bg-slate-50/50 px-6 py-5 space-y-2 text-sm">
            <p><span className="font-semibold">Assessment Date:</span> {data.assessmentDate ? new Date(data.assessmentDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</p>
            <p><span className="font-semibold">Review Date:</span> {isPreOpeningAssessment && !status ? (data.assessmentReviewDate || 'Before public opening') : data.assessmentReviewDate ? new Date(data.assessmentReviewDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</p>
            <p><span className="font-semibold">Responsible Person:</span> {data.responsiblePerson}</p>
            <p><span className="font-semibold">Assessor:</span> {data.assessorName} – KSS NW Ltd</p>
          </div>

          <div className="fra-front-page-footer mt-auto pt-6 border-t border-slate-200 text-center text-xs text-slate-600 space-y-1">
            <p>{status || 'Prepared in accordance with the Regulatory Reform (Fire Safety) Order 2005'}</p>
            <p>Prepared by KSS NW Ltd | Confidential</p>
            <p>Confidential – for the use of the client and relevant duty holders only.</p>
          </div>
        </div>
      </div>

  </>
}

export function FraReferencePages({data, printHeaderContent, isPreOpeningAssessment, review}:{
  data: Pick<Cover, 'assessmentDate'> & {travelDistancesEvidence?:string; fireAlarmCategoryEvidence?:string}
  printHeaderContent?:ReactNode
  isPreOpeningAssessment:boolean
  review?:{usesOrder:boolean; date:string}
}){
  return <>
      {/* Regulatory Reform (Fire Safety) Order 2005 – FIRE RISK ASSESSMENT (5 steps) */}
      <div id={review ? "process" : undefined} className="fra-section fra-a4-page fra-print-page page-break-after-always p-12 max-w-4xl mx-auto">
        <div className="fra-print-page-header hidden print:flex print:items-center print:justify-between print:border-b print:border-slate-300 print:pb-2 print:mb-4 print:text-[11pt] print:font-semibold print:text-slate-900">
          {printHeaderContent}
        </div>
        <div className="bg-slate-100 border border-slate-300 rounded-lg p-6 mb-8 text-center">
          <h2 className="text-xl font-bold text-slate-900">{review && !review.usesOrder ? 'Fire safety assessment process' : 'Regulatory Reform (Fire Safety) Order 2005'}</h2>
          <h2 className="text-xl font-bold text-slate-900 mt-2">FIRE RISK ASSESSMENT</h2>
        </div>
        <div className="space-y-4 text-sm">
          <div className="border border-slate-300 rounded-lg p-4 bg-white">
            <div className="flex gap-3">
              <span className="font-bold text-slate-700 shrink-0">STEP 1:</span>
              <div>
                <p className="font-semibold uppercase text-slate-800">Identify fire hazards</p>
                <ul className="list-disc list-inside mt-2 space-y-1 text-slate-700">
                  <li>Sources of ignition</li>
                  <li>Sources of fuel</li>
                  <li>Work processes</li>
                </ul>
              </div>
            </div>
          </div>
          <div className="border border-slate-300 rounded-lg p-4 bg-white">
            <div className="flex gap-3">
              <span className="font-bold text-slate-700 shrink-0">STEP 2:</span>
              <p className="font-semibold uppercase text-slate-800">Identify the location of people at significant risk in case of fire</p>
            </div>
          </div>
          <div className="border border-slate-300 rounded-lg p-4 bg-white">
            <div className="flex gap-3">
              <span className="font-bold text-slate-700 shrink-0">STEP 3:</span>
              <div>
                <p className="font-semibold uppercase text-slate-800">Evaluate the risk</p>
                <ul className="list-disc list-inside mt-2 space-y-1 text-slate-700">
                  <li>Are existing fire safety measures adequate?</li>
                  <li>Control of ignition sources / sources of fuel</li>
                  <li>Fire detection / warning</li>
                  <li>Means of escape</li>
                  <li>Means of fighting fire</li>
                  <li>Maintenance and testing of fire precautions</li>
                  <li>Fire safety training for employees</li>
                  <li>Emergency services provisions and information</li>
                </ul>
                <p className="font-semibold uppercase text-slate-800 mt-3">Carry out any improvements needed</p>
              </div>
            </div>
          </div>
          <div className="border border-slate-300 rounded-lg p-4 bg-white">
            <div className="flex gap-3">
              <span className="font-bold text-slate-700 shrink-0">STEP 4:</span>
              <div>
                <p className="font-semibold uppercase text-slate-800">Record findings and action taken</p>
                <ul className="list-disc list-inside mt-2 space-y-1 text-slate-700">
                  <li>Prepare emergency plan</li>
                  <li>Inform, instruct and train employees in fire precautions</li>
                </ul>
              </div>
            </div>
          </div>
          <div className="border border-slate-300 rounded-lg p-4 bg-white">
            <div className="flex gap-3">
              <span className="font-bold text-slate-700 shrink-0">STEP 5:</span>
              <div>
                <p className="font-semibold uppercase text-slate-800">Keep assessment under review</p>
                <ul className="list-disc list-inside mt-2 space-y-1 text-slate-700">
                  <li>Revise if situation changes</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Travel Distances */}
      <div id={review ? "travel" : undefined} className="fra-section fra-a4-page fra-print-page page-break-after-always p-12 max-w-4xl mx-auto">
        <div className="fra-print-page-header hidden print:flex print:items-center print:justify-between print:border-b print:border-slate-300 print:pb-2 print:mb-4 print:text-[11pt] print:font-semibold print:text-slate-900">
          {printHeaderContent}
        </div>
        <h2 className="text-xl font-semibold mb-4">Travel Distances:</h2>
        <p className="text-sm leading-relaxed mb-4">
          The distance of travel should be measured as the actual distance between any point in the building and the nearest storey exit. Recommended maximum travel distances for escape are detailed below.
        </p>
        <div className="fra-keep fra-travel-distances-tables overflow-x-auto mt-4 space-y-4">
          <table className="fra-print-table w-full border border-slate-300 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">No.</th>
                <th className="border border-slate-300 p-2 text-left">Category of risk</th>
                <th className="border border-slate-300 p-2 text-left">Distance of travel within room, work-room or enclosure</th>
                <th className="border border-slate-300 p-2 text-left">Total distance of travel</th>
              </tr>
            </thead>
            <tbody>
              <tr><td colSpan={4} className="border border-slate-300 p-2 font-semibold bg-slate-50">TABLE A: Escape in more than one direction (Factories)</td></tr>
              <tr><td className="border border-slate-300 p-2">1</td><td className="border border-slate-300 p-2">High</td><td className="border border-slate-300 p-2">12m</td><td className="border border-slate-300 p-2">25m</td></tr>
              <tr><td className="border border-slate-300 p-2">2</td><td className="border border-slate-300 p-2">Normal</td><td className="border border-slate-300 p-2">25m</td><td className="border border-slate-300 p-2">45m</td></tr>
              <tr><td className="border border-slate-300 p-2">3</td><td className="border border-slate-300 p-2">Low</td><td className="border border-slate-300 p-2">35m</td><td className="border border-slate-300 p-2">60m</td></tr>
            </tbody>
          </table>
          <table className="fra-print-table w-full border border-slate-300 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">No.</th>
                <th className="border border-slate-300 p-2 text-left">Category of risk</th>
                <th className="border border-slate-300 p-2 text-left">Distance of travel within room, work-room or enclosure</th>
                <th className="border border-slate-300 p-2 text-left">Total distance of travel</th>
              </tr>
            </thead>
            <tbody>
              <tr><td colSpan={4} className="border border-slate-300 p-2 font-semibold bg-slate-50">TABLE B: Escape in one direction only (Factories)</td></tr>
              <tr><td className="border border-slate-300 p-2">4</td><td className="border border-slate-300 p-2">High</td><td className="border border-slate-300 p-2">6m</td><td className="border border-slate-300 p-2">12m</td></tr>
              <tr><td className="border border-slate-300 p-2">5</td><td className="border border-slate-300 p-2">Normal</td><td className="border border-slate-300 p-2">12m</td><td className="border border-slate-300 p-2">25m</td></tr>
              <tr><td className="border border-slate-300 p-2">6</td><td className="border border-slate-300 p-2">Low</td><td className="border border-slate-300 p-2">25m</td><td className="border border-slate-300 p-2">45m</td></tr>
            </tbody>
          </table>
          <table className="fra-print-table w-full border border-slate-300 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">No.</th>
                <th className="border border-slate-300 p-2 text-left">Category of risk</th>
                <th className="border border-slate-300 p-2 text-left">Distance of travel within room, work-room or enclosure</th>
                <th className="border border-slate-300 p-2 text-left">Total distance of travel</th>
              </tr>
            </thead>
            <tbody>
              <tr><td colSpan={4} className="border border-slate-300 p-2 font-semibold bg-slate-50">TABLE C: Escape in more than one direction (Shops)</td></tr>
              <tr><td className="border border-slate-300 p-2">1</td><td className="border border-slate-300 p-2">High</td><td className="border border-slate-300 p-2">12m</td><td className="border border-slate-300 p-2">25m</td></tr>
              <tr><td className="border border-slate-300 p-2">2</td><td className="border border-slate-300 p-2">Normal</td><td className="border border-slate-300 p-2">25m</td><td className="border border-slate-300 p-2">45m</td></tr>
            </tbody>
          </table>
          <table className="fra-print-table w-full border border-slate-300 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">No.</th>
                <th className="border border-slate-300 p-2 text-left">Category of risk</th>
                <th className="border border-slate-300 p-2 text-left">Distance of travel within room, work-room or enclosure</th>
                <th className="border border-slate-300 p-2 text-left">Total distance of travel</th>
              </tr>
            </thead>
            <tbody>
              <tr><td colSpan={4} className="border border-slate-300 p-2 font-semibold bg-slate-50">TABLE D: Escape in one direction only (Shops)</td></tr>
              <tr><td className="border border-slate-300 p-2">3</td><td className="border border-slate-300 p-2">High</td><td className="border border-slate-300 p-2">6m</td><td className="border border-slate-300 p-2">12m</td></tr>
              <tr><td className="border border-slate-300 p-2">4</td><td className="border border-slate-300 p-2">Normal</td><td className="border border-slate-300 p-2">12m</td><td className="border border-slate-300 p-2">25m</td></tr>
            </tbody>
          </table>
          <table className="fra-print-table w-full border border-slate-300 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">No.</th>
                <th className="border border-slate-300 p-2 text-left">Category of risk</th>
                <th className="border border-slate-300 p-2 text-left">Distance of travel within room, work-room or enclosure</th>
                <th className="border border-slate-300 p-2 text-left">Total distance of travel</th>
              </tr>
            </thead>
            <tbody>
              <tr><td colSpan={4} className="border border-slate-300 p-2 font-semibold bg-slate-50">TABLE E: Escape in more than one direction (Offices)</td></tr>
              <tr><td className="border border-slate-300 p-2">1</td><td className="border border-slate-300 p-2">Normal</td><td className="border border-slate-300 p-2">25m</td><td className="border border-slate-300 p-2">45m</td></tr>
            </tbody>
          </table>
          <table className="fra-print-table w-full border border-slate-300 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">No.</th>
                <th className="border border-slate-300 p-2 text-left">Category of risk</th>
                <th className="border border-slate-300 p-2 text-left">Distance of travel within room, work-room or enclosure</th>
                <th className="border border-slate-300 p-2 text-left">Total distance of travel</th>
              </tr>
            </thead>
            <tbody>
              <tr><td colSpan={4} className="border border-slate-300 p-2 font-semibold bg-slate-50">TABLE F: Escape in one direction only (Offices)</td></tr>
              <tr><td className="border border-slate-300 p-2">2</td><td className="border border-slate-300 p-2">Normal</td><td className="border border-slate-300 p-2">12m</td><td className="border border-slate-300 p-2">25m</td></tr>
            </tbody>
          </table>
        </div>
        <div className="mt-4 text-sm">
          <p className="mb-2">
            Where a room is an inner room (i.e. a room accessible only via an access room) the distance to the exit from the access room should be a maximum of:
          </p>
          <ul className="list-disc list-inside ml-4 space-y-1">
            <li>If the inner room is of &apos;high risk&apos; 6m</li>
            <li>If the access room is of &apos;normal risk&apos; 12m</li>
            <li>If the access room is of &apos;low risk&apos; 25m</li>
          </ul>
          <p className="mt-4 font-medium text-slate-700">
            {data.travelDistancesEvidence || 'Travel distances should be measured and compared with the guidance above.'}
          </p>
        </div>
      </div>

      {/* Category L Fire Alarm Systems - Life Protection */}
      <div id={review ? "category" : undefined} className="fra-section fra-a4-page fra-print-page page-break-after-always p-12 max-w-4xl mx-auto">
        <div className="fra-print-page-header hidden print:flex print:items-center print:justify-between print:border-b print:border-slate-300 print:pb-2 print:mb-4 print:text-[11pt] print:font-semibold print:text-slate-900">
          {printHeaderContent}
        </div>
        <h2 className="text-xl font-semibold mb-4">Category L Fire Alarm Systems - Life Protection</h2>
        <div className="space-y-3 text-sm leading-snug">
          <p>
            Life protection systems can be divided into various categories, L1, L2, L3, L4, L5.
          </p>
          <p>
            <strong>L1</strong> provides for Automatic Fire Detection (AFD) to be installed into all areas of a building.
          </p>
          <p>
            <strong>L2</strong> provides Automatic Fire Detection (AFD) as defined in L3 as well as high risk or hazardous areas. Examples of this could be Kitchens, boiler rooms, sleeping risk, storerooms if not fire resistant or if smoke could affect escape routes.
          </p>
          <p>
            <strong>L3</strong> Automatic Fire Detection (AFD) with smoke detection should be installed on escape routes with detection in rooms opening onto escape routes.
          </p>
          <p>
            <strong>L4</strong> provides Automatic Fire Detection (AFD) within escape routes only.
          </p>
          <p>
            <strong>L5</strong> is installed in building with a specific risk that has been identified. An example of this would be if there was an area of high risk that requires detection the category would be L5/M.
          </p>
        </div>
        <figure className="fra-figure mt-6">
          <img
            src="/fra-category-l-fire-alarm-systems.png"
            alt="Category L1, L2, L3, L4 and L5 fire alarm system floor plans showing smoke detector and manual call point placement"
            className="w-full max-w-4xl mx-auto rounded border border-slate-200 print:max-w-full"
          />
          <figcaption className="text-xs text-slate-500 mt-2 text-center">
            L1–L5 fire alarm system coverage: detector and manual call point placement by category.
          </figcaption>
          <p className="text-sm mt-3 font-medium text-slate-700 text-center">
            {data.fireAlarmCategoryEvidence || 'Confirm the installed alarm category and coverage from the system design and commissioning records.'}
          </p>
        </figure>
      </div>

      {/* Fire Resistance */}
      <div id={review ? "resistance" : undefined} className="fra-section fra-a4-page fra-print-page page-break-after-always p-12 max-w-4xl mx-auto">
        <div className="fra-print-page-header hidden print:flex print:items-center print:justify-between print:border-b print:border-slate-300 print:pb-2 print:mb-4 print:text-[11pt] print:font-semibold print:text-slate-900">
          {printHeaderContent}
        </div>
        <h2 className="text-xl font-semibold mb-4">Fire Resistance:</h2>
        <div className="space-y-4 text-sm leading-relaxed">
          <p>
            There are standards recommended for the fire resistance of the elements of a building structure (e.g. floors, walls etc.) and these are given in the table below.
          </p>
        </div>
        <div className="overflow-x-auto mt-6">
          <table className="fra-print-table w-full border border-slate-300 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">Element being separated or protected</th>
                <th className="border border-slate-300 p-2 text-left">Walls (mins)</th>
                <th className="border border-slate-300 p-2 text-left">Fire-resisting doors (mins)</th>
                <th className="border border-slate-300 p-2 text-left">Floors (mins)</th>
              </tr>
            </thead>
            <tbody>
              <tr><td className="border border-slate-300 p-2">Floor immediately over a basement</td><td className="border border-slate-300 p-2">—</td><td className="border border-slate-300 p-2">—</td><td className="border border-slate-300 p-2">60</td></tr>
              <tr><td className="border border-slate-300 p-2">All separating floors</td><td className="border border-slate-300 p-2">—</td><td className="border border-slate-300 p-2">—</td><td className="border border-slate-300 p-2">30 (1)</td></tr>
              <tr><td className="border border-slate-300 p-2">Separating a stairway</td><td className="border border-slate-300 p-2">30</td><td className="border border-slate-300 p-2">30 (2)</td><td className="border border-slate-300 p-2">—</td></tr>
              <tr><td className="border border-slate-300 p-2">Separating a protected lobby</td><td className="border border-slate-300 p-2">30</td><td className="border border-slate-300 p-2">30</td><td className="border border-slate-300 p-2">—</td></tr>
              <tr><td className="border border-slate-300 p-2">Separating a lift well</td><td className="border border-slate-300 p-2">30 (4)</td><td className="border border-slate-300 p-2">30 (3)</td><td className="border border-slate-300 p-2">—</td></tr>
              <tr><td className="border border-slate-300 p-2">Separating a lift motor room</td><td className="border border-slate-300 p-2">30</td><td className="border border-slate-300 p-2">30</td><td className="border border-slate-300 p-2">—</td></tr>
              <tr><td className="border border-slate-300 p-2">Separating a protected route</td><td className="border border-slate-300 p-2">30</td><td className="border border-slate-300 p-2">30 (2)</td><td className="border border-slate-300 p-2">—</td></tr>
              <tr><td className="border border-slate-300 p-2">Separating compartments</td><td className="border border-slate-300 p-2">60</td><td className="border border-slate-300 p-2">60</td><td className="border border-slate-300 p-2">—</td></tr>
              <tr><td className="border border-slate-300 p-2">In a corridor to sub-divide it</td><td className="border border-slate-300 p-2">30</td><td className="border border-slate-300 p-2">30</td><td className="border border-slate-300 p-2">—</td></tr>
              <tr><td className="border border-slate-300 p-2">In a stairway from ground floor to basement</td><td className="border border-slate-300 p-2">—</td><td className="border border-slate-300 p-2">2 x 30 or 1 x 60</td><td className="border border-slate-300 p-2">—</td></tr>
            </tbody>
          </table>
        </div>
        <div className="mt-4 text-sm space-y-1">
          <p>(1) Fire/smoke stopping cavity barriers and fire dampers in ductwork</p>
          <p>(2) Excluding incomplete floors e.g. a gallery floor</p>
          <p>(3) Except a door to a WC containing no fire risk</p>
          <p>(4) Except a lift well contained within a stairway enclosure</p>
        </div>
      </div>

      {/* Terms, Conditions and Limitations */}
      <div id={review ? "terms" : undefined} className="fra-a4-page fra-print-page fra-terms-page page-break-after-always p-12 max-w-4xl mx-auto">
        <div className="fra-print-page-header hidden print:flex print:items-center print:justify-between print:border-b print:border-slate-300 print:pb-2 print:mb-4 print:text-[11pt] print:font-semibold print:text-slate-900">
          {printHeaderContent}
        </div>
        <h2 className="text-xl font-semibold mb-4">Fire Risk Assessment – Terms, Conditions and Limitations</h2>
        <div className="space-y-4 text-sm leading-relaxed">
          {review ? <>
            <p>This review is based on the scope and evidence recorded for this visit. It is subject to the limitations described in this report. Check the applicable duties and guidance for the location and use of the premises before issue.</p>
            <p>Access is limited to the areas identified by the assessor. No assumption is made about areas which were inaccessible or outside the agreed scope.</p>
          </> : <>
          <p>
            This Fire Risk Assessment has been undertaken in accordance with the requirements of the
            Regulatory Reform (Fire Safety) Order 2005 and relevant supporting
            guidance.
          </p>
          <p>
            It is agreed that, in order to enable a thorough inspection and assessment, the Fire Risk Assessor was
            permitted open and free access to all areas of the premises reasonably accessible at the time of the
            assessment and review.
          </p>
          </>}
          <p>
            It is the responsibility of the Responsible Person to ensure that all relevant personnel are aware of
            the Fire Risk Assessor&apos;s visit and that the assessor is not hindered in the carrying out of their duties.
          </p>

          <h3 className="font-semibold mt-4 mb-2">Scope of Assessment</h3>
          <p>
            This Fire Risk Assessment is based on:
          </p>
          <ul className="list-disc list-inside ml-4 space-y-1">
            <li>A visual inspection of the premises</li>
            <li>Review of fire safety arrangements in place at the time of the assessment</li>
            {review ? <>
              <li>Records available for review, as identified in the evidence and equipment sections</li>
              <li>Observations recorded during the visit on {review.date || 'the date shown in the visit record'}</li>
            </> : <>
            <li>{isPreOpeningAssessment ? 'Consideration of commissioning, handover and pre-opening records made available at the time of assessment' : 'Consideration of documented records made available, including fire alarm testing, emergency lighting tests and fire drill records'}</li>
            <li>{isPreOpeningAssessment ? `Observations made during the pre-opening fire risk assessment conducted on ${data.assessmentDate || 'the assessment date'}` : `Observations made during a Health & Safety and Fire Safety audit conducted on ${data.assessmentDate || 'the assessment date'}`}</li>
            </>}
          </ul>
          <p className="mt-4">
            No intrusive inspection, destructive testing, or specialist testing of fire systems, structural elements,
            luminance levels, alarm sound pressure levels or HVAC systems has been undertaken as part of this
            assessment.
          </p>

          <h3 className="font-semibold mt-4 mb-2">Limitations</h3>
          <p>
            Whilst all reasonable care has been taken to identify matters that may give rise to fire risk, this
            assessment cannot be regarded as a guarantee that all fire hazards or deficiencies have been
            identified.
          </p>
          <p>
            The assessment is based on a sample of conditions observed at the time of inspection. It is possible
            that this may not be fully representative of all conditions present at all times.
          </p>
          <p>
            The Fire Risk Assessor cannot be held responsible for:
          </p>
          <ul className="list-disc list-inside ml-4 space-y-1">
            <li>Failure to implement recommendations</li>
            <li>Deterioration in standards following the assessment</li>
            <li>Changes in use, layout, occupancy or management practices after the date of assessment</li>
            <li>Acts or omissions of employees, contractors or third parties</li>
          </ul>

          <h3 className="font-semibold mt-4 mb-2">Enforcement and Insurers</h3>
          <p>
            The Fire Risk Assessor should be notified of any visit, or intended visit, by an enforcing authority or
            insurer relating to fire safety matters. Where requirements or recommendations are made by an enforcing
            authority, insurer or competent third party, it is the responsibility of the Responsible Person to ensure
            compliance within appropriate timescales.
          </p>

          <h3 className="font-semibold mt-4 mb-2">Specialist Advice</h3>
          <p>
            Where hazards are identified that, in the opinion of the Fire Risk Assessor, require specialist advice or
            further investigation, this will be highlighted. The decision to appoint specialist contractors or
            consultants, and any associated costs, remains the responsibility of the Responsible Person.
          </p>

          <h3 className="font-semibold mt-4 mb-2">Liability</h3>
          <p>
            KSS NW Ltd limits its liability for any loss, damage or injury (including consequential or indirect loss)
            arising from the performance of this Fire Risk Assessment to the extent permitted by law and as
            defined by the company&apos;s professional indemnity insurance.
          </p>
        </div>
      </div>

  </>
}
