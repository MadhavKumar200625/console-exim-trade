export function fetchTradeApi(endpoint, payload) {
  // if (process.env.NODE_ENV !== "production") {
    console.info("[upstream request payload]", { endpoint, payload });
  // }

  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
