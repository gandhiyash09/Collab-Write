const path = require("path");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const setupSocketHandlers = require("./socketHandler");
const executionService = require("../execution-engine/executionHandler");

process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
  process.exit(1);
});

const app = express();
const server = http.createServer(app);

app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "client")));

app.post("/execute", async (req, res) => {
  const code = req.body?.code;
  const language = req.body?.language || "javascript";

  if (typeof code !== "string" || !code.trim()) {
    console.warn(
      "Execute endpoint rejected: Code payload must be a nonempty string.",
    );
    return res.status(400).json({ error: "Code must be a nonempty string." });
  }

  if (!["javascript", "python", "cpp", "c", "java"].includes(language)) {
    console.warn(
      `Execute endpoint rejected: Unsupported language requested (${language}).`,
    );
    return res.status(400).json({ error: "Unsupported language." });
  }

  try {
    const result = await executionService.runCode(language, code);
    const outputLines = [];

    if (result.stdout) {
      outputLines.push(result.stdout);
    }

    if (result.stderr) {
      outputLines.push(result.stderr);
    }

    const output = outputLines.length ? outputLines.join("\n") : "<no output>";

    if (result.error) {
      console.warn(`Execution completed with errors for language: ${language}`);
      return res.status(500).json({ output });
    }

    res.json({ output });
  } catch (error) {
    console.error(`Execution service failure for language ${language}:`, error);
    res.status(500).json({ error: error.message || "Execution failed." });
  }
});

const io = new Server(server, {
  cors: { origin: "*" },
});

setupSocketHandlers(io);

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
