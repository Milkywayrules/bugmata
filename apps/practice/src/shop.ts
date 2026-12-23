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

/** Keeps shops in memory and forgets the oldest, so that visitors cannot fill it up. */
export class Shops {
  #shops = new Map<string, Shop>();
  readonly limit: number;

  constructor(limit = 500) {
    this.limit = limit;
  }

  get(id: string | undefined): { id: string; shop: Shop; isNew: boolean } {
    const known = id ? this.#shops.get(id) : undefined;
    if (id && known) {
      this.#shops.delete(id);
      this.#shops.set(id, known);
      return { id, shop: known, isNew: false };
    }
    const fresh = randomUUID();
    const shop = newShop();
    this.#shops.set(fresh, shop);
    if (this.#shops.size > this.limit) this.#shops.delete(this.#shops.keys().next().value!);
    return { id: fresh, shop, isNew: true };
  }

  forget(id: string) {
    this.#shops.delete(id);
  }
}
