import { Router } from "express";
import { authenticate, authorizeRoles } from "../middleware/auth.js";
import { handleCreateService, handleListServices, handleUpdateService } from "../controllers/serviceController.js";

const router = Router();

router.use(authenticate);

router.get("/", handleListServices);
router.post("/", authorizeRoles("super_admin", "admin"), handleCreateService);
router.patch("/:id", authorizeRoles("super_admin", "admin"), handleUpdateService);

export default router;
