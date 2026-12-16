/**
 * The curated Zingo main-category taxonomy.
 *
 * Supplier websites and ZIP folders invent their own category trees, which is
 * how one catalogue ends up with "Drinks", "Beverages", "Cold Drinks" and a
 * supplier's shop name as four separate roots. This module is the single
 * source of truth for the main aisles customers should see, and for matching
 * messy category / product text onto them.
 *
 * Matching is deterministic and offline: no AI key, no network call, and the
 * same text always produces the same aisle. Anything that cannot be matched
 * confidently is left alone (or sent to "Other" only when a cleanup run
 * explicitly asks for a fallback).
 */

export type MainCategoryKey =
  | "fruits-vegetables"
  | "meat-fish-eggs"
  | "dairy-eggs"
  | "bakery-sweets"
  | "groceries-staples"
  | "snacks-munchies"
  | "beverages"
  | "ice-cream-frozen"
  | "baby-care"
  | "personal-care"
  | "health-pharmacy"
  | "intimate-wellness"
  | "household-cleaning"
  | "electronics-accessories"
  | "stationery-books"
  | "islamic-essentials"
  | "tobacco-vape"
  | "restaurants-ready-food"
  | "other";

export type MainCategoryDefinition = {
  key: MainCategoryKey;
  name: string;
  description: string;
  sortOrder: number;
  aliases: string[];
  keywords: string[];
};

export const MAIN_CATEGORIES: readonly MainCategoryDefinition[] = [
  {
    key: "fruits-vegetables",
    name: "Fruits & Vegetables",
    description: "Fresh fruit, vegetables and herbs.",
    sortOrder: 10,
    aliases: [
      "fruits and vegetables",
      "fruits & vegetables",
      "fresh vegetables and fruits",
      "fresh vegetables & fruits",
      "vegetables",
      "fruits",
      "produce",
      "fresh fruits",
    ],
    keywords: [
      "vegetable",
      "vegetables",
      "fruit",
      "fruits",
      "herbs",
      "shobji",
      "sobji",
      "torkari",
      "phal",
      "fol",
      "potato",
      "onion",
      "tomato",
      "banana",
      "mango",
      "apple",
      "lemon",
      "lime",
      "cucumber",
      "carrot",
      "spinach",
    ],
  },
  {
    key: "meat-fish-eggs",
    name: "Meat, Fish & Eggs",
    description: "Fresh meat, poultry, fish, prawns and eggs.",
    sortOrder: 20,
    aliases: [
      "meat fish and eggs",
      "meat fish & eggs",
      "meat and fish",
      "meat & fish",
      "meat",
      "fish",
      "seafood",
      "poultry",
      "fresh water fish",
      "freshwater fish",
      "carton fish",
    ],
    keywords: [
      "chicken",
      "beef",
      "mutton",
      "goat",
      "lamb",
      "fish",
      "prawn",
      "shrimp",
      "hilsa",
      "ilish",
      "rui",
      "katla",
      "tilapia",
      "pangash",
      "crab",
      "squid",
      "egg",
      "eggs",
      "mach",
      "mangsho",
      "murgi",
      "dim",
      "gosht",
    ],
  },
  {
    key: "dairy-eggs",
    name: "Dairy & Eggs",
    description: "Milk, yogurt, cheese, butter and everyday dairy.",
    sortOrder: 30,
    aliases: [
      "dairy and eggs",
      "dairy & eggs",
      "dairy",
      "dairy and bakery",
      "dairy & bakery",
      "milk and dairy",
      "milk & dairy",
    ],
    keywords: [
      "milk",
      "dudh",
      "yogurt",
      "yoghurt",
      "doi",
      "curd",
      "cheese",
      "butter",
      "cream",
      "paneer",
      "ponir",
      "ghee",
      "egg",
      "eggs",
      "dim",
    ],
  },
  {
    key: "bakery-sweets",
    name: "Bakery & Sweets",
    description: "Bread, buns, cakes, pastries and sweets.",
    sortOrder: 40,
    aliases: [
      "bakery and sweets",
      "bakery & sweets",
      "sweets and bakery",
      "sweets & bakery",
      "bakery",
      "bread and bakery",
      "bread & bakery",
      "live breads and buns",
      "live breads & buns",
      "breads and buns",
      "breads & buns",
    ],
    keywords: [
      "bread",
      "bun",
      "buns",
      "bakery",
      "cake",
      "cakes",
      "pastry",
      "pastries",
      "sweet",
      "sweets",
      "mishti",
      "pitha",
      "rusk",
      "croissant",
    ],
  },
  {
    key: "groceries-staples",
    name: "Groceries & Staples",
    description: "Rice, flour, lentils, oil, spices and cooking staples.",
    sortOrder: 50,
    aliases: [
      "groceries and staples",
      "groceries & staples",
      "groceries",
      "grocery",
      "grocesseries",
      "staples",
      "cooking essentials",
      "rice and grains",
      "rice & grains",
      "noodles and pasta",
      "noodles & pasta",
      "spices and mixes",
      "spices & mixes",
      "spice mixes",
    ],
    keywords: [
      "rice",
      "chal",
      "flour",
      "atta",
      "maida",
      "suji",
      "semolina",
      "lentil",
      "lentils",
      "dal",
      "daal",
      "oil",
      "soybean oil",
      "mustard oil",
      "spice",
      "spices",
      "masala",
      "sugar",
      "salt",
      "honey",
      "sauce",
      "ketchup",
      "mayonnaise",
      "vinegar",
      "noodle",
      "noodles",
      "pasta",
      "vermicelli",
      "semai",
      "baking",
      "yeast",
      "condiment",
      "condiments",
    ],
  },
  {
    key: "snacks-munchies",
    name: "Snacks & Munchies",
    description: "Chips, biscuits, chocolate, chanachur and quick treats.",
    sortOrder: 60,
    aliases: [
      "snacks and munchies",
      "snacks & munchies",
      "munchies",
      "snacks",
      "snack",
      "biscuits and bakery",
      "biscuits & bakery",
      "biscuits",
      "cookies",
      "chocolate and candy",
      "chocolate & candy",
      "treats and munchies",
      "treats & munchies",
      "treats",
    ],
    keywords: [
      "chip",
      "chips",
      "crisps",
      "biscuit",
      "biscuits",
      "cookie",
      "cookies",
      "chocolate",
      "candy",
      "chanachur",
      "nimki",
      "peanut",
      "peanuts",
      "popcorn",
      "wafer",
      "wafers",
      "snack",
      "snacks",
      "munchies",
    ],
  },
  {
    key: "beverages",
    name: "Beverages",
    description: "Water, juice, soft drinks, tea and coffee.",
    sortOrder: 70,
    aliases: [
      "drinks and beverages",
      "drinks & beverages",
      "food and beverages",
      "beverages",
      "drinks",
      "drink",
      "cold drinks",
      "soft drinks",
      "tea and coffee",
      "tea & coffee",
      "juices",
      "juice",
      "energy booster",
      "energy boosters",
      "latte",
    ],
    keywords: [
      "water",
      "juice",
      "juices",
      "drink",
      "drinks",
      "beverage",
      "beverages",
      "soda",
      "coke",
      "coca cola",
      "pepsi",
      "sprite",
      "fanta",
      "tea",
      "coffee",
      "electrolyte",
      "electrolytes",
      "energy drink",
      "sharbat",
      "syrup",
      "lassi",
      "smoothie",
    ],
  },
  {
    key: "ice-cream-frozen",
    name: "Ice Cream & Frozen",
    description: "Ice cream, frozen desserts and frozen ready food.",
    sortOrder: 80,
    aliases: [
      "ice cream and frozen",
      "ice cream & frozen",
      "ice cream",
      "ice-cream",
      "frozen food",
      "frozen foods",
      "frozen",
    ],
    keywords: [
      "ice cream",
      "ice-cream",
      "frozen",
      "sundae",
      "gelato",
      "kulfi",
      "sorbet",
      "frozen dessert",
    ],
  },
  {
    key: "baby-care",
    name: "Baby Care",
    description: "Diapers, baby food, wipes and baby essentials.",
    sortOrder: 90,
    aliases: [
      "baby and kids",
      "baby & kids",
      "baby corner",
      "baby care",
      "baby",
      "infant care",
    ],
    keywords: [
      "baby",
      "infant",
      "diaper",
      "diapers",
      "nappy",
      "wipes",
      "baby food",
      "baby cereal",
      "feeding bottle",
      "pacifier",
      "baby lotion",
      "baby shampoo",
    ],
  },
  {
    key: "personal-care",
    name: "Personal Care",
    description: "Bathroom, skin, hair, oral and feminine hygiene.",
    sortOrder: 100,
    aliases: [
      "personal care",
      "personal care and hygiene",
      "personal care & hygiene",
      "bathroom essentials",
      "health and beauty",
      "health & beauty",
      "skin care",
      "feminine care",
      "hygiene",
      "beauty",
    ],
    keywords: [
      "soap",
      "shampoo",
      "conditioner",
      "toothpaste",
      "toothbrush",
      "mouthwash",
      "deodorant",
      "body wash",
      "face wash",
      "lotion",
      "skin care",
      "moisturizer",
      "sunscreen",
      "razor",
      "shaving",
      "sanitary pad",
      "sanitary pads",
      "feminine",
      "tissue",
      "tissues",
      "hand wash",
      "hand sanitizer",
      "cosmetic",
      "cosmetics",
      "grooming",
      "hair oil",
    ],
  },
  {
    key: "health-pharmacy",
    name: "Health & Pharmacy",
    description: "Medicines, first aid, supplements and medical supplies.",
    sortOrder: 110,
    aliases: [
      "health and pharmacy",
      "health & pharmacy",
      "pharmacy",
      "medicines",
      "medicine",
      "medical supplies",
      "health",
      "wellness",
      "supplemnets",
    ],
    keywords: [
      "medicine",
      "medicines",
      "tablet",
      "tablets",
      "capsule",
      "syrup",
      "sachet",
      "drops",
      "ointment",
      "bandage",
      "first aid",
      "thermometer",
      "mask",
      "sanitizer",
      "vitamin",
      "vitamins",
      "supplement",
      "supplements",
      "pain relief",
      "antiseptic",
      "oral saline",
      "ors",
    ],
  },
  {
    key: "intimate-wellness",
    name: "Intimate Wellness",
    description: "Condoms, contraceptives and intimate health.",
    sortOrder: 120,
    aliases: [
      "intimate wellness",
      "sexual wellness",
      "intimate care",
      "for the bedroom",
      "family planning",
    ],
    keywords: [
      "condom",
      "condoms",
      "contraceptive",
      "contraceptives",
      "lubricant",
      "lubricants",
      "performance enhancer",
      "performance enhancers",
      "pregnancy test",
      "pregnancy tests",
      "intimate",
      "personal lubricant",
    ],
  },
  {
    key: "household-cleaning",
    name: "Household & Cleaning",
    description: "Detergents, cleaners, repellents and home essentials.",
    sortOrder: 130,
    aliases: [
      "household and cleaning",
      "household & cleaning",
      "household essentials",
      "household",
      "cleaning",
      "home care",
      "insect repellents",
      "pest control",
    ],
    keywords: [
      "detergent",
      "washing powder",
      "dishwash",
      "dish wash",
      "cleaner",
      "cleaning",
      "bleach",
      "floor cleaner",
      "toilet cleaner",
      "glass cleaner",
      "air freshener",
      "insect repellent",
      "mosquito",
      "garbage bag",
      "mop",
      "broom",
      "tissue",
      "tissues",
      "foil",
      "cling film",
    ],
  },
  {
    key: "electronics-accessories",
    name: "Electronics & Accessories",
    description: "Chargers, cables, audio, batteries and small gadgets.",
    sortOrder: 140,
    aliases: [
      "electronics and accessories",
      "electronics & accessories",
      "electronics store",
      "electronics",
      "electronic",
      "mobile accessories",
      "computer accessories",
    ],
    keywords: [
      "charger",
      "charging",
      "cable",
      "adapter",
      "earphone",
      "earphones",
      "headphone",
      "headphones",
      "earbuds",
      "power bank",
      "battery",
      "batteries",
      "mouse",
      "keyboard",
      "fan",
      "bulb",
      "light",
      "lamp",
      "speaker",
      "bluetooth",
      "usb",
      "gadget",
      "gadgets",
      "mobile",
      "phone",
    ],
  },
  {
    key: "stationery-books",
    name: "Stationery & Books",
    description: "Books, notebooks, pens and school supplies.",
    sortOrder: 150,
    aliases: [
      "stationery and books",
      "stationery & books",
      "student corner",
      "stationery",
      "stationary",
      "books",
      "school supplies",
      "stationary kit",
      "study break",
    ],
    keywords: [
      "book",
      "books",
      "notebook",
      "notebooks",
      "pen",
      "pens",
      "pencil",
      "pencils",
      "eraser",
      "sharpener",
      "stapler",
      "staplers",
      "pin",
      "pins",
      "paper",
      "papers",
      "file",
      "folder",
      "school",
      "college",
      "exam",
      "study",
      "marker",
      "highlighter",
      "geometry",
    ],
  },
  {
    key: "islamic-essentials",
    name: "Islamic Essentials",
    description: "Quran, prayer mats, tasbih and Islamic items.",
    sortOrder: 160,
    aliases: [
      "islamic essentials",
      "islamic",
      "islamic items",
      "prayer essentials",
    ],
    keywords: [
      "quran",
      "qur'an",
      "jaynamaz",
      "janamaz",
      "prayer mat",
      "tasbih",
      "tesbih",
      "attar",
      "hijab",
      "burqa",
      "abaya",
      "islamic",
      "dua",
    ],
  },
  {
    key: "tobacco-vape",
    name: "Tobacco & Vape",
    description: "Cigarettes, vapes, lighters and smoking essentials.",
    sortOrder: 170,
    aliases: [
      "tobacco and vape",
      "tobacco & vape",
      "smokers delights",
      "smoker's delights",
      "smokestore",
      "smoke store",
      "smokeless and vape",
      "smokeless & vape",
      "tobacco",
      "vapes",
      "vape",
      "carton cigarettes",
      "disposable vape",
      "disposable vapes",
      "e liquid",
      "paan corner",
      "roller and grinder",
      "smoking accessories",
      "zarda",
    ],
    keywords: [
      "cigarette",
      "cigarettes",
      "tobacco",
      "vape",
      "vapes",
      "vaping",
      "e-liquid",
      "eliquid",
      "pod kit",
      "cartridge",
      "cartridges",
      "lighter",
      "lighters",
      "zarda",
      "paan",
      "rolling",
      "roller",
      "grinder",
      "khuchra",
      "smokeless",
      "hookah",
    ],
  },
  {
    key: "restaurants-ready-food",
    name: "Restaurants & Ready Food",
    description: "Prepared meals, restaurant food and ready-to-eat items.",
    sortOrder: 180,
    aliases: [
      "restaurants and ready food",
      "restaurants & ready food",
      "restaurants",
      "restaurant",
      "ready food",
      "ready to eat",
      "prepared meals",
      "food corner",
      "halal shawarma and luchi",
      "halal shawarma & luchi",
      "siraj chuigosht",
      "mr manik foods",
      "pizzaburg",
    ],
    keywords: [
      "shawarma",
      "pizza",
      "burger",
      "biryani",
      "luchi",
      "paratha",
      "meal",
      "meals",
      "restaurant",
      "cafe",
      "ready food",
      "ready to eat",
      "prepared",
    ],
  },
  {
    key: "other",
    name: "Other",
    description: "Items that still need a main category.",
    sortOrder: 190,
    aliases: ["other", "misc", "miscellaneous", "uncategorized"],
    keywords: [],
  },
];

export const MAIN_CATEGORY_BY_KEY: Record<
  MainCategoryKey,
  MainCategoryDefinition
> = Object.fromEntries(
  MAIN_CATEGORIES.map((category) => [category.key, category]),
) as Record<MainCategoryKey, MainCategoryDefinition>;

export const MAIN_CATEGORY_KEYS: readonly MainCategoryKey[] =
  MAIN_CATEGORIES.map((category) => category.key);

export function isMainCategoryKey(value: string): value is MainCategoryKey {
  return Object.prototype.hasOwnProperty.call(MAIN_CATEGORY_BY_KEY, value);
}

/** Lowercase, strip punctuation and collapse whitespace for matching. */
export function normalizeTaxonomyText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

type AliasEntry = {
  key: MainCategoryKey;
  alias: string;
  words: number;
};

const ALIAS_ENTRIES: AliasEntry[] = MAIN_CATEGORIES.flatMap((category) => {
  const names = [category.name, ...category.aliases, ...category.keywords];
  return names
    .map(normalizeTaxonomyText)
    .filter(Boolean)
    .map((alias) => ({
      key: category.key,
      alias,
      words: alias.split(" ").length,
    }))
    .sort((a, b) => b.words - a.words || b.alias.length - a.alias.length);
});

const ALIAS_BY_TEXT = new Map<string, MainCategoryKey>();
for (const entry of ALIAS_ENTRIES) {
  if (!ALIAS_BY_TEXT.has(entry.alias)) {
    ALIAS_BY_TEXT.set(entry.alias, entry.key);
  }
}

export type CanonicalCategoryMatch = {
  key: MainCategoryKey;
  /** 100 = exact alias, 60-99 = keyword phrase, 30-59 = single words. */
  score: number;
  matchedText: string;
};

/**
 * Match free text (a category name, or a product name) to one main aisle.
 * Phrase matches beat single-word matches, so "ice cream" never loses to a
 * generic "cream" match.
 */
export function matchMainCategory(
  value: string,
): CanonicalCategoryMatch | null {
  const text = normalizeTaxonomyText(value);
  if (!text) {
    return null;
  }

  const exact = ALIAS_BY_TEXT.get(text);
  if (exact) {
    return { key: exact, score: 100, matchedText: text };
  }

  const padded = ` ${text} `;
  let best: CanonicalCategoryMatch | null = null;

  for (const entry of ALIAS_ENTRIES) {
    if (entry.alias.length < 3) {
      continue;
    }
    if (!padded.includes(` ${entry.alias} `)) {
      continue;
    }

    const score =
      entry.words > 1 ? 60 + Math.min(entry.words * 5, 30) : 30 + Math.min(entry.alias.length, 25);
    if (!best || score > best.score) {
      best = { key: entry.key, score, matchedText: entry.alias };
    }
  }

  return best;
}

/**
 * The curated main category for a piece of text, or null when the text is not
 * a confident match. Importers use this to fold supplier root names such as
 * "Drinks & Beverages" into the canonical "Beverages" aisle instead of
 * creating yet another root.
 */
export function mainCategoryForText(
  value: string,
  minScore = 60,
): MainCategoryDefinition | null {
  const match = matchMainCategory(value);
  if (!match || match.key === "other" || match.score < minScore) {
    return null;
  }
  return MAIN_CATEGORY_BY_KEY[match.key];
}

export function canonicalMainCategoryName(value: string): string {
  return mainCategoryForText(value)?.name ?? value;
}

export type CategoryPathMatch = CanonicalCategoryMatch & {
  /** Root-to-leaf path segment that produced the match. */
  matchedSegment: string;
};

/**
 * Resolve a category path by checking the leaf first and walking up to the
 * root. This makes a generic leaf such as "Cup" or "Accessories" inherit the
 * meaning of its parent ("Ice Cream", "Smokeless & Vape").
 */
export function matchMainCategoryPath(
  path: readonly string[],
): CategoryPathMatch | null {
  for (let index = path.length - 1; index >= 0; index -= 1) {
    const segment = path[index];
    if (!segment) {
      continue;
    }
    const match = matchMainCategory(segment);
    if (match) {
      return { ...match, matchedSegment: segment };
    }
  }
  return null;
}

/**
 * Product-name matcher. Category text is deliberately checked first so a
 * product named "Chicken Curry Masala" stays in Groceries when its supplier
 * put it in a grocery aisle; the name is used only when both agree or the
 * product has no usable category.
 */
export function matchProductCategory(
  name: string,
  options: {
    brand?: string | null;
    tags?: readonly string[];
    categoryPath?: readonly string[];
  } = {},
): (CanonicalCategoryMatch & { source: "name" | "category" }) | null {
  const nameMatch = matchMainCategory(name);
  const categoryMatch = options.categoryPath
    ? matchMainCategoryPath(options.categoryPath)
    : null;

  if (categoryMatch && categoryMatch.key !== "other") {
    // The store's own aisle is a strong prior. A product name only overrides
    // it when the name is decisively more specific (for example a clear
    // "rolling paper" in an unrecognised collection), never on a tie such as
    // a product literally named "Coffee" sitting in the Ice Cream aisle.
    if (
      nameMatch &&
      nameMatch.key !== categoryMatch.key &&
      nameMatch.key !== "other" &&
      nameMatch.score >= categoryMatch.score + 20
    ) {
      return { ...nameMatch, source: "name" };
    }
    return { ...categoryMatch, source: "category" };
  }

  if (nameMatch) {
    return { ...nameMatch, source: "name" };
  }

  const tagText = (options.tags ?? []).join(" ");
  if (tagText) {
    const tagMatch = matchMainCategory(tagText);
    if (tagMatch) {
      return { ...tagMatch, source: "name" };
    }
  }

  if (options.brand) {
    const brandMatch = matchMainCategory(options.brand);
    if (brandMatch && brandMatch.score >= 60) {
      return { ...brandMatch, source: "name" };
    }
  }

  return categoryMatch ? { ...categoryMatch, source: "category" } : null;
}
