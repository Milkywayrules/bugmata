import { find, isFixed, load, request, rupiah, say } from "./lib.js";

const cart = await load("/api/cart");
find("#total").textContent = rupiah(cart.total);

find("#day").addEventListener("change", (event) => {
  const [year, month, day] = event.target.value.split("-").map(Number);
  const arrival = new Date(year, month - 1, day);
  const shown = isFixed("day-early") ? event.target.value : arrival.toISOString().slice(0, 10);
  find("#arrival").textContent = `Arrives on ${shown}.`;
});

find("#place").addEventListener("click", async () => {
  const code = isFixed("order-without-coupon") ? cart.coupon?.code : cart.coupon.code;
  const answer = await request("POST", "/api/checkout", { code: code ?? null });
  say(`Order ${JSON.parse(answer.text).number} was placed.`);
});
