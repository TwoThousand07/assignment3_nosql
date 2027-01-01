# Step 1. Application Workload

## Application overview

The clinic appointment system lets patients find doctors and book, reschedule, or cancel appointments. Doctors use the system to review their upcoming schedules and the patient and appointment information needed for each visit. Clinic staff maintain departments, doctor profiles, and appointment availability, while authorized staff record prescriptions after consultations. The system's main priorities are preventing lost or conflicting bookings and making current schedules and appointment details quick to access.

## Workload assumptions and estimated data size

The figures below describe a **synthetic, medium-sized outpatient clinic network** and are planning assumptions, not real clinic statistics. “Today” is the starting dataset for the project; “after one year” includes records expected to be added during the next 12 months. Appointment and prescription counts are cumulative: completed and cancelled appointments remain available as history. The estimate assumes that profiles are retained rather than deleted when a patient or doctor becomes inactive.

| Entity | Documents today | Documents after one year | Approx. size per document | Estimate rationale |
|---|---:|---:|---:|---|
| Departments | 8 | 8 | 1 KB | Assume eight established departments, such as family medicine, cardiology, and pediatrics. No department is added during the year. |
| Doctors | 60 | 66 | 2 KB | Assume 7–8 doctors per department today and six hires during the year. A document contains a concise profile, specialty, department reference, and contact or availability metadata. |
| Patients | 20,000 | 28,000 | 1.5 KB | Assume about 8,000 new registrations in a year. A document contains core demographic and contact fields, not the patient's full history. |
| Appointments | 40,000 | 160,000 | 1.2 KB | Assume 40,000 existing records and 120,000 new bookings in a year, about 330 per day across the network. Each record stores patient and doctor references, time, status, and limited appointment details. |
| Prescriptions | 18,000 | 72,000 | 1.5 KB | Assume 18,000 existing records and about 54,000 new prescription records in a year. This is 45% of the 120,000 projected new appointments, assuming one prescription record for each appointment that results in a prescription. |

Document-size estimates are approximate BSON sizes before indexes and storage-engine overhead. They assume short strings, dates, identifiers, and a small number of scalar fields. Patient histories, appointment arrays, and prescription arrays are not included in the parent documents; those records are stored separately. Actual BSON sizes should be recalculated once the team finalizes its fields and sample documents.

## Ranked application operations

Frequencies are estimates for the whole clinic network. Peak rates are used for interactive actions that may cluster around working hours; daily counts are approximate totals. The ranking reflects business impact and the cost of failure, so it is not simply sorted by frequency. For reads, response-time and freshness targets are listed; for writes, durability and conflict prevention are emphasized.

| Rank | Operation | Type | Estimated frequency | Requirement |
|---:|---|---|---|---|
| 1 | Book an available appointment slot | Write | 1–2/s at peak | The booking must not be lost. The system must prevent two patients from successfully booking the same doctor and time slot. |
| 2 | Check a doctor's schedule for a selected day | Read | 8–15/s at peak | Return in under 100 ms when possible. Availability must be fresh enough that a recently booked slot is not shown as free. |
| 3 | Find doctors by department and available time | Read | 3–8/s at peak | Return in under 200 ms when possible. Results must reflect current doctor and slot availability. |
| 4 | View a patient's upcoming appointments | Read | 4–10/s at peak | Return in under 150 ms when possible. Recent bookings, reschedules, and cancellations should appear promptly. |
| 5 | View appointment details, including the doctor and department | Read | 8–15/s at peak | Return in under 100 ms when possible. The displayed doctor details must match the snapshot associated with that appointment. |
| 6 | Reschedule or cancel an appointment | Write | 1–3/s at peak | The change must be durable and reflected promptly in both the patient's view and the doctor's schedule. |
| 7 | Record a prescription after a consultation | Write | 100–200/day | The prescription must be durably stored with the correct patient and appointment references. |
| 8 | View a patient's appointment and prescription history | Read | 100–300/day | Return the complete history; a response under 1 second is acceptable because this operation is less frequent. |

## Step 4 pattern: Extended Reference for appointment reads

### Before the pattern

An appointment stores references to the patient and doctor. To show the appointment with the doctor's name and specialty, the application needs a second read from `doctors` or a `$lookup`. This adds work to Operation 5, which is one of the frequent interactive reads.

```javascript
// MongoDB shell-style example: appointments document before the change
{
  _id: ObjectId("66a100000000000000000101"),
  patientId: ObjectId("66a100000000000000000201"),
  doctorId: ObjectId("66a100000000000000000301"),
  scheduledAt: ISODate("2027-04-14T09:30:00Z"),
  status: "booked"
}
```

### After the pattern

Keep `doctorId` as a reference to the full doctor profile and copy only the small set of doctor fields that appointment screens commonly display. This is the **Extended Reference** pattern: the full doctor record remains in `doctors`, and the appointment document carries a limited doctor snapshot for its common read path.

```javascript
// MongoDB shell-style example: appointments document after the change
{
  _id: ObjectId("66a100000000000000000101"),
  patientId: ObjectId("66a100000000000000000201"),
  doctorId: ObjectId("66a100000000000000000301"),
  doctor: {
    name: "Dr. Aigerim Sadykova",
    specialty: "Cardiology",
    departmentName: "Cardiology"
  },
  scheduledAt: ISODate("2027-04-14T09:30:00Z"),
  status: "booked"
}
```

Operation 5 can now read the appointment and the doctor fields it displays from one `appointments` document, without a cross-collection lookup. The trade-off is duplicated doctor data. In this model, each appointment keeps the doctor's name and specialty as they were when booked, so a later profile change does not rewrite historical appointments. New appointments copy the current profile values. This preserves what the patient originally booked, while accepting that an old appointment page may show a former specialty or department. The pattern copies only fields needed by the appointment view, not the entire doctor document.

## Scenario assumptions used in this draft

This workload models a small clinic network with eight departments. Completed and cancelled appointments remain in the system as historical records, so the appointment estimate is cumulative. The forecast assumes 120,000 new appointments and 8,000 new patient registrations during the next year. It estimates one prescription record for each 45% of new appointments that result in a prescription; the separate `prescriptions` collection can still store multiple prescriptions linked to an appointment if the final scenario needs them.

The listed peak frequencies apply across the whole network. Booking must enforce one active appointment per doctor and time slot. The appointment example uses `appointments` as the collection name and `patientId` and `doctorId` as references. Its embedded doctor name, specialty, and department name are historical snapshots captured when the appointment is booked; later profile changes do not rewrite past appointment details. Keep these assumptions consistent across the report, ERD, CRD, and sample documents.
