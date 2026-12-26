// Variables en Netlify: STRIPE_SECRET_KEY (obligatoria), ENVIO_RM y ENVIO_REGIONES (CLP, opcionales)
const PRODUCTOS = [
  ["Beatle Cuero Negro", 69900], ["Botas altas de cuero negro", 120000],
  ["Botines country de cuero camel", 69900], ["Botines Estela de cuero verde pistacho", 69900],
  ["Botines Grecia de cuero negro", 69900], ["Larne", 69900],
  ["Mocasín 29-13 Cuero Burdeo", 64900], ["Mocasín 3245 Cadena Cuero Negro", 59900],
  ["Mocasines 1450 P de cuero burdeo oscuro", 59900], ["Mocasines 1450P Cuero Azul Marino", 59900],
  ["Mocasines 1450P Cuero Plata", 59900], ["Mocasines 1450P Cuero Rojo", 59900],
];
const DESPACHO = { rm: ["ENVIO_RM", "Despacho RM", 6, 8], regiones: ["ENVIO_REGIONES", "Despacho a regiones", 8, 12] };
const precioEnvio = k => Math.max(0, parseInt(process.env[DESPACHO[k][0]] || "0", 10) || 0);
const json = (data, status = 200) => Response.json(data, { status });

export default async (req) => {
  if (req.method === "GET") return json({ rm: precioEnvio("rm"), regiones: precioEnvio("regiones") });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Pedido inválido" }, 400); }
  const { items, envio, acepta } = body || {};
  const valido = Array.isArray(items) && items.length > 0 && items.length <= 20 &&
    items.every(i => Number.isInteger(i?.id) && PRODUCTOS[i.id] && Number.isInteger(i.talla) && i.talla >= 34 && i.talla <= 40);
  if (!valido || acepta !== true) return json({ error: "Pedido inválido" }, 400);
  if (envio !== "retiro" && !(Object.hasOwn(DESPACHO, envio) && precioEnvio(envio))) return json({ error: "Entrega no disponible" }, 400);

  const site = process.env.URL || new URL(req.url).origin;
  const p = new URLSearchParams({
    mode: "payment", locale: "es",
    success_url: `${site}/?pago=ok`, cancel_url: `${site}/`,
    "phone_number_collection[enabled]": "true",
    "metadata[entrega]": envio,
  });
  // Los precios salen de esta lista, nunca del navegador
  items.forEach((it, n) => {
    const [nombre, precio] = PRODUCTOS[it.id];
    p.set(`line_items[${n}][quantity]`, "1");
    p.set(`line_items[${n}][price_data][currency]`, "clp");
    p.set(`line_items[${n}][price_data][unit_amount]`, String(precio));
    p.set(`line_items[${n}][price_data][product_data][name]`, `${nombre}, talla ${it.talla}`);
  });
  if (envio !== "retiro") {
    const [, nombre, min, max] = DESPACHO[envio];
    const r = "shipping_options[0][shipping_rate_data]";
    p.set("shipping_address_collection[allowed_countries][0]", "CL");
    p.set(`${r}[type]`, "fixed_amount");
    p.set(`${r}[display_name]`, nombre);
    p.set(`${r}[fixed_amount][amount]`, String(precioEnvio(envio)));
    p.set(`${r}[fixed_amount][currency]`, "clp");
    p.set(`${r}[delivery_estimate][minimum][unit]`, "business_day");
    p.set(`${r}[delivery_estimate][minimum][value]`, String(min));
    p.set(`${r}[delivery_estimate][maximum][unit]`, "business_day");
    p.set(`${r}[delivery_estimate][maximum][value]`, String(max));
  }

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: p,
  });
  const data = await res.json();
  if (!res.ok) { console.error("Stripe:", data.error?.message); return json({ error: "No se pudo crear el pago" }, 502); }
  return json({ url: data.url });
};
