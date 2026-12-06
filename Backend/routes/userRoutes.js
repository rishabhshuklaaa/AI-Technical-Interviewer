import express from "express";
import { registerUser, loginUser, tpoLoginUser, getUserProfile, updateUserProfile } from "../Controllers/userController.js";
import { protect } from "../middleware/authMiddleware.js";

const router =express.Router();

router.post("/register",registerUser);
router.post("/login",loginUser);
router.post("/tpo-login",tpoLoginUser);
router.route("/profile").get(protect,getUserProfile).put(protect,updateUserProfile);

export default router;
