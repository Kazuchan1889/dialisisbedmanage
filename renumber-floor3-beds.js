/**
 * Safe 2-step in-place renumbering script for Floor 3 beds & machines (31..43 -> 27..39).
 * Preserves all existing PatientSchedule, NurseSchedule, and Machine status/notes.
 *
 * Usage:
 *   node renumber-floor3-beds.js --dry-run   (preview changes without modifying DB)
 *   node renumber-floor3-beds.js             (apply migration)
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const isDryRun = process.argv.includes('--dry-run');

const bedMappings = [
  // Papila Room (6 beds)
  { oldCodes: ['B33'], newCode: 'B29', section: 'PAPILA', position: 1 },
  { oldCodes: ['B34'], newCode: 'B30', section: 'PAPILA', position: 2 },
  { oldCodes: ['B32'], newCode: 'B28', section: 'PAPILA', position: 3 },
  { oldCodes: ['B35'], newCode: 'B31', section: 'PAPILA', position: 4 },
  { oldCodes: ['B31'], newCode: 'B27', section: 'PAPILA', position: 5 },
  { oldCodes: ['T36', 'B36'], newCode: 'B32', section: 'PAPILA', position: 6 },

  // Medula Room (4 beds)
  { oldCodes: ['T38'], newCode: 'T34', section: 'MEDULA', position: 1 },
  { oldCodes: ['T39'], newCode: 'T35', section: 'MEDULA', position: 2 },
  { oldCodes: ['T37'], newCode: 'T33', section: 'MEDULA', position: 3 },
  { oldCodes: ['A40'], newCode: 'A36', section: 'MEDULA', position: 4 },

  // Korteks Room (3 beds)
  { oldCodes: ['T B43', 'TB43', 'TB 43'], newCode: 'BB39', section: 'KORTEKS', position: 1 },
  { oldCodes: ['B B42', 'BB42', 'BB 42'], newCode: 'BB38', section: 'KORTEKS', position: 2 },
  { oldCodes: ['A B41', 'AB41', 'AB 41'], newCode: 'AB37', section: 'KORTEKS', position: 3 },
];

const NEW_ONLY_CODES = ['B27', 'B28', 'B29', 'B30', 'T33', 'T34', 'T35', 'A36', 'AB37', 'BB38', 'BB39'];
const OLD_ONLY_CODES = ['B33', 'B34', 'B35', 'T36', 'B36', 'T37', 'T38', 'T39', 'A40', 'A B41', 'AB41', 'B B42', 'BB42', 'T B43', 'TB43'];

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
  console.log(`🔄 Starting Floor 3 Bed Renumbering (31..43 -> 27..39)${isDryRun ? ' [DRY RUN]' : ''}...`);
  const beforeCounts = await logCounts('BEFORE');

  const existingFloor3Beds = await prisma.bed.findMany({
    where: { floor: 3 },
    include: { machine: true },
  });

  const existingCodes = new Set(existingFloor3Beds.map((b) => b.bedCode));
  const hasNewOnly = NEW_ONLY_CODES.some((c) => existingCodes.has(c));
  const hasOldOnly = OLD_ONLY_CODES.some((c) => existingCodes.has(c));
  const hasTempCodes = existingFloor3Beds.some((b) => b.bedCode.startsWith('_TEMP_F3_'));

  console.log(`Found ${existingFloor3Beds.length} existing Floor 3 beds in DB.`);

  if (hasNewOnly && !hasOldOnly && !hasTempCodes) {
    console.log('✅ Floor 3 appears to have ALREADY been renumbered (found 27-39 codes and no legacy 33-43 codes).');
    console.log('   Skipping rename steps to prevent double-shifting.');
    return;
  }

  // Build snapshot of bed & machine records to migrate
  const plan = [];
  const claimedBedIds = new Set();
  const claimedMachineIds = new Set();

  for (const m of bedMappings) {
    const tempCode = `_TEMP_F3_${m.newCode}`;
    const bed = existingFloor3Beds.find(
      (b) => !claimedBedIds.has(b.id) && (m.oldCodes.includes(b.bedCode) || b.bedCode === tempCode)
    );
    if (bed) {
      claimedBedIds.add(bed.id);
    }

    let machine = bed?.machine || null;
    if (!machine && bed) {
      machine = await prisma.machine.findFirst({ where: { bedId: bed.id } });
    }
    if (!machine) {
      const candidateMachineCodes = [
        ...m.oldCodes.flatMap((c) => [`M-${c.replace(/\s+/g, '')}`, `M-${c}`]),
        `_TEMPM_F3_${m.newCode.replace(/\s+/g, '')}`,
      ];
      const candidate = await prisma.machine.findFirst({
        where: { machineCode: { in: candidateMachineCodes } },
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

  console.log('\n--- Planned Floor 3 Mapping ---');
  for (const item of plan) {
    const { mapping: m, bed, machine } = item;
    const finalMachineCode = `M-${m.newCode.replace(/\s+/g, '')}`;
    const bedStatus = bed ? `RENAME ${bed.bedCode} -> ${m.newCode}` : `CREATE ${m.newCode} (missing in DB)`;
    const machStatus = machine
      ? `RENAME ${machine.machineCode} -> ${finalMachineCode}`
      : `CREATE ${finalMachineCode}`;
    console.log(`  [${m.section.padEnd(7)} #${String(m.position).padStart(2)}] ${bedStatus.padEnd(32)} | Machine: ${machStatus}`);
  }
  if (collidingMachines.length > 0) {
    console.log(`  Note: ${collidingMachines.length} unclaimed colliding machine(s) will be parked safely.`);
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
    const tempCode = `_TEMP_F3_${m.newCode}`;
    const tempMachineCode = `_TEMPM_F3_${m.newCode.replace(/\s+/g, '')}`;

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
    const tempCode = `_TEMP_F3_${m.newCode}`;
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
          data: { floor: 3, section: m.section, position: m.position },
        });
        console.log(`  Bed already exists: ${m.newCode} (updated metadata) ✅`);
      } else {
        const created = await prisma.bed.create({
          data: {
            bedCode: m.newCode,
            floor: 3,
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
          floor: 3,
          bedId: finalBedId,
        },
      });
      console.log(`  Machine: -> ${finalMachineCode} ✅`);
    } else if (finalBedId) {
      const existingMachine = await prisma.machine.findUnique({ where: { machineCode: finalMachineCode } });
      if (existingMachine) {
        await prisma.machine.update({
          where: { id: existingMachine.id },
          data: { bedId: finalBedId, floor: 3 },
        });
        console.log(`  Linked existing machine ${finalMachineCode} -> ${m.newCode} ✅`);
      } else {
        await prisma.machine.create({
          data: {
            machineCode: finalMachineCode,
            floor: 3,
            status: 'AVAILABLE',
            bedId: finalBedId,
          },
        });
        console.log(`  Created & linked machine ${finalMachineCode} -> ${m.newCode} ✅`);
      }
    }
  }

  // Step 3: Verification
  console.log('\n--- Step 3: Final Floor 3 Verification ---');
  const finalBeds = await prisma.bed.findMany({
    where: { floor: 3 },
    include: { machine: true },
    orderBy: [{ section: 'asc' }, { position: 'asc' }],
  });

  console.log(`Total Floor 3 beds in database: ${finalBeds.length}`);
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
    beforeCounts.floor2Beds === afterCounts.floor2Beds &&
    beforeCounts.floor3Beds === afterCounts.floor3Beds &&
    beforeCounts.users === afterCounts.users &&
    beforeCounts.queues === afterCounts.queues;
  console.log(intact ? '\n🛡️  Integrity check PASSED: zero existing records lost!' : '\n⚠️  WARNING: Row count mismatch detected — please inspect!');

  console.log('\n✅ Floor 3 renumbering complete!');
}

main()
  .catch((err) => {
    console.error('❌ Renumbering failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
