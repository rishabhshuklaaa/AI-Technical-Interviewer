import multer from "multer"; // Used for handling file uploads
import path from "path";
import fs from "fs";

const uploadDirectory = path.resolve(process.cwd(), "uploads");
fs.mkdirSync(uploadDirectory, { recursive: true });

// Handle file storage and naming
const storage = multer.diskStorage({
    destination(req, file, cb) {
        cb(null, uploadDirectory);
    },
    filename(req, file, cb) {
        const ext=path.extname(file.originalname);
        
        const sessionId=String(req.params.id || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '');
        cb(null, `${sessionId}-${Date.now()}${ext}`);
    },
}); 

// Filter to allow only audio files
const fileFilter = (req, file, cb) => {
    if (file.mimetype.startsWith("audio/")) {
        cb(null, true);
    } else {
        cb(new Error("Not an audio file"), false);
    }
};


const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: { fileSize: 1024 * 1024 * 10 },
});


const uploadSingleAudio = upload.single("audioFile");
export { uploadSingleAudio };
