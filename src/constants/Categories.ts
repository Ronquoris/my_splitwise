export interface CategoryDef {
  id: string;
  name: string;
  icon: string; // Ionicons icon name
  color: string;
}

export const CATEGORIES: CategoryDef[] = [
  { id: 'food', name: 'Food & Dining', icon: 'restaurant', color: '#F59E0B' },
  { id: 'groceries', name: 'Groceries', icon: 'cart', color: '#10B981' },
  { id: 'transport', name: 'Transportation', icon: 'car', color: '#3B82F6' },
  { id: 'entertainment', name: 'Entertainment', icon: 'game-controller', color: '#8B5CF6' },
  { id: 'utilities', name: 'Utilities & Bills', icon: 'flash', color: '#EC4899' },
  { id: 'rent', name: 'Rent & Housing', icon: 'home', color: '#6366F1' },
  { id: 'shopping', name: 'Shopping', icon: 'bag-handle', color: '#14B8A6' },
  { id: 'travel', name: 'Travel & Trips', icon: 'airplane', color: '#F97316' },
  { id: 'other', name: 'Other', icon: 'receipt', color: '#64748B' },
];

export function getCategoryById(id: string): CategoryDef {
  return CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
}

