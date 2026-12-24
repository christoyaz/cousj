// The publish draft (05 M16 Purpose: `PublishDraftContext`, memory only, lost if the app is killed; B28 part 2b):
// one form for M16, M19 and M20, the active campuses read once for the flow, the quote asked as the route and
// the departure change (quote.ts), and the trip M20 published, which M21 shows. The publish stack's layout
// holds it, so the draft lives while the stack does. The quoter is a port: the layout passes
// publish-server.ts's, the tests a fake.
import {
  createContext,
  useContext,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
} from 'react';
import { useActiveCampuses, type CampusesQuery } from '../campuses';
import {
  initialPublishForm,
  publishFormReducer,
  type PublishForm,
  type PublishFormAction,
} from './form';
import type { SentPublish, UnansweredPublish } from './publish-flow';
import { publishQuoter } from './publish-server';
import {
  usePublishQuote,
  type PublishQuoter,
  type PublishQuoteRequest,
  type PublishQuoteState,
  type QuoteOutcome,
} from './quote';
import { beirutInstant } from './when';

export interface PublishedDraft {
  /** The first trip; null for a weekly publish with no trip yet. */
  tripId: string | null;
  /** When that trip leaves: the server skips holidays, so it can be after the chosen day. */
  firstDepartureAt: string | null;
  form: PublishForm;
}

export interface PublishDraftValue {
  form: PublishForm;
  dispatch: Dispatch<PublishFormAction>;
  campuses: CampusesQuery;
  retryCampuses: () => void;
  quote: PublishQuoteState;
  fresh: (options?: { force?: boolean }) => Promise<QuoteOutcome>;
  /** The publish whose answer is not known, while the form is as it was sent. */
  unanswered: UnansweredPublish;
  published: PublishedDraft | null;
  setPublished: (published: PublishedDraft | null) => void;
}

const PublishDraftContext = createContext<PublishDraftValue | null>(null);

/** The quote's request once the campus and the point are chosen; the departure joins when it is. */
function quoteRequest(form: PublishForm): PublishQuoteRequest | null {
  if (form.campusId === null || form.place === null) return null;
  return {
    campusId: form.campusId,
    direction: form.direction,
    point: { lat: form.place.lat, lng: form.place.lng },
    departureAt: form.leaveAt === null ? null : beirutInstant(form.day, form.leaveAt),
  };
}

export interface PublishDraftProviderProps {
  children: ReactNode;
  quoter?: PublishQuoter;
  /** A draft to start from (tests); else a new one for now, with no campus. */
  initialForm?: PublishForm;
}

export function PublishDraftProvider({
  children,
  quoter = publishQuoter,
  initialForm,
}: PublishDraftProviderProps) {
  const [form, dispatch] = useReducer(
    publishFormReducer,
    initialForm,
    (start) => start ?? initialPublishForm(new Date(), null),
  );
  const { query: campuses, retry: retryCampuses } = useActiveCampuses();
  const request = useMemo(() => quoteRequest(form), [form]);
  const { state: quote, fresh } = usePublishQuote(quoter, request);
  const [published, setPublished] = useState<PublishedDraft | null>(null);
  const sent = useRef<{ form: string; publish: SentPublish } | null>(null);
  const unanswered = useMemo<UnansweredPublish>(() => {
    const as = JSON.stringify(form);
    return {
      read: () => (sent.current?.form === as ? sent.current.publish : null),
      keep: (publish) => {
        sent.current = publish === null ? null : { form: as, publish };
      },
    };
  }, [form]);
  const value = useMemo(
    () => ({
      form,
      dispatch,
      campuses,
      retryCampuses,
      quote,
      fresh,
      unanswered,
      published,
      setPublished,
    }),
    [form, campuses, retryCampuses, quote, fresh, unanswered, published],
  );
  return <PublishDraftContext.Provider value={value}>{children}</PublishDraftContext.Provider>;
}

export function usePublishDraft(): PublishDraftValue {
  const value = useContext(PublishDraftContext);
  if (value === null) throw new Error('usePublishDraft: outside the publish stack');
  return value;
}
