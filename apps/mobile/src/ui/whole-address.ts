// An e-mail address inside a sentence, held on one line: the line breaker may not part it at its "@" or its dots
// (issue 1418, list H: Help broke "usj.test"). U+2060, the word joiner, draws nothing. Give the plain text as the
// accessible label, so a screen reader hears the sentence as written.
const JOINER = '\u2060';

export const wholeAddress = (text: string) =>
  text.replace(/\S+@\S+\.[A-Za-z]+/g, (address) =>
    address.replace(/[@.]/g, `${JOINER}$&${JOINER}`),
  );
