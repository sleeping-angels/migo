import { Injectable, NotFoundException } from '@nestjs/common';
import type { Barangay, BarangayUpdate, GeoPoint } from '@repo/shared';
import distance from 'damerau-levenshtein';
import { GeoRepository } from './geo.repository.js';

/**
 * Reduces a barangay name to a comparable key, ignoring case, accents,
 * punctuation, a "Brgy." prefix and a "(Pob.)" suffix.
 */
export function barangayKey(name: string) {
  return name
    .normalize('NFD')
    .toLowerCase()
    .replace(/^\s*(barangay|brgy|bgy)\b\.?/, '')
    .replace(/\(pob\.?\)|\bpoblacion\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Names and words shorter than this only match exactly: one edit turns "Taal"
 * or "Mat-y" into other words, and "taas" (high) into "Tacas".
 */
const MIN_FUZZY_LENGTH = 5;

/** No two barangay keys are within two edits, so one typo can't pick the wrong one. */
const MAX_TYPOS = 1;

/**
 * Everyday words that are, or are one typo from, a barangay name: "sapa"
 * (creek) is Sapa, and "banwa" (town) and "bangga" (crash) are near Banga. In
 * free text they never count as a barangay; an answer of just the name still
 * matches through `findByName`.
 */
const COMMON_WORDS = new Set(['sapa', 'banwa', 'bangga']);

interface Mention {
  barangay: Barangay;
  /** The words of the text it spans, `[start, end)`. */
  start: number;
  end: number;
}

/**
 * The one barangay a text mentions, or null for none or more than one. A
 * mention inside a longer one ("Tacas" in "Tacas Norte") doesn't count.
 */
function single(mentions: Mention[]) {
  const outer = mentions.filter(
    (m) =>
      !mentions.some(
        (other) =>
          other !== m &&
          other.start <= m.start &&
          other.end >= m.end &&
          other.end - other.start > m.end - m.start,
      ),
  );
  const ids = new Set(outer.map((m) => m.barangay.id));
  return ids.size === 1 ? outer[0]!.barangay : null;
}

@Injectable()
export class BarangayService {
  // Names change only through migrations, but the index also carries flags
  // and hazards, so `update` drops it.
  private byKey?: Promise<Map<string, Barangay>>;

  constructor(private readonly repository: GeoRepository) {}

  list(): Promise<Barangay[]> {
    return this.repository.findBarangays();
  }

  /** Changes a barangay's flags or hazards. */
  async update(id: string, changes: BarangayUpdate): Promise<Barangay> {
    const row = await this.repository.updateBarangay(id, changes);
    if (!row) throw new NotFoundException('Barangay not found');
    this.byKey = undefined;
    return row;
  }

  /** Matches a name as residents or the classifier write it. */
  async findByName(name: string) {
    return (await this.index()).get(barangayKey(name)) ?? null;
  }

  /**
   * Finds the barangay a free-text place names, such as "sa may chapel sa
   * Tacass": an exact name, else one with a single typo. Null when it names
   * none, or more than one.
   */
  async findIn(text: string): Promise<Barangay | null> {
    const index = [...(await this.index()).entries()];
    const words = text.split(/\s+/).map(barangayKey);
    // "Oya oy" is two words but one name, so spans join words, up to the
    // longest key plus a typo.
    const maxLength = Math.max(...index.map(([key]) => key.length)) + MAX_TYPOS;
    const exact: Mention[] = [];
    const typo: Mention[] = [];
    for (let start = 0; start < words.length; start++) {
      let span = '';
      for (let end = start + 1; end <= words.length; end++) {
        span += words[end - 1];
        if (span.length > maxLength) break;
        if (!words[end - 1] || COMMON_WORDS.has(span)) continue;
        for (const [key, barangay] of index) {
          if (span === key) exact.push({ barangay, start, end });
          else if (
            key.length >= MIN_FUZZY_LENGTH &&
            span.length >= MIN_FUZZY_LENGTH &&
            distance(span, key).steps <= MAX_TYPOS
          ) {
            typo.push({ barangay, start, end });
          }
        }
      }
    }
    return exact.length ? single(exact) : single(typo);
  }

  /** The barangay whose boundary covers `point`, or null outside Miagao. */
  findContaining(point: GeoPoint): Promise<Barangay | null> {
    return this.repository.findBarangayContaining(point);
  }

  /** Barangays by {@link barangayKey}. */
  private index() {
    this.byKey ??= this.list()
      .then((rows) => new Map(rows.map((row) => [barangayKey(row.name), row])))
      .catch((error: unknown) => {
        this.byKey = undefined;
        throw error;
      });
    return this.byKey;
  }
}
