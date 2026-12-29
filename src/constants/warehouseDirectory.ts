export interface WarehouseAddressEntry {
  warehouseName: string;
  address: string;
  city?: string;
}

/**
 * Default master directory of known Instamart / Scootsy Logistics warehouse addresses.
 * BLR IM1 is seeded directly from the attached Purchase Order document.
 * Any newly entered or uploaded PO address is also automatically remembered in-browser
 * and merged from existing PO records.
 */
export const DEFAULT_WAREHOUSE_DIRECTORY: WarehouseAddressEntry[] = [
  {
    warehouseName: 'BLR IM1',
    address:
      'SCOOTSY LOGISTICS PRIVATE LIMITED, Survey no 95/2 and 4/1, Anugondanahalli village, BANGALORE, Karnataka, 562114',
    city: 'Bangalore',
  },
  {
    warehouseName: 'BLR IM2',
    address: 'SCOOTSY LOGISTICS PRIVATE LIMITED, Whitefield Hub, BANGALORE, Karnataka',
    city: 'Bangalore',
  },
  {
    warehouseName: 'BLR-Whitefield-Hub1',
    address: 'SCOOTSY LOGISTICS PRIVATE LIMITED, Whitefield Industrial Area, BANGALORE, Karnataka',
    city: 'Bangalore',
  },
  {
    warehouseName: 'DEL IM1',
    address: 'SCOOTSY LOGISTICS PRIVATE LIMITED, NCR Distribution Hub, GURUGRAM, Haryana',
    city: 'Delhi NCR',
  },
  {
    warehouseName: 'MUM IM1',
    address: 'SCOOTSY LOGISTICS PRIVATE LIMITED, Bhiwandi Logistics Park, THANE, Maharashtra',
    city: 'Mumbai',
  },
  {
    warehouseName: 'HYD IM1',
    address: 'SCOOTSY LOGISTICS PRIVATE LIMITED, Medchal Logistics Hub, HYDERABAD, Telangana',
    city: 'Hyderabad',
  },
  {
    warehouseName: 'CCU IM1',
    address: 'SCOOTSY LOGISTICS PRIVATE LIMITED, Dankuni Logistics Hub, KOLKATA, West Bengal',
    city: 'Kolkata',
  },
];

const LOCAL_STORAGE_KEY = 'instamart_warehouse_addresses_v1';

function normalizeKey(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

export function loadSavedWarehouseAddresses(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

export function saveWarehouseAddress(warehouseName: string, address: string): void {
  const name = warehouseName.trim();
  const addr = address.trim();
  if (!name || !addr) return;
  try {
    const current = loadSavedWarehouseAddresses();
    current[normalizeKey(name)] = addr.slice(0, 400);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildWarehouseDirectoryMap(
  existingPos: Array<{ warehouseName?: string; warehouseAddress?: string }> = []
): Map<string, { warehouseName: string; address: string }> {
  const map = new Map<string, { warehouseName: string; address: string }>();

  for (const entry of DEFAULT_WAREHOUSE_DIRECTORY) {
    map.set(normalizeKey(entry.warehouseName), {
      warehouseName: entry.warehouseName,
      address: entry.address,
    });
  }

  for (const po of existingPos) {
    if (po.warehouseName && po.warehouseAddress && po.warehouseAddress.trim()) {
      const key = normalizeKey(po.warehouseName);
      map.set(key, {
        warehouseName: po.warehouseName.trim(),
        address: po.warehouseAddress.trim(),
      });
    }
  }

  const saved = loadSavedWarehouseAddresses();
  for (const [normKey, addr] of Object.entries(saved)) {
    if (normKey && addr && typeof addr === 'string') {
      const existing = map.get(normKey);
      map.set(normKey, {
        warehouseName: existing?.warehouseName || normKey,
        address: addr.trim(),
      });
    }
  }

  return map;
}

export function lookupWarehouseAddress(
  warehouseName: string,
  existingPos: Array<{ warehouseName?: string; warehouseAddress?: string }> = []
): string {
  const target = normalizeKey(warehouseName);
  if (!target) return '';

  const map = buildWarehouseDirectoryMap(existingPos);
  const exact = map.get(target);
  if (exact) return exact.address;

  // Fallback: match when input contains a known pod/hub key or vice-versa (only for meaningful length)
  if (target.length >= 4) {
    for (const [key, entry] of map.entries()) {
      if (key.length >= 4 && (key === target || target.includes(key) || key.includes(target))) {
        return entry.address;
      }
    }
  }

  return '';
}
