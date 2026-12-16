import { ITEMS as FALLBACK_ITEMS, RARITY_COLORS } from '../data/items.js';

export { RARITY_COLORS, FALLBACK_ITEMS };

const normalizedCatalogs = new WeakMap();

/** Actualiza las reglas por ID sin añadir objetos ausentes del catálogo remoto. */
export function normalizeItemsCatalog(catalog) {
  if (!catalog || catalog === FALLBACK_ITEMS || !Object.keys(catalog).length) return FALLBACK_ITEMS;
  if (normalizedCatalogs.has(catalog)) return normalizedCatalogs.get(catalog);

  const normalized = Object.fromEntries(Object.entries(catalog).map(([id, remote]) => {
    const local = FALLBACK_ITEMS[id];
    if (!local) return [id, remote];
    return [id, {
      ...remote,
      ...local,
      icon: remote.icon ?? local.icon,
      maxStack: id === 'void_stone' || id === 'multiplier_gem' ? local.maxStack : remote.maxStack ?? local.maxStack,
      durationDays: local.durationDays,
      requiresTwoTargets: local.requiresTwoTargets,
    }];
  }));
  normalizedCatalogs.set(catalog, normalized);
  normalizedCatalogs.set(normalized, normalized);
  return normalized;
}

/** Devuelve el catálogo con reglas vigentes o el local si no hay datos. */
export function getItemsCatalogMap(itemsCatalog) {
  return normalizeItemsCatalog(itemsCatalog);
}

export function getAllItems(itemsCatalog) {
  return Object.values(getItemsCatalogMap(itemsCatalog));
}

export function getItemById(itemsCatalog, itemId) {
  if (!itemId) return null;
  return getItemsCatalogMap(itemsCatalog)[itemId] ?? null;
}

export function findItemByEffect(itemsCatalog, effect) {
  if (!effect) return null;

  return getAllItems(itemsCatalog).find(item => (
    item.effectKey === effect.key
    || item.name === effect.itemName
    || `${item.effectKey}_target` === effect.key
    || item.effectKey === `${effect.key}_target`
    || (item.effectKey === 'phoenix_restore' && effect.key === 'phoenix_bonus')
    || (item.effectKey === 'fusion' && effect.key === 'fusion_degradation')
  )) ?? null;
}
