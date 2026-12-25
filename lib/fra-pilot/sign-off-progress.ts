import type { FraSignOff } from './capture'

export type PdfVersion = { revision: number; hash: string }
type ProgressInput = {
  revision: number
  signedOff?: FraSignOff
  outdated: boolean
  dirty: boolean
  hasIssues: boolean
  preview?: PdfVersion
  seen?: PdfVersion
  approved: boolean
  signature: string
}

export function signOffStage(input: ProgressInput) {
  if (input.signedOff) return input.signedOff.issued ? 'issued' : 'reviewed'
  if (input.outdated) return 'outdated'
  if (input.hasIssues) return 'checks'
  const { preview, seen, revision } = input
  if (
    input.dirty ||
    !preview ||
    !seen ||
    preview.revision !== revision ||
    seen.revision !== revision ||
    seen.hash !== preview.hash
  )
    return 'preview'
  if (!input.approved) return 'confirm'
  return input.signature ? 'ready' : 'sign'
}

export type SignOffStage = ReturnType<typeof signOffStage>

export function matchesIssuedResult(result: { signedOff: FraSignOff; revision: number }, preview: PdfVersion) {
  return (
    !!result.signedOff?.issued &&
    result.revision === preview.revision + 1 &&
    result.signedOff.pdfRevision === preview.revision &&
    result.signedOff.sha256 === preview.hash
  )
}
