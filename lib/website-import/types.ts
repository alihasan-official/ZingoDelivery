export type ImportedImage = {
  url: string;
  alt: string | null;
};

export type ImportedAttribute = {
  name: string;
  values: string[];
};

export type ImportedVariation = {
  id: string | null;
  name: string;
  sku: string | null;
  price: number | null;
  compare_at_price: number | null;
  availability: string | null;
  attributes: Record<string, string>;
  image_url: string | null;
};

export type ExtractedProduct = {
  sourceUrl: string;
  externalId: string | null;
  primaryCategoryExternalId: string | null;
  name: string;
  description: string | null;
  brand: string | null;
  sku: string | null;
  price: number;
  compareAtPrice: number | null;
  currency: string;
  availability: string | null;
  tags: string[];
  collections: string[];
  categoryPath: string[];
  images: ImportedImage[];
  attributes: ImportedAttribute[];
  variations: ImportedVariation[];
  sourceHash: string;
};

export type CatalogueCategoryLink = {
  url: string;
  name: string;
  path: string[];
};

export type CatalogueProductLink = {
  url: string;
};

/**
 * A product card as seen on a listing/category page (name, image, price
 * next to the link). Stored immediately during a scan so JS-shell detail
 * pages still yield usable products; replaced by full extraction when the
 * detail page parses.
 */
export type CatalogueProductCard = {
  url: string;
  name: string;
  imageUrl: string | null;
  price: number | null;
  currency: string | null;
};

export type CatalogueLinks = {
  categoryLinks: CatalogueCategoryLink[];
  productLinks: CatalogueProductLink[];
  nextPageUrls: string[];
};

export type CataloguePageParse = CatalogueLinks & {
  title: string;
  description: string | null;
  imageUrl: string | null;
  breadcrumbNames: string[];
  hasProductStructuredData: boolean;
  productCards: CatalogueProductCard[];
};

export type SitemapContent = {
  sitemapUrls: string[];
  pageUrls: string[];
};

export type PlatformCategoryCandidate = {
  externalId: string;
  name: string;
  sourceUrl: string | null;
  imageUrl: string | null;
  description: string | null;
  parentExternalId: string | null;
  productCount: number;
};
