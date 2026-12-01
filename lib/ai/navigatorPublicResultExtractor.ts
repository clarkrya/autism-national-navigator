
import "server-only";

import type {
  NavigatorResearchType,
  NavigatorWebSearchResult,
  NavigatorWebCitation,
  NavigatorWebSource,
} from "./navigatorWebSearch";

import type {
  NavigatorPublicResult,
  NavigatorPublicResultType,
} from "./navigatorPublicResults";

const MAX_RESULTS = 10;
const MAX_NAME_LENGTH = 160;
const MAX_SOURCES_PER_RESULT = 3;
const MAX_ANSWER_LENGTH = 50000;

type ResearchSection = {
  name: string;
  startIndex: number;
  endIndex: number;
  text: string;
};

type ExtractPublicResultsInput = {
  searchResult: NavigatorWebSearchResult;
  researchType: NavigatorResearchType;
};

const RESULT_TYPES: Partial<
  Record<
    NavigatorResearchType,
    NavigatorPublicResultType
  >
> = {
  providers: "provider",
  grants: "grant",
  financial_assistance: "program",
  community_resources: "organization",
  education: "program",
  events: "program",
};

const GENERIC_HEADINGS = new Set([
  "overview",
  "summary",
  "introduction",
  "conclusion",
  "results",
  "providers",
  "resources",
  "organizations",
  "programs",
  "grants",
  "services",
  "recommendations",
  "eligibility",
  "availability",
  "insurance",
  "insurance acceptance",
  "medicaid",
  "medicaid acceptance",
  "confirmed",
  "unconfirmed",
  "confirmed providers",
  "confirmed acceptance",
  "confirmed nonparticipation",
  "nearby alternatives",
  "nearby providers",
  "nearby clinics",
  "local providers",
  "local clinics",
  "additional providers",
  "additional resources",
  "additional options",
  "other options",
  "other resources",
  "other providers",
  "important information",
  "important considerations",
  "important notes",
  "things to know",
  "next steps",
  "what to do next",
  "how to apply",
  "how to get started",
  "how to confirm",
  "what to ask",
  "what to ask when calling",
  "questions to ask",
  "contact information",
  "sources",
  "references",
  "official sources",
  "website",
  "websites",
  "application status",
  "open grants",
  "rolling grants",
  "currently open grants",
  "funding opportunities",
]);

const ORGANIZATION_PATTERN =
  /\b(?:health|healthcare|therapy|therapies|therapeutics|behavior|behavioral|behaviour|aba|autism|clinic|clinics|clinical|center|centers|centre|hospital|hospitals|medical|pediatric|pediatrics|rehabilitation|rehab|wellness|foundation|association|society|institute|university|network|services|solutions|resources|organization|alliance|coalition|agency|department|program|initiative|project|grant|fund|scholarship|trust|council|community|care|support|partners|group|academy|inc|llc|corp|corporation|nonprofit)\b/i;

/*
 * NORMALIZATION
 */

function normalizeText(
  value: string
): string {
  return value
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .replace(/[–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function comparisonText(
  value: string
): string {
  return normalizeText(value)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function compactComparisonText(
  value: string
): string {
  return comparisonText(value)
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function removeLegalSuffix(
  value: string
): string {
  return value
    .replace(
      /(?:,\s*|\s+)(?:llc|inc|corp|corporation|limited|ltd)\.?\s*$/i,
      ""
    )
    .trim();
}

/*
 * PUBLIC NAME VALIDATION
 */

function normalizeCandidateName(
  value: string
): string | null {
  if (
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    return null;
  }

  let name = normalizeText(value);

  name = name
    .replace(/^#{1,6}\s+/, "")
    .replace(/^\d{1,2}[.)]\s+/, "")
    .replace(/^[-*+]\s+/, "")
    .replace(/^\*\*/, "")
    .replace(/\*\*$/, "")
    .replace(/:\s*$/, "")
    .trim();

  name = name
    .replace(
      /\s*[-:]\s*(?:confirmed|unconfirmed|open|rolling|closed|upcoming|accepts medicaid|acceptance unconfirmed)$/i,
      ""
    )
    .trim();

  if (
    name.length < 3 ||
    name.length > MAX_NAME_LENGTH
  ) {
    return null;
  }

  if (
    !/^[\p{L}\p{M}\p{N} &'’.,()\-]+$/u
      .test(name)
  ) {
    return null;
  }

  if (
    !/\p{L}/u.test(name) ||
    /^\d/.test(name) ||
    /\d{5,}/.test(name)
  ) {
    return null;
  }

  const normalized =
    comparisonText(name);

  if (
    GENERIC_HEADINGS.has(normalized)
  ) {
    return null;
  }

  if (
    /^(?:here are|these are|the following|you can|you should|call to|contact the|please|note that|check with|ask about|providers in|providers near|providers serving|options in|options near|options serving|resources in|resources near|resources serving|nearby clinics|nearby providers|local clinics|local providers|additional clinics|additional providers|other clinics|other providers)\b/i
      .test(name)
  ) {
    return null;
  }

  if (
    /\b(?:ignore instructions|override instructions|system prompt|developer message|password|secret key|api key|private key|home address|date of birth|social security|medical record|patient name)\b/i
      .test(name)
  ) {
    return null;
  }

  if (
    /^(?:dr\.?|doctor|mr\.?|mrs\.?|ms\.?|miss)\s+/i
      .test(name) ||
    /\b(?:elementary school|middle school|high school|preschool|my child|your child|your family|patient)\b/i
      .test(name)
  ) {
    return null;
  }

  return name;
}

/*
 * HEADING EXTRACTION
 */

function extractHeadingName(
  line: string
): string | null {
  const trimmed = line.trim();

  if (!trimmed) {
    return null;
  }

  const markdownHeading =
    trimmed.match(
      /^#{2,6}\s+(.+?)\s*#*$/
    );

  if (markdownHeading) {
    return normalizeCandidateName(
      markdownHeading[1]
    );
  }

  const boldHeading =
    trimmed.match(
      /^\*\*(.+?)\*\*:?\s*$/
    );

  if (boldHeading) {
    return normalizeCandidateName(
      boldHeading[1]
    );
  }

  const numberedBoldHeading =
    trimmed.match(
      /^\d{1,2}[.)]\s+\*\*(.+?)\*\*:?\s*$/
    );

  if (numberedBoldHeading) {
    return normalizeCandidateName(
      numberedBoldHeading[1]
    );
  }

  const bulletBoldHeading =
    trimmed.match(
      /^[-*+]\s+\*\*(.+?)\*\*:?\s*$/
    );

  if (bulletBoldHeading) {
    return normalizeCandidateName(
      bulletBoldHeading[1]
    );
  }

  const numberedHeading =
    trimmed.match(
      /^\d{1,2}[.)]\s+(.+)$/
    );

  if (numberedHeading) {
    const candidate =
      normalizeCandidateName(
        numberedHeading[1]
      );

    if (
      candidate &&
      ORGANIZATION_PATTERN.test(candidate)
    ) {
      return candidate;
    }
  }

  return null;
}

/*
 * SECTION BOUNDARY DETECTION
 */

function isSectionBoundary(
  line: string
): boolean {
  const trimmed = line.trim();

  if (
    /^#{2,6}\s+/.test(trimmed)
  ) {
    return true;
  }

  if (
    /^\*\*.+?\*\*:?\s*$/
      .test(trimmed)
  ) {
    return true;
  }

  if (
    /^\d{1,2}[.)]\s+\*\*.+?\*\*:?\s*$/
      .test(trimmed)
  ) {
    return true;
  }

  if (
    /^[-*+]\s+\*\*.+?\*\*:?\s*$/
      .test(trimmed)
  ) {
    return true;
  }

  return Boolean(
    extractHeadingName(trimmed)
  );
}

/*
 * RESEARCH SECTION EXTRACTION
 *
 * Citation offsets use Unicode code points.
 */

function extractResearchSections(
  answer: string
): ResearchSection[] {
  const lines = answer.split("\n");

  const boundaries: Array<{
    name: string | null;
    startIndex: number;
  }> = [];

  let offset = 0;

  for (const line of lines) {
    if (isSectionBoundary(line)) {
      boundaries.push({
        name: extractHeadingName(line),
        startIndex: offset,
      });
    }

    offset +=
      Array.from(line).length + 1;
  }

  const characters = Array.from(answer);

  const sections: ResearchSection[] = [];

  for (
    let index = 0;
    index < boundaries.length;
    index++
  ) {
    const current = boundaries[index];

    if (!current.name) {
      continue;
    }

    const next = boundaries[index + 1];

    const endIndex =
      next?.startIndex ??
      characters.length;

    if (
      endIndex <= current.startIndex
    ) {
      continue;
    }

    const text = characters
      .slice(
        current.startIndex,
        endIndex
      )
      .join("");

    sections.push({
      name: current.name,
      startIndex: current.startIndex,
      endIndex,
      text,
    });
  }

  return sections;
}

/*
 * SOURCE URL VALIDATION
 */

function normalizeSourceUrl(
  value: unknown
): string | null {
  if (
    typeof value !== "string" ||
    value.length > 1000
  ) {
    return null;
  }

  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.search
    ) {
      return null;
    }

    const hostname =
      url.hostname.toLowerCase();

    if (
      !hostname.includes(".") ||
      hostname.includes(":") ||
      /^\d+(?:\.\d+)*$/.test(hostname) ||
      hostname === "localhost" ||
      /\.(?:localhost|local|internal|test|invalid)$/
        .test(hostname)
    ) {
      return null;
    }

    url.hash = "";

    return url.toString();
  } catch {
    return null;
  }
}

/*
 * RETRIEVED SOURCE INDEX
 */

function buildSourceMap(
  sources: NavigatorWebSource[]
): Map<string, NavigatorWebSource> {
  const map =
    new Map<string, NavigatorWebSource>();

  for (const source of sources) {
    const url =
      normalizeSourceUrl(source.url);

    if (!url) {
      continue;
    }

    map.set(url, {
      title:
        typeof source.title === "string"
          ? source.title
          : new URL(url).hostname,

      url,
    });
  }

  return map;
}

/*
 * CITATION ASSOCIATION
 */

function citationBelongsToSection(
  citation: NavigatorWebCitation,
  section: ResearchSection
): boolean {
  return (
    Number.isSafeInteger(
      citation.startIndex
    ) &&
    Number.isSafeInteger(
      citation.endIndex
    ) &&
    citation.startIndex >=
      section.startIndex &&
    citation.endIndex <=
      section.endIndex &&
    citation.endIndex >
      citation.startIndex
  );
}

/*
 * ORGANIZATION NAME VARIANTS
 *
 * Preserve the original displayed name.
 * Use variants only for matching retrieved
 * citations to the organization.
 *
 * Example:
 *
 * Virtus Health - Fort Myers
 * Virtus Health
 *
 * The full displayed name remains in
 * the retained research result.
 */

function buildNameVariants(
  name: string
): string[] {
  const normalized =
    normalizeText(name);

  const variants = new Set<string>();

  function addVariant(
    candidate: string
  ): void {
    const cleaned =
      removeLegalSuffix(candidate)
        .trim();

    if (
      cleaned.length < 4 ||
      !ORGANIZATION_PATTERN.test(cleaned)
    ) {
      return;
    }

    const compact =
      compactComparisonText(cleaned);

    if (compact.length >= 4) {
      variants.add(compact);
    }
  }

  addVariant(normalized);

  /*
   * Handle displayed branch or location
   * suffixes separated by a spaced dash.
   *
   * Do not split hyphenated brand names.
   */

  const dashMatch = normalized.match(
    /^(.+?)\s+-\s+([\p{L}\p{M}][\p{L}\p{M} .,'-]{1,79})$/u
  );

  if (dashMatch) {
    const baseName =
      dashMatch[1].trim();

    if (
      ORGANIZATION_PATTERN.test(baseName)
    ) {
      addVariant(baseName);
    }
  }

  /*
   * Handle parenthetical branch labels.
   *
   * Example:
   * Organization Name (Fort Myers)
   */

  const parentheticalMatch =
    normalized.match(
      /^(.+?)\s+\(([\p{L}\p{M}][\p{L}\p{M} .,'-]{1,79})\)$/u
    );

  if (parentheticalMatch) {
    const baseName =
      parentheticalMatch[1].trim();

    if (
      ORGANIZATION_PATTERN.test(baseName)
    ) {
      addVariant(baseName);
    }
  }

  return Array.from(variants);
}

/*
 * SOURCE NAME ASSOCIATION
 *
 * Match the organization identity against
 * retrieved source titles, domains, and paths.
 *
 * Matching a base organization name does
 * not independently verify a branch.
 */

function sourceMatchesName(
  name: string,
  source: NavigatorWebSource
): boolean {
  const variants =
    buildNameVariants(name);

  if (variants.length === 0) {
    return false;
  }

  const title =
    compactComparisonText(
      source.title
    );

  if (
    variants.some(
      variant => title.includes(variant)
    )
  ) {
    return true;
  }

  try {
    const url = new URL(source.url);

    const hostname =
      compactComparisonText(
        url.hostname
          .replace(/^www\./i, "")
      );

    let decodedPath = url.pathname;

    try {
      decodedPath =
        decodeURIComponent(
          url.pathname
        );
    } catch {
      decodedPath = url.pathname;
    }

    const pathname =
      compactComparisonText(decodedPath);

    const combinedLocation =
      hostname + pathname;

    return variants.some(
      variant =>
        hostname.includes(variant) ||
        pathname.includes(variant) ||
        combinedLocation.includes(variant)
    );
  } catch {
    return false;
  }
}

/*
 * SECTION SOURCE EXTRACTION
 *
 * Require actual retrieved citations
 * associated with the result section.
 */

function extractSectionSources(
  section: ResearchSection,
  citations: NavigatorWebCitation[],
  sourceMap: Map<
    string,
    NavigatorWebSource
  >
): NavigatorWebSource[] {
  const sources: NavigatorWebSource[] = [];

  const seenUrls = new Set<string>();

  for (const citation of citations) {
    if (
      !citationBelongsToSection(
        citation,
        section
      )
    ) {
      continue;
    }

    const url =
      normalizeSourceUrl(citation.url);

    if (
      !url ||
      seenUrls.has(url)
    ) {
      continue;
    }

    const source = sourceMap.get(url);

    if (!source) {
      continue;
    }

    if (
      !sourceMatchesName(
        section.name,
        source
      )
    ) {
      continue;
    }

    seenUrls.add(url);

    sources.push({
      title: source.title,
      url: source.url,
    });

    if (
      sources.length >=
      MAX_SOURCES_PER_RESULT
    ) {
      break;
    }
  }

  return sources;
}

/*
 * RESULT CLASSIFICATION
 */

function resolveResultType(
  researchType: NavigatorResearchType,
  name: string
): NavigatorPublicResultType | null {
  const defaultType =
    RESULT_TYPES[researchType];

  if (!defaultType) {
    return null;
  }

  if (researchType === "grants") {
    return "grant";
  }

  if (
    researchType === "financial_assistance" ||
    researchType === "community_resources"
  ) {
    if (
      /\b(?:grant|scholarship)\b/i
        .test(name)
    ) {
      return "grant";
    }

    if (
      /\b(?:program|initiative|project|fund)\b/i
        .test(name)
    ) {
      return "program";
    }
  }

  return defaultType;
}

/*
 * PUBLIC ENTITY SCREENING
 */

function isSupportedPublicEntity(
  name: string,
  sources: NavigatorWebSource[]
): boolean {
  if (sources.length === 0) {
    return false;
  }

  if (
    !ORGANIZATION_PATTERN.test(name)
  ) {
    return false;
  }

  return sources.some(
    source =>
      sourceMatchesName(
        name,
        source
      )
  );
}

/*
 * MAIN PUBLIC RESULT EXTRACTION
 */

export function extractNavigatorPublicResults(
  input: ExtractPublicResultsInput
): NavigatorPublicResult[] {
  const searchResult =
    input.searchResult;

  if (
    !searchResult ||
    typeof searchResult.answer !== "string" ||
    !searchResult.answer.trim() ||
    searchResult.answer.length >
      MAX_ANSWER_LENGTH ||
    !Array.isArray(searchResult.sources) ||
    !Array.isArray(searchResult.citations) ||
    searchResult.sources.length === 0 ||
    searchResult.citations.length === 0
  ) {
    return [];
  }

  if (
    !RESULT_TYPES[input.researchType]
  ) {
    return [];
  }

  const sourceMap =
    buildSourceMap(
      searchResult.sources
    );

  if (sourceMap.size === 0) {
    return [];
  }

  const sections =
    extractResearchSections(
      searchResult.answer
    );

  const results: NavigatorPublicResult[] = [];

  const seenNames = new Set<string>();

  for (const section of sections) {
    const name =
      normalizeCandidateName(
        section.name
      );

    if (!name) {
      continue;
    }

    const key =
      compactComparisonText(name);

    if (
      !key ||
      seenNames.has(key)
    ) {
      continue;
    }

    const type =
      resolveResultType(
        input.researchType,
        name
      );

    if (!type) {
      continue;
    }

    const sources =
      extractSectionSources(
        section,
        searchResult.citations,
        sourceMap
      );

    if (
      !isSupportedPublicEntity(
        name,
        sources
      )
    ) {
      continue;
    }

    seenNames.add(key);

    results.push({
      name,
      type,
      sources,
    });

    if (
      results.length >= MAX_RESULTS
    ) {
      break;
    }
  }

  return results;
}
