export {
  DEFAULT_PORTS,
  UrlError,
  isAbsoluteUrl,
  normalizePercentEncoding,
  normalizeUrl,
  parseUrl,
  removeDotSegments,
  resolveUrl,
  serializeUrl,
  urlsEquivalent,
} from "./url.js";
export type { NormalizeOptions, UrlParts } from "./url.js";
export {
  decodeQueryComponent,
  deleteQueryKey,
  encodeQueryComponent,
  getAllQueryValues,
  getQueryValue,
  parseQueryString,
  setQueryValue,
  sortQueryPairs,
  stringifyQuery,
} from "./query.js";
export type { QueryPair } from "./query.js";
