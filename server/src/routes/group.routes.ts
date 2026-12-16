import { Router } from "express";
import {
  createGroup,
  deleteGroup,
  getGroups,
  updateGroup,
  updateGroupRating,
} from "../controllers/group.controller.js";

const router = Router();

router.get("/", getGroups);
router.post("/", createGroup);
router.patch("/:id", updateGroup);
router.delete("/:id", deleteGroup);
router.patch("/:id/rating", updateGroupRating);

export default router;
