import {
  Apple,
  Baby,
  Candy,
  Carrot,
  Citrus,
  Coffee,
  Cookie,
  CookingPot,
  Croissant,
  CupSoda,
  Dog,
  Drumstick,
  Egg,
  Fish,
  Grape,
  House,
  LayoutGrid,
  Milk,
  Pill,
  Pizza,
  Sandwich,
  Snowflake,
  Soup,
  Sparkles,
  Vegan,
  Wheat,
  type LucideIcon,
} from "lucide-react";

/**
 * Map a database category (slug/name) to a recognisable icon. Categories
 * have no icon/image column, so this is purely presentational: an exact
 * slug match first (the seeded storefront categories), then keyword
 * matches on slug+name, with a generic grid fallback for anything unknown.
 */
const SLUG_ICONS: Record<string, LucideIcon> = {
  groceries: Wheat,
  "fresh-produce": Carrot,
  "meat-fish": Fish,
  "dairy-bakery": Milk,
  household: House,
  snacks: Cookie,
  drinks: CupSoda,
  beverages: CupSoda,
  bakery: Croissant,
  pharmacy: Pill,
  "personal-care": Sparkles,
  baby: Baby,
  pets: Dog,
  frozen: Snowflake,
};

const RULES: { keywords: string[]; icon: LucideIcon }[] = [
  { keywords: ["vegetable", "veggie", "sabzi", "produce"], icon: Carrot },
  { keywords: ["meat", "chicken", "beef", "mutton"], icon: Drumstick },
  { keywords: ["fish", "seafood"], icon: Fish },
  { keywords: ["dairy", "milk", "yogurt", "curd", "cheese", "butter"], icon: Milk },
  { keywords: ["egg"], icon: Egg },
  { keywords: ["bakery", "bread", "biscuit", "cake"], icon: Croissant },
  { keywords: ["snack", "chips", "nacho"], icon: Cookie },
  { keywords: ["drink", "beverage", "soda", "soft"], icon: CupSoda },
  {
    keywords: [
      "grocery",
      "groceries",
      "staple",
      "grain",
      "rice",
      "wheat",
      "flour",
      "atta",
      "dal",
      "lentil",
    ],
    icon: Wheat,
  },
  { keywords: ["household", "clean", "detergent", "wash"], icon: House },
  { keywords: ["fruit", "grape", "apple", "banana", "mango"], icon: Apple },
  { keywords: ["citrus", "lemon", "orange", "juice"], icon: Citrus },
  { keywords: ["grape"], icon: Grape },
  { keywords: ["candy", "chocolate", "sweet", "mithai"], icon: Candy },
  { keywords: ["coffee", "tea"], icon: Coffee },
  { keywords: ["oil", "ghee"], icon: Soup },
  { keywords: ["spice", "masala", "seasoning"], icon: CookingPot },
  { keywords: ["medicine", "health", "wellness", "vitamin"], icon: Pill },
  { keywords: ["personal", "care", "beauty", "skin", "hair", "bath", "soap"], icon: Sparkles },
  { keywords: ["baby", "kids", "child"], icon: Baby },
  { keywords: ["pet", "dog", "cat"], icon: Dog },
  { keywords: ["frozen"], icon: Snowflake },
  { keywords: ["breakfast", "cereal"], icon: Sandwich },
  { keywords: ["pizza", "fast", "burger"], icon: Pizza },
  { keywords: ["organic", "vegan", "fresh"], icon: Vegan },
  { keywords: ["grocery", "general", "all"], icon: LayoutGrid },
];

export function categoryIcon(slug: string, name: string): LucideIcon {
  const exact = SLUG_ICONS[slug.toLowerCase()];
  if (exact) {
    return exact;
  }

  const haystack = `${slug} ${name}`.toLowerCase();
  for (const rule of RULES) {
    if (rule.keywords.some((keyword) => haystack.includes(keyword))) {
      return rule.icon;
    }
  }
  return LayoutGrid;
}
