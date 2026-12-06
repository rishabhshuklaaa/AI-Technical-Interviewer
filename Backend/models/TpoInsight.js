import mongoose from 'mongoose';

const tpoInsightSchema = new mongoose.Schema({
    department: { type: String, default: 'all', unique: true },
    paragraph: { type: String, required: true },
    recommendedActions: { type: [String], default: [] },
    generatedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: () => new Date(Date.now() + 24 * 60 * 60 * 1000) },
}, { timestamps: true });

tpoInsightSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const TpoInsight = mongoose.model('TpoInsight', tpoInsightSchema);
export default TpoInsight;
