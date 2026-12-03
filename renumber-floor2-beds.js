/**
 * Safe 2-step in-place renumbering script for Floor 2 beds & machines.
 * Preserves all existing PatientSchedule, NurseSchedule, and Machine status/notes.
 *
 * Usage:
 *   node renumber-floor2-beds.js --dry-run   (preview changes without modifying DB)
 *   node renumber-floor2-beds.js             (apply migration)
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const isDryRun = process.argv.includes('--dry-run');

const bedMappings = [
  // Kaliks Room (4 beds)
  { oldCode: 'T28', newCode: 'T24', section: 'KALIKS', position: 1 },
  { oldCode: 'A29', newCode: 'A25', section: 'KALIKS', position: 2 },
  { oldCode: 'T27', newCode: 'T23', section: 'KALIKS', position: 3 },
  { oldCode: 'A30', newCode: 'T26', section: 'KALIKS', position: 4 },

  // Korteks Room (7 beds)
  { oldCode: 'A26', newCode: 'A22', section: 'KORTEKS', position: 1 },
  { oldCode: 'A25', newCode: 'A21', section: 'KORTEKS', position: 2 },
  { oldCode: 'T20', newCode: 'T16', section: 'KORTEKS', position: 3 },
  { oldCode: 'A24', newCode: 'A20', section: 'KORTEKS', position: 4 },
  { oldCode: 'T21', newCode: 'T17', section: 'KORTEKS', position: 5 },
  { oldCode: 'T23', newCode: 'T19', section: 'KORTEKS', position: 6 },
  { oldCode: 'T22', newCode: 'T18', section: 'KORTEKS', position: 7 },

  // Medula Room (12 beds)
  { oldCode: 'T19', newCode: 'T15', section: 'MEDULA', position: 1 },
  { oldCode: 'T18', newCode: 'T14', section: 'MEDULA', position: 2 },
  { oldCode: 'T17', newCode: 'T13', section: 'MEDULA', position: 3 },
  { oldCode: 'T16', newCode: 'T12', section: 'MEDULA', position: 4 },
  { oldCode: 'T15', newCode: 'T11', section: 'MEDULA', position: 5 },
  { oldCode: 'T14', newCode: 'T10', section: 'MEDULA', position: 6 },
  { oldCode: 'T8',  newCode: 'T4',  section: 'MEDULA', position: 7 },
  { oldCode: 'T9',  newCode: 'T5',  section: 'MEDULA', position: 8 },
  { oldCode: 'T10', newCode: 'T6',  section: 'MEDULA', position: 9 },
  { oldCode: 'T11', newCode: 'T7',  section: 'MEDULA', position: 10 },
  { oldCode: 'T12', newCode: 'T8',  section: 'MEDULA', position: 11 },
  { oldCode: 'T13', newCode: 'T9',  section: 'MEDULA', position: 12 },

  // Papila Room (7 beds)
  { oldCode: 'T1',  newCode: 'T1',  section: 'PAPILA', position: 1 },
  { oldCode: 'T7',  newCode: 'T3',  section: 'PAPILA', position: 2 },
  { oldCode: 'T2',  newCode: 'T2',  section: 'PAPILA', position: 3 },
  { oldCode: 'T6',  newCode: 'TU4', section: 'PAPILA', position: 4 },
  { oldCode: 'T3',  newCode: 'TU1', section: 'PAPILA', position: 5 },
  { oldCode: 'T5',  newCode: 'TU3', section: 'PAPILA', position: 6 },
  { oldCode: 'T4',  newCode: 'TU2', section: 'PAPILA', position: 7 },
];

const NEW_ONLY_CODES = ['TU1', 'TU2', 'TU3', 'TU4', 'A20', 'A21', 'A22'];
const OLD_ONLY_CODES = ['T27', 'T28', 'A29', 'A30', 'A26', 'A24'];

async function logCounts(label) {
  const [patients, patientSchedules, nurseSchedules, floor2Beds, floor3Beds, machines, users, queues] =
    await Promise.all([
      prisma.patient.count(),
      prisma.patientSchedule.count(),
      prisma.nurseSchedule.count(),
      prisma.bed.count({ where: { floor: 2 } }),
      prisma.bed.count({ where: { floor: 3 } }),
      prisma.machine.count(),
      prisma.user.count(),
      prisma.queueTicket.count(),
    ]);
  console.log(`\n📊 Data Snapshot (${label}):`);
  console.log(`   Patients: ${patients} | PatientSchedules: ${patientSchedules} | NurseSchedules: ${nurseSchedules}`);
  console.log(`   Floor 2 Beds: ${floor2Beds} | Floor 3 Beds: ${floor3Beds} | Machines: ${machines} | Users: ${users} | Queues: ${queues}`);
  return { patients, patientSchedules, nurseSchedules, floor2Beds, floor3Beds, machines, users, queues };
}

async function main() {
  console.log(`🔄 Starting Floor 2 Bed Renumbering${isDryRun ? ' [DRY RUN]' : ''}...`);
  const beforeCounts = await logCounts('BEFORE');

  const existingFloor2Beds = await prisma.bed.findMany({
    where: { floor: 2 },
    include: { machine: true },
  });

  const existingCodes = new Set(existingFloor2Beds.map((b) => b.bedCode));
  const hasNewOnly = NEW_ONLY_CODES.some((c) => existingCodes.has(c));
  const hasOldOnly = OLD_ONLY_CODES.some((c) => existingCodes.has(c));
  const hasTempCodes = existingFloor2Beds.some((b) => b.bedCode.startsWith('_TEMP_F2_'));

  console.log(`Found ${existingFloor2Beds.length} existing Floor 2 beds in DB.`);

  if (hasNewOnly && !hasOldOnly && !hasTempCodes) {
    console.log('✅ Floor 2 appears to have ALREADY been renumbered (found TU/A20-A22 codes and no legacy T27-A30/A24/A26 codes).');
    console.log('   Skipping rename steps to prevent double-shifting.');
    return;
  }

  // Build snapshot of bed & machine records to migrate
  const plan = [];
  const claimedMachineIds = new Set();
  for (const m of bedMappings) {
    const bed = existingFloor2Beds.find(
      (b) => b.bedCode === m.oldCode || b.bedCode === `_TEMP_F2_${m.newCode}`
    );

    let machine = bed?.machine || null;
    if (!machine && bed) {
      machine = await prisma.machine.findFirst({ where: { bedId: bed.id } });
    }
    if (!machine) {
      const oldMachineCode = `M-${m.oldCode.replace(/\s+/g, '')}`;
      const candidate = await prisma.machine.findFirst({
        where: { machineCode: { in: [oldMachineCode, `_TEMPM_F2_${m.newCode.replace(/\s+/g, '')}`] } },
      });
      if (candidate && !claimedMachineIds.has(candidate.id) && (!candidate.bedId || candidate.bedId === bed?.id)) {
        machine = candidate;
      }
    }
    if (machine) {
      claimedMachineIds.add(machine.id);
    }

    plan.push({ mapping: m, bed, machine });
  }

  // Check for any unclaimed machines whose machineCode would collide with target codes
  const targetMachineCodes = bedMappings.map((m) => `M-${m.newCode.replace(/\s+/g, '')}`);
  const collidingMachines = await prisma.machine.findMany({
    where: {
      machineCode: { in: targetMachineCodes },
      id: { notIn: Array.from(claimedMachineIds) },
    },
  });

  console.log('\n--- Planned Floor 2 Mapping ---');
  for (const item of plan) {
    const { mapping: m, bed, machine } = item;
    const finalMachineCode = `M-${m.newCode.replace(/\s+/g, '')}`;
    const bedStatus = bed ? `RENAME ${bed.bedCode} -> ${m.newCode}` : `CREATE ${m.newCode} (missing in DB)`;
    const machStatus = machine
      ? `RENAME ${machine.machineCode} -> ${finalMachineCode}`
      : `CREATE ${finalMachineCode}`;
    console.log(`  [${m.section.padEnd(7)} #${String(m.position).padStart(2)}] ${bedStatus.padEnd(32)} | Machine: ${machStatus}`);
  }

  if (isDryRun) {
    console.log('\n🧪 Dry run finished. No changes were written to the database.');
    return;
  }

  // Step 1: Assign temporary codes to avoid @unique collisions
  console.log('\n--- Step 1: Assigning temporary codes ---');
  for (const cm of collidingMachines) {
    const parkedCode = `${cm.machineCode}_OLD_${cm.id.slice(-4)}`;
    await prisma.machine.update({
      where: { id: cm.id },
      data: { machineCode: parkedCode },
    });
    console.log(`  Parked unclaimed colliding machine: ${cm.machineCode} -> ${parkedCode}`);
  }
  for (const item of plan) {
    const { mapping: m, bed, machine } = item;
    const tempCode = `_TEMP_F2_${m.newCode}`;
    const tempMachineCode = `_TEMPM_F2_${m.newCode.replace(/\s+/g, '')}`;

    if (bed && bed.bedCode !== tempCode) {
      await prisma.bed.update({
        where: { id: bed.id },
        data: {
          bedCode: tempCode,
          section: m.section,
          position: m.position,
        },
      });
      console.log(`  Bed: ${bed.bedCode} -> ${tempCode}`);
    }

    if (machine && machine.machineCode !== tempMachineCode) {
      await prisma.machine.update({
        where: { id: machine.id },
        data: { machineCode: tempMachineCode },
      });
      console.log(`  Machine: ${machine.machineCode} -> ${tempMachineCode}`);
    }
  }

  // Step 2: Assign final codes (or create missing beds)
  console.log('\n--- Step 2: Assigning final codes ---');
  for (const item of plan) {
    const { mapping: m, bed, machine } = item;
    const tempCode = `_TEMP_F2_${m.newCode}`;
    const finalMachineCode = `M-${m.newCode.replace(/\s+/g, '')}`;

    let finalBedId = bed?.id || null;

    if (bed) {
      await prisma.bed.update({
        where: { id: bed.id },
        data: {
          bedCode: m.newCode,
          section: m.section,
          position: m.position,
        },
      });
      console.log(`  Bed: ${tempCode} -> ${m.newCode} ✅`);
    } else {
      const existingTarget = await prisma.bed.findUnique({ where: { bedCode: m.newCode } });
      if (existingTarget) {
        finalBedId = existingTarget.id;
        await prisma.bed.update({
          where: { id: existingTarget.id },
          data: { floor: 2, section: m.section, position: m.position },
        });
        console.log(`  Bed already exists: ${m.newCode} (updated metadata) ✅`);
      } else {
        const created = await prisma.bed.create({
          data: {
            bedCode: m.newCode,
            floor: 2,
            section: m.section,
            position: m.position,
            status: 'AVAILABLE',
          },
        });
        finalBedId = created.id;
        console.log(`  Created missing bed: ${m.newCode} ✅`);
      }
    }

    if (machine) {
      await prisma.machine.update({
        where: { id: machine.id },
        data: {
          machineCode: finalMachineCode,
          floor: 2,
          bedId: finalBedId,
        },
      });
      console.log(`  Machine: -> ${finalMachineCode} ✅`);
    } else if (finalBedId) {
      const existingMachine = await prisma.machine.findUnique({ where: { machineCode: finalMachineCode } });
      if (existingMachine) {
        await prisma.machine.update({
          where: { id: existingMachine.id },
          data: { bedId: finalBedId, floor: 2 },
        });
        console.log(`  Linked existing machine ${finalMachineCode} -> ${m.newCode} ✅`);
      } else {
        await prisma.machine.create({
          data: {
            machineCode: finalMachineCode,
            floor: 2,
            status: 'AVAILABLE',
            bedId: finalBedId,
          },
        });
        console.log(`  Created & linked machine ${finalMachineCode} -> ${m.newCode} ✅`);
      }
    }
  }

  // Step 3: Verification
  console.log('\n--- Step 3: Final Floor 2 Verification ---');
  const finalBeds = await prisma.bed.findMany({
    where: { floor: 2 },
    include: { machine: true },
    orderBy: [{ section: 'asc' }, { position: 'asc' }],
  });

  console.log(`Total Floor 2 beds in database: ${finalBeds.length}`);
  finalBeds.forEach((b) => {
    console.log(
      `  ${b.bedCode.padEnd(6)} | Section: ${b.section.padEnd(7)} | Pos: ${String(b.position).padStart(2)} | Machine: ${b.machine ? b.machine.machineCode : 'None'}`
    );
  });

  const afterCounts = await logCounts('AFTER');
  const intact =
    beforeCounts.patients === afterCounts.patients &&
    beforeCounts.patientSchedules === afterCounts.patientSchedules &&
    beforeCounts.nurseSchedules === afterCounts.nurseSchedules &&
    beforeCounts.floor3Beds === afterCounts.floor3Beds &&
    beforeCounts.users === afterCounts.users &&
    beforeCounts.queues === afterCounts.queues;
  console.log(intact ? '\n🛡️  Integrity check PASSED: zero existing records lost!' : '\n⚠️  WARNING: Row count mismatch detected — please inspect!');

  console.log('\n✅ Floor 2 renumbering complete!');
}

main()
  .catch((err) => {
    console.error('❌ Renumbering failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
