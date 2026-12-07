export type SearchableProduct = { name: string; code: string; category: string };
export function searchCatalog<T extends SearchableProduct>(products: T[], query: string, category: string): T[] {
  const q = query.trim().toLocaleLowerCase();
  return products.filter(p => (category === 'ALL' || p.category === category) && (p.name.toLocaleLowerCase().includes(q) || p.code.toLocaleLowerCase().includes(q))).slice().sort((a, b) => a.name.localeCompare(b.name, 'es'));
}
