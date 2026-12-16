import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import groupRoutes from "./routes/group.routes.js";
import mangaRoutes from "./routes/manga.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import statsRoutes from "./routes/stats.routes.js";
import type { HttpError } from "./types/manga.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__dirname, "../..", "client/dist");
const clientIndexFile = path.join(clientDistDir, "index.html");

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(
  cors({
    exposedHeaders: ["Content-Disposition"],
  }),
);
app.use(express.json());

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

app.use("/api/manga", mangaRoutes);
app.use("/api/groups", groupRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/settings", settingsRoutes);

if (fs.existsSync(clientIndexFile)) {
  app.use(express.static(clientDistDir));

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method === "GET" && !req.path.startsWith("/api")) {
      res.sendFile(clientIndexFile);
      return;
    }
    next();
  });
}

// 404
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Маршрут не знайдено" });
});

// Централізована обробка помилок
app.use((err: HttpError, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.status || 500;
  res.status(status).json({ error: err.message || "Внутрішня помилка сервера" });
});

app.listen(PORT, () => {
  console.log(`Сервер запущено на http://localhost:${PORT}`);
});
