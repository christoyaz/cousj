// The safety feature's data shapes (05 M62, M62b, M63, M63b). Pure types: the screens are fed by props, and
// the typed calls that fill them (`create_report`, `list_my_reports`, `get_block_effects`, `block_user`,
// `unblock_user`, `list_blocked_users`) come with the database part of B39.

/** 02 §4 `report_category`, by the code the server stores. */
export type ReportCategory =
  | 'harassment'
  | 'inappropriate_message'
  | 'unsafe_driving'
  | 'asked_for_cash_or_fare'
  | 'fake_identity'
  | 'discrimination'
  | 'spam'
  | 'low_rating_followup'
  | 'payment'
  | 'charter'
  | 'other';

/** What the Report sheet hands to the caller on Send report (03 `create_report`'s category, note, also block). */
export interface ReportSubmission {
  category: ReportCategory;
  /** The trimmed note, or null when the member wrote none. Never logged. */
  note: string | null;
  /** The "Also block" checkbox; always false when the sheet was given `canBlock` false. */
  alsoBlock: boolean;
  /** The reporter's yes to attaching the pair's conversation (03 `p_include_conversation`); always false when the sheet was not given `canAttachConversation`. */
  includeConversation: boolean;
}

/** The caller's part of the send: nothing yet, running, failed, or refused by the daily limit (≤ 10, 03 DL). */
export type ReportSendStatus = 'idle' | 'sending' | 'error' | 'rate_limited';

/** 02 §4 `report_status`. */
export type ReportStatus = 'open' | 'in_review' | 'escalated' | 'actioned' | 'dismissed';

/** One of the member's own reports, as `list_my_reports` gives it: no target, no outcome (05 M62). */
export interface MyReportRow {
  id: string;
  category: ReportCategory;
  status: ReportStatus;
  /** When the report was sent, an ISO instant. */
  createdAt: string;
}

/** A shared upcoming trip that blocking cancels with no penalty (`get_block_effects`, 03 DL-9). */
export interface BlockEffect {
  tripId: string;
  /** The trip's departure, an ISO instant; the sheet writes it in Beirut time. */
  departureAt: string;
  /** What the trip is, already translated ("To CST"). */
  label: string;
}

/** Whether the shared trips have been read yet. */
export type BlockEffectsStatus = 'loading' | 'ready' | 'error';

/** The caller's part of the block: nothing yet, running, or failed. */
export type BlockStatus = 'idle' | 'blocking' | 'error';

/** A blocked member as the list shows them: the full name and nothing else (05 M63). */
export interface BlockedMember {
  id: string;
  fullName: string;
}
