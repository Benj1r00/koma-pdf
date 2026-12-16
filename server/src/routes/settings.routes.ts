import { Router } from "express";
import {
  clearCache,
  getSettings,
  launchLoginBrowser,
  patchSettings,
} from "../controllers/settings.controller.js";

const router = Router();

router.get("/", getSettings);
router.patch("/", patchSettings);
router.post("/clear-cache", clearCache);
router.post("/login-browser", launchLoginBrowser);

export default router;
