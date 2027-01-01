// The links of a PDF deliverable (design 09 §9.4). The chapters link to each other as files, which leads nowhere
// once pandoc has joined them: a link to a file of the same PDF becomes an anchor inside it, and any other
// relative link points at that file in the public repository at the built commit. pdf.ts builds from these copies;
// the chapters themselves are never changed.
import { posix } from 'node:path';

const REPOSITORY = 'https://github.com/christoyaz/cousj';

/** The anchor GitHub gives a heading: the links in the chapters are written for it. */
export const headingSlug = (heading: string): string =>
  heading
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N} _-]/gu, '')
    .replace(/ /g, '-');

const fileAnchor = (path: string): string =>
  headingSlug(path.replace(/\.md$/, '').replace(/[/.]/g, ' '));

const FENCE = /^ *(`{3,}|~{3,})/;

/** Calls `prose` on each run of lines outside fenced code blocks; the blocks stay as they are. */
function outsideFences(text: string, prose: (run: string) => string): string {
  const runs: string[] = [];
  let run: string[] = [];
  let fence = '';
  const close = () => {
    if (run.length > 0) runs.push(fence === '' ? prose(run.join('\n')) : run.join('\n'));
    run = [];
  };
  for (const line of text.split('\n')) {
    const mark = FENCE.exec(line)?.[1] ?? '';
    if (fence === '' && mark !== '') {
      close();
      fence = mark;
      run.push(line);
    } else {
      run.push(line);
      if (fence !== '' && mark.startsWith(fence) && line.trim() === mark) {
        close();
        fence = '';
      }
    }
  }
  close();
  return runs.join('\n');
}

interface Chapter {
  text: string;
  /** The anchor of the file itself: its first heading, or one put at its top. */
  top: string;
  /** GitHub's anchor of each heading, to the anchor the PDF has. */
  anchors: Map<string, string>;
}

function anchored(path: string, source: string): Chapter {
  const name = fileAnchor(path);
  const anchors = new Map<string, string>();
  const seen = new Map<string, number>();
  let top = '';
  const text = outsideFences(source, (run) =>
    run.replace(/^(#{1,6}) +(.*?) *$/gm, (line, marks: string, heading: string) => {
      const own = /\{#([^\s}]+)[^}]*\}$/.exec(heading)?.[1];
      const base = headingSlug(own === undefined ? heading : heading.replace(/ *\{[^}]*\}$/, ''));
      let count = seen.get(base) ?? 0;
      // A heading may already be named `x-1`: GitHub goes on to the next free number.
      while (anchors.has(count === 0 ? base : `${base}-${String(count)}`)) count += 1;
      seen.set(base, count + 1);
      const slug = count === 0 ? base : `${base}-${String(count)}`;
      const anchor = own ?? `${name}--${slug}`;
      anchors.set(own ?? slug, anchor);
      top ||= anchor;
      return own === undefined ? `${marks} ${heading} {#${anchor}}` : line;
    }),
  );
  return top === ''
    ? { text: `[]{#${name}}\n\n${text}`, top: name, anchors }
    : { text, top, anchors };
}

export interface Linked {
  /** Each source's rewritten text, by its repo-relative path. */
  files: Map<string, string>;
  /** `file: target` for a link to a file or a heading that is not there. */
  broken: string[];
}

/** Rewrites the relative links of one document's sources, which are in reading order. */
export function linkSources(
  sources: Map<string, string>,
  sha: string,
  exists: (path: string) => boolean = () => true,
): Linked {
  const chapters = new Map([...sources].map(([path, text]) => [path, anchored(path, text)]));
  const broken: string[] = [];

  const resolve = (from: string, target: string): string => {
    // A web or mail address is already a link.
    if (/^([a-z][a-z\d+.-]*:|\/\/)/i.test(target)) return target;
    const [file = '', fragment] = target.split('#', 2);
    let path = from;
    if (file !== '') {
      path = file.startsWith('/') ? file.slice(1) : posix.join(posix.dirname(from), file);
      path = path.replace(/\/$/, '');
    }
    const chapter = chapters.get(path);
    if (chapter !== undefined) {
      if (fragment === undefined) return `#${chapter.top}`;
      const anchor = chapter.anchors.get(fragment);
      if (anchor === undefined) broken.push(`${from}: ${target}`);
      return `#${anchor ?? chapter.top}`;
    }
    if (!exists(path)) broken.push(`${from}: ${target}`);
    const hash = fragment === undefined ? '' : `#${fragment}`;
    return `${REPOSITORY}/blob/${sha}/${path}${hash}`;
  };

  const rewrite = (from: string, run: string): string => {
    // Code spans are set aside, so a link written inside one is not touched. A span never crosses a blank line.
    const spans: string[] = [];
    const masked = run.replace(
      /(?<!`)(`+)(?!`)(?:(?!\n *\n)[\s\S])*?(?<!`)\1(?!`)/g,
      (span) => `\uE000${String(spans.push(span) - 1)}\uE000`,
    );
    return (
      masked
        // An inline link; a picture keeps its path, which pandoc reads through --resource-path.
        .replace(
          /(?<!!)(\[(?:[^[\]]|\[[^\]]*\])*\]\()([^()\s]+)((?:\s+"[^"]*")?\))/g,
          (_, open: string, target: string, close: string) =>
            `${open}${resolve(from, target)}${close}`,
        )
        // A reference definition; a footnote's `[^1]:` is not one.
        .replace(
          /^( {0,3}\[(?!\^)[^\]]+\]: +)(\S+)/gm,
          (_, label: string, target: string) => `${label}${resolve(from, target)}`,
        )
        .replace(/\uE000(\d+)\uE000/g, (_, at: string) => spans[Number(at)] ?? '')
    );
  };

  const files = new Map(
    [...chapters].map(([path, chapter]) => [
      path,
      outsideFences(chapter.text, (run) => rewrite(path, run)),
    ]),
  );
  return { files, broken };
}
