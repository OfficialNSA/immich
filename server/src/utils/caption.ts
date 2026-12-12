export type CaptionBox = [number, number, number, number];

export type CaptionPhrase = {
  phrase: string;
  boxes: CaptionBox[];
};

export type CaptionFace = {
  name: string | null;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

const SINGULAR_PERSON_WORDS = new Set([
  'adult',
  'baby',
  'boy',
  'bride',
  'child',
  'dad',
  'father',
  'friend',
  'girl',
  'grandfather',
  'grandmother',
  'groom',
  'guy',
  'kid',
  'lady',
  'man',
  'mom',
  'mother',
  'person',
  'player',
  'skier',
  'student',
  'surfer',
  'teenager',
  'toddler',
  'woman',
]);

const PLURAL_PERSON_WORDS = new Set([
  'adults',
  'babies',
  'boys',
  'children',
  'couple',
  'family',
  'friends',
  'girls',
  'group',
  'guys',
  'kids',
  'ladies',
  'men',
  'people',
  'persons',
  'players',
  'students',
  'teenagers',
  'toddlers',
  'women',
]);

const ARTICLE = /\b(?:a|an|the)\s+$/i;

type PhraseKind = 'singular' | 'plural';

type PhraseMatch = {
  index: number;
  kind: PhraseKind;
  boxes: CaptionBox[];
};

type FaceAssignment = {
  face: CaptionFace;
  phrase: number;
};

const getPhraseKind = (phrase: string): PhraseKind | null => {
  const words = phrase
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  if (words.some((word) => PLURAL_PERSON_WORDS.has(word))) {
    return 'plural';
  }

  if (words.some((word) => SINGULAR_PERSON_WORDS.has(word))) {
    return 'singular';
  }

  return null;
};

const getArea = ([x1, y1, x2, y2]: CaptionBox) => Math.max(0, x2 - x1) * Math.max(0, y2 - y1);

const contains = ([x1, y1, x2, y2]: CaptionBox, x: number, y: number) => x >= x1 && x <= x2 && y >= y1 && y <= y2;

const getFaceArea = (face: CaptionFace) => getArea([face.x1, face.y1, face.x2, face.y2]);

const joinNames = (names: string[]) =>
  names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

const assignFaces = (phrases: PhraseMatch[], faces: CaptionFace[]): FaceAssignment[] => {
  const assignments: FaceAssignment[] = [];
  for (const face of faces) {
    const x = (face.x1 + face.x2) / 2;
    const y = (face.y1 + face.y2) / 2;
    let best: { phrase: number; area: number } | null = null;
    for (const [phrase, match] of phrases.entries()) {
      for (const box of match.boxes) {
        const area = getArea(box);
        if (contains(box, x, y) && (!best || area < best.area)) {
          best = { phrase, area };
        }
      }
    }

    if (best) {
      assignments.push({ face, phrase: best.phrase });
    }
  }

  return assignments;
};

const getReplacement = (match: PhraseMatch, faces: CaptionFace[]): string | null => {
  if (faces.length === 0) {
    return null;
  }

  if (match.kind === 'singular') {
    const [face] = faces.toSorted((a, b) => getFaceArea(b) - getFaceArea(a));
    return face.name || null;
  }

  if (faces.length < 2 || faces.some(({ name }) => !name)) {
    return null;
  }

  return joinNames(faces.map(({ name }) => name!));
};

const locatePhrases = (caption: string, phrases: CaptionPhrase[]) => {
  const lowerCaption = caption.toLowerCase();
  const located: Array<CaptionPhrase & { start: number; end: number }> = [];
  let cursor = 0;
  for (const phrase of phrases) {
    const start = lowerCaption.indexOf(phrase.phrase.toLowerCase(), cursor);
    if (start === -1) {
      continue;
    }

    const end = start + phrase.phrase.length;
    located.push({ ...phrase, start, end });
    cursor = end;
  }

  return located;
};

export const renderCaption = (caption: string, phrases: CaptionPhrase[] | null, faces: CaptionFace[]): string => {
  if (!phrases || phrases.length === 0 || faces.length === 0) {
    return caption;
  }

  const located = locatePhrases(caption, phrases);
  const matches: Array<PhraseMatch & { start: number; end: number }> = [];
  for (const phrase of located) {
    const kind = getPhraseKind(phrase.phrase);
    if (kind) {
      matches.push({ index: matches.length, kind, boxes: phrase.boxes, start: phrase.start, end: phrase.end });
    }
  }

  const assignments = assignFaces(matches, faces);
  const replacements: Array<{ start: number; end: number; text: string }> = [];
  for (const [index, match] of matches.entries()) {
    const assigned = assignments.filter(({ phrase }) => phrase === index).map(({ face }) => face);
    const text = getReplacement(match, assigned);
    if (!text) {
      continue;
    }

    const article = ARTICLE.exec(caption.slice(0, match.start));
    replacements.push({ start: article ? article.index : match.start, end: match.end, text });
  }

  let result = caption;
  for (const { start, end, text } of replacements.toReversed()) {
    result = result.slice(0, start) + text + result.slice(end);
  }

  return result;
};
