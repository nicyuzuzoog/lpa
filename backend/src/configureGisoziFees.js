import 'dotenv/config';
import mongoose from 'mongoose';
import config from './config/index.js';
import Branch from './models/Branch.js';
import SchoolClass from './models/SchoolClass.js';
import AcademicYear from './models/AcademicYear.js';
import FeeStructure from './models/FeeStructure.js';

async function run() {
  await mongoose.connect(config.mongoUri);
  const branch = await Branch.findOne({ code: 'GISOZI', status: 'ACTIVE' });
  if (!branch) throw new Error('Active GISOZI branch not found');

  const yearName = process.env.ACADEMIC_YEAR || '2026-2027';
  const year = await AcademicYear.findOne({ branch: branch._id, name: yearName });
  if (!year) throw new Error(`Academic year not found for GISOZI: ${yearName}`);
  const term = process.env.TERM || year.terms.find((item) => item.status === 'ACTIVE')?.name || 'Term 2';
  if (!(year.terms || []).some((item) => item.name === term)) throw new Error(`Term does not exist in ${yearName}: ${term}`);

  const classes = await SchoolClass.find({ branch: branch._id, status: 'ACTIVE' }).select('_id name level').sort({ order: 1 });
  if (!classes.length) throw new Error('No active GISOZI classes found');

  for (const schoolClass of classes) {
    const name = String(schoolClass.name || '').trim().toUpperCase();
    const level = String(schoolClass.level || '').trim().toUpperCase();
    const mealAmount = level === 'NURSERY' || name.startsWith('N')
      ? 0
      : /^P6[AB]$/.test(name)
        ? 60000
        : level === 'PRIMARY' || name.startsWith('P')
          ? 55000
          : 0;

    for (const [feeType, requiredAmount] of [['MEALS', mealAmount], ['TRIP', 25000]]) {
      await FeeStructure.updateOne(
        { branch: branch._id, academicYear: year._id, term, class: schoolClass._id, feeType },
        {
          $set: { requiredAmount, status: 'ACTIVE' },
          $setOnInsert: { branch: branch._id, academicYear: year._id, term, class: schoolClass._id, feeType },
        },
        { upsert: true }
      );
    }
  }

  console.log(`Configured GISOZI meals and trip fees for ${classes.length} classes, ${yearName} ${term}.`);
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error('Could not configure GISOZI fees. Check the database connection, active year, and term settings.');
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
