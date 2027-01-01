# Yerzhan Aitimov — Individual Contribution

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

## Step 4. Design pattern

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

## Finalized scenario decisions

- Model a small outpatient network with eight departments.
- Retain completed and cancelled appointments as historical records.
- Forecast 120,000 appointment records and 8,000 new patient registrations in the next year.
- Store at most one prescription document per appointment; medication items are a bounded array of 1–5 entries.
- Enforce one active booking per doctor and time slot with a unique partial index for appointments whose status is `booked`.
- Keep the doctor name, specialty, and department name in each appointment as a historical snapshot captured when booked.
- Use `departments`, `doctors`, `patients`, `appointments`, and `prescriptions`; references are `departmentId`, `patientId`, `doctorId`, and `appointmentId`.
