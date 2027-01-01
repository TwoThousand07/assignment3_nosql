# Assignment 3. Data Modeling: How to Think in Documents

## Clinic Appointment System

**Team members:** Yerzhan Aitimov, Alisher Ospanov, Bekarys Zharylgassyn
**Group:** SE-2526
**Topic:** 4 — Clinic appointment system (synthetic data)

<!-- pagebreak -->

## Step 1. Application workload

### Application overview

The clinic appointment system lets patients find doctors and book, reschedule, or cancel appointments. Doctors use the system to review their upcoming schedules and the patient and appointment information needed for each visit. Clinic staff maintain departments, doctor profiles, and appointment availability, while authorized staff record prescriptions after consultations. The system prioritizes preventing lost or conflicting bookings and making current schedules and appointment details quick to access.

### Data volume estimates

These are planning estimates for a synthetic, medium-sized outpatient clinic network, not real clinic statistics. “Today” is the starting dataset; the one-year count includes records expected during the next 12 months. Completed and cancelled appointments are retained as history. Profiles remain stored when a doctor or patient becomes inactive.

| Entity | Today | After 1 year | Approx. BSON size / document | Rationale |
|---|---:|---:|---:|---|
| Departments | 8 | 8 | 1 KB | Eight established departments; no new department is planned. |
| Doctors | 60 | 66 | 2 KB | About 7–8 doctors per department today, plus six hires. Each has a concise profile, department reference, and bounded weekly schedule. |
| Patients | 20,000 | 28,000 | 1.5 KB | About 8,000 new registrations; histories are stored separately, not as growing arrays. |
| Appointments | 40,000 | 160,000 | 1.2 KB | 40,000 starting records plus 120,000 new records (about 330/day across the network). |
| Prescriptions | 18,000 | 72,000 | 1.5 KB | 18,000 existing records plus about 54,000 new records, assuming 45% of new appointments produce one prescription record. Each prescription may contain several medication items. |

Sizes are approximate BSON payload sizes before indexes and storage-engine overhead. They assume short strings, dates, identifiers, and small bounded arrays. Actual sizes should be recalculated after the fields are finalized.

<!-- pagebreak -->

### Ranked operations

Frequencies are estimates for the whole network. Interactive rates are peak rates; daily figures are approximate totals. Rank reflects business impact and cost of failure, not frequency alone.

| Rank | Operation | Type | Frequency | Requirement |
|---:|---|---|---|---|
| 1 | Book an available appointment slot | Write | 1–2/s peak | Durable booking; never assign one doctor and time slot to two active appointments. |
| 2 | View a doctor's appointments for a selected day | Read | 8–15/s peak | Under 100 ms when possible; show current booking status and a fresh list for the selected day. |
| 3 | Find active doctors by department and specialty | Read | 3–8/s peak | Under 200 ms when possible; return current active doctor profiles. |
| 4 | View a patient's upcoming appointments | Read | 4–10/s peak | Under 150 ms when possible; reflect new, rescheduled, and cancelled bookings promptly. |
| 5 | View appointment details with doctor and department | Read | 8–15/s peak | Under 100 ms when possible; show the doctor details captured for that appointment. |
| 6 | Reschedule or cancel an appointment | Write | 1–3/s peak | Durable change, reflected promptly in both patient and doctor views. |
| 7 | Record a prescription after a consultation | Write | 100–200/day | Durable write linked to the correct appointment, patient, and doctor. |
| 8 | View a patient's appointment and prescription history | Read | 100–300/day | Complete history; under 1 second is acceptable for this less frequent operation. |

<!-- pagebreak -->

## Step 2. Entities and relationships

### Conceptual ERD

![Entity relationship diagram](erd.png)

The domain has five entities. A department has about 5–12 doctors, and every doctor belongs to one department. A doctor conducts many appointments (roughly 5–8 per working day); every appointment has exactly one doctor. A patient has about 1–6 appointments per year; every appointment belongs to exactly one patient. Patients and doctors therefore have a many-to-many relationship through appointments. An appointment produces zero or one prescription record; a prescription belongs to exactly one appointment and contains 1–5 medication items.

### Embed or reference decisions

- **Department–doctor:** Doctor lists are often shown with a department context, but the full department record is not needed on every doctor read. Doctors are explicitly searched by department (Operation 3). Department and doctor profiles change independently, though both change infrequently. Therefore each doctor references one department through `departmentId`; only the department name needed on an appointment screen is copied into the appointment snapshot.
- **Doctor–appointment:** A doctor's schedule and appointment details commonly need doctor context together (Operations 2 and 5). Appointments are queried by doctor and date and grow continuously. Each booking or reschedule is written independently of the doctor profile. Therefore appointments reference the doctor through `doctorId`; the appointment embeds only the doctor's frequently displayed name, specialty, and department name using Extended Reference.
- **Patient–appointment:** The patient screen frequently reads the patient together with a short upcoming list (Operation 4), while full history is queried separately (Operation 8). Appointment records grow without bound and are created or changed independently of the patient profile. Therefore appointments reference the patient through `patientId`, and the patient embeds only a Subset of the next five booked appointment summaries.
- **Appointment–prescription:** Prescription details are sometimes viewed with an appointment, but the common history operation queries prescriptions by patient and issue date (Operation 8). A prescription is created after the appointment and may be corrected independently. Therefore a prescription stays in its own collection and references its appointment with a unique `appointmentId`; its 1–5 medication items remain a bounded array.

### Collection relationship diagram

![Collection relationship diagram](crd.png)

The CRD uses five collections: `departments`, `doctors`, `patients`, `appointments`, and `prescriptions`. Arrows marked **ref** show stored IDs; green embedded boxes show bounded data copied into a parent document. `appointments.doctor` is a small Extended Reference snapshot; `patients.upcomingAppointments` is a Subset capped at five. Full appointment and prescription histories stay in their own collections.

<!-- pagebreak -->

## Step 3. Collection schemas

`ObjectId` fields are required identifiers or references. Dates use BSON `Date` in MongoDB and ISO-8601 strings in the JSON samples. The example status set is `booked`, `completed`, or `cancelled`.

| Collection | Field | BSON type | Required and allowed values |
|---|---|---|---|
| departments | `_id` | ObjectId | Required; generated identifier. |
| departments | `name` | String | Required; 3–80 characters; unique. |
| departments | `description` | String | Optional; 0–500 characters. |
| departments | `isActive` | Boolean | Required; `true` or `false`. |
| departments | `createdAt` | Date | Required; not in the future. |
| doctors | `_id` | ObjectId | Required; generated identifier. |
| doctors | `departmentId` | ObjectId | Required; references one department. |
| doctors | `fullName` | String | Required; 2–120 characters. |
| doctors | `specialty` | String | Required; 2–80 characters. |
| doctors | `licenseCode` | String | Required; unique synthetic form `SYN-XX-0000`. |
| doctors | `weeklySchedule` | Array | Required; 0–7 objects, at most one per day. |
| doctors | `weeklySchedule[].dayOfWeek` | String | Required; `Monday`–`Sunday`. |
| doctors | `weeklySchedule[].startTime`, `endTime` | String | Required; `HH:MM` clinic local time, 08:00–20:00; end after start. |
| doctors | `isActive` | Boolean | Required; `true` or `false`. |
| patients | `_id` | ObjectId | Required; generated identifier. |
| patients | `fullName` | String | Required; 2–120 characters. |
| patients | `dateOfBirth` | Date | Required; a past date. |
| patients | `phone` | String | Optional; 7–20 characters: `+`, digits and hyphens. |
| patients | `email` | String | Optional; valid email format, at most 254 characters. |
| patients | `upcomingAppointments` | Array | Required; 0–5 objects, sorted by `scheduledAt` ascending. |
| patients | `upcomingAppointments[].appointmentId` | ObjectId | Required; references a booked appointment of this patient. |
| patients | `upcomingAppointments[].doctorName`, `specialty` | String | Required; 2–120 and 2–80 characters; copied from `appointments.doctor`. |
| patients | `upcomingAppointments[].scheduledAt` | Date | Required; same as the appointment; future when written. |
| patients | `upcomingAppointments[].status` | String | Required; only `booked`. |
| patients | `createdAt` | Date | Required; not in the future. |
| appointments | `_id` | ObjectId | Required; generated identifier. |
| appointments | `patientId`, `doctorId` | ObjectId | Required; each references one parent document. |
| appointments | `doctor` | Object | Required historical snapshot. |
| appointments | `doctor.name`, `doctor.specialty`, `doctor.departmentName` | String | Required; 2–120, 2–80 and 3–80 characters. |
| appointments | `scheduledAt` | Date | Required. |
| appointments | `status` | String | Required; `booked`, `completed`, or `cancelled`; a new booking has a future date. |
| appointments | `reason` | String | Optional; 0–250 characters. |
| appointments | `createdAt` | Date | Required; not in the future. |
| prescriptions | `_id` | ObjectId | Required; generated identifier. |
| prescriptions | `appointmentId` | ObjectId | Required; unique; one prescription document per appointment. |
| prescriptions | `patientId`, `doctorId` | ObjectId | Required; must match the referenced appointment. |
| prescriptions | `issuedAt` | Date | Required; not in the future. |
| prescriptions | `items` | Array | Required; 1–5 objects. |
| prescriptions | `items[].medicationName`, `strength`, `instructions` | String | Required; 1–100, 1–40 and 1–250 characters. |
| prescriptions | `items[].durationDays` | Int32 | Required; 1–90. |
| prescriptions | `notes` | String | Optional; 0–500 characters. |

### Planned indexes tied to operations

| Collection/index | Supports |
|---|---|
| `_id` (automatic, every collection) | Operations 4 and 5 (read by `_id`); updates by `_id` in Operation 6. |
| `departments: { name: 1 }`, unique | Integrity: unique department names (not a ranked operation). |
| `doctors: { licenseCode: 1 }`, unique | Integrity: unique license codes (not a ranked operation). |
| `doctors: { departmentId: 1, specialty: 1, isActive: 1 }` | Operation 3, active doctors by department and specialty. |
| `appointments: { doctorId: 1, scheduledAt: 1 }`, unique partial index where `status: "booked"` | Operations 1 and 6; prevents two booked appointments with the same doctor and start time (fixed time slots assumed). |
| `appointments: { doctorId: 1, status: 1, scheduledAt: 1 }` | Operation 2, a doctor's day schedule. |
| `appointments: { patientId: 1, scheduledAt: -1 }` | Operation 8, full appointment history; also rebuilds the Operation 4 subset after changes. |
| `prescriptions: { appointmentId: 1 }`, unique | Operation 7 and one prescription record per appointment. |
| `prescriptions: { patientId: 1, issuedAt: -1 }` | Operation 8, patient prescription history. |

<!-- pagebreak -->

### Sample documents and growth controls

The full sample files are in `data/samples/`; the valid JSON examples below mirror those files. IDs and dates are strings in JSON and are converted to BSON `ObjectId` and `Date` values by the application or import process.

**departments**
```json
{
  "_id": "671000000000000000000001",
  "name": "Cardiology",
  "description": "Adult outpatient cardiology",
  "isActive": true,
  "createdAt": "2024-09-01T00:00:00Z"
}
```


**doctors**
```json
{
  "_id": "671000000000000000000301",
  "departmentId": "671000000000000000000001",
  "fullName": "Dr. Aigerim Sadykova",
  "specialty": "Cardiology",
  "licenseCode": "SYN-CA-0042",
  "weeklySchedule": [
    {
      "dayOfWeek": "Monday",
      "startTime": "09:00",
      "endTime": "17:00"
    },
    {
      "dayOfWeek": "Wednesday",
      "startTime": "09:00",
      "endTime": "17:00"
    },
    {
      "dayOfWeek": "Saturday",
      "startTime": "09:00",
      "endTime": "17:00"
    }
  ],
  "isActive": true
}
```


**patients**
```json
{
  "_id": "671000000000000000000201",
  "fullName": "Dana Example",
  "dateOfBirth": "1990-06-12T00:00:00Z",
  "phone": "+7-000-000-0000",
  "email": "dana@example.test",
  "upcomingAppointments": [],
  "createdAt": "2025-02-01T10:00:00Z"
}
```


**appointments**
```json
{
  "_id": "671000000000000000000101",
  "patientId": "671000000000000000000201",
  "doctorId": "671000000000000000000301",
  "doctor": {
    "name": "Dr. Aigerim Sadykova",
    "specialty": "Cardiology",
    "departmentName": "Cardiology"
  },
  "scheduledAt": "2026-11-14T09:30:00Z",
  "status": "completed",
  "reason": "Routine consultation",
  "createdAt": "2026-10-20T11:00:00Z"
}
```


**prescriptions**
```json
{
  "_id": "671000000000000000000401",
  "appointmentId": "671000000000000000000101",
  "patientId": "671000000000000000000201",
  "doctorId": "671000000000000000000301",
  "issuedAt": "2026-11-14T10:15:00Z",
  "items": [
    {
      "medicationName": "Synthetic medication 017",
      "strength": "10 mg",
      "instructions": "One tablet daily",
      "durationDays": 7
    }
  ],
  "notes": "Synthetic educational sample"
}
```

Growth checks: `weeklySchedule` is capped at seven entries; `patients.upcomingAppointments` is capped at five and refreshed as appointments change; prescription `items` is capped at five. Full appointment history is never embedded. No unbounded array is stored in a parent document, keeping each document far below MongoDB's 16 MB limit.

<!-- pagebreak -->

## Step 4. Schema design patterns

### Extended Reference: doctor display fields in appointments

**Before:** appointment reads need a second `doctors` read or `$lookup` to display the doctor's name and specialty.
```javascript
{ "_id": ObjectId("672000000000000000000101"), "patientId": ObjectId("672000000000000000000201"), "doctorId": ObjectId("672000000000000000000301"), "scheduledAt": ISODate("2027-04-14T09:30:00Z"), "status": "booked" }
```
**After:** retain `doctorId` and copy only the fields shown on the appointment screen.
```javascript
{ "_id": ObjectId("672000000000000000000101"), "patientId": ObjectId("672000000000000000000201"), "doctorId": ObjectId("672000000000000000000301"), "doctor": {"name":"Dr. Aigerim Sadykova","specialty":"Cardiology","departmentName":"Cardiology"}, "scheduledAt": ISODate("2027-04-14T09:30:00Z"), "status": "booked" }
```
This makes Operation 5 a single-document read. The cost is duplicated display data. The snapshot is intentionally historical: new bookings copy the current doctor fields, while existing appointments retain the values shown at booking.

### Subset: next appointments in patients

**Before:** every patient screen view (Operation 4) filters and sorts the `appointments` collection.
```javascript
db.appointments.find(
  { patientId: ObjectId("671000000000000000000201"), status: "booked", scheduledAt: { $gte: new Date() } },
  { doctor: 1, scheduledAt: 1, status: 1 }
).sort({ scheduledAt: 1 }).limit(5);
```
**After:** the patient document holds the next five booked appointments.
```javascript
{ "_id": ObjectId("671000000000000000000201"), "fullName": "Dana Example", "upcomingAppointments": [{"appointmentId":ObjectId("672000000000000000000101"),"doctorName":"Dr. Aigerim Sadykova","specialty":"Cardiology","scheduledAt":ISODate("2027-04-14T09:30:00Z"),"status":"booked"}] }
```
```javascript
db.patients.findOne(
  { _id: ObjectId("671000000000000000000201") },
  { upcomingAppointments: 1 }
);
```
Operation 4 now reads one patient document by `_id`. The application hides entries whose `scheduledAt` has passed, and the array never exceeds five.

**Update cost:** appointment summaries are stored twice. After booking, rescheduling, cancelling or completing an appointment, the application also rebuilds the subset (one extra read and one extra write), so a sixth appointment can fill a freed place:
```javascript
const patientId = ObjectId("671000000000000000000201");
const next = db.appointments.find({ patientId, status: "booked", scheduledAt: { $gte: new Date() } })
  .sort({ scheduledAt: 1 }).limit(5).toArray()
  .map(a => ({ appointmentId: a._id, doctorName: a.doctor.name, specialty: a.doctor.specialty, scheduledAt: a.scheduledAt, status: a.status }));
db.patients.updateOne({ _id: patientId }, { $set: { upcomingAppointments: next } });
```
`appointments` remains the source of truth. If the second write fails, the subset is stale until it is rebuilt.

<!-- pagebreak -->

## Step 5. Evaluate the model

### Queries for the three highest-ranked operations

**Operation 1 — book a slot.** The partial unique index on `{doctorId, scheduledAt}` for `status: "booked"` makes only active bookings unique. A competing upsert receives a duplicate-key error, which the application reports as an unavailable slot.
```javascript
const result = db.appointments.updateOne(
  { doctorId: ObjectId("671000000000000000000301"), scheduledAt: ISODate("2027-04-14T09:30:00Z"), status: "booked" },
  { $setOnInsert: { patientId: ObjectId("671000000000000000000201"), doctor: { name: "Dr. Aigerim Sadykova", specialty: "Cardiology", departmentName: "Cardiology" }, scheduledAt: ISODate("2027-04-14T09:30:00Z"), status: "booked", reason: "Routine consultation", createdAt: new Date() } },
  { upsert: true }
);
// A new booking succeeds only when result.upsertedCount === 1.
```

**Operation 2 — show a doctor's appointments for one day.**
```javascript
db.appointments.find(
  { doctorId: ObjectId("671000000000000000000301"), status: { $in: ["booked", "completed"] }, scheduledAt: { $gte: ISODate("2026-11-14T00:00:00Z"), $lt: ISODate("2026-11-15T00:00:00Z") } },
  { patientId: 1, scheduledAt: 1, status: 1, doctor: 1 }
).sort({ scheduledAt: 1 });
```

**Operation 3 — find active cardiologists in one department.**
```javascript
db.doctors.find(
  { departmentId: ObjectId("671000000000000000000001"), specialty: "Cardiology", isActive: true },
  { fullName: 1, specialty: 1, departmentId: 1, weeklySchedule: 1 }
).sort({ fullName: 1 });
```

### Critical evaluation

A relational design would normalize departments, doctors, patients, appointments, and prescriptions into separate tables; the patient–doctor many-to-many relationship would be represented through appointments. This document model keeps those independent, growing records as collections but duplicates small fields for common reads: a doctor snapshot in appointments and the next five appointment summaries in patients. This supports quick single-document reads for appointment details and patient upcoming visits, and one-document atomic updates for each source record.

The costs are duplicated values, extra work to maintain the patient subset, and weaker consistency between collections if a multi-document update fails. Historical doctor snapshots can differ from the current profile by design. The active-slot unique partial index protects booking uniqueness; the application must handle duplicate-key errors. For this medium workload, the chosen approach is **a bit of both**: reference unbounded histories and independently queried records, while embedding small bounded summaries used by frequent reads. A fully normalized model would add reads to common screens; a fully denormalized model would make independent updates and growth harder to manage.

### AI usage

ChatGPT (OpenAI) generated the report text, workload estimates, schema proposals, ERD and CRD, sample documents, index plan, design patterns, and MongoDB query examples. Yerzhan supplied Topic 4, the team roster and group, and asked to replace the provisional confirmation checklist with explicit scenario decisions. The final draft harmonizes collection names, IDs, statuses, and references across the diagrams, sample documents, and queries.

### References

- MongoDB, “MongoDB Data Modeling — How to Think in Documents,” Yulia Genkina, https://www.youtube.com/watch?v=3GHZd0zv170
- MongoDB Manual, “Partial Indexes,” https://www.mongodb.com/docs/manual/core/index-partial/
