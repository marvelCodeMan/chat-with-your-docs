export type AbstainReason = 'low_score' | 'model_declined' | 'no_valid_citation' | 'no_documents';

const NOT_FOUND = "I couldn't find this in your documents.";
const NO_DOCUMENTS = "You don't have any ready documents yet. Upload one on the Documents page.";

export function abstainMessage(reason: AbstainReason): string {
  return reason === 'no_documents' ? NO_DOCUMENTS : NOT_FOUND;
}
