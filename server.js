// const express = require("express");
// const cors = require("cors");
// const multer = require("multer");
// const XLSX = require("xlsx");
// const qrcode = require("qrcode");
// const { Client, LocalAuth } = require("whatsapp-web.js");
// const path = require("path");
// const fs = require("fs");

// const app = express();
// const PORT = 5000;

// app.use(cors({ origin: "http://localhost:3000" }));
// app.use(express.json());

// // Multer setup for Excel uploads
// const upload = multer({ dest: "uploads/" });
// if (!fs.existsSync("uploads")) fs.mkdirSync("uploads");

// // ─── WhatsApp Client State ────────────────────────────────────────────────────
// let client = null;
// let qrCodeData = null;
// let clientStatus = "disconnected"; // disconnected | qr_ready | authenticated | ready
// let sendingLog = []; // live log of sent messages

// function initClient() {
//   sendingLog = [];
//   clientStatus = "connecting";
//   qrCodeData = null;

//   // client = new Client({
//   //   authStrategy: new LocalAuth({ dataPath: "./.wwebjs_auth" }),
//   //   puppeteer: {
//   //     headless: true,
//   //     args: [
//   //       "--no-sandbox",
//   //       "--disable-setuid-sandbox",
//   //       "--disable-dev-shm-usage",
//   //       "--disable-accelerated-2d-canvas",
//   //       "--no-first-run",
//   //       "--no-zygote",
//   //       "--single-process",
//   //       "--disable-gpu",
//   //     ],
//   //   },
//   // });

//   const client = new Client({
//     authStrategy: new LocalAuth(),
//     puppeteer: {
//       headless: true,
//       args: [
//         "--no-sandbox",
//         "--disable-setuid-sandbox",
//         "--disable-dev-shm-usage",
//         "--disable-gpu",
//       ],
//     },
//   });

//   client.on("qr", async (qr) => {
//     console.log("QR received");
//     clientStatus = "qr_ready";
//     try {
//       qrCodeData = await qrcode.toDataURL(qr);
//     } catch (e) {
//       console.error("QR generation error:", e);
//     }
//   });

//   client.on("authenticated", () => {
//     console.log("Authenticated");
//     clientStatus = "authenticated";
//     qrCodeData = null;
//   });

//   client.on("ready", () => {
//     console.log("Client ready");
//     clientStatus = "ready";
//   });

//   client.on("disconnected", (reason) => {
//     console.log("Disconnected:", reason);
//     clientStatus = "disconnected";
//     qrCodeData = null;
//     client = null;
//   });

//   client.initialize().catch((err) => {
//     console.error("Init error:", err.message);
//     clientStatus = "disconnected";
//     client = null;
//   });
// }

// // ─── Routes ───────────────────────────────────────────────────────────────────

// // Status + QR
// app.get("/api/status", (req, res) => {
//   res.json({ status: clientStatus, qr: qrCodeData });
// });

// // Start WhatsApp connection
// app.post("/api/connect", (req, res) => {
//   if (
//     client &&
//     (clientStatus === "ready" || clientStatus === "authenticated")
//   ) {
//     return res.json({ message: "Already connected", status: clientStatus });
//   }
//   if (!client || clientStatus === "disconnected") {
//     initClient();
//   }
//   res.json({ message: "Connecting...", status: clientStatus });
// });

// // Logout
// app.post("/api/logout", async (req, res) => {
//   if (client) {
//     try {
//       await client.logout();
//     } catch (_) {}
//     client = null;
//   }
//   clientStatus = "disconnected";
//   qrCodeData = null;
//   res.json({ message: "Logged out" });
// });

// // Upload Excel & send messages
// app.post("/api/send", upload.single("file"), async (req, res) => {
//   if (clientStatus !== "ready") {
//     return res
//       .status(400)
//       .json({ error: "WhatsApp is not ready. Please scan the QR code first." });
//   }
//   if (!req.file) {
//     return res.status(400).json({ error: "No file uploaded." });
//   }

//   try {
//     const workbook = XLSX.readFile(req.file.path);
//     const sheet = workbook.Sheets[workbook.SheetNames[0]];
//     const rows = XLSX.utils.sheet_to_json(sheet);

//     fs.unlinkSync(req.file.path); // cleanup

//     // Validate columns
//     const required = ["group_name", "message", "status"];
//     const headers = Object.keys(rows[0] || {}).map((k) =>
//       k.toLowerCase().trim(),
//     );
//     const missing = required.filter((r) => !headers.includes(r));
//     if (missing.length) {
//       return res.status(400).json({
//         error: `Missing columns: ${missing.join(", ")}. Required: group_name, message, status`,
//       });
//     }

//     // Normalise rows
//     const tasks = rows.map((r) => {
//       const norm = {};
//       Object.entries(r).forEach(([k, v]) => {
//         norm[k.toLowerCase().trim()] = v;
//       });
//       return norm;
//     });

//     // Filter active rows
//     const activeTasks = tasks.filter(
//       (t) => String(t.status).toLowerCase().trim() === "active",
//     );

//     if (activeTasks.length === 0) {
//       return res
//         .status(400)
//         .json({ error: "No rows with status 'active' found." });
//     }

//     // Fetch all chats once
//     const allChats = await client.getChats();

//     sendingLog = [];
//     const results = [];

//     for (const task of activeTasks) {
//       const targetName = String(task.group_name).trim();
//       const message = String(task.message).trim();

//       // Match by name (groups & individual chats)
//       const chat = allChats.find(
//         (c) => c.name && c.name.toLowerCase() === targetName.toLowerCase(),
//       );

//       if (!chat) {
//         const entry = { target: targetName, status: "not_found", message };
//         results.push(entry);
//         sendingLog.push(entry);
//         continue;
//       }

//       try {
//         await chat.sendMessage(message);
//         // small delay to avoid spam detection
//         await new Promise((r) => setTimeout(r, 1200));
//         const entry = { target: targetName, status: "sent", message };
//         results.push(entry);
//         sendingLog.push(entry);
//       } catch (err) {
//         const entry = {
//           target: targetName,
//           status: "failed",
//           error: err.message,
//           message,
//         };
//         results.push(entry);
//         sendingLog.push(entry);
//       }
//     }

//     res.json({
//       total: activeTasks.length,
//       sent: results.filter((r) => r.status === "sent").length,
//       failed: results.filter((r) => r.status === "failed").length,
//       not_found: results.filter((r) => r.status === "not_found").length,
//       results,
//     });
//   } catch (err) {
//     console.error("Send error:", err);
//     res.status(500).json({ error: "Failed to process file: " + err.message });
//   }
// });

// // Live log polling
// app.get("/api/log", (req, res) => {
//   res.json({ log: sendingLog, status: clientStatus });
// });

// // ─── Start ────────────────────────────────────────────────────────────────────
// app.listen(PORT, () => {
//   console.log(`Backend running on http://localhost:${PORT}`);
// });

const express = require("express");
const cors = require("cors");
const multer = require("multer");
const XLSX = require("xlsx");
const qrcode = require("qrcode");
const { Client, LocalAuth } = require("whatsapp-web.js");
const fs = require("fs");

const app = express();
const PORT = 5000;

app.use(cors({ origin: "http://localhost:3000" }));
app.use(express.json());

// Create uploads folder if missing
if (!fs.existsSync("uploads")) {
  fs.mkdirSync("uploads");
}

const upload = multer({ dest: "uploads/" });

// WhatsApp State
let client = null;
let qrCodeData = null;
let clientStatus = "disconnected";
let sendingLog = [];

function initClient() {
  sendingLog = [];
  clientStatus = "connecting";
  qrCodeData = null;

  if (client) {
    try {
      client.destroy();
    } catch (err) {
      console.error("Destroy error:", err);
    }
  }

  client = new Client({
    authStrategy: new LocalAuth({
      dataPath: "./.wwebjs_auth",
    }),
    puppeteer: {
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
      ],
    },
  });

  client.on("qr", async (qr) => {
    console.log("QR received");
    clientStatus = "qr_ready";

    try {
      qrCodeData = await qrcode.toDataURL(qr);
    } catch (err) {
      console.error("QR generation error:", err);
    }
  });

  client.on("authenticated", () => {
    console.log("Authenticated");
    clientStatus = "authenticated";
    qrCodeData = null;
  });

  client.on("ready", async () => {
    console.log("Client ready");
    clientStatus = "ready";
    qrCodeData = null;

    try {
      const chats = await client.getChats();
      console.log(`Loaded ${chats.length} chats`);
    } catch (err) {
      console.error("Failed loading chats:", err);
    }
  });

  client.on("auth_failure", (msg) => {
    console.error("Auth failure:", msg);
    clientStatus = "disconnected";
  });

  client.on("disconnected", (reason) => {
    console.log("Disconnected:", reason);

    clientStatus = "disconnected";
    qrCodeData = null;
    client = null;
  });

  client.initialize().catch((err) => {
    console.error("Init error:", err);

    clientStatus = "disconnected";
    qrCodeData = null;
    client = null;
  });
}

// Status
app.get("/api/status", (req, res) => {
  res.json({
    status: clientStatus,
    qr: qrCodeData,
  });
});

// Connect
app.post("/api/connect", (req, res) => {
  if (
    client &&
    (clientStatus === "ready" ||
      clientStatus === "authenticated" ||
      clientStatus === "connecting")
  ) {
    return res.json({
      message: "Already connected",
      status: clientStatus,
    });
  }

  initClient();

  res.json({
    message: "Connecting...",
    status: clientStatus,
  });
});

// Logout
app.post("/api/logout", async (req, res) => {
  try {
    if (client) {
      await client.logout();
      await client.destroy();
    }
  } catch (err) {
    console.error("Logout error:", err);
  }

  client = null;
  clientStatus = "disconnected";
  qrCodeData = null;

  res.json({
    message: "Logged out",
  });
});

// Send Messages
app.post("/api/send", upload.single("file"), async (req, res) => {
  try {
    if (clientStatus !== "ready") {
      return res.status(400).json({
        error: "WhatsApp is not ready. Scan QR first.",
      });
    }

    if (!client) {
      return res.status(500).json({
        error: "WhatsApp client not initialized.",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        error: "No file uploaded.",
      });
    }

    const workbook = XLSX.readFile(req.file.path);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);

    fs.unlinkSync(req.file.path);

    if (!rows.length) {
      return res.status(400).json({
        error: "Excel file is empty.",
      });
    }

    const required = ["group_name", "message", "status"];

    const headers = Object.keys(rows[0]).map((k) =>
      k.toLowerCase().trim()
    );

    const missing = required.filter(
      (r) => !headers.includes(r)
    );

    if (missing.length) {
      return res.status(400).json({
        error: `Missing columns: ${missing.join(", ")}`,
      });
    }

    const tasks = rows.map((row) => {
      const obj = {};

      Object.entries(row).forEach(([k, v]) => {
        obj[k.toLowerCase().trim()] = v;
      });

      return obj;
    });

    const activeTasks = tasks.filter(
      (t) =>
        String(t.status).toLowerCase().trim() === "active"
    );

    if (!activeTasks.length) {
      return res.status(400).json({
        error: "No active rows found.",
      });
    }

    console.log("Loading chats...");
    const allChats = await client.getChats();

    console.log(`Chats loaded: ${allChats.length}`);

    sendingLog = [];
    const results = [];

    for (const task of activeTasks) {
      const targetName = String(task.group_name).trim();
      const message = String(task.message).trim();

      const chat = allChats.find(
        (c) =>
          c.name &&
          c.name.toLowerCase() === targetName.toLowerCase()
      );

      if (!chat) {
        const entry = {
          target: targetName,
          status: "not_found",
        };

        results.push(entry);
        sendingLog.push(entry);
        continue;
      }

      try {
        await chat.sendMessage(message);

        await new Promise((resolve) =>
          setTimeout(resolve, 1500)
        );

        const entry = {
          target: targetName,
          status: "sent",
        };

        results.push(entry);
        sendingLog.push(entry);

        console.log(`Sent to ${targetName}`);
      } catch (err) {
        const entry = {
          target: targetName,
          status: "failed",
          error: err.message,
        };

        results.push(entry);
        sendingLog.push(entry);

        console.error(
          `Failed sending to ${targetName}:`,
          err.message
        );
      }
    }

    res.json({
      total: activeTasks.length,
      sent: results.filter(
        (r) => r.status === "sent"
      ).length,
      failed: results.filter(
        (r) => r.status === "failed"
      ).length,
      not_found: results.filter(
        (r) => r.status === "not_found"
      ).length,
      results,
    });
  } catch (err) {
    console.error("Send error:", err);

    res.status(500).json({
      error: err.message,
    });
  }
});

// Live Logs
app.get("/api/log", (req, res) => {
  res.json({
    status: clientStatus,
    log: sendingLog,
  });
});

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});