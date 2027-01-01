// M67's questions (05 M67: "FAQ (static, bundled, keys)"): first the six the S11-Settings F2 board draws, in its
// order and under its keys (copy-notes, help.q.*), then six from the user guide. The board draws no answer: each answer (help.a.*) is a
// suggestion on the "Decided for you" list (B26) and says only what APP-CONCEPT §2 decides, with no money
// (the wallet and prices are extras, off until their gates).
import { tk } from '@cousj/i18n';

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const FAQ: readonly FaqItem[] = [
  { id: 'howRideWorks', question: tk('help.q.howRideWorks'), answer: tk('help.a.howRideWorks') },
  { id: 'whoSeesHome', question: tk('help.q.whoSeesHome'), answer: tk('help.a.whoSeesHome') },
  { id: 'canCancel', question: tk('help.q.canCancel'), answer: tk('help.a.canCancel') },
  { id: 'driverNoShow', question: tk('help.q.driverNoShow'), answer: tk('help.a.driverNoShow') },
  {
    id: 'requestDeclined',
    question: tk('help.q.requestDeclined'),
    answer: tk('help.a.requestDeclined'),
  },
  { id: 'stopOffering', question: tk('help.q.stopOffering'), answer: tk('help.a.stopOffering') },
  // After the board's six: the user guide's questions that a member may need here (issue 1476).
  { id: 'verified', question: tk('help.q.verified'), answer: tk('help.a.verified') },
  { id: 'phoneNumber', question: tk('help.q.phoneNumber'), answer: tk('help.a.phoneNumber') },
  { id: 'location', question: tk('help.q.location'), answer: tk('help.a.location') },
  { id: 'danger', question: tk('help.q.danger'), answer: tk('help.a.danger') },
  { id: 'blockReport', question: tk('help.q.blockReport'), answer: tk('help.a.blockReport') },
  { id: 'myData', question: tk('help.q.myData'), answer: tk('help.a.myData') },
];
