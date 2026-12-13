import {
  Apple,
  Baby,
  Candy,
  Carrot,
  Citrus,
  Coffee,
  CookingPot,
  Croissant,
  CupSoda,
  Dog,
  Drumstick,
  Egg,
  Fish,
  Grape,
  LayoutGrid,
  Milk,
  Pill,
  Pizza,
  Popcorn,
  Sandwich,
  Snowflake,
  Soup,
  Sparkles,
  SprayCan,
  Vegan,
  Wheat,
  type LucideIcon,
} from "lucide-react";

/**
 * Map a database category (slug/name) to a recognisable icon. Categories
 * have no icon/image column, so this is purely presentational: keyword
 * match on slug+name, with a generic grid fallback for anything unknown.
 */
const RULES: { keywords: string[]; icon: LucideIcon }[] = [
  { keywords: ["fruit", "grape", "apple", "banana", "mango"], icon: Apple },
  { keywords: ["vegetable", "veggie", "sabzi"], icon: Carrot },
  { keywords: ["citrus", "lemon", "orange", "juice"], icon: Citrus },
  { keywords: ["grape"], icon: Grape },
  { keywords: ["milk", "dairy", "yogurt", "curd", "cheese", "butter"], icon: Milk },
  { keywords: ["egg"], icon: Egg },
  { keywords: ["meat", "chicken", "beef", "mutton"], icon: Drumstick },
  { keywords: ["fish", "seafood"], icon: Fish },
  { keywords: ["bread", "bakery", "biscuit", "cake"], icon: Croissant },
  { keywords: ["snack", "chips", "nacho"], icon: Popcorn },
  { keywords: ["candy", "chocolate", "sweet", "mithai"], icon: Candy },
  { keywords: ["beverage", "drink", "soda", "soft"], icon: CupSoda },
  { keywords: ["coffee", "tea"], icon: Coffee },
  { keywords: ["rice", "grain", "wheat", "flour", "atta", "dal", "lentil"], icon: Wheat },
  { keywords: ["oil", "ghee"], icon: Soup },
  { keywords: ["spice", "masala", "seasoning"], icon: CookingPot },
  { keywords: ["pharmacy", "medicine", "health", "wellness", "vitamin"], icon: Pill },
  { keywords: ["household", "clean", "detergent", "wash"], icon: SprayCan },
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
  const haystack = `${slug} ${name}`.toLowerCase();
  for (const rule of RULES) {
    if (rule.keywords.some((keyword) => haystack.includes(keyword))) {
      return rule.icon;
    }
  }
  return LayoutGrid;
}
