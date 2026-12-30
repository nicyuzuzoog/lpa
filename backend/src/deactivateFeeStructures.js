import "dotenv/config";
import mongoose from "mongoose";
import config from "./config/index.js";
import AcademicYear from "./models/AcademicYear.js";
import FeeStructure from "./models/FeeStructure.js";

async function run() {
  const yearName = process.env.ACADEMIC_YEAR || "2026-2027";
  const term = process.env.TERM || "Term 2";
  const feeType = process.env.FEE_TYPE || "UNIFORM"; // or MATERIALS
  await mongoose.connect(config.mongoUri);
  const year = await AcademicYear.findOne({ name: yearName });
  if (!year) throw new Error(`Academic year not found: ${yearName}`);
  const r = await FeeStructure.updateMany(
    { academicYear: year._id, term, feeType, status: "ACTIVE" },
    { $set: { status: "INACTIVE" } }
  );
  console.log(`Deactivated ${r.modifiedCount} fee structures for ${yearName} ${term} ${feeType}`);
  await mongoose.disconnect();
}
run().catch((e)=>{ console.error(e); process.exit(1); });
