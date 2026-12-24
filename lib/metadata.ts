import type { Metadata } from "next";

export const SITE_NAME = "AIRA by Ranav";
export const DEFAULT_DESCRIPTION =
  "Explore AIRA by Ranav in Whitefield, Bengaluru. Discover residences, amenities, the interactive master plan, and exterior and clubhouse walkthroughs.";
export const SITE_ICON_URL = "/Ranav%20Group%20Logo%20Fev%20Icon.png";

type BuildPageMetadataOptions = {
  title: string;
  description: string;
  keywords?: string[];
  robots?: Metadata["robots"];
};

export function buildPageMetadata({
  title,
  description,
  keywords = [],
  robots,
}: BuildPageMetadataOptions): Metadata {
  const pageTitle = title === SITE_NAME ? SITE_NAME : `${title} | ${SITE_NAME}`;
  return {
    title: { absolute: pageTitle },
    description,
    keywords,
    ...(robots ? { robots } : {}),
    openGraph: {
      title: pageTitle,
      description,
      siteName: SITE_NAME,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: pageTitle,
      description,
    },
  };
}
