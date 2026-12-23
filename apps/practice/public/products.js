import { find, isFixed, load, make, request, say } from "./lib.js";

let products = await load("/api/products");

function show() {
  find("#products").replaceChildren(
    ...products.map((product) =>
      make("li", { textContent: product.name, onpointerdown: startDrag }),
    ),
  );
  find("#count").textContent = `${products.length} products`;
}

function startDrag(event) {
  const item = event.currentTarget;
  const items = [...item.parentElement.children];
  const from = items.indexOf(item);
  const middles = items
    .map((other) => other.getBoundingClientRect())
    .map((box) => box.top + box.height / 2);
  item.setPointerCapture(event.pointerId);
  item.classList.add("dragged");
  item.addEventListener("pointermove", (move) => {
    item.style.top = `${move.clientY - event.clientY}px`;
  });
  item.addEventListener("pointercancel", show);
  item.addEventListener("pointerup", async (drop) => {
    const to = middles.filter((middle, index) => index !== from && middle < drop.clientY).length;
    if (to === from) return show();
    const [moved] = products.splice(from, 1);
    if (isFixed("drag-to-end") || to < products.length) products.splice(to, 0, moved);
    show();
    await request("PUT", "/api/products/order", { ids: products.map((product) => product.id) });
  });
}

find("#photo").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) return;
  // The server refuses it too, but Firefox does not wait for that answer.
  if (file.size > 20_000_000) return say("The photo is larger than 20 MB.");
  const answer = await request(
    "POST",
    `/api/products/photo?name=${encodeURIComponent(file.name)}`,
    file,
  );
  if (answer.ok) say("The photo was added.");
  else
    say(
      answer.status === 413
        ? "The photo is larger than 20 MB."
        : "Only JPG and PNG files are allowed.",
    );
});
show();
