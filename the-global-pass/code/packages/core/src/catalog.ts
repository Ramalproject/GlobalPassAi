import raw from './data/catalog.json';
import type { AgentRules, Country, CountryId, DocumentType, FormMeta, PracticeArea, Section, Service } from './types';

interface Catalog {
  countries: Country[];
  services: Service[];
  documents: Record<string, DocumentType>;
  forms: Record<string, FormMeta>;
  sections: Record<string, Section>;
  purpose: Record<string, string>;
  titles: Record<string, Record<string, string>>;
  declarationTitle: Record<string, string>;
  compliance: Record<string, Record<string, [string, string, string][]>>;
  complianceGroups: { id: string; name: string }[];
  groupOf: Record<string, string>;
  agents: Record<string, AgentRules>;
  practice: PracticeArea[];
  after: Record<string, string>;
  extract: Record<string, string[]>;
}

/**
 * The catalogue is baseline content exported from the product prototype.
 * It must be reviewed by a licensed professional per country before clients rely on it.
 */
export const catalog = raw as unknown as Catalog;

const serviceIndex = new Map(catalog.services.map((s) => [s.id, s]));
const countryIndex = new Map(catalog.countries.map((c) => [c.id, c]));

export const listCountries = (): Country[] => catalog.countries;
export const getCountry = (id: string): Country | undefined => countryIndex.get(id as CountryId);
export const getService = (id: string): Service | undefined => serviceIndex.get(id);
export const getForm = (code: string): FormMeta | undefined => catalog.forms[code];
export const getDocumentType = (key: string): DocumentType | undefined => catalog.documents[key];

export function listServices(filter: { countryId?: string; category?: string; q?: string } = {}): Service[] {
  const q = filter.q?.trim().toLowerCase();
  return catalog.services.filter(
    (s) =>
      (!filter.countryId || s.countryId === filter.countryId) &&
      (!filter.category || s.categories.includes(filter.category) || s.base === filter.category) &&
      (!q || s.name.toLowerCase().includes(q) || s.who.toLowerCase().includes(q)),
  );
}

/** Compliance rules that apply after approval, for the group a service belongs to. */
export function complianceFor(service: Service): { group: string; rules: { title: string; detail: string; figure: string }[] } | null {
  const group = catalog.groupOf[service.base];
  const rules = group ? catalog.compliance[service.countryId]?.[group] : undefined;
  if (!group || !rules) return null;
  return { group, rules: rules.map(([title, detail, figure]) => ({ title, detail, figure })) };
}
