import { Router } from "express";
import { getStats, setLibraryFolder } from "../controllers/stats.controller.js";

const router = Router();

router.get("/", getStats);
router.put("/library-folder", setLibraryFolder);

export default router;
