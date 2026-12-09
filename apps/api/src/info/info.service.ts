import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  defaultOfficeInfo,
  type FaqEntry,
  formatOfficeHours,
  type Hotline,
  type KnowledgeEntry,
  type KnowledgeEntryCreate,
  type KnowledgeEntryUpdate,
  type OfficeInfo,
  type OfficeInfoUpdate,
} from '@repo/shared';
import { env } from '../config/env.js';
import { InfoRepository } from './info.repository.js';

/** Always first, as on `/info/hotlines`, even when the agency list fails. */
export const NATIONAL_HOTLINE: Hotline = {
  name: 'National emergency',
  contactNumber: '911',
};

/** Ends every feedback message and the first chat reply, so help is a call away (NFR5). */
export function emergencyLine(office: Pick<OfficeInfo, 'name' | 'phones'>) {
  return `For emergencies, call ${NATIONAL_HOTLINE.contactNumber} or ${office.name} at ${office.phones[0]}.`;
}

/** Lines joined into sentences, each ending in a period. */
function sentences(lines: string[]) {
  return lines
    .map((line) => (/[.!?]$/.test(line) ? line : `${line}.`))
    .join(' ');
}

/** Words that ask for a number to call. */
const CONTACT_WORDS = [
  'hotline',
  'contact',
  'number',
  'call',
  'phone',
  'telepono',
  'tawag',
  'numero',
  'kontak',
  'cellphone',
  'mobile',
];

/** Words that name the office itself, so office info answers before any entry. */
const OFFICE_WORDS = ['office', 'opisina'];

/**
 * Words that ask for an address or hours. Evacuation centers and other places
 * have these too, so they answer with the office info only when no
 * knowledge-base entry fits.
 */
const OFFICE_DETAIL_WORDS = ['address', 'location', 'located', 'hour', 'oras'];

/** Words that ask who works at the office. */
const STAFF_WORDS = ['staff', 'kawani', 'tauhan', 'empleyado', 'employee'];

/** Words that can ask when the office is open, or whether a bridge is. */
const OPENING_WORDS = ['open', 'bukas', 'abli', 'close', 'closed'];

/** Words that show a question is addressed to the office rather than a place. */
const SECOND_PERSON_WORDS = ['you', 'kayo', 'kamo'];

/**
 * True equivalents in English, Tagalog and Hiligaynon, so a question meets a
 * knowledge-base entry whichever language it uses. Intent keywords (where,
 * open, work, head) stay out: expanding them into "office" or "staff" made
 * unrelated questions look like office or staff questions.
 */
const SYNONYM_GROUPS = [
  ['hotline', 'telepono', 'tawag', 'numero', 'kontak', 'cellphone', 'mobile'],
  ['office', 'opisina'],
  ['address', 'location', 'located'],
  ['open', 'bukas', 'abli'],
  ['close', 'closed'],
  ['hour', 'oras'],
  ['staff', 'kawani', 'tauhan', 'empleyado', 'employee'],
  ['role', 'tungkulin'],
];

/** Words too common to say what a question is about. */
const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'am',
  'do',
  'does',
  'did',
  'can',
  'could',
  'will',
  'would',
  'should',
  'may',
  'might',
  'must',
  'i',
  'me',
  'my',
  'you',
  'your',
  'yours',
  'we',
  'our',
  'us',
  'he',
  'him',
  'his',
  'she',
  'her',
  'it',
  'its',
  'they',
  'them',
  'their',
  'what',
  'which',
  'who',
  'whom',
  'whose',
  'when',
  'where',
  'why',
  'how',
  'this',
  'that',
  'these',
  'those',
  'there',
  'here',
  'one',
  'some',
  'any',
  'all',
  'and',
  'or',
  'but',
  'if',
  'then',
  'so',
  'of',
  'to',
  'in',
  'on',
  'at',
  'for',
  'with',
  'from',
  'by',
  'about',
  'as',
  'into',
  'over',
  'after',
  'before',
  'between',
  'up',
  'down',
  'out',
  'off',
  'again',
  'further',
  'once',
  'please',
  'po',
  'paki',
  'pakiusap',
  // Tagalog and Hiligaynon question words, so a shared "ano" or "paano"
  // doesn't look like a shared topic with an entry title.
  'ano',
  'paano',
  'sino',
  'sin',
  'kailan',
  'san',
  'saan',
  'nasaan',
  'diin',
  'ngaa',
  'kamusta',
  'kumusta',
  'gagawin',
  'gawin',
  'dapat',
  'kapag',
  'mag',
  'nga',
  // Words for opening times that also describe bridges and centers, so they
  // don't name a topic on their own. The office fallback still sees them.
  'open',
  'bukas',
  'abli',
  'close',
  'closed',
  // Names every entry shares, so they say nothing about the topic.
  'migo',
  'mdrrmo',
  'miagao',
  'ang',
  'ng',
  'mga',
  'sa',
  'sang',
  'kag',
  'ka',
  'ko',
  'mo',
  'ninyo',
  'namin',
  'inyo',
  'kami',
  'tayo',
  'ako',
  'ikaw',
  'siya',
  'sila',
  'si',
  'ni',
  'kay',
  'para',
  'at',
  'o',
  'din',
  'rin',
  'ba',
  'man',
  'lang',
  'lamang',
  'naman',
  'yung',
  'iyan',
  'ito',
  'iyon',
  'may',
  'meron',
  'na',
  'pa',
  'gid',
  'muna',
  'talaga',
  's',
  't',
  're',
  've',
  'll',
  'm',
  'd',
]);

/** Matches a keyword as a whole word or its plural, so "where" isn't "somewhere". */
function mentions(text: string, words: string[]) {
  return words.some((word) => new RegExp(`\\b${word}(?:es|s)?\\b`).test(text));
}

/** A word and the singular forms it may stand for, so "hours" meets "hour". */
function variants(word: string) {
  if (word.length <= 3) return [word];
  const forms = [word];
  if (word.endsWith('ies')) forms.push(`${word.slice(0, -3)}y`);
  if (word.endsWith('es')) forms.push(word.slice(0, -2));
  if (word.endsWith('s') && !word.endsWith('ss')) forms.push(word.slice(0, -1));
  return forms;
}

/** A piece of text's words, without the stop words. */
function contentWords(text: string) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (word) => !STOP_WORDS.has(word),
  );
}

/** Every form of an entry's words, with no synonyms added. */
function entryTerms(text: string) {
  const terms = new Set<string>();
  for (const word of contentWords(text)) {
    for (const form of variants(word)) terms.add(form);
  }
  return terms;
}

/** The question's own words in every plural and singular form. */
function directTerms(words: string[]) {
  const terms = new Set<string>();
  for (const word of words) {
    for (const form of variants(word)) terms.add(form);
  }
  return terms;
}

/** The question's own terms plus every synonym each may stand for. */
function withSynonyms(terms: Set<string>) {
  const expanded = new Set(terms);
  for (const term of terms) {
    for (const group of SYNONYM_GROUPS) {
      if (!group.includes(term)) continue;
      for (const synonym of group) {
        for (const form of variants(synonym)) expanded.add(form);
      }
    }
  }
  return expanded;
}

/** How well an entry answers a question: a title term weighs more than a body term. */
function score(entry: FaqEntry, direct: Set<string>, asked: Set<string>) {
  const title = entryTerms(entry.title);
  const body = entryTerms(entry.body);
  let titleHits = 0;
  let bodyHits = 0;
  let directTitleHits = 0;
  for (const term of asked) {
    if (title.has(term)) {
      titleHits += 1;
      if (direct.has(term)) directTitleHits += 1;
    }
    if (body.has(term)) bodyHits += 1;
  }
  // A title word the question itself uses names the topic. Otherwise the entry
  // needs a second match, so one synonym or body word can't answer alone.
  if (!directTitleHits && titleHits + bodyHits < 2) return 0;
  return titleHits * 3 + bodyHits;
}

@Injectable()
export class InfoService {
  private readonly logger = new Logger(InfoService.name);

  constructor(private readonly repository: InfoRepository) {}

  /** Public, active agencies with a number, by name. */
  hotlines(): Promise<Hotline[]> {
    return this.repository.findHotlines();
  }

  /** Every active entry `/faq` lists, by title. */
  faq(): Promise<FaqEntry[]> {
    return this.repository.findActiveKnowledgeEntries();
  }

  /**
   * The office details `/info` shows, falling back to the seeded defaults when
   * the row can't be read so the page and chat still answer.
   */
  async office(): Promise<OfficeInfo> {
    try {
      return (await this.repository.findOfficeInfo()) ?? defaultOfficeInfo;
    } catch (error) {
      this.logger.warn(`Reading office info failed: ${String(error)}`);
      return defaultOfficeInfo;
    }
  }

  /** Every entry, retired ones included, by title. */
  knowledge(): Promise<KnowledgeEntry[]> {
    return this.repository.findKnowledgeEntries();
  }

  /** Adds an active entry and records the admin who wrote it. */
  createKnowledge(
    input: KnowledgeEntryCreate,
    editorId: string,
  ): Promise<KnowledgeEntry> {
    return this.repository.insertKnowledgeEntry({
      ...input,
      updatedBy: editorId,
    });
  }

  /** Edits, retires or restores one entry. */
  async updateKnowledge(
    id: string,
    changes: KnowledgeEntryUpdate,
    editorId: string,
  ): Promise<KnowledgeEntry> {
    const row = await this.repository.updateKnowledgeEntry(
      id,
      changes,
      editorId,
    );
    if (!row) throw new NotFoundException('Knowledge entry not found');
    return row;
  }

  /** The emergency line with the saved office name and phone. */
  async emergencyLine(): Promise<string> {
    return emergencyLine(await this.office());
  }

  /** Saves every office field and records the admin who made the change. */
  saveOffice(input: OfficeInfoUpdate, editorId: string): Promise<OfficeInfo> {
    return this.repository.saveOfficeInfo(input, editorId);
  }

  /**
   * Answers a resident's question about MDRRMO from what MDRRMO maintains:
   * its office details, the public hotlines and the knowledge base. When
   * nothing matches, or the entries can't be read, it points to the hotline
   * and `/faq` instead of guessing (FR17).
   */
  async answer(question: string): Promise<string> {
    const text = question.toLowerCase();
    const emergency = NATIONAL_HOTLINE.contactNumber;
    const officeAnswer = async () => {
      const office = await this.office();
      return `${office.name} is at ${office.address}. ${sentences(formatOfficeHours(office.hours))} For emergencies, call ${emergency}.`;
    };
    if (mentions(text, CONTACT_WORDS)) {
      const office = await this.office();
      return [
        `For emergencies, call ${emergency}.`,
        ...(await this.hotlineLines()),
        `For office matters, ${office.name} is at ${office.address}.`,
      ].join('\n');
    }
    // Office info outranks the knowledge base for the office and its staff,
    // so an older entry about either can't contradict the saved details.
    if (mentions(text, STAFF_WORDS)) {
      const office = await this.office();
      const staff = office.staff
        .map(({ role, name }) => (name ? `${role} (${name})` : role))
        .join(', ');
      return `${office.name}'s staff, by role: ${staff}. Office phone: ${office.phones.join(' / ')}.`;
    }
    if (mentions(text, OFFICE_WORDS)) return officeAnswer();
    const grounded = await this.answerFromKnowledge(text);
    if (grounded) return grounded;
    if (
      mentions(text, OFFICE_DETAIL_WORDS) ||
      (mentions(text, OPENING_WORDS) && mentions(text, SECOND_PERSON_WORDS))
    ) {
      return officeAnswer();
    }
    return `I don't have an answer for that yet. For emergencies, call ${emergency}, or check ${new URL('/faq', env.WEB_URL).toString()}.`;
  }

  /**
   * The best active entry's body, or null when none fits or the entries can't
   * be read. Ties go to the entry listed first (by title).
   */
  private async answerFromKnowledge(text: string): Promise<string | null> {
    let entries: FaqEntry[];
    try {
      entries = await this.repository.findActiveKnowledgeEntries();
    } catch (error) {
      this.logger.warn(`Reading the knowledge base failed: ${String(error)}`);
      return null;
    }
    const direct = directTerms(contentWords(text));
    const asked = withSynonyms(direct);
    let best: { entry: FaqEntry; score: number } | null = null;
    for (const entry of entries) {
      const entryScore = score(entry, direct, asked);
      if (entryScore > (best?.score ?? 0)) best = { entry, score: entryScore };
    }
    return best?.entry.body ?? null;
  }

  /** The public agencies' numbers, or none when the list can't be read. */
  private async hotlineLines(): Promise<string[]> {
    try {
      return (await this.hotlines()).map(
        (hotline) => `${hotline.name}: ${hotline.contactNumber}`,
      );
    } catch (error) {
      this.logger.warn(`Reading hotlines failed: ${String(error)}`);
      return [];
    }
  }
}
