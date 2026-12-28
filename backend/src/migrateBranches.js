import "dotenv/config";
import mongoose from "mongoose";
import config from "./config/index.js";
import Branch from "./models/Branch.js";
import User from "./models/User.js";
import SchoolClass from "./models/SchoolClass.js";
import AcademicYear from "./models/AcademicYear.js";
import Student from "./models/Student.js";
import FeeStructure from "./models/FeeStructure.js";
import FeeItem from "./models/FeeItem.js";
import Payment from "./models/Payment.js";
import PaymentReversal from "./models/PaymentReversal.js";
import UniformItem from "./models/UniformItem.js";
import UniformEntitlement from "./models/UniformEntitlement.js";
import UniformIssuance from "./models/UniformIssuance.js";
import UniformStockTransaction from "./models/UniformStockTransaction.js";
import Notification from "./models/Notification.js";
import AuditLog from "./models/AuditLog.js";
import Setting from "./models/Setting.js";

const GLOBAL_ROLES = ["SUPER_ADMIN", "BIG_BOSS"];

async function dropIndexIfExists(model, indexName) {
  try {
    await model.collection.dropIndex(indexName);
    console.log(`Dropped index ${indexName} on ${model.modelName}`);
  } catch (e) {
    if (e?.codeName === "IndexNotFound" || e?.message?.includes("index not found")) {
      // ignore
    } else {
      console.log(`Skip drop ${indexName} on ${model.modelName}: ${e.message}`);
    }
  }
}

async function run() {
  await mongoose.connect(config.mongoUri);
  console.log("Connected");

  // Clean old single-field unique indexes replaced by branch-aware compound indexes
  await dropIndexIfExists(SchoolClass, "name_1");
  await dropIndexIfExists(AcademicYear, "name_1");
  await dropIndexIfExists(Setting, "key_1");
  await dropIndexIfExists(FeeStructure, "academicYear_1_term_1_class_1_feeType_1");

  // Ensure current schema indexes exist
  await Promise.all([SchoolClass.syncIndexes(), AcademicYear.syncIndexes(), Setting.syncIndexes(), FeeStructure.syncIndexes()]);

  let gisozi = await Branch.findOne({ code: "GISOZI" });
  if (!gisozi) gisozi = await Branch.create({ name: "GISOZI", code: "GISOZI", isMain: true, status: "ACTIVE" });
  else await Branch.updateOne({ _id: gisozi._id }, { $set: { name: "GISOZI", isMain: true, status: "ACTIVE" } });

  let rulindo = await Branch.findOne({ code: "RULINDO" });
  if (!rulindo) rulindo = await Branch.create({ name: "RULINDO", code: "RULINDO", isMain: false, status: "ACTIVE" });
  else await Branch.updateOne({ _id: rulindo._id }, { $set: { name: "RULINDO", isMain: false, status: "ACTIVE" } });

  await Branch.updateMany({ _id: { $ne: gisozi._id } }, { $set: { isMain: false } });

  const branchId = rulindo._id; // existing data belongs to RULINDO
  const models = [SchoolClass, AcademicYear, Student, FeeStructure, FeeItem, Payment, PaymentReversal, UniformItem, UniformEntitlement, UniformIssuance, UniformStockTransaction, Notification, AuditLog, Setting];

  for (const M of models) {
    const r = await M.updateMany({ $or: [{ branch: null }, { branch: { $exists: false } }] }, { $set: { branch: branchId } });
    console.log(`${M.modelName}: ${r.modifiedCount} marked as RULINDO`);
  }

  const r1 = await User.updateMany({ role: { $in: GLOBAL_ROLES }, $or: [{ branch: { $exists: false } }] }, { $set: { branch: null } });
  const r2 = await User.updateMany({ role: { $nin: GLOBAL_ROLES }, $or: [{ branch: null }, { branch: { $exists: false } }] }, { $set: { branch: branchId } });
  console.log(`Users global normalized: ${r1.modifiedCount}, branch users set to RULINDO: ${r2.modifiedCount}`);

  console.log("Done. GISOZI=", gisozi._id.toString(), "RULINDO=", rulindo._id.toString());
  await mongoose.disconnect();
}

run().catch((e) => { console.error(e); process.exit(1); });
