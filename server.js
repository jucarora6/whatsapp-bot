// ============================================
// CHATBOT WHATSAPP + CLAUDE AI
// Distribuciones El Mayorista
// ============================================
// INSTALACIÓN:
//   npm install express axios
//   node server.js
// ============================================

const express = require("express");
const axios = require("axios");
const app = express();
app.use(express.json());

// ─── CONFIGURACIÓN ────────────────────────────
const CONFIG = {
  VERIFY_TOKEN: "mi_token_secreto_123",       // Cámbialo por uno tuyo
  WHATSAPP_TOKEN: "TU_WHATSAPP_TOKEN_AQUI",   // De Meta for Developers
  PHONE_ID: "TU_PHONE_NUMBER_ID_AQUI",        // De Meta for Developers
  CLAUDE_API_KEY: "TU_CLAUDE_API_KEY_AQUI",   // De console.anthropic.com
};

// ─── INVENTARIO (reemplazar con Google Sheets luego) ──
const INVENTARIO = [
  { id: 1, nombre: "Arroz Diana 500g",    precio: 2500,  stock: 120, categoria: "Granos" },
  { id: 2, nombre: "Aceite Girasol 1L",   precio: 8900,  stock: 45,  categoria: "Aceites" },
  { id: 3, nombre: "Azúcar Blanca 1kg",   precio: 3200,  stock: 80,  categoria: "Endulzantes" },
  { id: 4, nombre: "Leche Entera 1L",     precio: 4100,  stock: 60,  categoria: "Lácteos" },
  { id: 5, nombre: "Pasta Espagueti 500g",precio: 2800,  stock: 95,  categoria: "Pastas" },
  { id: 6, nombre: "Atún en Lata 170g",   precio: 3700,  stock: 200, categoria: "Enlatados" },
  { id: 7, nombre: "Sal Marina 1kg",      precio: 1500,  stock: 150, categoria: "Condimentos" },
  { id: 8, nombre: "Café Molido 250g",    precio: 12000, stock: 30,  categoria: "Bebidas" },
];

// ─── MEMORIA DE CONVERSACIONES ─────────────────
// Guarda el estado de cada cliente por su número de teléfono
const sesiones = {};

function obtenerSesion(telefono) {
  if (!sesiones[telefono]) {
    sesiones[telefono] = {
      paso: "saludo",       // saludo → catalogo → carrito → pago → listo
      nombre: "",
      carrito: [],
      historial: [],        // historial de mensajes para Claude
    };
  }
  return sesiones[telefono];
}

// ─── FORMATEAR PRECIO ──────────────────────────
function formatPrecio(p) {
  return `$${p.toLocaleString("es-CO")}`;
}

// ─── CONSTRUIR CATÁLOGO EN TEXTO ───────────────
function catalogoTexto() {
  let txt = "📦 *Nuestro Catálogo*\n\n";
  INVENTARIO.forEach((item, i) => {
    txt += `${i + 1}. *${item.nombre}*\n`;
    txt += `   💰 ${formatPrecio(item.precio)} | 📊 Stock: ${item.stock}\n\n`;
  });
  txt += "Para agregar al carrito escribe:\n*nombre del producto* + cantidad\n_Ejemplo: Arroz 3_";
  return txt;
}

// ─── CONSTRUIR RESUMEN DEL CARRITO ─────────────
function carritoTexto(carrito) {
  if (carrito.length === 0) return "Tu carrito está vacío 🛒";
  let txt = "🛒 *Tu Carrito*\n\n";
  let total = 0;
  carrito.forEach(item => {
    const subtotal = item.precio * item.cantidad;
    total += subtotal;
    txt += `• ${item.nombre} x${item.cantidad} = ${formatPrecio(subtotal)}\n`;
  });
  txt += `\n*Total: ${formatPrecio(total)}*`;
  return txt;
}

// ─── LLAMAR A CLAUDE AI ────────────────────────
async function llamarClaude(sesion, mensajeUsuario) {
  const inventarioStr = INVENTARIO
    .map(i => `${i.nombre} | ${formatPrecio(i.precio)} | Stock: ${i.stock}`)
    .join("\n");

  const carritoStr = sesion.carrito.length === 0
    ? "Vacío"
    : sesion.carrito.map(c => `${c.nombre} x${c.cantidad}`).join(", ");

  const systemPrompt = `Eres un asistente de ventas por WhatsApp de "Distribuciones El Mayorista".
Habla en español latinoamericano, de forma amigable, breve y con emojis.
Máximo 3 líneas por respuesta.

Paso actual: ${sesion.paso}
Cliente: ${sesion.nombre || "desconocido"}
Carrito: ${carritoStr}

Inventario:
${inventarioStr}

Guía al cliente por este flujo:
1. saludo → pide el nombre
2. catalogo → ayuda a elegir productos
3. carrito → confirma lo que lleva
4. pago → ofrece: Nequi, Daviplata, Transferencia, Efectivo
5. listo → confirma el pedido y despídete`;

  // Agregar mensaje al historial
  sesion.historial.push({ role: "user", content: mensajeUsuario });

  // Máximo 10 mensajes de historial para no sobrepasar tokens
  const historialReciente = sesion.historial.slice(-10);

  const response = await axios.post(
    "https://api.anthropic.com/v1/messages",
    {
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: systemPrompt,
      messages: historialReciente,
    },
    {
      headers: {
        "x-api-key": CONFIG.CLAUDE_API_KEY,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
    }
  );

  const respuesta = response.data.content[0].text;

  // Guardar respuesta en historial
  sesion.historial.push({ role: "assistant", content: respuesta });

  return respuesta;
}

// ─── ENVIAR MENSAJE POR WHATSAPP ───────────────
async function enviarMensaje(telefono, texto) {
  await axios.post(
    `https://graph.facebook.com/v18.0/${CONFIG.PHONE_ID}/messages`,
    {
      messaging_product: "whatsapp",
      to: telefono,
      type: "text",
      text: { body: texto },
    },
    {
      headers: {
        Authorization: `Bearer ${CONFIG.WHATSAPP_TOKEN}`,
        "Content-Type": "application/json",
      },
    }
  );
}

// ─── LÓGICA PRINCIPAL DEL BOT ──────────────────
async function procesarMensaje(telefono, mensajeUsuario) {
  const sesion = obtenerSesion(telefono);
  const lower = mensajeUsuario.toLowerCase();

  // PASO: SALUDO
  if (sesion.paso === "saludo") {
    sesion.nombre = mensajeUsuario.split(" ")[0];
    sesion.paso = "catalogo";
    const respuesta = await llamarClaude(sesion, mensajeUsuario);
    await enviarMensaje(telefono, respuesta);
    await enviarMensaje(telefono, catalogoTexto());
    return;
  }

  // PASO: CATÁLOGO — detectar si quiere agregar producto
  if (sesion.paso === "catalogo") {
    const productoEncontrado = INVENTARIO.find(item =>
      lower.includes(item.nombre.split(" ")[0].toLowerCase())
    );
    const cantidadMatch = mensajeUsuario.match(/\d+/);

    if (productoEncontrado && cantidadMatch) {
      const cantidad = parseInt(cantidadMatch[0]);
      const existe = sesion.carrito.find(c => c.id === productoEncontrado.id);
      if (existe) {
        existe.cantidad += cantidad;
      } else {
        sesion.carrito.push({ ...productoEncontrado, cantidad });
      }
      const respuesta = await llamarClaude(sesion, mensajeUsuario);
      await enviarMensaje(telefono, respuesta);
      return;
    }

    // ¿Quiere ver carrito o pagar?
    if (lower.includes("carrito") || lower.includes("pagar") || lower.includes("listo")) {
      sesion.paso = "carrito";
      await enviarMensaje(telefono, carritoTexto(sesion.carrito));
      const respuesta = await llamarClaude(sesion, mensajeUsuario);
      await enviarMensaje(telefono, respuesta);
      return;
    }

    const respuesta = await llamarClaude(sesion, mensajeUsuario);
    await enviarMensaje(telefono, respuesta);
    return;
  }

  // PASO: CARRITO
  if (sesion.paso === "carrito") {
    if (lower.includes("pago") || lower.includes("pagar") || lower.includes("continuar")) {
      sesion.paso = "pago";
    } else if (lower.includes("seguir") || lower.includes("mas") || lower.includes("más")) {
      sesion.paso = "catalogo";
      await enviarMensaje(telefono, catalogoTexto());
      return;
    }
    const respuesta = await llamarClaude(sesion, mensajeUsuario);
    await enviarMensaje(telefono, respuesta);
    return;
  }

  // PASO: PAGO
  if (sesion.paso === "pago") {
    sesion.paso = "listo";
    const respuesta = await llamarClaude(sesion, mensajeUsuario);
    await enviarMensaje(telefono, respuesta);

    // Resumen final
    const total = sesion.carrito.reduce((s, c) => s + c.precio * c.cantidad, 0);
    await enviarMensaje(telefono,
      `✅ *Pedido Confirmado*\n\n${carritoTexto(sesion.carrito)}\n\nMétodo de pago: ${mensajeUsuario}\n\n¡Gracias ${sesion.nombre}! Te contactaremos pronto 🚀`
    );

    // Limpiar sesión después de 1 hora
    setTimeout(() => { delete sesiones[telefono]; }, 3600000);
    return;
  }

  // Respuesta general si ya terminó
  await enviarMensaje(telefono, `Gracias por tu compra ${sesion.nombre} 😊\nPara un nuevo pedido escribe *hola*`);
}

// ─── WEBHOOK: VERIFICACIÓN (Meta lo requiere) ──
app.get("/webhook", (req, res) => {
  const { "hub.mode": mode, "hub.verify_token": token, "hub.challenge": challenge } = req.query;
  if (mode === "subscribe" && token === CONFIG.VERIFY_TOKEN) {
    console.log("✅ Webhook verificado");
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// ─── WEBHOOK: RECIBIR MENSAJES ─────────────────
app.post("/webhook", async (req, res) => {
  try {
    const entry = req.body?.entry?.[0];
    const changes = entry?.changes?.[0];
    const mensaje = changes?.value?.messages?.[0];

    if (!mensaje || mensaje.type !== "text") return res.sendStatus(200);

    const telefono = mensaje.from;
    const texto = mensaje.text.body;

    console.log(`📩 Mensaje de ${telefono}: ${texto}`);

    // Responder inmediatamente a Meta (evita reintentos)
    res.sendStatus(200);

    // Procesar el mensaje en segundo plano
    await procesarMensaje(telefono, texto);

  } catch (error) {
    console.error("❌ Error:", error.message);
    res.sendStatus(500);
  }
});

// ─── INICIAR SERVIDOR ──────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Bot corriendo en puerto ${PORT}`);
  console.log(`🔗 Webhook URL: https://TU-DOMINIO.com/webhook`);
});