// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What kind of site an AI cited, and what to do about it. Off-site sources
 * (Reddit, YouTube, review sites, marketplaces) are often easier to get into
 * than ranking your own pages.
 */
export type SourceKind = "competitor" | "community" | "video" | "reviews" | "marketplace" | "social" | "wiki" | "platform" | "article";

const RULES: Array<[RegExp, SourceKind]> = [
  [/(^|\.)(reddit\.com|quora\.com|stackexchange\.com|stackoverflow\.com|news\.ycombinator\.com|indiehackers\.com|producthunt\.com|discord\.com|facebook\.com\/groups)$/, "community"],
  [/(^|\.)(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com)$/, "video"],
  [/(^|\.)(g2\.com|capterra\.com|trustpilot\.com|clutch\.co|yelp\.com|tripadvisor\.[a-z.]+|trustradius\.com|getapp\.com|softwareadvice\.com|goodfirms\.co|designrush\.com|sortlist\.com|bbb\.org|angi\.com|houzz\.com|thumbtack\.com|healthgrades\.com|zocdoc\.com|avvo\.com|justia\.com|glassdoor\.com)$/, "reviews"],
  [/(^|\.)(upwork\.com|fiverr\.com|contra\.com|freelancer\.com|toptal\.com|peopleperhour\.com|dribbble\.com|behance\.net|99designs\.com|malt\.[a-z]+|etsy\.com|amazon\.[a-z.]+|ebay\.[a-z.]+)$/, "marketplace"],
  [/(^|\.)(linkedin\.com|x\.com|twitter\.com|medium\.com|substack\.com|instagram\.com|facebook\.com|threads\.net|dev\.to|hashnode\.dev)$/, "social"],
  [/(^|\.)wikipedia\.org$/, "wiki"],
  [/^(www\.)?(framer\.com|webflow\.com|wordpress\.org|shopify\.com|wix\.com|squarespace\.com|hubspot\.com|github\.com|apps\.apple\.com|play\.google\.com)$/, "platform"],
];

export function sourceKind(domain: string, isCompetitor = false): SourceKind {
  if (isCompetitor) return "competitor";
  const d = domain.toLowerCase();
  for (const [re, k] of RULES) if (re.test(d)) return k;
  return "article";
}

export const KIND_LABEL: Record<SourceKind, string> = {
  competitor: "Competitor", community: "Community", video: "Video", reviews: "Reviews & directories",
  marketplace: "Marketplace", social: "Social & blogs", wiki: "Wikipedia", platform: "Platform directory", article: "Articles & lists",
};

export const KIND_ACTION: Record<SourceKind, string> = {
  competitor: "Study what this page says that yours doesn't (prices, proof, specifics) and publish a better answer on your own site.",
  community: "Answer the cited thread (or start one) helpfully and honestly as yourself; AI quotes real discussions.",
  video: "Publish a short video answering this question, or ask the creator to feature you.",
  reviews: "Claim or complete your profile here and ask happy clients for reviews.",
  marketplace: "Create or polish your profile on this marketplace with the exact services and prices.",
  social: "Post a clear write-up of your answer here (case study, pricing, how-to).",
  wiki: "Wikipedia needs independent coverage; earn press first, don't edit your own page.",
  platform: "Get listed in this platform's directory/partner program (e.g. Framer Experts).",
  article: "Ask the author to include you (email them with something new: data, a case study, a better offer) or get into similar roundups.",
};
