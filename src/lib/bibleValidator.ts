export interface CanonicalBibleBook {
  number: number; // 1..66 standard Protestant canon order
  name: string; // Preferred French canonical display name
  chapters: number;
  aliases: string[];
}

export const CANONICAL_FRENCH_BIBLE_BOOKS: CanonicalBibleBook[] = [
  { number: 1, name: 'Genèse', chapters: 50, aliases: ['genese', 'gen', 'gn'] },
  { number: 2, name: 'Exode', chapters: 40, aliases: ['exode', 'ex'] },
  { number: 3, name: 'Lévitique', chapters: 27, aliases: ['levitique', 'lev', 'lv'] },
  { number: 4, name: 'Nombres', chapters: 36, aliases: ['nombres', 'nombre', 'nom', 'nb'] },
  { number: 5, name: 'Deutéronome', chapters: 34, aliases: ['deuteronome', 'deut', 'dt'] },
  { number: 6, name: 'Josué', chapters: 24, aliases: ['josue', 'jos'] },
  { number: 7, name: 'Juges', chapters: 21, aliases: ['juges', 'juge', 'jg'] },
  { number: 8, name: 'Ruth', chapters: 4, aliases: ['ruth', 'rt'] },
  { number: 9, name: '1 Samuel', chapters: 31, aliases: ['1 samuel', '1samuel', '1 sam', '1sam', 'i samuel'] },
  { number: 10, name: '2 Samuel', chapters: 24, aliases: ['2 samuel', '2samuel', '2 sam', '2sam', 'ii samuel'] },
  { number: 11, name: '1 Rois', chapters: 22, aliases: ['1 rois', '1rois', '1 roi', '1r', 'i rois'] },
  { number: 12, name: '2 Rois', chapters: 25, aliases: ['2 rois', '2rois', '2 roi', '2r', 'ii rois'] },
  { number: 13, name: '1 Chroniques', chapters: 29, aliases: ['1 chroniques', '1chroniques', '1 chronique', '1 chr', '1chr', 'i chroniques'] },
  { number: 14, name: '2 Chroniques', chapters: 36, aliases: ['2 chroniques', '2chroniques', '2 chronique', '2 chr', '2chr', 'ii chroniques'] },
  { number: 15, name: 'Esdras', chapters: 10, aliases: ['esdras', 'esd'] },
  { number: 16, name: 'Néhémie', chapters: 13, aliases: ['nehemie', 'neh'] },
  { number: 17, name: 'Esther', chapters: 10, aliases: ['esther', 'est'] },
  { number: 18, name: 'Job', chapters: 42, aliases: ['job', 'jb'] },
  { number: 19, name: 'Psaume', chapters: 150, aliases: ['psaume', 'psaumes', 'ps', 'psa'] },
  { number: 20, name: 'Proverbes', chapters: 31, aliases: ['proverbes', 'proverbe', 'prov', 'pr'] },
  { number: 21, name: 'Ecclésiaste', chapters: 12, aliases: ['ecclesiaste', 'ecc', 'eccl', 'qohelet'] },
  { number: 22, name: 'Cantique des cantiques', chapters: 8, aliases: ['cantique des cantiques', 'cantique', 'cantiques', 'cant', 'ct'] },
  { number: 23, name: 'Ésaïe', chapters: 66, aliases: ['esaie', 'isaie', 'es', 'is'] },
  { number: 24, name: 'Jérémie', chapters: 52, aliases: ['jeremie', 'jer', 'jr'] },
  { number: 25, name: 'Lamentations', chapters: 5, aliases: ['lamentations', 'lamentations de jeremie', 'lam', 'lm'] },
  { number: 26, name: 'Ézéchiel', chapters: 48, aliases: ['ezechiel', 'ezekiel', 'ez'] },
  { number: 27, name: 'Daniel', chapters: 12, aliases: ['daniel', 'dan', 'dn'] },
  { number: 28, name: 'Osée', chapters: 14, aliases: ['osee', 'os'] },
  { number: 29, name: 'Joël', chapters: 4, aliases: ['joel', 'jl'] },
  { number: 30, name: 'Amos', chapters: 9, aliases: ['amos', 'am'] },
  { number: 31, name: 'Abdias', chapters: 1, aliases: ['abdias', 'ab'] },
  { number: 32, name: 'Jonas', chapters: 4, aliases: ['jonas', 'jon'] },
  { number: 33, name: 'Michée', chapters: 7, aliases: ['michee', 'mi'] },
  { number: 34, name: 'Nahum', chapters: 3, aliases: ['nahum', 'nah', 'na'] },
  { number: 35, name: 'Habacuc', chapters: 3, aliases: ['habacuc', 'habakuk', 'habakuc', 'hab'] },
  { number: 36, name: 'Sophonie', chapters: 3, aliases: ['sophonie', 'soph', 'so'] },
  { number: 37, name: 'Aggée', chapters: 2, aliases: ['aggee', 'ag'] },
  { number: 38, name: 'Zacharie', chapters: 14, aliases: ['zacharie', 'zach', 'za'] },
  { number: 39, name: 'Malachie', chapters: 4, aliases: ['malachie', 'mal', 'ml'] },
  { number: 40, name: 'Matthieu', chapters: 28, aliases: ['matthieu', 'matt', 'mt'] },
  { number: 41, name: 'Marc', chapters: 16, aliases: ['marc', 'mc'] },
  { number: 42, name: 'Luc', chapters: 24, aliases: ['luc', 'lc'] },
  { number: 43, name: 'Jean', chapters: 21, aliases: ['jean', 'jn'] },
  { number: 44, name: 'Actes', chapters: 28, aliases: ['actes', 'actes des apotres', 'ac', 'act'] },
  { number: 45, name: 'Romains', chapters: 16, aliases: ['romains', 'romain', 'rom', 'rm'] },
  { number: 46, name: '1 Corinthiens', chapters: 16, aliases: ['1 corinthiens', '1corinthiens', '1 cor', '1cor', 'i corinthiens'] },
  { number: 47, name: '2 Corinthiens', chapters: 13, aliases: ['2 corinthiens', '2corinthiens', '2 cor', '2cor', 'ii corinthiens'] },
  { number: 48, name: 'Galates', chapters: 6, aliases: ['galates', 'galate', 'gal', 'ga'] },
  { number: 49, name: 'Éphésiens', chapters: 6, aliases: ['ephesiens', 'ephesien', 'eph'] },
  { number: 50, name: 'Philippiens', chapters: 4, aliases: ['philippiens', 'philippien', 'phil', 'ph'] },
  { number: 51, name: 'Colossiens', chapters: 4, aliases: ['colossiens', 'colossien', 'col'] },
  { number: 52, name: '1 Thessaloniciens', chapters: 5, aliases: ['1 thessaloniciens', '1thessaloniciens', '1 thess', '1thess', '1 th', 'i thessaloniciens'] },
  { number: 53, name: '2 Thessaloniciens', chapters: 3, aliases: ['2 thessaloniciens', '2thessaloniciens', '2 thess', '2thess', '2 th', 'ii thessaloniciens'] },
  { number: 54, name: '1 Timothée', chapters: 6, aliases: ['1 timothee', '1timothee', '1 tim', '1tim', 'i timothee'] },
  { number: 55, name: '2 Timothée', chapters: 4, aliases: ['2 timothee', '2timothee', '2 tim', '2tim', 'ii timothee'] },
  { number: 56, name: 'Tite', chapters: 3, aliases: ['tite', 'tt'] },
  { number: 57, name: 'Philémon', chapters: 1, aliases: ['philemon', 'phm'] },
  { number: 58, name: 'Hébreux', chapters: 13, aliases: ['hebreux', 'heb'] },
  { number: 59, name: 'Jacques', chapters: 5, aliases: ['jacques', 'jacq', 'jc'] },
  { number: 60, name: '1 Pierre', chapters: 5, aliases: ['1 pierre', '1pierre', '1 pi', '1pi', '1 p', 'i pierre'] },
  { number: 61, name: '2 Pierre', chapters: 3, aliases: ['2 pierre', '2pierre', '2 pi', '2pi', '2 p', 'ii pierre'] },
  { number: 62, name: '1 Jean', chapters: 5, aliases: ['1 jean', '1jean', '1 jn', '1jn', 'i jean'] },
  { number: 63, name: '2 Jean', chapters: 1, aliases: ['2 jean', '2jean', '2 jn', '2jn', 'ii jean'] },
  { number: 64, name: '3 Jean', chapters: 1, aliases: ['3 jean', '3jean', '3 jn', '3jn', 'iii jean'] },
  { number: 65, name: 'Jude', chapters: 1, aliases: ['jude', 'jd'] },
  { number: 66, name: 'Apocalypse', chapters: 22, aliases: ['apocalypse', 'apoc', 'ap'] },
];

const BOOK_LOOKUP = new Map<string, CanonicalBibleBook>();
for (const book of CANONICAL_FRENCH_BIBLE_BOOKS) {
  BOOK_LOOKUP.set(stripAccentsLower(book.name), book);
  for (const alias of book.aliases) {
    BOOK_LOOKUP.set(stripAccentsLower(alias), book);
  }
}

export function stripAccentsLower(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.’'"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findCanonicalBook(bookName: string): CanonicalBibleBook | null {
  const key = stripAccentsLower(bookName);
  if (!key) return null;
  return BOOK_LOOKUP.get(key) || null;
}

export interface ParsedBibleReference {
  valid: boolean;
  book?: CanonicalBibleBook;
  chapter?: number;
  verseStart?: number;
  verseEnd?: number;
  chapterAndVerse?: string;
  canonicalReference: string;
  normalizedKey: string;
  issue?: string;
}

/**
 * Parses and validates a French Bible reference like "Josué 1:3", "Psaumes 16:5-6",
 * "1 Corinthiens 3:21-23", "Jude 1:24" or "Jude 24".
 */
export function parseAndValidateBibleReference(input: {
  reference?: string;
  book?: string;
  chapter?: string | number;
  verse?: string | number;
}): ParsedBibleReference {
  const rawRef = (input.reference || '').trim();
  const rawBook = (input.book || '').trim();
  const rawChapter = input.chapter !== undefined ? String(input.chapter).trim() : '';
  const rawVerse = input.verse !== undefined ? String(input.verse).trim() : '';

  let bookStr = rawBook;
  let chapterNum: number | undefined;
  let verseStart: number | undefined;
  let verseEnd: number | undefined;

  // Try structured fields first if provided
  if (rawBook && rawChapter && rawVerse) {
    const chMatch = rawChapter.match(/^(\d{1,3})$/);
    const vsMatch = rawVerse.match(/^(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?$/);
    if (chMatch && vsMatch) {
      chapterNum = Number(chMatch[1]);
      verseStart = Number(vsMatch[1]);
      verseEnd = vsMatch[2] ? Number(vsMatch[2]) : undefined;
    }
  }

  // Fallback / primary parse from combined reference string
  if (!bookStr || !chapterNum || !verseStart) {
    const cleaned = rawRef
      .replace(/\s*:\s*/g, ':')
      .replace(/\s*,\s*/g, ':')
      .replace(/\s*[-–—]\s*/g, '-')
      .replace(/\s+/g, ' ')
      .trim();

    // Standard "Book Chapter:Verse(-VerseEnd)"
    const fullMatch = cleaned.match(/^(.+?)\s+(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$/);
    if (fullMatch) {
      bookStr = fullMatch[1].trim();
      chapterNum = Number(fullMatch[2]);
      verseStart = Number(fullMatch[3]);
      verseEnd = fullMatch[4] ? Number(fullMatch[4]) : undefined;
    } else {
      // Single-chapter books like "Jude 24" or "Abdias 17"
      const singleChMatch = cleaned.match(/^(.+?)\s+(\d{1,3})(?:-(\d{1,3}))?$/);
      if (singleChMatch) {
        const candidateBook = findCanonicalBook(singleChMatch[1].trim());
        if (candidateBook && candidateBook.chapters === 1) {
          bookStr = candidateBook.name;
          chapterNum = 1;
          verseStart = Number(singleChMatch[2]);
          verseEnd = singleChMatch[3] ? Number(singleChMatch[3]) : undefined;
        }
      }
    }
  }

  const fallbackKey = (s: string) =>
    stripAccentsLower(s).replace(/\s*:\s*/g, ':').replace(/\s*-\s*/g, '-');

  const canonicalBook = findCanonicalBook(bookStr);
  if (!canonicalBook) {
    const label = rawRef || `${rawBook} ${rawChapter}:${rawVerse}`.trim();
    return {
      valid: false,
      canonicalReference: label,
      normalizedKey: fallbackKey(label),
      issue: `Livre biblique non reconnu dans le canon francophone (« ${bookStr || rawRef} »).`,
    };
  }

  if (!chapterNum || chapterNum < 1 || chapterNum > canonicalBook.chapters) {
    const label = rawRef || `${canonicalBook.name} ${rawChapter}:${rawVerse}`.trim();
    return {
      valid: false,
      book: canonicalBook,
      canonicalReference: label,
      normalizedKey: fallbackKey(label),
      issue: `Chapitre invalide pour ${canonicalBook.name} (chapitres valides : 1 à ${canonicalBook.chapters}).`,
    };
  }

  if (!verseStart || verseStart < 1 || verseStart > 176) {
    const label = rawRef || `${canonicalBook.name} ${chapterNum}:${rawVerse}`.trim();
    return {
      valid: false,
      book: canonicalBook,
      chapter: chapterNum,
      canonicalReference: label,
      normalizedKey: fallbackKey(label),
      issue: `Numéro de verset invalide pour ${canonicalBook.name} ${chapterNum}.`,
    };
  }

  if (verseEnd !== undefined && (verseEnd < verseStart || verseEnd > 176 || verseEnd - verseStart > 8)) {
    const label = rawRef || `${canonicalBook.name} ${chapterNum}:${verseStart}-${verseEnd}`;
    return {
      valid: false,
      book: canonicalBook,
      chapter: chapterNum,
      verseStart,
      canonicalReference: label,
      normalizedKey: fallbackKey(label),
      issue: `Plage de versets invalide (${verseStart}-${verseEnd}).`,
    };
  }

  const chapterAndVerse = verseEnd ? `${chapterNum}:${verseStart}-${verseEnd}` : `${chapterNum}:${verseStart}`;
  const canonicalReference = `${canonicalBook.name} ${chapterAndVerse}`;

  return {
    valid: true,
    book: canonicalBook,
    chapter: chapterNum,
    verseStart,
    verseEnd,
    chapterAndVerse,
    canonicalReference,
    normalizedKey: `${canonicalBook.number}:${chapterAndVerse}`,
  };
}

/**
 * Produces a deterministic deduplication key for any Bible reference.
 * Example: "Psaumes 16 : 6" and "Psaume 16:6" both map to "19:16:6".
 */
export function normalizeBibleReferenceKey(reference: string): string {
  const trimmed = (reference || '').trim();
  if (!trimmed) return '';
  const parsed = parseAndValidateBibleReference({ reference: trimmed });
  return parsed.normalizedKey;
}
