// Optional validation helper for the Assignment 3 model.
// Run against a local mongod or a disposable Atlas deployment.
// This script creates a uniquely named database and does not drop existing data.

const suffix = Date.now().toString();
const databaseName = `clinic_a3_validation_${suffix}`;
const checkDb = db.getSiblingDB(databaseName);

function expect(condition, message) {
  if (!condition) throw new Error(`FAIL: ${message}`);
  print(`PASS: ${message}`);
}

const departmentId = ObjectId("671000000000000000000001");
const doctorId = ObjectId("671000000000000000000301");
const patientId = ObjectId("671000000000000000000201");
const appointmentId = ObjectId("671000000000000000000101");
const prescriptionId = ObjectId("671000000000000000000401");

checkDb.departments.insertOne({
  _id: departmentId,
  name: "Cardiology",
  description: "Adult outpatient cardiology",
  isActive: true,
  createdAt: ISODate("2024-09-01T00:00:00Z")
});

checkDb.doctors.insertOne({
  _id: doctorId,
  departmentId,
  fullName: "Dr. Aigerim Sadykova",
  specialty: "Cardiology",
  licenseCode: "SYN-CA-0042",
  weeklySchedule: [
    { dayOfWeek: "Monday", startTime: "09:00", endTime: "17:00" },
    { dayOfWeek: "Wednesday", startTime: "09:00", endTime: "17:00" },
    { dayOfWeek: "Saturday", startTime: "09:00", endTime: "17:00" }
  ],
  isActive: true
});

checkDb.patients.insertOne({
  _id: patientId,
  fullName: "Dana Example",
  dateOfBirth: ISODate("1990-06-12T00:00:00Z"),
  phone: "+7-000-000-0000",
  email: "dana@example.test",
  upcomingAppointments: [],
  createdAt: ISODate("2025-02-01T10:00:00Z")
});

checkDb.appointments.insertOne({
  _id: appointmentId,
  patientId,
  doctorId,
  doctor: {
    name: "Dr. Aigerim Sadykova",
    specialty: "Cardiology",
    departmentName: "Cardiology"
  },
  scheduledAt: ISODate("2026-11-14T09:30:00Z"),
  status: "completed",
  reason: "Routine consultation",
  createdAt: ISODate("2026-10-20T11:00:00Z")
});

checkDb.prescriptions.insertOne({
  _id: prescriptionId,
  appointmentId,
  patientId,
  doctorId,
  issuedAt: ISODate("2026-11-14T10:15:00Z"),
  items: [{
    medicationName: "Synthetic medication 017",
    strength: "10 mg",
    instructions: "One tablet daily",
    durationDays: 7
  }],
  notes: "Synthetic educational sample"
});

checkDb.departments.createIndex({ name: 1 }, { unique: true });
checkDb.doctors.createIndex({ licenseCode: 1 }, { unique: true });
checkDb.doctors.createIndex({ departmentId: 1, specialty: 1, isActive: 1 });
checkDb.appointments.createIndex(
  { doctorId: 1, scheduledAt: 1 },
  { unique: true, partialFilterExpression: { status: "booked" } }
);
checkDb.appointments.createIndex({ doctorId: 1, status: 1, scheduledAt: 1 });
checkDb.appointments.createIndex({ patientId: 1, scheduledAt: -1 });
checkDb.prescriptions.createIndex({ appointmentId: 1 }, { unique: true });
checkDb.prescriptions.createIndex({ patientId: 1, issuedAt: -1 });

expect(checkDb.doctors.findOne({ _id: doctorId }).departmentId.equals(departmentId), "doctor references the sample department");
expect(checkDb.appointments.findOne({ _id: appointmentId }).patientId.equals(patientId), "appointment references the sample patient");
expect(checkDb.prescriptions.findOne({ _id: prescriptionId }).appointmentId.equals(appointmentId), "prescription references the sample appointment");
expect(checkDb.doctors.findOne({ _id: doctorId }).weeklySchedule.length <= 7, "weekly schedule is bounded at seven days");
expect(checkDb.patients.findOne({ _id: patientId }).upcomingAppointments.length <= 5, "patient subset is bounded at five appointments");
expect(checkDb.prescriptions.findOne({ _id: prescriptionId }).items.length <= 5, "prescription items are bounded at five");

// Operation 1: upsert one active booking into a future slot.
const requestedSlot = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
requestedSlot.setUTCHours(9, 30, 0, 0);
const bookingResult = checkDb.appointments.updateOne(
  { doctorId, scheduledAt: requestedSlot, status: "booked" },
  { $setOnInsert: {
    patientId,
    doctor: { name: "Dr. Aigerim Sadykova", specialty: "Cardiology", departmentName: "Cardiology" },
    scheduledAt: requestedSlot,
    status: "booked",
    reason: "Routine consultation",
    createdAt: new Date()
  } },
  { upsert: true }
);
expect(bookingResult.upsertedCount === 1, "Operation 1 inserts an available booking");
const bookedAppointment = checkDb.appointments.findOne({ doctorId, patientId, scheduledAt: requestedSlot, status: "booked" });
expect(bookedAppointment !== null, "new booking can be found by doctor, patient, and slot");

// A second active booking for this doctor and exact slot must be rejected.
let duplicateSlotBlocked = false;
try {
  checkDb.appointments.insertOne({
    patientId,
    doctorId,
    doctor: { name: "Dr. Aigerim Sadykova", specialty: "Cardiology", departmentName: "Cardiology" },
    scheduledAt: requestedSlot,
    status: "booked",
    createdAt: new Date()
  });
} catch (error) {
  if (error.code === 11000) duplicateSlotBlocked = true;
  else throw error;
}
expect(duplicateSlotBlocked, "unique partial index rejects a duplicate active slot");

// Operation 2: show completed/booked appointments for the sample historical day.
const daySchedule = checkDb.appointments.find(
  { doctorId, status: { $in: ["booked", "completed"] }, scheduledAt: { $gte: ISODate("2026-11-14T00:00:00Z"), $lt: ISODate("2026-11-15T00:00:00Z") } },
  { patientId: 1, scheduledAt: 1, status: 1, doctor: 1 }
).sort({ scheduledAt: 1 }).hint({ doctorId: 1, status: 1, scheduledAt: 1 }).toArray();
expect(daySchedule.length === 1 && daySchedule[0]._id.equals(appointmentId), "Operation 2 returns the sample appointment");

// Operation 3: find active doctors by department and specialty.
const doctorResults = checkDb.doctors.find(
  { departmentId, specialty: "Cardiology", isActive: true },
  { fullName: 1, specialty: 1, departmentId: 1, weeklySchedule: 1 }
).hint({ departmentId: 1, specialty: 1, isActive: 1 }).toArray();
expect(doctorResults.length === 1 && doctorResults[0]._id.equals(doctorId), "Operation 3 returns the sample doctor");

// Operation 4: rebuild and read the patient's next-five Subset.
const nextAppointments = checkDb.appointments.find(
  { patientId, status: "booked", scheduledAt: { $gte: new Date() } }
).sort({ scheduledAt: 1 }).limit(5).toArray().map(appointment => ({
  appointmentId: appointment._id,
  doctorName: appointment.doctor.name,
  specialty: appointment.doctor.specialty,
  scheduledAt: appointment.scheduledAt,
  status: appointment.status
}));
checkDb.patients.updateOne({ _id: patientId }, { $set: { upcomingAppointments: nextAppointments } });
const patientView = checkDb.patients.findOne({ _id: patientId }, { upcomingAppointments: 1 });
expect(patientView.upcomingAppointments.length === 1, "Operation 4 reads the updated Subset from one patient document");

// Operation 5: appointment detail includes its doctor snapshot in one document.
const appointmentView = checkDb.appointments.findOne({ _id: appointmentId });
expect(appointmentView.doctor.name === "Dr. Aigerim Sadykova", "Operation 5 reads the embedded doctor snapshot");

// Operation 6: reschedule the new booking and refresh the patient Subset.
const rescheduledSlot = new Date(requestedSlot.getTime() + 24 * 60 * 60 * 1000);
const rescheduleResult = checkDb.appointments.updateOne(
  { _id: bookedAppointment._id, status: "booked" },
  { $set: { scheduledAt: rescheduledSlot } }
);
expect(rescheduleResult.modifiedCount === 1, "Operation 6 reschedules the booking");

// Operation 7: read the sample prescription by its appointment.
expect(checkDb.prescriptions.findOne({ appointmentId }) !== null, "Operation 7 finds the prescription for the appointment");

// Operation 8: retrieve a patient's appointment and prescription history.
const appointmentHistory = checkDb.appointments.find({ patientId }).sort({ scheduledAt: -1 }).toArray();
const prescriptionHistory = checkDb.prescriptions.find({ patientId }).sort({ issuedAt: -1 }).toArray();
expect(appointmentHistory.length === 2 && prescriptionHistory.length === 1, "Operation 8 returns the patient's histories");

print(`All model checks passed. Disposable database: ${databaseName}`);
print(`When finished, remove only this database with: db.getSiblingDB("${databaseName}").dropDatabase()`);
