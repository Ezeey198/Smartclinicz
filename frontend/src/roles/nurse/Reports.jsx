import RangeReport from "../../components/RangeReport";

export default function Reports() {
  return <RangeReport kind="nursing" title="Nursing reports" sub="What the nursing team did in the period, and the follow-ups still to do."
    tables={(d) => {
      const labels = [...new Set(Object.values(d.by_nurse).flatMap((m) => Object.keys(m)))];
      return [
        { title: "By nurse", cols: ["Nurse", ...labels], rows: Object.entries(d.by_nurse).map(([n, m]) => [n, ...labels.map((l) => m[l] || 0)]) },
        { title: "Follow-ups due in this period", cols: ["Date", "Patient", "Note", "Done", "Recorded by"], rows: d.followups.map((f) => [f.follow_up_date, f.patient_name, f.note, f.done ? "Yes" : "No", f.recorded_by]) },
      ];
    }} />;
}
