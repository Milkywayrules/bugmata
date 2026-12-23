import { find, isFixed, load, request, rupiah, say } from "./lib.js";

function show(cart) {
  find("#total").textContent = rupiah(cart.total);
  find("#remove").hidden = !cart.coupon;
}

let cart = await load("/api/cart");
show(cart);

find("#coupon-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const answer = await request("PUT", "/api/cart/coupon", { code: find("#coupon").value.trim() });
  if (!answer.ok) return say("This coupon does not exist.");
  cart = await load("/api/cart");
  show(cart);
  say("Coupon applied.");
});

find("#remove").addEventListener("click", async () => {
  if (isFixed("coupon-stays")) await request("PUT", "/api/cart/coupon", { code: null });
  cart = { ...cart, total: cart.price, coupon: null };
  show(cart);
  say("Coupon removed.");
});
