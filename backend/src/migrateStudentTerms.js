import "dotenv/config";
import mongoose from "mongoose";
import config from "./config/index.js";
import AcademicYear from "./models/AcademicYear.js";
import Student from "./models/Student.js";

async function run() {
  const yearName = process.env.ACADEMIC_YEAR || "2026-2027";
  const fromTerm = process.env.FROM_TERM || "Term 1";
  const toTerm = process.env.TO_TERM || ""; // empty = whole-year
  await mongoose.connect(config.mongoUri);
  const year = await AcademicYear.findOne({ name: yearName });
  if (!year) throw new Error(`Academic year not found: ${yearName}`);
  const filter = { academicYear: year._id, ...(fromTerm ? { term: fromTerm } : {}) };
  const r = await Student.updateMany(filter, { $set: { term: toTerm } });
  console.log(`Updated ${r.modifiedCount} students in ${yearName} from term '${fromTerm}' to '${toTerm || "(whole year)"}'`);
  await mongoose.disconnect();
}
run().catch((e)=>{ console.error(e); process.exit(1); });
