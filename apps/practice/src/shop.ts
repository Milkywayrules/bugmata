import { randomUUID } from "node:crypto";

export type Order = {
  id: number;
  customer: string;
  total: number;
  archived: boolean;
  refunds: number;
  note: string;
};
export type Customer = { id: number; name: string; email: string };
export type Product = { id: string; name: string };

/** Everything one visitor can change. Nobody sees another visitor's changes. */
export type Shop = {
  orders: Order[];
  customers: Customer[];
  products: Product[];
  coupon: string | null;
  shopName: string;
};

const names = [
  "Budi Santoso",
  "Sari Wulandari",
  "Agus Salim",
  "Rina Marlina",
  "Dewa Putra",
  "Lestari Handayani",
  "Joko Susilo",
  "Maya Sartika",
  "Hendra Wijaya",
  "Putri Ayu",
  "Bayu Nugroho",
  "Intan Permata",
];
const totals = [
  120_000, 85_000, 240_000, 60_000, 310_000, 95_000, 150_000, 480_000, 420_000, 70_000, 200_000,
  130_000,
];

export function newShop(): Shop {
  return {
    orders: names.map((customer, i) => ({
      id: 1001 + i,
      customer,
      total: totals[i]!,
      archived: false,
      refunds: 0,
      note: "",
    })),
    customers: names.map((name, i) => ({
      id: 1 + i,
      name,
      email: `${name.toLowerCase().replace(" ", ".")}@example.com`,
    })),
    products: [
      { id: "aceh", name: "Aceh beans" },
      { id: "bali", name: "Bali beans" },
      { id: "flores", name: "Flores beans" },
      { id: "toraja", name: "Toraja beans" },
    ],
    coupon: null,
    shopName: "Practice Roastery",
  };
}

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Keeps changed shops in memory and forgets the one that was used longest ago.
 * Only a change is kept, so that crawlers and health checks take no space.
 */
export class Shops {
  #shops = new Map<string, Shop>();
  readonly limit: number;

  constructor(limit = 5000) {
    this.limit = limit;
  }

  get(cookie: string | undefined, keep: boolean): { id: string; shop: Shop } {
    const id = cookie && uuid.test(cookie) ? cookie : randomUUID();
    const known = this.#shops.get(id);
    const shop = known ?? newShop();
    if (known || keep) {
      this.#shops.delete(id);
      this.#shops.set(id, shop);
      if (this.#shops.size > this.limit) this.#shops.delete(this.#shops.keys().next().value!);
    }
    return { id, shop };
  }

  forget(id: string) {
    this.#shops.delete(id);
  }
}
