# Step 1. Application Workload

## Application overview

The clinic appointment system helps patients find doctors and book, reschedule, or cancel appointments. Doctors use it to review their upcoming schedules and the relevant patient and appointment information. Clinic staff maintain departments, doctor profiles, and appointment availability, while authorized staff record prescriptions after consultations. The system prioritizes reliable appointment booking and quick access to current schedules and appointment details.

## Workload assumptions and estimated data size

These are planning estimates for a synthetic, medium-sized outpatient clinic network. They are not real clinic statistics. “Today” means the estimated starting dataset for the project; the one-year estimate includes the projected records created during the next 12 months. Appointment and prescription counts are cumulative records, including completed and cancelled appointments where retained for history. Department and doctor counts assume modest organizational growth; patient counts assume new registrations.

| Entity | Documents today | Documents after one year | Estimate rationale |
|---|---:|---:|---|
| Departments | 8 | 8 | Assume eight stable departments, such as family medicine, cardiology, and pediatrics; no new department is planned. |
| Doctors | 60 | 66 | Assume an average of 7–8 doctors per department today and six hires over the year. |
| Patients | 20,000 | 28,000 | Assume about 8,000 new patient registrations over the year, with existing patient profiles retained. |
| Appointments | 40,000 | 160,000 | Assume 40,000 historical/current appointment records and about 120,000 new bookings per year (roughly 330 per day across the network). |
| Prescriptions | 18,000 | 72,000 | Assume 18,000 existing prescription records and about 54,000 new prescriptions per year (roughly 45% of projected appointments result in a prescription). |

Estimated BSON size per document (excluding indexes and storage-engine overhead): departments 1–2 KB; doctors 1–3 KB; patients 1–3 KB; appointments 1–2 KB; prescriptions 1–2 KB. These sizes assume concise profile fields, references to other collections, and no embedded full appointment or prescription history. Actual sizes depend on field choices and encoded values.

## Ranked application operations

Frequencies are workload assumptions for the whole clinic network. Peak rates are used where traffic is bursty; “per day” means an approximate daily average. Rank reflects business and operational importance, not frequency alone.

| Rank | Operation | Type | Estimated frequency | Requirement |
|---:|---|---|---|---|
| 1 | Book an available appointment slot | Write | 1–2/s at peak | The booking must not be lost; prevent two patients from successfully booking the same doctor and time slot. |
| 2 | Check a doctor's schedule for a selected day | Read | 8–15/s at peak | Fast response, ideally under 100 ms; availability must be fresh enough to avoid offering a slot that has just been booked. |
| 3 | Find doctors by department and available time | Read | 3–8/s at peak | Fast response, ideally under 200 ms; availability should be current. |
| 4 | View a patient's upcoming appointments | Read | 4–10/s at peak | Fast response, ideally under 150 ms; recently booked or cancelled appointments should be reflected promptly. |
| 5 | View appointment details, including doctor and department information | Read | 8–15/s at peak | Fast response, ideally under 100 ms; appointment and doctor details should be consistent with the appointment record. |
| 6 | Reschedule or cancel an appointment | Write | 1–3/s at peak | The change must be durable and reflected promptly in the doctor's schedule and the patient's view. |
| 7 | Record a prescription after a consultation | Write | 100–200/day | Durable write; retain the prescription with the correct patient and appointment references. |
| 8 | View a patient's appointment and prescription history | Read | 100–300/day | Complete history is required; response under 1 second is acceptable for this less frequent operation. |

## Step 4 pattern: Extended Reference for appointment reads

### Before

An appointment stores references to its patient and doctor. To display an appointment with the doctor's name and specialty, the application needs a second read or a `$lookup` into `doctors`.

```javascript
// appointments document before the change
{
  _id: ObjectId("66a100000000000000000101"),
  patientId: ObjectId("66a100000000000000000201"),
  doctorId: ObjectId("66a100000000000000000301"),
  scheduledAt: ISODate("2027-04-14T09:30:00Z"),
  status: "booked"
}
```

### After

Keep the doctor reference and add a small copy of the doctor fields needed on appointment screens. This is the Extended Reference pattern: the full doctor profile remains in `doctors`, while the appointment holds only the display fields commonly read with it.

```javascript
// appointments document after the change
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

This improves Operation 5 (view appointment details) by allowing the screen to read the appointment and its commonly displayed doctor details from one document, without a cross-collection lookup. The trade-off is duplicated doctor data: if a display field changes, future appointment documents must use the new value and existing copies need an explicit update policy. For historical appointments, preserving the doctor name and specialty as they were at booking can be useful; the team should decide whether these fields are a historical snapshot or are kept synchronized with the current doctor profile.

## Decisions to confirm with the team

- Confirm whether the synthetic clinic network should represent one clinic or several clinics; the estimates above assume a small network.
- Confirm whether cancelled appointments remain as records and are included in the appointment estimate.
- Confirm whether the annual volume of 120,000 appointments and the 45% prescription rate are appropriate for the chosen scenario.
- Confirm the expected peak concurrency and booking rate, especially for the same doctor and time slot.
- Confirm the appointment screens that should use the embedded doctor snapshot and whether its values represent historical details or current profile data.
- Align collection names, field names, and references with the team's ERD, CRD, and sample documents before final submission.
