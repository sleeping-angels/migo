/*
 * What route options (search parsers, loaders, guards) need. The route tree
 * ships in the entry chunk, so route files import these from here rather than
 * the barrel, which would pull every triage component onto every page.
 */
export { parseIncidentsSearch } from './lib/incidents-search';
