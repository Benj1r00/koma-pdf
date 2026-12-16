import { Router } from "express";
import {
  acknowledgeUpdates,
  cancelPdfDownloadJob,
  checkMangaUpdates,
  createPdfDownloadJob,
  deleteManga,
  downloadJobFile,
  downloadMangaPdf,
  getMangaById,
  getMangaCover,
  getMangas,
  openLibraryFolder,
  parseManga,
  streamDownloadJobEvents,
  updateMangaRating,
} from "../controllers/manga.controller.js";

const router = Router();

router.get("/", getMangas);
router.post("/parse", parseManga);
router.post("/check-updates", checkMangaUpdates);
router.post("/open-folder", openLibraryFolder);
router.get("/download-jobs/:jobId/events", streamDownloadJobEvents);
router.get("/download-jobs/:jobId/file", downloadJobFile);
router.post("/download-jobs/:jobId/cancel", cancelPdfDownloadJob);
router.get("/:id", getMangaById);
router.get("/:id/cover", getMangaCover);
router.post("/:id/seen", acknowledgeUpdates);
router.patch("/:id/rating", updateMangaRating);
router.delete("/:id", deleteManga);
router.post("/:id/download", downloadMangaPdf);
router.post("/:id/download-jobs", createPdfDownloadJob);

export default router;
